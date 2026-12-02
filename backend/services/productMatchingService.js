const pool = require("../config/database");
const { ensureProductAliasesTable, ensureProductStoreAvailability } = require("./databaseSchemaService");
const { accessibleStoreIds, noStoreAccess } = require("../utils/storeAccess");

const MIN_MATCH_SCORE = 0.62;
const AMBIGUITY_WINDOW = 0.12;
const MIN_NUMERIC_IDENTIFIER_LENGTH = 6;
const MIN_FUZZY_TOKEN_SIMILARITY = 0.4;
const FILLER_WORDS = new Set([
  "an", "the", "my", "our", "about", "please", "product", "products", "item", "items"
]);
const FILLER_PHRASES = /\b(?:how about|show me|tell me|give me|look up|find me|information about|details about)\b/gi;
const SYNONYM_GROUPS = [
  ["coke", "coca cola"]
];

function createProductMatchingService(options) {
  const providers = Object.assign({ fetchCandidates }, options && options.providers);
  return {
    async matchProduct(user, values) {
      const request = values || {};
      const query = cleanQuery(request.query || request.productName || request.search);
      if (!query) return matchResult("none", query, [], "No product description was provided.");
      const fetched = await providers.fetchCandidates(user, request);
      if (fetched && fetched.status === "access_denied") {
        return matchResult("access_denied", query, [], fetched.reason || "The requested branch is outside the user's authorized scope.");
      }
      return rankProductCandidates(query, Array.isArray(fetched) ? fetched : fetched && fetched.candidates || []);
    },
    rankProductCandidates,
    normalizeProductText
  };
}

async function fetchCandidates(user, values) {
  await Promise.all([ensureProductStoreAvailability(), ensureProductAliasesTable()]);
  if (noStoreAccess(user)) return { status: "access_denied", reason: "The current user has no authorized branch inventory scope." };
  const request = values || {};
  const requestedStoreId = positiveId(request.storeId);
  const allowedStoreIds = accessibleStoreIds(user);
  if (requestedStoreId && allowedStoreIds.length && !allowedStoreIds.includes(requestedStoreId)) {
    return { status: "access_denied", reason: "The requested branch is outside the current user's authorized scope." };
  }
  const conditions = [];
  const params = [];
  if (requestedStoreId) {
    conditions.push("product_store_inventory.store_id = ?");
    params.push(requestedStoreId);
  } else if (allowedStoreIds.length) {
    conditions.push("product_store_inventory.store_id IN (?)");
    params.push(allowedStoreIds);
  }
  const [rows] = await pool.query(
    `SELECT products.id, products.name, products.barcode, products.product_code, products.off_brand,
            GROUP_CONCAT(DISTINCT product_aliases.alias ORDER BY product_aliases.alias SEPARATOR '||') AS aliases
     FROM products
     JOIN product_store_inventory ON product_store_inventory.product_id = products.id
     LEFT JOIN product_aliases ON product_aliases.product_id = products.id
     ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""}
     GROUP BY products.id, products.name, products.barcode, products.product_code, products.off_brand
     ORDER BY products.name, products.id`,
    params
  );
  return rows.map(function (row) {
    return {
      id: Number(row.id),
      name: row.name || "",
      barcode: row.barcode || "",
      productCode: row.product_code || "",
      aliases: uniqueStrings([].concat(
        row.aliases ? String(row.aliases).split("||") : [],
        row.off_brand || "",
        derivedAliases(row.name)
      ))
    };
  });
}

function rankProductCandidates(query, candidates) {
  const normalizedQuery = normalizeProductText(query);
  const compactQuery = compact(normalizedQuery);
  if (/^\d+$/.test(compactQuery) && compactQuery.length >= MIN_NUMERIC_IDENTIFIER_LENGTH) {
    const exactIdentifiers = (candidates || []).filter(function (candidate) {
      return [candidate && candidate.barcode, candidate && (candidate.productCode || candidate.product_code)]
        .some(function (identifier) {
          return compact(normalizeProductText(identifier)) === compactQuery;
        });
    }).map(function (candidate) {
      return scoreCandidate(query, queryVariants(query), candidate);
    }).sort(compareCandidates);
    if (!exactIdentifiers.length) {
      return matchResult("none", query, [], "No product matched \"" + query + "\" in the user's authorized branch scope.");
    }
    return exactIdentifiers.length === 1
      ? matchResult("matched", query, [exactIdentifiers[0]], "")
      : matchResult("ambiguous", query, exactIdentifiers.slice(0, 5), "");
  }

  const queryValues = queryVariants(query);
  const ranked = (candidates || []).map(function (candidate) {
    return scoreCandidate(query, queryValues, candidate);
  }).filter(function (candidate) {
    return candidate.score >= MIN_MATCH_SCORE;
  }).sort(compareCandidates);
  if (!ranked.length) {
    return matchResult("none", query, [], "No product matched \"" + query + "\" in the user's authorized branch scope.");
  }

  const identifierMatches = ranked.filter(function (candidate) { return candidate.matchKind === "barcode" || candidate.matchKind === "product_code"; });
  if (identifierMatches.length === 1) return matchResult("matched", query, [identifierMatches[0]], "");
  if (identifierMatches.length > 1) return matchResult("ambiguous", query, identifierMatches.slice(0, 5), "");

  const rawExact = ranked.filter(function (candidate) { return candidate.rawExactName; });
  if (rawExact.length === 1) return matchResult("matched", query, [rawExact[0]], "");
  if (rawExact.length > 1) return matchResult("ambiguous", query, rawExact.slice(0, 5), "");

  const aliasExact = ranked.filter(function (candidate) { return candidate.matchKind === "exact_alias"; });
  if (aliasExact.length === 1) return matchResult("matched", query, [aliasExact[0]], "");
  if (aliasExact.length > 1) return matchResult("ambiguous", query, aliasExact.slice(0, 5), "");

  const top = ranked[0];
  const close = ranked.filter(function (candidate) {
    return candidate.score >= Math.max(MIN_MATCH_SCORE, top.score - AMBIGUITY_WINDOW);
  }).slice(0, 5);
  return close.length > 1 ? matchResult("ambiguous", query, close, "") : matchResult("matched", query, [top], "");
}

function scoreCandidate(rawQuery, queryValues, candidate) {
  const rawName = String(candidate && candidate.name || "").trim().toLowerCase();
  const rawQueryText = String(rawQuery || "").trim().toLowerCase();
  const aliases = uniqueStrings([].concat(candidate && candidate.aliases || [], derivedAliases(candidate && candidate.name)));
  const values = [
    { value: candidate && candidate.name, kind: rawName === rawQueryText ? "exact_name" : "name", boost: 0 },
    { value: candidate && candidate.barcode, kind: "barcode", identifier: true, boost: 0.2 },
    { value: candidate && (candidate.productCode || candidate.product_code), kind: "product_code", identifier: true, boost: 0.2 }
  ].concat(aliases.map(function (alias) {
    return { value: alias, kind: "alias", boost: 0.02 };
  }));
  let best = { score: 0, kind: "fuzzy" };
  queryValues.forEach(function (queryValue) {
    values.forEach(function (entry) {
      const scored = scoreText(queryValue, entry.value, entry);
      if (scored.score > best.score) best = scored;
    });
  });
  return Object.assign({}, candidate, {
    score: Number(Math.min(best.score, 1.2).toFixed(6)),
    matchKind: best.kind,
    matchedValue: best.matchedValue || "",
    rawExactName: Boolean(rawName && rawName === rawQueryText)
  });
}

function scoreText(query, candidateValue, settings) {
  const candidate = normalizeProductText(candidateValue);
  if (!query || !candidate) return { score: 0, kind: "fuzzy", matchedValue: "" };
  const queryCompact = compact(query);
  const candidateCompact = compact(candidate);
  const boost = Number(settings && settings.boost || 0);
  if (settings && settings.identifier && queryCompact && queryCompact === candidateCompact) {
    return { score: 1.2, kind: settings.kind, matchedValue: candidateValue };
  }
  if (settings && settings.identifier) return { score: 0, kind: "fuzzy", matchedValue: "" };
  if (query === candidate) {
    return { score: 1 + boost, kind: settings && settings.kind === "alias" ? "exact_alias" : settings && settings.kind === "exact_name" ? "exact_name" : "normalized_name", matchedValue: candidateValue };
  }
  if (queryCompact.length >= 3 && queryCompact === candidateCompact) {
    return { score: 0.98 + boost, kind: settings && settings.kind === "alias" ? "exact_alias" : "normalized_name", matchedValue: candidateValue };
  }
  const queryTokens = tokens(query);
  const candidateTokens = tokens(candidate);
  const allQueryTokensPresent = queryTokens.length && queryTokens.every(function (token) { return candidateTokens.includes(token); });
  if (allQueryTokensPresent) {
    const lengthRatio = Math.min(1, queryCompact.length / Math.max(candidateCompact.length, 1));
    return { score: 0.88 + lengthRatio * 0.08 + boost, kind: settings && settings.kind === "alias" ? "alias_partial" : "partial", matchedValue: candidateValue };
  }
  if (queryCompact.length >= 3 && candidateCompact.includes(queryCompact)) {
    const lengthRatio = queryCompact.length / Math.max(candidateCompact.length, 1);
    return { score: 0.82 + lengthRatio * 0.1 + boost, kind: settings && settings.kind === "alias" ? "alias_partial" : "partial", matchedValue: candidateValue };
  }
  if (queryTokens.length > 1 && queryTokens.some(function (token) {
    return candidateTokens.every(function (candidateToken) {
      return similarityRatio(token, candidateToken) < MIN_FUZZY_TOKEN_SIMILARITY;
    });
  })) {
    return { score: 0, kind: "fuzzy", matchedValue: "" };
  }
  const tokenScore = averageBestTokenSimilarity(queryTokens, candidateTokens);
  const editScore = similarityRatio(queryCompact, candidateCompact);
  return {
    score: tokenScore * 0.82 + editScore * 0.18 + boost,
    kind: settings && settings.kind === "alias" ? "alias_fuzzy" : "fuzzy",
    matchedValue: candidateValue
  };
}

function queryVariants(value) {
  const normalized = normalizeProductText(value);
  const values = [normalized];
  SYNONYM_GROUPS.forEach(function (group) {
    group.forEach(function (term) {
      const normalizedTerm = normalizeProductText(term);
      if (!containsPhrase(normalized, normalizedTerm)) return;
      group.forEach(function (replacement) {
        values.push(replacePhrase(normalized, normalizedTerm, normalizeProductText(replacement)));
      });
    });
  });
  return uniqueStrings(values);
}

function derivedAliases(name) {
  const normalized = normalizeProductText(name);
  const aliases = [];
  SYNONYM_GROUPS.forEach(function (group) {
    group.forEach(function (term) {
      const normalizedTerm = normalizeProductText(term);
      if (!containsPhrase(normalized, normalizedTerm)) return;
      group.forEach(function (alias) {
        if (normalizeProductText(alias) !== normalizedTerm) aliases.push(alias);
      });
    });
  });
  return aliases;
}

function normalizeProductText(value) {
  const cleaned = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(FILLER_PHRASES, " ")
    .replace(/([0-9])\s+(ml|cl|kg|g|l)\b/gi, "$1$2")
    .replace(/([a-z])([0-9])/gi, "$1 $2")
    .replace(/([0-9])([a-z])/gi, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return cleaned.split(/\s+/).filter(Boolean).filter(function (token, index) {
    return (token !== "a" || index > 0) && !FILLER_WORDS.has(token);
  }).map(singularize).join(" ");
}

function cleanQuery(value) {
  return String(value || "").trim().replace(/[?!.]+$/, "").trim();
}

function singularize(token) {
  if (token.length > 4 && token.endsWith("ies")) return token.slice(0, -3) + "y";
  if (token.length > 4 && token.endsWith("es") && !token.endsWith("ses")) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

function averageBestTokenSimilarity(queryTokens, candidateTokens) {
  if (!queryTokens.length || !candidateTokens.length) return 0;
  const total = queryTokens.reduce(function (sum, queryToken) {
    const best = candidateTokens.reduce(function (score, candidateToken) {
      return Math.max(score, similarityRatio(queryToken, candidateToken));
    }, 0);
    return sum + best;
  }, 0);
  const coverage = Math.min(1, queryTokens.length / candidateTokens.length);
  return total / queryTokens.length * (0.9 + coverage * 0.1);
}

function similarityRatio(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  return 1 - levenshteinDistance(a, b) / Math.max(a.length, b.length);
}

function levenshteinDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, function (_, index) { return index; });
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1)
      );
    }
    for (let index = 0; index < current.length; index += 1) previous[index] = current[index];
  }
  return previous[right.length];
}

function compareCandidates(left, right) {
  return right.score - left.score || String(left.name || "").localeCompare(String(right.name || "")) || Number(left.id || 0) - Number(right.id || 0);
}

function matchResult(status, query, candidates, reason) {
  return {
    status,
    query,
    product: status === "matched" ? candidates[0] || null : null,
    candidates: (candidates || []).map(function (candidate) {
      return {
        id: Number(candidate.id),
        name: candidate.name,
        barcode: candidate.barcode || "",
        productCode: candidate.productCode || candidate.product_code || "",
        score: Number(candidate.score || 0),
        matchKind: candidate.matchKind || ""
      };
    }),
    reason: reason || ""
  };
}

function containsPhrase(value, phrase) {
  return (" " + value + " ").includes(" " + phrase + " ");
}

function replacePhrase(value, phrase, replacement) {
  return (" " + value + " ").replace(" " + phrase + " ", " " + replacement + " ").trim();
}

function compact(value) { return String(value || "").replace(/\s+/g, ""); }
function tokens(value) { return String(value || "").split(/\s+/).filter(Boolean); }
function positiveId(value) { const id = Number(value || 0); return Number.isInteger(id) && id > 0 ? id : 0; }
function uniqueStrings(values) { return Array.from(new Set((values || []).map(function (value) { return String(value || "").trim(); }).filter(Boolean))); }

const defaultService = createProductMatchingService();
module.exports = defaultService;
module.exports.createProductMatchingService = createProductMatchingService;
module.exports.normalizeProductText = normalizeProductText;
module.exports.rankProductCandidates = rankProductCandidates;

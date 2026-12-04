const https = require("https");

const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const FIELDS = [
  "code", "status", "status_verbose", "product_name", "generic_name", "categories_tags",
  "categories", "brands", "quantity", "serving_size", "image_front_url", "image_url", "ingredients_text"
].join(",");

function firstText(...values) {
  return values.find((value) => typeof value === "string" && value.trim())?.trim() || "";
}

function normalizeCategory(tags, fallback) {
  if (Array.isArray(tags) && tags.length) return tags[0].replace(/^[a-z]{2}:/, "").replaceAll("-", " ");
  return firstText(fallback);
}

async function fetchOpenFoodFactsProduct(barcode, options) {
  const settings = options || {};
  const fetchImpl = Object.prototype.hasOwnProperty.call(settings, "fetchImpl") ? settings.fetchImpl : globalThis.fetch;
  const urls = [
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`,
    `https://world.openfoodfacts.net/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`
  ];
  let lastError = null;

  for (let index = 0; index < urls.length; index += 1) {
    try {
      if (typeof fetchImpl === "function") {
        return await fetchJson(fetchImpl, urls[index], settings.timeoutMs || REQUEST_TIMEOUT_MS, settings.signal);
      }
      return await fetchWithHttps(urls[index], settings.timeoutMs || REQUEST_TIMEOUT_MS);
    } catch (error) {
      lastError = error;
      // The mirror is a single bounded retry for network and server failures.
      // Do not retry malformed responses or client errors such as a missing barcode.
      if (settings.signal && settings.signal.aborted) break;
      if (!error.retryable || index === urls.length - 1) break;
    }
  }

  const error = new Error("Open Food Facts is temporarily unavailable. Please try again later.");
  error.status = 502;
  error.publicMessage = error.message;
  error.cause = lastError;
  throw error;
}

async function fetchJson(fetchImpl, url, timeoutMs, externalSignal) {
  const controller = new AbortController();
  const forwardAbort = function () { controller.abort(); };
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", forwardAbort, { once: true });
  }
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": "Sakamoto Convenience Store POS - student capstone", "Accept": "application/json" },
      signal: controller.signal
    });
    const body = await response.text();
    if (Buffer.byteLength(body, "utf8") > MAX_RESPONSE_BYTES) {
      const error = new Error("Open Food Facts response was too large.");
      error.retryable = false;
      throw error;
    }
    return parseResponse(response.status, body);
  } catch (error) {
    if (error && error.name === "AbortError") error.retryable = true;
    else if (error && error.status === undefined) error.retryable = true;
    throw error;
  } finally {
    clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener("abort", forwardAbort);
  }
}

function fetchWithHttps(url, timeoutMs) {
  return new Promise(function (resolve, reject) {
    const request = https.get(url, {
      headers: {
        "User-Agent": "Sakamoto Convenience Store POS - student capstone",
        "Accept": "application/json"
      }
    }, function (response) {
      let body = "";
      let bytes = 0;
      response.setEncoding("utf8");
      response.on("data", function (chunk) {
        bytes += Buffer.byteLength(chunk, "utf8");
        if (bytes > MAX_RESPONSE_BYTES) {
          request.destroy(new Error("Open Food Facts response was too large."));
          return;
        }
        body += chunk;
      });
      response.on("end", function () {
        try { resolve(parseResponse(response.statusCode, body)); }
        catch (error) { reject(error); }
      });
    });
    request.on("error", function (error) {
      error.retryable = error.message !== "Open Food Facts response was too large.";
      reject(error);
    });
    request.setTimeout(timeoutMs, function () {
      const error = new Error("Open Food Facts request timed out.");
      error.retryable = true;
      request.destroy(error);
    });
  });
}

function parseResponse(statusCode, body) {
  // Open Food Facts uses HTTP 404 when a valid barcode is not in its catalog.
  // Preserve that as a normal not-found result instead of reporting an outage.
  if (statusCode === 404) return { status: 0, status_verbose: "product not found" };
  if (statusCode < 200 || statusCode >= 300) {
    const error = new Error(`Open Food Facts responded with status ${statusCode}.`);
    error.status = 502;
    error.retryable = statusCode >= 500 || statusCode === 429;
    throw error;
  }
  try {
    return JSON.parse(body);
  } catch (cause) {
    const error = new Error("Open Food Facts returned an invalid response.");
    error.status = 502;
    error.cause = cause;
    error.retryable = false;
    throw error;
  }
}

module.exports = {
  fetchOpenFoodFactsProduct,
  firstText,
  normalizeCategory,
  parseResponse,
  REQUEST_TIMEOUT_MS
};

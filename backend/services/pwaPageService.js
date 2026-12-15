const fs = require("fs");
const path = require("path");
const { injectSpeedInsights } = require("./speedInsightsService");

const PWA_ASSET_VERSION = "pwa-2026-12-15-session-cookie-notice-2";
const WORKSPACE_STYLESHEET_VERSION = "chart-palette-20261001-1";

function injectPwaAssets(html) {
  const source = versionWorkspaceStylesheets(String(html || ""));
  if (source.includes("data-sakamoto-pwa")) return injectSpeedInsights(source);

  const markup = [
    '<meta name="theme-color" content="#E11D48" data-sakamoto-pwa>',
    '<meta name="mobile-web-app-capable" content="yes" data-sakamoto-pwa>',
    '<meta name="apple-mobile-web-app-capable" content="yes" data-sakamoto-pwa>',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default" data-sakamoto-pwa>',
    '<meta name="apple-mobile-web-app-title" content="POS" data-sakamoto-pwa>',
    '<link rel="manifest" href="/manifest.webmanifest" data-sakamoto-pwa>',
    '<link rel="apple-touch-icon" href="/pwa/icons/icon-192x192.png" data-sakamoto-pwa>',
    '<script src="/pwa/session-bootstrap.js?v=pwa-session-cookie-notice-20261215-2" data-sakamoto-pwa></script>',
    '<script src="/pwa/pwa.js?v=' + PWA_ASSET_VERSION + '" defer data-sakamoto-pwa></script>'
  ].join("");

  const withPwa = source.includes("</head>") ? source.replace("</head>", markup + "</head>") : markup + source;
  return injectSpeedInsights(withPwa);
}

function versionWorkspaceStylesheets(html) {
  return html.replace(
    /(<link\b[^>]*\bhref=["'])([^"']*role-workspace\.css)(?:\?([^"']*))?(["'][^>]*>)/gi,
    (_match, prefix, href, query = "", suffix) => {
      const parameters = new URLSearchParams(query);
      parameters.set("chart-palette", WORKSPACE_STYLESHEET_VERSION);
      return `${prefix}${href}?${parameters.toString()}${suffix}`;
    }
  );
}

function createPwaHtmlHandler(rootDir) {
  const root = path.resolve(rootDir);
  return async function servePwaHtml(req, res, next) {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") return next();

      const filePath = resolveHtmlPath(root, req.path);
      if (!filePath) return next();

      let html = await fs.promises.readFile(filePath, "utf8");
      html = injectPwaAssets(html);
      html = await versionReportAssets(html, filePath, root);
      return res.type("html").send(html);
    } catch (error) {
      if (error && error.code === "ENOENT") return next();
      next(error);
    }
  };
}

async function versionReportAssets(html, pagePath, publicRoot) {
  const relativePagePath = path.relative(publicRoot, pagePath);
  if (!relativePagePath.split(path.sep).includes("reports")) return html;

  const pageUrl = "/" + relativePagePath.split(path.sep).map(encodeURIComponent).join("/");
  const origin = "http://sakamoto.local";
  const tags = Array.from(html.matchAll(/<(script|link)\b[^>]*>/gi));
  let result = "";
  let cursor = 0;

  for (const match of tags) {
    result += html.slice(cursor, match.index);
    let tag = match[0];
    const tagName = match[1].toLowerCase();
    const attributeName = tagName === "script" ? "src" : "href";
    const attribute = new RegExp("\\b" + attributeName + "\\s*=\\s*([\"'])(.*?)\\1", "i");
    const attributeMatch = tag.match(attribute);

    if (tagName === "link" && !/\brel=["']stylesheet["']/i.test(tag) || !attributeMatch) {
      result += tag;
      cursor = match.index + match[0].length;
      continue;
    }

    const assetUrl = new URL(attributeMatch[2], origin + pageUrl);
    if (assetUrl.origin !== origin) {
      result += tag;
      cursor = match.index + match[0].length;
      continue;
    }

    const sourceUrl = attributeMatch[2];
    const hashIndex = sourceUrl.indexOf("#");
    const sourceWithoutHash = hashIndex === -1 ? sourceUrl : sourceUrl.slice(0, hashIndex);
    const hash = hashIndex === -1 ? "" : sourceUrl.slice(hashIndex);
    const queryIndex = sourceWithoutHash.indexOf("?");
    const assetReferencePath = queryIndex === -1 ? sourceWithoutHash : sourceWithoutHash.slice(0, queryIndex);
    const rawAssetPath = decodeURIComponent(assetReferencePath);
    const appRoot = path.resolve(publicRoot, "..", "..");
    const assetPath = rawAssetPath.startsWith("/")
      ? path.resolve(appRoot, rawAssetPath.replace(/^\/+/, ""))
      : path.resolve(path.dirname(pagePath), rawAssetPath);
    const resolvedRelativePath = path.relative(appRoot, assetPath);
    if (!resolvedRelativePath || resolvedRelativePath === ".." ||
      resolvedRelativePath.startsWith(".." + path.sep) || path.isAbsolute(resolvedRelativePath)) {
      result += tag;
      cursor = match.index + match[0].length;
      continue;
    }

    let stat;
    try {
      stat = await fs.promises.stat(assetPath);
    } catch (error) {
      if (error && error.code === "ENOENT") {
        result += tag;
        cursor = match.index + match[0].length;
        continue;
      }
      throw error;
    }
    if (!stat.isFile()) {
      result += tag;
      cursor = match.index + match[0].length;
      continue;
    }

    const version = Math.trunc(stat.mtimeMs).toString(36) + "-" + stat.size.toString(36);
    const existingQuery = queryIndex === -1 ? "" : sourceWithoutHash.slice(queryIndex + 1);
    const queryParts = existingQuery.split("&").filter(function (part) {
      return part && part.split("=", 1)[0] !== "report-asset";
    });
    queryParts.push("report-asset=" + encodeURIComponent(version));
    const versionedUrl = assetReferencePath + "?" + queryParts.join("&") + hash;
    tag = tag.replace(attribute, function (_attribute, quote) {
      return attributeName + "=" + quote + versionedUrl + quote;
    });
    result += tag;
    cursor = match.index + match[0].length;
  }

  return result + html.slice(cursor);
}

function resolveHtmlPath(root, requestPath) {
  const relativePath = String(requestPath || "").replace(/^\/+/, "");
  if (!relativePath || !relativePath.toLowerCase().endsWith(".html")) return null;

  const target = path.resolve(root, relativePath);
  if (target !== root && target.startsWith(root + path.sep)) return target;
  return null;
}

module.exports = {
  PWA_ASSET_VERSION,
  createPwaHtmlHandler,
  injectPwaAssets,
  versionReportAssets
};

const env = require("../config/env");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function csrfMiddleware(req, res, next) {
  if (SAFE_METHODS.has(String(req.method || "GET").toUpperCase())) return next();
  const origin = String(req.get("origin") || "").trim();
  const fetchSite = String(req.get("sec-fetch-site") || "").toLowerCase();
  if (fetchSite === "cross-site") return res.status(403).json({ message: "Cross-site request blocked." });
  if (origin) {
    let parsed;
    try { parsed = new URL(origin); } catch (_error) {
      return res.status(403).json({ message: "Request origin is not allowed." });
    }
    const requestOrigin = req.protocol && req.get("host") ? req.protocol + "://" + req.get("host") : "";
    if (parsed.origin !== origin || (origin !== requestOrigin && !env.corsOrigins.includes(origin))) {
      return res.status(403).json({ message: "Request origin is not allowed." });
    }
    return next();
  }
  const hasSessionCookie = String(req.headers.cookie || "").split(";")
    .some((entry) => entry.trim().startsWith(env.sessionCookieName + "="));
  if (hasSessionCookie) return res.status(403).json({ message: "Request origin is required." });
  next();
}

module.exports = csrfMiddleware;

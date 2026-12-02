const compression = require("compression");

const ASSET_PATH = /\.(?:html|css|js|mjs|svg)$/i;
const notificationStreamPath = "/api/shared/notifications/stream";
const compressAssets = compression({
  threshold: 1024,
  filter(req, res) {
    if (String(req.path || "") === notificationStreamPath || !ASSET_PATH.test(String(req.path || ""))) {
      return false;
    }
    return compression.filter(req, res);
  }
});

function assetCompressionMiddleware(req, res, next) {
  return compressAssets(req, res, next);
}

module.exports = assetCompressionMiddleware;

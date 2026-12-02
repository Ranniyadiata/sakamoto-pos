const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const zlib = require("node:zlib");
const express = require("express");
const assetCompressionMiddleware = require("../backend/middleware/assetCompressionMiddleware");

function get(server, pathname) {
  return new Promise(function (resolve, reject) {
    const request = http.get({
      host: "127.0.0.1",
      port: server.address().port,
      path: pathname,
      headers: { "Accept-Encoding": "gzip" }
    }, function (response) {
      const chunks = [];
      response.on("data", function (chunk) { chunks.push(chunk); });
      response.on("end", function () {
        resolve({
          encoding: response.headers["content-encoding"] || "",
          body: Buffer.concat(chunks)
        });
      });
    });
    request.on("error", reject);
  });
}

test("static text assets compress while the notification stream stays uncompressed", async function () {
  const app = express();
  app.use(assetCompressionMiddleware);
  const assetBody = "window.sakamotoAsset = 'ready';\n".repeat(500);
  app.get("/assets/workspace.js", function (req, res) {
    res.type("application/javascript").send(assetBody);
  });
  app.get("/api/shared/notifications/stream", function (req, res) {
    res.type("text/event-stream").write("event: heartbeat\ndata: {}\n\n");
    res.end();
  });

  const server = await new Promise(function (resolve) {
    const instance = app.listen(0, "127.0.0.1", function () { resolve(instance); });
  });
  try {
    const compressed = await get(server, "/assets/workspace.js");
    assert.equal(compressed.encoding, "gzip");
    assert.equal(zlib.gunzipSync(compressed.body).toString(), assetBody);

    const stream = await get(server, "/api/shared/notifications/stream");
    assert.equal(stream.encoding, "");
    assert.match(stream.body.toString(), /event: heartbeat/);
  } finally {
    await new Promise(function (resolve, reject) {
      server.close(function (error) { error ? reject(error) : resolve(); });
    });
  }
});

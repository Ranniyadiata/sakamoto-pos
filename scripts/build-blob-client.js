const { build } = require("esbuild");
const fs = require("fs");
const path = require("path");

fs.mkdirSync(path.dirname("assets/js/vendor/vercel-blob-client.js"), { recursive: true });

build({
  entryPoints: ["assets/js/vercel-blob-client-entry.js"],
  outfile: "assets/js/vendor/vercel-blob-client.js",
  bundle: true,
  minify: true,
  platform: "browser",
  format: "iife"
}).catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const gitignore = fs.readFileSync(path.join(__dirname, "..", ".gitignore"), "utf8");

test("gitignore excludes local secrets, generated data, logs, uploads, and browser profiles", function () {
  for (const pattern of [".env.*", "tmp/", "tmp-*", ".tmp-*/", "*.log", "assets/uploads/", "*.pem", "*.key", "*.sqlite3"]) {
    assert.ok(gitignore.includes(pattern), "missing ignore pattern " + pattern);
  }
  assert.match(gitignore, /!\.env\.example/);
});

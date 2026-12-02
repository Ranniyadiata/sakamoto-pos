const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");

test("Change Branch modal uses a viewport-sized backdrop above the POS UI", function () {
  const mainEnd = dashboard.indexOf("</main>");
  const modalStart = dashboard.indexOf('<section class="branch-switch-modal"');
  const scriptsStart = dashboard.indexOf('<script src="../../assets/js/api.js');
  const modalStyles = styles.match(/\.branch-switch-modal\s*\{([^}]*)\}/);
  const backdropStyles = styles.match(/\.branch-switch-backdrop\s*\{([^}]*)\}/);

  assert.ok(mainEnd >= 0 && modalStart > mainEnd && modalStart < scriptsStart, "branch modal should be mounted at the page root");
  assert.ok(modalStyles, "branch modal styles should be present");
  assert.match(modalStyles[1], /position:\s*fixed/);
  assert.match(modalStyles[1], /inset:\s*0/);
  assert.match(modalStyles[1], /z-index:\s*60000/);
  assert.ok(backdropStyles, "branch backdrop styles should be present");
  assert.match(backdropStyles[1], /position:\s*fixed/);
  assert.match(backdropStyles[1], /inset:\s*0/);
  assert.match(backdropStyles[1], /z-index:\s*0/);
  assert.match(dashboard, /change-branch-backdrop=1/);
});

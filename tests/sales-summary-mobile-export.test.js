const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Sales Summary mobile Export matches the Sale-by-Item compact control", () => {
  const script = read("assets/js/sales-summary-report.js");
  const mobileStyles = script.slice(script.lastIndexOf("@media(min-width:320px) and (max-width:480px)"));

  assert.match(mobileStyles, /\.system-export-wrapper\{[\s\S]*?flex:0 0 62px!important;[\s\S]*?width:62px!important;[\s\S]*?transform:none!important;/);
  assert.match(mobileStyles, /\.system-select-button,[\s\S]*?width:62px!important;[\s\S]*?height:28px!important;[\s\S]*?padding:0 17px 0 7px!important;[\s\S]*?font-size:\.64rem!important;/);
  assert.match(mobileStyles, /\.system-select-button::after,[\s\S]*?right:9px!important;[\s\S]*?width:5px!important;[\s\S]*?height:5px!important;[\s\S]*?border-right:1px solid #20242a!important;[\s\S]*?transform:translateY\(-78%\) rotate\(45deg\)!important;/);
});

test("Sales Summary mobile Displayed Fields chevron sits closer to its label", () => {
  const script = read("assets/js/sales-summary-report.js");
  const mobileStyles = script.slice(script.indexOf("@media(min-width:320px) and (max-width:480px)"));

  assert.match(mobileStyles, /\.fields-wrapper,[\s\S]*?\.fields-button\{[\s\S]*?width:116px!important;[\s\S]*?min-width:116px!important;[\s\S]*?max-width:116px!important;/);
});

test("Sales Summary mobile Displayed Fields panel always opens below the button", () => {
  const script = read("assets/js/sales-summary-report.js");

  assert.match(script, /const spaceBelow = Math\.max\(0, window\.innerHeight - buttonRect\.bottom - 20\);[\s\S]*?fieldsWrapper\.classList\.remove\("mobile-menu-above"\);[\s\S]*?Math\.min\(desiredHeight, spaceBelow\)/);
  assert.match(script, /\.fields-wrapper\.open>\.fields-panel\{[\s\S]*?top:calc\(100% \+ 8px\)!important;[\s\S]*?bottom:auto!important;/);
  assert.doesNotMatch(script, /fieldsWrapper\.classList\.toggle\("mobile-menu-above",\s*openAbove\)/);
});

test("Owner and Manager Sales Summary pages reference the mobile Export fix", () => {
  for (const page of [
    "views/owner/reports/sales-summary.html",
    "views/manager/reports/Sales-summary.html"
  ]) {
    assert.match(read(page), /fields-panel-opens-down-20261024-1/);
  }
});

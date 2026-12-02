const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const wrapperRoot = path.join(root, "cashier-android");

function read(relativePath) {
  return fs.readFileSync(path.join(wrapperRoot, relativePath), "utf8");
}

test("cashier wrapper uses Capacitor 8 without a hardcoded backend", function () {
  const packageJson = JSON.parse(read("package.json"));
  const config = JSON.parse(read("capacitor.config.json"));

  assert.equal(packageJson.dependencies["@capacitor/core"], "8.4.1");
  assert.equal(packageJson.dependencies["@capacitor/android"], "8.4.1");
  assert.equal(config.appId, "com.sakamotopos.cashier");
  assert.equal(config.webDir, "www");
  assert.equal(config.server && config.server.url, undefined);
});

test("native configuration loads the existing cashier route at runtime", function () {
  const configuration = read("android/app/src/main/java/com/sakamotopos/cashier/ServerConfiguration.java");
  const settings = read("android/app/src/main/java/com/sakamotopos/cashier/ServerSettingsActivity.java");
  const activity = read("android/app/src/main/java/com/sakamotopos/cashier/MainActivity.java");

  assert.match(configuration, /CASHIER_PATH = "\/views\/cashier\/dashboard\.html"/);
  assert.match(configuration, /SharedPreferences/);
  assert.match(settings, /ServerConfiguration\.setServerUrl/);
  assert.match(activity, /\.setServerUrl\(serverUrl\)/);
  assert.match(activity, /\.setStartPath\(ServerConfiguration\.CASHIER_PATH\)/);
  assert.doesNotMatch(activity, /192\.168\.\d+\.\d+/);
});

test("Android wrapper enforces cashier tablet behavior", function () {
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const variables = read("android/variables.gradle");
  const activity = read("android/app/src/main/java/com/sakamotopos/cashier/MainActivity.java");

  assert.match(manifest, /android:screenOrientation="sensorLandscape"/);
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(manifest, /android\.permission\.ACCESS_NETWORK_STATE/);
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.match(variables, /minSdkVersion = 29/);
  assert.match(activity, /controller\.hide\(WindowInsetsCompat\.Type\.systemBars\(\)\)/);
  assert.match(activity, /FLAG_KEEP_SCREEN_ON/);
  assert.match(activity, /scheduleWithFixedDelay/);
  assert.match(activity, /createPrintDocumentAdapter/);
});

test("Android tablet POS keeps equal panel heights and internal scrolling", function () {
  const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const tabletStart = styles.indexOf("/* Fluid cashier layout for the supported tablet viewport range. */");
  const tabletEnd = styles.indexOf("/* Reinforce the same proportional tracks", tabletStart);
  const tabletStyles = styles.slice(tabletStart, tabletEnd);

  assert.ok(tabletStart >= 0);
  assert.match(tabletStyles, /@media \(min-width:\s*768px\) and \(max-width:\s*1366px\)/);
  assert.doesNotMatch(tabletStyles, /any-pointer|pointer:\s*coarse|hover:\s*none/);
  assert.match(tabletStyles, /grid-template-columns:[\s\S]*minmax\(0, 1fr\)[\s\S]*minmax\(0, 1\.9fr\)[\s\S]*minmax\(0, 1\.15fr\)/);
  assert.match(tabletStyles, /grid-template-rows:\s*minmax\(0, 1fr\)\s*!important/);
  assert.match(tabletStyles, /align-items:\s*stretch\s*!important/);
  assert.match(tabletStyles, /grid-template-areas:\s*"products sale payment"/);
  assert.match(tabletStyles, /\.product-panel \{[\s\S]*height:\s*100%\s*!important[\s\S]*align-self:\s*stretch\s*!important/);
  assert.match(tabletStyles, /\.sale-panel \{[\s\S]*height:\s*100%\s*!important[\s\S]*align-self:\s*stretch\s*!important/);
  assert.match(tabletStyles, /\.inline-product-list \{[\s\S]*height:\s*100%\s*!important[\s\S]*overflow-y:\s*auto\s*!important/);
  assert.match(tabletStyles, /\.cart-scroll-area[\s\S]*overflow:\s*auto\s*!important/);
  assert.match(tabletStyles, /\.payment-panel \{[\s\S]*height:\s*100%\s*!important[\s\S]*display:\s*flex\s*!important[\s\S]*flex-direction:\s*column\s*!important[\s\S]*overflow-y:\s*hidden\s*!important/);
  assert.match(tabletStyles, /\.payment-panel \{[\s\S]*block-size:\s*100%\s*!important[\s\S]*max-block-size:\s*100%\s*!important[\s\S]*justify-self:\s*stretch\s*!important/);
  assert.match(tabletStyles, /\.payment-panel-content \{[\s\S]*height:\s*auto\s*!important[\s\S]*block-size:\s*auto\s*!important[\s\S]*flex:\s*1 1 auto\s*!important[\s\S]*overflow-y:\s*auto\s*!important/);
  assert.match(tabletStyles, /\.tender-summary \{[\s\S]*flex:\s*0 0 auto\s*!important[\s\S]*flex-direction:\s*column\s*!important/);
  assert.match(tabletStyles, /\.payment-box \{[\s\S]*flex:\s*1 0 auto\s*!important[\s\S]*display:\s*flex\s*!important[\s\S]*flex-direction:\s*column\s*!important[\s\S]*align-content:\s*stretch\s*!important/);
  assert.match(tabletStyles, /\.payment-box \{[\s\S]*overflow:\s*visible\s*!important/);
  assert.match(tabletStyles, /\.keypad \{[\s\S]*order:\s*5\s*!important/);
  assert.match(tabletStyles, /\.keypad:not\(\[hidden\]\)[\s\S]*flex:\s*1 0 clamp\(9rem, 25dvh, 12rem\)\s*!important[\s\S]*gap:\s*clamp/);
  assert.match(tabletStyles, /\.keypad:not\(\[hidden\]\)[\s\S]*width:\s*100%\s*!important[\s\S]*max-width:\s*none\s*!important/);
  assert.match(tabletStyles, /\.keypad:not\(\[hidden\]\)[\s\S]*margin-bottom:\s*0\s*!important[\s\S]*padding-bottom:\s*0\s*!important/);
  assert.match(tabletStyles, /\.keypad \.key-button[\s\S]*height:\s*100%\s*!important[\s\S]*min-height:\s*0\s*!important/);
  assert.match(tabletStyles, /\.payment-panel > \.checkout-actions[\s\S]*position:\s*static\s*!important[\s\S]*flex:\s*0 0 auto\s*!important[\s\S]*margin-top:\s*0\s*!important/);
  assert.doesNotMatch(tabletStyles, /^\s*(?:width|height):\s*\d+px/m);

  const methods = dashboard.indexOf('class="payment-methods"');
  const amount = dashboard.indexOf('class="payment-field"');
  const quickCash = dashboard.indexOf('class="quick-cash"');
  const keypad = dashboard.indexOf('class="keypad"');
  const completeSale = dashboard.indexOf('data-complete-sale');
  assert.match(dashboard, /cashier\.css\?v=desktop-confirm-sale-modal-1/);
  assert.match(dashboard, /class="payment-panel-content"/);
  assert.match(dashboard, /<\/div>\s*<div class="checkout-actions">\s*<button[^>]+data-complete-sale/);
  assert.ok(methods < amount && amount < quickCash && quickCash < keypad && keypad < completeSale);
});

test("desktop tender rail is compact and remains vertically scrollable", function () {
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const desktopStart = styles.indexOf("/* Desktop/laptop tender rail:");
  const desktopStyles = styles.slice(desktopStart);

  assert.ok(desktopStart >= 0);
  assert.match(desktopStyles, /@media \(min-width: 1024px\)/);
  assert.match(desktopStyles, /\.payment-panel-content \{[\s\S]*overflow-y:\s*auto\s*!important/);
  assert.match(desktopStyles, /\.keypad:not\(\[hidden\]\) \{[\s\S]*grid-template-rows:\s*repeat\(4, clamp/);
});

test("desktop cart fits all columns while preserving overflow scrolling", function () {
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const desktopStart = styles.indexOf("/* Desktop/laptop cart:");
  const desktopStyles = styles.slice(desktopStart);

  assert.ok(desktopStart >= 0);
  assert.match(desktopStyles, /\.cart-scroll-area \{[\s\S]*overflow-x:\s*auto\s*!important[\s\S]*overflow-y:\s*auto\s*!important/);
  assert.match(desktopStyles, /\.pos-cart-table \{[\s\S]*width:\s*100%\s*!important[\s\S]*min-width:\s*0\s*!important[\s\S]*table-layout:\s*fixed\s*!important/);
  assert.match(desktopStyles, /thead tr,[\s\S]*tbody tr:not\(\.empty-cart-row\) \{[\s\S]*grid-template-columns:[\s\S]*minmax\(0, 30fr\)[\s\S]*minmax\(0, 26fr\)/);
  assert.match(desktopStyles, /thead th \{[\s\S]*white-space:\s*nowrap\s*!important[\s\S]*word-break:\s*keep-all\s*!important/);
});

test("desktop manager authorization modal fits its content and keeps overflow scrolling", function () {
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const desktopStart = styles.indexOf("/* Desktop/laptop void dialogs:");
  const desktopStyles = styles.slice(desktopStart);

  assert.ok(desktopStart >= 0);
  assert.match(desktopStyles, /@media \(min-width: 1024px\)/);
  assert.match(desktopStyles, /data-manager-authorization-modal[\s\S]*> \.manager-authorization-card/);
  assert.match(desktopStyles, /height:\s*auto\s*!important[\s\S]*flex:\s*0 1 auto\s*!important/);
  assert.match(desktopStyles, /max-height:\s*calc\(100dvh - 48px\)\s*!important[\s\S]*overflow-y:\s*auto\s*!important/);
});

test("desktop void item modal fits its content and keeps overflow scrolling", function () {
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const desktopStart = styles.indexOf("/* Desktop/laptop void dialogs:");
  const desktopStyles = styles.slice(desktopStart);

  assert.match(desktopStyles, /data-void-item-modal[\s\S]*> \.void-item-card/);
  assert.match(desktopStyles, /\.void-item-card \{[\s\S]*height:\s*auto\s*!important[\s\S]*flex:\s*0 1 auto\s*!important/);
  assert.match(desktopStyles, /\.void-item-card \{[\s\S]*max-height:\s*calc\(100dvh - 48px\)\s*!important[\s\S]*overflow-y:\s*auto\s*!important/);
});

test("desktop checkout modal backdrop covers the full browser viewport", function () {
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const desktopStart = styles.indexOf("/* Desktop/laptop void dialogs:");
  const desktopStyles = styles.slice(desktopStart);

  assert.match(desktopStyles, /\.checkout-modal:not\(\[hidden\]\) \{[\s\S]*position:\s*fixed\s*!important[\s\S]*inset:\s*0\s*!important/);
  assert.match(desktopStyles, /\.checkout-modal:not\(\[hidden\]\) \{[\s\S]*width:\s*100vw\s*!important[\s\S]*height:\s*100dvh\s*!important[\s\S]*max-width:\s*none\s*!important/);
  assert.match(desktopStyles, /> \.checkout-modal-backdrop \{[\s\S]*position:\s*fixed\s*!important[\s\S]*inset:\s*0\s*!important/);
});

test("desktop confirm sale modal uses a readable content-sized card", function () {
  const styles = fs.readFileSync(path.join(root, "views/cashier/assets/cashier.css"), "utf8");
  const desktopStart = styles.indexOf("/* Desktop/laptop void dialogs:");
  const desktopStyles = styles.slice(desktopStart);

  assert.match(desktopStyles, /data-sale-confirmation-modal[\s\S]*> \.sale-confirmation-card/);
  assert.match(desktopStyles, /\.sale-confirmation-card \{[\s\S]*width:\s*min\(520px, calc\(100vw - 48px\)\)\s*!important/);
  assert.match(desktopStyles, /\.sale-confirmation-card \{[\s\S]*height:\s*auto\s*!important[\s\S]*flex:\s*0 1 auto\s*!important/);
  assert.match(desktopStyles, /\.sale-confirmation-card \{[\s\S]*overflow-y:\s*auto\s*!important/);
});

test("connection fallback and native receipt bridge are packaged", function () {
  const fallback = read("www/index.html");
  const wrapper = read("www/wrapper.js");
  const nativeBridge = read("www/native-bridge.js");

  assert.match(fallback, /Cashier server unavailable/);
  assert.match(wrapper, /retryConnection/);
  assert.match(wrapper, /openServerSettings/);
  assert.match(nativeBridge, /window\.print = function/);
  assert.match(nativeBridge, /window\.SakamotoNative\.printHtml/);
});

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { spawn } = require("child_process");
const { pathToFileURL } = require("url");
const qrFactory = require("qrcode-generator");
const { getCustomerReceiptDetail } = require("./customerReceiptService");

const receiptQrScript = fs.readFileSync(path.resolve(__dirname, "../../assets/js/receipt-qr.js"), "utf8");
const receiptRendererScript = fs.readFileSync(path.resolve(__dirname, "../../assets/js/receipt-renderer.js"), "utf8");
const CHROME_TIMEOUT_MS = 30000;
let chromiumModulePromise = null;

async function downloadCustomerReceiptPdf(user, identifier) {
  const result = await getCustomerReceiptDetail(user, identifier);
  const receipt = result.receipt;
  const receiptNumber = receipt.receiptNumber || receipt.receipt_number || "receipt";
  const buffer = await renderCustomerReceiptPdf(receipt, result.receiptConfiguration || {});
  return {
    buffer,
    filename: "Receipt-" + String(receiptNumber).replace(/[^A-Za-z0-9._-]/g, "-") + ".pdf",
    mimeType: "application/pdf"
  };
}

async function renderCustomerReceiptPdf(receipt, receiptConfiguration) {
  return renderHtmlPdf(renderReceiptHtml(receipt, receiptConfiguration || {}));
}

function renderReceiptHtml(receipt, receiptConfiguration) {
  const window = {
    localStorage: { getItem: function () { return null; } },
    location: { search: "" },
    qrcode: qrFactory
  };
  const context = { window, URL, console };
  vm.runInNewContext(receiptQrScript, context, { filename: "receipt-qr.js" });
  vm.runInNewContext(receiptRendererScript, context, { filename: "receipt-renderer.js" });
  return window.SakamotoReceiptRenderer.generateReceiptHTML(receipt, {
    receiptConfiguration,
    title: "E-Receipt " + (receipt.receiptNumber || receipt.receipt_number || "Receipt")
  });
}

async function renderHtmlPdf(html, runtime) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sakamoto-receipt-pdf-"));
  const htmlPath = path.join(directory, "receipt.html");
  const pdfPath = path.join(directory, "receipt.pdf");
  const userDataPath = path.join(directory, "chrome-profile");
  fs.writeFileSync(htmlPath, htmlWithExactPrintLayout(html));

  try {
    if (process.env.VERCEL === "1") {
      return await renderServerlessHtmlPdf(pathToFileURL(htmlPath).href, runtime);
    }

    const chromePath = findChromeExecutable();
    if (!chromePath) throw new Error("Google Chrome or Microsoft Edge is required to download receipt PDFs.");
    await runChromePdf(chromePath, htmlPath, pdfPath, userDataPath);
    if (!fs.existsSync(pdfPath)) throw new Error("The browser did not create the receipt PDF.");
    const pdf = fs.readFileSync(pdfPath);
    if (pdf.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new Error("The browser created an invalid receipt PDF.");
    }
    return pdf;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

async function renderServerlessHtmlPdf(htmlUrl, runtime) {
  const chromiumModule = runtime && runtime.chromium || await loadChromiumModule();
  const chromium = chromiumModule.default || chromiumModule;
  const playwright = runtime && runtime.playwright || require("playwright-core");
  const executablePath = await chromium.executablePath();
  const browser = await playwright.chromium.launch({
    args: chromium.args,
    executablePath,
    headless: true
  });
  try {
    const page = await browser.newPage();
    await page.goto(htmlUrl, { waitUntil: "load", timeout: CHROME_TIMEOUT_MS });
    const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true }));
    if (pdf.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new Error("The browser created an invalid receipt PDF.");
    }
    return pdf;
  } finally {
    await browser.close();
  }
}

function loadChromiumModule() {
  if (!chromiumModulePromise) {
    chromiumModulePromise = import("@sparticuz/chromium").catch(function (error) {
      chromiumModulePromise = null;
      throw error;
    });
  }
  return chromiumModulePromise;
}

function htmlWithExactPrintLayout(html) {
  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/i);
  if (!styleMatch) throw new Error("Receipt renderer did not provide print styles.");
  const printStyles = extractPrintStyles(styleMatch[1]);
  const pageWidthMatch = styleMatch[1].match(/@page\{size:([^ ]+)\s+auto;margin:0\}/);
  if (!printStyles || !pageWidthMatch) throw new Error("Receipt renderer print page settings are unavailable.");

  const printStyleTag = "<style>" + printStyles +
    "@media print{.receipt-paper{transform:none!important;left:auto!important;right:auto!important}}</style>";
  const pageWidth = pageWidthMatch[1];
  const measureScript = "<script>(function(){window.addEventListener('load',function(){" +
    "var receipt=document.querySelector('.receipt-paper');if(!receipt)return;" +
    "var height=Math.ceil(receipt.getBoundingClientRect().height+1);" +
    "var pageStyle=document.createElement('style');" +
    "pageStyle.textContent='@page{size:" + pageWidth + " '+height+'px;margin:0}';" +
    "document.head.appendChild(pageStyle);" +
    "},{once:true});})();</script>";

  return html
    .replace("</head>", printStyleTag + "</head>")
    .replace("</body>", measureScript + "</body>");
}

function extractPrintStyles(css) {
  const marker = "@media print{";
  const start = css.indexOf(marker);
  if (start < 0) return "";
  const openBrace = start + marker.length - 1;
  let depth = 1;
  for (let index = openBrace + 1; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    else if (css[index] === "}") depth -= 1;
    if (depth === 0) return css.slice(openBrace + 1, index);
  }
  throw new Error("Receipt renderer print styles are incomplete.");
}

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.EDGE_PATH,
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ].filter(Boolean);
  return candidates.find(function (candidate) { return fs.existsSync(candidate); }) || "";
}

function runChromePdf(chromePath, htmlPath, pdfPath, userDataPath) {
  return new Promise(function (resolve, reject) {
    const child = spawn(chromePath, [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--user-data-dir=" + userDataPath,
      "--print-to-pdf=" + pdfPath,
      "--print-to-pdf-no-header",
      pathToFileURL(htmlPath).href
    ], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let standardError = "";
    let timedOut = false;
    const timer = setTimeout(function () {
      timedOut = true;
      child.kill();
    }, CHROME_TIMEOUT_MS);
    child.stderr.on("data", function (chunk) {
      standardError += chunk.toString();
    });
    child.on("error", function (error) {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", function (code) {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error("Receipt PDF generation timed out."));
      } else if (code !== 0) {
        reject(new Error("Receipt PDF generation failed: " + standardError.slice(-1000)));
      } else {
        resolve();
      }
    });
  });
}

function pdfText(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/₱/g, "PHP ")
    .replace(/[•·]/g, "|")
    .replace(/[–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[^\u0000-\u00FF]/g, "");
}

module.exports = {
  downloadCustomerReceiptPdf,
  __test: { renderCustomerReceiptPdf, renderReceiptHtml, renderHtmlPdf, renderServerlessHtmlPdf, htmlWithExactPrintLayout, extractPrintStyles, pdfText }
};

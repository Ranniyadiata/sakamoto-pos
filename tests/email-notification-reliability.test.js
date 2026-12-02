const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const nodemailer = require("nodemailer");

const root = path.join(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("shared email delivery has bounded timeout, retry, and delivery logging", function () {
  const service = read("backend/services/emailService.js");
  const env = read("backend/config/env.js");
  const example = read(".env.example");

  assert.match(env, /timeoutMs:\s*Number\(process\.env\.MAIL_TIMEOUT_MS/);
  assert.match(env, /retryCount:\s*Number\(process\.env\.MAIL_RETRY_COUNT/);
  assert.match(env, /mailer:\s*process\.env\.MAIL_MAILER \|\| "smtp"/);
  assert.match(env, /host:\s*process\.env\.MAIL_HOST \|\| "smtp-relay\.brevo\.com"/);
  assert.match(env, /port:\s*Number\(process\.env\.MAIL_PORT \|\| 587\)/);
  assert.match(env, /username:\s*process\.env\.MAIL_USERNAME \|\| ""/);
  assert.match(env, /password:\s*process\.env\.MAIL_PASSWORD \|\| ""/);
  assert.match(env, /encryption:\s*String\(process\.env\.MAIL_ENCRYPTION \|\| "tls"\)/);
  assert.match(env, /fromEmail:\s*process\.env\.MAIL_FROM_ADDRESS \|\| ""/);
  assert.match(env, /purchaseOrderFromEmail:\s*process\.env\.PURCHASE_ORDER_FROM_EMAIL \|\| process\.env\.PURCHASING_EMAIL \|\| ""/);
  assert.match(env, /fromName:\s*process\.env\.MAIL_FROM_NAME \|\| "ConveniPOS AI"/);
  assert.match(env, /purchaseOrderFromName:\s*process\.env\.PURCHASE_ORDER_FROM_NAME \|\| process\.env\.PURCHASING_FROM_NAME/);
  assert.equal(env.includes("re" + "send:"), false);
  assert.match(service, /function senderAddress\(\)/);
  assert.match(service, /function senderName\(\)/);
  assert.match(service, /function senderEmail\(\)/);
  assert.match(service, /function senderProfileFor/);
  assert.match(service, /settings\.businessDocument/);
  assert.match(example, /MAIL_MAILER=smtp/);
  assert.match(example, /MAIL_HOST=smtp-relay\.brevo\.com/);
  assert.match(example, /MAIL_PORT=587/);
  assert.match(example, /MAIL_USERNAME=<MY_BREVO_SMTP_LOGIN>/);
  assert.match(example, /MAIL_PASSWORD=<MY_BREVO_SMTP_KEY>/);
  assert.match(example, /MAIL_ENCRYPTION=tls/);
  assert.match(example, /MAIL_FROM_ADDRESS=<MY_VERIFIED_SENDER_EMAIL>/);
  assert.match(example, /MAIL_FROM_NAME="ConveniPOS AI"/);
  assert.match(example, /PURCHASE_ORDER_FROM_EMAIL=/);
  assert.match(example, /PURCHASE_ORDER_FROM_NAME=Sakamoto Purchasing/);
  assert.match(example, /MAIL_TIMEOUT_MS=15000/);
  assert.match(example, /MAIL_RETRY_COUNT=2/);
  assert.match(service, /function withEmailRetry/);
  assert.match(service, /connectionTimeout:\s*mailTimeoutMs\(\)/);
  assert.match(service, /greetingTimeout:\s*mailTimeoutMs\(\)/);
  assert.match(service, /socketTimeout:\s*mailTimeoutMs\(\)/);
  assert.match(service, /logEmailDelivery\("sent"/);
  assert.match(service, /logEmailDelivery\("failed"/);
  assert.match(service, /function emailProviderDiagnostics/);
  assert.match(service, /function isSmtpConfigured/);
  assert.doesNotMatch(service, /https\.request/);
  assert.match(service, /assets", "images", "sakamoto\.png"/);
  assert.match(service, /function localLogoCid/);
  assert.match(service, /function applyLocalLogoAttachment/);
  assert.match(service, /content_id:\s*LOCAL_LOGO_CONTENT_ID/);
});

test("mail transport uses Brevo-compatible SMTP from environment", function () {
  const service = read("backend/services/emailService.js");

  assert.match(service, /host: env\.mail\.host/);
  assert.match(service, /port: env\.mail\.port/);
  assert.match(service, /secure: encryption === "ssl"/);
  assert.match(service, /requireTLS: encryption === "tls"/);
  assert.match(service, /user: env\.mail\.username/);
  assert.match(service, /pass: env\.mail\.password/);
  assert.doesNotMatch(service, /service:\s*"gmail"/);
});

test("purchase order emails reuse the shared hardened sender", function () {
  const service = read("backend/services/purchaseOrderService.js");

  assert.match(service, /sendRawEmail/);
  assert.doesNotMatch(service, /nodemailer/);
  assert.doesNotMatch(service, /createTransport/);
  assert.match(service, /sendRawEmail\([\s\S]*"Purchase order email", user\)/);
  assert.match(service, /businessDocument:\s*true/);
  assert.match(service, /recipientType:\s*"supplier"/);
  assert.match(service, /const replyTo = purchaseOrderReplyToFor\(user\)/);
  assert.match(service, /replyTo,/);
  assert.match(service, /supplierPurchaseOrderEmailText/);
  assert.match(service, /attachment\.buffer\.toString\("base64"\)/);
  assert.match(service, /function purchaseOrderPdfFilename\(order\)/);
  assert.match(service, /filename: purchaseOrderPdfFilename\(order\)/);
});

test("user-triggered emails do not globally inject Reply-To or actor template blocks", function () {
  const emailService = read("backend/services/emailService.js");
  const notificationService = read("backend/services/notificationService.js");
  const businessReportService = read("backend/services/businessReportEmailService.js");

  assert.match(emailService, /function sendEmail\(emailPayload\)/);
  assert.match(emailService, /function prepareEmailPayload\(emailPayload, actor, label\)/);
  assert.match(emailService, /const skipBranding = Boolean\(payload\.skipBranding \|\| payload\.businessDocument\)/);
  assert.match(emailService, /if \(!skipBranding\) \{\s*applyBranding\(payload, metadata\);\s*applyLocalLogoAttachment\(payload\);\s*\}/);
  assert.doesNotMatch(emailService, /applyReplyToFromActor\(payload, actor, label\)/);
  assert.match(emailService, /emailMetadata/);
  assert.match(emailService, /function actorMetadata\(actor\)/);
  assert.match(emailService, /function applyBranding\(payload, metadata\)/);
  assert.match(emailService, /\.replace\("<!--EMAIL_ACTOR_DETAILS-->", ""\)/);
  assert.match(notificationService, /enqueueNotificationEmailDeliveries\([\s\S]*emailProfile,[\s\S]*recipients,[\s\S]*actor: await notificationActor\(notification\)/);
  assert.match(notificationService, /SELECT users\.id,[\s\S]*users\.email,[\s\S]*roles\.name AS role/);
  assert.match(businessReportService, /deliverBusinessReportEmail\([\s\S]*}, user\)/);
});

test("central email service injects business branding and footer", function () {
  const emailService = read("backend/services/emailService.js");

  assert.match(emailService, /const BRAND_NAME = "Sakamoto Convenience Store"/);
  assert.match(emailService, /data-sakamoto-email="true"/);
  assert.match(emailService, /role="presentation" width="100%"/);
  assert.match(emailService, /role="presentation" width="600"/);
  assert.match(emailService, /alt="Sakamoto Convenience Store"/);
  assert.match(emailService, /border-top:1px solid #dddddd;padding:30px/);
  assert.match(emailService, /return "Sakamoto Convenience Store"/);
  assert.doesNotMatch(emailService, /POS System Notification/);
  assert.doesNotMatch(emailService, /This email was automatically generated by the/);
  assert.doesNotMatch(emailService, /Please do not reply directly to this email/);
});

test("MAIL_USERNAME is provider auth only and does not become the global sender", async function () {
  const originalEnv = Object.assign({}, process.env);
  const originalCreateTransport = nodemailer.createTransport;
  const captured = [];

  process.env.MAIL_MAILER = "smtp";
  process.env.MAIL_HOST = "smtp-relay.brevo.com";
  process.env.MAIL_PORT = "587";
  process.env.MAIL_USERNAME = "brevo-smtp-login";
  process.env.MAIL_PASSWORD = "test-brevo-smtp-key";
  process.env.MAIL_ENCRYPTION = "tls";
  process.env.MAIL_FROM_ADDRESS = "notifications@sakamotoconvenience.me";
  process.env.MAIL_FROM_NAME = "ConveniPOS AI";
  process.env.PURCHASE_ORDER_FROM_EMAIL = "purchasing@sakamotoconvenience.me";
  process.env.PURCHASE_ORDER_FROM_NAME = "Sakamoto Purchasing";
  delete process.env.EMAIL_LOGO_URL;

  delete require.cache[require.resolve("../backend/config/env")];
  delete require.cache[require.resolve("../backend/services/emailService")];

  nodemailer.createTransport = function (transportConfig) {
    assert.equal(transportConfig.host, "smtp-relay.brevo.com");
    assert.equal(transportConfig.port, 587);
    assert.equal(transportConfig.secure, false);
    assert.equal(transportConfig.requireTLS, true);
    assert.equal(transportConfig.auth.user, "brevo-smtp-login");
    assert.equal(transportConfig.auth.pass, "test-brevo-smtp-key");
    return {
      sendMail(payload) {
        captured.push(payload);
        return Promise.resolve({ messageId: "email_test_id" });
      }
    };
  };

  try {
    const {
      sendCustomerOtpEmail,
      sendEmployeeInvitationEmail,
      sendNotificationEmail,
      sendPasswordResetEmail,
      sendRawEmail
    } = require("../backend/services/emailService");
    await sendNotificationEmail({
      alertName: "Low Stock Alert",
      title: "Low stock",
      message: "Low stock message",
      branch: "Main"
    }, [{ email: "owner@example.com" }], { email: "sakamotoowner@gmail.com", fullName: "Owner", role: "owner" });

    await sendRawEmail({
      to: ["supplier@example.com"],
      subject: "Purchase Order PO-1",
      text: "PO",
      html: "<p>PO</p>",
      businessDocument: true,
      recipientType: "supplier",
      replyTo: "sakamotoowner@gmail.com"
    }, "Purchase order email", { email: "sakamotoowner@gmail.com", fullName: "Owner", role: "owner" });

    await sendRawEmail({
      to: ["owner@example.com"],
      subject: "Internal PO update",
      text: "PO internal",
      html: "<p>PO internal</p>",
      businessDocument: true
    }, "Internal purchase order notification", { email: "sakamotoowner@gmail.com", fullName: "Owner", role: "owner" });

    await sendPasswordResetEmail({
      email: "staff@example.com",
      name: "Staff User"
    }, "123456");

    await sendCustomerOtpEmail({
      email: "customer@example.com",
      name: "Customer User",
      otp: "654321",
      expiresInMinutes: 10
    });

    await sendEmployeeInvitationEmail({
      email: "employee@example.com",
      name: "Employee User",
      role: "cashier",
      branchAccess: "Main Branch"
    }, "https://app.example.com/activate/example-token");
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    process.env = originalEnv;
    delete require.cache[require.resolve("../backend/config/env")];
    delete require.cache[require.resolve("../backend/services/emailService")];
  }

  assert.equal(captured[0].from, "ConveniPOS AI <notifications@sakamotoconvenience.me>");
  assert.equal(captured[0].replyTo, undefined);
  assert.match(captured[0].html, /alt="Sakamoto Convenience Store"/);
  assert.match(captured[0].html, /cid:sakamoto-email-logo/);
  assert.doesNotMatch(captured[0].html, /data:image\/png;base64/);
  assert.equal(captured[0].attachments[0].filename, "sakamoto.png");
  assert.equal(captured[0].attachments[0].cid, "sakamoto-email-logo");
  assert.ok(captured[0].html.length < 102000);
  assert.doesNotMatch(captured[0].html, /POS System Notification/);
  assert.doesNotMatch(captured[0].html, /background:#111827/);
  assert.equal(captured[1].from, "Sakamoto Purchasing <purchasing@sakamotoconvenience.me>");
  assert.equal(captured[1].replyTo, "sakamotoowner@gmail.com");
  assert.equal(captured[2].from, "Sakamoto Purchasing <purchasing@sakamotoconvenience.me>");
  assert.equal(captured[2].replyTo, undefined);
  assert.equal(captured[3].subject, "Verify your Sakamoto password reset");
  assert.match(captured[3].html, /Verification Code/);
  assert.match(captured[3].html, /123456/);
  assert.equal(captured[4].subject, "Your Sakamoto Customer OTP");
  assert.match(captured[4].html, /654321/);
  assert.equal(captured[5].subject, "Welcome to Sakamoto Convenience Store");
  assert.match(captured[5].html, /https:\/\/app\.example\.com\/activate\/example-token/);
});

test("Brevo unauthorized IP failures are actionable without exposing raw SMTP errors", async function () {
  const originalEnv = Object.assign({}, process.env);
  const originalCreateTransport = nodemailer.createTransport;

  process.env.NODE_ENV = "test";
  process.env.MAIL_MAILER = "smtp";
  process.env.MAIL_HOST = "smtp-relay.brevo.com";
  process.env.MAIL_PORT = "587";
  process.env.MAIL_USERNAME = "brevo-smtp-login";
  process.env.MAIL_PASSWORD = "test-brevo-smtp-key";
  process.env.MAIL_ENCRYPTION = "tls";
  process.env.MAIL_FROM_ADDRESS = "notifications@sakamotoconvenience.me";

  delete require.cache[require.resolve("../backend/config/env")];
  delete require.cache[require.resolve("../backend/services/emailService")];
  nodemailer.createTransport = function () {
    return {
      sendMail() {
        return Promise.reject(Object.assign(
          new Error("Invalid login: 525 5.7.1 Unauthorized IP address"),
          { code: "EAUTH", responseCode: 525 }
        ));
      }
    };
  };

  try {
    const { sendRawEmail } = require("../backend/services/emailService");
    await assert.rejects(
      sendRawEmail({
        to: ["owner@example.com"],
        subject: "Low stock",
        text: "Low stock",
        html: "<p>Low stock</p>"
      }, "Notification email"),
      function (error) {
        assert.equal(error.status, 502);
        assert.equal(error.code, "BREVO_SMTP_IP_UNAUTHORIZED");
        assert.equal(error.skipSystemNotification, true);
        assert.match(error.publicMessage, /Brevo rejected this server's outbound IP address/);
        assert.match(error.publicMessage, /Settings > Security > Authorized IPs/);
        assert.doesNotMatch(error.publicMessage, /525 5\.7\.1/);
        return true;
      }
    );
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    process.env = originalEnv;
    delete require.cache[require.resolve("../backend/config/env")];
    delete require.cache[require.resolve("../backend/services/emailService")];
  }
});

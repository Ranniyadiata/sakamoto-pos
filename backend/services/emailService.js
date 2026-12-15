const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const env = require("../config/env");
const { httpError } = require("../utils/httpError");

const DEFAULT_MAIL_TIMEOUT_MS = 15000;
const DEFAULT_MAIL_RETRY_COUNT = 2;
const BRAND_NAME = "Sakamoto Convenience Store";
const FOOTER_TEXT = "Sakamoto Convenience Store";
const LOCAL_LOGO_PATH = path.join(__dirname, "..", "..", "assets", "images", "sakamoto.png");
const LOCAL_LOGO_CONTENT_ID = "sakamoto-email-logo";
let localLogoAttachmentContent = "";

function sendEmployeeInvitationEmail(employee, activationLink, actor) {
  const authorizationPin = String(employee.authorizationPin || "").trim();
  const textDetails = [
    "Hello " + employee.name + ",",
    "",
    "An employee account has been created for you.",
    "",
    "Role:",
    employee.role,
    "",
    "Branch Access:",
    employee.branchAccess || "Assigned Branch"
  ];
  if (authorizationPin) {
    textDetails.push(
      "",
      "Authorization PIN:",
      authorizationPin,
      "",
      "Keep this PIN private. It is used to authorize restricted actions."
    );
  }
  const text = textDetails.concat([
    "",
    "To activate your account and create your password, open the activation link below:",
    "",
    activationLink,
    "",
    "If the button or tracked link does not open, copy the address above and paste it into your browser's address bar.",
    "",
    "This activation link will expire in 24 hours.",
    "",
    "If you did not expect this invitation, please ignore this email.",
    "",
    "Sakamoto Convenience Store"
  ]).join("\n");
  const htmlDetails = [];
  if (authorizationPin) {
    htmlDetails.push(
      centeredCodeHtml("Authorization PIN", authorizationPin, "Keep this PIN private. It is used to authorize restricted actions.")
    );
  }
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Welcome to Sakamoto Convenience Store</h2>',
    "<p>Hello " + escapeHtml(employee.name) + ",</p>",
    "<p>An employee account has been created for you.</p>",
    '<table role="presentation" style="margin:20px 0;border-collapse:collapse">',
    "<tr>",
    '<td style="padding:5px 18px 5px 0;vertical-align:top"><strong>Role:</strong></td>',
    '<td style="padding:5px 0">' + escapeHtml(employee.role) + "</td>",
    "</tr>",
    "<tr>",
    '<td style="padding:5px 18px 5px 0;vertical-align:top"><strong>Branch Access:</strong></td>',
    '<td style="padding:5px 0">' + escapeHtml(employee.branchAccess || "Assigned Branch") + "</td>",
    "</tr>",
    "</table>"
  ].concat(htmlDetails, [
    "<p>Click the button below to activate your account and create your password.</p>",
    centeredButtonHtml("Activate Account", activationLink),
    '<p style="font-size:14px;color:#666;margin-top:20px"><strong>If the button does not open:</strong> copy this direct address and paste it into your browser\'s address bar.</p>',
    '<p style="padding:12px;border:1px solid #ddd;border-radius:6px;background:#f7f7f7;color:#333;font-size:13px;line-height:1.5;overflow-wrap:anywhere;word-break:break-all"><code>' + escapeHtml(activationLink) + "</code></p>",
    '<p style="font-size:14px;color:#666">This activation link will expire in 24 hours.</p>',
    '<p style="font-size:14px;color:#666">If you did not expect this invitation, please ignore this email.</p>'
  ]).join(""));

  return sendTransactionalEmail({
    to: [employee.email],
    subject: "Welcome to Sakamoto Convenience Store",
    text,
    html
  }, "Activation email", actor);
}

function sendCustomerOtpEmail(customer, actor) {
  const otp = String(customer.otp || "").trim();
  const expiresInMinutes = Number(customer.expiresInMinutes || 10);
  const text = [
    "Hello " + customer.name + ",",
    "",
    "Use this OTP to activate your Sakamoto customer account:",
    "",
    otp,
    "",
    "This code will expire in " + expiresInMinutes + " minutes.",
    "",
    "If you did not request a customer account, please ignore this email.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Customer Account OTP</h2>',
    "<p>Hello " + escapeHtml(customer.name) + ",</p>",
    "<p>Use this code to activate your Sakamoto customer account.</p>",
    centeredCodeHtml("One-Time Password", otp),
    '<p style="font-size:14px;color:#666">This code will expire in ' + escapeHtml(expiresInMinutes) + " minutes.</p>",
    '<p style="font-size:14px;color:#666">If you did not request a customer account, please ignore this email.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: [customer.email],
    subject: "Your Sakamoto Customer OTP",
    text,
    html
  }, "OTP email", actor);
}

function sendPasswordResetEmail(user, otp, actor) {
  console.log("[EMAIL] Sending OTP email template for password reset — no reset link");
  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const text = [
    "Hello " + name + ",",
    "",
    "We received a request to reset your Sakamoto account password.",
    "",
    "Your verification code is:",
    "",
    otp,
    "",
    "This verification code will expire in 10 minutes.",
    "Do not share this verification code with anyone.",
    "",
    "If you did not request this reset, please ignore this email.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Verify Your Password Reset</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>We received a request to reset your Sakamoto account password.</p>",
    "<p>Your verification code is:</p>",
    centeredCodeHtml("Verification Code", otp, "This verification code will expire in 10 minutes."),
    '<p style="font-size:14px;color:#666">Do not share this verification code with anyone.</p>',
    '<p style="font-size:14px;color:#666">If you did not request this reset, please ignore this email.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: [user.email],
    subject: "Verify your Sakamoto password reset",
    text,
    html
  }, "Password reset OTP email", actor);
}

function sendProfileNameChangedEmail(user, details, actor) {
  const recipientEmails = uniqueEmailList(user && user.email);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const previousName = cleanText(details && details.previousName, "Not set");
  const newName = cleanText(details && details.newName, "Not set");
  const changedAt = dateTimeText(details && details.changedAt);
  const text = [
    "Hello " + name + ",",
    "",
    "Your Sakamoto account profile name was updated.",
    "",
    "Previous name: " + previousName,
    "New name: " + newName,
    "Changed at: " + changedAt,
    "",
    "If you did not make this change, contact your administrator immediately.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Profile Name Updated</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>Your Sakamoto account profile name was updated.</p>",
    detailsTableHtml([
      ["Previous name", previousName],
      ["New name", newName],
      ["Changed at", changedAt]
    ]),
    '<p style="font-size:14px;color:#666">If you did not make this change, contact your administrator immediately.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    subject: "Your Sakamoto profile name was updated",
    text,
    html
  }, "Profile name change email", actor);
}

function sendAccountEmailChangedEmail(user, details, actor) {
  const recipientEmails = uniqueEmailList(user && user.email);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const previousEmail = cleanText(details && details.previousEmail, "Previous email");
  const newEmail = cleanText(details && details.newEmail, user && user.email || "New email");
  const changedAt = dateTimeText(details && details.changedAt);
  const text = [
    "Hello " + name + ",",
    "",
    "Your Sakamoto account email address was updated.",
    "",
    "Previous email: " + previousEmail,
    "New email: " + newEmail,
    "Changed at: " + changedAt,
    "",
    "Future account, notification, and system emails will be sent to this new email address.",
    "",
    "If you did not make this change, contact your administrator immediately.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Account Email Updated</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>Your Sakamoto account email address was updated.</p>",
    detailsTableHtml([
      ["Previous email", previousEmail],
      ["New email", newEmail],
      ["Changed at", changedAt]
    ]),
    '<p style="font-size:14px;color:#666">Future account, notification, and system emails will be sent to this new email address.</p>',
    '<p style="font-size:14px;color:#666">If you did not make this change, contact your administrator immediately.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    subject: "Your Sakamoto account email was updated",
    text,
    html
  }, "Account email change email", actor);
}

function sendAccountEmailChangedOldAddressNotice(user, details, actor) {
  const recipientEmails = uniqueEmailList(user && user.email);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const changedAt = dateTimeText(details && details.changedAt);
  const text = [
    "Hello " + name + ",",
    "",
    "The email address on your Sakamoto account was changed.",
    "",
    "Changed at: " + changedAt,
    "",
    "Future account, notification, and system emails will no longer be sent to this address.",
    "",
    "If you did not make this change, contact your administrator immediately.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Account Email Changed</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>The email address on your Sakamoto account was changed.</p>",
    detailsTableHtml([
      ["Changed at", changedAt]
    ]),
    '<p style="font-size:14px;color:#666">Future account, notification, and system emails will no longer be sent to this address.</p>',
    '<p style="font-size:14px;color:#666">If you did not make this change, contact your administrator immediately.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    subject: "Security notice: Sakamoto account email changed",
    text,
    html
  }, "Account email old address notice", actor);
}

function sendPasswordChangedEmail(user, details, actor) {
  const recipientEmails = uniqueEmailList(user && user.email);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const changedAt = dateTimeText(details && details.changedAt);
  const text = [
    "Hello " + name + ",",
    "",
    "Your Sakamoto account password was changed.",
    "",
    "Changed at: " + changedAt,
    "",
    "For security, this email does not include your old or new password.",
    "If you did not make this change, contact your administrator immediately.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Password Updated</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>Your Sakamoto account password was changed.</p>",
    detailsTableHtml([
      ["User name", name],
      ["Changed at", changedAt]
    ]),
    '<p style="font-size:14px;color:#666">For security, this email does not include your old or new password.</p>',
    '<p style="font-size:14px;color:#666">If you did not make this change, contact your administrator immediately.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    subject: "Your Sakamoto password was updated",
    text,
    html
  }, "Password change email", actor);
}

function sendAuthorizationPinChangedEmail(user, details, actor) {
  const recipientEmails = uniqueEmailList(user && user.email);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const changedAt = dateTimeText(details && details.changedAt);
  const text = [
    "Hello " + name + ",",
    "",
    "Your Sakamoto Authorization PIN was changed.",
    "",
    "Changed at: " + changedAt,
    "",
    "For security, this email does not include your PIN.",
    "If you did not make this change, contact your administrator immediately.",
    "",
    "Sakamoto Convenience Store"
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Authorization PIN Updated</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>Your Sakamoto Authorization PIN was changed.</p>",
    detailsTableHtml([
      ["Changed at", changedAt]
    ]),
    '<p style="font-size:14px;color:#666">For security, this email does not include your PIN.</p>',
    '<p style="font-size:14px;color:#666">If you did not make this change, contact your administrator immediately.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    subject: "Your Sakamoto Authorization PIN was updated",
    text,
    html
  }, "Authorization PIN change email", actor);
}

function sendAuthorizationPinResetEmail(user, details, actor) {
  const recipientEmails = uniqueEmailList(user && user.email);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });
  const name = cleanText(user.name || user.fullName || user.full_name || user.username || user.email, "there");
  const authorizationPin = String(details && details.authorizationPin || "").trim();
  const changedAt = dateTimeText(details && details.changedAt);
  const expiresAt = dateTimeText(details && details.expiresAt);
  const text = [
    "Hello " + name + "", "", "A new Sakamoto Authorization PIN was generated for your account.", "",
    "Temporary Authorization PIN: " + authorizationPin,
    "Expires at: " + expiresAt,
    "Requested at: " + changedAt, "",
    "Your previous Authorization PIN no longer works.",
    "Change this PIN after signing in. If you did not request this reset, contact your administrator immediately."
  ].join("\n");
  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">Authorization PIN Reset</h2>',
    "<p>Hello " + escapeHtml(name) + ",</p>",
    "<p>A new Authorization PIN was generated for your Sakamoto account.</p>",
    centeredCodeHtml("Temporary Authorization PIN", authorizationPin),
    detailsTableHtml([["Expires at", expiresAt], ["Requested at", changedAt]]),
    '<p style="font-size:14px;color:#666">Use this temporary PIN as your Current PIN, then immediately create a new permanent PIN.</p>',
    '<p style="font-size:14px;color:#666">If you did not request this reset, contact your administrator immediately.</p>'
  ].join(""));
  return sendTransactionalEmail({
    to: recipientEmails,
    subject: "Your temporary Sakamoto Authorization PIN",
    text,
    html
  }, "Authorization PIN reset email", actor);
}

function sendNotificationEmail(notification, recipients, actor) {
  const recipientEmails = uniqueEmailList(recipients);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const alertName = cleanText(notification.alertName, "Notification Alert");
  const title = cleanText(notification.title, alertName);
  const message = cleanText(notification.message, title);
  const branch = cleanText(notification.branch || notification.storeName, "System-wide");
  const occurredAt = notification.occurredAt ? new Date(notification.occurredAt) : new Date();
  const occurredLabel = Number.isNaN(occurredAt.getTime()) ? "" : occurredAt.toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
  const details = [
    ["Alert", alertName],
    ["Branch", branch],
    ["Priority", cleanText(notification.priority, "Critical")]
  ];
  if (occurredLabel) details.push(["Time", occurredLabel]);
  (Array.isArray(notification.details) ? notification.details : []).forEach(function (detail) {
    if (!Array.isArray(detail) || detail.length < 2) return;
    const label = cleanText(detail[0], "");
    const value = cleanText(detail[1], "");
    if (label && value) details.push([label, value]);
  });

  const text = [
    alertName,
    "",
    title,
    "",
    message,
    "",
    "Branch: " + branch,
    occurredLabel ? "Time: " + occurredLabel : "",
    "",
    "Sakamoto Convenience Store"
  ].filter(function (line) {
    return line !== "";
  }).join("\n");

  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">' + escapeHtml(alertName) + "</h2>",
    '<p style="font-size:16px;line-height:1.5;color:#333"><strong>' + escapeHtml(title) + "</strong></p>",
    '<p style="font-size:15px;line-height:1.6;color:#444">' + escapeHtml(message) + "</p>",
    detailsTableHtml(details),
    '<p style="font-size:14px;color:#666">This automated alert was sent because notification emails are enabled for this event.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    messageId: notification.deliveryMessageId,
    subject: cleanText(notification.subject, "Sakamoto POS " + alertName),
    text,
    html
  }, "Notification email", actor);
}

function sendBusinessReportEmail(report, recipient, actor) {
  const recipientEmails = uniqueEmailList(recipient);
  if (!recipientEmails.length) return Promise.resolve({ ok: false, skipped: true });

  const title = cleanText(report.title, "Business Report");
  const periodLabel = cleanText(report.periodLabel, "");
  const branchLabel = cleanText(report.branchLabel, "All branches");
  const generatedAt = report.generatedAt ? new Date(report.generatedAt) : new Date();
  const generatedLabel = Number.isNaN(generatedAt.getTime()) ? "" : generatedAt.toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
  const summary = report.summary || {};
  const refunds = report.refunds || {};
  const voids = report.voids || {};
  const transferActivity = report.transferActivity || {};
  const loyaltyActivity = report.loyaltyActivity || {};
  const metricRows = [
    ["Revenue", "PHP " + moneyText(summary.revenue)],
    ["Transactions", numberText(summary.transactions)],
    ["Refunds", numberText(refunds.count) + " / PHP " + moneyText(refunds.amount)],
    ["Voids", numberText(voids.count) + " / PHP " + moneyText(voids.amount)],
    ["Transfer Activity", numberText(transferActivity.totalTransfers || 0) + " transfers"],
    ["Loyalty Activity", numberText(loyaltyActivity.totalActivity || 0) + " events"]
  ];

  const text = [
    title,
    "",
    periodLabel,
    "Branches: " + branchLabel,
    generatedLabel ? "Generated: " + generatedLabel : "",
    "",
    "Revenue: PHP " + moneyText(summary.revenue),
    "Transactions: " + numberText(summary.transactions),
    "Refunds: " + numberText(refunds.count) + " / PHP " + moneyText(refunds.amount),
    "Voids: " + numberText(voids.count) + " / PHP " + moneyText(voids.amount),
    "Transfers: " + numberText(transferActivity.totalTransfers || 0),
    "Loyalty Activity: " + numberText(loyaltyActivity.totalActivity || 0),
    "",
    "Sakamoto Convenience Store"
  ].filter(function (line) {
    return line !== "";
  }).join("\n");

  const html = brandedEmailHtml([
    '<h2 style="margin-top:0;color:#333">' + escapeHtml(title) + "</h2>",
    '<p style="font-size:15px;line-height:1.6;color:#444">' + escapeHtml(periodLabel) + "</p>",
    detailsTableHtml([
      ["Branches", branchLabel],
      ["Generated", generatedLabel || "Now"]
    ]),
    '<h3 style="margin:22px 0 10px;color:#333;font-size:17px">Summary</h3>',
    detailsTableHtml(metricRows),
    reportTableHtml("Top Selling Products", ["Product", "Units", "Revenue"], (report.topSellingProducts || []).map(function (item) {
      return [item.name || item.item || "Unknown item", numberText(item.quantity || item.itemsSold), "PHP " + moneyText(item.revenue || item.netSales)];
    })),
    (report.branchRankings || []).length ? reportTableHtml("Branch Rankings", ["Rank", "Branch", "Revenue"], (report.branchRankings || []).map(function (branch) {
      return [branch.rank || "", branch.branchName || branch.name || "Branch", "PHP " + moneyText(branch.revenue)];
    })) : "",
    reportTableHtml("Slow Moving Products", ["Product", "Stock", "Sold"], (report.slowMovingProducts || []).map(function (item) {
      return [item.name || "Unknown item", numberText(item.stockOnHand), numberText(item.quantitySold)];
    })),
    reportTableHtml("Top Categories", ["Category", "Units", "Revenue"], (report.topCategories || []).map(function (item) {
      return [item.category || "Uncategorized", numberText(item.quantity), "PHP " + moneyText(item.revenue)];
    })),
    reportTableHtml("Low Stock Products", ["Product", "Branch", "Stock"], (report.lowStockProducts || []).map(function (item) {
      return [item.name || "Unknown item", item.branch || "Branch", numberText(item.inStock) + " / " + numberText(item.lowStock)];
    })),
    reportTableHtml("Out of Stock Products", ["Product", "Branch", "Stock"], (report.outOfStockProducts || []).map(function (item) {
      return [item.name || "Unknown item", item.branch || "Branch", numberText(item.inStock)];
    })),
    reportTableHtml("Transfer Activity", ["Metric", "Value"], [
      ["Created", numberText(transferActivity.totalTransfers || 0)],
      ["Completed", numberText(transferActivity.completedTransfers || 0)],
      ["Rejected", numberText(transferActivity.rejectedTransfers || 0)],
      ["Items Moved", numberText(transferActivity.receivedQuantity || 0)]
    ]),
    reportTableHtml("Loyalty Activity", ["Metric", "Value"], [
      ["Points Earned", numberText(loyaltyActivity.pointsEarned || 0)],
      ["Points Redeemed", numberText(loyaltyActivity.pointsRedeemed || 0)],
      ["Manual Adjustments", numberText(loyaltyActivity.manualAdjustments || 0)],
      ["Active Customers", numberText(loyaltyActivity.activeCustomers || 0)]
    ]),
    report.inventoryMovementSummary ? reportTableHtml("Inventory Movement", ["Metric", "Value"], [
      ["Movements", numberText(report.inventoryMovementSummary.movements || 0)],
      ["Stock In", numberText(report.inventoryMovementSummary.stockIn || 0)],
      ["Stock Out", numberText(report.inventoryMovementSummary.stockOut || 0)],
      ["Transfer Units", numberText(report.inventoryMovementSummary.transferUnits || 0)]
    ]) : "",
    '<p style="font-size:14px;color:#666">This report was sent from your business report email preferences.</p>'
  ].join(""));

  return sendTransactionalEmail({
    to: recipientEmails,
    subject: cleanText(report.subject, "Sakamoto POS " + title),
    text,
    html
  }, "Business report email", actor);
}

function sendRawEmail(emailPayload, label, actor) {
  return sendEmail(Object.assign({}, emailPayload, { user: actor, label }));
}

function sendTransactionalEmail(emailPayload, label, actor) {
  return sendEmail(Object.assign({}, emailPayload, { user: actor, label }));
}

function sendEmail(emailPayload) {
  const payload = Object.assign({}, emailPayload || {});
  const actor = payload.user || payload.actor || null;
  const errorLabel = payload.label || "Email";
  delete payload.user;
  delete payload.actor;
  delete payload.label;
  try {
    return sendPreparedEmail(prepareEmailPayload(payload, actor, errorLabel), errorLabel);
  } catch (error) {
    logEmailDelivery("failed", {
      label: errorLabel,
      error: error && error.message || "Email preparation failed."
    });
    return Promise.reject(error);
  }
}

function prepareEmailPayload(emailPayload, actor, label) {
  const payload = Object.assign({}, emailPayload || {});
  const skipBranding = Boolean(payload.skipBranding || payload.businessDocument);
  const businessDocument = Boolean(payload.businessDocument);
  const supplierRecipient = isSupplierRecipient(payload.recipientType || payload.recipient_type);
  delete payload.skipBranding;
  delete payload.businessDocument;
  delete payload.recipientType;
  delete payload.recipient_type;
  const metadata = actorMetadata(actor);
  const sender = senderProfileFor({ businessDocument });
  payload.from = payload.from || senderAddress(sender);
  if (!isValidEmail(sender.email)) {
    throw httpError(502, label + " could not be sent because the sender email is not configured. Set MAIL_FROM_ADDRESS to a verified Brevo sender address.");
  }
  applyRecipientReplyTo(payload, supplierRecipient);
  payload.emailMetadata = Object.assign({}, payload.emailMetadata || {}, {
    sender: senderMetadata(sender),
    actor: metadata
  });
  if (!skipBranding) {
    applyBranding(payload, metadata);
    applyLocalLogoAttachment(payload);
  }
  return payload;
}

function applyBranding(payload, metadata) {
  payload.html = ensureBrandedHtml(payload.html);
  payload.text = ensureBrandedText(payload.text);
}

function ensureBrandedHtml(html) {
  const content = String(html || "");
  const footerHtml = emailFooterHtml();
  if (isBrandedHtml(content)) {
    return content
      .replace("<!--EMAIL_ACTOR_DETAILS-->", "")
      .replace("<!--EMAIL_FOOTER-->", footerHtml);
  }
  return brandedEmailHtml(content).replace("<!--EMAIL_ACTOR_DETAILS-->", "").replace("<!--EMAIL_FOOTER-->", footerHtml);
}

function ensureBrandedText(text) {
  const parts = [String(text || "").trim()];
  parts.push(FOOTER_TEXT);
  return parts.filter(Boolean).join("\n\n");
}

function isBrandedHtml(html) {
  return /data-sakamoto-email=["']true["']/.test(String(html || ""));
}

function sendPreparedEmail(emailPayload, errorLabel) {
  const diagnostics = emailProviderDiagnostics();
  logEmailDelivery("provider", diagnostics);
  if (!isSmtpConfigured()) {
    throw httpError(502, errorLabel + " could not be sent because Brevo SMTP is not fully configured.");
  }

  return sendSmtpEmail(emailPayload, errorLabel).then(function (delivery) {
    logEmailDelivery("sent", {
      label: errorLabel,
      provider: delivery && delivery.provider || "",
      id: delivery && delivery.id || "",
      recipientCount: uniqueEmailList(emailPayload.to).length
    });
    return delivery;
  }).catch(function (error) {
    logEmailDelivery("failed", {
      label: errorLabel,
      error: error && error.message || "Email delivery failed."
    });
    throw error;
  });
}

async function sendSmtpEmail(emailPayload, errorLabel) {
  const info = await withEmailRetry(function () {
    const transporter = nodemailer.createTransport(mailTransportConfig());
    return transporter.sendMail({
      messageId: emailPayload.messageId,
      from: emailPayload.from,
      replyTo: emailPayload.replyTo || emailPayload.reply_to,
      to: emailPayload.to,
      cc: emailPayload.cc,
      bcc: emailPayload.bcc,
      subject: emailPayload.subject,
      text: emailPayload.text,
      html: emailPayload.html,
      attachments: smtpAttachments(emailPayload.attachments)
    });
  }, errorLabel + " SMTP delivery").catch(function (error) {
    throw smtpDeliveryError(errorLabel, error);
  });
  return {
    ok: true,
    id: info.messageId || "",
    provider: "brevo-smtp"
  };
}

function smtpDeliveryError(errorLabel, error) {
  const providerMessage = error && error.message ? String(error.message) : "Unknown SMTP delivery error.";
  const unauthorizedIp = /unauthorized ip address/i.test(providerMessage);
  logEmailDelivery("provider_failed", {
    label: errorLabel,
    code: error && error.code || "",
    responseCode: Number(error && error.responseCode || 0),
    error: providerMessage
  });

  const message = unauthorizedIp
    ? errorLabel + " could not be sent because Brevo rejected this server's outbound IP address. Authorize the server's outbound IP under Brevo Settings > Security > Authorized IPs for SMTP keys, then try again."
    : errorLabel + " could not be sent. Check the server email configuration and logs.";
  const wrappedError = httpError(502, message);
  wrappedError.code = unauthorizedIp ? "BREVO_SMTP_IP_UNAUTHORIZED" : "EMAIL_DELIVERY_FAILED";
  wrappedError.skipSystemNotification = true;
  return wrappedError;
}

function senderAddress() {
  const sender = arguments.length ? arguments[0] : senderProfileFor();
  return sender.name + " <" + sender.email + ">";
}

function senderMetadata() {
  const sender = arguments.length ? arguments[0] : senderProfileFor();
  return {
    name: sender.name,
    email: sender.email,
    from: senderAddress(sender)
  };
}

function senderEmail() {
  return senderProfileFor().email;
}

function senderName() {
  return senderProfileFor().name;
}

function senderProfileFor(options) {
  const settings = options || {};
  const notificationEmail = cleanText(env.mail.fromEmail, "");
  const notificationName = cleanText(env.mail.fromName, "Sakamoto POS");
  if (settings.businessDocument) {
    const purchaseEmail = cleanText(env.mail.purchaseOrderFromEmail, "");
    return {
      email: purchaseEmail || notificationEmail,
      name: purchaseEmail ? cleanText(env.mail.purchaseOrderFromName, "Sakamoto Purchasing") : notificationName,
      purpose: "purchase_order"
    };
  }
  return {
    email: notificationEmail,
    name: notificationName,
    purpose: "notification"
  };
}

function applyRecipientReplyTo(payload, supplierRecipient) {
  if (!supplierRecipient) {
    delete payload.replyTo;
    delete payload.reply_to;
    return;
  }
  const requestedReplyTo = cleanText(payload.replyTo || payload.reply_to, "");
  if (isValidEmail(requestedReplyTo)) {
    payload.replyTo = requestedReplyTo;
    payload.reply_to = requestedReplyTo;
    return;
  }
  delete payload.replyTo;
  delete payload.reply_to;
}

function isSupplierRecipient(value) {
  return String(value || "").trim().toLowerCase() === "supplier";
}

function actorMetadata(actor) {
  return {
    userId: actor && (actor.id || actor.userId) || null,
    fullName: cleanText(actor && (actor.fullName || actor.full_name || actor.name || actor.username), ""),
    role: titleRole(actor && actor.role),
    branch: cleanText(actor && (actor.activeBranchName || actor.active_branch_name || actor.branchName || actor.branch_name || actor.storeName || actor.store_name), ""),
    branchId: actor && (actor.activeBranchId || actor.active_branch_id || actor.branchId || actor.branch_id || actor.storeId || actor.store_id) || null,
    email: cleanText(actor && actor.email, "")
  };
}

function titleRole(value) {
  const role = cleanText(value, "").toLowerCase();
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : "";
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

function mailTransportConfig() {
  const auth = {
    user: env.mail.username,
    pass: env.mail.password
  };
  const encryption = cleanText(env.mail.encryption, "tls").toLowerCase();
  return {
    host: env.mail.host,
    port: env.mail.port,
    secure: encryption === "ssl",
    requireTLS: encryption === "tls",
    connectionTimeout: mailTimeoutMs(),
    greetingTimeout: mailTimeoutMs(),
    socketTimeout: mailTimeoutMs(),
    auth
  };
}

function isSmtpConfigured() {
  return cleanText(env.mail.mailer, "").toLowerCase() === "smtp" &&
    Boolean(env.mail.host && env.mail.port && env.mail.username && env.mail.password);
}

function smtpAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).map(function (attachment) {
    return {
      filename: attachment.filename,
      content: attachment.content ? Buffer.from(attachment.content, "base64") : undefined,
      contentType: attachment.content_type,
      cid: attachment.content_id
    };
  });
}

function brandedEmailHtml(contentHtml) {
  const logoUrl = publicLogoUrlFor(env.emailLogoUrl) || localLogoCid();
  const logoHtml = logoUrl
    ? '<img src="' + escapeHtml(logoUrl) + '" alt="Sakamoto Convenience Store" width="527" height="160" style="display:block;width:527px;max-width:100%;height:auto;margin:0 auto;border:0;color:#111;font-size:20px;font-weight:bold">'
    : '<div style="padding:28px 20px 24px;text-align:center;line-height:1.2;background:#ffc107;color:#111"><div style="font-size:34px;font-weight:bold;letter-spacing:1px">' + escapeHtml(BRAND_NAME) + '</div><div style="margin-top:6px;font-size:15px;font-weight:bold;letter-spacing:1px">Convenience Store</div></div>';
  return [
    '<table data-sakamoto-email="true" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff;color:#111111;font-family:Arial,sans-serif">',
    '<tr>',
    '<td align="center" style="padding:0;margin:0">',
    '<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;border-collapse:collapse;border:1px solid #dddddd;background:#ffffff;color:#111111;font-family:Arial,sans-serif">',
    '<tr>',
    '<td align="center" style="padding:8px 30px;background:#ffffff;text-align:center;line-height:1">',
    logoHtml,
    "</td>",
    "</tr>",
    '<tr>',
    '<td style="border-top:1px solid #dddddd;padding:30px;background:#ffffff;color:#111111;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">',
    contentHtml,
    '<!--EMAIL_ACTOR_DETAILS-->',
    "</td>",
    "</tr>",
    '<tr>',
    '<td align="center" style="background:#f5f5f5;padding:15px;text-align:center;font-size:12px;color:#777777;line-height:1.5;font-family:Arial,sans-serif">',
    "<!--EMAIL_FOOTER-->",
    "</td>",
    "</tr>",
    "</table>",
    "</td>",
    "</tr>",
    "</table>"
  ].join("");
}

function emailFooterHtml() {
  return "Sakamoto Convenience Store";
}

function detailsTableHtml(rows) {
  return [
    '<table role="presentation" style="margin:20px 0;border-collapse:collapse">',
    rows.map(function (row) {
      return [
        "<tr>",
        '<td style="padding:5px 18px 5px 0;vertical-align:top"><strong>' + escapeHtml(row[0]) + ":</strong></td>",
        '<td style="padding:5px 0">' + escapeHtml(row[1]) + "</td>",
        "</tr>"
      ].join("");
    }).join(""),
    "</table>"
  ].join("");
}

function centeredButtonHtml(label, href) {
  return [
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:30px 0;border-collapse:collapse">',
    '<tr>',
    '<td align="center" style="text-align:center;padding:0">',
    '<a href="' + escapeHtml(href) + '" style="display:inline-block;background:#ffc107;color:#000;padding:12px 24px;text-decoration:none;font-weight:bold;border-radius:4px">' + escapeHtml(label) + "</a>",
    "</td>",
    "</tr>",
    "</table>"
  ].join("");
}

function centeredCodeHtml(label, code, note) {
  const noteHtml = note
    ? '<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#666">' + escapeHtml(note) + "</p>"
    : "";
  return [
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:30px 0;border-collapse:collapse">',
    '<tr>',
    '<td align="center" style="text-align:center;padding:0">',
    '<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto;border-collapse:collapse">',
    '<tr>',
    '<td align="center" style="padding:18px;border:1px solid #ffd36a;border-radius:6px;background:#fff8e1;text-align:center">',
    '<div style="margin-bottom:8px;font-size:13px;font-weight:bold;color:#6b4f00;text-transform:uppercase;letter-spacing:1px">' + escapeHtml(label) + "</div>",
    '<div style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#222">' + escapeHtml(code) + "</div>",
    noteHtml,
    "</td>",
    "</tr>",
    "</table>",
    "</td>",
    "</tr>",
    "</table>"
  ].join("");
}

function reportTableHtml(title, headers, rows) {
  const safeRows = Array.isArray(rows) ? rows : [];
  if (!safeRows.length) {
    return [
      '<h3 style="margin:22px 0 10px;color:#333;font-size:17px">' + escapeHtml(title) + "</h3>",
      '<p style="font-size:14px;color:#666;margin:0 0 8px">No records for this period.</p>'
    ].join("");
  }
  return [
    '<h3 style="margin:22px 0 10px;color:#333;font-size:17px">' + escapeHtml(title) + "</h3>",
    '<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 16px;border:1px solid #e5e5e5">',
    '<thead><tr>',
    headers.map(function (header) {
      return '<th align="left" style="padding:9px;border-bottom:1px solid #e5e5e5;background:#f8f8f8;font-size:13px;color:#444">' + escapeHtml(header) + "</th>";
    }).join(""),
    "</tr></thead>",
    "<tbody>",
    safeRows.map(function (row) {
      return "<tr>" + row.map(function (cell) {
        return '<td style="padding:9px;border-bottom:1px solid #eee;font-size:13px;color:#333">' + escapeHtml(cell) + "</td>";
      }).join("") + "</tr>";
    }).join(""),
    "</tbody></table>"
  ].join("");
}

function uniqueEmailList(value) {
  const values = Array.isArray(value) ? value : [value];
  const seen = new Set();
  return values.map(function (entry) {
    const email = typeof entry === "string" ? entry : entry && entry.email;
    return String(email || "").trim();
  }).filter(function (email) {
    const key = email.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function withEmailRetry(task, label) {
  const attempts = Math.max(1, mailRetryCount());
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt >= attempts) break;
      logEmailDelivery("retry", {
        label,
        attempt,
        attempts,
        error: error && error.message || "Email attempt failed."
      });
      await delay(Math.min(1000 * attempt, 3000));
    }
  }
  throw lastError;
}

function mailTimeoutMs() {
  const timeout = Number(env.mail && env.mail.timeoutMs || DEFAULT_MAIL_TIMEOUT_MS);
  return Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_MAIL_TIMEOUT_MS;
}

function mailRetryCount() {
  const retries = Number(env.mail && env.mail.retryCount || DEFAULT_MAIL_RETRY_COUNT);
  return Number.isInteger(retries) && retries > 0 ? Math.min(retries, 3) : DEFAULT_MAIL_RETRY_COUNT;
}

function delay(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function logEmailDelivery(event, details) {
  if (process.env.NODE_ENV === "test") return;
  const safeDetails = Object.assign({}, details || {});
  delete safeDetails.auth;
  delete safeDetails.pass;
  delete safeDetails.password;
  delete safeDetails.apiKey;
  console.log("[email] " + event, safeDetails);
}

function emailProviderDiagnostics() {
  const notificationSender = senderProfileFor();
  const purchaseOrderSender = senderProfileFor({ businessDocument: true });
  return {
    smtpConfigured: isSmtpConfigured(),
    smtpUsernameConfigured: Boolean(env.mail.username),
    smtpPasswordConfigured: Boolean(env.mail.password),
    senderConfigured: isValidEmail(notificationSender.email),
    senderDomain: notificationSender.email.split("@")[1] || "",
    purchaseOrderSenderConfigured: isValidEmail(purchaseOrderSender.email),
    purchaseOrderSenderDomain: purchaseOrderSender.email.split("@")[1] || "",
    mailer: cleanText(env.mail.mailer, ""),
    host: cleanText(env.mail.host, ""),
    port: Number(env.mail.port || 0),
    encryption: cleanText(env.mail.encryption, "")
  };
}

function cleanText(value, fallback) {
  const text = String(value || "").trim();
  return text || fallback || "";
}

function dateTimeText(value) {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return safeDate.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  });
}

function publicLogoUrlFor(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:") return "";
    const hostname = url.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return "";
    if (/^10\./.test(hostname) || /^192\.168\./.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return "";
    return url.toString();
  } catch (_error) {
    return "";
  }
}

function localLogoCid() {
  return localLogoAttachmentContentFor() ? "cid:" + LOCAL_LOGO_CONTENT_ID : "";
}

function localLogoAttachmentContentFor() {
  if (localLogoAttachmentContent) return localLogoAttachmentContent;
  try {
    const content = fs.readFileSync(LOCAL_LOGO_PATH);
    localLogoAttachmentContent = content.toString("base64");
    return localLogoAttachmentContent;
  } catch (_error) {
    return "";
  }
}

function applyLocalLogoAttachment(payload) {
  if (publicLogoUrlFor(env.emailLogoUrl)) return;
  const content = localLogoAttachmentContentFor();
  if (!content) return;
  const attachments = Array.isArray(payload.attachments) ? payload.attachments.slice() : [];
  const hasLogo = attachments.some(function (attachment) {
    return String(attachment && (attachment.content_id || attachment.cid || attachment.contentId) || "") === LOCAL_LOGO_CONTENT_ID;
  });
  if (!hasLogo) {
    attachments.push({
      filename: "sakamoto.png",
      content,
      content_type: "image/png",
      content_id: LOCAL_LOGO_CONTENT_ID
    });
  }
  payload.attachments = attachments;
}

function moneyText(value) {
  const number = Number(value || 0);
  return (Number.isFinite(number) ? number : 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function numberText(value) {
  const number = Number(value || 0);
  return (Number.isFinite(number) ? number : 0).toLocaleString("en-US");
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, function (char) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char];
  });
}

module.exports = {
  sendAccountEmailChangedEmail,
  sendAccountEmailChangedOldAddressNotice,
  sendAuthorizationPinChangedEmail,
  sendAuthorizationPinResetEmail,
  sendCustomerOtpEmail,
  sendEmployeeInvitationEmail,
  sendEmail,
  emailProviderDiagnostics,
  emailMetadataForUser: actorMetadata,
  sendBusinessReportEmail,
  sendNotificationEmail,
  sendRawEmail,
  sendPasswordChangedEmail,
  sendProfileNameChangedEmail,
  sendPasswordResetEmail
};

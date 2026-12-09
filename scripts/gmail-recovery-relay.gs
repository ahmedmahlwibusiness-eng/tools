/**
 * Gmail relay for the primary-owner password recovery flow.
 *
 * Deploy this project as a Web App:
 *   Execute as: Me
 *   Who has access: Anyone
 *
 * Set Script Property RELAY_SECRET to the same random secret configured as
 * GMAIL_RELAY_SECRET in the Cloudflare Worker. The secret is never committed.
 */
function doPost(event) {
  var stage = "request_received";
  try {
    Logger.log("GMAIL_RELAY_STAGE=request_received");
    var body = JSON.parse(event && event.postData && event.postData.contents || "{}");

    stage = "secret_validation";
    var expected = PropertiesService.getScriptProperties().getProperty("RELAY_SECRET") || "";
    if (!expected || !constantTimeEqual(String(body.secret || ""), expected)) {
      Logger.log("GMAIL_RELAY_RESULT=unauthorized");
      return jsonOutput({ ok: false, error: "unauthorized" });
    }

    stage = "message_validation";
    var to = String(body.to || "").trim().toLowerCase();
    var subject = String(body.subject || "").trim();
    var textBody = String(body.textBody || "");
    var htmlBody = String(body.htmlBody || "");

    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(to) ||
        to.length > 254 ||
        !subject || subject.length > 140 ||
        !textBody || textBody.length > 5000 ||
        htmlBody.length > 12000) {
      Logger.log("GMAIL_RELAY_RESULT=invalid_message");
      return jsonOutput({ ok: false, error: "invalid_message" });
    }

    stage = "gmail_send";
    Logger.log("GMAIL_RELAY_STAGE=gmail_send");
    GmailApp.sendEmail(to, subject, textBody, {
      htmlBody: htmlBody || undefined,
      name: "مركز أدوات - تطوير الذات"
    });

    Logger.log("GMAIL_RELAY_RESULT=sent");
    return jsonOutput({ ok: true });
  } catch (error) {
    var reason = String(error && error.message || error).slice(0, 240);
    Logger.log("GMAIL_RELAY_RESULT=failed; stage=" + stage + "; reason=" + reason);
    console.error("Gmail recovery relay failed at " + stage + ": " + reason);
    return jsonOutput({ ok: false, error: "send_failed", stage: stage });
  }
}

function testGmailSend() {
  var recipient = Session.getEffectiveUser().getEmail();
  if (!recipient) {
    throw new Error("تعذّر تحديد حساب Google الذي يشغّل السكربت. تحقق من الحساب المفتوح في Apps Script.");
  }

  Logger.log("GMAIL_TEST_STAGE=starting");
  GmailApp.sendEmail(
    recipient,
    "اختبار ربط Gmail - مركز الأدوات",
    "هذه رسالة اختبار من وسيط Gmail لمركز الأدوات. إذا وصلتك، فصلاحية إرسال البريد تعمل.",
    { name: "مركز أدوات - تطوير الذات" }
  );
  Logger.log("GMAIL_TEST_RESULT=sent_to_script_owner");
}

function authorizeRelay() {
  // Run this function manually once, then approve the Gmail permission prompt.
  // It sends no email; it only requests the permission required by doPost().
  GmailApp.getAliases();
  Logger.log("Gmail relay authorization is ready.");
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  var difference = 0;
  for (var i = 0; i < left.length; i++) {
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return difference === 0;
}

function jsonOutput(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

import { randomBytes } from "node:crypto";
import { ReplitConnectors } from "@replit/connectors-sdk";

const connectors = new ReplitConnectors();

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  const recipient = to.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || /[\r\n]/.test(recipient)) {
    throw new Error("Password reset recipient is not a valid email address");
  }
  if (new URL(resetUrl).protocol !== "https:") {
    throw new Error("Password reset links must use HTTPS");
  }

  const profileResponse = await connectors.proxy(
    "google-mail",
    "/gmail/v1/users/me/profile",
    { method: "GET" },
  );
  if (!profileResponse.ok) {
    throw new Error(`Gmail profile returned status ${profileResponse.status}`);
  }

  const profile = await profileResponse.json() as { emailAddress?: string };
  if (!profile.emailAddress) {
    throw new Error("Connected Gmail mailbox did not return a sender address");
  }

  const boundary = `mbgramme_${randomBytes(12).toString("hex")}`;
  const safeUrl = escapeHtml(resetUrl);
  const text = [
    "RESET YOUR MBGRAMME PASSWORD",
    "",
    "We received a request to reset your password.",
    "Open this secure link to choose a new password:",
    resetUrl,
    "",
    "This link is valid for 30 minutes and can be used once.",
    "If you did not request this, you can ignore this email.",
  ].join("\n");
  const html = `
    <!doctype html>
    <html lang="en">
      <body style="margin:0;padding:24px;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#172033">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px">
          <tr><td style="padding:32px 28px">
            <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#172033">Reset your Mbgramme password</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6">We received a request to reset your password. Use the button below to choose a new one.</p>
            <p style="margin:24px 0">
              <a href="${safeUrl}" style="display:inline-block;padding:14px 22px;background:#3978f6;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;border-radius:8px">Reset password</a>
            </p>
            <p style="margin:0 0 8px;font-size:14px;line-height:1.6">If the button does not open, copy this secure link into your browser:</p>
            <p style="margin:0 0 20px;font-size:13px;line-height:1.5;word-break:break-all">
              <a href="${safeUrl}" style="color:#245ec7;word-break:break-all">${safeUrl}</a>
            </p>
            <p style="margin:0 0 10px;font-size:14px;line-height:1.6">This link expires in 30 minutes and works once.</p>
            <p style="margin:0;font-size:14px;line-height:1.6;color:#596579">If you did not request this, ignore this email.</p>
          </td></tr>
        </table>
      </body>
    </html>
  `;
  const encodeMimeBody = (value: string) => {
    const encoded = Buffer.from(value, "utf8").toString("base64");
    return encoded.match(/.{1,76}/g)?.join("\r\n") ?? "";
  };
  const mimeMessage = [
    `From: Mbgramme <${profile.emailAddress}>`,
    `To: ${recipient}`,
    "Subject: Reset your Mbgramme password",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encodeMimeBody(text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encodeMimeBody(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const raw = Buffer.from(mimeMessage, "utf8").toString("base64url");

  const response = await connectors.proxy("google-mail", "/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });

  if (!response.ok) {
    throw new Error(`Gmail email send returned status ${response.status}`);
  }
}
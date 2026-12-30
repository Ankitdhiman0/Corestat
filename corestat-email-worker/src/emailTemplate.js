function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildSupportEmail({ name, email, category, subject, message }) {
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeCategory = escapeHtml(category);
  const safeSubject = escapeHtml(subject);
  const safeMessageHtml = escapeHtml(message).replace(/\r?\n/g, "<br />");

  const timestamp = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date());

  const mailtoSubject = encodeURIComponent(`Re: [Corestat] ${subject}`);
  const replyHref = `mailto:${encodeURIComponent(email)}?subject=${mailtoSubject}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>[Corestat] ${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f4f6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="background-color:#15171A;padding:24px 28px;border-bottom:3px solid #C8FF3D;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#C8FF3D;">
                      CORESTAT SUPPORT
                    </span>
                    <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.35;font-weight:700;color:#ffffff;">
                      ${safeSubject}
                    </h1>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Metadata Card -->
          <tr>
            <td style="padding:24px 28px 8px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e5e7eb;width:110px;font-size:12px;font-weight:600;color:#6b7280;">
                    From
                  </td>
                  <td style="padding:14px 16px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">
                    <strong>${safeName}</strong>
                    <span style="color:#6b7280;">&lt;<a href="mailto:${safeEmail}" style="color:#2563eb;text-decoration:none;">${safeEmail}</a>&gt;</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">
                    Category
                  </td>
                  <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;">
                    <span style="display:inline-block;background-color:#15171A;color:#C8FF3D;font-size:11px;font-weight:600;padding:4px 10px;border-radius:999px;">
                      ${safeCategory}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;font-size:12px;font-weight:600;color:#6b7280;">
                    Received
                  </td>
                  <td style="padding:12px 16px;font-size:12px;color:#4b5563;">
                    ${escapeHtml(timestamp)} IST
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Message Body -->
          <tr>
            <td style="padding:16px 28px 24px 28px;">
              <p style="margin:0 0 10px 0;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#6b7280;">
                Message
              </p>
              <div style="background-color:#ffffff;border:1px solid #e5e7eb;border-left:3px solid #15171A;border-radius:6px;padding:16px;font-size:14px;line-height:1.65;color:#1f2937;word-break:break-word;">
                ${safeMessageHtml}
              </div>
            </td>
          </tr>

          <!-- Reply CTA -->
          <tr>
            <td style="padding:0 28px 28px 28px;">
              <a href="${replyHref}" style="display:inline-block;background-color:#15171A;color:#C8FF3D;font-size:13px;font-weight:600;text-decoration:none;padding:11px 20px;border-radius:8px;">
                Reply to ${safeName}
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f9fafb;padding:16px 28px;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;">
              Sent from Corestat Support Center &bull; Reply directly to this email to respond to <strong>${safeEmail}</strong>.
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "New Corestat support request",
    "============================",
    `From:     ${name} <${email}>`,
    `Category: ${category}`,
    `Subject:  ${subject}`,
    `Received: ${timestamp} IST`,
    "",
    "Message:",
    message,
  ].join("\n");

  return { html, text };
}

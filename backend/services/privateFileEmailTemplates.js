'use strict';

const { getPublicSiteUrl } = require('../utils/publicUrls');

const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@shriramclothings.in';
const LOGO_LIGHT_URL =
  'https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatExpiry(expiresAt) {
  if (!expiresAt) return 'Until closed by Shri Ram Clothings';
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return 'Until closed by Shri Ram Clothings';
  return d.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }) + ' IST';
}

/**
 * Designed responsive HTML email template for Shri Ram Clothings
 * Private File Collection & Customer Document Transfer.
 * Follows the exact official Shri Ram Clothings luxury stationery palette.
 */
function buildPrivateFileRequestEmail({
  customerName,
  title,
  requestCode,
  orderRefId = null,
  instructions = '',
  requirements = [],
  uploadUrl,
  expiresAt = null,
  maxFiles = 10,
  maxFileSizeMb = 25,
  allowedExtensions = [],
  passwordProtected = false,
  isAdditional = false,
  reason = '',
}) {
  const year = new Date().getFullYear();
  const site = getPublicSiteUrl();
  const safeName = escapeHtml(customerName || 'Valued Customer');
  const safeTitle = escapeHtml(title || 'Document Submission Request');
  const safeCode = escapeHtml(requestCode || '');
  const safeUrl = escapeHtml(uploadUrl || '');
  const safeOrder = orderRefId ? escapeHtml(orderRefId) : '';
  const safeInstructions = instructions
    ? escapeHtml(instructions).replace(/\r?\n/g, '<br />')
    : '';
  const safeReason = reason ? escapeHtml(reason).replace(/\r?\n/g, '<br />') : '';
  const expiryText = escapeHtml(formatExpiry(expiresAt));
  const extText = Array.isArray(allowedExtensions) && allowedExtensions.length
    ? escapeHtml(allowedExtensions.map((e) => String(e).toUpperCase()).join(', '))
    : 'PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, WEBP, HEIC, ZIP, MP4, MOV';

  const badgeText = isAdditional
    ? 'ADDITIONAL DOCUMENTS REQUESTED'
    : 'PRIVATE DOCUMENT REQUEST';
  const headingText = isAdditional
    ? `Additional files needed for ${safeTitle}`
    : safeTitle;
  const introText = isAdditional
    ? 'We reviewed your previous submission and need the additional or updated document(s) listed below. Your earlier uploaded files remain safely saved.'
    : 'Shri Ram Clothings has created a private, temporary upload link so you can securely share the requested documents without creating an account or logging in.';

  const reqRowsHtml = (Array.isArray(requirements) ? requirements : [])
    .filter((r) => r && r.label)
    .map((r) => {
      const label = escapeHtml(r.label);
      const desc = r.description ? `<div style="color:#6d665c;font-size:12px;margin-top:2px;line-height:1.45">${escapeHtml(r.description)}</div>` : '';
      const pill = r.is_required !== false
        ? `<span style="display:inline-block;background:#1a1a18;color:#faf9f7;font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:3px 7px;border-radius:2px">Required</span>`
        : `<span style="display:inline-block;background:#f4f4f5;color:#52525b;border:1px solid #d4d4d8;font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:2px 7px;border-radius:2px">Optional</span>`;
      return `
        <tr>
          <td style="padding:11px 12px;border-bottom:1px solid #e6e0d8;vertical-align:top">
            <div style="color:#1a1a18;font-size:13px;font-weight:600">${label}</div>
            ${desc}
          </td>
          <td style="padding:11px 12px;border-bottom:1px solid #e6e0d8;text-align:right;vertical-align:top;white-space:nowrap">${pill}</td>
        </tr>`;
    })
    .join('');

  const metaRows = [
    ['Reference ID', `<span style="font-family:monospace;font-weight:700">${safeCode}</span>`],
    ...(safeOrder ? [['Related Order ID', `<span style="font-family:monospace;font-weight:600">${safeOrder}</span>`]] : []),
    ['Link Valid Until', expiryText],
    ['Upload Limit', `Up to ${Number(maxFiles || 10)} files &bull; ${Number(maxFileSizeMb || 25)} MB max per file`],
    ['Accepted Formats', `<span style="font-size:11.5px;color:#5a5750">${extText}</span>`],
  ];

  const subjectPrefix = isAdditional ? 'Additional Documents Required' : 'Document Upload Request';
  const subject = `${subjectPrefix} — ${title} [${requestCode}] | Shri Ram Clothings`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width:600px) {
      .src-wrap { width:100% !important; }
      .src-pad  { padding:24px 18px !important; }
      .src-btn  { display:block !important; text-align:center !important; padding:14px 20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:18px 8px;background:#f4f4f5;font-family:'Inter',-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#1a1a18;">
  <div class="src-wrap" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;">
    <!-- Header -->
    <div style="background:#1e1b18;padding:26px 32px;text-align:center;border-bottom:2px solid #c9a96e;">
      <img src="${LOGO_LIGHT_URL}" alt="Shri Ram Clothings" style="height:50px;width:auto;max-width:210px;display:block;margin:0 auto 10px;" />
      <div style="font-size:9px;letter-spacing:0.26em;color:#c9a96e;text-transform:uppercase;">Style &nbsp;|&nbsp; Comfort &nbsp;|&nbsp; Confidence</div>
    </div>

    <!-- Body -->
    <div class="src-pad" style="padding:34px 36px 28px;">
      <p style="font-size:10.5px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#8f6e33;margin:0 0 10px;">${badgeText}</p>
      <h1 style="font-family:Georgia,'Times New Roman',serif;font-size:23px;font-weight:600;color:#0a0a0a;margin:0 0 14px;line-height:1.3;">${headingText}</h1>

      <p style="font-size:14px;color:#3f3f46;line-height:1.65;margin:0 0 14px;">Dear <strong>${safeName}</strong>,</p>
      <p style="font-size:13.5px;color:#52525b;line-height:1.7;margin:0 0 22px;">${introText}</p>

      ${safeReason ? `
      <div style="background:#fafafa;border-left:3px solid #0a0a0a;border-top:1px solid #e4e4e7;border-right:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;padding:14px 16px;margin:0 0 22px;">
        <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#52525b;margin-bottom:5px;">Note From Our Team</div>
        <div style="font-size:13px;color:#18181b;line-height:1.6;">${safeReason}</div>
      </div>` : ''}

      ${safeInstructions ? `
      <div style="background:#faf7f2;border:1px solid #e6e0d8;padding:14px 16px;margin:0 0 22px;">
        <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#8f6e33;margin-bottom:5px;">Instructions</div>
        <div style="font-size:13px;color:#3f3f46;line-height:1.6;">${safeInstructions}</div>
      </div>` : ''}

      ${reqRowsHtml ? `
      <div style="border:1px solid #e6e0d8;margin:0 0 22px;">
        <div style="background:#f5f0e8;padding:9px 12px;border-bottom:1px solid #e6e0d8;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#5a5750;">
          ${isAdditional ? 'Updated Document Checklist' : 'Requested Documents'}
        </div>
        <table style="width:100%;border-collapse:collapse;">
          ${reqRowsHtml}
        </table>
      </div>` : ''}

      <!-- Primary CTA -->
      <div style="text-align:center;margin:26px 0 20px;">
        <a href="${safeUrl}" class="src-btn" style="display:inline-block;background:#0a0a0a;color:#ffffff;padding:14px 34px;text-decoration:none;font-size:11.5px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;border-radius:2px;">
          Upload Documents Securely
        </a>
      </div>

      ${passwordProtected ? `
      <div style="background:#18181b;color:#f4f4f5;padding:12px 16px;margin:0 0 20px;font-size:12.5px;line-height:1.5;text-align:center;border-radius:2px;">
        <strong style="color:#c9a96e;">Password Protected Link:</strong> Please use the separate access password shared with you by Shri Ram Clothings to unlock the upload page.
      </div>` : ''}

      <!-- Request Summary -->
      <div style="background:#fafafa;border:1px solid #e4e4e7;padding:16px 18px;margin:0 0 20px;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          ${metaRows.map(([label, val]) => `
          <tr>
            <td style="padding:5px 0;color:#71717a;width:36%;vertical-align:top;">${label}</td>
            <td style="padding:5px 0;color:#18181b;font-weight:500;">${val}</td>
          </tr>`).join('')}
        </table>
      </div>

      <!-- Fallback Link -->
      <div style="margin:0 0 22px;">
        <div style="font-size:11px;color:#71717a;margin-bottom:5px;">If the button above does not work, copy and paste this private link into your browser:</div>
        <div style="background:#f4f4f5;border:1px solid #e4e4e7;padding:10px 12px;font-family:monospace;font-size:11.5px;color:#18181b;word-break:break-all;">
          <a href="${safeUrl}" style="color:#18181b;text-decoration:none;">${safeUrl}</a>
        </div>
      </div>

      <!-- Security Disclaimer -->
      <div style="border-top:1px solid #e4e4e7;padding-top:16px;font-size:11.5px;color:#71717a;line-height:1.6;">
        <strong style="color:#18181b;">Security Notice:</strong> This link is unique to your request and expires automatically. Do not forward it to anyone else. If you did not expect this request, please ignore this email or contact us at <a href="mailto:${SUPPORT_EMAIL}" style="color:#18181b;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
      </div>
    </div>

    <!-- Footer -->
    <div style="padding:20px 28px 24px;text-align:center;border-top:1px solid #e6e0d8;background:#f5f0e8;">
      <p style="color:#1e1b18;font-size:11px;font-weight:600;letter-spacing:0.06em;margin:0;">&copy; ${year} Shri Ram Clothings. All Rights Reserved.</p>
      <p style="color:#6d665c;font-size:10px;margin:6px 0 0;">Support: <a href="mailto:${SUPPORT_EMAIL}" style="color:#8f6e33;text-decoration:none;font-weight:600">${SUPPORT_EMAIL}</a> &bull; <a href="${site}" style="color:#8f6e33;text-decoration:none;">www.shriramclothings.in</a></p>
      <p style="color:#8a8275;font-size:10px;margin:6px 0 0;">Technology &amp; Operations Partner: Dinesh Global Enterprise Private Limited</p>
    </div>
  </div>
</body>
</html>`;

  return { subject, html };
}

module.exports = {
  buildPrivateFileRequestEmail,
  formatExpiry,
};

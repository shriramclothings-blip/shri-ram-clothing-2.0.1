'use strict';

/**
 * Shri Ram Clothings — Enterprise Employee Dual-Channel Communication Service
 * Handles Email (with Resend + PDF attachments) & WhatsApp (text + ID Card PDF docs)
 * for onboarding, profile/photo updates, ID card issue/reissue/renew/status/expiry,
 * Employee Privilege (20% OFF) updates & receipts, Company Notices, and direct HR messaging.
 */

const crypto = require('crypto');
const { pool } = require('../config/db');
const { sendMail } = require('./mailService');
const whatsappService = require('./whatsappService');
const { getPublicSiteUrl } = require('../utils/publicUrls');
const { generateCardsPdfBuffer, buildVerifyUrl, evaluateCardState } = require('./IdCardService');

const YEAR = new Date().getFullYear();
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@shriramclothings.in';
const LOGO_LIGHT_URL = 'https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png';

const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

let _schemaReadyPromise = null;
async function ensureEmployeeCommSchema() {
  if (_schemaReadyPromise) return _schemaReadyPromise;
  _schemaReadyPromise = (async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS src_employee_comm_logs (
          id              SERIAL PRIMARY KEY,
          employee_id     INT REFERENCES src_users(id) ON DELETE SET NULL,
          employee_name   VARCHAR(180),
          employee_code   VARCHAR(60),
          event_type      VARCHAR(80) NOT NULL,
          channel         VARCHAR(20) NOT NULL,
          recipient       VARCHAR(255),
          subject         VARCHAR(255),
          message_preview TEXT,
          status          VARCHAR(30) NOT NULL DEFAULT 'sent',
          error_message   TEXT,
          has_attachment  BOOLEAN NOT NULL DEFAULT FALSE,
          attachment_name VARCHAR(180),
          metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_by      INT REFERENCES src_users(id) ON DELETE SET NULL,
          created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS src_employee_notices (
          id                  SERIAL PRIMARY KEY,
          notice_ref          VARCHAR(40) UNIQUE NOT NULL,
          title               VARCHAR(240) NOT NULL,
          category            VARCHAR(40) NOT NULL DEFAULT 'announcement',
          priority            VARCHAR(20) NOT NULL DEFAULT 'normal',
          body                TEXT NOT NULL,
          target_scope        VARCHAR(30) NOT NULL DEFAULT 'all',
          target_value        VARCHAR(120),
          target_employee_ids INT[] NOT NULL DEFAULT '{}',
          send_email          BOOLEAN NOT NULL DEFAULT TRUE,
          send_whatsapp       BOOLEAN NOT NULL DEFAULT TRUE,
          email_sent_count    INT NOT NULL DEFAULT 0,
          wa_sent_count       INT NOT NULL DEFAULT 0,
          failed_count        INT NOT NULL DEFAULT 0,
          created_by          INT REFERENCES src_users(id) ON DELETE SET NULL,
          created_by_name     VARCHAR(180),
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS src_employee_notice_reads (
          notice_id       INT NOT NULL REFERENCES src_employee_notices(id) ON DELETE CASCADE,
          employee_id     INT NOT NULL REFERENCES src_users(id) ON DELETE CASCADE,
          acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (notice_id, employee_id)
        );
        ALTER TABLE src_users
          ADD COLUMN IF NOT EXISTS emp_email_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
          ADD COLUMN IF NOT EXISTS emp_whatsapp_opt_in BOOLEAN NOT NULL DEFAULT TRUE;
      `);
    } catch (e) {
      console.warn('[empCommSchema]', e.message);
      _schemaReadyPromise = null;
    }
  })();
  return _schemaReadyPromise;
}

function buildEmpEmailHtml({ badgeText = 'Staff Update', badgeColor = '#c9a96e', title, greeting, bodyHtml, infoRows = [], ctaText = '', ctaUrl = '' }) {
  const site = getPublicSiteUrl();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <style>@media only screen and (max-width:600px){.src-wrap{width:100%!important}.src-pad{padding:24px 18px!important}}</style>
</head>
<body style="margin:0;padding:16px 8px;background:#f5f0e8;font-family:'Inter',Arial,sans-serif;">
  <div class="src-wrap" style="max-width:580px;margin:auto;background:#faf7f2;border:1px solid #e6e0d8;">
    <div style="background:#112239;padding:24px 28px;text-align:center;border-bottom:2px solid #c9a96e;">
      <img src="${LOGO_LIGHT_URL}" alt="Shri Ram Clothings" style="height:48px;width:auto;max-width:210px;display:block;margin:0 auto 8px;" />
      <div style="font-size:9px;letter-spacing:0.26em;color:#e6d5be;text-transform:uppercase;">Internal Staff &amp; HR Communications</div>
    </div>
    <div class="src-pad" style="padding:32px 36px 26px;">
      <p style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:${badgeColor};margin:0 0 10px;">${esc(badgeText)}</p>
      <h2 style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#112239;margin:0 0 14px;">${esc(title)}</h2>
      ${greeting ? `<p style="color:#374151;font-size:14px;line-height:1.7;margin:0 0 14px;">${greeting}</p>` : ''}
      <div style="color:#4b5563;font-size:14px;line-height:1.75;margin:0 0 20px;">${bodyHtml}</div>
      ${infoRows.length ? `
      <div style="background:#f5f0e8;border:1px solid #e6e0d8;padding:16px 20px;margin-bottom:22px;border-radius:4px;">
        <table style="width:100%;font-size:13px;border-collapse:collapse;">
          ${infoRows.map(([k, v]) => `
          <tr>
            <td style="color:#6b7280;padding:5px 0;width:40%;vertical-align:top;">${esc(k)}</td>
            <td style="color:#112239;font-weight:600;padding:5px 0;">${v}</td>
          </tr>`).join('')}
        </table>
      </div>` : ''}
      ${ctaText && ctaUrl ? `
      <div style="margin:22px 0;">
        <a href="${esc(ctaUrl)}" style="display:inline-block;background:#112239;color:#ffffff;padding:13px 28px;text-decoration:none;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;border-radius:4px;border:1px solid #c9a96e;">${esc(ctaText)}</a>
      </div>` : ''}
      <div style="height:1px;background:#e6e0d8;margin:20px 0;"></div>
      <p style="color:#8a8275;font-size:11.5px;margin:0;line-height:1.6;">
        Manage your digital Employee ID card, privileges, and alert preferences from your <a href="${esc(site)}/profile" style="color:#8f6e33;font-weight:600;text-decoration:none;">Employee Portal</a>.
      </p>
    </div>
    <div style="padding:20px 28px;text-align:center;border-top:1px solid #e6e0d8;background:#f5f0e8;">
      <p style="color:#112239;font-size:11px;font-weight:700;margin:0;">&copy; ${YEAR} Shri Ram Clothings. All Rights Reserved.</p>
      <p style="color:#6d665c;font-size:10px;margin:5px 0 0;">HR &amp; Support: <a href="mailto:${SUPPORT_EMAIL}" style="color:#8f6e33;text-decoration:none;">${SUPPORT_EMAIL}</a> &bull; <a href="${esc(site)}" style="color:#8f6e33;text-decoration:none;">www.shriramclothings.in</a></p>
      <p style="color:#8a8275;font-size:10px;margin:4px 0 0;">Technology &amp; Operations Partner: Dinesh Global Enterprise Private Limited</p>
    </div>
  </div>
</body>
</html>`;
}

async function fetchEmployeeContact(employeeOrId) {
  if (employeeOrId && typeof employeeOrId === 'object' && employeeOrId.email) {
    const id = parseInt(employeeOrId.id, 10);
    if (!id) return employeeOrId;
  }
  const empId = typeof employeeOrId === 'object' ? parseInt(employeeOrId.id, 10) : parseInt(employeeOrId, 10);
  if (!empId) return null;
  await ensureEmployeeCommSchema();
  const res = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.employee_code, u.department, u.designation,
            COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name,
            u.employment_status, u.is_banned, u.avatar_url, u.id_photo_url,
            COALESCE(u.employee_privilege_enabled, TRUE) AS employee_privilege_enabled,
            COALESCE(u.employee_privilege_suspended, FALSE) AS employee_privilege_suspended,
            u.employee_privilege_discount_override,
            COALESCE(u.emp_email_opt_in, TRUE) AS emp_email_opt_in,
            COALESCE(u.emp_whatsapp_opt_in, TRUE) AS emp_whatsapp_opt_in
     FROM src_users u
     LEFT JOIN src_stores s ON s.id = u.store_id
     WHERE u.id = $1 LIMIT 1`,
    [empId]
  );
  return res.rows[0] || null;
}

async function fetchCardWithDetails(cardOrId) {
  const cardId = typeof cardOrId === 'object' ? parseInt(cardOrId.id, 10) : parseInt(cardOrId, 10);
  if (!cardId) return null;
  const res = await pool.query(
    `SELECT c.*,
            u.id AS user_id, u.name, u.name AS full_name, u.email, u.phone, u.phone AS mobile,
            u.role, u.employee_code, u.avatar_url, u.id_photo_url,
            COALESCE(u.id_photo_url, u.avatar_url) AS photo_url,
            u.department, u.designation, COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name,
            COALESCE(u.company_name, 'SHRI RAM CLOTHINGS') AS company_name,
            u.blood_group, u.date_of_birth, u.gender, u.residential_address, u.employment_status, u.is_banned AS employee_is_banned,
            cat.name AS category_name, cat.code_prefix AS category_prefix, cat.badge_color AS category_badge_color,
            tpl.name AS template_name, tpl.orientation, tpl.width_mm, tpl.height_mm,
            tpl.logo_url AS template_logo_url, tpl.signature_url AS template_signature_url,
            tpl.front_background_url, tpl.back_background_url, tpl.design_json
     FROM src_id_cards c
     JOIN src_users u ON u.id = c.employee_id
     LEFT JOIN src_stores s ON s.id = u.store_id
     LEFT JOIN src_id_card_categories cat ON cat.id = c.category_id
     LEFT JOIN src_id_card_templates tpl ON tpl.id = c.template_id
     WHERE c.id = $1 LIMIT 1`,
    [cardId]
  );
  if (!res.rows.length) return null;
  const card = res.rows[0];
  card.qr_url = buildVerifyUrl(card.qr_token);
  card.computed_state = evaluateCardState(card);
  return card;
}

async function logEmpComm({
  employee = null,
  eventType,
  channel,
  recipient,
  subject = null,
  messagePreview = '',
  status = 'sent',
  errorMessage = null,
  hasAttachment = false,
  attachmentName = null,
  metadata = {},
  actorId = null,
}) {
  try {
    await ensureEmployeeCommSchema();
    const res = await pool.query(
      `INSERT INTO src_employee_comm_logs
         (employee_id, employee_name, employee_code, event_type, channel, recipient,
          subject, message_preview, status, error_message, has_attachment, attachment_name, metadata, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)
       RETURNING id`,
      [
        employee?.id || null,
        employee?.name || employee?.full_name || null,
        employee?.employee_code || null,
        eventType,
        channel,
        recipient ? String(recipient).slice(0, 250) : null,
        subject ? String(subject).slice(0, 250) : null,
        messagePreview ? String(messagePreview).slice(0, 1500) : null,
        status,
        errorMessage ? String(errorMessage).slice(0, 500) : null,
        Boolean(hasAttachment),
        attachmentName ? String(attachmentName).slice(0, 180) : null,
        JSON.stringify(metadata || {}),
        actorId || null,
      ]
    );
    return res.rows[0]?.id || null;
  } catch (err) {
    console.warn('[empCommLog]', err.message);
    return null;
  }
}

async function dispatchEmployeeNotification({
  employee,
  eventType,
  emailSubject,
  emailHtml,
  whatsappText,
  attachments = [],
  waDocumentBuffer = null,
  waDocumentName = null,
  waDocumentCaption = null,
  channels = { email: true, whatsapp: true },
  respectOptIn = false,
  actorId = null,
  metadata = {},
}) {
  const emp = await fetchEmployeeContact(employee);
  if (!emp) return { email: { sent: false, reason: 'not_found' }, whatsapp: { sent: false, reason: 'not_found' } };

  const results = {
    employee_id: emp.id,
    email: { sent: false, skipped: true },
    whatsapp: { sent: false, skipped: true },
  };

  // 1. Email Channel
  if (channels.email !== false) {
    if (!emp.email) {
      await logEmpComm({
        employee: emp, eventType, channel: 'email', recipient: 'none', subject: emailSubject,
        messagePreview: whatsappText, status: 'skipped', errorMessage: 'No email address on employee profile',
        metadata, actorId,
      });
      results.email = { sent: false, skipped: true, reason: 'no_email' };
    } else if (respectOptIn && emp.emp_email_opt_in === false) {
      await logEmpComm({
        employee: emp, eventType, channel: 'email', recipient: emp.email, subject: emailSubject,
        messagePreview: whatsappText, status: 'skipped', errorMessage: 'Employee opted out of routine email alerts',
        metadata, actorId,
      });
      results.email = { sent: false, skipped: true, reason: 'opted_out' };
    } else if (!process.env.RESEND_API_KEY) {
      await logEmpComm({
        employee: emp, eventType, channel: 'email', recipient: emp.email, subject: emailSubject,
        messagePreview: whatsappText, status: 'skipped', errorMessage: 'RESEND_API_KEY not configured',
        hasAttachment: attachments.length > 0, attachmentName: attachments[0]?.filename || null,
        metadata, actorId,
      });
      results.email = { sent: false, skipped: true, reason: 'mail_not_configured' };
    } else {
      const ok = await sendMail(emp.email, emailSubject, emailHtml, attachments);
      await logEmpComm({
        employee: emp,
        eventType,
        channel: 'email',
        recipient: emp.email,
        subject: emailSubject,
        messagePreview: whatsappText,
        status: ok ? 'sent' : 'failed',
        errorMessage: ok ? null : 'Email provider rejected or failed delivery',
        hasAttachment: attachments.length > 0,
        attachmentName: attachments[0]?.filename || null,
        metadata,
        actorId,
      });
      results.email = { sent: Boolean(ok), skipped: false };
    }
  }

  // 2. WhatsApp Channel
  if (channels.whatsapp !== false) {
    const cleanPhone = String(emp.phone || '').replace(/\D/g, '');
    if (!emp.phone || cleanPhone.length < 10) {
      await logEmpComm({
        employee: emp, eventType, channel: 'whatsapp', recipient: emp.phone || 'none',
        subject: emailSubject, messagePreview: whatsappText, status: 'skipped',
        errorMessage: 'No valid mobile/WhatsApp number on employee profile',
        metadata, actorId,
      });
      results.whatsapp = { sent: false, skipped: true, reason: 'no_phone' };
    } else if (respectOptIn && emp.emp_whatsapp_opt_in === false) {
      await logEmpComm({
        employee: emp, eventType, channel: 'whatsapp', recipient: emp.phone,
        subject: emailSubject, messagePreview: whatsappText, status: 'skipped',
        errorMessage: 'Employee opted out of routine WhatsApp alerts',
        metadata, actorId,
      });
      results.whatsapp = { sent: false, skipped: true, reason: 'opted_out' };
    } else {
      try {
        let res;
        if (waDocumentBuffer && waDocumentName) {
          res = await whatsappService.sendDocument(emp.phone, waDocumentBuffer, waDocumentName, waDocumentCaption || whatsappText, {
            mode: 'auto_fallback',
            messageType: `employee_${eventType}`,
            recipientName: emp.name,
            metadata: { employeeId: emp.id, eventType, ...metadata },
          });
        } else {
          res = await whatsappService.sendText(emp.phone, whatsappText, {
            mode: 'auto_fallback',
            messageType: `employee_${eventType}`,
            recipientName: emp.name,
            metadata: { employeeId: emp.id, eventType, ...metadata },
          });
        }
        await logEmpComm({
          employee: emp,
          eventType,
          channel: 'whatsapp',
          recipient: res.recipient || emp.phone,
          subject: emailSubject,
          messagePreview: whatsappText,
          status: 'sent',
          hasAttachment: Boolean(waDocumentBuffer),
          attachmentName: waDocumentName || null,
          metadata: { ...metadata, messageId: res.messageId || null, modeUsed: res.modeUsed || null },
          actorId,
        });
        results.whatsapp = { sent: true, skipped: false, messageId: res.messageId || null };
      } catch (err) {
        const code = err?.code || '';
        const isOffline = ['NO_WHATSAPP_CONNECTED', 'SYSTEM_WA_NOT_CONNECTED', 'DEVICE_WA_NOT_CONNECTED'].includes(code);
        await logEmpComm({
          employee: emp,
          eventType,
          channel: 'whatsapp',
          recipient: emp.phone,
          subject: emailSubject,
          messagePreview: whatsappText,
          status: isOffline ? 'skipped' : 'failed',
          errorMessage: err.message,
          hasAttachment: Boolean(waDocumentBuffer),
          attachmentName: waDocumentName || null,
          metadata: { ...metadata, code },
          actorId,
        });
        results.whatsapp = { sent: false, skipped: isOffline, error: err.message, code };
      }
    }
  }

  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// Lifecycle Event Senders
// ─────────────────────────────────────────────────────────────────────────────

async function notifyEmployeeOnboarded(employeeOrId, { tempPassword = null, actorId = null } = {}) {
  const emp = await fetchEmployeeContact(employeeOrId);
  if (!emp) return null;
  const site = getPublicSiteUrl();
  const empCode = emp.employee_code || `EMP-${String(emp.id).padStart(5, '0')}`;
  const infoRows = [
    ['Employee ID', `<strong style="font-family:monospace">${esc(empCode)}</strong>`],
    ['Role', esc(String(emp.role || 'employee').replace(/_/g, ' ').toUpperCase())],
    ['Department', esc(emp.department || 'Operations')],
    ['Designation', esc(emp.designation || emp.role || 'Staff')],
    ['Branch', esc(emp.branch_name || 'Main Branch')],
    ...(tempPassword ? [['Temporary Password', `<code style="background:#112239;color:#e6d5be;padding:2px 8px;border-radius:3px;">${esc(tempPassword)}</code>`]] : []),
  ];

  const subject = `Welcome to Shri Ram Clothings — Employee Profile Activated (${empCode})`;
  const html = buildEmpEmailHtml({
    badgeText: 'Staff Onboarding',
    title: `Welcome aboard, ${emp.name}!`,
    greeting: 'Your official employee account on the Shri Ram Clothings centralized ecosystem is now active.',
    bodyHtml: `You can log in with your email (<strong>${esc(emp.email)}</strong>) to view your digital Employee ID Card, enjoy your exclusive Flat 20% Employee Privilege Discount, and receive official company notices.`,
    infoRows,
    ctaText: 'Open Employee Portal',
    ctaUrl: `${site}/login`,
  });

  const waText =
    `🎉 *Welcome to SHRI RAM CLOTHINGS!*\n\n` +
    `Hello *${emp.name}*,\n` +
    `Your official staff profile is now active:\n` +
    `• Employee ID: *${empCode}*\n` +
    `• Role: ${String(emp.role || 'employee').replace(/_/g, ' ').toUpperCase()}\n` +
    `• Dept: ${emp.department || 'Operations'} | Branch: ${emp.branch_name || 'Main Branch'}\n` +
    `• Email: ${emp.email}\n` +
    (tempPassword ? `• Temp Password: \`${tempPassword}\`\n` : '') +
    `\nLog in at: ${site}/login\n_Shri Ram Clothings HR Team_`;

  return dispatchEmployeeNotification({
    employee: emp,
    eventType: 'employee_onboarded',
    emailSubject: subject,
    emailHtml: html,
    whatsappText: waText,
    respectOptIn: false,
    actorId,
    metadata: { empCode },
  });
}

async function notifyProfileUpdated(employeeOrId, { changesSummary = [], actorId = null } = {}) {
  const emp = await fetchEmployeeContact(employeeOrId);
  if (!emp) return null;
  const site = getPublicSiteUrl();
  const empCode = emp.employee_code || `EMP-${String(emp.id).padStart(5, '0')}`;
  const changeLines = changesSummary.length ? changesSummary : ['Your employee profile information was updated by administration.'];

  const subject = `Employee Profile Updated — ${emp.name} (${empCode})`;
  const html = buildEmpEmailHtml({
    badgeText: 'Profile Synchronization',
    badgeColor: '#2563eb',
    title: 'Your Employee Profile Was Updated',
    greeting: `Hi ${esc(emp.name)},`,
    bodyHtml: `Your centralized Shri Ram Clothings staff record has been updated and synchronized across Website, Store POS, and Digital ID services:<br/><br/>` +
      changeLines.map((c) => `&bull; ${esc(c)}`).join('<br/>'),
    infoRows: [
      ['Employee ID', `<strong style="font-family:monospace">${esc(empCode)}</strong>`],
      ['Department', esc(emp.department || 'General')],
      ['Designation', esc(emp.designation || emp.role || 'Staff')],
      ['Branch', esc(emp.branch_name || 'Main Branch')],
      ['Status', esc(String(emp.employment_status || (emp.is_banned ? 'suspended' : 'active')).toUpperCase())],
    ],
    ctaText: 'View My Profile',
    ctaUrl: `${site}/profile`,
  });

  const waText =
    `📋 *SHRI RAM CLOTHINGS — Profile Updated*\n\n` +
    `Hi *${emp.name}* (${empCode}),\n` +
    `Your centralized staff profile has been updated:\n` +
    changeLines.map((c) => `• ${c}`).join('\n') +
    `\n\n• Dept: ${emp.department || 'General'} | Role: ${emp.designation || emp.role}\n` +
    `• Branch: ${emp.branch_name || 'Main Branch'}\n` +
    `View profile: ${site}/profile`;

  return dispatchEmployeeNotification({
    employee: emp,
    eventType: 'profile_updated',
    emailSubject: subject,
    emailHtml: html,
    whatsappText: waText,
    respectOptIn: true,
    actorId,
    metadata: { changesSummary },
  });
}

async function notifyPhotoUpdated(employeeOrId, { action = 'updated', actorId = null } = {}) {
  const emp = await fetchEmployeeContact(employeeOrId);
  if (!emp) return null;
  const site = getPublicSiteUrl();
  const empCode = emp.employee_code || `EMP-${String(emp.id).padStart(5, '0')}`;
  const isRemoved = action === 'removed';

  const subject = isRemoved
    ? `Employee Portrait Photo Removed (${empCode})`
    : `Employee & ID Card Photo Updated (${empCode})`;
  const html = buildEmpEmailHtml({
    badgeText: 'Identity Photograph Update',
    title: isRemoved ? 'Portrait Photograph Removed' : 'Your Portrait & ID Card Photo Is Updated',
    greeting: `Hi ${esc(emp.name)},`,
    bodyHtml: isRemoved
      ? 'Your portrait photograph on your centralized Shri Ram Clothings profile and CR80 ID card has been cleared. Please upload a clear portrait photo if needed for your ID card.'
      : 'Your portrait photograph has been uploaded and synchronized across your Website profile, CR80 Employee ID Card PDF/PNG, and store POS verification.',
    infoRows: [
      ['Employee ID', `<strong style="font-family:monospace">${esc(empCode)}</strong>`],
      ['Status', isRemoved ? 'Photo Cleared' : 'Synced Across ID Cards & POS'],
    ],
    ctaText: 'Inspect Profile & ID',
    ctaUrl: `${site}/profile`,
  });

  const waText =
    `📸 *SHRI RAM CLOTHINGS — ID Photo ${isRemoved ? 'Removed' : 'Updated'}*\n\n` +
    `Hi *${emp.name}* (${empCode}),\n` +
    (isRemoved
      ? 'Your portrait photo was removed from your centralized employee record.'
      : 'Your new portrait photo is now synced across your Employee Profile, ID Card & POS verification!') +
    `\nPortal: ${site}/profile`;

  return dispatchEmployeeNotification({
    employee: emp,
    eventType: 'photo_updated',
    emailSubject: subject,
    emailHtml: html,
    whatsappText: waText,
    respectOptIn: true,
    actorId,
    metadata: { action },
  });
}

async function notifyIdCardEvent(cardOrId, { eventType = 'id_card_issued', oldCardNumber = null, reason = null, attachPdf = true, actorId = null } = {}) {
  const card = await fetchCardWithDetails(cardOrId);
  if (!card) return null;
  const site = getPublicSiteUrl();
  const empCode = card.employee_code || `EMP-${String(card.employee_id).padStart(5, '0')}`;
  const state = card.computed_state?.result || card.status || 'active';

  let pdfBuf = null;
  const pdfFileName = `${card.card_number || 'ShriRamClothings-ID'}.pdf`;
  if (attachPdf) {
    try {
      pdfBuf = await generateCardsPdfBuffer([card], { mode: 'card' });
    } catch (e) {
      console.warn('[empIdPdfBuild]', e.message);
    }
  }

  let badgeText = 'Official Digital & CR80 ID Card';
  let badgeColor = '#c9a96e';
  let title = `Your Official Employee ID Card (${card.card_number})`;
  let bodyText = 'Your Shri Ram Clothings CR80 Employee ID Card has been generated. Your printable high-resolution PDF is attached below, along with your instant QR verification link.';

  if (eventType === 'id_card_reissued') {
    badgeText = 'ID Card Reissued & Replaced';
    badgeColor = '#2563eb';
    title = `Replacement ID Card Issued — ${card.card_number}`;
    bodyText = `A replacement CR80 Employee ID Card has been issued${oldCardNumber ? ` to replace your previous card (<strong>${esc(oldCardNumber)}</strong>, which is now permanently deactivated)` : ''}. Use the attached PDF and updated verification link going forward.`;
  } else if (eventType === 'id_card_renewed') {
    badgeText = 'ID Card Renewed';
    badgeColor = '#16a34a';
    title = `Employee ID Card Validity Extended — ${card.card_number}`;
    bodyText = 'Your Employee ID Card validity has been renewed. Your updated CR80 PDF is attached.';
  } else if (eventType === 'id_card_expiry_reminder') {
    badgeText = 'Renewal Reminder';
    badgeColor = '#d97706';
    title = `ID Card Expiring Soon — ${card.card_number}`;
    bodyText = 'Your Shri Ram Clothings Employee ID Card is approaching its expiry date. Please contact HR or your store manager to renew your ID card without interrupting store verification or employee privilege benefits.';
  } else if (eventType === 'id_card_status_changed') {
    const isNegative = ['suspended', 'revoked', 'expired'].includes(state);
    badgeText = `ID Card Status: ${String(state).toUpperCase()}`;
    badgeColor = isNegative ? '#dc2626' : '#16a34a';
    title = `Employee ID Card ${String(state).toUpperCase()} — ${card.card_number}`;
    bodyText = isNegative
      ? `Your Employee ID Card (<strong>${esc(card.card_number)}</strong>) has been marked <strong>${esc(String(state).toUpperCase())}</strong>. Store verification and Employee Privilege discounts linked to this card are paused until reactivated.`
      : `Your Employee ID Card (<strong>${esc(card.card_number)}</strong>) is now <strong>ACTIVE</strong> across all portals and store POS counters.`;
  } else if (eventType === 'id_card_resend') {
    badgeText = 'ID Card Copy Requested';
    title = `Your Official Employee ID Card Copy — ${card.card_number}`;
    bodyText = 'Here is your requested copy of your official Shri Ram Clothings Employee ID Card (PDF attached) along with verification details.';
  }

  const infoRows = [
    ['Card Number', `<strong style="font-family:monospace">${esc(card.card_number)}</strong>`],
    ['Employee ID', esc(empCode)],
    ['Category', esc(card.category_name || 'Employee ID')],
    ['Card Status', `<strong>${esc(String(state).toUpperCase())}</strong>`],
    ['Issue Date', card.issue_date ? new Date(card.issue_date).toLocaleDateString('en-IN') : 'Today'],
    ['Expiry Date', card.expiry_date ? new Date(card.expiry_date).toLocaleDateString('en-IN') : 'Open'],
    ...(oldCardNumber ? [['Replaced Card', `<span style="color:#dc2626;text-decoration:line-through">${esc(oldCardNumber)}</span> (Deactivated)`]] : []),
    ...(reason ? [['Reason / Note', esc(reason)]] : []),
  ];

  const subject = `${title} | Shri Ram Clothings`;
  const html = buildEmpEmailHtml({
    badgeText,
    badgeColor,
    title,
    greeting: `Hi ${esc(card.full_name || card.name)},`,
    bodyHtml: bodyText + (pdfBuf ? '<br/><br/>📎 <strong>Attached:</strong> Official Printable CR80 ID Card PDF.' : ''),
    infoRows,
    ctaText: 'Verify Digital ID Card',
    ctaUrl: card.qr_url || `${site}/profile`,
  });

  const waText =
    `🪪 *SHRI RAM CLOTHINGS — ${badgeText.toUpperCase()}*\n\n` +
    `Hi *${card.full_name || card.name}* (${empCode}),\n` +
    `• Card No: *${card.card_number}*\n` +
    `• Barcode: \`${card.barcode_value}\`\n` +
    `• Status: *${String(state).toUpperCase()}*\n` +
    `• Valid Until: ${card.expiry_date ? new Date(card.expiry_date).toLocaleDateString('en-IN') : 'Open'}\n` +
    (oldCardNumber ? `• Old Card Deactivated: ~${oldCardNumber}~\n` : '') +
    (reason ? `• Note: ${reason}\n` : '') +
    `\n🔗 Digital Verify Link:\n${card.qr_url}`;

  return dispatchEmployeeNotification({
    employee: { ...card, id: card.employee_id },
    eventType,
    emailSubject: subject,
    emailHtml: html,
    whatsappText: waText,
    attachments: pdfBuf ? [{ filename: pdfFileName, content: pdfBuf, contentType: 'application/pdf' }] : [],
    waDocumentBuffer: pdfBuf,
    waDocumentName: pdfBuf ? pdfFileName : null,
    waDocumentCaption: waText,
    respectOptIn: false, // Official ID card documents & status alerts should always reach employee
    actorId,
    metadata: { cardId: card.id, cardNumber: card.card_number, state, oldCardNumber, reason },
  });
}

async function notifyPrivilegeUpdated(employeeOrId, { privilegeEnabled, suspended, discountPercent = 20, notes = null, actorId = null } = {}) {
  const emp = await fetchEmployeeContact(employeeOrId);
  if (!emp) return null;
  const site = getPublicSiteUrl();
  const empCode = emp.employee_code || `EMP-${String(emp.id).padStart(5, '0')}`;
  const isPaused = Boolean(suspended) || privilegeEnabled === false;
  const effectivePct = emp.employee_privilege_discount_override != null
    ? Number(emp.employee_privilege_discount_override)
    : Number(discountPercent || 20);

  const subject = isPaused
    ? `Employee Privilege Program Paused (${empCode})`
    : `Employee Privilege Active — Flat ${effectivePct}% OFF (${empCode})`;

  const html = buildEmpEmailHtml({
    badgeText: 'Employee Privilege Program',
    badgeColor: isPaused ? '#d97706' : '#16a34a',
    title: isPaused ? 'Your Employee Discount Benefit Was Paused' : `Enjoy Flat ${effectivePct}% Employee Discount`,
    greeting: `Hi ${esc(emp.name)},`,
    bodyHtml: isPaused
      ? 'Administration has temporarily paused your Employee Privilege discount access. Your normal staff account remains active.'
      : `Your exclusive Shri Ram Clothings Employee Privilege discount (<strong>Flat ${effectivePct}% OFF</strong>) is active! It applies automatically on your online checkout and via your ID Card at store POS counters.`,
    infoRows: [
      ['Employee ID', `<strong style="font-family:monospace">${esc(empCode)}</strong>`],
      ['Privilege Status', isPaused ? '<strong style="color:#d97706">PAUSED</strong>' : `<strong style="color:#16a34a">ACTIVE (FLAT ${effectivePct}% OFF)</strong>`],
      ...(notes ? [['Admin Note', esc(notes)]] : []),
    ],
    ctaText: 'View My Privileges',
    ctaUrl: `${site}/profile`,
  });

  const waText =
    `🏷️ *SHRI RAM CLOTHINGS — Employee Privilege*\n\n` +
    `Hi *${emp.name}* (${empCode}),\n` +
    (isPaused
      ? `Your Employee Privilege discount access has been *PAUSED*.`
      : `Your exclusive *Flat ${effectivePct}% OFF* Employee Privilege benefit is *ACTIVE* on both Online Store & POS Counters!`) +
    (notes ? `\nNote: ${notes}` : '') +
    `\nCheck details: ${site}/profile`;

  return dispatchEmployeeNotification({
    employee: emp,
    eventType: 'privilege_updated',
    emailSubject: subject,
    emailHtml: html,
    whatsappText: waText,
    respectOptIn: true,
    actorId,
    metadata: { isPaused, effectivePct, notes },
  });
}

async function notifyPrivilegeTransactionUsed(employeeOrId, { orderRef, channel = 'website', subtotal = 0, discountAmount = 0, discountPercent = 20, finalPayable = 0, actorId = null } = {}) {
  const emp = await fetchEmployeeContact(employeeOrId);
  if (!emp) return null;
  const site = getPublicSiteUrl();
  const empCode = emp.employee_code || `EMP-${String(emp.id).padStart(5, '0')}`;
  const chLabel = channel === 'website_pos' ? 'Store Billing POS' : 'Main Website';

  const subject = `Employee Benefit Receipt (${inr(discountAmount)} Saved) — #${orderRef}`;
  const html = buildEmpEmailHtml({
    badgeText: 'Employee Privilege Receipt',
    badgeColor: '#16a34a',
    title: `You Saved ${inr(discountAmount)} with Your Employee Benefit!`,
    greeting: `Hi ${esc(emp.name)},`,
    bodyHtml: `Your Flat ${discountPercent}% Employee Privilege Discount was applied on order/bill <strong>#${esc(orderRef)}</strong> via ${esc(chLabel)}.`,
    infoRows: [
      ['Order / Bill Ref', `<strong style="font-family:monospace">#${esc(orderRef)}</strong>`],
      ['Channel', esc(chLabel)],
      ['Subtotal', inr(subtotal)],
      [`Employee Discount (${discountPercent}%)`, `<strong style="color:#16a34a">-${inr(discountAmount)}</strong>`],
      ['Final Payable', `<strong>${inr(finalPayable)}</strong>`],
    ],
    ctaText: 'View Savings History',
    ctaUrl: `${site}/profile`,
  });

  const waText =
    `✅ *Employee Privilege Savings Receipt*\n\n` +
    `Hi *${emp.name}* (${empCode}),\n` +
    `Your Flat ${discountPercent}% Employee Discount was used at *${chLabel}*:\n` +
    `• Ref: *#${orderRef}*\n` +
    `• Subtotal: ${inr(subtotal)}\n` +
    `• Saved: *-${inr(discountAmount)}*\n` +
    `• Paid: *${inr(finalPayable)}*`;

  return dispatchEmployeeNotification({
    employee: emp,
    eventType: 'privilege_used',
    emailSubject: subject,
    emailHtml: html,
    whatsappText: waText,
    respectOptIn: true,
    actorId,
    metadata: { orderRef, channel, discountAmount, finalPayable },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Employee Notice Board Broadcasts + Direct Messages
// ─────────────────────────────────────────────────────────────────────────────

async function resolveTargetEmployees({ targetScope = 'all', targetValue = '', targetEmployeeIds = [] }) {
  const scope = String(targetScope || 'all').toLowerCase();
  const val = String(targetValue || '').trim();
  const baseSql = `SELECT id, name, email, phone, role, employee_code, department, designation, branch_name, emp_email_opt_in, emp_whatsapp_opt_in
                   FROM src_users
                   WHERE role NOT IN ('user', 'seller', 'super_admin') AND COALESCE(is_banned, FALSE) = FALSE`;

  if (scope === 'selected' && Array.isArray(targetEmployeeIds) && targetEmployeeIds.length) {
    const ids = targetEmployeeIds.map((x) => parseInt(x, 10)).filter(Boolean);
    if (!ids.length) return [];
    const { rows } = await pool.query(`${baseSql} AND id = ANY($1::int[]) ORDER BY name ASC`, [ids]);
    return rows;
  }
  if (scope === 'department' && val) {
    const { rows } = await pool.query(`${baseSql} AND LOWER(COALESCE(department,'')) = LOWER($1) ORDER BY name ASC`, [val]);
    return rows;
  }
  if (scope === 'branch' && val) {
    const { rows } = await pool.query(`${baseSql} AND LOWER(COALESCE(branch_name,'')) = LOWER($1) ORDER BY name ASC`, [val]);
    return rows;
  }
  if (scope === 'role' && val) {
    const { rows } = await pool.query(`${baseSql} AND LOWER(role) = LOWER($1) ORDER BY name ASC`, [val]);
    return rows;
  }
  const { rows } = await pool.query(`${baseSql} ORDER BY name ASC`);
  return rows;
}

async function sendNoticeBroadcast({
  title,
  category = 'announcement',
  priority = 'normal',
  body,
  targetScope = 'all',
  targetValue = '',
  targetEmployeeIds = [],
  sendEmail = true,
  sendWhatsapp = true,
  actorId = null,
  actorName = 'HR Administration',
}) {
  await ensureEmployeeCommSchema();
  const noticeRef = `NTC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const cleanIds = Array.isArray(targetEmployeeIds) ? targetEmployeeIds.map((x) => parseInt(x, 10)).filter(Boolean) : [];
  const ins = await pool.query(
    `INSERT INTO src_employee_notices
       (notice_ref, title, category, priority, body, target_scope, target_value, target_employee_ids,
        send_email, send_whatsapp, created_by, created_by_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING *`,
    [noticeRef, title.trim(), category, priority, body.trim(), targetScope, targetValue || null, cleanIds, Boolean(sendEmail), Boolean(sendWhatsapp), actorId, actorName]
  );
  const notice = ins.rows[0];
  const recipients = await resolveTargetEmployees({ targetScope, targetValue, targetEmployeeIds: cleanIds });
  const site = getPublicSiteUrl();

  let emailSent = 0;
  let waSent = 0;
  let failed = 0;

  const prioColor = priority === 'urgent' ? '#dc2626' : priority === 'important' ? '#d97706' : '#112239';
  const prioPrefix = priority === 'urgent' ? '🚨 URGENT NOTICE: ' : priority === 'important' ? '⚠️ IMPORTANT NOTICE: ' : '📢 STAFF NOTICE: ';

  for (const emp of recipients) {
    const html = buildEmpEmailHtml({
      badgeText: `${String(category).toUpperCase()} · ${String(priority).toUpperCase()}`,
      badgeColor: prioColor,
      title: notice.title,
      greeting: `Hi ${esc(emp.name)},`,
      bodyHtml: `<div style="white-space:pre-wrap;">${esc(notice.body)}</div>`,
      infoRows: [
        ['Notice Ref', `<strong style="font-family:monospace">${esc(noticeRef)}</strong>`],
        ['Issued By', esc(actorName || 'Shri Ram Clothings Admin')],
        ['Priority', `<strong style="color:${prioColor}">${esc(String(priority).toUpperCase())}</strong>`],
      ],
      ctaText: 'Acknowledge Notice in Portal',
      ctaUrl: `${site}/profile`,
    });

    const waText =
      `${prioPrefix}*${notice.title}*\n` +
      `Ref: \`${noticeRef}\` | Category: ${category}\n\n` +
      `${notice.body}\n\n` +
      `— _${actorName || 'Shri Ram Clothings HR'}_`;

    const res = await dispatchEmployeeNotification({
      employee: emp,
      eventType: 'notice_broadcast',
      emailSubject: `[${noticeRef}] ${notice.title} | Shri Ram Clothings`,
      emailHtml: html,
      whatsappText: waText,
      channels: { email: sendEmail, whatsapp: sendWhatsapp },
      respectOptIn: priority === 'normal',
      actorId,
      metadata: { noticeId: notice.id, noticeRef, priority, category },
    });

    if (res.email?.sent) emailSent += 1;
    else if (sendEmail && !res.email?.skipped) failed += 1;

    if (res.whatsapp?.sent) waSent += 1;
    else if (sendWhatsapp && !res.whatsapp?.skipped) failed += 1;
  }

  await pool.query(
    `UPDATE src_employee_notices SET email_sent_count = $1, wa_sent_count = $2, failed_count = $3 WHERE id = $4`,
    [emailSent, waSent, failed, notice.id]
  );

  return {
    notice: { ...notice, email_sent_count: emailSent, wa_sent_count: waSent, failed_count: failed },
    total_recipients: recipients.length,
    email_sent_count: emailSent,
    wa_sent_count: waSent,
    failed_count: failed,
  };
}

async function sendDirectEmployeeMessage({
  employeeIds = [],
  subject,
  message,
  sendEmail = true,
  sendWhatsapp = true,
  attachIdCard = false,
  actorId = null,
  actorName = 'HR Administration',
}) {
  const recipients = await resolveTargetEmployees({ targetScope: 'selected', targetEmployeeIds: employeeIds });
  const site = getPublicSiteUrl();
  const summary = [];

  for (const emp of recipients) {
    let pdfBuf = null;
    let pdfName = null;
    if (attachIdCard) {
      const cardRow = await pool.query(
        `SELECT id FROM src_id_cards WHERE employee_id = $1 AND status = 'active' ORDER BY id DESC LIMIT 1`,
        [emp.id]
      );
      if (cardRow.rows.length) {
        const card = await fetchCardWithDetails(cardRow.rows[0].id);
        if (card) {
          try {
            pdfBuf = await generateCardsPdfBuffer([card], { mode: 'card' });
            pdfName = `${card.card_number}.pdf`;
          } catch (_) {}
        }
      }
    }

    const html = buildEmpEmailHtml({
      badgeText: 'Direct Staff Communication',
      title: subject,
      greeting: `Hi ${esc(emp.name)},`,
      bodyHtml: `<div style="white-space:pre-wrap;">${esc(message)}</div>` +
        (pdfBuf ? '<br/><br/>📎 Your active CR80 Employee ID Card PDF is attached.' : ''),
      infoRows: [
        ['Employee ID', `<strong style="font-family:monospace">${esc(emp.employee_code || `EMP-${emp.id}`)}</strong>`],
        ['From', esc(actorName || 'Shri Ram Clothings Admin')],
      ],
      ctaText: 'Open Employee Portal',
      ctaUrl: `${site}/profile`,
    });

    const waText =
      `✉️ *SHRI RAM CLOTHINGS — Staff Message*\n\n` +
      `Hi *${emp.name}*,\n` +
      `*${subject}*\n\n` +
      `${message}\n\n` +
      `— _${actorName || 'Shri Ram Clothings Admin'}_`;

    const res = await dispatchEmployeeNotification({
      employee: emp,
      eventType: 'direct_message',
      emailSubject: subject,
      emailHtml: html,
      whatsappText: waText,
      attachments: pdfBuf ? [{ filename: pdfName, content: pdfBuf, contentType: 'application/pdf' }] : [],
      waDocumentBuffer: pdfBuf,
      waDocumentName: pdfName,
      waDocumentCaption: waText,
      channels: { email: sendEmail, whatsapp: sendWhatsapp },
      respectOptIn: false,
      actorId,
      metadata: { attachIdCard, actorName },
    });
    summary.push({ employee_id: emp.id, name: emp.name, email: res.email, whatsapp: res.whatsapp });
  }

  return { sent_to: summary.length, results: summary };
}

async function sendExpiringCardReminders({ withinDays = 30, actorId = null } = {}) {
  const days = Math.max(1, Math.min(180, parseInt(withinDays, 10) || 30));
  const res = await pool.query(
    `SELECT id FROM src_id_cards
     WHERE status = 'active'
       AND expiry_date IS NOT NULL
       AND expiry_date >= CURRENT_DATE
       AND expiry_date <= CURRENT_DATE + ($1 || ' days')::interval
     ORDER BY expiry_date ASC`,
    [String(days)]
  );
  const outcomes = [];
  for (const row of res.rows) {
    const out = await notifyIdCardEvent(row.id, {
      eventType: 'id_card_expiry_reminder',
      attachPdf: true,
      reason: `Expiring within ${days} days — please renew soon.`,
      actorId,
    });
    outcomes.push(out);
  }
  return { scanned: res.rows.length, results: outcomes };
}

async function retryCommLog(logId, { actorId = null } = {}) {
  await ensureEmployeeCommSchema();
  const r = await pool.query('SELECT * FROM src_employee_comm_logs WHERE id = $1 LIMIT 1', [parseInt(logId, 10)]);
  if (!r.rows.length) throw Object.assign(new Error('Communication log entry not found'), { status: 404 });
  const row = r.rows[0];
  if (!row.employee_id) throw Object.assign(new Error('Original employee record no longer exists'), { status: 400 });

  const emp = await fetchEmployeeContact(row.employee_id);
  if (!emp) throw Object.assign(new Error('Employee record not found'), { status: 404 });

  if (row.metadata?.cardId) {
    return notifyIdCardEvent(row.metadata.cardId, {
      eventType: row.event_type === 'id_card_reissued' ? 'id_card_reissued' : row.event_type,
      oldCardNumber: row.metadata?.oldCardNumber || null,
      reason: row.metadata?.reason || null,
      attachPdf: true,
      actorId,
    });
  }

  return sendDirectEmployeeMessage({
    employeeIds: [emp.id],
    subject: row.subject || `Retry: ${row.event_type}`,
    message: row.message_preview || 'Update from Shri Ram Clothings Administration.',
    sendEmail: row.channel === 'email',
    sendWhatsapp: row.channel === 'whatsapp',
    attachIdCard: Boolean(row.has_attachment),
    actorId,
  });
}

module.exports = {
  ensureEmployeeCommSchema,
  notifyEmployeeOnboarded,
  notifyProfileUpdated,
  notifyPhotoUpdated,
  notifyIdCardEvent,
  notifyPrivilegeUpdated,
  notifyPrivilegeTransactionUsed,
  sendNoticeBroadcast,
  sendDirectEmployeeMessage,
  sendExpiringCardReminders,
  retryCommLog,
};

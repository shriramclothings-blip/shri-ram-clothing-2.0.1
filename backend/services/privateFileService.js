'use strict';

const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');
const { sendMail } = require('./mailService');
const { sendPushToAdmins, sendPushToUser } = require('../controllers/notificationController');
const { buildPrivateFileRequestEmail } = require('./privateFileEmailTemplates');
const { signFileAccess, decryptToken, buildPublicUploadUrl } = require('../utils/privateFileSecurity');
const { CHUNKS_ROOT, deletePrivateFileObject } = require('./privateFileStorageService');

const ALL_STATUSES = [
  'draft',
  'link_generated',
  'link_opened',
  'uploading',
  'partially_submitted',
  'submitted',
  'under_review',
  'additional_documents_required',
  'approved',
  'rejected',
  'completed',
  'expired',
  'revoked',
];

async function getSettings() {
  const res = await pool.query(`SELECT * FROM private_file_settings WHERE id = 1 LIMIT 1`);
  if (res.rows.length) return res.rows[0];
  await pool.query(`INSERT INTO private_file_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);
  const retry = await pool.query(`SELECT * FROM private_file_settings WHERE id = 1 LIMIT 1`);
  return retry.rows[0];
}

async function logActivity({
  requestId = null,
  fileId = null,
  actorType = 'system',
  actorId = null,
  actorName = 'System',
  eventType,
  description,
  metadata = {},
  ipAddress = null,
  userAgent = null,
}) {
  try {
    await pool.query(
      `INSERT INTO private_file_activity_logs
        (request_id, file_id, actor_type, actor_id, actor_name, event_type, description, metadata, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)`,
      [
        requestId,
        fileId,
        actorType,
        actorId || null,
        actorName || null,
        eventType,
        description,
        JSON.stringify(metadata || {}),
        ipAddress || null,
        userAgent ? String(userAgent).slice(0, 500) : null,
      ]
    );

    // Mirror key admin actions into existing src_activity_logs for unified audit visibility
    if (actorType === 'admin' && actorId) {
      await pool.query(
        `INSERT INTO src_activity_logs (admin_id, action, target_type, target_id, details)
         VALUES ($1, $2, $3, NULL, $4)`,
        [actorId, `PFC: ${eventType}`, 'private_file_request', String(description || '').slice(0, 500)]
      ).catch(() => {});
    }
  } catch (err) {
    console.warn('[PFC Activity] log warning:', err.message);
  }
}

async function getAdminRecipientEmails(settings) {
  const emailSet = new Set();
  const configured = String(settings?.admin_notification_emails || '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  configured.forEach((e) => emailSet.add(e));

  if (emailSet.size === 0) {
    const res = await pool.query(
      `SELECT email FROM src_users WHERE role IN ('super_admin', 'admin') AND is_banned = FALSE AND email IS NOT NULL`
    ).catch(() => ({ rows: [] }));
    res.rows.forEach((r) => {
      if (r.email) emailSet.add(r.email);
    });
  }
  return [...emailSet].slice(0, 10);
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildAdminAlertEmail({ title, requestCode, customerName, eventLabel, detail }) {
  return `
  <div style="font-family:Inter,Arial,sans-serif;background:#f4f4f5;padding:24px;color:#111827;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;padding:28px;">
      <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#71717a;margin-bottom:6px;">Shri Ram Clothings — Admin Alert</div>
      <h2 style="margin:0 0 12px;font-size:18px;font-weight:700;color:#0a0a0a;">${escapeHtml(eventLabel)}</h2>
      <p style="margin:0 0 18px;font-size:14px;color:#3f3f46;line-height:1.5;">${escapeHtml(detail)}</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;border-top:1px solid #e4e4e7;">
        <tr><td style="padding:8px 0;color:#71717a;width:140px;">Request ID</td><td style="padding:8px 0;font-weight:600;color:#0a0a0a;">${escapeHtml(requestCode)}</td></tr>
        <tr><td style="padding:8px 0;color:#71717a;">Title</td><td style="padding:8px 0;color:#0a0a0a;">${escapeHtml(title)}</td></tr>
        <tr><td style="padding:8px 0;color:#71717a;">Customer</td><td style="padding:8px 0;color:#0a0a0a;">${escapeHtml(customerName)}</td></tr>
      </table>
      <p style="margin:20px 0 0;font-size:12px;color:#71717a;">Open Admin Panel → Private File Collection to review this request.</p>
    </div>
  </div>`;
}

/**
 * Reuses existing Shri Ram Clothings notification infrastructure:
 * - src_notifications table (in-app admin notifications)
 * - sendPushToAdmins (existing VAPID web-push)
 * - sendMail (existing Resend mailService)
 */
async function notifyAdmins({ eventKey, request, eventLabel, detail }) {
  try {
    const settings = await getSettings();
    const toggleMap = {
      open: settings.notify_on_open,
      upload_start: settings.notify_on_upload_start,
      file_upload: settings.notify_on_file_upload,
      submit: settings.notify_on_submit,
      additional_submit: settings.notify_on_additional_submit,
      approaching_expiry: settings.notify_before_expiry,
    };
    if (toggleMap[eventKey] === false) return;

    const notifMsg = `[Private Files · ${request.request_code}] ${eventLabel}: ${detail}`;

    // 1. Insert in-app notification rows for active admins (reuses src_notifications)
    const adminsRes = await pool.query(
      `SELECT id FROM src_users WHERE role IN ('super_admin', 'admin', 'business_owner', 'store_admin') AND is_banned = FALSE`
    ).catch(() => ({ rows: [] }));
    for (const adm of adminsRes.rows) {
      await pool.query(
        `INSERT INTO src_notifications (user_id, message, type) VALUES ($1, $2, $3)`,
        [adm.id, notifMsg, 'private_file_collection']
      ).catch(() => {});
    }

    // 2. Existing Web Push to Admins
    sendPushToAdmins({
      title: `Private Files · ${eventLabel}`,
      body: `${request.request_code} — ${request.customer_name}: ${detail}`,
      icon: '/logo.png',
      badge: '/logo.png',
      data: { url: '/admin/private-file-collection' },
      tag: `pfc-${request.request_code}-${eventKey}`,
    }).catch(() => {});

    // 3. Existing Resend Email Service
    const emails = await getAdminRecipientEmails(settings);
    const html = buildAdminAlertEmail({
      title: request.title,
      requestCode: request.request_code,
      customerName: request.customer_name,
      eventLabel,
      detail,
    });
    for (const email of emails) {
      sendMail(email, `[PFC ${request.request_code}] ${eventLabel}`, html).catch(() => {});
    }
  } catch (err) {
    console.warn('[PFC Notify] warning:', err.message);
  }
}

async function recalculateRequestCounters(requestId) {
  await pool.query(
    `UPDATE private_file_requests r
     SET total_files_count = COALESCE((
           SELECT COUNT(*)::int FROM private_file_uploads u
           WHERE u.request_id = r.id AND u.is_deleted = FALSE
         ), 0),
         total_storage_bytes = COALESCE((
           SELECT SUM(u.file_size_bytes)::bigint FROM private_file_uploads u
           WHERE u.request_id = r.id AND u.is_deleted = FALSE
         ), 0),
         updated_at = NOW()
     WHERE r.id = $1`,
    [requestId]
  );
}

function attachSignedUrls(fileRecord, ttlSeconds = 300) {
  const previewable = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']).has(
    String(fileRecord.file_extension || '').toLowerCase()
  );
  const dlSig = signFileAccess({
    fileId: fileRecord.id,
    requestId: fileRecord.request_id,
    disposition: 'attachment',
    ttlSeconds,
  });
  const pvSig = previewable
    ? signFileAccess({
        fileId: fileRecord.id,
        requestId: fileRecord.request_id,
        disposition: 'inline',
        ttlSeconds,
      })
    : null;

  return {
    id: fileRecord.id,
    request_id: fileRecord.request_id,
    requirement_id: fileRecord.requirement_id,
    submission_id: fileRecord.submission_id,
    batch_number: fileRecord.batch_number,
    original_filename: fileRecord.original_filename,
    file_extension: fileRecord.file_extension,
    declared_mime_type: fileRecord.declared_mime_type,
    detected_mime_type: fileRecord.detected_mime_type,
    file_category: fileRecord.file_category,
    file_size_bytes: Number(fileRecord.file_size_bytes || 0),
    sha256_checksum: fileRecord.sha256_checksum,
    storage_provider: fileRecord.storage_provider,
    scan_status: fileRecord.scan_status,
    scan_detail: fileRecord.scan_detail,
    verification_status: fileRecord.verification_status,
    rejection_reason: fileRecord.rejection_reason,
    internal_note: fileRecord.internal_note,
    is_submitted: fileRecord.is_submitted,
    reviewed_by: fileRecord.reviewed_by,
    reviewed_at: fileRecord.reviewed_at,
    uploaded_at: fileRecord.uploaded_at,
    is_previewable: previewable,
    download_url: `/api/private-files/stream/${fileRecord.id}?disposition=attachment&exp=${dlSig.exp}&sig=${dlSig.sig}`,
    preview_url: pvSig
      ? `/api/private-files/stream/${fileRecord.id}?disposition=inline&exp=${pvSig.exp}&sig=${pvSig.sig}`
      : null,
    signed_url_expires_at: new Date(dlSig.exp * 1000).toISOString(),
  };
}

function formatTemplate(template, vars) {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ''
  );
}

function serializeAdminRequest(row, req = null, settings = null) {
  const rawToken = row.token_encrypted ? decryptToken(row.token_encrypted) : null;
  const uploadUrl = rawToken && !row.revoked_at ? buildPublicUploadUrl(rawToken, req) : null;
  const expiryLabel = row.expires_at
    ? new Date(row.expires_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
    : 'No expiration';

  const vars = {
    customer_name: row.customer_name,
    title: row.title,
    request_code: row.request_code,
    link: uploadUrl || '[Link revoked or unavailable]',
    expires_at: expiryLabel,
  };

  const whatsappMessage = settings ? formatTemplate(settings.whatsapp_share_template, vars) : '';
  const emailSubject = settings ? formatTemplate(settings.email_share_subject_template, vars) : '';
  const emailBody = settings ? formatTemplate(settings.email_share_body_template, vars) : '';

  const isExpired = Boolean(row.expires_at && new Date(row.expires_at).getTime() < Date.now());
  const effectiveStatus =
    row.status !== 'revoked' &&
    row.status !== 'completed' &&
    row.status !== 'approved' &&
    row.status !== 'rejected' &&
    isExpired
      ? 'expired'
      : row.status;

  return {
    id: row.id,
    request_code: row.request_code,
    token_prefix: row.token_prefix,
    customer_name: row.customer_name,
    customer_mobile: row.customer_mobile,
    customer_email: row.customer_email,
    customer_ref_id: row.customer_ref_id,
    order_ref_id: row.order_ref_id,
    title: row.title,
    instructions: row.instructions,
    internal_notes: row.internal_notes,
    status: effectiveStatus,
    raw_status: row.status,
    max_files: Number(row.max_files || 10),
    max_file_size_mb: Number(row.max_file_size_mb || 25),
    allowed_extensions: Array.isArray(row.allowed_extensions) ? row.allowed_extensions : [],
    password_protected: Boolean(row.password_protected),
    link_disabled: Boolean(row.link_disabled),
    is_expired: isExpired,
    expires_at: row.expires_at,
    revoked_at: row.revoked_at,
    revoke_reason: row.revoke_reason,
    first_opened_at: row.first_opened_at,
    last_opened_at: row.last_opened_at,
    open_count: Number(row.open_count || 0),
    submitted_at: row.submitted_at,
    completed_at: row.completed_at,
    last_emailed_at: row.last_emailed_at || null,
    email_sent_count: Number(row.email_sent_count || 0),
    last_notified_at: row.last_notified_at || null,
    current_batch_number: Number(row.current_batch_number || 1),
    total_files_count: Number(row.total_files_count || 0),
    total_storage_bytes: Number(row.total_storage_bytes || 0),
    created_by: row.created_by,
    created_by_name: row.created_by_name || null,
    template_id: row.template_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    upload_url: uploadUrl,
    share_helpers: {
      whatsapp_message: whatsappMessage,
      whatsapp_url: uploadUrl
        ? `https://wa.me/${String(row.customer_mobile || '').replace(/\D/g, '')}?text=${encodeURIComponent(whatsappMessage)}`
        : null,
      email_subject: emailSubject,
      email_body: emailBody,
      mailto_url: uploadUrl
        ? `mailto:${encodeURIComponent(row.customer_email || '')}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`
        : null,
    },
  };
}

/**
 * Periodic maintenance job:
 * 1. Marks overdue active requests as 'expired'.
 * 2. Sends approaching-expiration notifications to admins.
 * 3. Cleans up stale abandoned chunked upload directories.
 */
async function runMaintenanceJob() {
  try {
    // 1. Mark newly expired requests
    const expRes = await pool.query(
      `UPDATE private_file_requests
       SET status = 'expired', updated_at = NOW()
       WHERE expires_at IS NOT NULL
         AND expires_at < NOW()
         AND status NOT IN ('expired', 'revoked', 'completed', 'approved', 'rejected')
       RETURNING id, request_code, title, customer_name`
    );
    for (const r of expRes.rows) {
      await logActivity({
        requestId: r.id,
        actorType: 'system',
        eventType: 'link_expired',
        description: `Upload link expired automatically (${r.request_code}).`,
      });
    }

    // 2. Approaching expiration admin alerts
    const settings = await getSettings();
    if (settings.notify_before_expiry) {
      const warnHours = Math.max(1, Number(settings.expiry_warning_hours || 12));
      const soonRes = await pool.query(
        `SELECT * FROM private_file_requests
         WHERE expires_at IS NOT NULL
           AND expires_at > NOW()
           AND expires_at <= NOW() + ($1 || ' hours')::interval
           AND expiry_warning_sent_at IS NULL
           AND status NOT IN ('expired', 'revoked', 'completed', 'approved', 'rejected')
           AND link_disabled = FALSE`,
        [warnHours]
      );
      for (const reqRow of soonRes.rows) {
        await pool.query(
          `UPDATE private_file_requests SET expiry_warning_sent_at = NOW() WHERE id = $1`,
          [reqRow.id]
        );
        await notifyAdmins({
          eventKey: 'approaching_expiry',
          request: reqRow,
          eventLabel: 'Link Approaching Expiration',
          detail: `Link expires at ${new Date(reqRow.expires_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.`,
        });
      }
    }

    // 3. Clean up expired chunked upload sessions
    const staleChunks = await pool.query(
      `DELETE FROM private_file_upload_chunks WHERE expires_at < NOW() OR status = 'aborted' RETURNING id`
    );
    for (const ch of staleChunks.rows) {
      const dir = path.join(CHUNKS_ROOT, String(ch.id).replace(/[^a-zA-Z0-9-]/g, ''));
      try {
        if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      } catch {}
    }

    // 4. Retention policy purge for soft-deleted files older than retention_days
    const retentionDays = Math.max(7, Number(settings.retention_days || 90));
    const oldDeleted = await pool.query(
      `SELECT id, storage_provider, storage_key, storage_resource_type, file_extension
       FROM private_file_uploads
       WHERE is_deleted = TRUE AND deleted_at < NOW() - ($1 || ' days')::interval
       LIMIT 50`,
      [retentionDays]
    );
    for (const f of oldDeleted.rows) {
      await deletePrivateFileObject(f);
      await pool.query(`DELETE FROM private_file_uploads WHERE id = $1`, [f.id]);
    }
  } catch (err) {
    console.warn('[PFC Maintenance] warning:', err.message);
  }
}

/**
 * Matches a collection request's customer email / mobile / customer_ref_id
 * to an existing registered account in src_users so we can send them an
 * in-app notification + Web Push notification.
 */
async function findMatchingCustomerUser(requestRow) {
  try {
    const email = String(requestRow.customer_email || '').trim().toLowerCase();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      const r = await pool.query(
        `SELECT id, name, email FROM src_users WHERE LOWER(email) = $1 AND is_banned = FALSE LIMIT 1`,
        [email]
      );
      if (r.rows.length) return r.rows[0];
    }

    const refId = String(requestRow.customer_ref_id || '').trim();
    if (refId) {
      if (/^\d+$/.test(refId)) {
        const r = await pool.query(
          `SELECT id, name, email FROM src_users WHERE id = $1::int AND is_banned = FALSE LIMIT 1`,
          [parseInt(refId, 10)]
        );
        if (r.rows.length) return r.rows[0];
      } else {
        const r = await pool.query(
          `SELECT id, name, email FROM src_users WHERE UPPER(user_code) = UPPER($1) AND is_banned = FALSE LIMIT 1`,
          [refId]
        );
        if (r.rows.length) return r.rows[0];
      }
    }

    const digits = String(requestRow.customer_mobile || '').replace(/\D/g, '');
    if (digits.length >= 10) {
      const last10 = digits.slice(-10);
      const r = await pool.query(
        `SELECT id, name, email FROM src_users
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $1
           AND is_banned = FALSE
         LIMIT 1`,
        [last10]
      );
      if (r.rows.length) return r.rows[0];
    }
  } catch (err) {
    console.warn('[PFC Customer Lookup] warning:', err.message);
  }
  return null;
}

/**
 * Automatically emails the private upload link using the official Resend mailService
 * AND sends an in-app + Web Push notification to the matching registered customer user.
 */
async function notifyCustomerLink({
  requestRow,
  req = null,
  type = 'initial', // 'initial' | 'additional' | 'resend'
  reason = '',
  requirements = null,
  sendEmail = null,
  sendNotification = null,
  actorId = null,
  actorName = 'Admin',
}) {
  const result = {
    upload_url: null,
    email_attempted: false,
    email_sent: false,
    email_recipient: null,
    email_note: null,
    notification_sent: false,
    matched_user_id: null,
  };

  try {
    if (!requestRow || requestRow.revoked_at || requestRow.status === 'revoked' || requestRow.status === 'draft') {
      result.email_note = 'Link is revoked or still a draft.';
      return result;
    }

    const settings = await getSettings();
    const shouldEmail = sendEmail !== null ? Boolean(sendEmail) : (settings.auto_email_on_create !== false);
    const shouldNotify = sendNotification !== null ? Boolean(sendNotification) : (settings.auto_notify_customer_user !== false);

    const rawToken = requestRow.token_encrypted ? decryptToken(requestRow.token_encrypted) : null;
    if (!rawToken) {
      result.email_note = 'Active link token unavailable. Regenerate the link first.';
      return result;
    }

    const uploadUrl = buildPublicUploadUrl(rawToken, req);
    const uploadPath = `/upload/${rawToken}`;
    result.upload_url = uploadUrl;

    // Resolve matching registered user (for in-app/push notification and email fallback if customer_email omitted)
    const matchedUser = await findMatchingCustomerUser(requestRow);
    const recipientEmail = String(requestRow.customer_email || matchedUser?.email || '').trim();

    // Load requirements checklist if not passed explicitly
    let reqList = Array.isArray(requirements) ? requirements : null;
    if (!reqList) {
      const rqRes = await pool.query(
        `SELECT label, description, is_required, is_additional, round_number
         FROM private_file_requirements
         WHERE request_id = $1
         ORDER BY round_number DESC, sort_order ASC, created_at ASC`,
        [requestRow.id]
      ).catch(() => ({ rows: [] }));
      reqList = rqRes.rows;
    }

    // 1. Send formatted HTML Email via existing Resend mailService
    if (shouldEmail) {
      if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        result.email_note = 'No valid customer email address provided.';
      } else {
        result.email_attempted = true;
        result.email_recipient = recipientEmail;
        const { subject, html } = buildPrivateFileRequestEmail({
          customerName: requestRow.customer_name || matchedUser?.name || 'Customer',
          title: requestRow.title,
          requestCode: requestRow.request_code,
          orderRefId: requestRow.order_ref_id,
          instructions: requestRow.instructions,
          requirements: reqList,
          uploadUrl,
          expiresAt: requestRow.expires_at,
          maxFiles: requestRow.max_files,
          maxFileSizeMb: requestRow.max_file_size_mb,
          allowedExtensions: requestRow.allowed_extensions,
          passwordProtected: Boolean(requestRow.password_protected),
          isAdditional: type === 'additional',
          reason,
        });

        const sent = await sendMail(recipientEmail, subject, html);
        result.email_sent = Boolean(sent);

        if (sent) {
          await pool.query(
            `UPDATE private_file_requests
             SET last_emailed_at = NOW(),
                 email_sent_count = COALESCE(email_sent_count, 0) + 1,
                 updated_at = NOW()
             WHERE id = $1`,
            [requestRow.id]
          ).catch(() => {});

          await logActivity({
            requestId: requestRow.id,
            actorType: actorId ? 'admin' : 'system',
            actorId,
            actorName,
            eventType: type === 'additional' ? 'additional_email_sent' : 'customer_email_sent',
            description: `Private upload link emailed to ${recipientEmail} (${type}).`,
            metadata: { recipient: recipientEmail, type },
          });
        } else {
          result.email_note = process.env.RESEND_API_KEY
            ? 'Email service failed to deliver. Check Resend configuration/logs.'
            : 'RESEND_API_KEY is not configured on the server.';

          await logActivity({
            requestId: requestRow.id,
            actorType: 'system',
            eventType: 'customer_email_failed',
            description: `Could not deliver upload link email to ${recipientEmail}: ${result.email_note}`,
            metadata: { recipient: recipientEmail, type },
          });
        }
      }
    }

    // 2. Send in-app + Web Push notification to matching registered user
    if (shouldNotify && matchedUser) {
      result.matched_user_id = matchedUser.id;
      const pushTitle = type === 'additional'
        ? `Additional Documents Needed — ${requestRow.title}`
        : `Document Upload Request — ${requestRow.title}`;
      const pushBody = type === 'additional'
        ? `Shri Ram Clothings requested updated documents (${requestRow.request_code}).${reason ? ` ${reason}` : ''}`
        : `Please upload the requested documents using your private link (${requestRow.request_code}).`;

      await pool.query(
        `INSERT INTO src_notifications (user_id, message, type) VALUES ($1, $2, $3)`,
        [matchedUser.id, `${pushTitle}: ${pushBody} Open: ${uploadUrl}`, 'private_file_request']
      ).catch(() => {});

      await sendPushToUser(matchedUser.id, {
        title: pushTitle,
        body: pushBody,
        icon: '/logo.png',
        badge: '/logo.png',
        data: { url: uploadPath },
        tag: `pfc-cust-${requestRow.request_code}-${type}`,
      }).catch(() => {});

      await pool.query(
        `UPDATE private_file_requests SET last_notified_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [requestRow.id]
      ).catch(() => {});

      result.notification_sent = true;

      await logActivity({
        requestId: requestRow.id,
        actorType: actorId ? 'admin' : 'system',
        actorId,
        actorName,
        eventType: 'customer_notified',
        description: `In-app & push notification sent to registered user ${matchedUser.email || `#${matchedUser.id}`}.`,
        metadata: { user_id: matchedUser.id, type },
      });
    }
  } catch (err) {
    console.warn('[PFC Customer Notify] warning:', err.message);
    result.email_note = result.email_note || err.message;
  }

  return result;
}

module.exports = {
  ALL_STATUSES,
  getSettings,
  logActivity,
  notifyAdmins,
  notifyCustomerLink,
  findMatchingCustomerUser,
  recalculateRequestCounters,
  attachSignedUrls,
  serializeAdminRequest,
  runMaintenanceJob,
};

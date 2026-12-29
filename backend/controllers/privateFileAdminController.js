'use strict';

const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const { pool } = require('../config/db');
const {
  generateAccessToken,
  generateRequestCode,
  hashToken,
  encryptToken,
  decryptToken,
  buildContentDisposition,
  getClientIp,
  buildPublicUploadUrl,
} = require('../utils/privateFileSecurity');
const { ALL_ALLOWED_EXTENSIONS } = require('../utils/fileValidator');
const { buildZipBuffer } = require('../utils/zipBuilder');
const {
  readPrivateFileBuffer,
  deletePrivateFileObject,
  getStorageStatus,
} = require('../services/privateFileStorageService');
const {
  ALL_STATUSES,
  getSettings,
  logActivity,
  notifyCustomerLink,
  recalculateRequestCounters,
  attachSignedUrls,
  serializeAdminRequest,
} = require('../services/privateFileService');
const {
  ensurePrivateFileTables,
  resetPrivateFileMigrationCache,
  isMissingTableError,
} = require('../services/privateFileMigration');

async function handleAdminError(res, label, err) {
  console.error(`[PFC Admin ${label}]`, err?.code || '', err?.message || err);
  if (isMissingTableError(err)) {
    resetPrivateFileMigrationCache();
    await ensurePrivateFileTables({ force: true }).catch(() => {});
  }
  const code = err?.code || '';
  const detail = err?.message ? String(err.message).split('\n')[0].slice(0, 180) : 'Unexpected database error';
  return res.status(500).json({
    message: `Failed to ${label}: ${detail}`,
    code: code || undefined,
  });
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(id) {
  return UUID_REGEX.test(String(id || ''));
}

function normalizeExtensions(input, fallback) {
  if (!Array.isArray(input) || input.length === 0) return fallback || ALL_ALLOWED_EXTENSIONS;
  const cleaned = [...new Set(
    input
      .map((x) => String(x || '').toLowerCase().trim().replace(/^\./, ''))
      .filter((x) => ALL_ALLOWED_EXTENSIONS.includes(x))
  )];
  return cleaned.length > 0 ? cleaned : (fallback || ALL_ALLOWED_EXTENSIONS);
}

// ── 1. Overview Stats ────────────────────────────────────────────────────────
exports.getOverview = async (req, res) => {
  try {
    const [countsRes, storageRes, recentReqRes, recentActRes, pendingFilesRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_requests,
          COUNT(*) FILTER (WHERE status IN ('link_generated', 'link_opened', 'uploading', 'partially_submitted', 'additional_documents_required'))::int AS pending_requests,
          COUNT(*) FILTER (WHERE status IN ('submitted', 'under_review'))::int AS review_queue,
          COUNT(*) FILTER (WHERE status IN ('completed', 'approved'))::int AS completed_requests,
          COUNT(*) FILTER (WHERE status = 'expired' OR (expires_at IS NOT NULL AND expires_at < NOW() AND status NOT IN ('revoked','completed','approved','rejected')))::int AS expired_requests,
          COUNT(*) FILTER (WHERE status = 'revoked')::int AS revoked_requests,
          COUNT(*) FILTER (WHERE status = 'draft')::int AS draft_requests,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS created_last_7_days,
          COUNT(*) FILTER (WHERE submitted_at >= NOW() - INTERVAL '7 days')::int AS submitted_last_7_days
        FROM private_file_requests
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_files,
          COALESCE(SUM(file_size_bytes), 0)::bigint AS total_bytes,
          COUNT(*) FILTER (WHERE verification_status = 'pending')::int AS pending_verification,
          COUNT(*) FILTER (WHERE verification_status = 'verified')::int AS verified_files,
          COUNT(*) FILTER (WHERE verification_status = 'rejected')::int AS rejected_files
        FROM private_file_uploads
        WHERE is_deleted = FALSE
      `),
      pool.query(`
        SELECT r.*, u.name AS created_by_name
        FROM private_file_requests r
        LEFT JOIN src_users u ON u.id = r.created_by
        ORDER BY r.updated_at DESC
        LIMIT 8
      `),
      pool.query(`
        SELECT l.*, r.request_code, r.title AS request_title, r.customer_name
        FROM private_file_activity_logs l
        LEFT JOIN private_file_requests r ON r.id = l.request_id
        ORDER BY l.created_at DESC
        LIMIT 12
      `),
      pool.query(`
        SELECT f.*, r.request_code, r.customer_name, r.title AS request_title
        FROM private_file_uploads f
        JOIN private_file_requests r ON r.id = f.request_id
        WHERE f.is_deleted = FALSE AND f.verification_status = 'pending'
        ORDER BY f.uploaded_at DESC
        LIMIT 6
      `),
    ]);

    const settings = await getSettings();
    res.json({
      stats: countsRes.rows[0],
      storage: {
        ...storageRes.rows[0],
        total_bytes: Number(storageRes.rows[0]?.total_bytes || 0),
        max_total_storage_mb: Number(settings.max_total_storage_mb || 10240),
        runtime: getStorageStatus(),
      },
      recent_requests: recentReqRes.rows.map((r) => serializeAdminRequest(r, req, settings)),
      recent_activity: recentActRes.rows,
      pending_files: pendingFilesRes.rows.map((f) => ({
        ...attachSignedUrls(f, settings.signed_url_ttl_seconds),
        request_code: f.request_code,
        customer_name: f.customer_name,
        request_title: f.request_title,
      })),
    });
  } catch (err) {
    return handleAdminError(res, 'load overview', err);
  }
};

// ── 2. List / Search / Filter Requests ───────────────────────────────────────
exports.listRequests = async (req, res) => {
  try {
    const {
      search = '',
      status = '',
      bucket = '',
      created_from = '',
      created_to = '',
      submitted_from = '',
      submitted_to = '',
      expires_from = '',
      expires_to = '',
      page = 1,
      limit = 25,
    } = req.query;

    const where = [];
    const params = [];

    const addParam = (val) => {
      params.push(val);
      return `$${params.length}`;
    };

    const searchText = Array.isArray(search) ? String(search[0] || '') : String(search || '');
    if (searchText.trim()) {
      const q = addParam(`%${searchText.trim()}%`);
      where.push(`(
        r.customer_name ILIKE ${q}
        OR r.customer_mobile ILIKE ${q}
        OR r.request_code ILIKE ${q}
        OR COALESCE(r.order_ref_id, '') ILIKE ${q}
        OR COALESCE(r.customer_ref_id, '') ILIKE ${q}
        OR r.title ILIKE ${q}
        OR EXISTS (
          SELECT 1 FROM private_file_uploads uf
          WHERE uf.request_id = r.id AND uf.is_deleted = FALSE AND uf.original_filename ILIKE ${q}
        )
      )`);
    }

    if (status && ALL_STATUSES.includes(status)) {
      const p = addParam(status);
      where.push(`r.status = ${p}`);
    } else if (bucket === 'pending') {
      where.push(`r.status IN ('draft','link_generated','link_opened','uploading','partially_submitted','additional_documents_required')`);
    } else if (bucket === 'review') {
      where.push(`r.status IN ('submitted','under_review')`);
    } else if (bucket === 'completed') {
      where.push(`r.status IN ('completed','approved')`);
    } else if (bucket === 'expired') {
      where.push(`(r.status IN ('expired','revoked') OR (r.expires_at IS NOT NULL AND r.expires_at < NOW() AND r.status NOT IN ('completed','approved','rejected')))`);
    }

    if (created_from) where.push(`r.created_at >= ${addParam(created_from)}::timestamptz`);
    if (created_to) where.push(`r.created_at <= (${addParam(created_to)}::date + INTERVAL '1 day')`);
    if (submitted_from) where.push(`r.submitted_at >= ${addParam(submitted_from)}::timestamptz`);
    if (submitted_to) where.push(`r.submitted_at <= (${addParam(submitted_to)}::date + INTERVAL '1 day')`);
    if (expires_from) where.push(`r.expires_at >= ${addParam(expires_from)}::timestamptz`);
    if (expires_to) where.push(`r.expires_at <= (${addParam(expires_to)}::date + INTERVAL '1 day')`);

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
    const offset = (pageNum - 1) * pageSize;

    const [countRes, listRes, settings] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM private_file_requests r ${whereClause}`, params),
      pool.query(
        `SELECT r.*, u.name AS created_by_name,
          (SELECT COUNT(*)::int FROM private_file_requirements req WHERE req.request_id = r.id) AS requirements_count,
          (SELECT COUNT(*)::int FROM private_file_uploads uf WHERE uf.request_id = r.id AND uf.is_deleted = FALSE AND uf.verification_status = 'verified') AS verified_files_count
         FROM private_file_requests r
         LEFT JOIN src_users u ON u.id = r.created_by
         ${whereClause}
         ORDER BY r.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
      getSettings(),
    ]);

    res.json({
      total: countRes.rows[0]?.total || 0,
      page: pageNum,
      limit: pageSize,
      items: listRes.rows.map((r) => ({
        ...serializeAdminRequest(r, req, settings),
        requirements_count: r.requirements_count || 0,
        verified_files_count: r.verified_files_count || 0,
      })),
    });
  } catch (err) {
    return handleAdminError(res, 'load requests', err);
  }
};

// ── 3. Create Collection Request ─────────────────────────────────────────────
exports.createRequest = async (req, res) => {
  const client = await pool.connect();
  try {
    const settings = await getSettings();
    const {
      customer_name,
      customer_mobile,
      customer_email = null,
      customer_ref_id = null,
      order_ref_id = null,
      title,
      instructions = '',
      internal_notes = '',
      requirements = [],
      max_files,
      max_file_size_mb,
      allowed_extensions,
      expires_at = null,
      expires_in_hours = null,
      password = '',
      save_as_draft = false,
      send_email = null,
      template_id = null,
    } = req.body || {};

    if (!String(customer_name || '').trim()) {
      return res.status(400).json({ message: 'Customer name is required.' });
    }
    if (!String(customer_mobile || '').trim()) {
      return res.status(400).json({ message: 'Customer mobile number is required.' });
    }
    if (!String(title || '').trim()) {
      return res.status(400).json({ message: 'Request title is required.' });
    }

    const rawToken = generateAccessToken();
    const tokenHash = hashToken(rawToken);
    const tokenEncrypted = encryptToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 6);
    const requestCode = generateRequestCode();

    const maxFilesNum = Math.min(200, Math.max(1, parseInt(max_files || settings.default_max_files || 10, 10)));
    const maxFileSizeNum = Math.min(500, Math.max(0.5, Number(max_file_size_mb || settings.default_max_file_size_mb || 25)));
    const allowedExts = normalizeExtensions(allowed_extensions, settings.allowed_extensions);

    let resolvedExpiry = null;
    if (expires_at) {
      const parsed = new Date(expires_at);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ message: 'Invalid expiration date.' });
      }
      if (parsed.getTime() <= Date.now()) {
        return res.status(400).json({ message: 'Expiration date must be in the future.' });
      }
      resolvedExpiry = parsed.toISOString();
    } else if (expires_in_hours !== null && expires_in_hours !== '' && Number(expires_in_hours) > 0) {
      resolvedExpiry = new Date(Date.now() + Number(expires_in_hours) * 3600 * 1000).toISOString();
    } else {
      const hrs = Number(settings.default_expiry_hours || 72);
      resolvedExpiry = new Date(Date.now() + hrs * 3600 * 1000).toISOString();
    }

    const trimmedPass = String(password || '').trim();
    const passwordHash = trimmedPass ? await bcrypt.hash(trimmedPass, 10) : null;
    const status = save_as_draft ? 'draft' : 'link_generated';

    await client.query('BEGIN');

    const insertRes = await client.query(
      `INSERT INTO private_file_requests (
         request_code, token_hash, token_encrypted, token_prefix,
         customer_name, customer_mobile, customer_email, customer_ref_id, order_ref_id,
         title, instructions, internal_notes, status,
         max_files, max_file_size_mb, allowed_extensions,
         password_hash, password_protected, expires_at,
         business_id, created_by, updated_by, template_id
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,$20,$21,$21,$22
       ) RETURNING *`,
      [
        requestCode,
        tokenHash,
        tokenEncrypted,
        tokenPrefix,
        String(customer_name).trim(),
        String(customer_mobile).trim(),
        customer_email ? String(customer_email).trim() : null,
        customer_ref_id ? String(customer_ref_id).trim() : null,
        order_ref_id ? String(order_ref_id).trim() : null,
        String(title).trim(),
        String(instructions || '').trim(),
        String(internal_notes || '').trim(),
        status,
        maxFilesNum,
        maxFileSizeNum,
        JSON.stringify(allowedExts),
        passwordHash,
        Boolean(passwordHash),
        resolvedExpiry,
        req.user?.business_id || null,
        req.user?.id || null,
        template_id && isUuid(template_id) ? template_id : null,
      ]
    );

    const requestRow = insertRes.rows[0];

    const cleanReqs = (Array.isArray(requirements) ? requirements : [])
      .filter((r) => r && String(r.label || '').trim())
      .map((r, idx) => ({
        label: String(r.label).trim().slice(0, 200),
        description: String(r.description || '').trim().slice(0, 500),
        is_required: r.is_required !== false,
        allowed_extensions: Array.isArray(r.allowed_extensions) && r.allowed_extensions.length
          ? normalizeExtensions(r.allowed_extensions, allowedExts)
          : null,
        sort_order: idx,
      }));

    for (const rItem of cleanReqs) {
      await client.query(
        `INSERT INTO private_file_requirements
          (request_id, label, description, is_required, allowed_extensions, sort_order, created_by)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)`,
        [
          requestRow.id,
          rItem.label,
          rItem.description,
          rItem.is_required,
          rItem.allowed_extensions ? JSON.stringify(rItem.allowed_extensions) : null,
          rItem.sort_order,
          req.user?.id || null,
        ]
      );
    }

    await client.query('COMMIT');

    await logActivity({
      requestId: requestRow.id,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: save_as_draft ? 'request_draft_created' : 'link_generated',
      description: save_as_draft
        ? `Draft collection request ${requestCode} created for ${customer_name}.`
        : `Collection request ${requestCode} created with private upload link for ${customer_name}.`,
      metadata: {
        requirements_count: cleanReqs.length,
        password_protected: Boolean(passwordHash),
        expires_at: resolvedExpiry,
      },
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    // Automatically email private link & notify matching customer user (unless saved as draft or disabled)
    let delivery = null;
    if (!save_as_draft) {
      delivery = await notifyCustomerLink({
        requestRow,
        req,
        type: 'initial',
        requirements: cleanReqs,
        sendEmail: typeof send_email === 'boolean' ? send_email : null,
        sendNotification: typeof send_email === 'boolean' ? send_email : null,
        actorId: req.user?.id || null,
        actorName: req.user?.name || 'Admin',
      });
    }

    const freshRow = delivery && (delivery.email_sent || delivery.notification_sent)
      ? (await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [requestRow.id])).rows[0] || requestRow
      : requestRow;

    res.status(201).json({
      request: serializeAdminRequest({ ...freshRow, created_by_name: req.user?.name }, req, settings),
      delivery,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleAdminError(res, 'create collection request', err);
  } finally {
    client.release();
  }
};

// ── 4. Request Detail Page ───────────────────────────────────────────────────
exports.getRequestDetail = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const [reqRes, reqsRes, subsRes, filesRes, logsRes, settings] = await Promise.all([
      pool.query(
        `SELECT r.*, u.name AS created_by_name
         FROM private_file_requests r
         LEFT JOIN src_users u ON u.id = r.created_by
         WHERE r.id = $1`,
        [id]
      ),
      pool.query(
        `SELECT * FROM private_file_requirements
         WHERE request_id = $1
         ORDER BY round_number ASC, sort_order ASC, created_at ASC`,
        [id]
      ),
      pool.query(
        `SELECT * FROM private_file_submissions
         WHERE request_id = $1
         ORDER BY batch_number DESC, created_at DESC`,
        [id]
      ),
      pool.query(
        `SELECT f.*, rv.name AS reviewed_by_name, rq.label AS requirement_label
         FROM private_file_uploads f
         LEFT JOIN src_users rv ON rv.id = f.reviewed_by
         LEFT JOIN private_file_requirements rq ON rq.id = f.requirement_id
         WHERE f.request_id = $1 AND f.is_deleted = FALSE
         ORDER BY f.batch_number DESC, f.uploaded_at DESC`,
        [id]
      ),
      pool.query(
        `SELECT * FROM private_file_activity_logs
         WHERE request_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [id]
      ),
      getSettings(),
    ]);

    if (!reqRes.rows.length) {
      return res.status(404).json({ message: 'Collection request not found.' });
    }

    const ttl = Number(settings.signed_url_ttl_seconds || 300);

    res.json({
      request: serializeAdminRequest(reqRes.rows[0], req, settings),
      requirements: reqsRes.rows,
      submissions: subsRes.rows,
      files: filesRes.rows.map((f) => ({
        ...attachSignedUrls(f, ttl),
        reviewed_by_name: f.reviewed_by_name || null,
        requirement_label: f.requirement_label || null,
      })),
      activity: logsRes.rows,
    });
  } catch (err) {
    return handleAdminError(res, 'load request details', err);
  }
};

// ── 5. Update Request Metadata / Status ──────────────────────────────────────
exports.updateRequest = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const existing = await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id]);
    if (!existing.rows.length) return res.status(404).json({ message: 'Request not found.' });
    const curr = existing.rows[0];

    const {
      title,
      instructions,
      internal_notes,
      status,
      max_files,
      max_file_size_mb,
      allowed_extensions,
      password,
      remove_password,
    } = req.body || {};

    const updates = [];
    const params = [];
    const add = (col, val, cast = '') => {
      params.push(val);
      updates.push(`${col} = $${params.length}${cast}`);
    };

    if (title !== undefined) add('title', String(title).trim().slice(0, 250));
    if (instructions !== undefined) add('instructions', String(instructions).trim());
    if (internal_notes !== undefined) add('internal_notes', String(internal_notes).trim());
    if (max_files !== undefined) add('max_files', Math.min(200, Math.max(1, parseInt(max_files, 10) || curr.max_files)));
    if (max_file_size_mb !== undefined) add('max_file_size_mb', Math.min(500, Math.max(0.5, Number(max_file_size_mb) || curr.max_file_size_mb)));
    if (Array.isArray(allowed_extensions)) {
      add('allowed_extensions', JSON.stringify(normalizeExtensions(allowed_extensions, curr.allowed_extensions)), '::jsonb');
    }

    if (remove_password === true) {
      add('password_hash', null);
      add('password_protected', false);
    } else if (password && String(password).trim()) {
      const hash = await bcrypt.hash(String(password).trim(), 10);
      add('password_hash', hash);
      add('password_protected', true);
    }

    let statusChanged = false;
    if (status && ALL_STATUSES.includes(status) && status !== curr.status) {
      add('status', status);
      statusChanged = true;
      if (status === 'completed') add('completed_at', new Date().toISOString(), '::timestamptz');
      if (status === 'revoked') {
        add('revoked_at', new Date().toISOString(), '::timestamptz');
        add('revoked_by', req.user?.id || null);
      }
    }

    if (!updates.length) return res.status(400).json({ message: 'No changes provided.' });
    add('updated_by', req.user?.id || null);
    updates.push('updated_at = NOW()');

    params.push(id);
    const updRes = await pool.query(
      `UPDATE private_file_requests SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );

    await logActivity({
      requestId: id,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: statusChanged ? 'status_updated' : 'request_updated',
      description: statusChanged
        ? `Status updated from "${curr.status}" to "${status}".`
        : 'Request details updated by administrator.',
      metadata: { previous_status: curr.status, new_status: status || curr.status },
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    const settings = await getSettings();
    res.json({ request: serializeAdminRequest(updRes.rows[0], req, settings) });
  } catch (err) {
    return handleAdminError(res, 'update request', err);
  }
};

// ── 6. Link Management Actions ───────────────────────────────────────────────
exports.linkAction = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const { action, expires_at, extend_hours, reason } = req.body || {};
    const existing = await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id]);
    if (!existing.rows.length) return res.status(404).json({ message: 'Request not found.' });
    const curr = existing.rows[0];

    let updatedRow;
    let eventType = action;
    let desc = '';

    if (action === 'disable') {
      const r = await pool.query(
        `UPDATE private_file_requests SET link_disabled = TRUE, updated_by = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, req.user?.id || null]
      );
      updatedRow = r.rows[0];
      eventType = 'link_disabled';
      desc = 'Upload link temporarily disabled by admin.';
    } else if (action === 'enable') {
      const r = await pool.query(
        `UPDATE private_file_requests SET link_disabled = FALSE, updated_by = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, req.user?.id || null]
      );
      updatedRow = r.rows[0];
      eventType = 'link_enabled';
      desc = 'Upload link re-enabled by admin.';
    } else if (action === 'revoke') {
      const r = await pool.query(
        `UPDATE private_file_requests
         SET status = 'revoked', revoked_at = NOW(), revoked_by = $2, revoke_reason = $3,
             link_disabled = TRUE, updated_by = $2, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, req.user?.id || null, String(reason || '').trim() || 'Revoked by administrator']
      );
      updatedRow = r.rows[0];
      eventType = 'link_revoked';
      desc = `Upload link revoked immediately.${reason ? ` Reason: ${reason}` : ''}`;
    } else if (action === 'extend') {
      let newExpiry;
      if (expires_at) {
        const d = new Date(expires_at);
        if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
          return res.status(400).json({ message: 'New expiration date must be valid and in the future.' });
        }
        newExpiry = d.toISOString();
      } else {
        const hrs = Math.max(1, Math.min(8760, Number(extend_hours || 48)));
        const baseTime = curr.expires_at && new Date(curr.expires_at).getTime() > Date.now()
          ? new Date(curr.expires_at).getTime()
          : Date.now();
        newExpiry = new Date(baseTime + hrs * 3600 * 1000).toISOString();
      }
      const nextStatus = curr.status === 'expired' ? 'link_generated' : curr.status;
      const r = await pool.query(
        `UPDATE private_file_requests
         SET expires_at = $2::timestamptz, status = $3, expiry_warning_sent_at = NULL,
             updated_by = $4, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, newExpiry, nextStatus, req.user?.id || null]
      );
      updatedRow = r.rows[0];
      eventType = 'expiration_extended';
      desc = `Link expiration updated to ${new Date(newExpiry).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.`;
    } else if (action === 'regenerate') {
      const rawToken = generateAccessToken();
      const newHash = hashToken(rawToken);
      const newEnc = encryptToken(rawToken);
      const newPrefix = rawToken.slice(0, 6);
      const nextStatus = ['revoked', 'draft', 'expired'].includes(curr.status) ? 'link_generated' : curr.status;
      const nextExpiry =
        !curr.expires_at || new Date(curr.expires_at).getTime() <= Date.now()
          ? new Date(Date.now() + 72 * 3600 * 1000).toISOString()
          : curr.expires_at;

      const r = await pool.query(
        `UPDATE private_file_requests
         SET token_hash = $2, token_encrypted = $3, token_prefix = $4,
             revoked_at = NULL, revoked_by = NULL, revoke_reason = NULL,
             link_disabled = FALSE, status = $5, expires_at = $6::timestamptz,
             expiry_warning_sent_at = NULL, updated_by = $7, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, newHash, newEnc, newPrefix, nextStatus, nextExpiry, req.user?.id || null]
      );
      updatedRow = r.rows[0];
      eventType = 'link_regenerated';
      desc = 'New cryptographically secure upload link generated; previous link invalidated.';
    } else if (action === 'activate') {
      const r = await pool.query(
        `UPDATE private_file_requests
         SET status = CASE WHEN status = 'draft' THEN 'link_generated' ELSE status END,
             link_disabled = FALSE, updated_by = $2, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, req.user?.id || null]
      );
      updatedRow = r.rows[0];
      eventType = 'link_generated';
      desc = 'Draft request activated and link made live.';
    } else {
      return res.status(400).json({ message: 'Invalid link action.' });
    }

    await logActivity({
      requestId: id,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType,
      description: desc,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    let delivery = null;
    if (action === 'activate' && curr.status === 'draft') {
      delivery = await notifyCustomerLink({
        requestRow: updatedRow,
        req,
        type: 'initial',
        actorId: req.user?.id || null,
        actorName: req.user?.name || 'Admin',
      });
    } else if (action === 'regenerate' && req.body?.send_email === true) {
      delivery = await notifyCustomerLink({
        requestRow: updatedRow,
        req,
        type: 'resend',
        sendEmail: true,
        sendNotification: true,
        actorId: req.user?.id || null,
        actorName: req.user?.name || 'Admin',
      });
    }

    const freshRow = delivery && (delivery.email_sent || delivery.notification_sent)
      ? (await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id])).rows[0] || updatedRow
      : updatedRow;

    const settings = await getSettings();
    res.json({ request: serializeAdminRequest(freshRow, req, settings), delivery });
  } catch (err) {
    return handleAdminError(res, 'perform link action', err);
  }
};

// ── 7. QR Code Generation ────────────────────────────────────────────────────
exports.getQrCode = async (req, res) => {
  try {
    const { id } = req.params;
    const format = req.query.format === 'svg' ? 'svg' : 'png';
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const r = await pool.query(`SELECT request_code, token_encrypted, revoked_at FROM private_file_requests WHERE id = $1`, [id]);
    if (!r.rows.length) return res.status(404).json({ message: 'Request not found.' });
    const row = r.rows[0];
    if (row.revoked_at) return res.status(400).json({ message: 'Cannot generate QR for a revoked link.' });

    const rawToken = decryptToken(row.token_encrypted);
    if (!rawToken) return res.status(400).json({ message: 'Active link token unavailable. Regenerate the link.' });
    const url = buildPublicUploadUrl(rawToken, req);

    if (format === 'svg') {
      const svg = await QRCode.toString(url, { type: 'svg', margin: 2, width: 320, color: { dark: '#0a0a0a', light: '#ffffff' } });
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Content-Disposition', `attachment; filename="${row.request_code}-qr.svg"`);
      return res.send(svg);
    }

    const buf = await QRCode.toBuffer(url, { type: 'png', margin: 2, width: 512, color: { dark: '#0a0a0a', light: '#ffffff' } });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${row.request_code}-qr.png"`);
    return res.send(buf);
  } catch (err) {
    return handleAdminError(res, 'generate QR code', err);
  }
};

// ── 7b. Send / Resend Link Email & Notification to Customer ──────────────────
exports.sendCustomerLinkEmail = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const r = await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id]);
    if (!r.rows.length) return res.status(404).json({ message: 'Request not found.' });
    const curr = r.rows[0];

    if (curr.status === 'draft') {
      return res.status(400).json({ message: 'Activate this draft request before emailing the link.' });
    }
    if (curr.revoked_at || curr.status === 'revoked') {
      return res.status(400).json({ message: 'Cannot email a revoked link. Regenerate a new link first.' });
    }

    const overrideEmail = String(req.body?.email || '').trim();
    const requestForSend = overrideEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(overrideEmail)
      ? { ...curr, customer_email: overrideEmail }
      : curr;

    if (overrideEmail && overrideEmail !== curr.customer_email) {
      await pool.query(`UPDATE private_file_requests SET customer_email = $2, updated_at = NOW() WHERE id = $1`, [id, overrideEmail]);
    }

    const delivery = await notifyCustomerLink({
      requestRow: requestForSend,
      req,
      type: req.body?.type === 'additional' ? 'additional' : 'resend',
      reason: String(req.body?.reason || '').trim(),
      sendEmail: true,
      sendNotification: true,
      actorId: req.user?.id || null,
      actorName: req.user?.name || 'Admin',
    });

    if (!delivery.email_sent && !delivery.notification_sent) {
      return res.status(400).json({
        message: delivery.email_note || 'No customer email or matching registered account found.',
        delivery,
      });
    }

    const fresh = await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id]);
    const settings = await getSettings();
    res.json({
      request: serializeAdminRequest(fresh.rows[0], req, settings),
      delivery,
      message: [
        delivery.email_sent ? `Email sent to ${delivery.email_recipient}` : null,
        delivery.notification_sent ? 'In-app & push notification delivered' : null,
      ].filter(Boolean).join(' · '),
    });
  } catch (err) {
    return handleAdminError(res, 'send link email', err);
  }
};

// ── 8. Request More Documents ────────────────────────────────────────────────
exports.requestMoreDocuments = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const {
      requirements = [],
      instructions = '',
      reason = '',
      due_at = null,
      replace_file_id = null,
      send_email = true,
    } = req.body || {};

    const existing = await client.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id]);
    if (!existing.rows.length) return res.status(404).json({ message: 'Request not found.' });
    const curr = existing.rows[0];

    const items = (Array.isArray(requirements) ? requirements : [])
      .filter((r) => r && String(r.label || '').trim());

    if (!items.length && !replace_file_id) {
      return res.status(400).json({ message: 'Specify at least one missing or replacement document.' });
    }

    const nextRound = Number(curr.current_batch_number || 1) + 1;
    let parsedDue = null;
    if (due_at) {
      const d = new Date(due_at);
      if (!Number.isNaN(d.getTime())) parsedDue = d.toISOString();
    }

    await client.query('BEGIN');

    if (replace_file_id && isUuid(replace_file_id)) {
      const fRes = await client.query(
        `UPDATE private_file_uploads
         SET verification_status = 'replacement_requested', rejection_reason = $2, reviewed_by = $3, reviewed_at = NOW()
         WHERE id = $1 AND request_id = $4
         RETURNING original_filename, requirement_id`,
        [replace_file_id, String(reason || '').trim() || 'Replacement requested', req.user?.id || null, id]
      );
      if (fRes.rows.length) {
        const f = fRes.rows[0];
        if (f.requirement_id) {
          await client.query(
            `UPDATE private_file_requirements SET status = 'replacement_requested', admin_reason = $2, due_at = COALESCE($3::timestamptz, due_at), updated_at = NOW() WHERE id = $1`,
            [f.requirement_id, String(reason || '').trim() || 'Replacement requested', parsedDue]
          );
        }
        if (!items.length) {
          items.push({
            label: `Replacement for ${f.original_filename}`,
            description: reason || 'Please upload a clearer or corrected version of this file.',
            is_required: true,
          });
        }
      }
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      await client.query(
        `INSERT INTO private_file_requirements
          (request_id, label, description, is_required, is_additional, round_number, replacement_for_file_id, admin_reason, due_at, sort_order, created_by)
         VALUES ($1,$2,$3,$4,TRUE,$5,$6,$7,$8::timestamptz,$9,$10)`,
        [
          id,
          String(item.label).trim().slice(0, 200),
          String(item.description || '').trim().slice(0, 500),
          item.is_required !== false,
          nextRound,
          replace_file_id && isUuid(replace_file_id) ? replace_file_id : null,
          String(reason || item.reason || '').trim() || null,
          parsedDue,
          i,
          req.user?.id || null,
        ]
      );
    }

    // Extend link deadline if requested new due date is later than current expiration
    const shouldExtendExpiry =
      parsedDue && (!curr.expires_at || new Date(parsedDue).getTime() > new Date(curr.expires_at).getTime());
    const newInstructions = instructions
      ? [curr.instructions, `[Additional Request — Round ${nextRound}] ${String(instructions).trim()}`].filter(Boolean).join('\n\n')
      : curr.instructions;

    const updReq = await client.query(
      `UPDATE private_file_requests
       SET status = 'additional_documents_required',
           current_batch_number = $2,
           instructions = $3,
           expires_at = CASE WHEN $4::boolean THEN $5::timestamptz ELSE expires_at END,
           updated_by = $6,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, nextRound, newInstructions, Boolean(shouldExtendExpiry), parsedDue, req.user?.id || null]
    );

    await client.query('COMMIT');

    await logActivity({
      requestId: id,
      fileId: replace_file_id && isUuid(replace_file_id) ? replace_file_id : null,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: 'additional_documents_requested',
      description: `Requested ${items.length} additional document(s) (Round ${nextRound}).${reason ? ` Reason: ${reason}` : ''}`,
      metadata: { round: nextRound, labels: items.map((x) => x.label), due_at: parsedDue },
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    let delivery = null;
    if (send_email !== false) {
      delivery = await notifyCustomerLink({
        requestRow: updReq.rows[0],
        req,
        type: 'additional',
        reason: String(reason || '').trim(),
        requirements: items,
        sendEmail: true,
        sendNotification: true,
        actorId: req.user?.id || null,
        actorName: req.user?.name || 'Admin',
      });
    }

    const freshRow = delivery && (delivery.email_sent || delivery.notification_sent)
      ? (await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [id])).rows[0] || updReq.rows[0]
      : updReq.rows[0];

    const settings = await getSettings();
    res.json({ request: serializeAdminRequest(freshRow, req, settings), delivery });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleAdminError(res, 'request additional documents', err);
  } finally {
    client.release();
  }
};

// ── 9. List All Uploaded Files (Submitted Files Section) ─────────────────────
exports.listAllFiles = async (req, res) => {
  try {
    const { search = '', verification_status = '', file_category = '', page = 1, limit = 30 } = req.query;
    const where = ['f.is_deleted = FALSE'];
    const params = [];
    const add = (val) => {
      params.push(val);
      return `$${params.length}`;
    };

    const searchText = Array.isArray(search) ? String(search[0] || '') : String(search || '');
    if (searchText.trim()) {
      const q = add(`%${searchText.trim()}%`);
      where.push(`(f.original_filename ILIKE ${q} OR r.request_code ILIKE ${q} OR r.customer_name ILIKE ${q} OR r.customer_mobile ILIKE ${q} OR COALESCE(r.order_ref_id,'') ILIKE ${q})`);
    }
    if (verification_status) where.push(`f.verification_status = ${add(verification_status)}`);
    if (file_category) where.push(`f.file_category = ${add(file_category)}`);

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));
    const offset = (pageNum - 1) * pageSize;

    const [countRes, rowsRes, settings] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM private_file_uploads f
         JOIN private_file_requests r ON r.id = f.request_id
         WHERE ${where.join(' AND ')}`,
        params
      ),
      pool.query(
        `SELECT f.*, r.request_code, r.customer_name, r.customer_mobile, r.title AS request_title, r.order_ref_id
         FROM private_file_uploads f
         JOIN private_file_requests r ON r.id = f.request_id
         WHERE ${where.join(' AND ')}
         ORDER BY f.uploaded_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
      getSettings(),
    ]);

    const ttl = Number(settings.signed_url_ttl_seconds || 300);
    res.json({
      total: countRes.rows[0]?.total || 0,
      page: pageNum,
      limit: pageSize,
      items: rowsRes.rows.map((f) => ({
        ...attachSignedUrls(f, ttl),
        request_code: f.request_code,
        customer_name: f.customer_name,
        customer_mobile: f.customer_mobile,
        request_title: f.request_title,
        order_ref_id: f.order_ref_id,
      })),
    });
  } catch (err) {
    return handleAdminError(res, 'load files', err);
  }
};

// ── 10. File Admin Actions (Verify / Reject / Note / Replace / Delete) ───────
exports.updateFile = async (req, res) => {
  try {
    const { fileId } = req.params;
    if (!isUuid(fileId)) return res.status(400).json({ message: 'Invalid file ID.' });

    const fRes = await pool.query(`SELECT * FROM private_file_uploads WHERE id = $1 AND is_deleted = FALSE`, [fileId]);
    if (!fRes.rows.length) return res.status(404).json({ message: 'File not found.' });
    const file = fRes.rows[0];

    const { action, verification_status, rejection_reason, internal_note } = req.body || {};
    const nextStatus =
      action === 'verify' ? 'verified'
      : action === 'reject' ? 'rejected'
      : action === 'request_replacement' ? 'replacement_requested'
      : ['pending', 'verified', 'rejected', 'replacement_requested'].includes(verification_status)
        ? verification_status
        : file.verification_status;

    const upd = await pool.query(
      `UPDATE private_file_uploads
       SET verification_status = $2,
           rejection_reason = $3,
           internal_note = $4,
           reviewed_by = $5,
           reviewed_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        fileId,
        nextStatus,
        rejection_reason !== undefined ? String(rejection_reason).trim() : file.rejection_reason,
        internal_note !== undefined ? String(internal_note).trim() : file.internal_note,
        req.user?.id || null,
      ]
    );

    if (file.requirement_id && ['verified', 'rejected', 'replacement_requested'].includes(nextStatus)) {
      await pool.query(
        `UPDATE private_file_requirements
         SET status = $2, admin_reason = COALESCE($3, admin_reason), updated_at = NOW()
         WHERE id = $1`,
        [file.requirement_id, nextStatus, rejection_reason ? String(rejection_reason).trim() : null]
      );
    }

    await logActivity({
      requestId: file.request_id,
      fileId,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: action === 'note' ? 'file_note_updated' : `file_${nextStatus}`,
      description: action === 'note'
        ? `Updated internal note on "${file.original_filename}".`
        : `File "${file.original_filename}" marked as ${nextStatus}.${rejection_reason ? ` Reason: ${rejection_reason}` : ''}`,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    const settings = await getSettings();
    res.json({ file: attachSignedUrls(upd.rows[0], settings.signed_url_ttl_seconds) });
  } catch (err) {
    return handleAdminError(res, 'update file', err);
  }
};

exports.deleteFile = async (req, res) => {
  try {
    const { fileId } = req.params;
    const hardDelete = req.query.permanent === 'true';
    if (!isUuid(fileId)) return res.status(400).json({ message: 'Invalid file ID.' });

    const fRes = await pool.query(`SELECT * FROM private_file_uploads WHERE id = $1`, [fileId]);
    if (!fRes.rows.length) return res.status(404).json({ message: 'File not found.' });
    const file = fRes.rows[0];

    if (hardDelete) {
      await deletePrivateFileObject(file);
      await pool.query(`DELETE FROM private_file_uploads WHERE id = $1`, [fileId]);
    } else {
      await deletePrivateFileObject(file);
      await pool.query(
        `UPDATE private_file_uploads SET is_deleted = TRUE, deleted_at = NOW(), deleted_by = $2 WHERE id = $1`,
        [fileId, req.user?.id || null]
      );
    }

    await recalculateRequestCounters(file.request_id);

    await logActivity({
      requestId: file.request_id,
      fileId: hardDelete ? null : fileId,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: 'file_deleted',
      description: `File "${file.original_filename}" deleted by administrator.`,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    res.json({ deleted: true, id: fileId });
  } catch (err) {
    return handleAdminError(res, 'delete file', err);
  }
};

// ── 11. Bulk Download All Files as ZIP ───────────────────────────────────────
exports.downloadRequestZip = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const reqRes = await pool.query(`SELECT request_code, customer_name FROM private_file_requests WHERE id = $1`, [id]);
    if (!reqRes.rows.length) return res.status(404).json({ message: 'Request not found.' });

    const filesRes = await pool.query(
      `SELECT * FROM private_file_uploads WHERE request_id = $1 AND is_deleted = FALSE ORDER BY batch_number ASC, uploaded_at ASC`,
      [id]
    );
    if (!filesRes.rows.length) {
      return res.status(404).json({ message: 'No files available to download for this request.' });
    }

    const entries = [];
    for (const f of filesRes.rows) {
      try {
        const buf = await readPrivateFileBuffer(f);
        entries.push({
          name: `Batch_${f.batch_number}/${f.original_filename}`,
          data: buf,
          date: f.uploaded_at ? new Date(f.uploaded_at) : new Date(),
        });
      } catch (readErr) {
        console.warn(`[PFC ZIP] Skipping unreadable file ${f.id}:`, readErr.message);
      }
    }

    if (!entries.length) {
      return res.status(404).json({ message: 'Stored files could not be retrieved from private storage.' });
    }

    const zipBuf = buildZipBuffer(entries);
    const zipName = `${reqRes.rows[0].request_code}-documents.zip`;

    await logActivity({
      requestId: id,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: 'bulk_zip_downloaded',
      description: `Downloaded ZIP archive (${entries.length} files).`,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', buildContentDisposition('attachment', zipName));
    res.setHeader('Content-Length', String(zipBuf.length));
    res.setHeader('Cache-Control', 'no-store');
    res.send(zipBuf);
  } catch (err) {
    return handleAdminError(res, 'generate ZIP archive', err);
  }
};

// ── 12. Request Templates CRUD ───────────────────────────────────────────────
exports.listTemplates = async (req, res) => {
  try {
    const r = await pool.query(`SELECT * FROM private_file_templates ORDER BY is_system DESC, name ASC`);
    res.json({ items: r.rows });
  } catch (err) {
    return handleAdminError(res, 'load templates', err);
  }
};

exports.createTemplate = async (req, res) => {
  try {
    const {
      name,
      title,
      description = '',
      instructions = '',
      requirements = [],
      max_files = 10,
      max_file_size_mb = 25,
      default_expiry_hours = 72,
      allowed_extensions,
    } = req.body || {};

    if (!String(name || '').trim() || !String(title || '').trim()) {
      return res.status(400).json({ message: 'Template name and title are required.' });
    }

    const r = await pool.query(
      `INSERT INTO private_file_templates
        (name, title, description, instructions, requirements, max_files, max_file_size_mb, default_expiry_hours, allowed_extensions, is_system, created_by)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,FALSE,$10)
       RETURNING *`,
      [
        String(name).trim().slice(0, 160),
        String(title).trim().slice(0, 250),
        String(description).trim(),
        String(instructions).trim(),
        JSON.stringify(Array.isArray(requirements) ? requirements.filter((x) => x && x.label) : []),
        Math.min(200, Math.max(1, parseInt(max_files, 10) || 10)),
        Math.min(500, Math.max(0.5, Number(max_file_size_mb) || 25)),
        Math.min(8760, Math.max(1, parseInt(default_expiry_hours, 10) || 72)),
        JSON.stringify(normalizeExtensions(allowed_extensions, ALL_ALLOWED_EXTENSIONS)),
        req.user?.id || null,
      ]
    );
    res.status(201).json({ template: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'A template with this name already exists.' });
    return handleAdminError(res, 'create template', err);
  }
};

exports.deleteTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid template ID.' });
    await pool.query(`DELETE FROM private_file_templates WHERE id = $1 AND is_system = FALSE`, [id]);
    res.json({ deleted: true });
  } catch (err) {
    return handleAdminError(res, 'delete template', err);
  }
};

// ── 13. Storage Analytics ────────────────────────────────────────────────────
exports.getStorageAnalytics = async (req, res) => {
  try {
    const [summaryRes, byRequestRes, byTypeRes, byProviderRes, settings] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_files,
          COALESCE(SUM(file_size_bytes), 0)::bigint AS total_bytes,
          COUNT(*) FILTER (WHERE is_deleted = FALSE)::int AS active_files,
          COALESCE(SUM(file_size_bytes) FILTER (WHERE is_deleted = FALSE), 0)::bigint AS active_bytes,
          COUNT(DISTINCT request_id) FILTER (WHERE is_deleted = FALSE)::int AS requests_with_files
        FROM private_file_uploads
      `),
      pool.query(`
        SELECT
          r.id, r.request_code, r.customer_name, r.title, r.status, r.created_at,
          COUNT(f.id)::int AS files_count,
          COALESCE(SUM(f.file_size_bytes), 0)::bigint AS storage_bytes
        FROM private_file_requests r
        JOIN private_file_uploads f ON f.request_id = r.id AND f.is_deleted = FALSE
        GROUP BY r.id
        ORDER BY storage_bytes DESC
        LIMIT 50
      `),
      pool.query(`
        SELECT
          LOWER(file_extension) AS extension,
          file_category AS category,
          COUNT(*)::int AS files_count,
          COALESCE(SUM(file_size_bytes), 0)::bigint AS storage_bytes
        FROM private_file_uploads
        WHERE is_deleted = FALSE
        GROUP BY LOWER(file_extension), file_category
        ORDER BY storage_bytes DESC
      `),
      pool.query(`
        SELECT
          storage_provider,
          COUNT(*)::int AS files_count,
          COALESCE(SUM(file_size_bytes), 0)::bigint AS storage_bytes
        FROM private_file_uploads
        WHERE is_deleted = FALSE
        GROUP BY storage_provider
      `),
      getSettings(),
    ]);

    res.json({
      summary: {
        ...summaryRes.rows[0],
        total_bytes: Number(summaryRes.rows[0]?.total_bytes || 0),
        active_bytes: Number(summaryRes.rows[0]?.active_bytes || 0),
        max_total_storage_mb: Number(settings.max_total_storage_mb || 10240),
        retention_days: Number(settings.retention_days || 90),
      },
      by_request: byRequestRes.rows.map((r) => ({ ...r, storage_bytes: Number(r.storage_bytes || 0) })),
      by_file_type: byTypeRes.rows.map((r) => ({ ...r, storage_bytes: Number(r.storage_bytes || 0) })),
      by_provider: byProviderRes.rows.map((r) => ({ ...r, storage_bytes: Number(r.storage_bytes || 0) })),
      runtime: getStorageStatus(),
    });
  } catch (err) {
    return handleAdminError(res, 'load storage analytics', err);
  }
};

exports.purgeExpiredFiles = async (req, res) => {
  try {
    const settings = await getSettings();
    const olderThanDays = Math.max(0, parseInt(req.body?.older_than_days ?? settings.retention_days ?? 90, 10));

    const targets = await pool.query(
      `SELECT f.*
       FROM private_file_uploads f
       JOIN private_file_requests r ON r.id = f.request_id
       WHERE f.is_deleted = FALSE
         AND (r.status IN ('expired','revoked','completed') AND COALESCE(r.completed_at, r.revoked_at, r.expires_at, r.updated_at) < NOW() - ($1 || ' days')::interval)
       LIMIT 100`,
      [olderThanDays]
    );

    const affectedReqs = new Set();
    let purgedCount = 0;
    let freedBytes = 0;

    for (const f of targets.rows) {
      await deletePrivateFileObject(f);
      await pool.query(
        `UPDATE private_file_uploads SET is_deleted = TRUE, deleted_at = NOW(), deleted_by = $2 WHERE id = $1`,
        [f.id, req.user?.id || null]
      );
      affectedReqs.add(f.request_id);
      purgedCount++;
      freedBytes += Number(f.file_size_bytes || 0);
    }

    for (const rid of affectedReqs) {
      await recalculateRequestCounters(rid);
    }

    await logActivity({
      requestId: null,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: 'storage_retention_cleanup',
      description: `Purged ${purgedCount} files (${(freedBytes / (1024 * 1024)).toFixed(2)} MB freed) older than ${olderThanDays} days.`,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    res.json({ purged_count: purgedCount, freed_bytes: freedBytes });
  } catch (err) {
    return handleAdminError(res, 'purge files', err);
  }
};

// ── 14. Settings ─────────────────────────────────────────────────────────────
exports.getSettings = async (req, res) => {
  try {
    const settings = await getSettings();
    res.json({ settings, all_extensions: ALL_ALLOWED_EXTENSIONS, runtime: getStorageStatus() });
  } catch (err) {
    return handleAdminError(res, 'load settings', err);
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const body = req.body || {};
    const curr = await getSettings();

    const nextExts = Array.isArray(body.allowed_extensions)
      ? normalizeExtensions(body.allowed_extensions, curr.allowed_extensions)
      : curr.allowed_extensions;

    const storagePref = ['auto', 'cloudinary_private', 'local_private'].includes(body.storage_preference)
      ? body.storage_preference
      : curr.storage_preference;

    const r = await pool.query(
      `UPDATE private_file_settings SET
         default_max_files = $1,
         default_max_file_size_mb = $2,
         default_expiry_hours = $3,
         max_total_storage_mb = $4,
         retention_days = $5,
         signed_url_ttl_seconds = $6,
         allowed_extensions = $7::jsonb,
         storage_preference = $8,
         enable_malware_scan = $9,
         notify_on_open = $10,
         notify_on_upload_start = $11,
         notify_on_file_upload = $12,
         notify_on_submit = $13,
         notify_on_additional_submit = $14,
         notify_before_expiry = $15,
         expiry_warning_hours = $16,
         admin_notification_emails = $17,
         whatsapp_share_template = $18,
         email_share_subject_template = $19,
         email_share_body_template = $20,
         auto_email_on_create = $21,
         auto_notify_customer_user = $22,
         updated_by = $23,
         updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [
        Math.min(200, Math.max(1, parseInt(body.default_max_files ?? curr.default_max_files, 10))),
        Math.min(500, Math.max(0.5, Number(body.default_max_file_size_mb ?? curr.default_max_file_size_mb))),
        Math.min(8760, Math.max(1, parseInt(body.default_expiry_hours ?? curr.default_expiry_hours, 10))),
        Math.max(100, Number(body.max_total_storage_mb ?? curr.max_total_storage_mb)),
        Math.max(7, parseInt(body.retention_days ?? curr.retention_days, 10)),
        Math.min(3600, Math.max(60, parseInt(body.signed_url_ttl_seconds ?? curr.signed_url_ttl_seconds, 10))),
        JSON.stringify(nextExts),
        storagePref,
        body.enable_malware_scan !== undefined ? Boolean(body.enable_malware_scan) : curr.enable_malware_scan,
        body.notify_on_open !== undefined ? Boolean(body.notify_on_open) : curr.notify_on_open,
        body.notify_on_upload_start !== undefined ? Boolean(body.notify_on_upload_start) : curr.notify_on_upload_start,
        body.notify_on_file_upload !== undefined ? Boolean(body.notify_on_file_upload) : curr.notify_on_file_upload,
        body.notify_on_submit !== undefined ? Boolean(body.notify_on_submit) : curr.notify_on_submit,
        body.notify_on_additional_submit !== undefined ? Boolean(body.notify_on_additional_submit) : curr.notify_on_additional_submit,
        body.notify_before_expiry !== undefined ? Boolean(body.notify_before_expiry) : curr.notify_before_expiry,
        Math.min(168, Math.max(1, parseInt(body.expiry_warning_hours ?? curr.expiry_warning_hours, 10))),
        String(body.admin_notification_emails ?? curr.admin_notification_emails ?? '').trim(),
        String(body.whatsapp_share_template ?? curr.whatsapp_share_template ?? '').trim(),
        String(body.email_share_subject_template ?? curr.email_share_subject_template ?? '').trim(),
        String(body.email_share_body_template ?? curr.email_share_body_template ?? '').trim(),
        body.auto_email_on_create !== undefined ? Boolean(body.auto_email_on_create) : (curr.auto_email_on_create !== false),
        body.auto_notify_customer_user !== undefined ? Boolean(body.auto_notify_customer_user) : (curr.auto_notify_customer_user !== false),
        req.user?.id || null,
      ]
    );

    await logActivity({
      requestId: null,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: 'settings_updated',
      description: 'Private File Collection settings updated.',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    res.json({ settings: r.rows[0] });
  } catch (err) {
    return handleAdminError(res, 'update settings', err);
  }
};

// ── 15. Delete Request (Draft / Revoked / Admin cleanup) ─────────────────────
exports.deleteRequest = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ message: 'Invalid request ID.' });

    const files = await pool.query(`SELECT * FROM private_file_uploads WHERE request_id = $1`, [id]);
    for (const f of files.rows) {
      await deletePrivateFileObject(f);
    }

    const del = await pool.query(`DELETE FROM private_file_requests WHERE id = $1 RETURNING request_code`, [id]);
    if (!del.rows.length) return res.status(404).json({ message: 'Request not found.' });

    await logActivity({
      requestId: null,
      actorType: 'admin',
      actorId: req.user?.id,
      actorName: req.user?.name || 'Admin',
      eventType: 'request_deleted',
      description: `Deleted request ${del.rows[0].request_code} and ${files.rows.length} associated file(s).`,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    res.json({ deleted: true, id });
  } catch (err) {
    return handleAdminError(res, 'delete request', err);
  }
};

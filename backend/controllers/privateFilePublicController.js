'use strict';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const {
  hashToken,
  safeEqual,
  isValidTokenFormat,
  issueCustomerSession,
  verifyCustomerSession,
  verifyFileAccess,
  sanitizeOriginalFilename,
  buildContentDisposition,
  getClientIp,
} = require('../utils/privateFileSecurity');
const {
  ALL_ALLOWED_EXTENSIONS,
  getNormalizedExtension,
  validateUploadedFile,
} = require('../utils/fileValidator');
const {
  storePrivateFile,
  readPrivateFileBuffer,
  deletePrivateFileObject,
  getChunkDir,
} = require('../services/privateFileStorageService');
const {
  getSettings,
  logActivity,
  notifyAdmins,
  recalculateRequestCounters,
} = require('../services/privateFileService');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(id) {
  return UUID_REGEX.test(String(id || ''));
}

/**
 * Resolves a request STRICTLY from the URL token hash.
 * Never returns internal metadata or exposes whether a draft/invalid token exists.
 */
async function resolvePublicRequest(rawToken) {
  if (!isValidTokenFormat(rawToken)) {
    return { ok: false, status: 404, code: 'INVALID_LINK', message: 'This upload link is invalid or unavailable.' };
  }

  const tokenHash = hashToken(rawToken.trim());
  const res = await pool.query(
    `SELECT * FROM private_file_requests WHERE token_hash = $1 LIMIT 1`,
    [tokenHash]
  );

  if (!res.rows.length) {
    return { ok: false, status: 404, code: 'INVALID_LINK', message: 'This upload link is invalid or unavailable.' };
  }

  const row = res.rows[0];
  if (!safeEqual(row.token_hash, tokenHash)) {
    return { ok: false, status: 404, code: 'INVALID_LINK', message: 'This upload link is invalid or unavailable.' };
  }

  if (row.status === 'draft') {
    return { ok: false, status: 404, code: 'INVALID_LINK', message: 'This upload link is not active.' };
  }

  if (row.status === 'revoked' || row.revoked_at) {
    return { ok: false, status: 410, code: 'REVOKED', message: 'This upload link has been revoked by the administrator.' };
  }

  if (row.link_disabled) {
    return { ok: false, status: 403, code: 'DISABLED', message: 'This upload link is temporarily disabled. Please contact Shri Ram Clothings.' };
  }

  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    if (row.status !== 'expired') {
      await pool.query(
        `UPDATE private_file_requests SET status = 'expired', updated_at = NOW() WHERE id = $1`,
        [row.id]
      ).catch(() => {});
    }
    return { ok: false, status: 410, code: 'EXPIRED', message: 'This upload link has expired. Please contact Shri Ram Clothings for a new link.' };
  }

  if (row.status === 'completed') {
    return {
      ok: true,
      completed: true,
      request: row,
      tokenHash,
    };
  }

  return { ok: true, completed: false, request: row, tokenHash };
}

function checkPasswordUnlock(req, requestRow, tokenHash) {
  if (!requestRow.password_protected) return true;
  const sessionToken = req.headers['x-upload-session'] || req.query.session || '';
  return verifyCustomerSession(sessionToken, requestRow.id, tokenHash);
}

/**
 * Strips all sensitive/admin/other-customer fields before sending request payload to customer UI.
 */
async function buildPublicPayload(requestRow) {
  const [reqsRes, filesRes] = await Promise.all([
    pool.query(
      `SELECT id, label, description, is_required, is_additional, round_number, status, admin_reason, due_at, allowed_extensions
       FROM private_file_requirements
       WHERE request_id = $1
       ORDER BY round_number DESC, sort_order ASC, created_at ASC`,
      [requestRow.id]
    ),
    pool.query(
      `SELECT id, requirement_id, batch_number, original_filename, file_extension, file_category,
              file_size_bytes, verification_status, rejection_reason, is_submitted, uploaded_at
       FROM private_file_uploads
       WHERE request_id = $1 AND is_deleted = FALSE
       ORDER BY batch_number DESC, uploaded_at DESC`,
      [requestRow.id]
    ),
  ]);

  const currentBatch = Number(requestRow.current_batch_number || 1);
  const activeFilesCount = filesRes.rows.length;

  return {
    title: requestRow.title,
    instructions: requestRow.instructions || '',
    status: requestRow.status,
    max_files: Number(requestRow.max_files || 10),
    remaining_files: Math.max(0, Number(requestRow.max_files || 10) - activeFilesCount),
    max_file_size_mb: Number(requestRow.max_file_size_mb || 25),
    allowed_extensions: Array.isArray(requestRow.allowed_extensions)
      ? requestRow.allowed_extensions
      : ALL_ALLOWED_EXTENSIONS,
    expires_at: requestRow.expires_at,
    current_batch_number: currentBatch,
    requirements: reqsRes.rows,
    uploaded_files: filesRes.rows.map((f) => ({
      id: f.id,
      requirement_id: f.requirement_id,
      batch_number: f.batch_number,
      original_filename: f.original_filename,
      file_extension: f.file_extension,
      file_category: f.file_category,
      file_size_bytes: Number(f.file_size_bytes || 0),
      verification_status: f.verification_status,
      rejection_reason: f.rejection_reason,
      is_submitted: Boolean(f.is_submitted),
      uploaded_at: f.uploaded_at,
    })),
  };
}

// ── 1. Inspect Link (GET /api/public-upload/:token) ──────────────────────────
exports.getUploadContext = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) {
      return res.status(resolved.status).json({
        valid: false,
        code: resolved.code,
        message: resolved.message,
      });
    }

    const r = resolved.request;
    const isUnlocked = checkPasswordUnlock(req, r, resolved.tokenHash);

    if (r.password_protected && !isUnlocked) {
      return res.json({
        valid: true,
        password_required: true,
        title: r.title,
        expires_at: r.expires_at,
      });
    }

    // Track first / subsequent open (skip for already-completed requests and silent refreshes)
    const shouldLogOpen = req.query.track !== '0' && !resolved.completed;
    if (shouldLogOpen) {
      const wasNeverOpened = !r.first_opened_at;
      const nextStatus =
        r.status === 'link_generated' ? 'link_opened' : r.status;

      await pool.query(
        `UPDATE private_file_requests
         SET first_opened_at = COALESCE(first_opened_at, NOW()),
             last_opened_at = NOW(),
             open_count = open_count + 1,
             status = $2,
             updated_at = NOW()
         WHERE id = $1`,
        [r.id, nextStatus]
      );
      r.status = nextStatus;

      if (wasNeverOpened || Date.now() - new Date(r.last_opened_at || 0).getTime() > 5 * 60 * 1000) {
        await logActivity({
          requestId: r.id,
          actorType: 'customer',
          actorName: 'Customer',
          eventType: 'link_opened',
          description: wasNeverOpened
            ? 'Customer opened the private upload link for the first time.'
            : 'Customer reopened the private upload link.',
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'],
        });

        if (wasNeverOpened) {
          notifyAdmins({
            eventKey: 'open',
            request: r,
            eventLabel: 'Upload Link Opened',
            detail: 'Customer opened the private upload link.',
          }).catch(() => {});
        }
      }
    }

    const payload = await buildPublicPayload(r);
    res.json({
      valid: true,
      password_required: false,
      completed: resolved.completed,
      request: payload,
    });
  } catch (err) {
    console.error('[PFC Public getUploadContext]', err);
    res.status(500).json({ message: 'Unable to load upload request.' });
  }
};

// ── 2. Unlock Password-Protected Link ────────────────────────────────────────
exports.unlockWithPassword = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ valid: false, code: resolved.code, message: resolved.message });
    }

    const r = resolved.request;
    if (!r.password_protected) {
      const sessionToken = issueCustomerSession(r.id, resolved.tokenHash);
      return res.json({ unlocked: true, session_token: sessionToken });
    }

    const submitted = String(req.body?.password || '').trim();
    if (!submitted) {
      return res.status(400).json({ message: 'Password is required.' });
    }

    const match = await bcrypt.compare(submitted, r.password_hash || '');
    if (!match) {
      await logActivity({
        requestId: r.id,
        actorType: 'customer',
        actorName: 'Visitor',
        eventType: 'password_failed',
        description: 'Incorrect password entered on private upload link.',
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'],
      });
      return res.status(401).json({ message: 'Incorrect password. Please try again.' });
    }

    const sessionToken = issueCustomerSession(r.id, resolved.tokenHash);
    res.json({ unlocked: true, session_token: sessionToken });
  } catch (err) {
    console.error('[PFC Public unlockWithPassword]', err);
    res.status(500).json({ message: 'Failed to verify password.' });
  }
};

// ── Shared Helper: Finalize & Persist a Validated Upload Buffer ──────────────
async function persistValidatedFile({ req, requestRow, requirementId, buffer, originalFilename, declaredMime, settings }) {
  const cleanName = sanitizeOriginalFilename(originalFilename);

  // Enforce per-request max file count
  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM private_file_uploads WHERE request_id = $1 AND is_deleted = FALSE`,
    [requestRow.id]
  );
  if ((countRes.rows[0]?.cnt || 0) >= Number(requestRow.max_files || 10)) {
    throw Object.assign(
      new Error(`Maximum limit of ${requestRow.max_files} files has been reached for this request.`),
      { status: 400 }
    );
  }

  // Enforce global storage ceiling
  const storageRes = await pool.query(
    `SELECT COALESCE(SUM(file_size_bytes), 0)::bigint AS total_bytes FROM private_file_uploads WHERE is_deleted = FALSE`
  );
  const maxTotalBytes = Number(settings.max_total_storage_mb || 10240) * 1024 * 1024;
  if (Number(storageRes.rows[0]?.total_bytes || 0) + buffer.length > maxTotalBytes) {
    throw Object.assign(new Error('Storage capacity limit reached. Please contact Shri Ram Clothings.'), { status: 507 });
  }

  // Validate requirement belongs to THIS exact request (prevents cross-request tampering)
  let validReqId = null;
  let allowedExts = Array.isArray(requestRow.allowed_extensions) ? requestRow.allowed_extensions : ALL_ALLOWED_EXTENSIONS;
  if (requirementId && isUuid(requirementId)) {
    const rqRes = await pool.query(
      `SELECT id, allowed_extensions FROM private_file_requirements WHERE id = $1 AND request_id = $2`,
      [requirementId, requestRow.id]
    );
    if (!rqRes.rows.length) {
      throw Object.assign(new Error('Invalid document requirement specified.'), { status: 400 });
    }
    validReqId = rqRes.rows[0].id;
    if (Array.isArray(rqRes.rows[0].allowed_extensions) && rqRes.rows[0].allowed_extensions.length) {
      allowedExts = rqRes.rows[0].allowed_extensions;
    }
  }

  const check = await validateUploadedFile({
    buffer,
    originalFilename: cleanName,
    declaredMime,
    allowedExtensions: allowedExts,
    maxFileSizeMb: requestRow.max_file_size_mb,
    enableMalwareScan: settings.enable_malware_scan !== false,
  });

  if (!check.valid) {
    await logActivity({
      requestId: requestRow.id,
      actorType: 'customer',
      actorName: 'Customer',
      eventType: 'upload_rejected',
      description: `Rejected upload "${cleanName}": ${check.message}`,
      metadata: { scan_status: check.scanStatus || null, scan_detail: check.scanDetail || null },
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });
    throw Object.assign(new Error(check.message), { status: check.status || 400 });
  }

  // Store in private object storage (never public)
  const stored = await storePrivateFile({
    buffer,
    requestId: requestRow.id,
    extension: check.extension,
    category: check.category,
    preference: settings.storage_preference || 'auto',
  });

  const batchNumber = Number(requestRow.current_batch_number || 1);
  const insertRes = await pool.query(
    `INSERT INTO private_file_uploads (
       request_id, requirement_id, batch_number,
       original_filename, stored_filename, file_extension,
       declared_mime_type, detected_mime_type, file_category,
       file_size_bytes, sha256_checksum,
       storage_provider, storage_key, storage_resource_type, storage_format, storage_version,
       scan_status, scan_detail, is_submitted,
       uploaded_ip, uploaded_user_agent
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,FALSE,$19,$20
     )
     RETURNING id, requirement_id, batch_number, original_filename, file_extension, file_category,
               file_size_bytes, verification_status, is_submitted, uploaded_at, scan_status`,
    [
      requestRow.id,
      validReqId,
      batchNumber,
      cleanName,
      stored.stored_filename,
      check.extension,
      check.declaredMime,
      check.detectedMime,
      check.category,
      check.sizeBytes,
      check.sha256,
      stored.storage_provider,
      stored.storage_key,
      stored.storage_resource_type,
      stored.storage_format,
      stored.storage_version,
      check.scanStatus,
      check.scanDetail,
      getClientIp(req),
      req.headers['user-agent'] ? String(req.headers['user-agent']).slice(0, 500) : null,
    ]
  );

  const wasUploading = requestRow.status === 'uploading';
  if (['link_generated', 'link_opened', 'additional_documents_required', 'partially_submitted'].includes(requestRow.status)) {
    await pool.query(
      `UPDATE private_file_requests SET status = 'uploading', updated_at = NOW() WHERE id = $1`,
      [requestRow.id]
    );
    requestRow.status = 'uploading';
    if (!wasUploading) {
      notifyAdmins({
        eventKey: 'upload_start',
        request: requestRow,
        eventLabel: 'Upload Started',
        detail: 'Customer started uploading files.',
      }).catch(() => {});
    }
  }

  if (validReqId) {
    await pool.query(
      `UPDATE private_file_requirements SET status = 'uploaded', updated_at = NOW() WHERE id = $1`,
      [validReqId]
    );
  }

  await recalculateRequestCounters(requestRow.id);

  const savedFile = insertRes.rows[0];
  await logActivity({
    requestId: requestRow.id,
    fileId: savedFile.id,
    actorType: 'customer',
    actorName: 'Customer',
    eventType: 'file_uploaded',
    description: `Uploaded "${cleanName}" (${(check.sizeBytes / 1024).toFixed(1)} KB, Batch ${batchNumber}).`,
    metadata: { extension: check.extension, size_bytes: check.sizeBytes, scan_status: check.scanStatus },
    ipAddress: getClientIp(req),
    userAgent: req.headers['user-agent'],
  });

  notifyAdmins({
    eventKey: 'file_upload',
    request: requestRow,
    eventLabel: 'File Uploaded',
    detail: `Customer uploaded "${cleanName}" (${(check.sizeBytes / (1024 * 1024)).toFixed(2)} MB).`,
  }).catch(() => {});

  return {
    ...savedFile,
    file_size_bytes: Number(savedFile.file_size_bytes || 0),
  };
}

// ── 3. Upload Single/Multiple Files (Direct Multipart) ───────────────────────
exports.uploadFiles = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ valid: false, code: resolved.code, message: resolved.message });
    }
    if (resolved.completed) {
      return res.status(400).json({ message: 'This request has already been marked completed.' });
    }
    const r = resolved.request;
    if (!checkPasswordUnlock(req, r, resolved.tokenHash)) {
      return res.status(401).json({ message: 'Password verification required.' });
    }

    const files = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
    if (!files.length) {
      return res.status(400).json({ message: 'No files provided.' });
    }

    const settings = await getSettings();
    const requirementId = req.body?.requirement_id || null;
    const uploaded = [];
    const errors = [];

    for (const f of files) {
      try {
        const saved = await persistValidatedFile({
          req,
          requestRow: r,
          requirementId,
          buffer: f.buffer,
          originalFilename: f.originalname,
          declaredMime: f.mimetype,
          settings,
        });
        uploaded.push(saved);
      } catch (err) {
        errors.push({ filename: f.originalname, message: err.message, status: err.status || 400 });
      }
    }

    if (!uploaded.length && errors.length) {
      return res.status(errors[0].status || 400).json({ message: errors[0].message, errors });
    }

    res.status(201).json({
      uploaded,
      errors,
      message: `${uploaded.length} file(s) uploaded successfully.`,
    });
  } catch (err) {
    console.error('[PFC Public uploadFiles]', err);
    res.status(500).json({ message: 'Upload failed. Please try again.' });
  }
};

// ── 4. Resumable / Chunked Upload Init ───────────────────────────────────────
exports.initChunkedUpload = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ valid: false, code: resolved.code, message: resolved.message });
    }
    if (resolved.completed) {
      return res.status(400).json({ message: 'This request has already been completed.' });
    }
    const r = resolved.request;
    if (!checkPasswordUnlock(req, r, resolved.tokenHash)) {
      return res.status(401).json({ message: 'Password verification required.' });
    }

    const { filename, mime_type = '', size_bytes, total_chunks, requirement_id = null } = req.body || {};
    const cleanName = sanitizeOriginalFilename(filename);
    const ext = getNormalizedExtension(cleanName);
    const allowedExts = Array.isArray(r.allowed_extensions) ? r.allowed_extensions : ALL_ALLOWED_EXTENSIONS;
    if (!ext || !allowedExts.includes(ext)) {
      return res.status(400).json({ message: `File extension ".${ext || '?'}" is not allowed for this request.` });
    }

    const maxBytes = Math.floor(Number(r.max_file_size_mb || 25) * 1024 * 1024);
    const sizeNum = Number(size_bytes || 0);
    if (!sizeNum || sizeNum <= 0 || sizeNum > maxBytes) {
      return res.status(413).json({ message: `File must be between 1 byte and ${r.max_file_size_mb} MB.` });
    }

    const chunksNum = Math.floor(Number(total_chunks || 0));
    if (chunksNum < 1 || chunksNum > 500) {
      return res.status(400).json({ message: 'Invalid chunk count.' });
    }

    let validReqId = null;
    if (requirement_id && isUuid(requirement_id)) {
      const rqRes = await pool.query(
        `SELECT id FROM private_file_requirements WHERE id = $1 AND request_id = $2`,
        [requirement_id, r.id]
      );
      if (rqRes.rows.length) validReqId = rqRes.rows[0].id;
    }

    const ins = await pool.query(
      `INSERT INTO private_file_upload_chunks
        (request_id, requirement_id, original_filename, file_extension, declared_mime_type, expected_size_bytes, total_chunks)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id`,
      [r.id, validReqId, cleanName, ext, String(mime_type).slice(0, 150), sizeNum, chunksNum]
    );

    res.status(201).json({ upload_id: ins.rows[0].id, total_chunks: chunksNum });
  } catch (err) {
    console.error('[PFC Public initChunkedUpload]', err);
    res.status(500).json({ message: 'Failed to initialize upload.' });
  }
};

// ── 5. Upload Single Chunk ───────────────────────────────────────────────────
exports.uploadChunk = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) return res.status(resolved.status).json({ message: resolved.message });
    const r = resolved.request;
    if (!checkPasswordUnlock(req, r, resolved.tokenHash)) {
      return res.status(401).json({ message: 'Password verification required.' });
    }

    const { uploadId } = req.params;
    if (!isUuid(uploadId)) return res.status(400).json({ message: 'Invalid upload ID.' });

    const chunkIndex = parseInt(req.body?.chunk_index, 10);
    if (!req.file?.buffer || Number.isNaN(chunkIndex) || chunkIndex < 0) {
      return res.status(400).json({ message: 'Valid chunk data and chunk_index are required.' });
    }

    const sessRes = await pool.query(
      `SELECT * FROM private_file_upload_chunks WHERE id = $1 AND request_id = $2 AND status = 'uploading'`,
      [uploadId, r.id]
    );
    if (!sessRes.rows.length) {
      return res.status(404).json({ message: 'Upload session not found or expired.' });
    }
    const sess = sessRes.rows[0];
    if (chunkIndex >= sess.total_chunks) {
      return res.status(400).json({ message: 'Chunk index out of bounds.' });
    }

    const dir = getChunkDir(uploadId);
    fs.writeFileSync(path.join(dir, `part_${chunkIndex}`), req.file.buffer, { mode: 0o600 });

    const received = new Set(Array.isArray(sess.received_chunks) ? sess.received_chunks : []);
    received.add(chunkIndex);
    const updatedArr = [...received].sort((a, b) => a - b);

    await pool.query(
      `UPDATE private_file_upload_chunks SET received_chunks = $2::jsonb WHERE id = $1`,
      [uploadId, JSON.stringify(updatedArr)]
    );

    res.json({ received_count: updatedArr.length, total_chunks: sess.total_chunks });
  } catch (err) {
    console.error('[PFC Public uploadChunk]', err);
    res.status(500).json({ message: 'Failed to store chunk.' });
  }
};

// ── 6. Complete Chunked Upload ───────────────────────────────────────────────
exports.completeChunkedUpload = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { uploadId } = req.params;
  let chunkDir = null;
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) return res.status(resolved.status).json({ message: resolved.message });
    const r = resolved.request;
    if (!checkPasswordUnlock(req, r, resolved.tokenHash)) {
      return res.status(401).json({ message: 'Password verification required.' });
    }
    if (!isUuid(uploadId)) return res.status(400).json({ message: 'Invalid upload ID.' });

    const sessRes = await pool.query(
      `SELECT * FROM private_file_upload_chunks WHERE id = $1 AND request_id = $2 AND status = 'uploading'`,
      [uploadId, r.id]
    );
    if (!sessRes.rows.length) return res.status(404).json({ message: 'Upload session not found.' });
    const sess = sessRes.rows[0];

    const received = Array.isArray(sess.received_chunks) ? sess.received_chunks : [];
    if (received.length !== sess.total_chunks) {
      return res.status(400).json({
        message: `Upload incomplete (${received.length}/${sess.total_chunks} chunks received).`,
      });
    }

    chunkDir = getChunkDir(uploadId);
    const parts = [];
    for (let i = 0; i < sess.total_chunks; i++) {
      const partPath = path.join(chunkDir, `part_${i}`);
      if (!fs.existsSync(partPath)) {
        return res.status(400).json({ message: `Missing chunk #${i}. Please retry upload.` });
      }
      parts.push(fs.readFileSync(partPath));
    }

    const fullBuffer = Buffer.concat(parts);
    const settings = await getSettings();

    const saved = await persistValidatedFile({
      req,
      requestRow: r,
      requirementId: sess.requirement_id,
      buffer: fullBuffer,
      originalFilename: sess.original_filename,
      declaredMime: sess.declared_mime_type,
      settings,
    });

    await pool.query(`UPDATE private_file_upload_chunks SET status = 'completed' WHERE id = $1`, [uploadId]);
    if (chunkDir && fs.existsSync(chunkDir)) {
      fs.rmSync(chunkDir, { recursive: true, force: true });
    }

    res.status(201).json({ uploaded: [saved], file: saved });
  } catch (err) {
    if (chunkDir && fs.existsSync(chunkDir)) {
      try { fs.rmSync(chunkDir, { recursive: true, force: true }); } catch {}
    }
    res.status(err.status || 500).json({ message: err.message || 'Failed to finalize chunked upload.' });
  }
};

// ── 7. Remove Unsubmitted File Before Submission ─────────────────────────────
exports.removePendingFile = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) return res.status(resolved.status).json({ message: resolved.message });
    const r = resolved.request;
    if (!checkPasswordUnlock(req, r, resolved.tokenHash)) {
      return res.status(401).json({ message: 'Password verification required.' });
    }

    const { fileId } = req.params;
    if (!isUuid(fileId)) return res.status(400).json({ message: 'Invalid file ID.' });

    const fRes = await pool.query(
      `SELECT * FROM private_file_uploads
       WHERE id = $1 AND request_id = $2 AND is_deleted = FALSE`,
      [fileId, r.id]
    );
    if (!fRes.rows.length) {
      return res.status(404).json({ message: 'File not found.' });
    }
    const file = fRes.rows[0];
    if (file.is_submitted) {
      return res.status(403).json({ message: 'Submitted files cannot be removed.' });
    }

    await deletePrivateFileObject(file);
    await pool.query(`DELETE FROM private_file_uploads WHERE id = $1`, [fileId]);
    await recalculateRequestCounters(r.id);

    if (file.requirement_id) {
      const stillHas = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM private_file_uploads WHERE requirement_id = $1 AND is_deleted = FALSE`,
        [file.requirement_id]
      );
      if ((stillHas.rows[0]?.cnt || 0) === 0) {
        await pool.query(
          `UPDATE private_file_requirements SET status = 'pending', updated_at = NOW() WHERE id = $1`,
          [file.requirement_id]
        );
      }
    }

    await logActivity({
      requestId: r.id,
      actorType: 'customer',
      actorName: 'Customer',
      eventType: 'pending_file_removed',
      description: `Customer removed unsubmitted file "${file.original_filename}".`,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    res.json({ removed: true, id: fileId });
  } catch (err) {
    console.error('[PFC Public removePendingFile]', err);
    res.status(500).json({ message: 'Failed to remove file.' });
  }
};

// ── 8. Submit Uploaded Files Batch ───────────────────────────────────────────
exports.submitBatch = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const client = await pool.connect();
  try {
    const resolved = await resolvePublicRequest(req.params.token);
    if (!resolved.ok) return res.status(resolved.status).json({ message: resolved.message });
    if (resolved.completed) return res.status(400).json({ message: 'This request is already completed.' });
    const r = resolved.request;
    if (!checkPasswordUnlock(req, r, resolved.tokenHash)) {
      return res.status(401).json({ message: 'Password verification required.' });
    }

    const customerNote = String(req.body?.note || '').trim().slice(0, 1000);
    const pendingRes = await client.query(
      `SELECT id, file_size_bytes FROM private_file_uploads
       WHERE request_id = $1 AND is_deleted = FALSE AND is_submitted = FALSE`,
      [r.id]
    );
    if (!pendingRes.rows.length) {
      return res.status(400).json({ message: 'Please upload at least one file before submitting.' });
    }

    const batchNumber = Number(r.current_batch_number || 1);
    const isAdditional = batchNumber > 1;
    const filesCount = pendingRes.rows.length;
    const totalBytes = pendingRes.rows.reduce((sum, x) => sum + Number(x.file_size_bytes || 0), 0);

    await client.query('BEGIN');

    const subRes = await client.query(
      `INSERT INTO private_file_submissions
        (request_id, batch_number, submission_type, status, customer_note, files_count, total_bytes, client_ip, user_agent, submitted_at)
       VALUES ($1,$2,$3,'submitted',$4,$5,$6,$7,$8,NOW())
       RETURNING id, batch_number, submitted_at`,
      [
        r.id,
        batchNumber,
        isAdditional ? 'additional' : 'initial',
        customerNote || null,
        filesCount,
        totalBytes,
        getClientIp(req),
        req.headers['user-agent'] ? String(req.headers['user-agent']).slice(0, 500) : null,
      ]
    );
    const submission = subRes.rows[0];

    await client.query(
      `UPDATE private_file_uploads
       SET is_submitted = TRUE, submission_id = $2, batch_number = $3
       WHERE request_id = $1 AND is_deleted = FALSE AND is_submitted = FALSE`,
      [r.id, submission.id, batchNumber]
    );

    // Determine whether all mandatory requirements have at least one uploaded file
    const reqCheck = await client.query(
      `SELECT rq.id, rq.is_required,
              (SELECT COUNT(*)::int FROM private_file_uploads u
               WHERE u.requirement_id = rq.id AND u.is_deleted = FALSE) AS file_cnt
       FROM private_file_requirements rq
       WHERE rq.request_id = $1`,
      [r.id]
    );
    const missingRequired = reqCheck.rows.some((rq) => rq.is_required && rq.file_cnt === 0);
    const nextStatus = reqCheck.rows.length > 0 && missingRequired ? 'partially_submitted' : 'submitted';

    await client.query(
      `UPDATE private_file_requests
       SET status = $2,
           submitted_at = COALESCE(submitted_at, NOW()),
           updated_at = NOW()
       WHERE id = $1`,
      [r.id, nextStatus]
    );

    await client.query('COMMIT');

    await logActivity({
      requestId: r.id,
      actorType: 'customer',
      actorName: 'Customer',
      eventType: isAdditional ? 'additional_documents_submitted' : 'submission_completed',
      description: `Customer submitted ${filesCount} file(s) in Batch ${batchNumber} (status: ${nextStatus}).`,
      metadata: { batch_number: batchNumber, files_count: filesCount, total_bytes: totalBytes },
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
    });

    notifyAdmins({
      eventKey: isAdditional ? 'additional_submit' : 'submit',
      request: r,
      eventLabel: isAdditional ? 'Additional Documents Submitted' : 'Documents Submitted',
      detail: `Customer submitted ${filesCount} file(s) (Batch ${batchNumber}).`,
    }).catch(() => {});

    const updatedReq = await pool.query(`SELECT * FROM private_file_requests WHERE id = $1`, [r.id]);
    const payload = await buildPublicPayload(updatedReq.rows[0]);

    res.json({
      submitted: true,
      submission,
      request: payload,
      message: 'Your documents have been submitted securely. Thank you!',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[PFC Public submitBatch]', err);
    res.status(500).json({ message: 'Failed to submit documents.' });
  } finally {
    client.release();
  }
};

// ── 9. Signed Temporary File Stream (Admin Preview / Download ONLY) ──────────
exports.streamSignedFile = async (req, res) => {
  try {
    const { fileId } = req.params;
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';
    const { exp, sig } = req.query;

    if (!isUuid(fileId) || !exp || !sig) {
      return res.status(403).json({ message: 'Invalid or missing signed URL parameters.' });
    }

    // Reject expired URLs immediately before hitting the database
    const expNum = Number(exp);
    if (!expNum || !Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
      return res.status(403).json({ message: 'Signed URL has expired.' });
    }

    const fRes = await pool.query(
      `SELECT * FROM private_file_uploads WHERE id = $1 AND is_deleted = FALSE`,
      [fileId]
    );
    if (!fRes.rows.length) {
      return res.status(404).json({ message: 'File not found.' });
    }
    const file = fRes.rows[0];

    const verify = verifyFileAccess({
      fileId: file.id,
      requestId: file.request_id,
      disposition,
      exp,
      sig,
    });
    if (!verify.valid) {
      return res.status(403).json({ message: verify.reason || 'Signed URL is invalid or expired.' });
    }

    const buffer = await readPrivateFileBuffer(file);
    const mime = file.detected_mime_type || 'application/octet-stream';

    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Content-Disposition', buildContentDisposition(disposition, file.original_filename));
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (disposition === 'inline') {
      if (mime === 'application/pdf') {
        res.setHeader('Content-Security-Policy', "default-src 'none'; object-src 'self'; frame-ancestors 'self' https://shriramclothings.in https://www.shriramclothings.in http://localhost:*");
      } else {
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
      }
    }
    return res.send(buffer);
  } catch (err) {
    console.error('[PFC Stream]', err.message);
    return res.status(err.status || 500).json({ message: err.message || 'Unable to retrieve file.' });
  }
};

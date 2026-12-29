'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const TOKEN_BYTES = 32; // 256-bit cryptographically secure random token

function getMasterSecret() {
  const secret = process.env.PFC_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('PFC_ENCRYPTION_KEY or JWT_SECRET environment variable must be configured.');
  }
  return secret;
}

function getEncryptionKey() {
  return crypto.createHash('sha256').update(`pfc-enc-v1:${getMasterSecret()}`).digest();
}

function getSigningKey() {
  return crypto.createHash('sha256').update(`pfc-sig-v1:${getMasterSecret()}`).digest();
}

/**
 * Generates a URL-safe cryptographically secure random token (base64url, ~43 chars).
 */
function generateAccessToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
}

/**
 * Generates a human-readable request code, e.g. PFC-20261229-A7F3C2
 */
function generateRequestCode() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `PFC-${y}${m}${d}-${suffix}`;
}

/**
 * Computes SHA-256 hex digest of a raw access token for DB storage/lookup.
 */
function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

/**
 * Timing-safe equality check for hex hashes or HMAC signatures.
 */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Encrypts the raw token with AES-256-GCM so authorized admins can retrieve/share/QR
 * the link without storing plaintext tokens in the database.
 */
function encryptToken(rawToken) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(rawToken), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted token for authorized admin actions.
 */
function decryptToken(payload) {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Validates token format before DB query (prevents malformed/injection noise).
 */
function isValidTokenFormat(token) {
  if (!token || typeof token !== 'string') return false;
  return /^[A-Za-z0-9_-]{32,128}$/.test(token.trim());
}

/**
 * Creates a short-lived HMAC signature for private file download / preview endpoints.
 */
function signFileAccess({ fileId, requestId, disposition = 'attachment', ttlSeconds = 300 }) {
  const exp = Math.floor(Date.now() / 1000) + Math.max(30, Math.min(3600, Number(ttlSeconds) || 300));
  const msg = `${fileId}|${requestId}|${disposition}|${exp}`;
  const sig = crypto.createHmac('sha256', getSigningKey()).update(msg).digest('base64url');
  return { exp, sig, disposition };
}

/**
 * Verifies a short-lived HMAC signature for private file streaming.
 */
function verifyFileAccess({ fileId, requestId, disposition = 'attachment', exp, sig }) {
  const expNum = Number(exp);
  if (!expNum || !Number.isFinite(expNum)) return { valid: false, reason: 'Missing expiration' };
  if (expNum < Math.floor(Date.now() / 1000)) return { valid: false, reason: 'Signed URL has expired' };
  const msg = `${fileId}|${requestId}|${disposition}|${expNum}`;
  const expected = crypto.createHmac('sha256', getSigningKey()).update(msg).digest('base64url');
  if (!safeEqual(expected, sig)) return { valid: false, reason: 'Invalid signature' };
  return { valid: true };
}

/**
 * Creates a scoped password-unlock session JWT valid ONLY for one request + token hash.
 */
function issueCustomerSession(requestId, tokenHash, ttlSeconds = 7200) {
  return jwt.sign(
    { scope: 'pfc_upload', rid: requestId, th: tokenHash.slice(0, 16) },
    getSigningKey(),
    { expiresIn: ttlSeconds }
  );
}

/**
 * Verifies a scoped customer upload password session JWT against the current request.
 */
function verifyCustomerSession(sessionToken, requestId, tokenHash) {
  if (!sessionToken) return false;
  try {
    const payload = jwt.verify(sessionToken, getSigningKey());
    return (
      payload.scope === 'pfc_upload' &&
      payload.rid === requestId &&
      payload.th === tokenHash.slice(0, 16)
    );
  } catch {
    return false;
  }
}

/**
 * Sanitizes an untrusted original filename for safe storage & Content-Disposition headers.
 */
function sanitizeOriginalFilename(name) {
  const base = String(name || 'file')
    .replace(/[/\\]/g, '_')
    .replace(/[\x00-\x1f\x7f<>:"|?*]/g, '')
    .replace(/\.{2,}/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base || base === '.' || base === '..') return 'file';
  return base.slice(0, 220);
}

/**
 * Builds a Content-Disposition header safe against header injection / CRLF.
 */
function buildContentDisposition(disposition, filename) {
  const mode = disposition === 'inline' ? 'inline' : 'attachment';
  const clean = sanitizeOriginalFilename(filename).replace(/["\\]/g, '_');
  const asciiFallback = clean.replace(/[^\x20-\x7e]/g, '_');
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

/**
 * Extracts client IP consistently across proxies.
 */
function getClientIp(req) {
  const raw =
    req.headers['cf-connecting-ip'] ||
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.headers['x-real-ip'] ||
    req.socket?.remoteAddress ||
    'unknown';
  return String(raw).slice(0, 64);
}

/**
 * Builds the canonical private upload URL for a raw token (uses shriramclothings.in in prod).
 */
function buildPublicUploadUrl(rawToken, req = null) {
  const { getPublicSiteUrl } = require('./publicUrls');
  if (process.env.NODE_ENV === 'production') {
    return `${getPublicSiteUrl()}/upload/${rawToken}`;
  }
  const origin = req?.headers?.origin;
  if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(origin)) {
    return `${origin.replace(/\/$/, '')}/upload/${rawToken}`;
  }
  const frontEnv = (process.env.FRONTEND_URL || '').split(',')[0]?.trim().replace(/\/$/, '');
  if (frontEnv) return `${frontEnv}/upload/${rawToken}`;
  return `${getPublicSiteUrl()}/upload/${rawToken}`;
}

module.exports = {
  generateAccessToken,
  generateRequestCode,
  hashToken,
  safeEqual,
  encryptToken,
  decryptToken,
  isValidTokenFormat,
  signFileAccess,
  verifyFileAccess,
  issueCustomerSession,
  verifyCustomerSession,
  sanitizeOriginalFilename,
  buildContentDisposition,
  getClientIp,
  buildPublicUploadUrl,
};

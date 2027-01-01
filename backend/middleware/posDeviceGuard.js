'use strict';

const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

const callerIp = (req) =>
  req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
  req.socket?.remoteAddress ||
  null;

/**
 * Server-authoritative POS device verification middleware.
 * - If request comes from a web browser (no POS device headers), attaches req.posDevice = null and continues
 *   (web admins still rely on standard JWT + RBAC).
 * - If request comes from a Desktop POS client (sends X-POS-Installation-Id or X-POS-Device-Code),
 *   strictly verifies against src_pos_devices on the server:
 *     - Rejects revoked devices with 403 DEVICE_REVOKED (invalidates access immediately).
 *     - Rejects suspended/rejected devices with 403.
 *     - When requireApproved = true, rejects pending devices with 403 DEVICE_PENDING_APPROVAL.
 *     - Never trusts local client status claims; verifies X-POS-Device-Key via bcrypt hash.
 */
function verifyPosDevice({ requireApproved = true } = {}) {
  return async (req, res, next) => {
    const instId = String(req.headers['x-pos-installation-id'] || '').trim();
    const devCode = String(req.headers['x-pos-device-code'] || '').trim();
    const devKey = String(req.headers['x-pos-device-key'] || '').trim();
    const devFp = String(req.headers['x-pos-device-fingerprint'] || '').trim();

    if (!instId && !devCode && !devFp) {
      req.posDevice = null;
      return next();
    }

    try {
      const r = await pool.query(
        `SELECT * FROM src_pos_devices
         WHERE ($1 != '' AND installation_id = $1)
            OR ($2 != '' AND device_code = $2)
            OR ($3 != '' AND device_fingerprint = $3)
         ORDER BY
           CASE WHEN $1 != '' AND installation_id = $1 THEN 0
                WHEN $2 != '' AND device_code = $2 THEN 1
                ELSE 2 END ASC,
           id DESC
         LIMIT 1`,
        [instId, devCode, devFp]
      );

      if (!r.rows.length) {
        return res.status(401).json({
          code: 'DEVICE_NOT_REGISTERED',
          message: 'POS terminal is not registered on the central server.',
        });
      }

      const device = r.rows[0];

      // Cross-tenant safety: non-super_admin users can only operate devices belonging to their own business
      if (
        req.user?.id &&
        req.user.role !== 'super_admin' &&
        req.user.business_id &&
        device.business_id &&
        Number(req.user.business_id) !== Number(device.business_id)
      ) {
        return res.status(403).json({
          code: 'DEVICE_TENANT_MISMATCH',
          message: 'This POS terminal belongs to a different business account.',
        });
      }

      // Always verify server-issued credential if device has a key hash configured
      if (device.api_key_hash) {
        if (!devKey) {
          return res.status(401).json({
            code: 'DEVICE_KEY_REQUIRED',
            message: 'Missing POS terminal credential header.',
          });
        }
        const match = await bcrypt.compare(devKey, device.api_key_hash);
        if (!match) {
          return res.status(401).json({
            code: 'DEVICE_CREDENTIAL_INVALID',
            message: 'Invalid or out-of-sync POS terminal credential. Re-syncing this terminal automatically.',
            device_code: device.device_code,
            status: device.status,
          });
        }
      }

      if (device.status === 'revoked') {
        return res.status(403).json({
          code: 'DEVICE_REVOKED',
          message: 'This POS terminal access has been REVOKED by an administrator. Contact your store manager.',
        });
      }
      if (device.status === 'suspended') {
        return res.status(403).json({
          code: 'DEVICE_SUSPENDED',
          message: 'This POS terminal is currently SUSPENDED by an administrator.',
        });
      }
      if (device.status === 'rejected') {
        return res.status(403).json({
          code: 'DEVICE_REJECTED',
          message: 'This POS terminal registration was rejected by an administrator.',
        });
      }
      if (requireApproved && !['active', 'approved'].includes(device.status)) {
        return res.status(403).json({
          code: 'DEVICE_PENDING_APPROVAL',
          message: `POS terminal ${device.device_code || ''} is pending administrator approval before billing or inventory actions are allowed.`,
          device_code: device.device_code,
          status: device.status,
        });
      }

      // Non-blocking heartbeat timestamp refresh
      pool.query(
        `UPDATE src_pos_devices SET last_seen_at = NOW(), connection_status = 'online', last_ip = COALESCE($1, last_ip) WHERE id = $2`,
        [callerIp(req), device.id]
      ).catch(() => {});

      req.posDevice = device;
      return next();
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  };
}

module.exports = { verifyPosDevice, callerIp };

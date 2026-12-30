'use strict';

/**
 * Firebase Cloud Messaging (FCM HTTP v1) Service
 * ──────────────────────────────────────────────────────────────────────────────
 * Sends high-priority Android notifications targeting channel_id "srk_alerts"
 * and custom sound "chime". Service account credentials stay strictly on the
 * server (FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH /
 * GOOGLE_APPLICATION_CREDENTIALS).
 */

const fs = require('fs');
const axios = require('axios');
const { GoogleAuth } = require('google-auth-library');
const { pool } = require('../config/db');
const { getActiveBrand, getBrandByBusinessId, applyBrandToText } = require('./tenantBrandContext');

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

let _cachedCreds = null;
let _cachedAuth = null;
let _warnedUnconfigured = false;

function loadServiceAccount() {
  if (_cachedCreds) return _cachedCreds;

  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    try {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonText);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        _cachedCreds = parsed;
        return _cachedCreds;
      }
    } catch (err) {
      console.error('[FCM] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    }
  }

  const filePath = (
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    ''
  ).trim();
  if (filePath && fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        _cachedCreds = parsed;
        return _cachedCreds;
      }
    } catch (err) {
      console.error('[FCM] Failed to read service account file:', err.message);
    }
  }

  return null;
}

function isConfigured() {
  return Boolean(loadServiceAccount());
}

async function getAccessToken() {
  const creds = loadServiceAccount();
  if (!creds) return null;

  if (!_cachedAuth) {
    _cachedAuth = new GoogleAuth({
      credentials: {
        client_email: creds.client_email,
        private_key: String(creds.private_key).replace(/\\n/g, '\n'),
      },
      scopes: [FCM_SCOPE],
    });
  }

  const client = await _cachedAuth.getClient();
  const tokenResponse = await client.getAccessToken();
  return tokenResponse?.token || tokenResponse;
}

/**
 * Determine if a registered staff user is permitted to receive a given event type.
 */
function canUserReceiveEvent(user, eventType) {
  if (!user) return false;
  if (user.role === 'super_admin' || user.role === 'admin' || user.role === 'business_owner') {
    return true;
  }
  const perms = new Set(Array.isArray(user.permissions) ? user.permissions : []);
  if (!perms.has('mobile.access')) return false;

  const t = String(eventType || '').toLowerCase();
  if (t.startsWith('product.') || t.startsWith('inventory.')) {
    return perms.has('erp.manage_inventory') || perms.has('erp.manage_pos');
  }
  if (t.startsWith('customer.')) {
    return perms.has('erp.manage_users') || perms.has('erp.manage_orders') || perms.has('erp.manage_pos');
  }
  if (t.startsWith('payment.') || t.startsWith('refund.')) {
    return perms.has('erp.manage_finance') || perms.has('erp.manage_orders') || perms.has('erp.manage_pos');
  }
  if (t.startsWith('invoice.')) {
    return perms.has('erp.manage_finance') || perms.has('erp.manage_orders') || perms.has('erp.manage_pos');
  }
  if (t.startsWith('order.') || t.startsWith('pos.') || t.startsWith('return.')) {
    return perms.has('erp.manage_orders') || perms.has('erp.manage_pos');
  }
  return perms.has('erp.view_dashboard');
}

async function fetchEligibleDeviceTokens(eventType, businessId = null) {
  const params = [];
  let bizFilter = '';
  if (businessId) {
    params.push(Number(businessId));
    bizFilter = ` AND (u.business_id = $${params.length} OR u.role = 'super_admin')`;
  }
  const res = await pool.query(`
    SELECT d.id, d.fcm_token, d.user_id, u.role, u.business_id,
           COALESCE(
             (SELECT array_agg(p.name)
              FROM src_role_permissions rp
              JOIN src_permissions p ON p.id = rp.permission_id
              WHERE rp.role = u.role),
             ARRAY[]::text[]
           ) AS permissions
    FROM src_fcm_devices d
    JOIN src_users u ON u.id = d.user_id
    WHERE d.is_active = TRUE
      AND u.is_banned = FALSE${bizFilter}
  `, params);

  return res.rows.filter((row) => canUserReceiveEvent(row, eventType));
}

async function sendMessageToToken(projectId, accessToken, token, payload) {
  const url = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
  const defaultTitle = payload.brand?.shortName || getActiveBrand()?.shortName || "Shri Ram Clothing's";
  try {
    await axios.post(
      url,
      {
        message: {
          token,
          notification: {
            title: String(payload.title || defaultTitle).slice(0, 120),
            body: String(payload.body || '').slice(0, 240),
          },
          data: payload.data || {},
          android: {
            priority: 'high',
            notification: {
              channel_id: 'srk_alerts',
              sound: 'chime',
              tag: payload.tag || undefined,
            },
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );
    return { ok: true };
  } catch (err) {
    const status = err.response?.status;
    const fcmErrCode = err.response?.data?.error?.details?.[0]?.errorCode ||
                       err.response?.data?.error?.status ||
                       '';
    const invalidToken =
      status === 404 ||
      fcmErrCode === 'UNREGISTERED' ||
      (status === 400 && /registration token/i.test(JSON.stringify(err.response?.data || '')));

    if (invalidToken) {
      await pool.query(
        'UPDATE src_fcm_devices SET is_active = FALSE, updated_at = NOW() WHERE fcm_token = $1',
        [token]
      ).catch(() => {});
    }
    return {
      ok: false,
      invalidToken,
      error: err.response?.data?.error?.message || err.message,
    };
  }
}

/**
 * Broadcast a persisted business event to all eligible active Android FCM devices.
 */
async function dispatchEvent(event) {
  const creds = loadServiceAccount();
  if (!creds) {
    if (!_warnedUnconfigured) {
      _warnedUnconfigured = true;
      console.warn('[FCM] Push skipped: FIREBASE_SERVICE_ACCOUNT_JSON / FIREBASE_SERVICE_ACCOUNT_PATH not configured.');
    }
    return { configured: false, sent: 0, failed: 0 };
  }

  try {
    const brand = event.business_id
      ? await getBrandByBusinessId(event.business_id)
      : getActiveBrand();
    const devices = await fetchEligibleDeviceTokens(event.event_type, event.business_id || brand?.business_id || null);
    if (!devices.length) return { configured: true, sent: 0, failed: 0 };

    const accessToken = await getAccessToken();
    if (!accessToken) return { configured: false, sent: 0, failed: 0 };

    const brandedTitle = applyBrandToText(String(event.title || ''), brand);
    const brandedMessage = applyBrandToText(String(event.message || ''), brand);

    const data = {
      eventId: String(event.id),
      type: String(event.event_type || ''),
      source: String(event.source || 'system'),
      entityType: String(event.entity_type || ''),
      entityId: String(event.entity_id || ''),
      title: brandedTitle,
      message: brandedMessage,
      createdAt: event.created_at ? new Date(event.created_at).toISOString() : new Date().toISOString(),
    };

    const results = await Promise.allSettled(
      devices.map((d) =>
        sendMessageToToken(creds.project_id, accessToken, d.fcm_token, {
          brand,
          title: brandedTitle,
          body: brandedMessage,
          tag: `srk-event-${event.id}`,
          data,
        })
      )
    );

    let sent = 0;
    let failed = 0;
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.ok) sent++;
      else failed++;
    }
    return { configured: true, sent, failed };
  } catch (err) {
    console.error('[FCM] dispatchEvent error:', err.message);
    return { configured: true, sent: 0, failed: 0, error: err.message };
  }
}

module.exports = {
  isConfigured,
  canUserReceiveEvent,
  dispatchEvent,
};

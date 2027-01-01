'use strict';

/**
 * Shri Ram Clothing's — Mobile Admin & Staff API Controller
 * ──────────────────────────────────────────────────────────────────────────────
 * Serves the Flutter Android Admin & Operations app over HTTPS with:
 * - Short-lived JWT access tokens + rotating refresh tokens (no shared static key)
 * - Strict role & RBAC permission checks on every route
 * - Idempotent business event polling (/events?after=ID)
 * - Unified real-data dashboard KPIs + time-series sales charts (/stats)
 * - Searchable, paginated orders, products, invoices, customers
 * - Server-verified QR/Barcode lookup (/scan) with genuine/cancelled/refunded/not_found
 * - FCM device token registration & audit trail logging
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const PDFDocument = require('pdfkit');
const { pool } = require('../config/db');
const { recordBusinessEvent, listEventsSince, formatCurrency } = require('../services/businessEventService');
const { dispatchEvent, isConfigured: isFcmConfigured } = require('../services/fcmService');
const { generateInvoicePDF } = require('../services/invoiceGenerator');
const { generateUniqueProductCode } = require('../utils/productCodeGenerator');
const { recordSession } = require('../services/sessionService');
const { resolveVariantPricing } = require('../services/SizeManagementService');
const { getEffectiveBusinessId } = require('../middleware/tenant');
const posDesktopCtrl = require('./posDesktopController');

const ACCESS_TTL_SECONDS = 30 * 60; // 30 minutes
const REFRESH_TTL_DAYS = 30;
const VALID_ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
const OWNER_ROLES = new Set(['super_admin', 'admin', 'business_owner']);
const ALLOWED_MOBILE_ROLES = new Set([
  'super_admin', 'admin', 'business_owner',
  'store_admin', 'store_manager', 'cashier',
  'warehouse_manager', 'shipment_manager', 'returns_staff',
  'accountant', 'manager', 'staff', 'employee',
]);

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

const hasAnyPerm = (user, ...perms) => {
  if (!user) return false;
  if (OWNER_ROLES.has(user.role)) return true;
  const userPerms = new Set(user.permissions || []);
  return perms.some((p) => userPerms.has(p));
};

const signAccessToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      role: user.role,
      business_id: user.business_id || null,
      store_id: user.store_id || null,
      warehouse_id: user.warehouse_id || null,
      scope: 'mobile',
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TTL_SECONDS }
  );

async function issueRefreshToken(userId, deviceId = null) {
  const rawToken = 'srcm_' + crypto.randomBytes(40).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86400 * 1000);
  await pool.query(
    `INSERT INTO src_mobile_refresh_tokens (user_id, token_hash, device_id, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, tokenHash, deviceId ? String(deviceId).slice(0, 120) : null, expiresAt]
  );
  return rawToken;
}

async function getUserPermissions(role) {
  const permRes = await pool.query(
    `SELECT p.name
     FROM src_permissions p
     JOIN src_role_permissions rp ON rp.permission_id = p.id
     WHERE rp.role = $1`,
    [role]
  );
  return permRes.rows.map((r) => r.name);
}

async function writeMobileAudit(adminId, action, targetType, targetId, details) {
  try {
    await pool.query(
      `INSERT INTO src_activity_logs (admin_id, action, target_type, target_id, details)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        adminId || null,
        String(action).slice(0, 200),
        targetType ? String(targetType).slice(0, 50) : null,
        Number.isInteger(Number(targetId)) ? Number(targetId) : null,
        typeof details === 'string' ? details : JSON.stringify(details || {}),
      ]
    );
  } catch (err) {
    console.warn('[MobileAudit] skipped:', err.message);
  }
}

function sanitizeUserPayload(user, permissions = []) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role,
    isOwner: OWNER_ROLES.has(user.role),
    avatarUrl: user.avatar_url || null,
    storeId: user.store_id || null,
    warehouseId: user.warehouse_id || null,
    permissions,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. AUTHENTICATION (Email + Password, Expiring JWT + Refresh Token + Logout)
// ═══════════════════════════════════════════════════════════════════════════════

const login = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const deviceId = req.body?.deviceId ? String(req.body.deviceId).trim() : null;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  try {
    const uRes = await pool.query(
      `SELECT id, name, email, password, role, phone, avatar_url, business_id, store_id, warehouse_id, is_banned
       FROM src_users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [email]
    );

    const user = uRes.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password || ''))) {
      await writeMobileAudit(null, 'mobile_login_failed', 'auth', null, `Failed mobile login for ${email}`);
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (user.is_banned) {
      return res.status(403).json({ message: 'This account has been suspended' });
    }
    if (!ALLOWED_MOBILE_ROLES.has(user.role)) {
      return res.status(403).json({ message: 'Customer and external accounts cannot sign in to the staff app' });
    }

    const permissions = await getUserPermissions(user.role);
    if (!OWNER_ROLES.has(user.role) && !permissions.includes('mobile.access')) {
      return res.status(403).json({ message: 'Your role does not have mobile app access' });
    }

    const accessToken = signAccessToken(user);
    const refreshToken = await issueRefreshToken(user.id, deviceId);

    await recordSession(req, user.id, 'mobile_app').catch(() => {});
    await writeMobileAudit(user.id, 'mobile_login', 'auth', user.id, { role: user.role, deviceId });

    res.json({
      accessToken,
      refreshToken,
      expiresInSeconds: ACCESS_TTL_SECONDS,
      fcmConfigured: isFcmConfigured(),
      user: sanitizeUserPayload(user, permissions),
    });
  } catch (err) {
    console.error('[MobileAuth] login error:', err.message);
    res.status(500).json({ message: 'Sign-in failed' });
  }
};

const refreshSession = async (req, res) => {
  const rawToken = String(req.body?.refreshToken || '').trim();
  if (!rawToken) {
    return res.status(400).json({ message: 'refreshToken is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tokRes = await client.query(
      `SELECT id, user_id, device_id, expires_at, revoked_at
       FROM src_mobile_refresh_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [sha256(rawToken)]
    );

    if (!tokRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    }

    const row = tokRes.rows[0];
    if (row.revoked_at || new Date(row.expires_at) <= new Date()) {
      await client.query('ROLLBACK');
      return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    }

    const uRes = await client.query(
      `SELECT id, name, email, role, phone, avatar_url, business_id, store_id, warehouse_id, is_banned
       FROM src_users WHERE id = $1`,
      [row.user_id]
    );
    const user = uRes.rows[0];
    if (!user || user.is_banned || !ALLOWED_MOBILE_ROLES.has(user.role)) {
      await client.query('UPDATE src_mobile_refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
      await client.query('COMMIT');
      return res.status(403).json({ message: 'Account access revoked' });
    }

    // Rotate refresh token
    await client.query('UPDATE src_mobile_refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
    const newRefreshRaw = 'srcm_' + crypto.randomBytes(40).toString('hex');
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86400 * 1000);
    await client.query(
      `INSERT INTO src_mobile_refresh_tokens (user_id, token_hash, device_id, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [user.id, sha256(newRefreshRaw), row.device_id, expiresAt]
    );
    await client.query('COMMIT');

    const permissions = await getUserPermissions(user.role);
    res.json({
      accessToken: signAccessToken(user),
      refreshToken: newRefreshRaw,
      expiresInSeconds: ACCESS_TTL_SECONDS,
      fcmConfigured: isFcmConfigured(),
      user: sanitizeUserPayload(user, permissions),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[MobileAuth] refresh error:', err.message);
    res.status(500).json({ message: 'Session refresh failed' });
  } finally {
    client.release();
  }
};

const logout = async (req, res) => {
  const rawToken = String(req.body?.refreshToken || '').trim();
  const fcmToken = String(req.body?.fcmToken || '').trim();
  try {
    if (rawToken) {
      await pool.query(
        'UPDATE src_mobile_refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND user_id = $2',
        [sha256(rawToken), req.user.id]
      );
    } else {
      await pool.query(
        'UPDATE src_mobile_refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
        [req.user.id]
      );
    }
    if (fcmToken) {
      await pool.query(
        'UPDATE src_fcm_devices SET is_active = FALSE, updated_at = NOW() WHERE fcm_token = $1 AND user_id = $2',
        [fcmToken, req.user.id]
      );
    }
    await writeMobileAudit(req.user.id, 'mobile_logout', 'auth', req.user.id, 'Signed out from mobile app');
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Logout failed' });
  }
};

const getMe = async (req, res) => {
  res.json({
    user: sanitizeUserPayload(req.user, req.user.permissions || []),
    fcmConfigured: isFcmConfigured(),
  });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 2. DEVICES (FCM Token Registration) & EVENTS
// ═══════════════════════════════════════════════════════════════════════════════

const registerDevice = async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const deviceId = req.body?.deviceId ? String(req.body.deviceId).trim().slice(0, 120) : null;
  const deviceName = req.body?.deviceName ? String(req.body.deviceName).trim().slice(0, 120) : null;
  const appVersion = req.body?.appVersion ? String(req.body.appVersion).trim().slice(0, 30) : null;

  if (!token || token.length < 20) {
    return res.status(400).json({ message: 'Valid FCM device token is required' });
  }

  try {
    await pool.query(
      `INSERT INTO src_fcm_devices (user_id, fcm_token, device_id, device_name, platform, app_version, is_active, last_seen_at, updated_at)
       VALUES ($1, $2, $3, $4, 'android', $5, TRUE, NOW(), NOW())
       ON CONFLICT (fcm_token) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             device_id = COALESCE(EXCLUDED.device_id, src_fcm_devices.device_id),
             device_name = COALESCE(EXCLUDED.device_name, src_fcm_devices.device_name),
             app_version = COALESCE(EXCLUDED.app_version, src_fcm_devices.app_version),
             is_active = TRUE,
             last_seen_at = NOW(),
             updated_at = NOW()`,
      [req.user.id, token, deviceId, deviceName, appVersion]
    );
    res.json({ registered: true, fcmConfigured: isFcmConfigured() });
  } catch (err) {
    res.status(500).json({ message: 'Failed to register device' });
  }
};

const getEvents = async (req, res) => {
  try {
    const after = Math.max(0, parseInt(req.query.after || '0', 10) || 0);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '50', 10) || 50));
    const type = String(req.query.type || '').trim();
    const search = String(req.query.search || '').trim();

    const events = await listEventsSince({
      afterId: after,
      limit,
      eventType: type,
      search,
      user: req.user,
    });
    const latestId = events.length ? events[events.length - 1].id : after;
    res.json({ events, latestId, count: events.length });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load events' });
  }
};

const sendTestNotification = async (req, res) => {
  try {
    const { inserted, event } = await recordBusinessEvent({
      idempotencyKey: `test.ping:${req.user.id}:${Date.now()}`,
      eventType: 'system.test_alert',
      source: 'mobile',
      title: "Shri Ram Clothing's Alert Test",
      message: `Notification test triggered by ${req.user.name}`,
      entityType: 'system',
      entityId: String(req.user.id),
      actorUserId: req.user.id,
      skipPush: true,
    });
    const pushResult = event ? await dispatchEvent(event) : { sent: 0, configured: isFcmConfigured() };
    res.json({ inserted, eventId: event?.id || null, push: pushResult });
  } catch (err) {
    res.status(500).json({ message: 'Failed to trigger test alert' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 3. DASHBOARD STATS & SALES CHARTS (Real Data from src_orders + src_erp_sales)
// ═══════════════════════════════════════════════════════════════════════════════

const getStats = async (req, res) => {
  if (!hasAnyPerm(req.user, 'mobile.view_stats', 'erp.view_reports', 'erp.manage_finance', 'erp.view_dashboard')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const canViewFinancials = hasAnyPerm(req.user, 'mobile.view_stats', 'erp.view_reports', 'erp.manage_finance');
  const days = Math.min(90, Math.max(7, parseInt(req.query.days || '30', 10) || 30));

  const pctChange = (cur, prev) => {
    const c = Number(cur || 0);
    const p = Number(prev || 0);
    if (p <= 0) return c > 0 ? 100 : 0;
    return Math.round(((c - p) / p) * 1000) / 10;
  };

  const businessId = getEffectiveBusinessId(req);
  try {
    const [todayRes, totalsRes, periodCompareRes, productCountRes, lowStockRes, recentRes, seriesRes] = await Promise.all([
      pool.query(`
        WITH ist_orders AS (
          SELECT
            COALESCE(sales_channel, source, 'WEBSITE') AS ch,
            total,
            payment_status,
            status,
            pos_sale_id,
            (created_at AT TIME ZONE 'Asia/Kolkata')::date AS ist_date
          FROM src_orders
          WHERE business_id = $1
        ),
        today_date AS (
          SELECT (NOW() AT TIME ZONE 'Asia/Kolkata')::date AS d
        )
        SELECT
          COALESCE(SUM(total) FILTER (
            WHERE ist_date = (SELECT d FROM today_date)
              AND payment_status = 'paid'
              AND status NOT IN ('cancelled', 'refunded')
              AND UPPER(ch) <> 'POS'
              AND pos_sale_id IS NULL
          ), 0) AS website_sales_today,
          COUNT(*) FILTER (
            WHERE ist_date = (SELECT d FROM today_date)
              AND UPPER(ch) <> 'POS'
              AND pos_sale_id IS NULL
              AND status <> 'cancelled'
          )::int AS online_orders_today,
          COALESCE(SUM(total) FILTER (
            WHERE ist_date = (SELECT d FROM today_date)
              AND (UPPER(ch) = 'POS' OR pos_sale_id IS NOT NULL)
              AND payment_status = 'paid'
              AND status NOT IN ('cancelled', 'refunded')
          ), 0) AS linked_pos_sales_today,
          COUNT(*) FILTER (
            WHERE ist_date = (SELECT d FROM today_date)
              AND (UPPER(ch) = 'POS' OR pos_sale_id IS NOT NULL)
              AND status NOT IN ('cancelled', 'refunded')
          )::int AS linked_pos_count_today
        FROM ist_orders
      `, [businessId]),
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM src_orders WHERE business_id = $1 AND status <> 'cancelled') AS all_orders,
          (SELECT COALESCE(SUM(total), 0) FROM src_orders WHERE business_id = $1 AND payment_status = 'paid' AND status NOT IN ('cancelled', 'refunded')) AS all_orders_sales,
          (SELECT COALESCE(SUM(total), 0) FROM src_erp_sales WHERE business_id = $1 AND order_id IS NULL AND payment_status = 'paid' AND status = 'completed') AS standalone_pos_sales,
          (SELECT COUNT(*)::int FROM src_erp_sales WHERE business_id = $1 AND order_id IS NULL AND status = 'completed') AS standalone_pos_count,
          (SELECT COUNT(*)::int FROM src_users WHERE business_id = $1 AND role = 'user' AND is_banned = FALSE) AS total_customers
      `, [businessId]),
      pool.query(`
        SELECT
          COALESCE(SUM(total) FILTER (
            WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
              AND payment_status = 'paid' AND status NOT IN ('cancelled', 'refunded')
          ), 0) AS cur_rev,
          COALESCE(SUM(total) FILTER (
            WHERE created_at >= NOW() - ($1::int * 2 * INTERVAL '1 day')
              AND created_at < NOW() - ($1::int * INTERVAL '1 day')
              AND payment_status = 'paid' AND status NOT IN ('cancelled', 'refunded')
          ), 0) AS prev_rev,
          COUNT(*) FILTER (WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day') AND status <> 'cancelled')::int AS cur_ord,
          COUNT(*) FILTER (WHERE created_at >= NOW() - ($1::int * 2 * INTERVAL '1 day') AND created_at < NOW() - ($1::int * INTERVAL '1 day') AND status <> 'cancelled')::int AS prev_ord,
          (SELECT COUNT(*)::int FROM src_users WHERE business_id = $2 AND role = 'user' AND created_at >= NOW() - ($1::int * INTERVAL '1 day')) AS cur_cust,
          (SELECT COUNT(*)::int FROM src_users WHERE business_id = $2 AND role = 'user' AND created_at >= NOW() - ($1::int * 2 * INTERVAL '1 day') AND created_at < NOW() - ($1::int * INTERVAL '1 day')) AS prev_cust,
          (SELECT COUNT(*)::int FROM src_products WHERE business_id = $2 AND deleted_at IS NULL AND created_at >= NOW() - ($1::int * INTERVAL '1 day')) AS cur_prod,
          (SELECT COUNT(*)::int FROM src_products WHERE business_id = $2 AND deleted_at IS NULL AND created_at >= NOW() - ($1::int * 2 * INTERVAL '1 day') AND created_at < NOW() - ($1::int * INTERVAL '1 day')) AS prev_prod
        FROM src_orders
        WHERE business_id = $2
      `, [days, businessId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM src_products WHERE business_id = $1 AND deleted_at IS NULL`, [businessId]),
      pool.query(`
        SELECT COUNT(DISTINCT p.id)::int AS cnt
        FROM src_products p
        JOIN src_product_variants v ON v.product_id = p.id
        WHERE p.business_id = $1 AND p.deleted_at IS NULL
          AND COALESCE(v.stock, 0) <= COALESCE(v.low_stock_threshold, 5)
      `, [businessId]),
      pool.query(`
        SELECT o.id, o.order_id, o.full_name, o.total, o.status, o.payment_status,
               COALESCE(o.sales_channel, o.source, 'WEBSITE') AS channel,
               o.created_at,
               (SELECT oi.image_url FROM src_order_items oi WHERE oi.order_id = o.id AND oi.image_url IS NOT NULL ORDER BY oi.id ASC LIMIT 1) AS thumb_url,
               (SELECT oi.title FROM src_order_items oi WHERE oi.order_id = o.id ORDER BY oi.id ASC LIMIT 1) AS first_item
        FROM src_orders o
        WHERE o.business_id = $1
        ORDER BY o.created_at DESC
        LIMIT 5
      `, [businessId]),
      canViewFinancials
        ? pool.query(`
            WITH days_seq AS (
              SELECT generate_series(
                (NOW() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int - 1),
                (NOW() AT TIME ZONE 'Asia/Kolkata')::date,
                INTERVAL '1 day'
              )::date AS day
            ),
            daily_orders AS (
              SELECT
                (o.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                COALESCE(SUM(o.total) FILTER (
                  WHERE COALESCE(UPPER(o.sales_channel), UPPER(o.source), 'WEBSITE') <> 'POS'
                    AND o.pos_sale_id IS NULL
                    AND o.payment_status = 'paid'
                    AND o.status NOT IN ('cancelled', 'refunded')
                ), 0) AS online_revenue,
                COALESCE(SUM(o.total) FILTER (
                  WHERE (COALESCE(UPPER(o.sales_channel), UPPER(o.source), 'WEBSITE') = 'POS' OR o.pos_sale_id IS NOT NULL)
                    AND o.payment_status = 'paid'
                    AND o.status NOT IN ('cancelled', 'refunded')
                ), 0) AS pos_revenue,
                COUNT(*) FILTER (WHERE o.status NOT IN ('cancelled', 'refunded'))::int AS order_count
              FROM src_orders o
              WHERE o.business_id = $2
                AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int - 1)
              GROUP BY 1
            ),
            standalone_erp AS (
              SELECT
                (s.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                COALESCE(SUM(s.total) FILTER (WHERE s.payment_status = 'paid' AND s.status = 'completed'), 0) AS pos_rev,
                COUNT(*) FILTER (WHERE s.status = 'completed')::int AS pos_cnt
              FROM src_erp_sales s
              WHERE s.business_id = $2
                AND s.order_id IS NULL
                AND (s.created_at AT TIME ZONE 'Asia/Kolkata')::date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int - 1)
              GROUP BY 1
            )
            SELECT
              TO_CHAR(d.day, 'YYYY-MM-DD') AS date,
              TO_CHAR(d.day, 'DD Mon') AS label,
              ROUND((COALESCE(o.online_revenue, 0))::numeric, 2) AS "onlineSales",
              ROUND((COALESCE(o.pos_revenue, 0) + COALESCE(e.pos_rev, 0))::numeric, 2) AS "posRevenue",
              ROUND((COALESCE(o.online_revenue, 0) + COALESCE(o.pos_revenue, 0) + COALESCE(e.pos_rev, 0))::numeric, 2) AS "totalSales",
              (COALESCE(o.order_count, 0) + COALESCE(e.pos_cnt, 0))::int AS "orders"
            FROM days_seq d
            LEFT JOIN daily_orders o ON o.day = d.day
            LEFT JOIN standalone_erp e ON e.day = d.day
            ORDER BY d.day ASC
          `, [days, businessId])
        : Promise.resolve({ rows: [] }),
    ]);

    const standaloneTodayRes = await pool.query(`
      SELECT
        COALESCE(SUM(total) FILTER (WHERE payment_status = 'paid' AND status = 'completed'), 0) AS rev,
        COUNT(*) FILTER (WHERE status = 'completed')::int AS cnt
      FROM src_erp_sales
      WHERE business_id = $1
        AND order_id IS NULL
        AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
    `, [businessId]);

    const t = todayRes.rows[0] || {};
    const tot = totalsRes.rows[0] || {};
    const cmp = periodCompareRes.rows[0] || {};
    const st = standaloneTodayRes.rows[0] || {};

    const websiteRevToday = Number(t.website_sales_today || 0);
    const posRevToday = Number(t.linked_pos_sales_today || 0) + Number(st.rev || 0);
    const posCountToday = Number(t.linked_pos_count_today || 0) + Number(st.cnt || 0);
    const totalSalesAll = Number(tot.all_orders_sales || 0) + Number(tot.standalone_pos_sales || 0);
    const periodRevenue = Number(cmp.cur_rev || 0);

    res.json({
      todaySales: canViewFinancials ? Math.round((websiteRevToday + posRevToday) * 100) / 100 : null,
      websiteSalesToday: canViewFinancials ? Math.round(websiteRevToday * 100) / 100 : null,
      posRevenueToday: canViewFinancials ? Math.round(posRevToday * 100) / 100 : null,
      onlineOrders: Number(t.online_orders_today || 0),
      posSales: posCountToday,
      totalOrders: Number(tot.all_orders || 0) + Number(tot.standalone_pos_count || 0),
      totalSales: canViewFinancials ? Math.round(totalSalesAll * 100) / 100 : null,
      totalCustomers: Number(tot.total_customers || 0),
      products: Number(productCountRes.rows[0]?.cnt || 0),
      lowStockProducts: Number(lowStockRes.rows[0]?.cnt || 0),
      periodDays: days,
      periodRevenue: canViewFinancials ? Math.round(periodRevenue * 100) / 100 : null,
      salesChangePct: canViewFinancials ? pctChange(cmp.cur_rev, cmp.prev_rev) : 0,
      ordersChangePct: pctChange(cmp.cur_ord, cmp.prev_ord),
      customersChangePct: pctChange(cmp.cur_cust, cmp.prev_cust),
      productsChangePct: pctChange(cmp.cur_prod, cmp.prev_prod),
      canViewFinancials,
      recentOrders: recentRes.rows.map((r) => ({
        id: r.id,
        orderNumber: r.order_id,
        customer: r.full_name,
        total: Number(r.total || 0),
        status: r.status,
        paymentStatus: r.payment_status,
        channel: String(r.channel || 'WEBSITE').toUpperCase(),
        thumbUrl: r.thumb_url || null,
        firstItem: r.first_item || null,
        createdAt: r.created_at,
      })),
      series: canViewFinancials
        ? seriesRes.rows.map((r) => ({
            date: r.date,
            label: r.label,
            onlineSales: Number(r.onlineSales || 0),
            posRevenue: Number(r.posRevenue || 0),
            totalSales: Number(r.totalSales || 0),
            orders: Number(r.orders || 0),
          }))
        : [],
    });
  } catch (err) {
    console.error('[MobileStats] error:', err.message);
    res.status(500).json({ message: 'Failed to load dashboard statistics' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 4. ORDERS (Search, Filters, Pagination, Status Update)
// ═══════════════════════════════════════════════════════════════════════════════

const getOrders = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_orders', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
  const offset = (page - 1) * limit;
  const status = String(req.query.status || '').trim().toLowerCase();
  const channel = String(req.query.channel || '').trim().toUpperCase();
  const search = String(req.query.search || '').trim();

  const businessId = getEffectiveBusinessId(req);
  try {
    const conditions = ['o.business_id = $1'];
    const values = [businessId];
    let idx = 2;

    if (status && status !== 'all') {
      conditions.push(`o.status = $${idx++}`);
      values.push(status);
    }
    if (channel && channel !== 'ALL') {
      conditions.push(`UPPER(COALESCE(o.sales_channel, o.source, 'WEBSITE')) = $${idx++}`);
      values.push(channel);
    }
    if (search) {
      conditions.push(`(
        o.order_id ILIKE $${idx}
        OR COALESCE(o.invoice_number, '') ILIKE $${idx}
        OR COALESCE(s.bill_no, '') ILIKE $${idx}
        OR o.full_name ILIKE $${idx}
        OR o.mobile ILIKE $${idx}
      )`);
      values.push(`%${search}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM src_orders o
       LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
       ${where}`,
      values
    );
    const total = countRes.rows[0]?.total || 0;

    values.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.mobile, o.email, o.city, o.state, o.pincode,
              o.subtotal, o.discount_amount, o.delivery_charge, o.total,
              o.status, o.payment_status, o.payment_method,
              o.invoice_number, o.invoice_token,
              COALESCE(o.sales_channel, o.source, 'WEBSITE') AS sales_channel,
              s.bill_no, o.tracking_id, o.courier_name, o.created_at, o.updated_at,
              (SELECT COUNT(*)::int FROM src_order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT json_agg(json_build_object(
                'title', oi.title, 'size', oi.size, 'color', oi.color,
                'quantity', oi.quantity, 'price', oi.price, 'imageUrl', oi.image_url
              ) ORDER BY oi.id) FROM src_order_items oi WHERE oi.order_id = o.id) AS items
       FROM src_orders o
       LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
       ${where}
       ORDER BY o.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      values
    );

    const orders = rowsRes.rows.map((o) => ({
      id: o.id,
      orderNumber: o.order_id,
      billNumber: o.bill_no || null,
      invoiceNumber: o.invoice_number || null,
      customer: o.full_name,
      phone: o.mobile,
      email: o.email,
      city: o.city,
      state: o.state,
      pincode: o.pincode,
      total: Number(o.total || 0),
      subtotal: Number(o.subtotal || 0),
      discount: Number(o.discount_amount || 0),
      status: o.status,
      paymentStatus: o.payment_status,
      paymentMethod: o.payment_method || 'N/A',
      channel: String(o.sales_channel || 'WEBSITE').toUpperCase(),
      trackingId: o.tracking_id || null,
      courierName: o.courier_name || null,
      itemCount: Number(o.item_count || 0),
      items: o.items || [],
      createdAt: o.created_at,
    }));

    res.json({
      orders,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error('[MobileOrders] list error:', err.message);
    res.status(500).json({ message: 'Failed to load orders' });
  }
};

const updateOrderStatus = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_orders')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const rawId = String(req.params.id || '').trim();
  const nextStatus = String(req.body?.status || '').trim().toLowerCase();
  const reason = req.body?.reason ? String(req.body.reason).trim().slice(0, 300) : null;

  if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
    return res.status(400).json({
      message: `Invalid status. Allowed: ${VALID_ORDER_STATUSES.join(', ')}`,
    });
  }

  const businessId = getEffectiveBusinessId(req);
  try {
    const existingRes = await pool.query(
      `SELECT id, order_id, user_id, full_name, total, status, payment_status
       FROM src_orders
       WHERE business_id = $2 AND (id::text = $1 OR UPPER(order_id) = UPPER($1))
       LIMIT 1`,
      [rawId, businessId]
    );
    if (!existingRes.rows.length) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const existing = existingRes.rows[0];
    if (existing.status === nextStatus) {
      return res.json({ order: { id: existing.id, orderNumber: existing.order_id, status: existing.status } });
    }

    const upd = await pool.query(
      `UPDATE src_orders
       SET status = $1::varchar,
           rejection_reason = COALESCE($2::text, rejection_reason),
           payment_status = CASE WHEN $1::text = 'refunded' THEN 'refunded' ELSE payment_status END,
           updated_at = NOW()
       WHERE id = $3
       RETURNING id, order_id, status, payment_status, total, full_name, updated_at`,
      [nextStatus, reason, existing.id]
    );
    const updated = upd.rows[0];

    await pool.query(
      `INSERT INTO src_notifications (user_id, message, type) VALUES ($1, $2, 'order')`,
      [existing.user_id, `Your order #${updated.order_id} is now ${nextStatus.toUpperCase()}`]
    ).catch(() => {});

    await writeMobileAudit(req.user.id, `mobile_order_${nextStatus}`, 'order', updated.id, {
      orderId: updated.order_id,
      fromStatus: existing.status,
      toStatus: nextStatus,
    });

    const evtType =
      nextStatus === 'cancelled'
        ? 'order.cancelled'
        : nextStatus === 'refunded'
        ? 'refund.processed'
        : 'order.status_changed';

    await recordBusinessEvent({
      idempotencyKey: `${evtType}:${updated.id}:${updated.updated_at.toISOString()}`,
      eventType: evtType,
      source: 'mobile',
      title:
        nextStatus === 'cancelled'
          ? `Order Cancelled — #${updated.order_id}`
          : nextStatus === 'refunded'
          ? `Order Refunded — #${updated.order_id}`
          : `Order Updated — #${updated.order_id}`,
      message: `${updated.full_name} · ₹${formatCurrency(updated.total)} · Status changed to ${nextStatus.toUpperCase()}`,
      entityType: 'order',
      entityId: String(updated.order_id),
      actorUserId: req.user.id,
      metadata: { dbOrderId: updated.id, fromStatus: existing.status, toStatus: nextStatus },
    });

    res.json({
      order: {
        id: updated.id,
        orderNumber: updated.order_id,
        status: updated.status,
        paymentStatus: updated.payment_status,
      },
    });
  } catch (err) {
    console.error('[MobileOrders] update error:', err.message);
    res.status(500).json({ message: 'Failed to update order status' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 5. PRODUCTS & IMAGES (Real src_products + src_product_variants + Cloudinary)
// ═══════════════════════════════════════════════════════════════════════════════

const getProducts = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_inventory', 'erp.manage_pos', 'erp.manage_orders')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();
  const filter = String(req.query.filter || 'all').trim().toLowerCase();

  const businessId = getEffectiveBusinessId(req);
  try {
    const conditions = ['p.business_id = $1', 'p.deleted_at IS NULL'];
    const values = [businessId];
    let idx = 2;

    if (search) {
      conditions.push(`(
        p.title ILIKE $${idx}
        OR COALESCE(p.product_code, '') ILIKE $${idx}
        OR COALESCE(p.barcode, '') ILIKE $${idx}
        OR EXISTS (
          SELECT 1 FROM src_product_variants pv
          WHERE pv.product_id = p.id
            AND (COALESCE(pv.sku, '') ILIKE $${idx} OR COALESCE(pv.barcode, '') ILIKE $${idx})
        )
      )`);
      values.push(`%${search}%`);
      idx++;
    }

    if (filter === 'low_stock') {
      conditions.push(`COALESCE((SELECT SUM(v.stock) FROM src_product_variants v WHERE v.product_id = p.id), 0) BETWEEN 1 AND 5`);
    } else if (filter === 'out_of_stock') {
      conditions.push(`COALESCE((SELECT SUM(v.stock) FROM src_product_variants v WHERE v.product_id = p.id), 0) <= 0`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM src_products p ${where}`, values);
    const total = countRes.rows[0]?.total || 0;

    values.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT p.id, p.title, p.description, p.price, p.mrp, p.discount_percent, p.effective_price,
              p.product_code, p.barcode, p.status, p.website_visible, p.created_at,
              p.fabric, p.fit_type, p.primary_colour, p.hex_colour,
              c.name AS category_name,
              COALESCE((SELECT SUM(v.stock)::int FROM src_product_variants v WHERE v.product_id = p.id), 0) AS total_stock,
              (SELECT img.image_url FROM src_product_images img WHERE img.product_id = p.id ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1) AS primary_image,
              (SELECT v.barcode FROM src_product_variants v WHERE v.product_id = p.id AND v.barcode IS NOT NULL LIMIT 1) AS first_variant_barcode,
              (SELECT json_agg(json_build_object(
                'id', v.id, 'size', v.size, 'color', v.color, 'color_hex', v.color_hex,
                'stock', v.stock, 'sku', v.sku, 'barcode', v.barcode,
                'mrp', v.mrp, 'selling_price', v.selling_price, 'discount_percent', v.discount_percent,
                'extra_price', v.extra_price, 'is_available', v.is_available
              ) ORDER BY v.id) FROM src_product_variants v WHERE v.product_id = p.id) AS variants
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       ${where}
       ORDER BY p.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      values
    );

    const products = rowsRes.rows.map((p) => {
      const baseMrp = Number(p.mrp || p.price || 0);
      const discPct = Number(p.discount_percent || 0);
      const prodSelling = discPct > 0
        ? Math.round(Number(p.price || baseMrp) * (1 - discPct / 100))
        : Number(p.price || baseMrp);
      const variants = (Array.isArray(p.variants) ? p.variants : []).map((v) => {
        const vp = resolveVariantPricing({ price: p.price, mrp: baseMrp, discount_percent: discPct }, v);
        return {
          ...v,
          mrp: vp.mrp,
          sellingPrice: vp.selling_price,
          discountPercent: vp.discount_percent,
        };
      });
      return {
        id: p.id,
        name: p.title,
        title: p.title,
        description: p.description || '',
        price: prodSelling,
        sellingPrice: prodSelling,
        mrp: Math.max(prodSelling, baseMrp),
        basePrice: Number(p.price || 0),
        discountPercent: discPct,
        stock: Number(p.total_stock || 0),
        code: p.barcode || p.first_variant_barcode || p.product_code || '',
        productCode: p.product_code || '',
        barcode: p.barcode || p.first_variant_barcode || '',
        category: p.category_name || 'Uncategorized',
        fabric: p.fabric || null,
        fitType: p.fit_type || null,
        primaryColour: p.primary_colour || null,
        status: p.status,
        websiteVisible: p.website_visible !== false,
        imageUrl: p.primary_image || null,
        variants,
      };
    });

    res.json({
      products,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error('[MobileProducts] list error:', err.message);
    res.status(500).json({ message: 'Failed to load products' });
  }
};

const createProduct = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_inventory')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const title = String(req.body?.title || req.body?.name || '').trim();
  const price = Number(req.body?.price);
  const stock = Math.max(0, parseInt(req.body?.stock ?? '0', 10) || 0);
  const code = req.body?.code ? String(req.body.code).trim().slice(0, 80) : null;
  const description = req.body?.description ? String(req.body.description).trim().slice(0, 2000) : null;
  const defaultSize = String(req.body?.size || 'Free').trim().slice(0, 20);

  if (!title || title.length < 2) {
    return res.status(400).json({ message: 'Product name must be at least 2 characters' });
  }
  if (!Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ message: 'Valid positive price is required' });
  }

  const businessId = getEffectiveBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const productCode = await generateUniqueProductCode(client);
    const prodRes = await client.query(
      `INSERT INTO src_products
         (business_id, title, description, price, effective_price, seller_id, status, website_visible, product_code, barcode, created_from_channel)
       VALUES ($1, $2, $3, $4, $4, $5, 'approved', TRUE, $6, $7, 'mobile')
       RETURNING id, title, price, product_code, barcode, status`,
      [businessId, title, description, price, req.user.id, productCode, code]
    );
    const prod = prodRes.rows[0];
    const variantBarcode = code || productCode;
    const sku = `${productCode}-${defaultSize.toUpperCase()}`;

    await client.query(
      `INSERT INTO src_product_variants (product_id, size, stock, sku, barcode, selling_price, is_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [prod.id, defaultSize, stock, sku, variantBarcode, price, stock > 0]
    );
    await client.query('COMMIT');

    try { await require('../services/cacheService').invalidate('products:*'); } catch (_) {}

    await writeMobileAudit(req.user.id, 'mobile_product_create', 'product', prod.id, { title, price, stock });
    await recordBusinessEvent({
      idempotencyKey: `product.created:${prod.id}`,
      eventType: 'product.created',
      source: 'mobile',
      title: 'New Product Added',
      message: `${title} (${productCode}) · ₹${formatCurrency(price)} · Stock: ${stock}`,
      entityType: 'product',
      entityId: String(prod.id),
      actorUserId: req.user.id,
      metadata: { productCode, price, stock },
    });

    res.status(201).json({
      id: prod.id,
      name: prod.title,
      title: prod.title,
      price: Number(prod.price),
      stock,
      code: prod.barcode || prod.product_code,
      productCode: prod.product_code,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Barcode or SKU already exists on another product' });
    }
    console.error('[MobileProducts] create error:', err.message);
    res.status(500).json({ message: 'Failed to create product' });
  } finally {
    client.release();
  }
};

const updateProduct = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_inventory')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const productId = parseInt(req.params.id, 10);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'Invalid product ID' });
  }

  const title = req.body?.title !== undefined || req.body?.name !== undefined
    ? String(req.body.title ?? req.body.name).trim()
    : undefined;
  const price = req.body?.price !== undefined ? Number(req.body.price) : undefined;
  const stock = req.body?.stock !== undefined ? parseInt(req.body.stock, 10) : undefined;
  const code = req.body?.code !== undefined ? String(req.body.code).trim().slice(0, 80) : undefined;
  const description = req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 2000) : undefined;

  if (price !== undefined && (!Number.isFinite(price) || price <= 0)) {
    return res.status(400).json({ message: 'Price must be greater than zero' });
  }
  if (stock !== undefined && (!Number.isInteger(stock) || stock < 0)) {
    return res.status(400).json({ message: 'Stock must be zero or positive' });
  }

  const businessId = getEffectiveBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existRes = await client.query(
      'SELECT id, title, price, discount_percent, product_code, barcode FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL',
      [productId, businessId]
    );
    if (!existRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Product not found' });
    }
    const current = existRes.rows[0];

    const newTitle = title !== undefined && title.length > 0 ? title : current.title;
    const newPrice = price !== undefined ? price : Number(current.price);
    const effPrice = Math.round(newPrice * (1 - Number(current.discount_percent || 0) / 100) * 100) / 100;

    await client.query(
      `UPDATE src_products
       SET title = $1,
           description = COALESCE($2, description),
           price = $3,
           effective_price = $4,
           barcode = COALESCE($5, barcode),
           updated_at = NOW()
       WHERE id = $6`,
      [newTitle, description !== undefined ? description : null, newPrice, effPrice, code !== undefined ? (code || null) : null, productId]
    );

    let updatedStock = stock;
    if (stock !== undefined) {
      const variantsRes = await client.query(
        'SELECT id, stock FROM src_product_variants WHERE product_id = $1 ORDER BY id ASC',
        [productId]
      );
      if (variantsRes.rows.length === 0) {
        await client.query(
          `INSERT INTO src_product_variants (product_id, size, stock, sku, barcode, selling_price, is_available)
           VALUES ($1, 'Free', $2, $3, $4, $5, $6)`,
          [productId, stock, `${current.product_code || productId}-FREE`, code || current.barcode || current.product_code, effPrice, stock > 0]
        );
      } else if (variantsRes.rows.length === 1) {
        await client.query(
          `UPDATE src_product_variants
           SET stock = $1, is_available = ($1 > 0), barcode = COALESCE($2, barcode), updated_at = NOW()
           WHERE id = $3`,
          [stock, code || null, variantsRes.rows[0].id]
        );
      } else {
        // Distribute delta across first variant while keeping remaining sizes intact
        const totalNow = variantsRes.rows.reduce((s, r) => s + Number(r.stock || 0), 0);
        const firstStock = Math.max(0, Number(variantsRes.rows[0].stock || 0) + (stock - totalNow));
        await client.query(
          'UPDATE src_product_variants SET stock = $1, is_available = ($1 > 0), updated_at = NOW() WHERE id = $2',
          [firstStock, variantsRes.rows[0].id]
        );
      }
    } else {
      const sumRes = await client.query('SELECT COALESCE(SUM(stock), 0)::int AS total FROM src_product_variants WHERE product_id = $1', [productId]);
      updatedStock = sumRes.rows[0]?.total || 0;
    }

    await client.query('COMMIT');
    try { await require('../services/cacheService').invalidate('products:*'); } catch (_) {}

    await writeMobileAudit(req.user.id, 'mobile_product_update', 'product', productId, { title: newTitle, price: newPrice, stock: updatedStock });
    await recordBusinessEvent({
      idempotencyKey: `product.updated:${productId}:${Date.now()}`,
      eventType: 'product.updated',
      source: 'mobile',
      title: 'Product Updated',
      message: `${newTitle} · ₹${formatCurrency(newPrice)} · Stock: ${updatedStock}`,
      entityType: 'product',
      entityId: String(productId),
      actorUserId: req.user.id,
      metadata: { price: newPrice, stock: updatedStock },
    });

    if (updatedStock <= 5) {
      await recordBusinessEvent({
        idempotencyKey: `inventory.low_stock:product:${productId}:${updatedStock}`,
        eventType: 'inventory.low_stock',
        source: 'mobile',
        title: 'Low Stock Alert',
        message: `${newTitle} (${current.product_code || productId}) has only ${updatedStock} units left`,
        entityType: 'product',
        entityId: String(productId),
        actorUserId: req.user.id,
        metadata: { stock: updatedStock },
      });
    }

    res.json({
      id: productId,
      name: newTitle,
      title: newTitle,
      price: newPrice,
      stock: updatedStock,
      code: code || current.barcode || current.product_code || '',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Duplicate barcode or SKU' });
    }
    console.error('[MobileProducts] update error:', err.message);
    res.status(500).json({ message: 'Failed to update product' });
  } finally {
    client.release();
  }
};

const uploadProductImage = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_inventory')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const productId = parseInt(req.params.id, 10);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'Invalid product ID' });
  }
  if (!req.file?.path) {
    return res.status(400).json({ message: 'Valid image file (JPG, PNG, WEBP up to 10 MB) is required' });
  }

  const businessId = getEffectiveBusinessId(req);
  try {
    const prodCheck = await pool.query('SELECT id, title FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL', [productId, businessId]);
    if (!prodCheck.rows.length) {
      return res.status(404).json({ message: 'Product not found' });
    }
    const existingImgs = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM src_product_images WHERE product_id = $1 AND is_primary = TRUE',
      [productId]
    );
    const makePrimary = (existingImgs.rows[0]?.cnt || 0) === 0;
    const inserted = await pool.query(
      `INSERT INTO src_product_images (product_id, image_url, is_primary, sort_order)
       VALUES ($1, $2, $3, 0)
       RETURNING id, image_url, is_primary`,
      [productId, req.file.path, makePrimary]
    );

    try { await require('../services/cacheService').invalidate('products:*'); } catch (_) {}

    await writeMobileAudit(req.user.id, 'mobile_product_image', 'product', productId, { imageUrl: req.file.path });
    await recordBusinessEvent({
      idempotencyKey: `product.image:${productId}:${inserted.rows[0].id}`,
      eventType: 'product.updated',
      source: 'mobile',
      title: 'Product Photo Uploaded',
      message: `New photo added to ${prodCheck.rows[0].title}`,
      entityType: 'product',
      entityId: String(productId),
      actorUserId: req.user.id,
      metadata: { imageUrl: req.file.path },
    });

    res.status(201).json({
      id: inserted.rows[0].id,
      imageUrl: inserted.rows[0].image_url,
      isPrimary: inserted.rows[0].is_primary,
    });
  } catch (err) {
    console.error('[MobileProducts] upload image error:', err.message);
    res.status(500).json({ message: 'Failed to save product image' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 6. INVOICES & CUSTOMERS
// ═══════════════════════════════════════════════════════════════════════════════

const getInvoices = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_finance', 'erp.manage_orders', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();
  const source = String(req.query.source || 'all').trim().toUpperCase();

  const businessId = getEffectiveBusinessId(req);
  try {
    const conditions = ['o.business_id = $1', 'o.invoice_number IS NOT NULL'];
    const values = [businessId];
    let idx = 2;

    if (source === 'POS') {
      conditions.push(`(UPPER(COALESCE(o.sales_channel, o.source, 'WEBSITE')) = 'POS' OR o.pos_sale_id IS NOT NULL)`);
    } else if (source === 'WEBSITE') {
      conditions.push(`UPPER(COALESCE(o.sales_channel, o.source, 'WEBSITE')) <> 'POS' AND o.pos_sale_id IS NULL`);
    }

    if (search) {
      conditions.push(`(
        o.invoice_number ILIKE $${idx}
        OR o.order_id ILIKE $${idx}
        OR o.full_name ILIKE $${idx}
        OR o.mobile ILIKE $${idx}
        OR COALESCE(s.bill_no, '') ILIKE $${idx}
      )`);
      values.push(`%${search}%`);
      idx++;
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM src_orders o LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id ${where}`,
      values
    );
    const total = countRes.rows[0]?.total || 0;

    values.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT o.id, o.invoice_number, o.order_id, o.full_name, o.mobile, o.total,
              o.status, o.payment_status, o.invoice_token, o.invoice_generated_at, o.created_at,
              CASE WHEN UPPER(COALESCE(o.sales_channel, o.source, 'WEBSITE')) = 'POS' OR o.pos_sale_id IS NOT NULL THEN 'POS' ELSE 'WEBSITE' END AS source,
              COALESCE((SELECT COUNT(*)::int FROM src_invoice_downloads d WHERE d.order_id = o.id), 0) AS downloads,
              (SELECT json_agg(dl ORDER BY dl.downloaded_at DESC) FROM (
                SELECT COALESCE(d.customer_name, u.name, 'Customer') AS customer,
                       d.download_type AS type,
                       d.channel,
                       d.downloaded_at
                FROM src_invoice_downloads d
                LEFT JOIN src_users u ON u.id = d.downloaded_by
                WHERE d.order_id = o.id
                ORDER BY d.downloaded_at DESC
                LIMIT 5
              ) dl) AS recent_downloads
       FROM src_orders o
       LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
       ${where}
       ORDER BY COALESCE(o.invoice_generated_at, o.created_at) DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      values
    );

    const invoices = rowsRes.rows.map((r) => ({
      id: r.invoice_number,
      dbOrderId: r.id,
      orderNumber: r.order_id,
      customer: r.full_name,
      phone: r.mobile,
      total: Number(r.total || 0),
      status: r.status,
      paymentStatus: r.payment_status,
      source: r.source,
      downloads: Number(r.downloads || 0),
      recentDownloads: r.recent_downloads || [],
      generatedAt: r.invoice_generated_at || r.created_at,
    }));

    res.json({
      invoices,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error('[MobileInvoices] error:', err.message);
    res.status(500).json({ message: 'Failed to load invoices' });
  }
};

const downloadInvoicePdf = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_finance', 'erp.manage_orders', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const key = String(req.params.id || '').trim();
  const businessId = getEffectiveBusinessId(req);
  try {
    const oRes = await pool.query(
      `SELECT id, invoice_number, order_id, full_name
       FROM src_orders
       WHERE business_id = $2 AND (id::text = $1 OR UPPER(invoice_number) = UPPER($1) OR UPPER(order_id) = UPPER($1) OR invoice_token = $1)
       LIMIT 1`,
      [key, businessId]
    );
    if (!oRes.rows.length) {
      return res.status(404).json({ message: 'Invoice not found' });
    }
    const order = oRes.rows[0];
    if (!order.invoice_number) {
      return res.status(400).json({ message: 'Invoice not yet generated for this order' });
    }

    const { doc, invoiceNumber } = await generateInvoicePDF(order.id);
    await pool.query(
      `INSERT INTO src_invoice_downloads (order_id, invoice_number, downloaded_by, download_type, customer_name, channel)
       VALUES ($1, $2, $3, 'admin', $4, 'mobile')`,
      [order.id, invoiceNumber, req.user.id, req.user.name]
    ).catch(() => {});

    await writeMobileAudit(req.user.id, 'mobile_invoice_download', 'invoice', order.id, { invoiceNumber });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice_${invoiceNumber}.pdf"`);
    doc.pipe(res);
    doc.end();
  } catch (err) {
    console.error('[MobileInvoices] pdf error:', err.message);
    res.status(500).json({ message: 'Failed to generate invoice PDF' });
  }
};

const getCustomers = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.manage_users', 'erp.manage_orders', 'erp.manage_finance', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const canViewSpend = hasAnyPerm(req.user, 'erp.manage_finance', 'erp.view_reports', 'erp.manage_users');
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();

  const businessId = getEffectiveBusinessId(req);
  try {
    const conditions = [`u.business_id = $1`, `u.role = 'user'`];
    const values = [businessId];
    let idx = 2;
    if (search) {
      conditions.push(`(u.name ILIKE $${idx} OR COALESCE(u.phone, '') ILIKE $${idx} OR u.email ILIKE $${idx})`);
      values.push(`%${search}%`);
      idx++;
    }
    const where = `WHERE ${conditions.join(' AND ')}`;

    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM src_users u ${where}`, values);
    const total = countRes.rows[0]?.total || 0;

    values.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT u.id, u.name, u.phone, u.email, u.is_banned, u.created_at,
              COUNT(DISTINCT o.id)::int AS orders,
              COALESCE(SUM(o.total) FILTER (WHERE o.payment_status = 'paid' AND o.status NOT IN ('cancelled', 'refunded')), 0) AS total_spend,
              MAX(o.created_at) AS last_order_at
       FROM src_users u
       LEFT JOIN src_orders o ON o.user_id = u.id
       ${where}
       GROUP BY u.id
       ORDER BY orders DESC, u.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      values
    );

    const customers = rowsRes.rows.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone || 'Not provided',
      email: c.email,
      orders: Number(c.orders || 0),
      totalSpend: canViewSpend ? Number(c.total_spend || 0) : null,
      status: c.is_banned ? 'Blocked' : 'Active',
      lastOrderAt: c.last_order_at,
      joinedAt: c.created_at,
    }));

    res.json({
      customers,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error('[MobileCustomers] error:', err.message);
    res.status(500).json({ message: 'Failed to load customers' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 7. UNIVERSAL SERVER-VERIFIED QR / BARCODE SCANNER
// Supports Shipping Labels, Packages, AWBs, Invoices, Orders, Product/Size Labels
// ═══════════════════════════════════════════════════════════════════════════════

function extractCodeCandidates(rawCode) {
  const candidates = [];
  const push = (val) => {
    const s = String(val || '').trim().replace(/^#/, '').trim();
    if (s && s.length <= 260 && !candidates.includes(s)) candidates.push(s);
  };

  const raw = String(rawCode || '').trim();
  if (!raw) return candidates;

  // 1. JSON QR payload support (including nested v2 full-detail QR-Only shipping payloads)
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw);
      for (const k of [
        'token', 'secure_package_token', 'secure_invoice_token', 'invoice_token',
        'label_code', 'package_code', 'awb_number', 'awb', 'tracking_number',
        'invoice_number', 'bill_no', 'order_id', 'code', 'barcode', 'sku', 'product_code',
      ]) {
        if (obj[k]) push(obj[k]);
      }
      if (obj.label?.code) push(obj.label.code);
      if (obj.order?.orderId) push(obj.order.orderId);
      if (obj.order?.invoiceNumber) push(obj.order.invoiceNumber);
      if (obj.shipping?.awb) push(obj.shipping.awb);
      if (obj.shipping?.shipmentId) push(obj.shipping.shipmentId);
      if (obj.package?.code) push(obj.package.code);
    } catch (_) {}
  }

  // 2. URL QR payload support (extract query params like ?token=... BEFORE path fallback)
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      for (const qp of ['token', 'code', 'q', 'awb', 'order', 'invoice', 'tracking', 'sku', 'barcode']) {
        const v = parsed.searchParams.get(qp);
        if (v) push(v);
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        push(segments[segments.length - 1]);
      }
      if (segments.length > 1) {
        push(segments[segments.length - 2]);
      }
    } catch (_) {}
  }

  // 3. Key=Value / multi-line label string
  const kvMatches = raw.match(/(?:INV|ORD|SR|PKG|SL|AWB|TRK)[-_:A-Z0-9]+/gi);
  if (kvMatches) {
    kvMatches.forEach(push);
  }

  push(raw);
  return candidates;
}

const scanAndVerify = async (req, res) => {
  if (!hasAnyPerm(req.user, 'mobile.scan', 'erp.manage_orders', 'erp.manage_inventory', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied' });
  }

  const rawCode = String(req.query.code || '').trim();
  const candidates = extractCodeCandidates(rawCode);
  if (!candidates.length) {
    return res.status(400).json({ message: 'Invalid or empty code' });
  }
  const primaryCode = candidates[0];
  const upperCandidates = candidates.map((c) => c.toUpperCase());

  try {
    // ── A. Check Shipping Labels / Packages / AWB Tracking Numbers ────────────
    const lblRes = await pool.query(
      `SELECT l.id AS label_id, l.label_code, l.preset_code, l.width_mm, l.height_mm, l.orientation,
              l.awb_number AS label_awb, l.courier_name AS label_courier, l.status AS label_status,
              l.print_count, l.last_printed_at, l.created_at AS label_created_at,
              l.secure_package_token, l.secure_invoice_token,
              p.id AS package_id, p.package_code, p.package_number, p.total_packages,
              p.weight_kg, p.length_cm, p.width_cm, p.height_cm, p.volumetric_weight,
              p.box_type, p.status AS package_status, p.packed_at, p.verified_at AS package_verified_at,
              s.id AS shipment_db_id, s.shipment_id, s.tracking_number, s.courier_name AS shipment_courier,
              s.courier_service, s.status AS shipment_status, s.shipment_stage,
              s.shipped_at, s.out_for_delivery_at, s.delivered_at, s.estimated_delivery_date,
              w.name AS warehouse_name, w.address AS warehouse_address,
              o.id AS db_order_id, o.order_id, o.invoice_number, o.invoice_token,
              o.full_name, o.mobile, o.email, o.address, o.landmark, o.city, o.state, o.pincode,
              o.subtotal, o.discount_amount, o.delivery_charge, o.total,
              o.status AS order_status, o.payment_status, o.payment_method, o.fulfilment_stage,
              COALESCE(o.sales_channel, o.source, 'WEBSITE') AS sales_channel,
              o.verification_status AS order_verification_status, o.created_at AS order_created_at
       FROM src_shipping_labels l
       LEFT JOIN src_shipment_packages p ON p.id = l.package_id
       LEFT JOIN src_shipments s ON s.id = COALESCE(l.shipment_id, p.shipment_id)
       LEFT JOIN src_warehouses w ON w.id = COALESCE(p.warehouse_id, s.warehouse_id)
       LEFT JOIN src_orders o ON o.id = COALESCE(l.order_id, p.order_id)
       WHERE l.secure_package_token = ANY($1::text[])
          OR l.secure_invoice_token = ANY($1::text[])
          OR UPPER(COALESCE(l.label_code, '')) = ANY($2::text[])
          OR UPPER(COALESCE(l.awb_number, '')) = ANY($2::text[])
          OR UPPER(COALESCE(p.package_code, '')) = ANY($2::text[])
          OR UPPER(COALESCE(s.tracking_number, '')) = ANY($2::text[])
          OR UPPER(COALESCE(s.shipment_id, '')) = ANY($2::text[])
       ORDER BY (l.status = 'void') ASC, l.id DESC
       LIMIT 1`,
      [candidates, upperCandidates]
    );

    let pkgFallbackRow = null;
    if (!lblRes.rows.length) {
      const pkgOnlyRes = await pool.query(
        `SELECT NULL::int AS label_id, NULL::varchar AS label_code, NULL::varchar AS preset_code,
                NULL::numeric AS width_mm, NULL::numeric AS height_mm, NULL::varchar AS orientation,
                s.tracking_number AS label_awb, s.courier_name AS label_courier, NULL::varchar AS label_status,
                0::int AS print_count, NULL::timestamptz AS last_printed_at, p.created_at AS label_created_at,
                p.id AS package_id, p.package_code, p.package_number, p.total_packages,
                p.weight_kg, p.length_cm, p.width_cm, p.height_cm, p.volumetric_weight,
                p.box_type, p.status AS package_status, p.packed_at, p.verified_at AS package_verified_at,
                s.id AS shipment_db_id, s.shipment_id, s.tracking_number, s.courier_name AS shipment_courier,
                s.courier_service, s.status AS shipment_status, s.shipment_stage,
                s.shipped_at, s.out_for_delivery_at, s.delivered_at, s.estimated_delivery_date,
                w.name AS warehouse_name, w.address AS warehouse_address,
                o.id AS db_order_id, o.order_id, o.invoice_number, o.invoice_token,
                o.full_name, o.mobile, o.email, o.address, o.landmark, o.city, o.state, o.pincode,
                o.subtotal, o.discount_amount, o.delivery_charge, o.total,
                o.status AS order_status, o.payment_status, o.payment_method, o.fulfilment_stage,
                COALESCE(o.sales_channel, o.source, 'WEBSITE') AS sales_channel,
                o.verification_status AS order_verification_status, o.created_at AS order_created_at
         FROM src_shipment_packages p
         FULL OUTER JOIN src_shipments s ON s.id = p.shipment_id
         LEFT JOIN src_warehouses w ON w.id = COALESCE(p.warehouse_id, s.warehouse_id)
         LEFT JOIN src_orders o ON o.id = COALESCE(p.order_id, s.order_id)
         WHERE UPPER(COALESCE(p.package_code, '')) = ANY($1::text[])
            OR UPPER(COALESCE(s.tracking_number, '')) = ANY($1::text[])
            OR UPPER(COALESCE(s.shipment_id, '')) = ANY($1::text[])
         ORDER BY p.id DESC NULLS LAST, s.id DESC NULLS LAST
         LIMIT 1`,
        [upperCandidates]
      );
      pkgFallbackRow = pkgOnlyRes.rows[0] || null;
    }

    const shipRow = lblRes.rows[0] || pkgFallbackRow;
    if (shipRow && shipRow.db_order_id) {
      const [itemsRes, stagesRes] = await Promise.all([
        shipRow.package_id
          ? pool.query(
              `SELECT pi.product_id, pi.variant_id, pi.title, pi.sku, pi.barcode, pi.color, pi.size,
                      pi.ordered_qty, pi.picked_qty, pi.packed_qty AS quantity,
                      COALESCE(oi.price, 0) AS unit_price, oi.image_url
               FROM src_shipment_package_items pi
               LEFT JOIN src_order_items oi ON oi.id = pi.order_item_id
               WHERE pi.package_id = $1 ORDER BY pi.id ASC`,
              [shipRow.package_id]
            )
          : pool.query(
              `SELECT oi.product_id, oi.variant_id, oi.title, oi.sku, oi.color, oi.color_hex, oi.size,
                      oi.quantity, oi.price AS unit_price, oi.image_url
               FROM src_order_items oi WHERE oi.order_id = $1 ORDER BY oi.id ASC`,
              [shipRow.db_order_id]
            ),
        pool.query(
          `SELECT stage, stage_at, courier, tracking_id, location, notes
           FROM src_fulfillment_stages WHERE order_id = $1 ORDER BY stage_at ASC`,
          [shipRow.order_id]
        ).catch(() => ({ rows: [] })),
      ]);

      let verificationState = 'genuine';
      if (shipRow.label_status === 'void' || shipRow.order_status === 'cancelled' || shipRow.shipment_status === 'cancelled') {
        verificationState = 'cancelled';
      } else if (shipRow.order_status === 'refunded' || shipRow.payment_status === 'refunded') {
        verificationState = 'refunded';
      }

      await writeMobileAudit(req.user.id, 'mobile_scan_shipping_label', 'shipping_label', shipRow.label_id || shipRow.db_order_id, {
        code: primaryCode,
        labelCode: shipRow.label_code,
        packageCode: shipRow.package_code,
        orderId: shipRow.order_id,
        verificationState,
      });

      const items = itemsRes.rows.map((it) => ({
        productId: it.product_id,
        variantId: it.variant_id,
        title: it.title,
        sku: it.sku || null,
        barcode: it.barcode || null,
        color: it.color || null,
        size: it.size || null,
        quantity: Number(it.quantity || 1),
        pickedQty: it.picked_qty != null ? Number(it.picked_qty) : null,
        unitPrice: Number(it.unit_price || 0),
        lineTotal: Number(it.unit_price || 0) * Number(it.quantity || 1),
        imageUrl: it.image_url || null,
      }));

      return res.json({
        valid: verificationState === 'genuine',
        verificationStatus: verificationState,
        type: 'shipping_label',
        data: {
          labelId: shipRow.label_id,
          labelCode: shipRow.label_code || shipRow.package_code || shipRow.shipment_id,
          orderNumber: shipRow.order_id,
          dbOrderId: shipRow.db_order_id,
          invoiceNumber: shipRow.invoice_number || null,
          awbNumber: shipRow.label_awb || shipRow.tracking_number || null,
          courierName: shipRow.label_courier || shipRow.shipment_courier || 'Unassigned',
          packageCode: shipRow.package_code || null,
          packageSlot: shipRow.package_number ? `${shipRow.package_number} of ${shipRow.total_packages || 1}` : null,
          weightKg: shipRow.weight_kg ? Number(shipRow.weight_kg) : null,
          dimensionsCm: shipRow.length_cm
            ? `${shipRow.length_cm} × ${shipRow.width_cm || '-'} × ${shipRow.height_cm || '-'} cm`
            : null,
          warehouse: shipRow.warehouse_name ? `${shipRow.warehouse_name}${shipRow.warehouse_address ? ` (${shipRow.warehouse_address})` : ''}` : null,
          preset: shipRow.preset_code || null,
          labelStatus: shipRow.label_status || shipRow.package_status || 'generated',
          printCount: Number(shipRow.print_count || 0),
          shipmentStatus: shipRow.shipment_status || shipRow.fulfilment_stage || shipRow.order_status,
          orderStatus: shipRow.order_status,
          paymentStatus: shipRow.payment_status,
          paymentMethod: String(shipRow.payment_method || 'N/A').toUpperCase(),
          total: Number(shipRow.total || 0),
          subtotal: Number(shipRow.subtotal || 0),
          discount: Number(shipRow.discount_amount || 0),
          deliveryCharge: Number(shipRow.delivery_charge || 0),
          customer: shipRow.full_name,
          phone: shipRow.mobile,
          email: shipRow.email,
          shippingAddress: [shipRow.address, shipRow.landmark, shipRow.city, shipRow.state, shipRow.pincode].filter(Boolean).join(', '),
          packedAt: shipRow.packed_at || null,
          shippedAt: shipRow.shipped_at || null,
          deliveredAt: shipRow.delivered_at || null,
          items,
          timeline: stagesRes.rows,
        },
      });
    }

    // ── B. Check Invoice (src_orders or src_pos_invoice_tokens / src_erp_sales) ──
    const invOrderRes = await pool.query(
      `SELECT o.id, o.order_id, o.invoice_number, o.invoice_token, o.full_name, o.mobile, o.email,
              o.address, o.landmark, o.city, o.state, o.pincode,
              o.subtotal, o.discount_amount, o.delivery_charge, o.total,
              o.status, o.payment_status, o.payment_method, o.fulfilment_stage,
              o.store_name, o.counter_name, o.billing_counter_address,
              o.tracking_id, o.courier_name,
              COALESCE(o.sales_channel, o.source, 'WEBSITE') AS sales_channel,
              o.invoice_generated_at, o.created_at,
              COALESCE((SELECT COUNT(*)::int FROM src_invoice_downloads d WHERE d.order_id = o.id), 0) AS downloads,
              (SELECT json_agg(dl ORDER BY dl.downloaded_at DESC) FROM (
                SELECT COALESCE(d.customer_name, u.name, 'Customer') AS customer, d.download_type AS type, d.downloaded_at
                FROM src_invoice_downloads d LEFT JOIN src_users u ON u.id = d.downloaded_by
                WHERE d.order_id = o.id ORDER BY d.downloaded_at DESC LIMIT 5
              ) dl) AS recent_downloads,
              (SELECT json_agg(json_build_object(
                'productId', oi.product_id, 'title', oi.title, 'size', oi.size, 'color', oi.color,
                'sku', oi.sku, 'quantity', oi.quantity, 'unitPrice', oi.price,
                'lineTotal', (oi.price * oi.quantity), 'imageUrl', oi.image_url
              ) ORDER BY oi.id) FROM src_order_items oi WHERE oi.order_id = o.id) AS items
       FROM src_orders o
       WHERE o.invoice_token = ANY($1::text[])
          OR UPPER(COALESCE(o.invoice_number, '')) = ANY($2::text[])
       LIMIT 1`,
      [candidates, upperCandidates]
    );

    if (invOrderRes.rows.length) {
      const inv = invOrderRes.rows[0];
      let verificationState = 'genuine';
      if (inv.status === 'cancelled') verificationState = 'cancelled';
      else if (inv.status === 'refunded' || inv.payment_status === 'refunded') verificationState = 'refunded';

      await writeMobileAudit(req.user.id, 'mobile_scan_invoice', 'invoice', inv.id, {
        code: primaryCode,
        invoiceNumber: inv.invoice_number,
        verificationState,
      });

      return res.json({
        valid: verificationState === 'genuine',
        verificationStatus: verificationState,
        type: 'invoice',
        data: {
          dbOrderId: inv.id,
          invoiceNumber: inv.invoice_number,
          orderNumber: inv.order_id,
          customer: inv.full_name,
          phone: inv.mobile,
          email: inv.email,
          shippingAddress: [inv.address, inv.landmark, inv.city, inv.state, inv.pincode].filter(Boolean).join(', '),
          storeName: inv.store_name || null,
          counterName: inv.counter_name || null,
          billingCounterAddress: inv.billing_counter_address || null,
          subtotal: Number(inv.subtotal || 0),
          discount: Number(inv.discount_amount || 0),
          deliveryCharge: Number(inv.delivery_charge || 0),
          total: Number(inv.total || 0),
          orderStatus: inv.status,
          fulfilmentStage: inv.fulfilment_stage || null,
          paymentStatus: inv.payment_status,
          paymentMethod: String(inv.payment_method || 'N/A').toUpperCase(),
          channel: String(inv.sales_channel || 'WEBSITE').toUpperCase(),
          trackingId: inv.tracking_id || null,
          courierName: inv.courier_name || null,
          downloads: Number(inv.downloads || 0),
          recentDownloads: inv.recent_downloads || [],
          issuedAt: inv.invoice_generated_at || inv.created_at,
          items: inv.items || [],
        },
      });
    }

    const tokenHashes = candidates.map(sha256);
    const erpInvRes = await pool.query(
      `SELECT s.id, s.bill_no, s.invoice_number, s.discount_amount, s.total, s.status, s.payment_status, s.payment_method,
              s.counter_name, s.billing_counter_address, s.created_at,
              c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
              (SELECT json_agg(json_build_object(
                'productId', NULL, 'title', i.title, 'sku', i.sku, 'size', i.size,
                'quantity', i.quantity, 'unitPrice', i.unit_price, 'discountAmount', i.discount_amount, 'lineTotal', i.line_total
              ) ORDER BY i.id) FROM src_erp_sale_items i WHERE i.sale_id = s.id) AS items
       FROM src_erp_sales s
       LEFT JOIN src_erp_customers c ON c.id = s.customer_id
       LEFT JOIN src_pos_invoice_tokens t ON t.sale_id = s.id AND t.revoked = FALSE
       WHERE t.token_hash = ANY($1::text[])
          OR UPPER(COALESCE(s.bill_no, '')) = ANY($2::text[])
          OR UPPER(COALESCE(s.invoice_number, '')) = ANY($2::text[])
       LIMIT 1`,
      [tokenHashes, upperCandidates]
    );

    if (erpInvRes.rows.length) {
      const s = erpInvRes.rows[0];
      let verificationState = 'genuine';
      if (s.status === 'void') verificationState = 'cancelled';
      else if (s.status === 'returned' || s.payment_status === 'refunded') verificationState = 'refunded';

      await writeMobileAudit(req.user.id, 'mobile_scan_pos_invoice', 'invoice', s.id, {
        code: primaryCode,
        billNo: s.bill_no,
        verificationState,
      });

      return res.json({
        valid: verificationState === 'genuine',
        verificationStatus: verificationState,
        type: 'invoice',
        data: {
          invoiceNumber: s.invoice_number || s.bill_no,
          orderNumber: s.bill_no,
          customer: s.customer_name || 'Walk-in Customer',
          phone: s.customer_phone || null,
          email: s.customer_email || null,
          counterName: s.counter_name || null,
          billingCounterAddress: s.billing_counter_address || null,
          discount: Number(s.discount_amount || 0),
          total: Number(s.total || 0),
          orderStatus: s.status,
          paymentStatus: s.payment_status,
          paymentMethod: String(s.payment_method || 'cash').toUpperCase(),
          channel: 'POS',
          issuedAt: s.created_at,
          items: s.items || [],
        },
      });
    }

    // ── C. Check Order (by order_id, tracking_token, tracking_id, or numeric DB id) ──
    const numericId = candidates.find((c) => /^[0-9]+$/.test(c));
    const ordRes = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.mobile, o.email,
              o.address, o.landmark, o.city, o.state, o.pincode,
              o.subtotal, o.discount_amount, o.delivery_charge, o.total,
              o.status, o.payment_status, o.payment_method, o.fulfilment_stage,
              o.tracking_id, o.courier_name,
              COALESCE(o.sales_channel, o.source, 'WEBSITE') AS sales_channel, o.invoice_number, o.created_at,
              (SELECT json_agg(json_build_object(
                'productId', oi.product_id, 'title', oi.title, 'size', oi.size, 'color', oi.color,
                'sku', oi.sku, 'quantity', oi.quantity, 'unitPrice', oi.price,
                'lineTotal', (oi.price * oi.quantity), 'imageUrl', oi.image_url
              ) ORDER BY oi.id) FROM src_order_items oi WHERE oi.order_id = o.id) AS items
       FROM src_orders o
       WHERE UPPER(o.order_id) = ANY($1::text[])
          OR o.tracking_token = ANY($2::text[])
          OR UPPER(COALESCE(o.tracking_id, '')) = ANY($1::text[])
          OR ($3::int IS NOT NULL AND o.id = $3::int)
       LIMIT 1`,
      [upperCandidates, candidates, numericId ? parseInt(numericId, 10) : null]
    );

    if (ordRes.rows.length) {
      const o = ordRes.rows[0];
      let verificationState = 'genuine';
      if (o.status === 'cancelled') verificationState = 'cancelled';
      else if (o.status === 'refunded' || o.payment_status === 'refunded') verificationState = 'refunded';

      await writeMobileAudit(req.user.id, 'mobile_scan_order', 'order', o.id, {
        code: primaryCode,
        orderId: o.order_id,
        verificationState,
      });

      return res.json({
        valid: verificationState === 'genuine',
        verificationStatus: verificationState,
        type: 'order',
        data: {
          dbOrderId: o.id,
          orderNumber: o.order_id,
          invoiceNumber: o.invoice_number || null,
          customer: o.full_name,
          phone: o.mobile,
          email: o.email,
          shippingAddress: [o.address, o.landmark, o.city, o.state, o.pincode].filter(Boolean).join(', '),
          subtotal: Number(o.subtotal || 0),
          discount: Number(o.discount_amount || 0),
          deliveryCharge: Number(o.delivery_charge || 0),
          total: Number(o.total || 0),
          orderStatus: o.status,
          fulfilmentStage: o.fulfilment_stage || null,
          paymentStatus: o.payment_status,
          paymentMethod: String(o.payment_method || 'N/A').toUpperCase(),
          channel: String(o.sales_channel || 'WEBSITE').toUpperCase(),
          trackingId: o.tracking_id || null,
          courierName: o.courier_name || null,
          createdAt: o.created_at,
          items: o.items || [],
        },
      });
    }

    // ── D. Check Product, Product Code or Size/Colour Variant Barcode/SKU ──────
    const varRes = await pool.query(
      `SELECT v.id AS variant_id, v.size, v.color, v.color_hex, v.sku, v.barcode,
              v.stock, v.reserved_stock, v.low_stock_threshold, v.mrp AS var_mrp, v.selling_price AS var_sell,
              v.discount_percent AS var_disc, v.extra_price, v.is_available,
              p.id AS product_id, p.title, p.description, p.product_code, p.price, p.mrp,
              p.discount_percent, p.effective_price, p.status, p.fabric, p.fit_type,
              p.primary_colour, p.size_system,
              c.name AS category_name,
              (SELECT img.image_url FROM src_product_images img WHERE img.product_id = p.id ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1) AS primary_image
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.deleted_at IS NULL
         AND (
           UPPER(COALESCE(v.barcode, '')) = ANY($1::text[])
           OR UPPER(COALESCE(v.sku, '')) = ANY($1::text[])
           OR UPPER(COALESCE(p.product_code, '')) = ANY($1::text[])
           OR UPPER(COALESCE(p.barcode, '')) = ANY($1::text[])
         )
       ORDER BY
         CASE
           WHEN UPPER(COALESCE(v.barcode, '')) = ANY($1::text[]) THEN 0
           WHEN UPPER(COALESCE(v.sku, '')) = ANY($1::text[]) THEN 1
           ELSE 2
         END,
         v.id ASC
       LIMIT 1`,
      [upperCandidates]
    );

    if (varRes.rows.length) {
      const v = varRes.rows[0];
      const pricing = resolveVariantPricing(
        { price: v.price, mrp: v.mrp, discount_percent: v.discount_percent },
        { mrp: v.var_mrp, selling_price: v.var_sell, discount_percent: v.var_disc, extra_price: v.extra_price }
      );
      const allVarsRes = await pool.query(
        `SELECT id, size, color, color_hex, sku, barcode, stock, reserved_stock, is_available, mrp, selling_price, discount_percent, extra_price
         FROM src_product_variants WHERE product_id = $1 ORDER BY sort_order ASC, id ASC`,
        [v.product_id]
      );
      const allVariants = allVarsRes.rows.map((av) => {
        const avp = resolveVariantPricing({ price: v.price, mrp: v.mrp, discount_percent: v.discount_percent }, av);
        return {
          variantId: av.id,
          size: av.size,
          color: av.color || v.primary_colour || null,
          colorHex: av.color_hex || null,
          sku: av.sku || null,
          barcode: av.barcode || v.product_code,
          stock: Number(av.stock || 0),
          reservedStock: Number(av.reserved_stock || 0),
          sellingPrice: avp.selling_price,
          mrp: avp.mrp,
          discountPercent: avp.discount_percent,
          available: av.is_available !== false && Number(av.stock || 0) > 0,
        };
      });

      const totalStock = allVariants.reduce((sum, x) => sum + Number(x.stock || 0), 0);

      await writeMobileAudit(req.user.id, 'mobile_scan_product', 'product', v.product_id, {
        code: primaryCode,
        sku: v.sku,
        productCode: v.product_code,
      });

      return res.json({
        valid: true,
        verificationStatus: 'genuine',
        type: 'product',
        data: {
          productId: v.product_id,
          variantId: v.variant_id,
          name: v.title,
          category: v.category_name || 'Apparel',
          productCode: v.product_code,
          sku: v.sku || null,
          barcode: v.barcode || v.product_code,
          size: v.size,
          color: v.color || v.primary_colour || null,
          sizeSystem: v.size_system || 'letter',
          fabric: v.fabric || null,
          fitType: v.fit_type || null,
          price: pricing.selling_price,
          sellingPrice: pricing.selling_price,
          mrp: pricing.mrp,
          discountPercent: pricing.discount_percent,
          stock: Number(v.stock || 0),
          reservedStock: Number(v.reserved_stock || 0),
          totalProductStock: totalStock,
          status: v.status,
          imageUrl: v.primary_image || null,
          description: v.description || null,
          variants: allVariants,
        },
      });
    }

    // Fallback: if QR itself contains embedded v2 full shipping payload (e.g., offline / QR-only payload)
    if (rawCode.startsWith('{') && rawCode.endsWith('}')) {
      try {
        const embedded = JSON.parse(rawCode);
        if (embedded && embedded.type === 'shipping_qr_full' && embedded.order) {
          return res.json({
            valid: true,
            verificationStatus: 'genuine',
            type: 'shipping_label',
            data: {
              labelCode: embedded.label?.code || 'QR-ONLY',
              orderNumber: embedded.order?.orderId,
              invoiceNumber: embedded.order?.invoiceNumber,
              awbNumber: embedded.shipping?.awb,
              courierName: embedded.shipping?.courier || 'Pending',
              packageCode: embedded.package?.code,
              packageSlot: embedded.package?.slot,
              weightKg: embedded.package?.weightKg,
              dimensionsCm: embedded.package?.dimensionsCm,
              warehouse: embedded.shipping?.warehouse,
              labelStatus: 'qr_embedded',
              shipmentStatus: embedded.order?.fulfilmentStage || embedded.order?.status || 'packed',
              orderStatus: embedded.order?.status,
              paymentStatus: embedded.payment?.status,
              paymentMethod: embedded.payment?.method,
              total: embedded.payment?.total,
              subtotal: embedded.payment?.subtotal,
              discount: embedded.payment?.discount,
              deliveryCharge: embedded.payment?.deliveryCharge,
              customer: embedded.customer?.name,
              phone: embedded.customer?.mobile,
              email: embedded.customer?.email,
              shippingAddress: [
                embedded.customer?.address,
                embedded.customer?.landmark,
                embedded.customer?.city,
                embedded.customer?.state,
                embedded.customer?.pincode,
              ].filter(Boolean).join(', '),
              items: (embedded.items || []).map((it) => ({
                title: it.title,
                sku: it.sku,
                barcode: it.barcode,
                color: it.color,
                size: it.size,
                quantity: it.qty || 1,
                unitPrice: it.price || 0,
                lineTotal: Number(it.price || 0) * Number(it.qty || 1),
              })),
              timeline: [],
            },
          });
        }
      } catch (_) {}
    }

    // ── E. Check Centralized Employee ID Card (QR verify token, URL, card_number, Code-128 barcode) ──
    try {
      const { performAuthoritativeVerification } = require('./idCardController');
      const idOut = await performAuthoritativeVerification({
        rawInput: rawCode,
        scanMethod: rawCode.includes('/verify/') || rawCode.length > 20 ? 'qr' : 'barcode',
        sourcePlatform: 'android_app',
        req,
      });
      if (idOut?.payload?.found) {
        return res.json({
          valid: idOut.payload.valid,
          verificationStatus: idOut.payload.verification_result,
          indicatorColor: idOut.payload.indicator_color,
          statusLabel: idOut.payload.status_label,
          type: 'id_card',
          data: {
            ...idOut.payload.card,
            employee: idOut.payload.employee,
            verificationRef: idOut.payload.verification_ref,
            verifiedAt: idOut.payload.verified_at,
            message: idOut.payload.message,
          },
        });
      }
    } catch (idErr) {
      console.warn('[MobileScan] ID card lookup warning:', idErr.message);
    }

    await writeMobileAudit(req.user.id, 'mobile_scan_not_found', 'scan', null, { code: primaryCode });
    return res.json({
      valid: false,
      verificationStatus: 'not_found',
      type: 'unknown',
      data: { scannedCode: rawCode },
    });
  } catch (err) {
    console.error('[MobileScan] error:', err.message);
    res.status(500).json({ message: 'Verification failed' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8. MOBILE SELF-UPDATES, PUSH DIAGNOSTICS, POS BRIDGE & PORTALS SUMMARY
// ═══════════════════════════════════════════════════════════════════════════════

const getNotificationStatus = async (req, res) => {
  try {
    const [devRes, evtRes] = await Promise.all([
      pool.query(
        'SELECT COUNT(*)::int AS active_devices, MAX(last_seen_at) AS last_seen FROM src_fcm_devices WHERE user_id = $1 AND is_active = TRUE',
        [req.user.id]
      ),
      pool.query('SELECT COUNT(*)::int AS total_events, MAX(id)::int AS latest_event_id FROM src_business_events'),
    ]);
    const fcmReady = isFcmConfigured();
    res.json({
      fcmConfigured: fcmReady,
      activeDevicesForUser: devRes.rows[0]?.active_devices || 0,
      lastDeviceSeenAt: devRes.rows[0]?.last_seen || null,
      totalEvents: evtRes.rows[0]?.total_events || 0,
      latestEventId: evtRes.rows[0]?.latest_event_id || 0,
      channelId: 'srk_alerts',
      sound: 'chime',
      setupHint: fcmReady
        ? 'Firebase Push active for closed/background alerts.'
        : 'Server FIREBASE_SERVICE_ACCOUNT_JSON is not set yet. Closed-app FCM alerts require FIREBASE_SERVICE_ACCOUNT_JSON on backend and google-services.json in APK.',
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to inspect notification status' });
  }
};

const getLatestMobileRelease = async (req, res) => {
  const currentCode = parseInt(req.query.currentCode || '0', 10) || 0;
  try {
    const relRes = await pool.query(
      `SELECT id, version_name, version_code, release_number, github_tag, apk_url, sha256_checksum, file_size_bytes, release_notes, is_mandatory, created_at
       FROM src_mobile_app_releases
       WHERE is_active = TRUE
       ORDER BY version_code DESC, id DESC
       LIMIT 1`
    );
    let release = relRes.rows[0] || null;

    if (!release) {
      // Fallback: check GitHub releases matching mobile-v*
      try {
        const axios = require('axios');
        const gh = await axios.get(
          'https://api.github.com/repos/shriramclothings-blip/shri-ram-clothing-2.0.1/releases?per_page=10',
          { timeout: 6000, headers: { 'User-Agent': 'ShriRamClothings-Backend' } }
        );
        const mobileRel = (gh.data || []).find((r) => String(r.tag_name || '').startsWith('mobile-v'));
        const apkAsset = mobileRel?.assets?.find((a) => String(a.name || '').endsWith('.apk'));
        if (mobileRel && apkAsset) {
          const codeMatch = String(mobileRel.tag_name).match(/(\d+)$/);
          release = {
            version_name: mobileRel.tag_name.replace(/^mobile-v/, ''),
            version_code: codeMatch ? parseInt(codeMatch[1], 10) : 2,
            release_number: mobileRel.tag_name,
            github_tag: mobileRel.tag_name,
            apk_url: apkAsset.browser_download_url,
            file_size_bytes: apkAsset.size,
            release_notes: mobileRel.body || 'Latest Shri Ram Clothing Admin release',
            is_mandatory: false,
            created_at: mobileRel.published_at,
          };
        }
      } catch (_) {}
    }

    if (!release) {
      return res.json({ updateAvailable: false, latest: null });
    }

    res.json({
      updateAvailable: Number(release.version_code) > currentCode,
      latest: {
        versionName: release.version_name,
        versionCode: Number(release.version_code),
        releaseNumber: release.release_number,
        tag: release.github_tag,
        apkUrl: release.apk_url,
        sha256: release.sha256_checksum || null,
        fileSizeBytes: Number(release.file_size_bytes || 0),
        releaseNotes: release.release_notes || '',
        isMandatory: Boolean(release.is_mandatory),
        publishedAt: release.created_at,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to check latest release' });
  }
};

const getMobileReleaseHistory = async (_req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, version_name, version_code, release_number, github_tag, apk_url, file_size_bytes, release_notes, is_mandatory, created_at
       FROM src_mobile_app_releases
       WHERE is_active = TRUE
       ORDER BY version_code DESC, id DESC
       LIMIT 20`
    );
    res.json({ releases: r.rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load release history' });
  }
};

const ciPublishMobileRelease = async (req, res) => {
  const providedSecret = String(req.headers['x-mobile-release-secret'] || req.headers['x-pos-release-secret'] || '').trim();
  const allowedSecrets = [
    process.env.MOBILE_RELEASE_WEBHOOK_SECRET,
    process.env.POS_RELEASE_WEBHOOK_SECRET,
    process.env.ADMIN_SECRET_KEY,
  ].filter(Boolean);

  if (!allowedSecrets.length || !allowedSecrets.includes(providedSecret)) {
    return res.status(403).json({ message: 'Unauthorized release webhook' });
  }

  const {
    version_name,
    version_code,
    release_number,
    github_tag,
    commit_sha,
    apk_url,
    sha256_checksum,
    file_size_bytes,
    release_notes,
    is_mandatory,
  } = req.body || {};

  if (!version_name || !version_code || !apk_url) {
    return res.status(400).json({ message: 'version_name, version_code, and apk_url are required' });
  }

  try {
    const relNo = String(release_number || `SRC-MOB-${String(version_code).padStart(4, '0')}`);
    const inserted = await pool.query(
      `INSERT INTO src_mobile_app_releases
         (version_name, version_code, release_number, github_tag, commit_sha, apk_url, sha256_checksum, file_size_bytes, release_notes, is_mandatory)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (release_number) DO UPDATE
         SET version_name = EXCLUDED.version_name,
             version_code = EXCLUDED.version_code,
             apk_url = EXCLUDED.apk_url,
             sha256_checksum = EXCLUDED.sha256_checksum,
             file_size_bytes = EXCLUDED.file_size_bytes,
             release_notes = EXCLUDED.release_notes,
             is_active = TRUE
       RETURNING *`,
      [
        String(version_name),
        parseInt(version_code, 10),
        relNo,
        github_tag || null,
        commit_sha || null,
        String(apk_url),
        sha256_checksum || null,
        Number(file_size_bytes || 0),
        release_notes || null,
        Boolean(is_mandatory),
      ]
    );

    await recordBusinessEvent({
      idempotencyKey: `mobile.release:${relNo}`,
      eventType: 'system.app_update',
      source: 'system',
      title: `App Update Available — v${version_name}`,
      message: `New Shri Ram Clothing's Admin APK (${relNo}) is ready to install.`,
      entityType: 'app_release',
      entityId: relNo,
      metadata: { versionName: version_name, versionCode: parseInt(version_code, 10), apkUrl: apk_url },
    });

    res.status(201).json({ release: inserted.rows[0] });
  } catch (err) {
    console.error('[MobileRelease] publish error:', err.message);
    res.status(500).json({ message: 'Failed to publish mobile release' });
  }
};

const getPortalsSummary = async (req, res) => {
  const businessId = getEffectiveBusinessId(req);
  try {
    const [shipRes, suppRes, waRes, infRes, retRes, emailRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE fulfilment_stage IN ('pending','verified','picking','packing','packed') OR status IN ('pending','confirmed','processing'))::int AS pending_action,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'dispatched' OR status = 'shipped')::int AS in_transit
        FROM src_orders WHERE business_id = $1 AND COALESCE(sales_channel, source, 'WEBSITE') <> 'POS'
      `, [businessId]).catch(() => ({ rows: [{ total: 0, pending_action: 0, in_transit: 0 }] })),
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status IN ('open','pending','in_progress'))::int AS open_tickets
        FROM src_queries
      `).catch(() => ({ rows: [{ total: 0, open_tickets: 0 }] })),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'connected')::int AS connected_instances,
          (SELECT COUNT(*)::int FROM wa_message_logs WHERE created_at >= NOW() - INTERVAL '24 hours') AS messages_24h
        FROM wa_instances
      `).catch(() => ({ rows: [{ connected_instances: 0, messages_24h: 0 }] })),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE deleted_at IS NULL)::int AS total_influencers,
          COALESCE(SUM(total_commission) FILTER (WHERE deleted_at IS NULL), 0) AS total_commission
        FROM src_inf_profiles
      `).catch(() => ({ rows: [{ total_influencers: 0, total_commission: 0 }] })),
      pool.query(`SELECT COUNT(*)::int AS total_returns FROM src_erp_returns`).catch(() => ({ rows: [{ total_returns: 0 }] })),
      pool.query(`SELECT COUNT(*)::int AS sent_24h FROM src_email_logs WHERE created_at >= NOW() - INTERVAL '24 hours'`).catch(() => ({ rows: [{ sent_24h: 0 }] })),
    ]);

    res.json({
      shipments: shipRes.rows[0],
      support: suppRes.rows[0],
      whatsapp: waRes.rows[0],
      influencers: infRes.rows[0],
      returns: retRes.rows[0],
      email: emailRes.rows[0],
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load portals summary' });
  }
};

// POS Bridge Adapters (reuses canonical Desktop POS engine cleanly via JWT)
const mobilePosCatalog = (req, res) => posDesktopCtrl.getCatalog(req, res);
const mobilePosLookup = (req, res) => posDesktopCtrl.lookupByCode(req, res);
const mobilePosCheckout = (req, res) => {
  if (!hasAnyPerm(req.user, 'pos.sales_billing', 'erp.manage_pos', 'erp.manage_orders')) {
    return res.status(403).json({ message: 'Permission denied for POS billing' });
  }
  return posDesktopCtrl.checkoutSale(req, res);
};
const mobilePosCreateCustomer = (req, res) => posDesktopCtrl.createCustomer(req, res);
const mobilePosLookupReturn = (req, res) => posDesktopCtrl.lookupReturnOrder(req, res);
const mobilePosCreateReturn = (req, res) => {
  if (!hasAnyPerm(req.user, 'pos.refunds', 'erp.manage_orders', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied for returns' });
  }
  return posDesktopCtrl.processReturn(req, res);
};
const mobilePosSendWhatsapp = (req, res) => posDesktopCtrl.sendInvoiceWhatsapp(req, res);
const mobilePosSendEmail = (req, res) => posDesktopCtrl.sendInvoiceEmail(req, res);

// Held bills (using src_erp_pos_holds directly via existing table)
const mobilePosListHolds = async (req, res) => {
  try {
    const bizId = getEffectiveBusinessId(req);
    const r = await pool.query(
      `SELECT id, hold_code, customer_name, cart_payload, total, held_at
       FROM src_erp_pos_holds
       WHERE business_id = $1 AND resumed_at IS NULL
       ORDER BY held_at DESC LIMIT 30`,
      [bizId]
    );
    res.json({ holds: r.rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load held bills' });
  }
};

const mobilePosCreateHold = async (req, res) => {
  const { customer_name = 'Walk-in Customer', items = [], total = 0 } = req.body || {};
  if (!Array.isArray(items) || !items.length) {
    return res.status(400).json({ message: 'Cannot hold an empty cart' });
  }
  try {
    const bizId = getEffectiveBusinessId(req);
    const holdCode = `HOLD-${Date.now().toString().slice(-6)}`;
    const r = await pool.query(
      `INSERT INTO src_erp_pos_holds (business_id, store_id, hold_code, customer_name, cart_payload, total, held_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [bizId, req.user?.store_id || null, holdCode, String(customer_name).slice(0, 180), JSON.stringify(items), Number(total || 0), req.user.id]
    );
    res.status(201).json({ hold: r.rows[0] });
  } catch (err) {
    res.status(500).json({ message: 'Failed to hold bill' });
  }
};

const mobilePosDeleteHold = async (req, res) => {
  try {
    await pool.query('UPDATE src_erp_pos_holds SET resumed_at = NOW() WHERE id = $1', [req.params.id]);
    res.json({ removed: true });
  } catch (err) {
    res.status(500).json({ message: 'Failed to remove held bill' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 9. AUDIT LOGS (Owner Only)
// ═══════════════════════════════════════════════════════════════════════════════

const getAuditLogs = async (req, res) => {
  if (!hasAnyPerm(req.user, 'erp.view_audit_logs')) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
  const offset = (page - 1) * limit;

  try {
    const countRes = await pool.query('SELECT COUNT(*)::int AS total FROM src_activity_logs');
    const total = countRes.rows[0]?.total || 0;
    const rowsRes = await pool.query(
      `SELECT l.id, l.action, l.target_type, l.target_id, l.details, l.created_at,
              u.name AS actor_name, u.role AS actor_role
       FROM src_activity_logs l
       LEFT JOIN src_users u ON u.id = l.admin_id
       ORDER BY l.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    res.json({
      logs: rowsRes.rows,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load audit logs' });
  }
};

module.exports = {
  login,
  refreshSession,
  logout,
  getMe,
  registerDevice,
  getEvents,
  sendTestNotification,
  getNotificationStatus,
  getLatestMobileRelease,
  getMobileReleaseHistory,
  ciPublishMobileRelease,
  getPortalsSummary,
  mobilePosCatalog,
  mobilePosLookup,
  mobilePosCheckout,
  mobilePosCreateCustomer,
  mobilePosLookupReturn,
  mobilePosCreateReturn,
  mobilePosSendWhatsapp,
  mobilePosSendEmail,
  mobilePosListHolds,
  mobilePosCreateHold,
  mobilePosDeleteHold,
  getStats,
  getOrders,
  updateOrderStatus,
  getProducts,
  createProduct,
  updateProduct,
  uploadProductImage,
  getInvoices,
  downloadInvoicePdf,
  getCustomers,
  scanAndVerify,
  getAuditLogs,
};

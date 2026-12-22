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
      `),
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM src_orders WHERE status <> 'cancelled') AS all_orders,
          (SELECT COALESCE(SUM(total), 0) FROM src_orders WHERE payment_status = 'paid' AND status NOT IN ('cancelled', 'refunded')) AS all_orders_sales,
          (SELECT COALESCE(SUM(total), 0) FROM src_erp_sales WHERE order_id IS NULL AND payment_status = 'paid' AND status = 'completed') AS standalone_pos_sales,
          (SELECT COUNT(*)::int FROM src_erp_sales WHERE order_id IS NULL AND status = 'completed') AS standalone_pos_count,
          (SELECT COUNT(*)::int FROM src_users WHERE role = 'user' AND is_banned = FALSE) AS total_customers
      `),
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
          (SELECT COUNT(*)::int FROM src_users WHERE role = 'user' AND created_at >= NOW() - ($1::int * INTERVAL '1 day')) AS cur_cust,
          (SELECT COUNT(*)::int FROM src_users WHERE role = 'user' AND created_at >= NOW() - ($1::int * 2 * INTERVAL '1 day') AND created_at < NOW() - ($1::int * INTERVAL '1 day')) AS prev_cust,
          (SELECT COUNT(*)::int FROM src_products WHERE deleted_at IS NULL AND created_at >= NOW() - ($1::int * INTERVAL '1 day')) AS cur_prod,
          (SELECT COUNT(*)::int FROM src_products WHERE deleted_at IS NULL AND created_at >= NOW() - ($1::int * 2 * INTERVAL '1 day') AND created_at < NOW() - ($1::int * INTERVAL '1 day')) AS prev_prod
        FROM src_orders
      `, [days]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM src_products WHERE deleted_at IS NULL`),
      pool.query(`
        SELECT COUNT(DISTINCT p.id)::int AS cnt
        FROM src_products p
        JOIN src_product_variants v ON v.product_id = p.id
        WHERE p.deleted_at IS NULL
          AND COALESCE(v.stock, 0) <= COALESCE(v.low_stock_threshold, 5)
      `),
      pool.query(`
        SELECT o.id, o.order_id, o.full_name, o.total, o.status, o.payment_status,
               COALESCE(o.sales_channel, o.source, 'WEBSITE') AS channel,
               o.created_at,
               (SELECT oi.image_url FROM src_order_items oi WHERE oi.order_id = o.id AND oi.image_url IS NOT NULL ORDER BY oi.id ASC LIMIT 1) AS thumb_url,
               (SELECT oi.title FROM src_order_items oi WHERE oi.order_id = o.id ORDER BY oi.id ASC LIMIT 1) AS first_item
        FROM src_orders o
        ORDER BY o.created_at DESC
        LIMIT 5
      `),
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
              WHERE (o.created_at AT TIME ZONE 'Asia/Kolkata')::date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int - 1)
              GROUP BY 1
            ),
            standalone_erp AS (
              SELECT
                (s.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                COALESCE(SUM(s.total) FILTER (WHERE s.payment_status = 'paid' AND s.status = 'completed'), 0) AS pos_rev,
                COUNT(*) FILTER (WHERE s.status = 'completed')::int AS pos_cnt
              FROM src_erp_sales s
              WHERE s.order_id IS NULL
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
          `, [days])
        : Promise.resolve({ rows: [] }),
    ]);

    const standaloneTodayRes = await pool.query(`
      SELECT
        COALESCE(SUM(total) FILTER (WHERE payment_status = 'paid' AND status = 'completed'), 0) AS rev,
        COUNT(*) FILTER (WHERE status = 'completed')::int AS cnt
      FROM src_erp_sales
      WHERE order_id IS NULL
        AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
    `);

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

  try {
    const conditions = [];
    const values = [];
    let idx = 1;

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

  try {
    const existingRes = await pool.query(
      `SELECT id, order_id, user_id, full_name, total, status, payment_status
       FROM src_orders
       WHERE id::text = $1 OR UPPER(order_id) = UPPER($1)
       LIMIT 1`,
      [rawId]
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

  try {
    const conditions = ['p.deleted_at IS NULL'];
    const values = [];
    let idx = 1;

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
      `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.effective_price,
              p.product_code, p.barcode, p.status, p.website_visible, p.created_at,
              c.name AS category_name,
              COALESCE((SELECT SUM(v.stock)::int FROM src_product_variants v WHERE v.product_id = p.id), 0) AS total_stock,
              (SELECT img.image_url FROM src_product_images img WHERE img.product_id = p.id ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1) AS primary_image,
              (SELECT v.barcode FROM src_product_variants v WHERE v.product_id = p.id AND v.barcode IS NOT NULL LIMIT 1) AS first_variant_barcode,
              (SELECT json_agg(json_build_object(
                'id', v.id, 'size', v.size, 'color', v.color, 'stock', v.stock, 'sku', v.sku, 'barcode', v.barcode
              ) ORDER BY v.id) FROM src_product_variants v WHERE v.product_id = p.id) AS variants
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       ${where}
       ORDER BY p.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      values
    );

    const products = rowsRes.rows.map((p) => ({
      id: p.id,
      name: p.title,
      title: p.title,
      description: p.description || '',
      price: Number(p.effective_price || p.price || 0),
      basePrice: Number(p.price || 0),
      discountPercent: Number(p.discount_percent || 0),
      stock: Number(p.total_stock || 0),
      code: p.barcode || p.first_variant_barcode || p.product_code || '',
      productCode: p.product_code || '',
      barcode: p.barcode || p.first_variant_barcode || '',
      category: p.category_name || 'Uncategorized',
      status: p.status,
      websiteVisible: p.website_visible !== false,
      imageUrl: p.primary_image || null,
      variants: p.variants || [],
    }));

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

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const productCode = await generateUniqueProductCode(client);
    const prodRes = await client.query(
      `INSERT INTO src_products
         (title, description, price, effective_price, seller_id, status, website_visible, product_code, barcode, created_from_channel)
       VALUES ($1, $2, $3, $3, $4, 'approved', TRUE, $5, $6, 'mobile')
       RETURNING id, title, price, product_code, barcode, status`,
      [title, description, price, req.user.id, productCode, code]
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

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existRes = await client.query(
      'SELECT id, title, price, discount_percent, product_code, barcode FROM src_products WHERE id = $1 AND deleted_at IS NULL',
      [productId]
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

  try {
    const prodCheck = await pool.query('SELECT id, title FROM src_products WHERE id = $1 AND deleted_at IS NULL', [productId]);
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

  try {
    const conditions = ['o.invoice_number IS NOT NULL'];
    const values = [];
    let idx = 1;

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
  try {
    const oRes = await pool.query(
      `SELECT id, invoice_number, order_id, full_name
       FROM src_orders
       WHERE id::text = $1 OR UPPER(invoice_number) = UPPER($1) OR UPPER(order_id) = UPPER($1) OR invoice_token = $1
       LIMIT 1`,
      [key]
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

  try {
    const conditions = [`u.role = 'user'`];
    const values = [];
    let idx = 1;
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
// 7. SERVER-VERIFIED QR / BARCODE SCANNER (Invoices, Orders, Products)
// ═══════════════════════════════════════════════════════════════════════════════

function extractCodeToken(rawCode) {
  let clean = String(rawCode || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 0) clean = segments[segments.length - 1];
    } catch (_) {}
  }
  return clean.replace(/^#/, '').trim();
}

const scanAndVerify = async (req, res) => {
  if (!hasAnyPerm(req.user, 'mobile.scan', 'erp.manage_orders', 'erp.manage_inventory', 'erp.manage_pos')) {
    return res.status(403).json({ message: 'Permission denied' });
  }

  const rawCode = String(req.query.code || '').trim();
  const code = extractCodeToken(rawCode);
  if (!code || code.length > 260) {
    return res.status(400).json({ message: 'Invalid or empty code' });
  }

  try {
    // 1. Check Invoice (src_orders or src_pos_invoice_tokens / src_erp_sales)
    const invOrderRes = await pool.query(
      `SELECT o.id, o.order_id, o.invoice_number, o.invoice_token, o.full_name, o.mobile,
              o.total, o.status, o.payment_status, o.payment_method,
              COALESCE(o.sales_channel, o.source, 'WEBSITE') AS sales_channel,
              o.invoice_generated_at, o.created_at,
              COALESCE((SELECT COUNT(*)::int FROM src_invoice_downloads d WHERE d.order_id = o.id), 0) AS downloads
       FROM src_orders o
       WHERE o.invoice_token = $1
          OR UPPER(COALESCE(o.invoice_number, '')) = UPPER($1)
       LIMIT 1`,
      [code]
    );

    if (invOrderRes.rows.length) {
      const inv = invOrderRes.rows[0];
      let verificationState = 'genuine';
      if (inv.status === 'cancelled') verificationState = 'cancelled';
      else if (inv.status === 'refunded' || inv.payment_status === 'refunded') verificationState = 'refunded';

      await writeMobileAudit(req.user.id, 'mobile_scan_invoice', 'invoice', inv.id, {
        code,
        invoiceNumber: inv.invoice_number,
        verificationState,
      });

      return res.json({
        valid: verificationState === 'genuine',
        verificationStatus: verificationState,
        type: 'invoice',
        data: {
          invoiceNumber: inv.invoice_number,
          orderNumber: inv.order_id,
          customer: inv.full_name,
          phone: inv.mobile,
          total: Number(inv.total || 0),
          orderStatus: inv.status,
          paymentStatus: inv.payment_status,
          paymentMethod: inv.payment_method || 'N/A',
          channel: String(inv.sales_channel || 'WEBSITE').toUpperCase(),
          downloads: Number(inv.downloads || 0),
          issuedAt: inv.invoice_generated_at || inv.created_at,
        },
      });
    }

    const erpInvRes = await pool.query(
      `SELECT s.id, s.bill_no, s.invoice_number, s.total, s.status, s.payment_status, s.payment_method, s.created_at,
              c.name AS customer_name, c.phone AS customer_phone
       FROM src_erp_sales s
       LEFT JOIN src_erp_customers c ON c.id = s.customer_id
       LEFT JOIN src_pos_invoice_tokens t ON t.sale_id = s.id AND t.revoked = FALSE
       WHERE t.token_hash = $1
          OR UPPER(COALESCE(s.bill_no, '')) = UPPER($2)
          OR UPPER(COALESCE(s.invoice_number, '')) = UPPER($2)
       LIMIT 1`,
      [sha256(code), code]
    );

    if (erpInvRes.rows.length) {
      const s = erpInvRes.rows[0];
      let verificationState = 'genuine';
      if (s.status === 'void') verificationState = 'cancelled';
      else if (s.status === 'returned' || s.payment_status === 'refunded') verificationState = 'refunded';

      await writeMobileAudit(req.user.id, 'mobile_scan_pos_invoice', 'invoice', s.id, {
        code,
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
          total: Number(s.total || 0),
          orderStatus: s.status,
          paymentStatus: s.payment_status,
          paymentMethod: s.payment_method || 'cash',
          channel: 'POS',
          issuedAt: s.created_at,
        },
      });
    }

    // 2. Check Order (by order_id, tracking_token, or numeric DB id)
    const ordRes = await pool.query(
      `SELECT id, order_id, full_name, mobile, total, status, payment_status, payment_method,
              COALESCE(sales_channel, source, 'WEBSITE') AS sales_channel, invoice_number, created_at
       FROM src_orders
       WHERE UPPER(order_id) = UPPER($1)
          OR tracking_token = $1
          OR ($1 ~ '^[0-9]+$' AND id = $1::int)
       LIMIT 1`,
      [code]
    );

    if (ordRes.rows.length) {
      const o = ordRes.rows[0];
      let verificationState = 'genuine';
      if (o.status === 'cancelled') verificationState = 'cancelled';
      else if (o.status === 'refunded' || o.payment_status === 'refunded') verificationState = 'refunded';

      await writeMobileAudit(req.user.id, 'mobile_scan_order', 'order', o.id, {
        code,
        orderId: o.order_id,
        verificationState,
      });

      return res.json({
        valid: verificationState === 'genuine',
        verificationStatus: verificationState,
        type: 'order',
        data: {
          orderNumber: o.order_id,
          invoiceNumber: o.invoice_number || null,
          customer: o.full_name,
          phone: o.mobile,
          total: Number(o.total || 0),
          orderStatus: o.status,
          paymentStatus: o.payment_status,
          paymentMethod: o.payment_method || 'N/A',
          channel: String(o.sales_channel || 'WEBSITE').toUpperCase(),
          createdAt: o.created_at,
        },
      });
    }

    // 3. Check Product or Variant (barcode, sku, product_code)
    const varRes = await pool.query(
      `SELECT v.id AS variant_id, v.size, v.color, v.sku, v.barcode, v.stock, v.selling_price,
              p.id AS product_id, p.title, p.product_code, p.price, p.effective_price, p.status
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE p.deleted_at IS NULL
         AND (
           UPPER(COALESCE(v.barcode, '')) = UPPER($1)
           OR UPPER(COALESCE(v.sku, '')) = UPPER($1)
           OR UPPER(COALESCE(p.product_code, '')) = UPPER($1)
           OR UPPER(COALESCE(p.barcode, '')) = UPPER($1)
         )
       ORDER BY CASE WHEN UPPER(COALESCE(v.barcode, '')) = UPPER($1) THEN 0 ELSE 1 END
       LIMIT 1`,
      [code]
    );

    if (varRes.rows.length) {
      const v = varRes.rows[0];
      await writeMobileAudit(req.user.id, 'mobile_scan_product', 'product', v.product_id, {
        code,
        sku: v.sku,
        productCode: v.product_code,
      });

      return res.json({
        valid: true,
        verificationStatus: 'genuine',
        type: 'product',
        data: {
          productId: v.product_id,
          name: v.title,
          productCode: v.product_code,
          sku: v.sku || null,
          barcode: v.barcode || v.product_code,
          size: v.size,
          color: v.color || null,
          price: Number(v.selling_price || v.effective_price || v.price || 0),
          stock: Number(v.stock || 0),
          status: v.status,
        },
      });
    }

    await writeMobileAudit(req.user.id, 'mobile_scan_not_found', 'scan', null, { code });
    return res.json({
      valid: false,
      verificationStatus: 'not_found',
      type: 'unknown',
      data: { scannedCode: code },
    });
  } catch (err) {
    console.error('[MobileScan] error:', err.message);
    res.status(500).json({ message: 'Verification failed' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8. AUDIT LOGS (Owner Only)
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

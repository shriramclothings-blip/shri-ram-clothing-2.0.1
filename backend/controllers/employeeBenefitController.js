'use strict';

const { pool } = require('../config/db');
const { buildVerifyUrl } = require('../services/IdCardService');
const {
  isVerifiedEmployeeRole,
  getSettings,
  evaluateEmployeeEligibility,
  calculateDiscountForItems,
  resolveAndVerifyPosEmployee,
  writePrivilegeAudit,
} = require('../services/EmployeePrivilegeService');

const getClientIp = (req) =>
  req.headers['cf-connecting-ip'] ||
  req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
  req.headers['x-real-ip'] ||
  req.socket?.remoteAddress ||
  null;

const hasPerm = (user, perm) => {
  if (!user) return false;
  if (['super_admin', 'admin'].includes(user.role)) return true;
  if (user.role === 'business_owner' && String(perm).startsWith('erp.')) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
};

// =============================================================================
// 1. LOGGED-IN EMPLOYEE STATUS & SAVINGS (/api/v1/employee-benefits/me)
// =============================================================================

const getMyPrivilegeProfile = async (req, res) => {
  try {
    if (!req.user?.id || !isVerifiedEmployeeRole(req.user.role)) {
      return res.json({ is_employee: false, eligible: false });
    }

    const eligibility = await evaluateEmployeeEligibility(pool, req.user.id, {
      channel: req.query.channel || 'website',
      ignorePlatformCheck: true,
    });

    const [txRes, statsRes, cardRes] = await Promise.all([
      pool.query(
        `SELECT * FROM src_employee_benefit_transactions
         WHERE employee_id = $1
         ORDER BY created_at DESC LIMIT 30`,
        [req.user.id]
      ),
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS total_transactions,
           COALESCE(SUM(discount_amount - refunded_discount_reversed) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_savings,
           COALESCE(SUM(final_payable_amount - refunded_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_spent
         FROM src_employee_benefit_transactions
         WHERE employee_id = $1`,
        [req.user.id]
      ),
      pool.query(
        `SELECT id, card_number, status, issue_date, expiry_date, qr_token, qr_url, barcode_value
         FROM src_id_cards
         WHERE employee_id = $1 AND status <> 'replaced'
         ORDER BY (status = 'active') DESC, created_at DESC
         LIMIT 1`,
        [req.user.id]
      ),
    ]);

    const rawActiveCard = cardRes.rows[0] || eligibility.card || null;
    const activeCard = rawActiveCard
      ? {
          ...rawActiveCard,
          qr_url: rawActiveCard.qr_token ? buildVerifyUrl(rawActiveCard.qr_token) : rawActiveCard.qr_url,
        }
      : null;

    const s = statsRes.rows[0] || {};
    return res.json({
      is_employee: true,
      eligible: eligibility.eligible,
      code: eligibility.code,
      reason: eligibility.reason,
      discount_percent: eligibility.discountPercent ?? (eligibility.settings?.default_discount_percent || 20),
      program_enabled: Boolean(eligibility.settings?.is_enabled),
      allow_stacking_with_coupons: Boolean(eligibility.settings?.allow_stacking_with_coupons),
      allow_stacking_with_sale_items: Boolean(eligibility.settings?.allow_stacking_with_sale_items),
      employee: eligibility.employee,
      active_card: activeCard,
      usage: eligibility.usage || { orders_today: 0, discount_this_month: 0 },
      remaining_monthly_cap: eligibility.remainingMonthlyCap ?? null,
      summary: {
        total_transactions: Number(s.total_transactions || 0),
        total_savings: Number(s.total_savings || 0),
        total_spent: Number(s.total_spent || 0),
      },
      recent_transactions: txRes.rows,
    });
  } catch (err) {
    console.error('getMyPrivilegeProfile error:', err);
    return res.status(500).json({ message: err.message || 'Failed to load privilege status' });
  }
};

const getMyPrivilegeHistory = async (req, res) => {
  try {
    if (!req.user?.id || !isVerifiedEmployeeRole(req.user.role)) {
      return res.status(403).json({ message: 'Employee account required' });
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const offset = (page - 1) * limit;

    const [cnt, rows] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total FROM src_employee_benefit_transactions WHERE employee_id = $1', [req.user.id]),
      pool.query(
        `SELECT * FROM src_employee_benefit_transactions WHERE employee_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [req.user.id, limit, offset]
      ),
    ]);
    return res.json({ transactions: rows.rows, total: cnt.rows[0]?.total || 0, page, limit });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// =============================================================================
// 2. SERVER-SIDE DISCOUNT CALCULATION (/api/v1/employee-benefits/calculate)
// =============================================================================

const calculateDiscount = async (req, res) => {
  try {
    const b = req.body || {};
    const channel = b.channel === 'website_pos' ? 'website_pos' : 'website';
    const items = Array.isArray(b.items) ? b.items : [];

    let targetEmpId = req.user.id;
    let cardId = b.card_id ? parseInt(b.card_id, 10) : null;

    if (channel === 'website_pos' && b.employee_id) {
      if (!hasPerm(req.user, 'employee_benefits.verify_pos') && !hasPerm(req.user, 'erp.manage_pos')) {
        return res.status(403).json({ message: 'Cashier authorization required for POS employee discounts' });
      }
      targetEmpId = parseInt(b.employee_id, 10);
    } else if (!isVerifiedEmployeeRole(req.user.role)) {
      return res.json({ eligible: false, applied: false, discount_amount: 0, discount_percent: 0 });
    }

    const eligibility = await evaluateEmployeeEligibility(pool, targetEmpId, { cardId, channel });
    if (!eligibility.eligible) {
      return res.json({
        eligible: false,
        code: eligibility.code,
        reason: eligibility.reason,
        applied: false,
        discount_percent: 0,
        discount_amount: 0,
      });
    }

    const calculation = await calculateDiscountForItems(pool, eligibility, items, {
      couponCode: b.coupon_code || null,
    });

    return res.json({
      eligible: true,
      code: eligibility.code,
      reason: eligibility.reason,
      employee: {
        id: eligibility.employee.id,
        name: eligibility.employee.name,
        employee_code: eligibility.employee.employee_code,
        department: eligibility.employee.department,
        designation: eligibility.employee.designation,
      },
      ...calculation,
    });
  } catch (err) {
    console.error('calculateDiscount error:', err);
    return res.status(500).json({ message: err.message });
  }
};

// =============================================================================
// 3. POS EMPLOYEE VERIFICATION: QR, BARCODE & MANUAL (/api/v1/employee-benefits/verify)
// =============================================================================

const verifyEmployeeForPos = async (req, res) => {
  try {
    const b = req.body || {};
    const method = ['qr', 'barcode', 'manual'].includes(b.method) ? b.method : 'qr';
    const ipAddress = getClientIp(req);

    // Search helper for manual lookup (never applies discount by raw name alone)
    if (b.action === 'search') {
      const q = String(b.query || '').trim();
      if (q.length < 2) return res.json({ matches: [] });

      const like = `%${q}%`;
      const matchesRes = await pool.query(
        `SELECT u.id, u.name, u.employee_code, u.phone, u.email, u.department, u.designation,
                COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name,
                COALESCE(u.id_photo_url, u.avatar_url) AS photo_url,
                COALESCE(u.employment_status, CASE WHEN u.is_banned THEN 'suspended' ELSE 'active' END) AS employment_status,
                u.employee_privilege_enabled, u.employee_privilege_suspended,
                c.id AS card_id, c.card_number, c.status AS card_status
         FROM src_users u
         LEFT JOIN src_stores s ON s.id = u.store_id
         LEFT JOIN LATERAL (
           SELECT id, card_number, status FROM src_id_cards c2
           WHERE c2.employee_id = u.id AND c2.status <> 'replaced'
           ORDER BY (c2.status = 'active') DESC, c2.created_at DESC LIMIT 1
         ) c ON TRUE
         WHERE u.role NOT IN ('user', 'seller')
           AND (
             u.name ILIKE $1
             OR COALESCE(u.employee_code, '') ILIKE $1
             OR COALESCE(u.phone, '') ILIKE $1
             OR COALESCE(c.card_number, '') ILIKE $1
           )
         ORDER BY u.name ASC LIMIT 12`,
        [like]
      );
      return res.json({
        matches: matchesRes.rows.map((r) => ({
          ...r,
          phone_last4: r.phone ? String(r.phone).slice(-4) : null,
          phone: r.phone ? `${'*'.repeat(Math.max(0, r.phone.length - 4))}${r.phone.slice(-4)}` : null,
        })),
      });
    }

    if (method === 'manual') {
      const targetId = parseInt(b.employee_id, 10);
      if (!targetId) {
        await writePrivilegeAudit(pool, {
          actorId: req.user?.id,
          actorName: req.user?.name,
          action: 'pos_manual_verify_missing_id',
          severity: 'warning',
          channel: 'website_pos',
          details: { raw_input: b.query || b.code || null },
          ipAddress,
        });
        return res.status(400).json({ verified: false, message: 'Select a valid registered employee from centralized records.' });
      }

      // Secondary identity challenge: confirm mobile last 4 OR employee_code/card_number matches
      const challenge = String(b.verification_secret || b.phone_last4 || b.employee_code || '').trim();
      if (!challenge) {
        return res.status(400).json({
          verified: false,
          message: 'Enter Employee ID Code or last 4 digits of registered mobile number to confirm employee identity.',
        });
      }

      const chkRes = await pool.query(
        `SELECT u.id, u.phone, u.employee_code,
                (SELECT card_number FROM src_id_cards WHERE employee_id = u.id AND status <> 'replaced' ORDER BY id DESC LIMIT 1) AS card_number
         FROM src_users u WHERE u.id = $1`,
        [targetId]
      );
      if (!chkRes.rows.length) {
        return res.status(404).json({ verified: false, message: 'Employee record not found.' });
      }
      const rec = chkRes.rows[0];
      const phoneLast4 = String(rec.phone || '').replace(/\D/g, '').slice(-4);
      const challengeUpper = challenge.toUpperCase();
      const matched =
        (phoneLast4 && challenge === phoneLast4) ||
        (rec.employee_code && challengeUpper === String(rec.employee_code).toUpperCase()) ||
        (rec.card_number && challengeUpper === String(rec.card_number).toUpperCase());

      if (!matched) {
        await writePrivilegeAudit(pool, {
          actorId: req.user?.id,
          actorName: req.user?.name,
          employeeId: targetId,
          action: 'pos_manual_challenge_failed',
          severity: 'security_alert',
          channel: 'website_pos',
          details: { entered_challenge: challenge },
          ipAddress,
        });
        return res.status(403).json({
          verified: false,
          message: 'Identity verification check failed: entered mobile digits / Employee ID does not match record.',
        });
      }
    }

    const out = await resolveAndVerifyPosEmployee(pool, {
      method,
      code: b.code || b.token || b.barcode || '',
      employeeId: b.employee_id || null,
      cashierUser: req.user,
      ipAddress,
    });

    if (!out.verified) {
      return res.status(out.code === 'CARD_NOT_FOUND' ? 404 : 403).json(out);
    }

    return res.json(out);
  } catch (err) {
    console.error('verifyEmployeeForPos error:', err);
    return res.status(500).json({ verified: false, message: err.message });
  }
};

// =============================================================================
// 4. ADMIN CONTROL CENTER (/api/v1/admin/employee-benefits/...)
// =============================================================================

const getAdminOverview = async (req, res) => {
  try {
    const channel = String(req.query.channel || '').trim();
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();

    const txConds = ['1=1'];
    const txParams = [];
    if (channel) {
      txParams.push(channel);
      txConds.push(`t.purchase_channel = $${txParams.length}`);
    }
    if (status) {
      txParams.push(status);
      txConds.push(`t.status = $${txParams.length}`);
    }
    if (search) {
      txParams.push(`%${search}%`);
      const i = txParams.length;
      txConds.push(`(t.transaction_ref ILIKE $${i} OR COALESCE(t.employee_name,'') ILIKE $${i} OR COALESCE(t.employee_code,'') ILIKE $${i} OR COALESCE(t.order_ref,'') ILIKE $${i})`);
    }

    const [
      settings,
      kpiRes,
      channelRes,
      empListRes,
      txListRes,
      auditRes,
      catsRes,
      prodsRes,
    ] = await Promise.all([
      getSettings(pool),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS total_transactions,
          COALESCE(SUM(discount_amount - refunded_discount_reversed) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_discount_given,
          COALESCE(SUM(final_payable_amount - refunded_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_net_revenue,
          (SELECT COUNT(*)::int FROM src_users WHERE role NOT IN ('user','seller') AND COALESCE(employment_status,'active')='active' AND is_banned=FALSE AND employee_privilege_enabled=TRUE AND employee_privilege_suspended=FALSE) AS eligible_employees,
          (SELECT COUNT(*)::int FROM src_users WHERE role NOT IN ('user','seller') AND (employee_privilege_enabled=FALSE OR employee_privilege_suspended=TRUE OR COALESCE(employment_status,'active')<>'active' OR is_banned=TRUE)) AS restricted_employees,
          (SELECT COUNT(*)::int FROM src_employee_benefit_audit_logs WHERE severity='security_alert' AND created_at >= NOW() - INTERVAL '30 days') AS security_alerts_30d
        FROM src_employee_benefit_transactions
      `),
      pool.query(`
        SELECT purchase_channel,
               COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS count,
               COALESCE(SUM(discount_amount - refunded_discount_reversed) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS discount_given,
               COALESCE(SUM(final_payable_amount - refunded_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS revenue
        FROM src_employee_benefit_transactions
        GROUP BY purchase_channel
      `),
      pool.query(`
        SELECT u.id, u.name, u.email, u.phone, u.role, u.employee_code, u.department, u.designation,
               COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name,
               COALESCE(u.employment_status, CASE WHEN u.is_banned THEN 'suspended' ELSE 'active' END) AS employment_status,
               u.is_banned, u.employee_privilege_enabled, u.employee_privilege_suspended,
               u.employee_privilege_discount_override, u.employee_privilege_notes,
               c.card_number, c.status AS card_status,
               COALESCE(stats.tx_count, 0)::int AS tx_count,
               COALESCE(stats.savings_total, 0)::numeric AS savings_total
        FROM src_users u
        LEFT JOIN src_stores s ON s.id = u.store_id
        LEFT JOIN LATERAL (
          SELECT card_number, status FROM src_id_cards WHERE employee_id = u.id AND status <> 'replaced' ORDER BY (status='active') DESC, id DESC LIMIT 1
        ) c ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*) FILTER (WHERE status <> 'cancelled') AS tx_count,
                 COALESCE(SUM(discount_amount - refunded_discount_reversed) FILTER (WHERE status <> 'cancelled'), 0) AS savings_total
          FROM src_employee_benefit_transactions WHERE employee_id = u.id
        ) stats ON TRUE
        WHERE u.role NOT IN ('user', 'seller')
        ORDER BY u.created_at DESC
      `),
      pool.query(
        `SELECT t.* FROM src_employee_benefit_transactions t WHERE ${txConds.join(' AND ')} ORDER BY t.created_at DESC LIMIT 150`,
        txParams
      ),
      pool.query(`SELECT * FROM src_employee_benefit_audit_logs ORDER BY created_at DESC LIMIT 120`),
      pool.query(`SELECT id, name, slug FROM src_categories ORDER BY name ASC`).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, title, product_code, price FROM src_products WHERE deleted_at IS NULL ORDER BY title ASC LIMIT 250`).catch(() => ({ rows: [] })),
    ]);

    return res.json({
      settings,
      kpis: kpiRes.rows[0] || {},
      by_channel: channelRes.rows,
      employees: empListRes.rows,
      transactions: txListRes.rows,
      audit_logs: auditRes.rows,
      categories: catsRes.rows,
      products: prodsRes.rows,
    });
  } catch (err) {
    console.error('getAdminOverview (employee benefits) error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const updateProgramSettings = async (req, res) => {
  try {
    const b = req.body || {};
    const cur = await getSettings(pool);

    const nextPct = b.default_discount_percent !== undefined
      ? Math.max(0, Math.min(90, Number(b.default_discount_percent)))
      : cur.default_discount_percent;

    const upd = await pool.query(
      `INSERT INTO src_employee_privilege_settings (
        id, is_enabled, default_discount_percent, allow_stacking_with_coupons,
        allow_stacking_with_sale_items, eligible_categories, excluded_categories,
        excluded_product_ids, eligible_platforms, max_monthly_discount_amount,
        max_orders_per_day, require_cashier_identity_confirmation, updated_at
      ) VALUES (1, $1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, NOW())
      ON CONFLICT (id) DO UPDATE SET
        is_enabled = EXCLUDED.is_enabled,
        default_discount_percent = EXCLUDED.default_discount_percent,
        allow_stacking_with_coupons = EXCLUDED.allow_stacking_with_coupons,
        allow_stacking_with_sale_items = EXCLUDED.allow_stacking_with_sale_items,
        eligible_categories = EXCLUDED.eligible_categories,
        excluded_categories = EXCLUDED.excluded_categories,
        excluded_product_ids = EXCLUDED.excluded_product_ids,
        eligible_platforms = EXCLUDED.eligible_platforms,
        max_monthly_discount_amount = EXCLUDED.max_monthly_discount_amount,
        max_orders_per_day = EXCLUDED.max_orders_per_day,
        require_cashier_identity_confirmation = EXCLUDED.require_cashier_identity_confirmation,
        updated_at = NOW()
      RETURNING *`,
      [
        b.is_enabled !== undefined ? Boolean(b.is_enabled) : Boolean(cur.is_enabled),
        nextPct,
        b.allow_stacking_with_coupons !== undefined ? Boolean(b.allow_stacking_with_coupons) : Boolean(cur.allow_stacking_with_coupons),
        b.allow_stacking_with_sale_items !== undefined ? Boolean(b.allow_stacking_with_sale_items) : Boolean(cur.allow_stacking_with_sale_items),
        JSON.stringify(Array.isArray(b.eligible_categories) ? b.eligible_categories : cur.eligible_categories),
        JSON.stringify(Array.isArray(b.excluded_categories) ? b.excluded_categories : cur.excluded_categories),
        JSON.stringify(Array.isArray(b.excluded_product_ids) ? b.excluded_product_ids : cur.excluded_product_ids),
        JSON.stringify(Array.isArray(b.eligible_platforms) ? b.eligible_platforms : cur.eligible_platforms),
        b.max_monthly_discount_amount !== undefined
          ? (b.max_monthly_discount_amount === null || b.max_monthly_discount_amount === '' ? null : Number(b.max_monthly_discount_amount))
          : cur.max_monthly_discount_amount,
        b.max_orders_per_day !== undefined ? Math.max(0, parseInt(b.max_orders_per_day, 10) || 0) : cur.max_orders_per_day,
        b.require_cashier_identity_confirmation !== undefined
          ? Boolean(b.require_cashier_identity_confirmation)
          : Boolean(cur.require_cashier_identity_confirmation),
      ]
    );

    await writePrivilegeAudit(pool, {
      actorId: req.user?.id,
      actorName: req.user?.name,
      action: 'admin_update_program_settings',
      severity: 'info',
      channel: 'website_admin',
      details: b,
      ipAddress: getClientIp(req),
    });

    return res.json({ settings: upd.rows[0], message: 'Employee Privilege Program settings saved' });
  } catch (err) {
    console.error('updateProgramSettings error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const updateEmployeePrivilege = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ message: 'Invalid employee ID' });
    const b = req.body || {};

    const curRes = await pool.query('SELECT id, name, role, employee_privilege_enabled, employee_privilege_suspended, employee_privilege_discount_override FROM src_users WHERE id = $1', [id]);
    if (!curRes.rows.length) return res.status(404).json({ message: 'Employee not found' });

    const overrideVal = b.employee_privilege_discount_override !== undefined
      ? (b.employee_privilege_discount_override === null || b.employee_privilege_discount_override === ''
          ? null
          : Math.max(0, Math.min(90, Number(b.employee_privilege_discount_override))))
      : curRes.rows[0].employee_privilege_discount_override;

    const upd = await pool.query(
      `UPDATE src_users SET
        employee_privilege_enabled = COALESCE($1, employee_privilege_enabled),
        employee_privilege_suspended = COALESCE($2, employee_privilege_suspended),
        employee_privilege_discount_override = $3,
        employee_privilege_notes = COALESCE($4, employee_privilege_notes)
       WHERE id = $5
       RETURNING id, name, employee_code, employee_privilege_enabled, employee_privilege_suspended, employee_privilege_discount_override, employee_privilege_notes`,
      [
        b.employee_privilege_enabled !== undefined ? Boolean(b.employee_privilege_enabled) : null,
        b.employee_privilege_suspended !== undefined ? Boolean(b.employee_privilege_suspended) : null,
        overrideVal,
        b.employee_privilege_notes !== undefined ? b.employee_privilege_notes : null,
        id,
      ]
    );

    await writePrivilegeAudit(pool, {
      actorId: req.user?.id,
      actorName: req.user?.name,
      employeeId: id,
      action: 'admin_update_employee_privilege',
      severity: b.employee_privilege_suspended ? 'warning' : 'info',
      channel: 'website_admin',
      details: b,
      ipAddress: getClientIp(req),
    });

    try {
      const empComm = require('../services/employeeNotificationService');
      const settings = await EmployeePrivilegeService.getSettings(pool);
      empComm.notifyPrivilegeUpdated(upd.rows[0].id, {
        privilegeEnabled: upd.rows[0].employee_privilege_enabled,
        suspended: upd.rows[0].employee_privilege_suspended,
        discountPercent: upd.rows[0].employee_privilege_discount_override ?? settings.default_discount_percent ?? 20,
        notes: b.employee_privilege_notes || null,
        actorId: req.user?.id || null,
      }).catch(() => {});
    } catch (_) {}

    return res.json({ employee: upd.rows[0], message: 'Employee privilege status updated' });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

module.exports = {
  getMyPrivilegeProfile,
  getMyPrivilegeHistory,
  calculateDiscount,
  verifyEmployeeForPos,
  getAdminOverview,
  updateProgramSettings,
  updateEmployeePrivilege,
};

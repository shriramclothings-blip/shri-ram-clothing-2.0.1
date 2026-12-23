'use strict';

const crypto = require('crypto');
const { pool } = require('../config/db');
const { evaluateCardState, extractLookupCandidates } = require('./IdCardService');

const NonEmployeeRoles = new Set(['user', 'seller']);

function isVerifiedEmployeeRole(role) {
  if (!role) return false;
  return !NonEmployeeRoles.has(String(role).toLowerCase());
}

const toPaise = (amount) => Math.max(0, Math.round(Number(amount || 0) * 100));
const fromPaise = (paise) => Math.round(Number(paise || 0)) / 100;

function generateTxRef() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EPP-${datePart}-${rand}`;
}

async function getSettings(db = pool) {
  try {
    const res = await db.query('SELECT * FROM src_employee_privilege_settings WHERE id = 1');
    if (res.rows.length) {
      const s = res.rows[0];
      return {
        ...s,
        default_discount_percent: Number(s.default_discount_percent ?? 20),
        max_orders_per_day: Number(s.max_orders_per_day ?? 5),
        max_monthly_discount_amount: s.max_monthly_discount_amount != null ? Number(s.max_monthly_discount_amount) : null,
        eligible_categories: Array.isArray(s.eligible_categories) ? s.eligible_categories : [],
        excluded_categories: Array.isArray(s.excluded_categories) ? s.excluded_categories : [],
        excluded_product_ids: Array.isArray(s.excluded_product_ids) ? s.excluded_product_ids : [],
        eligible_platforms: Array.isArray(s.eligible_platforms) ? s.eligible_platforms : ['website', 'website_pos'],
      };
    }
  } catch (_) {}
  return {
    id: 1,
    is_enabled: true,
    default_discount_percent: 20,
    allow_stacking_with_coupons: false,
    allow_stacking_with_sale_items: true,
    eligible_categories: [],
    excluded_categories: [],
    excluded_product_ids: [],
    eligible_platforms: ['website', 'website_pos'],
    max_monthly_discount_amount: null,
    max_orders_per_day: 5,
    require_cashier_identity_confirmation: true,
  };
}

async function writePrivilegeAudit(db = pool, {
  actorId = null,
  actorName = null,
  employeeId = null,
  action,
  severity = 'info',
  channel = null,
  details = {},
  ipAddress = null,
}) {
  try {
    await db.query(
      `INSERT INTO src_employee_benefit_audit_logs
        (actor_id, actor_name, employee_id, action, severity, channel, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [actorId, actorName, employeeId, action, severity, channel, JSON.stringify(details || {}), ipAddress]
    );
  } catch (err) {
    console.warn('Privilege audit log warning:', err.message);
  }
}

/**
 * Authoritative server-side check of employee identity, status, ID card status, and usage limits.
 */
async function evaluateEmployeeEligibility(db = pool, employeeId, {
  cardId = null,
  channel = 'website',
  ignorePlatformCheck = false,
} = {}) {
  const settings = await getSettings(db);

  if (!settings.is_enabled) {
    return { eligible: false, code: 'PROGRAM_DISABLED', reason: 'Employee Privilege Program is currently paused by administration.', settings };
  }
  if (!ignorePlatformCheck && !settings.eligible_platforms.includes(channel)) {
    return { eligible: false, code: 'CHANNEL_DISABLED', reason: `Employee discount is not enabled on channel: ${channel}`, settings };
  }
  if (!employeeId) {
    return { eligible: false, code: 'NO_EMPLOYEE', reason: 'Authentication as an eligible employee is required.', settings };
  }

  const empRes = await db.query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.employee_code, u.is_banned,
            u.department, u.designation, COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name,
            COALESCE(u.company_name, 'SHRI RAM CLOTHINGS') AS company_name,
            COALESCE(u.id_photo_url, u.avatar_url) AS photo_url,
            COALESCE(u.employment_status, CASE WHEN u.is_banned THEN 'suspended' ELSE 'active' END) AS employment_status,
            u.employee_privilege_enabled, u.employee_privilege_suspended,
            u.employee_privilege_discount_override, u.employee_privilege_notes
     FROM src_users u
     LEFT JOIN src_stores s ON s.id = u.store_id
     WHERE u.id = $1`,
    [employeeId]
  );

  if (!empRes.rows.length) {
    return { eligible: false, code: 'EMPLOYEE_NOT_FOUND', reason: 'Employee record not found.', settings };
  }

  const emp = empRes.rows[0];
  if (!isVerifiedEmployeeRole(emp.role)) {
    return { eligible: false, code: 'NOT_AN_EMPLOYEE', reason: 'Normal customer/seller accounts are not eligible for employee benefits.', employee: emp, settings };
  }
  if (emp.is_banned || String(emp.employment_status).toLowerCase() === 'terminated' || String(emp.employment_status).toLowerCase() === 'resigned') {
    return { eligible: false, code: 'EMPLOYMENT_INACTIVE', reason: 'Employee account is inactive or terminated.', employee: emp, settings, securityAlert: true };
  }
  if (String(emp.employment_status).toLowerCase() !== 'active') {
    return { eligible: false, code: 'EMPLOYMENT_SUSPENDED', reason: `Employment status is "${emp.employment_status}". Benefit unavailable.`, employee: emp, settings };
  }
  if (emp.employee_privilege_enabled === false) {
    return { eligible: false, code: 'BENEFIT_DISABLED', reason: 'Employee benefit has been disabled for this account.', employee: emp, settings };
  }
  if (emp.employee_privilege_suspended === true) {
    return { eligible: false, code: 'BENEFIT_SUSPENDED', reason: 'Employee benefit is currently suspended.', employee: emp, settings };
  }

  // Validate ID card if provided, or check employee's latest non-replaced card
  let card = null;
  if (cardId) {
    const cRes = await db.query(
      `SELECT c.*, u.is_banned AS employee_is_banned, u.employment_status
       FROM src_id_cards c JOIN src_users u ON u.id = c.employee_id WHERE c.id = $1`,
      [cardId]
    );
    if (!cRes.rows.length || Number(cRes.rows[0].employee_id) !== Number(emp.id)) {
      return { eligible: false, code: 'CARD_MISMATCH', reason: 'ID card does not belong to this employee.', employee: emp, settings, securityAlert: true };
    }
    card = cRes.rows[0];
    const evalCard = evaluateCardState(card);
    if (!evalCard.valid) {
      return {
        eligible: false,
        code: `CARD_${evalCard.result.toUpperCase()}`,
        reason: evalCard.message,
        employee: emp,
        card,
        cardState: evalCard,
        settings,
        securityAlert: ['revoked', 'replaced'].includes(evalCard.result),
      };
    }
  } else {
    const cardsRes = await db.query(
      `SELECT c.*, u.is_banned AS employee_is_banned, u.employment_status
       FROM src_id_cards c JOIN src_users u ON u.id = c.employee_id
       WHERE c.employee_id = $1 AND c.status <> 'replaced'
       ORDER BY (c.status = 'active') DESC, c.created_at DESC
       LIMIT 1`,
      [emp.id]
    );
    if (cardsRes.rows.length) {
      const latestCard = cardsRes.rows[0];
      const evalCard = evaluateCardState(latestCard);
      if (evalCard.valid) {
        card = latestCard;
      } else if (['revoked', 'suspended'].includes(evalCard.result)) {
        return {
          eligible: false,
          code: `CARD_${evalCard.result.toUpperCase()}`,
          reason: `Employee ID card is ${evalCard.result}: ${evalCard.message}`,
          employee: emp,
          card: latestCard,
          cardState: evalCard,
          settings,
          securityAlert: evalCard.result === 'revoked',
        };
      }
    }
  }

  // Usage quotas (daily count + monthly monetary cap)
  const usageRes = await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE DATE(created_at) = CURRENT_DATE AND status <> 'cancelled')::int AS orders_today,
       COALESCE(SUM(discount_amount - refunded_discount_reversed) FILTER (
         WHERE DATE_TRUNC('month', created_at) = DATE_TRUNC('month', CURRENT_DATE) AND status <> 'cancelled'
       ), 0)::numeric AS discount_this_month
     FROM src_employee_benefit_transactions
     WHERE employee_id = $1`,
    [emp.id]
  );
  const usage = usageRes.rows[0] || { orders_today: 0, discount_this_month: 0 };

  if (settings.max_orders_per_day > 0 && Number(usage.orders_today) >= settings.max_orders_per_day) {
    return {
      eligible: false,
      code: 'DAILY_LIMIT_REACHED',
      reason: `Daily employee privilege limit (${settings.max_orders_per_day} orders/day) reached.`,
      employee: emp,
      card,
      settings,
      securityAlert: true,
    };
  }

  const remainingMonthlyCap = settings.max_monthly_discount_amount != null
    ? Math.max(0, Number(settings.max_monthly_discount_amount) - Number(usage.discount_this_month || 0))
    : null;

  if (remainingMonthlyCap !== null && remainingMonthlyCap <= 0) {
    return {
      eligible: false,
      code: 'MONTHLY_CAP_REACHED',
      reason: 'Monthly employee discount allowance has been reached.',
      employee: emp,
      card,
      settings,
    };
  }

  const discountPercent = emp.employee_privilege_discount_override != null
    ? Number(emp.employee_privilege_discount_override)
    : Number(settings.default_discount_percent ?? 20);

  return {
    eligible: true,
    code: 'ELIGIBLE',
    reason: `Eligible for Flat ${discountPercent}% Employee Privilege Discount`,
    discountPercent,
    remainingMonthlyCap,
    usage: {
      orders_today: Number(usage.orders_today || 0),
      discount_this_month: Number(usage.discount_this_month || 0),
    },
    employee: emp,
    card,
    settings,
  };
}

/**
 * Resolve product metadata and calculate exact paise-accurate employee discount on eligible items.
 */
async function calculateDiscountForItems(db = pool, eligibility, items = [], { couponCode = null } = {}) {
  const settings = eligibility?.settings || (await getSettings(db));
  const discountPercent = Number(eligibility?.discountPercent ?? settings.default_discount_percent ?? 20);

  if (!Array.isArray(items) || !items.length || !eligibility?.eligible) {
    return {
      applied: false,
      discount_percent: 0,
      product_subtotal: 0,
      eligible_subtotal: 0,
      discount_amount: 0,
      final_payable_amount: 0,
      coupon_blocked: false,
      excluded_items_count: 0,
      items_breakdown: [],
    };
  }

  // Resolve product category & discount info for website & POS items
  const productIds = new Set();
  const invItemIds = new Set();
  for (const it of items) {
    if (it.product_id) productIds.add(Number(it.product_id));
    if (it.inventory_item_id) invItemIds.add(Number(it.inventory_item_id));
  }

  const productMetaMap = new Map();
  if (productIds.size) {
    const pRes = await pool.query(
      'SELECT id, category_id, discount_percent FROM src_products WHERE id = ANY($1::int[])',
      [[...productIds]]
    );
    for (const p of pRes.rows) productMetaMap.set(Number(p.id), p);
  }

  const invMetaMap = new Map();
  if (invItemIds.size) {
    const iRes = await pool.query(
      `SELECT ii.id, ii.variant_id, v.product_id,
              p.category_id, COALESCE(p.discount_percent, 0) AS discount_percent
       FROM src_erp_inventory_items ii
       LEFT JOIN src_product_variants v ON v.id = ii.variant_id
       LEFT JOIN src_products p ON p.id = v.product_id
       WHERE ii.id = ANY($1::int[])`,
      [[...invItemIds]]
    ).catch(() => ({ rows: [] }));
    for (const row of iRes.rows) invMetaMap.set(Number(row.id), row);
  }

  const eligibleCats = new Set((settings.eligible_categories || []).map(Number).filter(Boolean));
  const excludedCats = new Set((settings.excluded_categories || []).map(Number).filter(Boolean));
  const excludedProds = new Set((settings.excluded_product_ids || []).map(Number).filter(Boolean));

  let productSubtotalPaise = 0;
  let eligibleSubtotalPaise = 0;
  let excludedItemsCount = 0;

  const lineWork = items.map((it, idx) => {
    const qty = Math.max(1, Number(it.quantity ?? it.qty ?? 1));
    const unitPrice = Number(it.unit_price ?? it.price ?? 0);
    const grossPaise = toPaise(unitPrice * qty);
    productSubtotalPaise += grossPaise;

    const pMeta = it.product_id
      ? productMetaMap.get(Number(it.product_id))
      : it.inventory_item_id
        ? invMetaMap.get(Number(it.inventory_item_id))
        : null;

    const prodId = Number(it.product_id || pMeta?.product_id || pMeta?.id || 0);
    const catId = Number(it.category_id || pMeta?.category_id || 0);
    const prodSalePct = Number(it.discount_percent ?? pMeta?.discount_percent ?? 0);

    let itemEligible = true;
    let exclusionReason = null;

    if (prodId && excludedProds.has(prodId)) {
      itemEligible = false;
      exclusionReason = 'Product excluded from employee discount';
    } else if (catId && excludedCats.has(catId)) {
      itemEligible = false;
      exclusionReason = 'Category excluded from employee discount';
    } else if (eligibleCats.size > 0 && (!catId || !eligibleCats.has(catId))) {
      itemEligible = false;
      exclusionReason = 'Category not in eligible privilege list';
    } else if (!settings.allow_stacking_with_sale_items && prodSalePct > 0) {
      itemEligible = false;
      exclusionReason = 'Sale item cannot be stacked with employee discount';
    }

    if (itemEligible) eligibleSubtotalPaise += grossPaise;
    else excludedItemsCount += 1;

    return {
      idx,
      grossPaise,
      itemEligible,
      exclusionReason,
      discountPaise: 0,
    };
  });

  let discountPaise = Math.round(eligibleSubtotalPaise * (discountPercent / 100));
  if (eligibility.remainingMonthlyCap != null) {
    discountPaise = Math.min(discountPaise, toPaise(eligibility.remainingMonthlyCap));
  }
  discountPaise = Math.min(discountPaise, eligibleSubtotalPaise);

  // Allocate exact integer discount across eligible line items with zero rounding loss
  if (discountPaise > 0 && eligibleSubtotalPaise > 0) {
    let allocated = 0;
    const eligibleLines = lineWork.filter((l) => l.itemEligible && l.grossPaise > 0);
    for (let i = 0; i < eligibleLines.length; i++) {
      const line = eligibleLines[i];
      if (i === eligibleLines.length - 1) {
        line.discountPaise = Math.max(0, discountPaise - allocated);
      } else {
        const share = Math.round((line.grossPaise / eligibleSubtotalPaise) * discountPaise);
        line.discountPaise = share;
        allocated += share;
      }
    }
  }

  const finalPayablePaise = Math.max(0, productSubtotalPaise - discountPaise);
  const couponBlocked = Boolean(couponCode) && !settings.allow_stacking_with_coupons;

  return {
    applied: discountPaise > 0,
    discount_percent: discountPercent,
    product_subtotal: fromPaise(productSubtotalPaise),
    eligible_subtotal: fromPaise(eligibleSubtotalPaise),
    discount_amount: fromPaise(discountPaise),
    final_payable_amount: fromPaise(finalPayablePaise),
    coupon_blocked: couponBlocked,
    excluded_items_count: excludedItemsCount,
    items_breakdown: lineWork.map((l) => ({
      idx: l.idx,
      eligible: l.itemEligible,
      exclusion_reason: l.exclusionReason,
      gross_amount: fromPaise(l.grossPaise),
      discount_amount: fromPaise(l.discountPaise),
      net_amount: fromPaise(l.grossPaise - l.discountPaise),
    })),
  };
}

/**
 * Resolve & verify employee from QR token, URL, Barcode, or Manual identifier for Website Billing POS.
 */
async function resolveAndVerifyPosEmployee(db = pool, {
  method = 'qr',
  code = '',
  employeeId = null,
  cashierUser = null,
  ipAddress = null,
}) {
  let targetEmployeeId = employeeId ? parseInt(employeeId, 10) : null;
  let card = null;

  if (method === 'qr' || method === 'barcode') {
    const candidates = extractLookupCandidates(code);
    if (!candidates.length) {
      return { verified: false, code: 'EMPTY_CODE', message: 'Scanned code is empty or invalid' };
    }
    const upperCandidates = candidates.map((c) => c.toUpperCase());
    const cardRes = await db.query(
      `SELECT * FROM src_id_cards
       WHERE qr_token = ANY($1::text[])
          OR UPPER(barcode_value) = ANY($2::text[])
          OR UPPER(card_number) = ANY($2::text[])
       ORDER BY (status = 'active') DESC, id DESC LIMIT 1`,
      [candidates, upperCandidates]
    );
    if (!cardRes.rows.length) {
      await writePrivilegeAudit(db, {
        actorId: cashierUser?.id || null,
        actorName: cashierUser?.name || null,
        action: 'pos_verify_unrecognized_card',
        severity: 'warning',
        channel: 'website_pos',
        details: { method, scanned_code: String(code).slice(0, 120) },
        ipAddress,
      });
      return { verified: false, code: 'CARD_NOT_FOUND', message: 'No matching Shri Ram Clothings Employee ID Card found.' };
    }
    card = cardRes.rows[0];
    targetEmployeeId = card.employee_id;
  }

  const eligibility = await evaluateEmployeeEligibility(db, targetEmployeeId, {
    cardId: card?.id || null,
    channel: 'website_pos',
  });

  if (!eligibility.eligible) {
    await writePrivilegeAudit(db, {
      actorId: cashierUser?.id || null,
      actorName: cashierUser?.name || null,
      employeeId: targetEmployeeId,
      action: `pos_verify_rejected_${eligibility.code.toLowerCase()}`,
      severity: eligibility.securityAlert ? 'security_alert' : 'warning',
      channel: 'website_pos',
      details: { method, reason: eligibility.reason, card_number: card?.card_number || null },
      ipAddress,
    });
    return {
      verified: false,
      code: eligibility.code,
      message: eligibility.reason,
      employee: eligibility.employee || null,
      card: card || eligibility.card || null,
      security_alert: Boolean(eligibility.securityAlert),
    };
  }

  // Flag self-checkout anomaly if cashier tries applying discount to their own account
  const isSelfPurchase = cashierUser?.id && Number(cashierUser.id) === Number(eligibility.employee.id);

  await writePrivilegeAudit(db, {
    actorId: cashierUser?.id || null,
    actorName: cashierUser?.name || null,
    employeeId: eligibility.employee.id,
    action: 'pos_verify_success',
    severity: isSelfPurchase ? 'warning' : 'info',
    channel: 'website_pos',
    details: {
      method,
      card_number: eligibility.card?.card_number || null,
      self_purchase_flagged: isSelfPurchase,
    },
    ipAddress,
  });

  return {
    verified: true,
    code: 'ELIGIBLE',
    message: `Employee verified — Flat ${eligibility.discountPercent}% Employee Privilege Discount unlocked`,
    verification_ref: generateTxRef(),
    verification_method: method,
    require_cashier_identity_confirmation: eligibility.settings.require_cashier_identity_confirmation,
    self_purchase_flagged: isSelfPurchase,
    discount_percent: eligibility.discountPercent,
    employee: eligibility.employee,
    card: eligibility.card || card,
    usage: eligibility.usage,
  };
}

async function recordPrivilegeTransaction(client, {
  employee,
  card = null,
  orderId = null,
  posSaleId = null,
  orderRef,
  purchaseChannel,
  calculation,
  verificationMethod,
  cashierUser = null,
  paymentStatus = 'pending',
  ipAddress = null,
  metadata = {},
}) {
  const txRef = generateTxRef();
  const ins = await client.query(
    `INSERT INTO src_employee_benefit_transactions (
      transaction_ref, employee_id, employee_code, employee_name,
      card_id, card_number, order_id, pos_sale_id, order_ref,
      purchase_channel, product_subtotal, eligible_subtotal,
      discount_percent, discount_amount, final_payable_amount,
      verification_method, verified_by_cashier_id, verified_by_cashier_name,
      payment_status, status, ip_address, metadata
    ) VALUES (
      $1, $2, $3, $4,
      $5, $6, $7, $8, $9,
      $10, $11, $12,
      $13, $14, $15,
      $16, $17, $18,
      $19, 'applied', $20, $21::jsonb
    ) RETURNING *`,
    [
      txRef,
      employee.id,
      employee.employee_code || `EMP-${String(employee.id).padStart(5, '0')}`,
      employee.name,
      card?.id || null,
      card?.card_number || null,
      orderId || null,
      posSaleId || null,
      orderRef || null,
      purchaseChannel,
      calculation.product_subtotal,
      calculation.eligible_subtotal,
      calculation.discount_percent,
      calculation.discount_amount,
      calculation.final_payable_amount,
      verificationMethod,
      cashierUser?.id || null,
      cashierUser?.name || null,
      paymentStatus,
      ipAddress,
      JSON.stringify(metadata || {}),
    ]
  );

  await writePrivilegeAudit(client, {
    actorId: cashierUser?.id || employee.id,
    actorName: cashierUser?.name || employee.name,
    employeeId: employee.id,
    action: 'employee_discount_applied',
    severity: 'info',
    channel: purchaseChannel,
    details: {
      transaction_ref: txRef,
      order_ref: orderRef,
      discount_percent: calculation.discount_percent,
      discount_amount: calculation.discount_amount,
      final_payable_amount: calculation.final_payable_amount,
      verification_method: verificationMethod,
    },
    ipAddress,
  });

  const timer = setTimeout(() => {
    try {
      const empComm = require('./employeeNotificationService');
      empComm.notifyPrivilegeTransactionUsed(employee.id, {
        orderRef,
        channel: purchaseChannel,
        subtotal: calculation.product_subtotal,
        discountAmount: calculation.discount_amount,
        discountPercent: calculation.discount_percent,
        finalPayable: calculation.final_payable_amount,
        actorId: cashierUser?.id || employee.id,
      }).catch(() => {});
    } catch (_) {}
  }, 350);
  timer.unref?.();

  return ins.rows[0];
}

module.exports = {
  isVerifiedEmployeeRole,
  getSettings,
  evaluateEmployeeEligibility,
  calculateDiscountForItems,
  resolveAndVerifyPosEmployee,
  recordPrivilegeTransaction,
  writePrivilegeAudit,
  toPaise,
  fromPaise,
};

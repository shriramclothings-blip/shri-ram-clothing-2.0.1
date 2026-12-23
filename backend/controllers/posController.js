'use strict';

const { pool, logAudit } = require('../config/db');
const EmployeePrivilegeService = require('../services/EmployeePrivilegeService');

const hasPerm = (user, perm) => {
  if (!user) return false;
  if (['super_admin', 'admin'].includes(user.role)) return true;
  if (user.role === 'business_owner' && String(perm).startsWith('erp.')) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
};

const getScopedBusinessId = (req) => req.tenant?.business_id || req.user?.business_id || null;

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/erp/pos/search?q=<term>
// Search inventory items by barcode (exact), SKU (exact/ILIKE), or title (ILIKE)
// ─────────────────────────────────────────────────────────────────────────────
const searchProducts = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const q = (req.query.q || '').trim();

    let rows;

    if (!q) {
      // No search term — return top 20 active items
      const result = await pool.query(
        `SELECT id, title, sku, barcode, selling_price, mrp, current_stock,
                gst_rate, variant_size, variant_color, image_url
         FROM src_erp_inventory_items
         WHERE business_id = $1
           AND status = 'active'
         ORDER BY title ASC
         LIMIT 20`,
        [business_id]
      );
      rows = result.rows;
    } else {
      // Try barcode exact match first, then SKU exact, then ILIKE search
      const result = await pool.query(
        `SELECT id, title, sku, barcode, selling_price, mrp, current_stock,
                gst_rate, variant_size, variant_color, image_url
         FROM src_erp_inventory_items
         WHERE business_id = $1
           AND status = 'active'
           AND (
                 barcode = $2
              OR sku = $2
              OR sku ILIKE $3
              OR title ILIKE $3
           )
         ORDER BY
           CASE WHEN barcode = $2 THEN 0
                WHEN sku = $2 THEN 1
                ELSE 2
           END,
           title ASC
         LIMIT 20`,
        [business_id, q, `%${q}%`]
      );
      rows = result.rows;
    }

    return res.json({ products: rows });
  } catch (err) {
    console.error('POS searchProducts error:', err.message);
    return res.status(500).json({ message: 'Failed to search products' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/erp/pos/sale
// Create a POS sale inside a single transaction
// ─────────────────────────────────────────────────────────────────────────────
const createSale = async (req, res) => {
  const business_id = getScopedBusinessId(req);
  if (!business_id) return res.status(400).json({ message: 'Business context required' });

  const {
    items,
    payment_method = 'cash',
    split_payment,
    customer_id,
    discount_amount = 0,
    tax_amount = 0,
    round_off = 0,
    total,
    notes,
    employee_verification,
  } = req.body;

  // ── Validation ──────────────────────────────────────────────────────────────
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'items array is required and must be non-empty' });
  }
  if (!total || Number(total) <= 0) {
    return res.status(400).json({ message: 'total must be greater than 0' });
  }

  // ── Bill number ─────────────────────────────────────────────────────────────
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
  const randPart = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
  const bill_no = `BILL-${datePart}-${randPart}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let empElig = null;
    let empCalc = null;
    let effectiveDiscountAmount = Number(discount_amount || 0);
    let effectiveTotal = Number(total);
    let empBenefitUserId = null;
    let empBenefitCardId = null;
    let empBenefitCode = null;
    let empDiscountPct = 0;
    let empDiscountAmt = 0;
    let discountType = effectiveDiscountAmount > 0 ? 'manual' : null;

    if (employee_verification && employee_verification.employee_id) {
      if (!hasPerm(req.user, 'employee_benefits.verify_pos') && !hasPerm(req.user, 'erp.manage_pos') && !hasPerm(req.user, 'erp.manage_users')) {
        await client.query('ROLLBACK');
        return res.status(403).json({ message: 'Cashier lacks permission to apply Employee Privilege Discount' });
      }
      empElig = await EmployeePrivilegeService.evaluateEmployeeEligibility(client, parseInt(employee_verification.employee_id, 10), {
        cardId: employee_verification.card_id ? parseInt(employee_verification.card_id, 10) : null,
        channel: 'website_pos',
      });
      if (!empElig.eligible) {
        await EmployeePrivilegeService.writePrivilegeAudit(pool, {
          actorId: req.user?.id,
          actorName: req.user?.name,
          employeeId: parseInt(employee_verification.employee_id, 10),
          action: 'pos_checkout_ineligible_rejected',
          severity: empElig.securityAlert ? 'security_alert' : 'warning',
          channel: 'website_pos',
          details: { reason: empElig.reason, bill_no },
        });
        await client.query('ROLLBACK');
        return res.status(403).json({ message: empElig.reason });
      }
      if (empElig.settings.require_cashier_identity_confirmation && !employee_verification.cashier_confirmed_identity) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'Cashier must confirm cardholder identity match before completing sale' });
      }

      empCalc = await EmployeePrivilegeService.calculateDiscountForItems(client, empElig, items);
      if (empCalc.applied && empCalc.discount_amount > 0) {
        empBenefitUserId = empElig.employee.id;
        empBenefitCardId = empElig.card?.id || null;
        empBenefitCode = empElig.employee.employee_code || `EMP-${String(empElig.employee.id).padStart(5, '0')}`;
        empDiscountPct = empCalc.discount_percent;
        empDiscountAmt = empCalc.discount_amount;
        effectiveDiscountAmount = empDiscountAmt;
        effectiveTotal = Math.max(0, empCalc.final_payable_amount + Number(round_off || 0));
        discountType = 'employee_privilege';
      }
    }

    if (Array.isArray(split_payment) && split_payment.length > 0) {
      const splitSum = split_payment.reduce((s, p) => s + Number(p.amount || 0), 0);
      if (Math.abs(splitSum - Number(effectiveTotal)) > 1) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'Split payment amounts must sum to final total (±₹1 tolerance)' });
      }
    }

    // 1. Insert into src_erp_sales
    const saleResult = await client.query(
      `INSERT INTO src_erp_sales
         (business_id, store_id, customer_id, cashier_id, bill_no, channel,
          payment_method, split_payment, discount_amount, tax_amount,
          round_off, total, notes, status, payment_status,
          employee_benefit_user_id, employee_benefit_card_id, employee_benefit_code,
          employee_discount_percent, employee_discount_amount, discount_type)
       VALUES ($1, $2, $3, $4, $5, 'pos',
               $6, $7, $8, $9, $10, $11, $12, 'completed', 'paid',
               $13, $14, $15, $16, $17, $18)
       RETURNING *`,
      [
        business_id,
        req.user?.store_id || null,
        customer_id || null,
        req.user?.id || null,
        bill_no,
        payment_method,
        JSON.stringify(Array.isArray(split_payment) ? split_payment : []),
        effectiveDiscountAmount,
        0,
        Number(round_off),
        effectiveTotal,
        notes || null,
        empBenefitUserId,
        empBenefitCardId,
        empBenefitCode,
        empDiscountPct,
        empDiscountAmt,
        discountType,
      ]
    );
    const sale = saleResult.rows[0];

    if (empBenefitUserId && empCalc?.applied) {
      await EmployeePrivilegeService.recordPrivilegeTransaction(client, {
        employee: empElig.employee,
        card: empElig.card,
        posSaleId: sale.id,
        orderRef: bill_no,
        purchaseChannel: 'website_pos',
        calculation: { ...empCalc, final_payable_amount: effectiveTotal },
        verificationMethod: ['qr', 'barcode', 'manual'].includes(employee_verification.verification_method)
          ? employee_verification.verification_method
          : 'manual',
        cashierUser: req.user,
        paymentStatus: 'paid',
        metadata: {
          verification_ref: employee_verification.verification_ref || null,
          cashier_confirmed_identity: Boolean(employee_verification.cashier_confirmed_identity),
        },
      });
    }

    // 2. Insert sale items + deduct stock + record movements
    for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
      const item = items[itemIdx];
      const {
        inventory_item_id,
        title: rawTitle,
        sku: rawSku,
        quantity,
        unit_price,
        price,
        discount_amount: item_disc = 0,
        line_total,
      } = item;

      const qty = Math.max(1, Number(quantity || 1));
      const resolvedUnitPrice = Number(unit_price ?? price ?? 0);
      const breakdownLine = empCalc?.items_breakdown?.[itemIdx];
      const resolvedDisc = breakdownLine ? breakdownLine.discount_amount : Math.max(0, Number(item_disc || 0));
      const resolvedLineTotal = breakdownLine
        ? breakdownLine.net_amount
        : (line_total != null && !Number.isNaN(Number(line_total))
            ? Number(line_total)
            : Math.max(0, resolvedUnitPrice * qty - resolvedDisc));

      let itemTitle = rawTitle;
      let itemSku = rawSku || null;
      if (!itemTitle && inventory_item_id) {
        const invMeta = await client.query(
          'SELECT title, sku FROM src_erp_inventory_items WHERE id = $1 LIMIT 1',
          [inventory_item_id]
        );
        if (invMeta.rows.length) {
          itemTitle = invMeta.rows[0].title;
          if (!itemSku) itemSku = invMeta.rows[0].sku || null;
        }
      }

      // Insert sale item
      await client.query(
        `INSERT INTO src_erp_sale_items
           (sale_id, inventory_item_id, title, sku, quantity,
            unit_price, tax_amount, discount_amount, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          sale.id,
          inventory_item_id,
          itemTitle || 'Item',
          itemSku,
          qty,
          resolvedUnitPrice,
          0,
          resolvedDisc,
          resolvedLineTotal,
        ]
      );

      // 3. Deduct stock atomically — fail if insufficient
      const stockResult = await client.query(
        `UPDATE src_erp_inventory_items
         SET current_stock = current_stock - $1,
             updated_at = NOW()
         WHERE id = $2
           AND business_id = $3
           AND current_stock >= $1
         RETURNING current_stock, variant_id`,
        [Number(quantity), inventory_item_id, business_id]
      );

      if (stockResult.rowCount === 0) {
        throw new Error(`Insufficient stock for: ${itemTitle || 'Item'}`);
      }

      const balance_after = stockResult.rows[0].current_stock;
      const linkedVariantId = stockResult.rows[0].variant_id;
      if (linkedVariantId) {
        const vPrev = await client.query('SELECT product_id, size, sku, stock FROM src_product_variants WHERE id=$1', [linkedVariantId]);
        if (vPrev.rows.length) {
          const pv = vPrev.rows[0];
          await client.query('UPDATE src_product_variants SET stock = GREATEST(0, $1), updated_at = NOW() WHERE id = $2', [Number(balance_after), linkedVariantId]);
          await client.query(
            `INSERT INTO src_variant_inventory_history
               (variant_id, product_id, size, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'pos_sale','sale',$8,$9)`,
            [linkedVariantId, pv.product_id, pv.size, pv.sku || sku || null, -Number(quantity), Number(pv.stock || 0), Number(balance_after), bill_no, req.user?.id || null]
          ).catch(() => {});
        }
      }

      // 4. Record inventory movement
      await client.query(
        `INSERT INTO src_erp_inventory_movements
           (business_id, inventory_item_id, store_id, movement_type,
            quantity, balance_after, reference_type, reference_id, created_by)
         VALUES ($1, $2, $3, 'sale', $4, $5, 'sale', $6, $7)`,
        [
          business_id,
          inventory_item_id,
          req.user?.store_id || null,
          -Number(quantity),
          balance_after,
          bill_no,
          req.user?.id || null,
        ]
      );
    }

    // 5. Loyalty points & store credit (if customer provided)
    if (customer_id) {
      // Read loyalty rate from business settings, default 1 point per ₹100
      const bizResult = await client.query(
        `SELECT settings FROM src_businesses WHERE id = $1`,
        [business_id]
      );
      const settings = bizResult.rows[0]?.settings || {};
      const loyaltyRate = parseFloat(settings.loyalty_rate || '1'); // points per ₹100
      const pointsEarned = Math.floor((Number(effectiveTotal) / 100) * loyaltyRate);

      // Determine store credit used (if any)
      const storeCreditUsed = Number(req.body.store_credit_used || 0);

      await client.query(
        `UPDATE src_erp_customers
         SET loyalty_points = loyalty_points + $1,
             store_credit = GREATEST(store_credit - $2, 0),
             updated_at = NOW()
         WHERE id = $3 AND business_id = $4`,
        [pointsEarned, storeCreditUsed, customer_id, business_id]
      );
    }

    // 6. Audit log
    await logAudit(client, {
      adminId: req.user?.id,
      action: 'pos.sale_completed',
      targetType: 'sale',
      targetId: sale.id,
      details: bill_no,
    });

    await client.query('COMMIT');
    return res.status(201).json({ sale, bill_no });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POS createSale error:', err.message);
    return res.status(500).json({ message: err.message || 'Failed to create sale' });
  } finally {
    client.release();
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/erp/pos/hold
// Put the current cart on hold
// ─────────────────────────────────────────────────────────────────────────────
const holdBill = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const { cart_payload, customer_name, total } = req.body;

    const holdRand = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    const hold_code = `HOLD-${holdRand}`;

    await pool.query(
      `INSERT INTO src_erp_pos_holds
         (business_id, store_id, hold_code, customer_name, cart_payload, total, held_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        business_id,
        req.user?.store_id || null,
        hold_code,
        customer_name || null,
        JSON.stringify(cart_payload || []),
        Number(total || 0),
        req.user?.id || null,
      ]
    );

    return res.status(201).json({ hold_code });
  } catch (err) {
    console.error('POS holdBill error:', err.message);
    return res.status(500).json({ message: 'Failed to hold bill' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/erp/pos/holds
// List all active (not yet resumed) holds for this business
// ─────────────────────────────────────────────────────────────────────────────
const listHolds = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const result = await pool.query(
      `SELECT id, hold_code, customer_name, total, held_at, held_by
       FROM src_erp_pos_holds
       WHERE business_id = $1
         AND resumed_at IS NULL
       ORDER BY held_at DESC`,
      [business_id]
    );

    return res.json({ holds: result.rows });
  } catch (err) {
    console.error('POS listHolds error:', err.message);
    return res.status(500).json({ message: 'Failed to list holds' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/erp/pos/holds/:holdCode/resume
// Retrieve a held bill's cart data (does NOT delete the hold)
// ─────────────────────────────────────────────────────────────────────────────
const resumeHold = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const { holdCode } = req.params;

    const result = await pool.query(
      `SELECT cart_payload, customer_name, total
       FROM src_erp_pos_holds
       WHERE hold_code = $1
         AND business_id = $2`,
      [holdCode, business_id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ message: 'Hold not found' });
    }

    // Mark as resumed (timestamp only, record stays for explicit deletion)
    await pool.query(
      `UPDATE src_erp_pos_holds SET resumed_at = NOW() WHERE hold_code = $1 AND business_id = $2`,
      [holdCode, business_id]
    );

    const { cart_payload, customer_name, total } = result.rows[0];
    return res.json({ cart_payload, customer_name, total });
  } catch (err) {
    console.error('POS resumeHold error:', err.message);
    return res.status(500).json({ message: 'Failed to resume hold' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/erp/pos/holds/:holdCode
// Permanently remove a held bill
// ─────────────────────────────────────────────────────────────────────────────
const deleteHold = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const { holdCode } = req.params;

    const result = await pool.query(
      `DELETE FROM src_erp_pos_holds
       WHERE hold_code = $1
         AND business_id = $2`,
      [holdCode, business_id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Hold not found' });
    }

    return res.json({ success: true });
  } catch (err) {
    console.error('POS deleteHold error:', err.message);
    return res.status(500).json({ message: 'Failed to delete hold' });
  }
};

module.exports = {
  searchProducts,
  createSale,
  holdBill,
  listHolds,
  resumeHold,
  deleteHold,
};

// ─────────────────────────────────────────────────────────────────────────────
// POS SHIFT MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/erp/pos/shift/active
const getActiveShift = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const store_id = req.user?.store_id || null;

    // Build query — if the user is store-scoped, filter by store_id too
    const params = [business_id, req.user.id];
    let storeClause = '';
    if (store_id) {
      storeClause = ' AND s.store_id = $3';
      params.push(store_id);
    }

    const result = await pool.query(
      `SELECT s.*, u.name AS cashier_name
       FROM src_erp_pos_sessions s
       LEFT JOIN src_users u ON u.id = s.cashier_id
       WHERE s.business_id = $1
         AND s.cashier_id = $2
         AND s.status = 'open'
         ${storeClause}
       ORDER BY s.opened_at DESC
       LIMIT 1`,
      params
    );

    if (!result.rows.length) {
      return res.json({ session: null });
    }

    // Add running total for this session
    const session = result.rows[0];
    const salesResult = await pool.query(
      `SELECT COUNT(*) AS bill_count, COALESCE(SUM(total), 0) AS running_total
       FROM src_erp_sales
       WHERE session_id = $1 AND business_id = $2 AND status = 'completed'`,
      [session.id, business_id]
    );
    session.bill_count = parseInt(salesResult.rows[0].bill_count);
    session.running_total = parseFloat(salesResult.rows[0].running_total);

    return res.json({ session });
  } catch (err) {
    console.error('getActiveShift error:', err.message);
    return res.status(500).json({ message: 'Failed to get active shift' });
  }
};

// POST /api/erp/pos/shift/open
const openShift = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const { opening_cash = 0 } = req.body;
    const store_id = req.user?.store_id || null;

    // HTTP 409 if cashier already has an open shift for this store
    const conflictParams = [business_id, req.user.id];
    let storeConflictClause = '';
    if (store_id) {
      storeConflictClause = ' AND store_id = $3';
      conflictParams.push(store_id);
    }

    const existing = await pool.query(
      `SELECT id FROM src_erp_pos_sessions
       WHERE business_id = $1
         AND cashier_id = $2
         AND status = 'open'
         ${storeConflictClause}
       LIMIT 1`,
      conflictParams
    );
    if (existing.rows.length) {
      return res.status(409).json({ message: 'You already have an open shift for this store. Close it first.' });
    }

    const result = await pool.query(
      `INSERT INTO src_erp_pos_sessions
         (business_id, store_id, cashier_id, opening_cash, status, opened_at)
       VALUES ($1, $2, $3, $4, 'open', NOW())
       RETURNING *`,
      [business_id, store_id, req.user.id, Number(opening_cash)]
    );

    const newSession = result.rows[0];

    await logAudit(pool, {
      adminId: req.user.id,
      action: 'pos.shift_opened',
      targetType: 'pos_session',
      targetId: newSession.id,
      details: `Opening cash: ₹${opening_cash}`,
    });

    return res.status(201).json({ session: newSession });
  } catch (err) {
    console.error('openShift error:', err.message);
    return res.status(500).json({ message: 'Failed to open shift' });
  }
};

// POST /api/erp/pos/shift/close
const closeShift = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const { session_id, closing_cash = 0 } = req.body;

    if (!session_id) return res.status(400).json({ message: 'session_id is required' });

    // Find the active shift for this cashier — verify ownership + business scope
    const sessionRes = await pool.query(
      `SELECT * FROM src_erp_pos_sessions
       WHERE id = $1 AND business_id = $2 AND cashier_id = $3 AND status = 'open'`,
      [session_id, business_id, req.user.id]
    );
    if (!sessionRes.rows.length) {
      return res.status(404).json({ message: 'Active shift not found' });
    }
    const session = sessionRes.rows[0];

    // Compute total_sales (sum of total from src_erp_sales where session_id = this session and status = 'completed')
    // and count bills
    const salesRes = await pool.query(
      `SELECT COUNT(*) AS total_bills,
              COALESCE(SUM(total), 0) AS total_sales,
              COALESCE(SUM(total) FILTER (WHERE payment_method = 'cash'), 0) AS cash_sales
       FROM src_erp_sales
       WHERE session_id = $1 AND business_id = $2 AND status = 'completed'`,
      [session_id, business_id]
    );
    const { total_bills, total_sales, cash_sales } = salesRes.rows[0];

    const expectedCash = parseFloat(session.opening_cash) + parseFloat(cash_sales);
    const variance = parseFloat(closing_cash) - expectedCash;

    // Update session with closing_cash, total_bills, total_sales, closed_at=NOW(), status='closed'
    const result = await pool.query(
      `UPDATE src_erp_pos_sessions
       SET closing_cash = $1,
           total_sales  = $2,
           total_bills  = $3,
           closed_at    = NOW(),
           status       = 'closed'
       WHERE id = $4 AND business_id = $5
       RETURNING *`,
      [Number(closing_cash), Number(total_sales), Number(total_bills), session_id, business_id]
    );

    await logAudit(pool, {
      adminId: req.user.id,
      action: 'pos.shift_closed',
      targetType: 'pos_session',
      targetId: session_id,
      details: `Total bills: ${total_bills}, Total sales: ₹${total_sales}, Variance: ₹${variance.toFixed(2)}`,
    });

    return res.json({
      session: result.rows[0],
      reconciliation: {
        opening_cash: parseFloat(session.opening_cash),
        cash_sales: parseFloat(cash_sales),
        expected_cash: expectedCash,
        actual_cash: parseFloat(closing_cash),
        variance,
        total_bills: parseInt(total_bills),
        total_sales: parseFloat(total_sales),
      },
    });
  } catch (err) {
    console.error('closeShift error:', err.message);
    return res.status(500).json({ message: 'Failed to close shift' });
  }
};

// GET /api/erp/pos/shifts — paginated shift history for this store
const listShifts = async (req, res) => {
  try {
    const business_id = getScopedBusinessId(req);
    if (!business_id) return res.status(400).json({ message: 'Business context required' });

    const page  = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const offset = (page - 1) * limit;

    // Allow store_id filter from query param or fall back to user's store scope
    const store_id = req.query.store_id
      ? parseInt(req.query.store_id)
      : (req.user?.store_id || null);

    const baseParams = [business_id];
    let storeClause = '';
    if (store_id) {
      storeClause = ' AND s.store_id = $2';
      baseParams.push(store_id);
    }

    const countRes = await pool.query(
      `SELECT COUNT(*) FROM src_erp_pos_sessions s
       WHERE s.business_id = $1${storeClause}`,
      baseParams
    );
    const total = parseInt(countRes.rows[0].count);

    const listParams = [...baseParams, limit, offset];
    const limitIdx  = baseParams.length + 1;
    const offsetIdx = baseParams.length + 2;

    const result = await pool.query(
      `SELECT s.*, u.name AS cashier_name, u.employee_code
       FROM src_erp_pos_sessions s
       LEFT JOIN src_users u ON u.id = s.cashier_id
       WHERE s.business_id = $1${storeClause}
       ORDER BY s.opened_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      listParams
    );

    return res.json({ sessions: result.rows, total, page, limit });
  } catch (err) {
    console.error('listShifts error:', err.message);
    return res.status(500).json({ message: 'Failed to list shifts' });
  }
};

// Remove the placeholder comment and export all functions
Object.assign(module.exports, {
  getActiveShift,
  openShift,
  closeShift,
  listShifts,
});

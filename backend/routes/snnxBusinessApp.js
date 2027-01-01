'use strict';

/**
 * Shiv Novelty NX — Business Management Android App API
 * Mounted at: /api/snnx-app
 *
 * Strictly tenant-isolated to shiv_novelty_nx ONLY.
 * Reuses centralized PostgreSQL pool, auth middleware, and existing product/order/invoice tables.
 * NEVER accesses or leaks Shri Ram Clothings data.
 */

const crypto = require('crypto');
const router = require('express').Router();
const { pool } = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');
const { createLimiter } = require('../middleware/rateLimiter');
const { uploadProduct } = require('../config/cloudinary');

const STAFF_ROLES = [
  'admin', 'super_admin', 'business_owner', 'store_admin',
  'store_manager', 'warehouse_manager', 'accountant', 'cashier', 'employee',
];

const scanLimiter = createLimiter({
  windowMs: 60_000,
  max: 180,
  message: 'Too many scan requests. Please pause briefly.',
});

const writeLimiter = createLimiter({
  windowMs: 60_000,
  max: 100,
  message: 'Too many inventory write requests.',
});

// ── Strict Shiv Novelty NX Tenant Resolution ────────────────────────────────
let cachedSnnxBizId = null;
let cachedAt = 0;

async function getSnnxBusinessId(req) {
  // Reject explicit conflicting tenant header
  const hdrKey = String(req?.headers?.['x-tenant-key'] || req?.headers?.['x-tenant-slug'] || '').trim().toLowerCase();
  if (hdrKey && hdrKey !== 'shiv_novelty_nx' && hdrKey !== 'shiv-novelty-nx') {
    const err = new Error('This endpoint is exclusively locked to Shiv Novelty NX.');
    err.status = 403;
    throw err;
  }

  // If authenticated non-super-admin user belongs to another business, block immediately!
  if (req?.user && req.user.role !== 'super_admin' && req.user.business_id) {
    const resolved = await resolveSnnxIdFromDb();
    if (Number(req.user.business_id) !== Number(resolved)) {
      const err = new Error('Cross-tenant access denied. Use a Shiv Novelty NX account.');
      err.status = 403;
      throw err;
    }
    return resolved;
  }

  return resolveSnnxIdFromDb();
}

async function resolveSnnxIdFromDb() {
  if (cachedSnnxBizId && Date.now() - cachedAt < 60_000) return cachedSnnxBizId;
  const r = await pool.query(
    `SELECT id FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx' OR slug = 'shiv-novelty-nx' LIMIT 1`
  );
  if (!r.rows.length) {
    const err = new Error('Shiv Novelty NX business record not found');
    err.status = 404;
    throw err;
  }
  cachedSnnxBizId = Number(r.rows[0].id);
  cachedAt = Date.now();
  return cachedSnnxBizId;
}

const guard = [
  auth,
  requireRole(...STAFF_ROLES),
  async (req, res, next) => {
    try {
      req.snnxBizId = await getSnnxBusinessId(req);
      next();
    } catch (err) {
      return res.status(err.status || 403).json({ success: false, message: err.message });
    }
  },
];

function computeAvailability({ status, available, reserved, minThreshold }) {
  const st = String(status || '').toLowerCase();
  if (st === 'discontinued' || st === 'archived' || st === 'rejected') return 'DISCONTINUED';
  if (available <= 0 && reserved > 0) return 'RESERVED';
  if (available <= 0) return 'OUT OF STOCK';
  if (available <= Math.max(1, Number(minThreshold || 5))) return 'LOW STOCK';
  return 'IN STOCK';
}

function generateBarcodeCode(productId, variantId = null) {
  const base = variantId
    ? `SNX${String(productId).padStart(5, '0')}V${String(variantId).padStart(3, '0')}`
    : `SNX${String(productId).padStart(6, '0')}${crypto.randomInt(10, 99)}`;
  return base.toUpperCase();
}

function generateQrIdentifier() {
  // Strictly opaque identifier — NEVER contains customer data, secrets, or credentials
  return `SNXQ-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

async function fetchFullProductCard(bizId, productRow) {
  const [imgRes, varRes, soldRes, catRes] = await Promise.all([
    pool.query(
      `SELECT image_url, is_primary FROM src_product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order ASC`,
      [productRow.id]
    ),
    pool.query(
      `SELECT id, size, color, color_hex, sku, barcode, qr_identifier, variant_label, attribute_values,
              stock, COALESCE(reserved_stock, 0) AS reserved_stock, COALESCE(damaged_stock, 0) AS damaged_stock,
              COALESCE(warehouse_stock, 0) AS warehouse_stock, COALESCE(store_stock, 0) AS store_stock,
              storage_location, COALESCE(low_stock_threshold, 5) AS low_stock_threshold,
              mrp, selling_price, extra_price, is_available, image_url, updated_at
       FROM src_product_variants WHERE product_id = $1 ORDER BY sort_order ASC, id ASC`,
      [productRow.id]
    ),
    pool.query(
      `SELECT COALESCE(SUM(oi.quantity), 0)::int AS units_sold
       FROM src_order_items oi
       JOIN src_orders o ON o.id = oi.order_id
       WHERE oi.product_id = $1 AND o.business_id = $2 AND LOWER(o.status) NOT IN ('cancelled', 'failed')`,
      [productRow.id, bizId]
    ).catch(() => ({ rows: [{ units_sold: 0 }] })),
    productRow.category_id
      ? pool.query(`SELECT name, slug FROM src_categories WHERE id = $1 AND business_id = $2 LIMIT 1`, [productRow.category_id, bizId])
      : Promise.resolve({ rows: [] }),
  ]);

  const variants = varRes.rows;
  const available = variants.reduce((s, v) => s + Math.max(0, Number(v.stock || 0)), 0);
  const reserved = variants.reduce((s, v) => s + Math.max(0, Number(v.reserved_stock || 0)), 0);
  const damaged = variants.reduce((s, v) => s + Math.max(0, Number(v.damaged_stock || 0)), 0);
  const totalStock = available + reserved + damaged;
  const varWarehouse = variants.reduce((s, v) => s + Math.max(0, Number(v.warehouse_stock || 0)), 0);
  const varStore = variants.reduce((s, v) => s + Math.max(0, Number(v.store_stock || 0)), 0);
  const warehouseStock = varWarehouse > 0 ? varWarehouse : Math.max(0, Number(productRow.warehouse_stock || 0));
  const storeStock = varStore > 0 ? varStore : (Math.max(0, Number(productRow.store_stock || 0)) || Math.max(0, available - warehouseStock));
  const minThreshold = Number(productRow.min_stock_threshold || variants[0]?.low_stock_threshold || 5);
  const price = Number(productRow.price || 0);
  const disc = Number(productRow.discount_percent || 0);
  const sellingPrice = disc > 0 ? Math.round(price * (1 - disc / 100)) : price;
  const mrp = Number(productRow.mrp || price || sellingPrice);
  const lastUpdated = variants.reduce((latest, v) => {
    const t = v.updated_at ? new Date(v.updated_at).getTime() : 0;
    return t > latest ? t : latest;
  }, productRow.updated_at ? new Date(productRow.updated_at).getTime() : 0);

  return {
    id: productRow.id,
    product_code: productRow.product_code || `SNX-${productRow.id}`,
    name: productRow.title,
    description: productRow.description || '',
    image: imgRes.rows[0]?.image_url || null,
    images: imgRes.rows.map((i) => i.image_url),
    sku: productRow.sku || variants[0]?.sku || productRow.product_code || `SNX-${productRow.id}`,
    barcode: productRow.barcode || variants[0]?.barcode || null,
    qr_identifier: productRow.qr_identifier || variants[0]?.qr_identifier || null,
    category: catRes.rows[0]?.name || 'Uncategorized',
    category_id: productRow.category_id,
    category_slug: catRes.rows[0]?.slug || null,
    selling_price: sellingPrice,
    mrp,
    discount_percent: disc,
    purchase_price: Number(productRow.purchase_price || 0),
    gst_rate: Number(productRow.gst_rate || 0),
    hsn_code: productRow.hsn_code || null,
    available_stock: available,
    reserved_stock: reserved,
    damaged_stock: damaged,
    total_stock: totalStock,
    warehouse_stock: warehouseStock,
    store_stock: storeStock,
    min_stock_threshold: minThreshold,
    units_sold: soldRes.rows[0]?.units_sold || 0,
    product_status: productRow.status || 'approved',
    availability_status: computeAvailability({ status: productRow.status, available, reserved, minThreshold }),
    online_visible: productRow.website_visible !== false && String(productRow.status) === 'approved',
    visibility_status: productRow.website_visible !== false && String(productRow.status) === 'approved' ? 'LIVE ON WEBSITE' : 'HIDDEN',
    location: {
      storage_location: productRow.storage_location || 'Main Store',
      shelf_code: productRow.shelf_code || '',
      rack_code: productRow.rack_code || '',
      warehouse_stock: warehouseStock,
      store_stock: storeStock,
    },
    size_mode: productRow.size_mode || 'no_size',
    variants,
    last_inventory_update: lastUpdated ? new Date(lastUpdated).toISOString() : null,
    synced_at: new Date().toISOString(),
  };
}

// ── 1. INSTANT BARCODE / QR / SKU / ID PRODUCT VERIFICATION ─────────────────
router.get('/scan/:code', scanLimiter, ...guard, async (req, res) => {
  try {
    const raw = String(req.params.code || '').trim();
    const scanMode = String(req.query.mode || 'single');
    const deviceLabel = String(req.headers['x-device-label'] || 'Android App').slice(0, 120);
    if (!raw) return res.status(400).json({ success: false, status: 'NOT FOUND', message: 'Empty scan code' });

    const bizId = req.snnxBizId;
    const isNum = /^\d+$/.test(raw);
    const upper = raw.toUpperCase();

    // Check product table first (barcode, qr_identifier, sku, product_code, or numeric id)
    let matchedVariantId = null;
    let pRes = await pool.query(
      `SELECT * FROM src_products
       WHERE business_id = $1 AND deleted_at IS NULL
         AND (
           UPPER(COALESCE(barcode, '')) = $2
           OR UPPER(COALESCE(qr_identifier, '')) = $2
           OR UPPER(COALESCE(sku, '')) = $2
           OR UPPER(COALESCE(product_code, '')) = $2
           ${isNum ? 'OR id = $3::int' : ''}
         )
       LIMIT 1`,
      isNum ? [bizId, upper, parseInt(raw, 10)] : [bizId, upper]
    );

    // Fallback: check variant-level barcode, qr_identifier, or sku (tenant-scoped via JOIN)
    if (!pRes.rows.length) {
      const vMatch = await pool.query(
        `SELECT v.id AS variant_id, p.*
         FROM src_product_variants v
         JOIN src_products p ON p.id = v.product_id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL
           AND (
             UPPER(COALESCE(v.barcode, '')) = $2
             OR UPPER(COALESCE(v.qr_identifier, '')) = $2
             OR UPPER(COALESCE(v.sku, '')) = $2
           )
         LIMIT 1`,
        [bizId, upper]
      );
      if (vMatch.rows.length) {
        matchedVariantId = vMatch.rows[0].variant_id;
        pRes = { rows: [vMatch.rows[0]] };
      }
    }

    if (!pRes.rows.length) {
      await pool.query(
        `INSERT INTO src_snnx_scan_logs (business_id, scanned_code, scan_mode, result_status, actor_user_id, actor_name, device_label)
         VALUES ($1, $2, $3, 'NOT FOUND', $4, $5, $6)`,
        [bizId, raw, scanMode, req.user.id, req.user.name || req.user.email, deviceLabel]
      ).catch(() => {});
      return res.status(404).json({
        success: false,
        found: false,
        scanned_code: raw,
        availability_status: 'NOT FOUND',
        message: 'No Shiv Novelty NX product matches this barcode or QR code.',
        synced_at: new Date().toISOString(),
      });
    }

    const card = await fetchFullProductCard(bizId, pRes.rows[0]);
    card.matched_variant_id = matchedVariantId;

    await pool.query(
      `INSERT INTO src_snnx_scan_logs
         (business_id, scanned_code, scan_mode, result_status, product_id, variant_id, product_title, stock_snapshot, actor_user_id, actor_name, device_label)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        bizId, raw, scanMode, card.availability_status,
        card.id, matchedVariantId, card.name, card.available_stock,
        req.user.id, req.user.name || req.user.email, deviceLabel,
      ]
    ).catch(() => {});

    return res.json({ success: true, found: true, scanned_code: raw, product: card });
  } catch (err) {
    console.error('[snnx-app/scan]', err.message);
    return res.status(500).json({ success: false, message: 'Scan verification failed' });
  }
});

// ── 2. SCAN HISTORY ─────────────────────────────────────────────────────────
router.get('/scan-history', ...guard, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10)));
    const r = await pool.query(
      `SELECT id, scanned_code, scan_mode, result_status, product_id, variant_id, product_title,
              stock_snapshot, actor_name, device_label, created_at
       FROM src_snnx_scan_logs
       WHERE business_id = $1
       ORDER BY created_at DESC LIMIT $2`,
      [req.snnxBizId, limit]
    );
    return res.json({ success: true, items: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 3. ATOMIC QUICK INVENTORY ACTIONS (WITH OFFLINE IDEMPOTENCY) ────────────
router.post('/inventory/action', writeLimiter, ...guard, async (req, res) => {
  const {
    product_id, variant_id, action, quantity = 0, reason = '',
    from_location = '', to_location = '', storage_location, shelf_code, rack_code,
    min_stock_threshold, client_txn_id = null,
  } = req.body || {};

  const allowed = ['add', 'reduce', 'correct', 'transfer', 'mark_damaged', 'mark_returned', 'reserve', 'release_reserved', 'update_location', 'update_threshold'];
  if (!allowed.includes(action)) {
    return res.status(400).json({ success: false, message: `Unsupported action: ${action}` });
  }
  const qty = Math.max(0, parseInt(quantity, 10) || 0);
  if (!product_id) return res.status(400).json({ success: false, message: 'product_id is required' });

  const bizId = req.snnxBizId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Idempotency check for queued offline sync
    if (client_txn_id) {
      const dup = await client.query(
        `SELECT id, new_available FROM src_snnx_inventory_txns WHERE business_id = $1 AND client_txn_id = $2 LIMIT 1`,
        [bizId, String(client_txn_id)]
      );
      if (dup.rows.length) {
        await client.query('ROLLBACK');
        return res.json({ success: true, duplicate: true, message: 'Already synchronized', txn_id: dup.rows[0].id });
      }
    }

    const pRes = await client.query(
      `SELECT * FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL FOR UPDATE`,
      [product_id, bizId]
    );
    if (!pRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Product not found in Shiv Novelty NX' });
    }
    const product = pRes.rows[0];

    let vRes;
    if (variant_id) {
      vRes = await client.query(
        `SELECT * FROM src_product_variants WHERE id = $1 AND product_id = $2 FOR UPDATE`,
        [variant_id, product.id]
      );
    } else {
      vRes = await client.query(
        `SELECT * FROM src_product_variants WHERE product_id = $1 ORDER BY sort_order ASC, id ASC LIMIT 1 FOR UPDATE`,
        [product.id]
      );
    }

    let variant = vRes.rows[0];
    if (!variant) {
      const ins = await client.query(
        `INSERT INTO src_product_variants (product_id, size, stock, sku, is_available)
         VALUES ($1, 'NO SIZE', 0, $2, TRUE) RETURNING *`,
        [product.id, product.sku || product.product_code || `SNX-${product.id}`]
      );
      variant = ins.rows[0];
    }

    const prevAvail = Math.max(0, Number(variant.stock || 0));
    const prevRes = Math.max(0, Number(variant.reserved_stock || 0));
    const prevDmg = Math.max(0, Number(variant.damaged_stock || 0));
    const prevWh = Math.max(0, Number(variant.warehouse_stock || product.warehouse_stock || 0));
    const prevSt = Math.max(0, Number(variant.store_stock || product.store_stock || 0));

    let newAvail = prevAvail;
    let newRes = prevRes;
    let newDmg = prevDmg;
    let newWh = prevWh;
    let newSt = prevSt;
    let delta = 0;

    if (action === 'add' || action === 'mark_returned') {
      newAvail = prevAvail + qty;
      newSt = prevSt + qty;
      delta = qty;
    } else if (action === 'reduce') {
      delta = -Math.min(prevAvail, qty);
      newAvail = Math.max(0, prevAvail - qty);
      newSt = Math.max(0, prevSt - qty);
    } else if (action === 'correct') {
      newAvail = qty;
      delta = qty - prevAvail;
    } else if (action === 'mark_damaged') {
      const moved = Math.min(prevAvail, qty);
      newAvail = prevAvail - moved;
      newDmg = prevDmg + moved;
      delta = -moved;
    } else if (action === 'reserve') {
      const moved = Math.min(prevAvail, qty);
      newAvail = prevAvail - moved;
      newRes = prevRes + moved;
      delta = -moved;
    } else if (action === 'release_reserved') {
      const moved = Math.min(prevRes, qty);
      newRes = prevRes - moved;
      newAvail = prevAvail + moved;
      delta = moved;
    } else if (action === 'transfer') {
      const to = String(to_location || '').toLowerCase();
      if (to.includes('store')) {
        const moved = Math.min(prevWh, qty);
        newWh = prevWh - moved;
        newSt = prevSt + moved;
      } else {
        const moved = Math.min(prevSt, qty);
        newSt = prevSt - moved;
        newWh = prevWh + moved;
      }
    }

    await client.query(
      `UPDATE src_product_variants
       SET stock = $1, reserved_stock = $2, damaged_stock = $3,
           warehouse_stock = $4, store_stock = $5,
           is_available = ($1 > 0), updated_at = NOW(),
           storage_location = COALESCE($6, storage_location),
           low_stock_threshold = COALESCE($7, low_stock_threshold)
       WHERE id = $8`,
      [
        newAvail, newRes, newDmg, newWh, newSt,
        storage_location || null,
        min_stock_threshold != null ? Math.max(0, parseInt(min_stock_threshold, 10) || 5) : null,
        variant.id,
      ]
    );

    if (storage_location !== undefined || shelf_code !== undefined || rack_code !== undefined || min_stock_threshold !== undefined || action === 'transfer') {
      await client.query(
        `UPDATE src_products
         SET warehouse_stock = $1, store_stock = $2,
             storage_location = COALESCE($3, storage_location),
             shelf_code = COALESCE($4, shelf_code),
             rack_code = COALESCE($5, rack_code),
             min_stock_threshold = COALESCE($6, min_stock_threshold),
             updated_at = NOW()
         WHERE id = $7 AND business_id = $8`,
        [
          newWh, newSt,
          storage_location ?? null,
          shelf_code ?? null,
          rack_code ?? null,
          min_stock_threshold != null ? Math.max(0, parseInt(min_stock_threshold, 10) || 5) : null,
          product.id, bizId,
        ]
      );
    } else {
      await client.query(`UPDATE src_products SET updated_at = NOW() WHERE id = $1 AND business_id = $2`, [product.id, bizId]);
    }

    const txnRes = await client.query(
      `INSERT INTO src_snnx_inventory_txns
         (business_id, product_id, variant_id, action_type, quantity_delta,
          prev_available, new_available, prev_reserved, new_reserved,
          prev_damaged, new_damaged, prev_warehouse, new_warehouse, prev_store, new_store,
          from_location, to_location, reason, actor_user_id, actor_name, client_txn_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING id, created_at`,
      [
        bizId, product.id, variant.id, action, delta,
        prevAvail, newAvail, prevRes, newRes,
        prevDmg, newDmg, prevWh, newWh, prevSt, newSt,
        from_location || null, to_location || null, reason || `Mobile ${action}`,
        req.user.id, req.user.name || req.user.email, client_txn_id || null,
      ]
    );

    await client.query('COMMIT');
    const updatedProduct = await fetchFullProductCard(bizId, (await pool.query(`SELECT * FROM src_products WHERE id = $1`, [product.id])).rows[0]);
    return res.json({
      success: true,
      txn_id: txnRes.rows[0].id,
      product: updatedProduct,
      synced_at: txnRes.rows[0].created_at,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[snnx-app/inventory/action]', err.message);
    return res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

// ── 4. INVENTORY OVERVIEW & SMART ALERTS ────────────────────────────────────
router.get('/inventory/overview', ...guard, async (req, res) => {
  try {
    const bizId = req.snnxBizId;
    const summaryRes = await pool.query(
      `SELECT
         COUNT(DISTINCT p.id)::int AS total_products,
         COUNT(v.id)::int AS total_variants,
         COALESCE(SUM(GREATEST(v.stock, 0)), 0)::int AS available_stock,
         COALESCE(SUM(GREATEST(COALESCE(v.reserved_stock, 0), 0)), 0)::int AS reserved_stock,
         COALESCE(SUM(GREATEST(COALESCE(v.damaged_stock, 0), 0)), 0)::int AS damaged_stock,
         COALESCE(SUM(GREATEST(v.stock, 0) + GREATEST(COALESCE(v.reserved_stock, 0), 0) + GREATEST(COALESCE(v.damaged_stock, 0), 0)), 0)::int AS total_stock,
         COUNT(DISTINCT p.id) FILTER (WHERE COALESCE(v.stock, 0) > 0 AND COALESCE(v.stock, 0) <= COALESCE(p.min_stock_threshold, 5))::int AS low_stock_count,
         COUNT(DISTINCT p.id) FILTER (WHERE COALESCE(v.stock, 0) <= 0)::int AS out_of_stock_count,
         COALESCE(SUM(GREATEST(v.stock, 0) * COALESCE(v.selling_price, p.price, 0)), 0)::numeric(14,2) AS inventory_value
       FROM src_products p
       LEFT JOIN src_product_variants v ON v.product_id = p.id
       WHERE p.business_id = $1 AND p.deleted_at IS NULL`,
      [bizId]
    );

    const recentTxns = await pool.query(
      `SELECT t.*, p.title AS product_title
       FROM src_snnx_inventory_txns t
       JOIN src_products p ON p.id = t.product_id
       WHERE t.business_id = $1
       ORDER BY t.created_at DESC LIMIT 25`,
      [bizId]
    );

    const lowOutItems = await pool.query(
      `SELECT p.id, p.title, p.product_code, p.sku, p.barcode, p.min_stock_threshold, p.price,
              COALESCE(SUM(v.stock), 0)::int AS available_stock,
              (SELECT image_url FROM src_product_images WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS image
       FROM src_products p
       LEFT JOIN src_product_variants v ON v.product_id = p.id
       WHERE p.business_id = $1 AND p.deleted_at IS NULL
       GROUP BY p.id
       HAVING COALESCE(SUM(v.stock), 0) <= COALESCE(p.min_stock_threshold, 5)
       ORDER BY available_stock ASC, p.updated_at DESC
       LIMIT 40`,
      [bizId]
    );

    return res.json({
      success: true,
      summary: summaryRes.rows[0],
      attention_items: lowOutItems.rows,
      recent_transactions: recentTxns.rows,
      synced_at: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 5. PRODUCT MOVEMENT TIMELINE ────────────────────────────────────────────
router.get('/products/:id/timeline', ...guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT * FROM src_snnx_inventory_txns
       WHERE business_id = $1 AND product_id = $2
       ORDER BY created_at DESC LIMIT 100`,
      [req.snnxBizId, parseInt(req.params.id, 10)]
    );
    return res.json({ success: true, timeline: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 6. BARCODE & QR GENERATION / ASSIGNMENT / DUPLICATE CHECK ───────────────
router.post('/codes/generate', writeLimiter, ...guard, async (req, res) => {
  try {
    const { product_id, variant_id = null, generate_barcode = true, generate_qr = true } = req.body || {};
    const bizId = req.snnxBizId;
    const pRes = await pool.query(`SELECT * FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL`, [product_id, bizId]);
    if (!pRes.rows.length) return res.status(404).json({ success: false, message: 'Product not found' });
    const p = pRes.rows[0];

    let newBarcode = p.barcode;
    let newQr = p.qr_identifier;
    if (generate_barcode && !newBarcode) newBarcode = generateBarcodeCode(p.id, variant_id);
    if (generate_qr && !newQr) newQr = generateQrIdentifier();

    await pool.query(
      `UPDATE src_products SET barcode = COALESCE($1, barcode), qr_identifier = COALESCE($2, qr_identifier), updated_at = NOW()
       WHERE id = $3 AND business_id = $4`,
      [newBarcode, newQr, p.id, bizId]
    );
    if (variant_id) {
      await pool.query(
        `UPDATE src_product_variants SET barcode = COALESCE(barcode, $1), qr_identifier = COALESCE(qr_identifier, $2) WHERE id = $3 AND product_id = $4`,
        [newBarcode, newQr, variant_id, p.id]
      );
    }

    return res.json({ success: true, product_id: p.id, barcode: newBarcode, qr_identifier: newQr });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/codes/assign', writeLimiter, ...guard, async (req, res) => {
  try {
    const { product_id, variant_id = null, code_type, value, reason = 'Manual assignment' } = req.body || {};
    const type = String(code_type || '').toLowerCase();
    if (!['barcode', 'qr'].includes(type)) return res.status(400).json({ success: false, message: 'code_type must be barcode or qr' });
    const cleanVal = String(value || '').trim();
    if (!cleanVal) return res.status(400).json({ success: false, message: 'Code value is required' });

    const bizId = req.snnxBizId;
    const col = type === 'barcode' ? 'barcode' : 'qr_identifier';

    // Duplicate guard inside Shiv Novelty NX
    const dupP = await pool.query(
      `SELECT id, title FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND UPPER(COALESCE(${col}, '')) = UPPER($2) AND id <> $3 LIMIT 1`,
      [bizId, cleanVal, product_id]
    );
    if (dupP.rows.length) {
      return res.status(409).json({
        success: false,
        duplicate: true,
        message: `This ${type} is already assigned to "${dupP.rows[0].title}" (#${dupP.rows[0].id}).`,
      });
    }

    const oldRow = await pool.query(`SELECT ${col} AS old_val FROM src_products WHERE id = $1 AND business_id = $2`, [product_id, bizId]);
    if (!oldRow.rows.length) return res.status(404).json({ success: false, message: 'Product not found' });

    await pool.query(`UPDATE src_products SET ${col} = $1, updated_at = NOW() WHERE id = $2 AND business_id = $3`, [cleanVal, product_id, bizId]);
    if (variant_id) {
      await pool.query(`UPDATE src_product_variants SET ${col} = $1 WHERE id = $2 AND product_id = $3`, [cleanVal, variant_id, product_id]);
    }
    await pool.query(
      `INSERT INTO src_snnx_code_history (business_id, product_id, variant_id, code_type, old_value, new_value, reason, actor_user_id, actor_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [bizId, product_id, variant_id, type, oldRow.rows[0].old_val, cleanVal, reason, req.user.id, req.user.name || req.user.email]
    );

    return res.json({ success: true, product_id, code_type: type, value: cleanVal });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/duplicates', ...guard, async (req, res) => {
  try {
    const bizId = req.snnxBizId;
    const [dupSku, dupBarcode] = await Promise.all([
      pool.query(
        `SELECT UPPER(sku) AS code, COUNT(*)::int AS cnt, array_agg(id) AS product_ids, array_agg(title) AS titles
         FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND sku IS NOT NULL AND sku <> ''
         GROUP BY UPPER(sku) HAVING COUNT(*) > 1`,
        [bizId]
      ),
      pool.query(
        `SELECT UPPER(barcode) AS code, COUNT(*)::int AS cnt, array_agg(id) AS product_ids, array_agg(title) AS titles
         FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND barcode IS NOT NULL AND barcode <> ''
         GROUP BY UPPER(barcode) HAVING COUNT(*) > 1`,
        [bizId]
      ),
    ]);
    return res.json({ success: true, duplicate_skus: dupSku.rows, duplicate_barcodes: dupBarcode.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 7. PHYSICAL INVENTORY AUDIT MODE (DISCREPANCY REPORT ONLY) ──────────────
router.post('/audit/submit', writeLimiter, ...guard, async (req, res) => {
  try {
    const { session_name = `Audit ${new Date().toISOString().slice(0, 10)}`, counts = [] } = req.body || {};
    const bizId = req.snnxBizId;
    const report = [];
    let matched = 0, discrepancy = 0, unknown = 0;

    for (const row of counts) {
      const code = String(row.code || '').trim();
      const physical = parseInt(row.physical_qty, 10) || 0;
      const pRes = await pool.query(
        `SELECT p.id, p.title, p.sku, COALESCE(SUM(v.stock), 0)::int AS system_qty
         FROM src_products p
         LEFT JOIN src_product_variants v ON v.product_id = p.id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL
           AND (UPPER(COALESCE(p.barcode,''))=UPPER($2) OR UPPER(COALESCE(p.qr_identifier,''))=UPPER($2) OR UPPER(COALESCE(p.sku,''))=UPPER($2) OR UPPER(COALESCE(p.product_code,''))=UPPER($2))
         GROUP BY p.id LIMIT 1`,
        [bizId, code]
      );
      if (!pRes.rows.length) {
        unknown++;
        report.push({ code, status: 'UNKNOWN', physical_qty: physical, system_qty: null, diff: null });
        continue;
      }
      const item = pRes.rows[0];
      const diff = physical - item.system_qty;
      if (diff === 0) matched++; else discrepancy++;
      report.push({
        code,
        product_id: item.id,
        title: item.title,
        sku: item.sku,
        system_qty: item.system_qty,
        physical_qty: physical,
        diff,
        status: diff === 0 ? 'MATCHED' : (diff < 0 ? 'SHORTAGE' : 'EXCESS'),
      });
    }

    const ins = await pool.query(
      `INSERT INTO src_snnx_audit_sessions (business_id, session_name, total_scanned, matched_count, discrepancy_count, unknown_count, report_json, actor_user_id, actor_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, created_at`,
      [bizId, session_name, counts.length, matched, discrepancy, unknown, JSON.stringify(report), req.user.id, req.user.name || req.user.email]
    );

    return res.json({
      success: true,
      session_id: ins.rows[0].id,
      summary: { total_scanned: counts.length, matched, discrepancy, unknown },
      report,
      note: 'Audit report saved. System stock was NOT overwritten automatically.',
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/audit/history', ...guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT * FROM src_snnx_audit_sessions WHERE business_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.snnxBizId]
    );
    return res.json({ success: true, sessions: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 8. ORDER PACKING BARCODE VERIFICATION ────────────────────────────────────
router.post('/orders/:id/verify-pack', scanLimiter, ...guard, async (req, res) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    const rawCode = String(req.body?.code || '').trim();
    const bizId = req.snnxBizId;

    const ordRes = await pool.query(`SELECT id, order_id, status FROM src_orders WHERE id = $1 AND business_id = $2`, [orderId, bizId]);
    if (!ordRes.rows.length) return res.status(404).json({ success: false, message: 'Order not found' });

    const itemsRes = await pool.query(
      `SELECT oi.id, oi.product_id, oi.title, oi.quantity, oi.sku, oi.barcode,
              p.sku AS p_sku, p.barcode AS p_barcode, p.qr_identifier AS p_qr, p.product_code
       FROM src_order_items oi
       LEFT JOIN src_products p ON p.id = oi.product_id
       WHERE oi.order_id = $1`,
      [orderId]
    );

    const upper = rawCode.toUpperCase();
    const matchedItem = itemsRes.rows.find((it) =>
      [it.sku, it.barcode, it.p_sku, it.p_barcode, it.p_qr, it.product_code, String(it.product_id)].some(
        (c) => c && String(c).toUpperCase() === upper
      )
    );

    if (!matchedItem) {
      await pool.query(
        `INSERT INTO src_snnx_packing_verifications (business_id, order_id, scanned_code, matched, notes, actor_user_id, actor_name)
         VALUES ($1,$2,$3,FALSE,'Item does not belong to this order',$4,$5)`,
        [bizId, orderId, rawCode, req.user.id, req.user.name || req.user.email]
      ).catch(() => {});
      return res.status(409).json({
        success: false,
        matched: false,
        warning: 'WRONG PRODUCT: Scanned item does NOT belong to this order!',
      });
    }

    const priorCount = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM src_snnx_packing_verifications WHERE business_id = $1 AND order_id = $2 AND order_item_id = $3 AND matched = TRUE`,
      [bizId, orderId, matchedItem.id]
    );
    if (priorCount.rows[0].cnt >= Number(matchedItem.quantity || 1)) {
      return res.status(409).json({
        success: false,
        matched: true,
        duplicate: true,
        warning: `DUPLICATE SCAN: "${matchedItem.title}" (Qty ${matchedItem.quantity}) is already fully verified for this order!`,
      });
    }

    await pool.query(
      `INSERT INTO src_snnx_packing_verifications (business_id, order_id, order_item_id, product_id, scanned_code, matched, notes, actor_user_id, actor_name)
       VALUES ($1,$2,$3,$4,$5,TRUE,'Verified for packing',$6,$7)`,
      [bizId, orderId, matchedItem.id, matchedItem.product_id, rawCode, req.user.id, req.user.name || req.user.email]
    );

    return res.json({
      success: true,
      matched: true,
      item: matchedItem,
      verified_qty: priorCount.rows[0].cnt + 1,
      required_qty: Number(matchedItem.quantity || 1),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 9. BUSINESS DASHBOARD & ANALYTICS ───────────────────────────────────────
router.get('/dashboard', ...guard, async (req, res) => {
  try {
    const bizId = req.snnxBizId;
    const range = String(req.query.range || 'today');
    const dateFilter =
      range === 'yesterday' ? `o.created_at >= CURRENT_DATE - INTERVAL '1 day' AND o.created_at < CURRENT_DATE`
        : range === '7d' ? `o.created_at >= CURRENT_DATE - INTERVAL '7 days'`
        : range === '30d' ? `o.created_at >= CURRENT_DATE - INTERVAL '30 days'`
        : range === 'month' ? `o.created_at >= DATE_TRUNC('month', CURRENT_DATE)`
        : `o.created_at >= CURRENT_DATE`;

    const [salesRes, orderStats, invStats, bestRes, trendRes, customerRes, recentTxns] = await Promise.all([
      pool.query(
        `SELECT COALESCE(SUM(total), 0)::numeric(14,2) AS period_sales, COUNT(*)::int AS period_orders
         FROM src_orders o WHERE o.business_id = $1 AND LOWER(o.status) NOT IN ('cancelled','failed') AND ${dateFilter}`,
        [bizId]
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_orders,
           COUNT(*) FILTER (WHERE LOWER(status) IN ('pending','new','confirmed','processing'))::int AS pending_orders,
           COUNT(*) FILTER (WHERE LOWER(status) IN ('delivered','completed'))::int AS completed_orders,
           COUNT(*) FILTER (WHERE LOWER(status) IN ('returned','refunded'))::int AS returned_orders,
           COALESCE(SUM(total) FILTER (WHERE LOWER(status) NOT IN ('cancelled','failed')), 0)::numeric(14,2) AS total_revenue
         FROM src_orders WHERE business_id = $1`,
        [bizId]
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT p.id)::int AS total_products,
           COALESCE(SUM(GREATEST(v.stock, 0)), 0)::int AS total_units,
           COALESCE(SUM(GREATEST(v.stock, 0) * COALESCE(v.selling_price, p.price, 0)), 0)::numeric(14,2) AS inventory_value,
           COUNT(DISTINCT p.id) FILTER (WHERE COALESCE(v.stock, 0) > 0 AND COALESCE(v.stock, 0) <= COALESCE(p.min_stock_threshold, 5))::int AS low_stock,
           COUNT(DISTINCT p.id) FILTER (WHERE COALESCE(v.stock, 0) <= 0)::int AS out_of_stock
         FROM src_products p LEFT JOIN src_product_variants v ON v.product_id = p.id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL`,
        [bizId]
      ),
      pool.query(
        `SELECT oi.product_id, oi.title, SUM(oi.quantity)::int AS qty_sold, SUM(oi.price * oi.quantity)::numeric(12,2) AS revenue
         FROM src_order_items oi JOIN src_orders o ON o.id = oi.order_id
         WHERE o.business_id = $1 AND LOWER(o.status) NOT IN ('cancelled','failed')
         GROUP BY oi.product_id, oi.title ORDER BY qty_sold DESC LIMIT 5`,
        [bizId]
      ),
      pool.query(
        `SELECT TO_CHAR(DATE(created_at), 'DD Mon') AS label, COALESCE(SUM(total), 0)::numeric(12,2) AS sales
         FROM src_orders WHERE business_id = $1 AND LOWER(status) NOT IN ('cancelled','failed') AND created_at >= CURRENT_DATE - INTERVAL '6 days'
         GROUP BY DATE(created_at) ORDER BY DATE(created_at) ASC`,
        [bizId]
      ),
      pool.query(`SELECT COUNT(*)::int AS total_customers FROM src_users WHERE business_id = $1 AND role = 'user'`, [bizId]),
      pool.query(
        `SELECT t.id, t.action_type, t.quantity_delta, t.reason, t.actor_name, t.created_at, p.title AS product_title
         FROM src_snnx_inventory_txns t JOIN src_products p ON p.id = t.product_id
         WHERE t.business_id = $1 ORDER BY t.created_at DESC LIMIT 10`,
        [bizId]
      ),
    ]);

    return res.json({
      success: true,
      range,
      kpis: {
        period_sales: Number(salesRes.rows[0].period_sales),
        period_orders: salesRes.rows[0].period_orders,
        total_orders: orderStats.rows[0].total_orders,
        pending_orders: orderStats.rows[0].pending_orders,
        completed_orders: orderStats.rows[0].completed_orders,
        returned_orders: orderStats.rows[0].returned_orders,
        total_revenue: Number(orderStats.rows[0].total_revenue),
        total_customers: customerRes.rows[0].total_customers,
        total_products: invStats.rows[0].total_products,
        total_units: invStats.rows[0].total_units,
        inventory_value: Number(invStats.rows[0].inventory_value),
        low_stock: invStats.rows[0].low_stock,
        out_of_stock: invStats.rows[0].out_of_stock,
      },
      best_sellers: bestRes.rows,
      revenue_trend: trendRes.rows,
      recent_transactions: recentTxns.rows,
      synced_at: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 10. ALERTS & STAFF ACTIVITY ─────────────────────────────────────────────
router.get('/alerts', ...guard, async (req, res) => {
  try {
    const bizId = req.snnxBizId;
    const [orders, stock, txns] = await Promise.all([
      pool.query(`SELECT id, order_id, full_name, total, status, created_at FROM src_orders WHERE business_id = $1 ORDER BY created_at DESC LIMIT 10`, [bizId]),
      pool.query(
        `SELECT p.id, p.title, COALESCE(SUM(v.stock), 0)::int AS stock, COALESCE(p.min_stock_threshold, 5)::int AS min_thr
         FROM src_products p LEFT JOIN src_product_variants v ON v.product_id = p.id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL
         GROUP BY p.id HAVING COALESCE(SUM(v.stock), 0) <= COALESCE(p.min_stock_threshold, 5)
         ORDER BY stock ASC LIMIT 15`,
        [bizId]
      ),
      pool.query(
        `SELECT t.id, t.action_type, t.quantity_delta, t.actor_name, t.created_at, p.title
         FROM src_snnx_inventory_txns t JOIN src_products p ON p.id = t.product_id
         WHERE t.business_id = $1 ORDER BY t.created_at DESC LIMIT 10`,
        [bizId]
      ),
    ]);

    const alerts = [
      ...orders.rows.map((o) => ({ type: 'ORDER', title: `Order ${o.order_id}`, subtitle: `${o.full_name} · ₹${o.total} · ${o.status}`, ts: o.created_at })),
      ...stock.rows.map((s) => ({ type: 'INVENTORY', title: s.stock <= 0 ? 'Out of Stock Alert' : 'Low Stock Alert', subtitle: `${s.title} (${s.stock} left)`, ts: new Date().toISOString() })),
      ...txns.rows.map((t) => ({ type: 'SYSTEM', title: `Stock ${t.action_type.toUpperCase()}`, subtitle: `${t.title} (${t.quantity_delta >= 0 ? '+' : ''}${t.quantity_delta}) by ${t.actor_name}`, ts: t.created_at })),
    ].sort((a, b) => new Date(b.ts) - new Date(a.ts));

    return res.json({ success: true, alerts });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/staff-activity', ...guard, async (req, res) => {
  try {
    const bizId = req.snnxBizId;
    const [scans, txns] = await Promise.all([
      pool.query(`SELECT 'SCAN' AS kind, scanned_code AS ref, result_status AS detail, actor_name, created_at FROM src_snnx_scan_logs WHERE business_id = $1 ORDER BY created_at DESC LIMIT 30`, [bizId]),
      pool.query(`SELECT 'STOCK' AS kind, action_type AS ref, reason AS detail, actor_name, created_at FROM src_snnx_inventory_txns WHERE business_id = $1 ORDER BY created_at DESC LIMIT 30`, [bizId]),
    ]);
    const feed = [...scans.rows, ...txns.rows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 50);
    return res.json({ success: true, activity: feed });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 11. AI BUSINESS ASSISTANT (LIVE POSTGRESQL GROUNDED, ZERO MOCKS) ────────
router.post('/ai/ask', ...guard, async (req, res) => {
  try {
    const q = String(req.body?.question || '').trim();
    const ql = q.toLowerCase();
    const bizId = req.snnxBizId;
    if (!q) return res.status(400).json({ success: false, message: 'Question is required' });

    if (/out of stock|zero stock|empty stock/.test(ql)) {
      const r = await pool.query(
        `SELECT p.title, p.sku, COALESCE(SUM(v.stock),0)::int AS stock FROM src_products p LEFT JOIN src_product_variants v ON v.product_id=p.id
         WHERE p.business_id=$1 AND p.deleted_at IS NULL GROUP BY p.id HAVING COALESCE(SUM(v.stock),0) <= 0 LIMIT 20`, [bizId]
      );
      return res.json({ success: true, answer: r.rows.length ? `Out-of-stock products (${r.rows.length}):\n` + r.rows.map((x) => `- ${x.title} (${x.sku || 'No SKU'})`).join('\n') : 'All Shiv Novelty NX products are currently in stock.' });
    }

    if (/low stock|restock|need restock/.test(ql)) {
      const r = await pool.query(
        `SELECT p.title, p.sku, COALESCE(SUM(v.stock),0)::int AS stock, COALESCE(p.min_stock_threshold,5) AS thr
         FROM src_products p LEFT JOIN src_product_variants v ON v.product_id=p.id
         WHERE p.business_id=$1 AND p.deleted_at IS NULL GROUP BY p.id HAVING COALESCE(SUM(v.stock),0) <= COALESCE(p.min_stock_threshold,5) ORDER BY stock ASC LIMIT 20`, [bizId]
      );
      return res.json({ success: true, answer: r.rows.length ? `Products needing restock (${r.rows.length}):\n` + r.rows.map((x) => `- ${x.title}: ${x.stock} left (min ${x.thr})`).join('\n') : 'No products are below minimum stock thresholds right now.' });
    }

    if (/inventory value|total value|stock value/.test(ql)) {
      const r = await pool.query(
        `SELECT COALESCE(SUM(GREATEST(v.stock,0)),0)::int AS units, COALESCE(SUM(GREATEST(v.stock,0)*COALESCE(v.selling_price,p.price,0)),0)::numeric(14,2) AS val
         FROM src_products p LEFT JOIN src_product_variants v ON v.product_id=p.id WHERE p.business_id=$1 AND p.deleted_at IS NULL`, [bizId]
      );
      return res.json({ success: true, answer: `Shiv Novelty NX total available inventory: ${r.rows[0].units} units valued at ₹${Number(r.rows[0].val).toLocaleString('en-IN')}.` });
    }

    if (/order|today|sale|revenue|summary/.test(ql)) {
      const r = await pool.query(
        `SELECT COUNT(*)::int AS total_orders,
                COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today_orders,
                COALESCE(SUM(total) FILTER (WHERE created_at >= CURRENT_DATE AND LOWER(status) NOT IN ('cancelled','failed')),0)::numeric(14,2) AS today_sales,
                COALESCE(SUM(total) FILTER (WHERE LOWER(status) NOT IN ('cancelled','failed')),0)::numeric(14,2) AS total_sales
         FROM src_orders WHERE business_id=$1`, [bizId]
      );
      const s = r.rows[0];
      return res.json({ success: true, answer: `Shiv Novelty NX Business Summary:\n- Today's orders: ${s.today_orders}\n- Today's sales: ₹${Number(s.today_sales).toLocaleString('en-IN')}\n- Total orders: ${s.total_orders}\n- Total revenue: ₹${Number(s.total_sales).toLocaleString('en-IN')}` });
    }

    // SKU / keyword product search fallback
    const term = ql.replace(/how many|available|find|search|product|using|its|sku|stock|show|me/g, '').trim() || q;
    const pr = await pool.query(
      `SELECT p.title, p.sku, p.price, COALESCE(SUM(v.stock),0)::int AS stock
       FROM src_products p LEFT JOIN src_product_variants v ON v.product_id=p.id
       LEFT JOIN src_categories c ON c.id=p.category_id
       WHERE p.business_id=$1 AND p.deleted_at IS NULL
         AND (p.title ILIKE $2 OR COALESCE(p.sku,'') ILIKE $2 OR COALESCE(p.barcode,'') ILIKE $2 OR COALESCE(c.name,'') ILIKE $2)
       GROUP BY p.id LIMIT 10`,
      [bizId, `%${term}%`]
    );
    if (pr.rows.length) {
      return res.json({
        success: true,
        answer: `Found ${pr.rows.length} matching Shiv Novelty NX item(s):\n` + pr.rows.map((x) => `- ${x.title} | SKU: ${x.sku || '—'} | ₹${x.price} | Available: ${x.stock}`).join('\n'),
      });
    }

    return res.json({
      success: true,
      answer: 'Try asking: "Summarize today\'s business", "Show out-of-stock products", "Which products need restocking?", "What is my total inventory value?", or search by SKU/category name.',
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 12. GITHUB RELEASES UPDATE CHECK (CACHED 5 MIN, AUTH-OPTIONAL, SAFE) ────
let _relCache = { data: null, ts: 0 };
router.get('/releases/latest', async (_req, res) => {
  try {
    if (_relCache.data && Date.now() - _relCache.ts < 5 * 60_000) {
      return res.json(_relCache.data);
    }
    const repo = process.env.GITHUB_REPO || 'shriramclothings-blip/shri-ram-clothing-2.0.1';
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ShivNoveltyNX-Updater/1.2' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const r = await fetch(`https://api.github.com/repos/${repo}/releases`, { headers });
    if (!r.ok) return res.json({ success: true, available: false, message: `GitHub API HTTP ${r.status}` });
    const releases = await r.json();
    const snnxRel = (Array.isArray(releases) ? releases : []).find((rel) =>
      String(rel.tag_name || '').toLowerCase().startsWith('snnx-v') && !rel.draft
    );
    if (!snnxRel) return res.json({ success: true, available: false, message: 'No Shiv Novelty NX APK release found yet' });
    const apk = (snnxRel.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk'));
    const shaAsset = (snnxRel.assets || []).find((a) => a.name.toLowerCase().endsWith('.sha256'));
    let sha256 = null;
    if (shaAsset?.browser_download_url) {
      try {
        const s = await fetch(shaAsset.browser_download_url);
        if (s.ok) sha256 = (await s.text()).trim().split(/\s+/)[0];
      } catch (_) {}
    }
    const payload = {
      success: true,
      available: Boolean(apk),
      version: String(snnxRel.tag_name || '').replace(/^snnx-v/i, ''),
      tag: snnxRel.tag_name,
      release_notes: snnxRel.body || '',
      published_at: snnxRel.published_at,
      apk_url: apk?.browser_download_url || null,
      apk_size: apk?.size || 0,
      sha256,
    };
    _relCache = { data: payload, ts: Date.now() };
    return res.json(payload);
  } catch (err) {
    return res.json({ success: true, available: false, error: err.message });
  }
});

// ── 13. CATEGORIES (STRICTLY SHIV NOVELTY NX) ──────────────────────────────
router.get('/categories', ...guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, name, slug, parent_id, is_active, sort_order
       FROM src_categories
       WHERE business_id = $1 AND is_active = TRUE
       ORDER BY COALESCE(parent_id, 0) ASC, sort_order ASC, name ASC`,
      [req.snnxBizId]
    );
    return res.json({ success: true, categories: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 14. FULL PRODUCT LIST, DETAIL, CREATE, UPDATE, IMAGE UPLOAD & DELETE ────
router.get('/products', ...guard, async (req, res) => {
  try {
    const bizId = req.snnxBizId;
    const search = String(req.query.search || '').trim();
    const params = [bizId];
    let where = `p.business_id = $1 AND p.deleted_at IS NULL`;
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (p.title ILIKE $2 OR COALESCE(p.sku,'') ILIKE $2 OR COALESCE(p.barcode,'') ILIKE $2 OR COALESCE(p.qr_identifier,'') ILIKE $2 OR COALESCE(p.product_code,'') ILIKE $2 OR COALESCE(c.name,'') ILIKE $2)`;
    }
    const r = await pool.query(
      `SELECT p.*, c.name AS category_name,
              (SELECT image_url FROM src_product_images WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS primary_image,
              COALESCE((SELECT SUM(GREATEST(v.stock,0)) FROM src_product_variants v WHERE v.product_id = p.id), 0)::int AS available_stock,
              COALESCE((SELECT SUM(GREATEST(COALESCE(v.reserved_stock,0),0)) FROM src_product_variants v WHERE v.product_id = p.id), 0)::int AS reserved_stock,
              COALESCE((SELECT SUM(GREATEST(COALESCE(v.damaged_stock,0),0)) FROM src_product_variants v WHERE v.product_id = p.id), 0)::int AS damaged_stock
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE ${where}
       ORDER BY p.updated_at DESC, p.id DESC
       LIMIT 200`,
      params
    );
    const products = r.rows.map((row) => {
      const price = Number(row.price || 0);
      const disc = Number(row.discount_percent || 0);
      const selling = disc > 0 ? Math.round(price * (1 - disc / 100)) : price;
      const avail = Number(row.available_stock || 0);
      const resv = Number(row.reserved_stock || 0);
      const minThr = Number(row.min_stock_threshold || 5);
      return {
        id: row.id,
        name: row.title,
        description: row.description || '',
        product_code: row.product_code || `SNX-${row.id}`,
        sku: row.sku || row.product_code || `SNX-${row.id}`,
        barcode: row.barcode || null,
        qr_identifier: row.qr_identifier || null,
        category_id: row.category_id,
        category: row.category_name || 'Uncategorized',
        selling_price: selling,
        price,
        mrp: Number(row.mrp || price || selling),
        discount_percent: disc,
        purchase_price: Number(row.purchase_price || 0),
        gst_rate: Number(row.gst_rate || 0),
        hsn_code: row.hsn_code || null,
        available_stock: avail,
        reserved_stock: resv,
        damaged_stock: Number(row.damaged_stock || 0),
        total_stock: avail + resv + Number(row.damaged_stock || 0),
        warehouse_stock: Number(row.warehouse_stock || 0),
        store_stock: Number(row.store_stock || 0),
        min_stock_threshold: minThr,
        storage_location: row.storage_location || 'Main Store',
        shelf_code: row.shelf_code || '',
        rack_code: row.rack_code || '',
        size_mode: row.size_mode || 'no_size',
        status: row.status || 'approved',
        online_visible: row.website_visible !== false && String(row.status) === 'approved',
        availability_status: computeAvailability({ status: row.status, available: avail, reserved: resv, minThreshold: minThr }),
        image: row.primary_image || null,
        updated_at: row.updated_at,
      };
    });
    return res.json({ success: true, products });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/products/:id', ...guard, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const r = await pool.query(`SELECT * FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL`, [id, req.snnxBizId]);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Product not found' });
    const product = await fetchFullProductCard(req.snnxBizId, r.rows[0]);
    return res.json({ success: true, product });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/products', writeLimiter, ...guard, async (req, res) => {
  const b = req.body || {};
  const title = String(b.name || b.title || '').trim();
  if (!title) return res.status(400).json({ success: false, message: 'Product name is required' });

  const bizId = req.snnxBizId;
  const price = Math.max(0, Number(b.mrp || b.price || b.selling_price || 0));
  const sellingPrice = Math.max(0, Number(b.selling_price || price));
  const discPct = price > 0 && sellingPrice < price
    ? Math.round(((price - sellingPrice) / price) * 100)
    : Math.max(0, Number(b.discount_percent || 0));
  const sizeMode = ['no_size', 'free_size', 'standard_size', 'multiple_sizes'].includes(b.size_mode)
    ? b.size_mode
    : 'no_size';
  const minThr = Math.max(0, parseInt(b.min_stock_threshold ?? 5, 10) || 5);
  const whStock = Math.max(0, parseInt(b.warehouse_stock ?? 0, 10) || 0);
  const stStock = Math.max(0, parseInt(b.store_stock ?? 0, 10) || 0);
  const variantsInput = Array.isArray(b.variants) && b.variants.length
    ? b.variants
    : [{
        size: sizeMode === 'free_size' ? 'FREE SIZE' : sizeMode === 'standard_size' ? 'STANDARD SIZE' : 'NO SIZE',
        stock: Math.max(0, parseInt(b.initial_stock ?? b.stock ?? (whStock + stStock), 10) || 0),
        selling_price: sellingPrice,
        mrp: price,
        sku: b.sku || null,
        barcode: b.barcode || null,
      }];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Duplicate barcode check before insert
    const rawBc = b.barcode ? String(b.barcode).trim() : null;
    if (rawBc) {
      const dup = await client.query(
        `SELECT id, title FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND UPPER(COALESCE(barcode,'')) = UPPER($2) LIMIT 1`,
        [bizId, rawBc]
      );
      if (dup.rows.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ success: false, message: `Barcode "${rawBc}" already belongs to "${dup.rows[0].title}".` });
      }
    }

    const tempCode = `SNX${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const ins = await client.query(
      `INSERT INTO src_products (
         business_id, seller_id, title, description, category_id, price, mrp, discount_percent,
         purchase_price, gst_rate, hsn_code, product_code, sku, barcode, qr_identifier,
         size_mode, status, website_visible, warehouse_stock, store_stock,
         storage_location, shelf_code, rack_code, min_stock_threshold, created_from_channel
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,'snnx_android')
       RETURNING *`,
      [
        bizId, req.user.id, title, String(b.description || ''),
        b.category_id ? parseInt(b.category_id, 10) : null,
        price, price, discPct,
        Math.max(0, Number(b.purchase_price || 0)),
        Math.max(0, Number(b.gst_rate || 0)),
        b.hsn_code ? String(b.hsn_code).trim() : null,
        tempCode,
        b.sku ? String(b.sku).trim() : tempCode,
        rawBc,
        b.qr_identifier ? String(b.qr_identifier).trim() : generateQrIdentifier(),
        sizeMode,
        b.status || 'approved',
        b.online_visible !== false,
        whStock, stStock,
        b.storage_location || 'Main Store',
        b.shelf_code || '',
        b.rack_code || '',
        minThr,
      ]
    );
    const created = ins.rows[0];
    const finalBarcode = rawBc || generateBarcodeCode(created.id);
    if (!rawBc) {
      await client.query(`UPDATE src_products SET barcode = $1 WHERE id = $2`, [finalBarcode, created.id]);
      created.barcode = finalBarcode;
    }

    let totalStock = 0;
    for (let i = 0; i < variantsInput.length; i++) {
      const v = variantsInput[i];
      const vSize = String(v.size || 'NO SIZE').trim() || 'NO SIZE';
      const vStock = Math.max(0, parseInt(v.stock ?? 0, 10) || 0);
      totalStock += vStock;
      const vSku = v.sku ? String(v.sku).trim() : `${created.sku}${variantsInput.length > 1 ? `-${vSize.replace(/\s+/g, '')}` : ''}`;
      const vBc = v.barcode ? String(v.barcode).trim() : (i === 0 ? finalBarcode : generateBarcodeCode(created.id, i + 1));
      await client.query(
        `INSERT INTO src_product_variants (
           product_id, size, stock, sku, barcode, qr_identifier, variant_label,
           mrp, selling_price, warehouse_stock, store_stock, is_available, sort_order, low_stock_threshold
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          created.id, vSize, vStock, vSku, vBc, generateQrIdentifier(),
          v.variant_label || vSize,
          Number(v.mrp || price), Number(v.selling_price || sellingPrice),
          i === 0 ? whStock : 0, i === 0 ? stStock : vStock,
          vStock > 0, i, minThr,
        ]
      );
    }

    await client.query(
      `INSERT INTO src_snnx_inventory_txns (business_id, product_id, action_type, quantity_delta, prev_available, new_available, reason, actor_user_id, actor_name)
       VALUES ($1,$2,'add',$3,0,$3,'Initial stock on product creation',$4,$5)`,
      [bizId, created.id, totalStock, req.user.id, req.user.name || req.user.email]
    );

    await client.query('COMMIT');
    const card = await fetchFullProductCard(bizId, created);
    return res.status(201).json({ success: true, product: card });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[snnx-app/POST products]', err.message);
    return res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

router.put('/products/:id', writeLimiter, ...guard, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const b = req.body || {};
  const bizId = req.snnxBizId;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(`SELECT * FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL FOR UPDATE`, [id, bizId]);
    if (!existingRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    const cur = existingRes.rows[0];

    const newBc = b.barcode !== undefined ? (String(b.barcode || '').trim() || null) : cur.barcode;
    if (newBc && newBc !== cur.barcode) {
      const dup = await client.query(
        `SELECT id, title FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND UPPER(COALESCE(barcode,'')) = UPPER($2) AND id <> $3 LIMIT 1`,
        [bizId, newBc, id]
      );
      if (dup.rows.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ success: false, message: `Barcode already assigned to "${dup.rows[0].title}".` });
      }
      await client.query(
        `INSERT INTO src_snnx_code_history (business_id, product_id, code_type, old_value, new_value, reason, actor_user_id, actor_name)
         VALUES ($1,$2,'barcode',$3,$4,'Edited via Android app',$5,$6)`,
        [bizId, id, cur.barcode, newBc, req.user.id, req.user.name || req.user.email]
      );
    }

    const mrpVal = b.mrp !== undefined ? Math.max(0, Number(b.mrp)) : Number(cur.mrp || cur.price || 0);
    const sellVal = b.selling_price !== undefined ? Math.max(0, Number(b.selling_price)) : Number(cur.price || mrpVal);
    const discPct = mrpVal > 0 && sellVal < mrpVal ? Math.round(((mrpVal - sellVal) / mrpVal) * 100) : Math.max(0, Number(b.discount_percent ?? cur.discount_percent ?? 0));

    const upd = await client.query(
      `UPDATE src_products SET
         title = COALESCE($1, title),
         description = COALESCE($2, description),
         category_id = COALESCE($3, category_id),
         price = $4,
         mrp = $5,
         discount_percent = $6,
         purchase_price = COALESCE($7, purchase_price),
         gst_rate = COALESCE($8, gst_rate),
         hsn_code = COALESCE($9, hsn_code),
         sku = COALESCE($10, sku),
         barcode = $11,
         qr_identifier = COALESCE($12, qr_identifier),
         size_mode = COALESCE($13, size_mode),
         status = COALESCE($14, status),
         website_visible = COALESCE($15, website_visible),
         warehouse_stock = COALESCE($16, warehouse_stock),
         store_stock = COALESCE($17, store_stock),
         storage_location = COALESCE($18, storage_location),
         shelf_code = COALESCE($19, shelf_code),
         rack_code = COALESCE($20, rack_code),
         min_stock_threshold = COALESCE($21, min_stock_threshold),
         updated_at = NOW()
       WHERE id = $22 AND business_id = $23
       RETURNING *`,
      [
        b.name || b.title || null,
        b.description !== undefined ? String(b.description) : null,
        b.category_id ? parseInt(b.category_id, 10) : null,
        mrpVal, mrpVal, discPct,
        b.purchase_price !== undefined ? Math.max(0, Number(b.purchase_price)) : null,
        b.gst_rate !== undefined ? Math.max(0, Number(b.gst_rate)) : null,
        b.hsn_code !== undefined ? String(b.hsn_code).trim() : null,
        b.sku ? String(b.sku).trim() : null,
        newBc,
        b.qr_identifier ? String(b.qr_identifier).trim() : null,
        b.size_mode || null,
        b.status || null,
        b.online_visible !== undefined ? Boolean(b.online_visible) : null,
        b.warehouse_stock !== undefined ? Math.max(0, parseInt(b.warehouse_stock, 10) || 0) : null,
        b.store_stock !== undefined ? Math.max(0, parseInt(b.store_stock, 10) || 0) : null,
        b.storage_location !== undefined ? String(b.storage_location) : null,
        b.shelf_code !== undefined ? String(b.shelf_code) : null,
        b.rack_code !== undefined ? String(b.rack_code) : null,
        b.min_stock_threshold !== undefined ? Math.max(0, parseInt(b.min_stock_threshold, 10) || 5) : null,
        id, bizId,
      ]
    );

    await client.query('COMMIT');
    const card = await fetchFullProductCard(bizId, upd.rows[0]);
    return res.json({ success: true, product: card });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

router.post('/products/:id/image', writeLimiter, ...guard, uploadProduct.single('image'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const bizId = req.snnxBizId;
    const pRes = await pool.query(`SELECT id FROM src_products WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL`, [id, bizId]);
    if (!pRes.rows.length) return res.status(404).json({ success: false, message: 'Product not found' });
    if (!req.file?.path) return res.status(400).json({ success: false, message: 'No image file received' });

    const imageUrl = req.file.path;
    const existing = await pool.query(`SELECT COUNT(*)::int AS cnt FROM src_product_images WHERE product_id = $1`, [id]);
    const isPrimary = req.body?.is_primary === 'true' || existing.rows[0].cnt === 0;
    if (isPrimary) {
      await pool.query(`UPDATE src_product_images SET is_primary = FALSE WHERE product_id = $1`, [id]);
    }
    const ins = await pool.query(
      `INSERT INTO src_product_images (product_id, image_url, is_primary, sort_order)
       VALUES ($1, $2, $3, $4) RETURNING id, image_url, is_primary`,
      [id, imageUrl, isPrimary, existing.rows[0].cnt]
    );
    await pool.query(`UPDATE src_products SET updated_at = NOW() WHERE id = $1`, [id]);
    return res.status(201).json({ success: true, image: ins.rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/products/:id', writeLimiter, ...guard, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const r = await pool.query(
      `UPDATE src_products SET deleted_at = NOW(), website_visible = FALSE, updated_at = NOW()
       WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL RETURNING id`,
      [id, req.snnxBizId]
    );
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Product not found' });
    return res.json({ success: true, deleted_id: id });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── 15. ORDERS, STATUS UPDATES, CUSTOMERS & INVOICES ────────────────────────
router.get('/orders', ...guard, async (req, res) => {
  try {
    const statusFilter = String(req.query.status || '').trim().toLowerCase();
    const params = [req.snnxBizId];
    let where = `o.business_id = $1`;
    if (statusFilter && statusFilter !== 'all') {
      params.push(statusFilter);
      where += ` AND LOWER(o.status) = $2`;
    }
    const r = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.mobile, o.email, o.address, o.city, o.state, o.pincode,
              o.subtotal, o.discount_amount, o.delivery_charge, o.total, o.status, o.payment_status,
              o.payment_method, o.invoice_number, o.tracking_id, o.courier_name, o.created_at,
              COALESCE(
                (SELECT json_agg(json_build_object('id', oi.id, 'product_id', oi.product_id, 'title', oi.title, 'quantity', oi.quantity, 'price', oi.price, 'sku', oi.sku, 'image_url', oi.image_url))
                 FROM src_order_items oi WHERE oi.order_id = o.id), '[]'::json
              ) AS items
       FROM src_orders o WHERE ${where}
       ORDER BY o.created_at DESC LIMIT 100`,
      params
    );
    return res.json({ success: true, orders: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.patch('/orders/:id/status', writeLimiter, ...guard, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const status = String(req.body?.status || '').trim().toLowerCase();
    const valid = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
    if (!valid.includes(status)) return res.status(400).json({ success: false, message: 'Invalid order status' });

    const r = await pool.query(
      `UPDATE src_orders SET status = $1, updated_at = NOW(),
         packed_at = CASE WHEN $1 = 'packed' THEN COALESCE(packed_at, NOW()) ELSE packed_at END,
         shipped_at = CASE WHEN $1 = 'shipped' THEN COALESCE(shipped_at, NOW()) ELSE shipped_at END,
         delivered_at = CASE WHEN $1 = 'delivered' THEN COALESCE(delivered_at, NOW()) ELSE delivered_at END
       WHERE id = $2 AND business_id = $3 RETURNING id, order_id, status`,
      [status, id, req.snnxBizId]
    );
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Order not found' });
    return res.json({ success: true, order: r.rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/customers', ...guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.created_at,
              COUNT(o.id)::int AS order_count,
              COALESCE(SUM(o.total) FILTER (WHERE LOWER(o.status) NOT IN ('cancelled','failed')), 0)::numeric(14,2) AS total_spent
       FROM src_users u
       LEFT JOIN src_orders o ON o.user_id = u.id AND o.business_id = $1
       WHERE u.business_id = $1 AND u.role = 'user'
       GROUP BY u.id ORDER BY total_spent DESC, u.created_at DESC LIMIT 200`,
      [req.snnxBizId]
    );
    return res.json({ success: true, customers: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/invoices', ...guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id AS db_order_id, order_id, invoice_number, full_name, mobile, total, status, payment_status, created_at
       FROM src_orders
       WHERE business_id = $1 AND invoice_number IS NOT NULL
       ORDER BY created_at DESC LIMIT 100`,
      [req.snnxBizId]
    );
    return res.json({ success: true, invoices: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

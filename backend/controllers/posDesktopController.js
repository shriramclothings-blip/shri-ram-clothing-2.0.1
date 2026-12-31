'use strict';

const crypto = require('crypto');
const XLSX = require('xlsx');
const { pool, logAudit } = require('../config/db');
const { adjustVariantStock, sortVariants, buildProductVariantBundle, resolveVariantPricing } = require('../services/SizeManagementService');
const { ensureOrderInvoiceReady } = require('./invoiceController');
const { generateInvoicePDF, getCompanySettings } = require('../services/invoiceGenerator');
const { sendMail } = require('../services/mailService');
const { orderInvoiceEmail } = require('../services/emailTemplates');
const whatsappService = require('../services/whatsappService');
const realtime = require('../realtime');
const EmployeePrivilegeService = require('../services/EmployeePrivilegeService');
const { getEffectiveBusinessId } = require('../middleware/tenant');
let invalidateCache = null;
try { invalidateCache = require('../services/cacheService').invalidate; } catch {}

const hasPerm = (user, perm) => {
  if (!user) return false;
  if (['super_admin', 'admin'].includes(user.role)) return true;
  if (user.role === 'business_owner' && String(perm).startsWith('erp.')) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
};

const getBusinessId = (req) => getEffectiveBusinessId(req);
const getStoreId = (req) => req.tenant?.store_id || req.user?.store_id || null;

function composeBillingAddress({ address, billing_address, city, state, pincode }) {
  const street = String(billing_address || address || '').trim();
  const c = String(city || '').trim();
  const s = String(state || '').trim();
  const p = String(pincode || '').trim();
  const parts = [];
  if (street) parts.push(street);
  if (c && (!street || !street.toLowerCase().includes(c.toLowerCase()))) parts.push(c);
  if (s && p) {
    if (!street || !street.toLowerCase().includes(p.toLowerCase())) parts.push(`${s} - ${p}`);
  } else if (s) {
    if (!street || !street.toLowerCase().includes(s.toLowerCase())) parts.push(s);
  } else if (p && (!street || !street.toLowerCase().includes(p.toLowerCase()))) {
    parts.push(p);
  }
  return parts.join(', ');
}

const { getPublicSiteUrl, resolvePublicInvoiceUrl } = require('../utils/publicUrls');

const getSiteUrl = () => getPublicSiteUrl();

const emitRealtime = (businessId, event, payload) => {
  try {
    const io = realtime.get?.();
    if (!io) return;
    io.to(`business:${businessId || 1}`).emit(event, { ...payload, timestamp: new Date().toISOString() });
    if (event === 'pos:sale_completed' || event === 'stock:updated') {
      io.of('/monitor').emit('activity', { type: event, ...payload });
    }
  } catch { /* non-blocking */ }
};

function resolveDateRange(range = 'today', start = null, end = null) {
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (range === 'custom' && start && end) {
    return { from: startOfDay(new Date(start)), to: endOfDay(new Date(end)) };
  }
  if (range === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { from: startOfDay(y), to: endOfDay(y) };
  }
  if (range === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { from: startOfDay(d), to: endOfDay(now) };
  }
  if (range === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { from: startOfDay(d), to: endOfDay(now) };
  }
  if (range === 'month') {
    return { from: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0), to: endOfDay(now) };
  }
  if (range === 'prev_month') {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const last = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { from: first, to: last };
  }
  return { from: startOfDay(now), to: endOfDay(now) };
}

async function generateUniquePosNumbers(client) {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const pad2 = (n) => String(n).padStart(2, '0');
  const ts = `${String(d.getFullYear()).slice(-2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}`;
  const rand6 = () => String(Math.floor(100000 + Math.random() * 900000));
  const rand4 = () => String(Math.floor(1000 + Math.random() * 9000));

  const bill_no = `BILL-${ymd}-${rand6()}`;
  const order_id = `POS-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  let invoice_number = `INV-${ts}${rand4()}`;
  const chk = await client.query('SELECT 1 FROM src_orders WHERE invoice_number=$1 LIMIT 1', [invoice_number]);
  if (chk.rows.length) {
    invoice_number = `INV-${ts}${String(Date.now()).slice(-4)}`;
  }
  return { bill_no, order_id, invoice_number };
}

// ─── 1. Dashboard Overview (Unified Online + In-Store) ────────────────────────
const getDashboard = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { range = 'today', start, end } = req.query;
    const { from, to } = resolveDateRange(range, start, end);

    const [
      salesAgg,
      todayAgg,
      refundsAgg,
      paymentRows,
      invAgg,
      recentPos,
      recentOnline,
      recentInvoices,
      recentRefunds,
      recentCustomers,
      recentlySold,
    ] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(total) FILTER (WHERE status NOT IN ('cancelled','refunded')), 0) AS combined_revenue,
           COALESCE(SUM(total) FILTER (WHERE COALESCE(sales_channel,'WEBSITE') = 'WEBSITE' AND status NOT IN ('cancelled','refunded')), 0) AS online_sales,
           COALESCE(SUM(total) FILTER (WHERE sales_channel = 'POS' AND status NOT IN ('cancelled','refunded')), 0) AS instore_sales,
           COUNT(*) FILTER (WHERE COALESCE(sales_channel,'WEBSITE') = 'WEBSITE' AND status NOT IN ('cancelled','refunded')) AS online_orders,
           COUNT(*) FILTER (WHERE sales_channel = 'POS' AND status NOT IN ('cancelled','refunded')) AS pos_transactions,
           COALESCE(SUM(discount_amount) FILTER (WHERE status NOT IN ('cancelled','refunded')), 0) AS total_discounts
         FROM src_orders
         WHERE business_id = $1 AND created_at BETWEEN $2 AND $3`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(total) FILTER (WHERE status NOT IN ('cancelled','refunded')), 0) AS today_total
         FROM src_orders
         WHERE business_id = $1 AND created_at >= date_trunc('day', NOW())`,
        [businessId]
      ),
      pool.query(
        `SELECT COALESCE(SUM(total_amount), 0) AS total_refunds, COUNT(*) AS refund_count
         FROM src_erp_returns
         WHERE business_id = $1 AND created_at BETWEEN $2 AND $3`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT
           LOWER(COALESCE(payment_method, 'other')) AS method,
           payment_status,
           split_payment,
           total
         FROM src_orders
         WHERE business_id = $1 AND created_at BETWEEN $2 AND $3 AND status NOT IN ('cancelled')`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND status='approved') AS total_products,
           COALESCE((SELECT SUM(stock) FROM src_product_variants v JOIN src_products p ON p.id=v.product_id WHERE p.business_id = $1 AND p.deleted_at IS NULL AND COALESCE(v.is_available,TRUE)=TRUE), 0) AS total_stock,
           (SELECT COUNT(*) FROM src_product_variants v JOIN src_products p ON p.id=v.product_id WHERE p.business_id = $1 AND p.deleted_at IS NULL AND COALESCE(v.is_available,TRUE)=TRUE AND v.stock > 0 AND v.stock <= 5) AS low_stock_variants,
           (SELECT COUNT(*) FROM src_product_variants v JOIN src_products p ON p.id=v.product_id WHERE p.business_id = $1 AND p.deleted_at IS NULL AND v.stock <= 0) AS out_of_stock_variants`,
        [businessId]
      ),
      pool.query(
        `SELECT o.id, o.order_id, o.invoice_number, o.total, o.payment_method, o.payment_status, o.status,
                o.full_name, o.mobile, o.created_at, s.bill_no, u.name AS cashier_name
         FROM src_orders o
         LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
         LEFT JOIN src_users u ON u.id = o.cashier_id
         WHERE o.business_id = $1 AND o.sales_channel = 'POS'
         ORDER BY o.created_at DESC LIMIT 8`,
        [businessId]
      ),
      pool.query(
        `SELECT o.id, o.order_id, o.invoice_number, o.total, o.payment_method, o.payment_status, o.status,
                o.full_name, o.mobile, o.created_at
         FROM src_orders o
         WHERE o.business_id = $1 AND COALESCE(o.sales_channel,'WEBSITE') = 'WEBSITE'
         ORDER BY o.created_at DESC LIMIT 8`,
        [businessId]
      ),
      pool.query(
        `SELECT id, order_id, invoice_number, sales_channel, full_name, total, payment_method, payment_status, invoice_generated_at, created_at
         FROM src_orders WHERE business_id = $1 AND invoice_number IS NOT NULL
         ORDER BY COALESCE(invoice_generated_at, created_at) DESC LIMIT 8`,
        [businessId]
      ),
      pool.query(
        `SELECT r.id, r.return_no, r.return_type, r.total_amount, r.created_at, s.bill_no
         FROM src_erp_returns r LEFT JOIN src_erp_sales s ON s.id = r.original_sale_id
         WHERE r.business_id = $1 ORDER BY r.created_at DESC LIMIT 6`,
        [businessId]
      ),
      pool.query(
        `SELECT id, customer_code, name, phone, email, loyalty_points, created_at
         FROM src_erp_customers WHERE business_id = $1 ORDER BY created_at DESC LIMIT 6`,
        [businessId]
      ),
      pool.query(
        `SELECT oi.product_id, oi.title, oi.size, SUM(oi.quantity)::INT AS qty_sold, MAX(o.created_at) AS last_sold_at
         FROM src_order_items oi
         JOIN src_orders o ON o.id = oi.order_id
         WHERE o.business_id = $1 AND o.status NOT IN ('cancelled')
         GROUP BY oi.product_id, oi.title, oi.size
         ORDER BY MAX(o.created_at) DESC LIMIT 6`,
        [businessId]
      ),
    ]);

    const sa = salesAgg.rows[0];
    const txCount = Number(sa.pos_transactions || 0) + Number(sa.online_orders || 0);
    const combinedRevenue = Number(sa.combined_revenue || 0);

    const payments = { cash: 0, upi: 0, card: 0, bank_transfer: 0, other: 0, pending: 0 };
    for (const row of paymentRows.rows) {
      const amt = Number(row.total || 0);
      if (row.payment_status !== 'paid') {
        payments.pending += amt;
        continue;
      }
      if (Array.isArray(row.split_payment) && row.split_payment.length > 0) {
        for (const sp of row.split_payment) {
          const m = String(sp.method || 'other').toLowerCase();
          const a = Number(sp.amount || 0);
          if (m.includes('cash')) payments.cash += a;
          else if (m.includes('upi')) payments.upi += a;
          else if (m.includes('card')) payments.card += a;
          else if (m.includes('bank') || m.includes('transfer') || m.includes('neft')) payments.bank_transfer += a;
          else payments.other += a;
        }
      } else {
        const m = row.method;
        if (m === 'cash' || m === 'cod') payments.cash += amt;
        else if (m === 'upi') payments.upi += amt;
        else if (m === 'card') payments.card += amt;
        else if (m === 'bank_transfer' || m === 'netbanking') payments.bank_transfer += amt;
        else payments.other += amt;
      }
    }

    const lowStockList = await pool.query(
      `SELECT v.id AS variant_id, p.id AS product_id, p.product_code, p.title, v.size, v.sku, v.barcode, v.stock
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE p.business_id = $1 AND p.deleted_at IS NULL AND COALESCE(v.is_available,TRUE)=TRUE AND v.stock <= 5
       ORDER BY v.stock ASC, p.title ASC LIMIT 12`,
      [businessId]
    );

    res.json({
      range,
      sales: {
        today_total: Number(todayAgg.rows[0]?.today_total || 0),
        online_sales: Number(sa.online_sales || 0),
        instore_sales: Number(sa.instore_sales || 0),
        combined_revenue: combinedRevenue,
        pos_transactions: Number(sa.pos_transactions || 0),
        online_orders: Number(sa.online_orders || 0),
        avg_transaction_value: txCount > 0 ? Math.round(combinedRevenue / txCount) : 0,
        total_discounts: Number(sa.total_discounts || 0),
        total_refunds: Number(refundsAgg.rows[0]?.total_refunds || 0),
      },
      sales_overview: {
        today_total_sales: Number(todayAgg.rows[0]?.today_total || 0),
        online_sales: Number(sa.online_sales || 0),
        pos_sales: Number(sa.instore_sales || 0),
        combined_revenue: combinedRevenue,
        pos_transactions: Number(sa.pos_transactions || 0),
        online_orders: Number(sa.online_orders || 0),
        avg_transaction_value: txCount > 0 ? Math.round(combinedRevenue / txCount) : 0,
        total_discounts: Number(sa.total_discounts || 0),
        total_refunds: Number(refundsAgg.rows[0]?.total_refunds || 0),
      },
      payments,
      payment_overview: payments,
      inventory: {
        total_products: Number(invAgg.rows[0]?.total_products || 0),
        total_stock: Number(invAgg.rows[0]?.total_stock || 0),
        low_stock_count: Number(invAgg.rows[0]?.low_stock_variants || 0),
        out_of_stock_count: Number(invAgg.rows[0]?.out_of_stock_variants || 0),
        low_stock_items: lowStockList.rows,
        recently_sold: recentlySold.rows,
      },
      inventory_overview: {
        total_products: Number(invAgg.rows[0]?.total_products || 0),
        total_available_stock: Number(invAgg.rows[0]?.total_stock || 0),
        low_stock_variants: Number(invAgg.rows[0]?.low_stock_variants || 0),
        out_of_stock_variants: Number(invAgg.rows[0]?.out_of_stock_variants || 0),
      },
      transactions: {
        recent_pos: recentPos.rows,
        recent_online: recentOnline.rows,
        recent_invoices: recentInvoices.rows,
        recent_refunds: recentRefunds.rows,
        recent_customers: recentCustomers.rows,
      },
      recent_orders: [...recentPos.rows, ...recentOnline.rows]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 12),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 2. Central Product Catalogue (Website + Variants + Barcodes) ──────────────
const getCatalog = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { q = '', category = '', gender = '', size = '', color = '', page = 1, limit = 60 } = req.query;
    const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 60));
    const offset = (Math.max(1, parseInt(page, 10) || 1) - 1) * lim;

    // POS does not apply GST — always 0
    const defaultGst = 0;

    const conds = ['p.business_id = $1', 'p.deleted_at IS NULL', "p.status = 'approved'"];
    const params = [businessId];
    let idx = 2;

    if (q.trim()) {
      params.push(`%${q.trim()}%`);
      const qExact = q.trim();
      params.push(qExact);
      conds.push(`(
        p.title ILIKE $${idx} OR p.product_code ILIKE $${idx} OR c.name ILIKE $${idx}
        OR EXISTS (
          SELECT 1 FROM src_product_variants vx
          WHERE vx.product_id = p.id AND (vx.barcode = $${idx + 1} OR vx.sku ILIKE $${idx})
        )
      )`);
      idx += 2;
    }
    if (category && category !== 'all') {
      params.push(category);
      conds.push(`(c.slug = $${idx} OR LOWER(c.name) = LOWER($${idx}))`);
      idx++;
    }
    if (gender && gender !== 'all') {
      params.push(gender.toLowerCase());
      conds.push(`LOWER(p.gender) = $${idx}`);
      idx++;
    }
    if (size) {
      params.push(size.trim());
      conds.push(`EXISTS (SELECT 1 FROM src_product_variants vs WHERE vs.product_id = p.id AND UPPER(vs.size) = UPPER($${idx}) AND vs.stock > 0)`);
      idx++;
    }
    if (color) {
      params.push(`%${color.trim()}%`);
      conds.push(`(
        p.primary_colour ILIKE $${idx} OR p.colour_family ILIKE $${idx}
        OR EXISTS (SELECT 1 FROM src_product_colours pc WHERE pc.product_id = p.id AND pc.color_name ILIKE $${idx})
        OR EXISTS (SELECT 1 FROM src_product_variants vc WHERE vc.product_id = p.id AND COALESCE(vc.color,'') ILIKE $${idx})
      )`);
      idx++;
    }

    const where = conds.join(' AND ');
    const sql = `
      SELECT p.id, p.title, p.description, p.price, p.mrp, p.discount_percent, p.product_code,
             p.gender, p.status, p.size_system, p.fit_type, p.primary_colour, p.colour_family,
             p.hex_colour, p.fabric, p.style, p.updated_at,
             c.id AS category_id, c.name AS category_name, c.slug AS category_slug,
             (SELECT image_url FROM src_product_images img WHERE img.product_id=p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS primary_image
      FROM src_products p
      LEFT JOIN src_categories c ON c.id = p.category_id
      WHERE ${where}
      ORDER BY p.is_featured DESC, p.id DESC
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    params.push(lim, offset);

    const [pRes, catRes] = await Promise.all([
      pool.query(sql, params),
      pool.query('SELECT id, name, slug, gender FROM src_categories WHERE business_id = $1 ORDER BY name ASC', [businessId]),
    ]);

    const productIds = pRes.rows.map(r => r.id);
    const variantsByProduct = new Map();
    const imagesByProduct = new Map();
    const coloursByProduct = new Map();
    if (productIds.length) {
      const [vRes, iRes, cRes] = await Promise.all([
        pool.query(`SELECT * FROM src_product_variants WHERE product_id = ANY($1::int[]) ORDER BY sort_order ASC, id ASC`, [productIds]),
        pool.query(`SELECT * FROM src_product_images WHERE product_id = ANY($1::int[]) ORDER BY is_primary DESC, sort_order ASC, id ASC`, [productIds]),
        pool.query(`SELECT * FROM src_product_colours WHERE product_id = ANY($1::int[]) ORDER BY sort_order ASC, id ASC`, [productIds]).catch(() => ({ rows: [] })),
      ]);
      for (const v of vRes.rows) {
        if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
        variantsByProduct.get(v.product_id).push(v);
      }
      for (const img of iRes.rows) {
        if (!imagesByProduct.has(img.product_id)) imagesByProduct.set(img.product_id, []);
        imagesByProduct.get(img.product_id).push(img);
      }
      for (const col of cRes.rows) {
        if (!coloursByProduct.has(col.product_id)) coloursByProduct.set(col.product_id, []);
        coloursByProduct.get(col.product_id).push(col);
      }
    }

    const products = pRes.rows.map(p => {
      const imgs = imagesByProduct.get(p.id) || [];
      const bundle = buildProductVariantBundle(p, imgs, variantsByProduct.get(p.id) || [], coloursByProduct.get(p.id) || []);
      const vars = bundle.variants;
      const totalStock = vars.reduce((s, v) => s + (v.is_available !== false ? Number(v.stock || 0) : 0), 0);
      const mrp = Number(p.mrp || p.price || 0);
      const disc = Number(p.discount_percent || 0);
      const sellingPrice = disc > 0 ? Math.round(Number(p.price || mrp) * (1 - disc / 100)) : Number(p.price || mrp);
      return {
        ...p,
        category: p.category_name || 'Apparel',
        sku: p.product_code || '',
        size_type: p.size_system || 'letter',
        mrp,
        discount_price: disc > 0 ? sellingPrice : null,
        selling_price: sellingPrice,
        gst_rate: defaultGst,
        total_stock: totalStock,
        images: imgs.length ? imgs.map(im => im.image_url) : (p.primary_image ? [p.primary_image] : []),
        images_meta: imgs,
        images_by_color: bundle.images_by_color,
        colours: bundle.colours,
        size_summary: bundle.size_summary,
        variants: vars,
      };
    });

    res.json({ products, categories: catRes.rows, default_gst_rate: defaultGst });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 3. Exact Barcode / SKU Scanner Lookup ────────────────────────────────────
const lookupByCode = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const code = String(req.params.code || '').trim();
    if (!code) return res.status(400).json({ message: 'Barcode or SKU is required' });

    const vRes = await pool.query(
      `SELECT v.*, p.title, p.price, p.mrp AS prod_mrp, p.discount_percent, p.product_code,
              p.primary_colour, p.hex_colour, p.gender, p.size_system, c.name AS category_name,
              COALESCE(
                (SELECT img.image_url FROM src_product_images img
                 WHERE img.product_id = p.id
                   AND (
                     (v.color_id IS NOT NULL AND img.color_id = v.color_id)
                     OR (NULLIF(v.color,'') IS NOT NULL AND LOWER(COALESCE(img.color_name,'')) = LOWER(v.color))
                   )
                 ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1),
                (SELECT image_url FROM src_product_images img WHERE img.product_id=p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1)
              ) AS primary_image
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.business_id = $2 AND p.deleted_at IS NULL
         AND (v.barcode = $1 OR UPPER(v.sku) = UPPER($1) OR UPPER(p.product_code) = UPPER($1))
       ORDER BY (v.barcode = $1) DESC, (UPPER(v.sku) = UPPER($1)) DESC, v.stock DESC
       LIMIT 1`,
      [code, businessId]
    );

    if (!vRes.rows.length) {
      return res.status(404).json({ message: `No product or variant matched "${code}"` });
    }
    const row = vRes.rows[0];
    const pricing = resolveVariantPricing({ price: row.price, mrp: row.prod_mrp, discount_percent: row.discount_percent }, row);
    const unitPrice = pricing.selling_price;

    res.json({
      variant: {
        id: row.id,
        product_id: row.product_id,
        size: row.size,
        color: row.color || row.primary_colour || null,
        color_id: row.color_id || null,
        color_hex: row.color_hex || row.hex_colour || null,
        stock: Number(row.stock || 0),
        sku: row.sku,
        barcode: row.barcode,
        is_available: row.is_available !== false,
        extra_price: Number(row.extra_price || 0),
        mrp: pricing.mrp,
        selling_price: unitPrice,
        variant_price: unitPrice,
        image_url: row.primary_image || null,
      },
      product: {
        id: row.product_id,
        product_code: row.product_code,
        title: row.title,
        category_name: row.category_name,
        primary_colour: row.color || row.primary_colour,
        hex_colour: row.color_hex || row.hex_colour || null,
        primary_image: row.primary_image,
        images: row.primary_image ? [row.primary_image] : [],
        mrp: pricing.mrp,
        price: pricing.mrp,
        discount_percent: pricing.discount_percent,
        discount_price: pricing.discount_percent > 0 ? unitPrice : null,
        selling_price: unitPrice,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 4. Atomic Unified POS Checkout (Central Variant Stock + Order + Invoice) ──
const executePosSaleTx = async (client, payload, actorUser) => {
  const businessId = payload.business_id || actorUser?.business_id || 1;
  const storeId = payload.store_id || actorUser?.store_id || null;
  const cashierId = payload.cashier_id || actorUser?.id || null;

  const {
    idempotency_key,
    device_id = null,
    pos_device_code = null,
    counter_id = null,
    session_id = null,
    items = [],
    payment_method = 'cash',
    split_payment = payload.split_payments || [],
    upi_confirmed = false,
    payment_reference = null,
    cash_received = null,
    customer_id = payload.customer?.id || null,
    customer_name = payload.customer?.name || '',
    customer_phone = payload.customer?.phone || '',
    customer_email = payload.customer?.email || '',
    discount_amount = payload.discount ?? 0,
    gst_rate = payload.tax_rate ?? 5,
    tax_included = true,
    notes = '',
    employee_verification = null,
  } = payload;

  if (!Array.isArray(items) || !items.length) {
    throw Object.assign(new Error('Cart is empty'), { status: 400 });
  }

  // Payment confirmation safety check for UPI (Section 11)
  const pmLower = String(payment_method).toLowerCase();
  const hasUpiSplit = Array.isArray(split_payment) && split_payment.some(s => String(s.method).toLowerCase() === 'upi' && Number(s.amount) > 0);
  if ((pmLower === 'upi' || hasUpiSplit) && !upi_confirmed && !String(payment_reference || '').trim()) {
    throw Object.assign(new Error('UPI transaction requires explicit confirmation or UTR reference before completing sale'), { status: 400 });
  }

  // Idempotency protection
  if (idempotency_key) {
    const dupRes = await client.query(
      `SELECT s.*, o.id AS ord_db_id, o.order_id AS ord_code, o.invoice_number, o.invoice_token
       FROM src_erp_sales s
       LEFT JOIN src_orders o ON o.id = s.order_id
       WHERE s.idempotency_key = $1 LIMIT 1`,
      [idempotency_key]
    );
    if (dupRes.rows.length) {
      return {
        deduplicated: true,
        duplicate: true,
        sale: dupRes.rows[0],
        order: { id: dupRes.rows[0].ord_db_id, order_id: dupRes.rows[0].ord_code, invoice_number: dupRes.rows[0].invoice_number },
      };
    }
  }

  // Authoritative Server-Side Pricing, Variant Verification & Stock Lock
  let subtotal = 0;
  let itemDiscounts = 0;
  const resolvedItems = [];

  for (const it of items) {
    const qty = Math.max(1, parseInt(it.quantity ?? it.qty, 10) || 1);
    const variantId = parseInt(it.variant_id, 10);
    if (!variantId) {
      throw Object.assign(new Error(`Missing size variant_id for "${it.title || 'item'}"`), { status: 400 });
    }

    const vRes = await client.query(
      `SELECT v.*, p.title AS prod_title, p.price AS base_price, p.mrp AS prod_mrp, p.discount_percent,
              p.primary_colour, p.hex_colour, p.product_code,
              COALESCE(
                (SELECT img.image_url FROM src_product_images img
                 WHERE img.product_id = p.id
                   AND (
                     (v.color_id IS NOT NULL AND img.color_id = v.color_id)
                     OR (NULLIF(v.color,'') IS NOT NULL AND LOWER(COALESCE(img.color_name,'')) = LOWER(v.color))
                   )
                 ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1),
                (SELECT image_url FROM src_product_images img WHERE img.product_id=p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1)
              ) AS image_url
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE v.id = $1 AND p.deleted_at IS NULL
       FOR UPDATE OF v`,
      [variantId]
    );
    if (!vRes.rows.length) {
      throw Object.assign(new Error(`Variant #${variantId} not found`), { status: 404 });
    }
    const v = vRes.rows[0];
    if (v.is_available === false) {
      throw Object.assign(new Error(`${[v.color, v.size].filter(Boolean).join(' / ')} of "${v.prod_title}" is currently disabled`), { status: 400 });
    }
    if (Number(v.stock) < qty) {
      throw Object.assign(new Error(`Insufficient stock for "${v.prod_title}" (${[v.color, v.size].filter(Boolean).join(' / ')}): requested ${qty}, available ${v.stock}`), { status: 409, conflict: { variant_id: v.id, size: v.size, color: v.color || null, available: Number(v.stock), requested: qty } });
    }

    const catalogUnit = resolveVariantPricing({ price: v.base_price, mrp: v.prod_mrp, discount_percent: v.discount_percent }, v).selling_price;
    const rawOverride = it.custom_unit_price ?? it.override_price ?? it.unit_price ?? it.price;
    const hasCustomPrice =
      rawOverride !== undefined &&
      rawOverride !== null &&
      rawOverride !== '' &&
      Number.isFinite(Number(rawOverride)) &&
      Number(rawOverride) >= 0;
    const finalUnit = hasCustomPrice ? Math.round(Number(rawOverride) * 100) / 100 : catalogUnit;

    const lineGross = finalUnit * qty;
    const lineDisc = Math.max(0, Math.min(lineGross, Number(it.discount_amount ?? it.discount ?? 0)));
    subtotal += lineGross;
    itemDiscounts += lineDisc;

    resolvedItems.push({
      product_id: v.product_id,
      variant_id: v.id,
      title: v.prod_title,
      size: v.size,
      color: v.color || v.primary_colour || null,
      color_hex: v.color_hex || v.hex_colour || null,
      sku: v.sku || v.product_code || null,
      barcode: v.barcode || null,
      image_url: v.image_url || null,
      quantity: qty,
      price: finalUnit,
      unit_price: finalUnit,
      discount_amount: lineDisc,
      line_total: lineGross - lineDisc,
    });
  }

  const invoiceDiscount = Math.max(0, Number(discount_amount || 0));
  let totalDiscount = Math.min(subtotal, itemDiscounts + invoiceDiscount);
  let netPayableBeforeTax = Math.max(0, subtotal - totalDiscount);

  let empElig = null;
  let empCalc = null;
  let empBenefitUserId = null;
  let empBenefitCardId = null;
  let empBenefitCode = null;
  let empDiscountPct = 0;
  let empDiscountAmt = 0;
  let discountType = totalDiscount > 0 ? 'manual' : null;

  if (employee_verification && employee_verification.employee_id) {
    if (!hasPerm(actorUser, 'employee_benefits.verify_pos') && !hasPerm(actorUser, 'erp.manage_pos') && !hasPerm(actorUser, 'erp.manage_users')) {
      throw Object.assign(new Error('Cashier lacks permission to apply Employee Privilege Discount'), { status: 403 });
    }
    empElig = await EmployeePrivilegeService.evaluateEmployeeEligibility(client, parseInt(employee_verification.employee_id, 10), {
      cardId: employee_verification.card_id ? parseInt(employee_verification.card_id, 10) : null,
      channel: 'website_pos',
    });
    if (!empElig.eligible) {
      await EmployeePrivilegeService.writePrivilegeAudit(pool, {
        actorId: actorUser?.id || null,
        actorName: actorUser?.name || null,
        employeeId: parseInt(employee_verification.employee_id, 10),
        action: 'pos_checkout_ineligible_rejected',
        severity: empElig.securityAlert ? 'security_alert' : 'warning',
        channel: 'website_pos',
        details: { reason: empElig.reason, desktop_pos: true },
      });
      throw Object.assign(new Error(empElig.reason), { status: 403 });
    }
    if (empElig.settings.require_cashier_identity_confirmation && !employee_verification.cashier_confirmed_identity) {
      throw Object.assign(new Error('Cashier must confirm cardholder identity match before completing sale'), { status: 400 });
    }

    empCalc = await EmployeePrivilegeService.calculateDiscountForItems(
      client,
      empElig,
      resolvedItems.map((ri) => ({ product_id: ri.product_id, price: ri.unit_price, quantity: ri.quantity }))
    );
    if (empCalc.applied && empCalc.discount_amount > 0) {
      empBenefitUserId = empElig.employee.id;
      empBenefitCardId = empElig.card?.id || null;
      empBenefitCode = empElig.employee.employee_code || `EMP-${String(empElig.employee.id).padStart(5, '0')}`;
      empDiscountPct = empCalc.discount_percent;
      empDiscountAmt = empCalc.discount_amount;
      totalDiscount = empDiscountAmt;
      netPayableBeforeTax = empCalc.final_payable_amount;
      discountType = 'employee_privilege';

      for (let i = 0; i < resolvedItems.length; i++) {
        const lineInfo = empCalc.items_breakdown?.[i];
        if (lineInfo) {
          resolvedItems[i].discount_amount = lineInfo.discount_amount;
          resolvedItems[i].line_total = lineInfo.net_amount;
        }
      }
    }
  }

  // Non-GST POS rule: GST & tax_amount are always strictly 0
  const gstPct = 0;
  const taxAmount = 0;
  const grandTotal = netPayableBeforeTax;

  if (Array.isArray(split_payment) && split_payment.length > 0) {
    const splitSum = split_payment.reduce((s, sp) => s + Number(sp.amount || 0), 0);
    if (Math.abs(splitSum - grandTotal) > 1) {
      throw Object.assign(new Error(`Split payments (₹${splitSum}) must equal payable total (₹${grandTotal})`), { status: 400 });
    }
  }

  const cashPortion = pmLower === 'cash'
    ? grandTotal
    : Array.isArray(split_payment)
      ? split_payment.filter(s => String(s.method).toLowerCase() === 'cash').reduce((a, b) => a + Number(b.amount || 0), 0)
      : 0;
  const cashRecNum = cash_received !== null && cash_received !== undefined && cash_received !== '' ? Number(cash_received) : null;
  const changeReturned = (cashRecNum !== null && cashPortion > 0) ? Math.max(0, cashRecNum - cashPortion) : 0;

  // Resolve or auto-register Customer without duplicates
  let resolvedCustomerId = customer_id || null;
  let finalName = String(customer_name || '').trim() || 'Walk-in Customer';
  let finalPhone = String(customer_phone || '').trim() || '';
  let finalEmail = String(customer_email || '').trim() || '';
  let custAddr = String(payload.customer?.address || '').trim();
  let custCity = String(payload.customer?.city || '').trim();
  let custState = String(payload.customer?.state || '').trim();
  let custPincode = String(payload.customer?.pincode || '').trim();

  if (resolvedCustomerId) {
    const cr = await client.query('SELECT id, name, phone, email, address, city, state, pincode FROM src_erp_customers WHERE id=$1 LIMIT 1', [resolvedCustomerId]);
    if (cr.rows.length) {
      finalName = cr.rows[0].name || finalName;
      finalPhone = cr.rows[0].phone || finalPhone;
      finalEmail = cr.rows[0].email || finalEmail;
      custAddr = custAddr || String(cr.rows[0].address || '').trim();
      custCity = custCity || String(cr.rows[0].city || '').trim();
      custState = custState || String(cr.rows[0].state || '').trim();
      custPincode = custPincode || String(cr.rows[0].pincode || '').trim();
    }
  } else if (finalPhone || finalEmail) {
    const matchRes = await client.query(
      `SELECT id, name, phone, email, address, city, state, pincode FROM src_erp_customers
       WHERE business_id = $1 AND ((phone IS NOT NULL AND phone != '' AND phone = $2) OR (email IS NOT NULL AND email != '' AND LOWER(email) = LOWER($3)))
       LIMIT 1`,
      [businessId, finalPhone || '__none__', finalEmail || '__none__']
    );
    if (matchRes.rows.length) {
      resolvedCustomerId = matchRes.rows[0].id;
      finalName = matchRes.rows[0].name || finalName;
      custAddr = custAddr || String(matchRes.rows[0].address || '').trim();
      custCity = custCity || String(matchRes.rows[0].city || '').trim();
      custState = custState || String(matchRes.rows[0].state || '').trim();
      custPincode = custPincode || String(matchRes.rows[0].pincode || '').trim();
    } else if (finalName !== 'Walk-in Customer' || finalPhone || finalEmail) {
      const custCode = `CUST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const insCust = await client.query(
        `INSERT INTO src_erp_customers (business_id, customer_code, name, phone, email, address, city, state, pincode, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE) RETURNING id`,
        [businessId, custCode, finalName, finalPhone || null, finalEmail || null, custAddr || null, custCity || null, custState || null, custPincode || null]
      );
      resolvedCustomerId = insCust.rows[0].id;
    }
  }

  // Link matching website user if any (optional, non-failing)
  let linkedUserId = null;
  if (finalEmail || finalPhone) {
    const uRes = await client.query(
      `SELECT id FROM src_users WHERE (email IS NOT NULL AND LOWER(email)=LOWER($1)) OR (phone IS NOT NULL AND phone=$2) LIMIT 1`,
      [finalEmail || '__none__', finalPhone || '__none__']
    );
    linkedUserId = uRes.rows[0]?.id || null;
  }

  // Resolve exact Store + Billing Counter & Billing Address BEFORE creating sale/order
  let counterInfo = {};
  if (counter_id) {
    const cRes = await client.query('SELECT * FROM src_pos_counters WHERE id=$1 LIMIT 1', [counter_id]).catch(() => ({ rows: [] }));
    counterInfo = cRes.rows[0] || {};
  }
  const effectiveStoreId = storeId || counterInfo.store_id || null;
  const storeRowRes = effectiveStoreId
    ? await client.query('SELECT id, name, store_code, address, city, state, pincode, phone, email FROM src_stores WHERE id=$1 LIMIT 1', [effectiveStoreId]).catch(() => ({ rows: [] }))
    : await client.query('SELECT id, name, store_code, address, city, state, pincode, phone, email FROM src_stores WHERE business_id=$1 ORDER BY id ASC LIMIT 1', [businessId]).catch(() => ({ rows: [] }));
  const storeInfo = storeRowRes.rows[0] || {};
  const coInfo = await getCompanySettings().catch(() => ({}));

  const resolvedStoreId = effectiveStoreId || storeInfo.id || null;
  const resolvedStoreName = String(payload.store_name || storeInfo.name || coInfo.company_name || 'Shri Ram Clothings').trim();
  const resolvedCounterName = counterInfo.counter_name
    ? (counterInfo.counter_code ? `${counterInfo.counter_code} — ${counterInfo.counter_name}` : counterInfo.counter_name)
    : (payload.counter_name || (pos_device_code ? `POS Counter (${pos_device_code})` : 'Main Billing Counter'));

  const counterBillingStreet = String(
    counterInfo.billing_address ||
    payload.counter_billing_address ||
    storeInfo.address ||
    payload.store_address ||
    coInfo.address_line1 ||
    coInfo.address ||
    'Silver Square Link, Near Sravan Choukdi'
  ).trim();
  const counterCity = String(counterInfo.city || payload.counter_city || storeInfo.city || coInfo.city || 'Bharuch').trim();
  const counterState = String(counterInfo.state || payload.counter_state || storeInfo.state || coInfo.state || 'Gujarat').trim();
  const counterPincode = String(counterInfo.pincode || payload.counter_pincode || storeInfo.pincode || coInfo.pincode || '392001').trim();
  const resolvedBillingCounterAddress = composeBillingAddress({
    address: counterBillingStreet,
    city: counterCity,
    state: counterState,
    pincode: counterPincode,
  });

  const { bill_no, order_id, invoice_number } = await generateUniquePosNumbers(client);

  // Create canonical src_erp_sales row
  const saleRes = await client.query(
    `INSERT INTO src_erp_sales
       (business_id, store_id, customer_id, cashier_id, session_id, pos_device_id, counter_id, pos_device_code,
        counter_name, billing_counter_address,
        bill_no, invoice_number, channel, source, payment_method, split_payment,
        discount_amount, tax_amount, round_off, total, cash_received, change_returned,
        payment_reference, notes, status, payment_status, sync_status, idempotency_key,
        employee_benefit_user_id, employee_benefit_card_id, employee_benefit_code,
        employee_discount_percent, employee_discount_amount, discount_type, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pos','pos',$13,$14::jsonb,$15,$16,0,$17,$18,$19,$20,$21,'completed','paid','synced',$22,$23,$24,$25,$26,$27,$28,COALESCE($29::timestamptz, NOW()))
     RETURNING *`,
    [
      businessId, resolvedStoreId, resolvedCustomerId, cashierId, session_id || null, device_id || null, counter_id || null, pos_device_code || null,
      resolvedCounterName, resolvedBillingCounterAddress,
      bill_no, invoice_number, pmLower, JSON.stringify(Array.isArray(split_payment) ? split_payment : []),
      totalDiscount, taxAmount, grandTotal, cashRecNum, changeReturned,
      payment_reference || null, notes || null, idempotency_key || null,
      empBenefitUserId, empBenefitCardId, empBenefitCode, empDiscountPct, empDiscountAmt, discountType,
      payload.created_at || null,
    ]
  );
  const sale = saleRes.rows[0];

  const ordEmail = finalEmail || storeInfo.email || coInfo.email || coInfo.support_email || 'pos-counter@shriramclothings.in';
  const ordAddress = custAddr || resolvedBillingCounterAddress;
  const ordCity = custAddr ? (custCity || counterCity) : '';
  const ordState = custAddr ? (custState || counterState) : '';
  const ordPincode = custAddr ? (custPincode || counterPincode) : '';

  // Create canonical src_orders row so POS order appears in central Admin Orders + Invoice Engine
  const orderRes = await client.query(
    `INSERT INTO src_orders
       (order_id, user_id, business_id, store_id, subtotal, discount_amount, tax_amount, total,
        free_delivery_applied, delivery_charge, payment_method, payment_status, status,
        full_name, mobile, email, address, city, state, pincode, notes,
        sales_channel, source, cashier_id, pos_device_id, counter_id, pos_device_code, pos_sale_id,
        store_name, counter_name, billing_counter_address,
        split_payment, payment_reference, cash_received, change_returned,
        invoice_number, invoice_generated_at,
        employee_benefit_user_id, employee_benefit_card_id, employee_benefit_code,
        employee_discount_percent, employee_discount_amount, discount_type,
        created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,0,$9,'paid','delivered',$10,$11,$12,$13,$14,$15,$16,$17,'POS','POS',$18,$19,$20,$21,$22,$23,$24,$25,$26::jsonb,$27,$28,$29,$30,NOW(),$31,$32,$33,$34,$35,$36,COALESCE($37::timestamp, NOW()),NOW())
     RETURNING *`,
    [
      order_id, linkedUserId, businessId, resolvedStoreId, subtotal, totalDiscount, taxAmount, grandTotal,
      pmLower, finalName, finalPhone || 'Counter Sale', ordEmail, ordAddress, ordCity, ordState, ordPincode, notes || null,
      cashierId, device_id || null, counter_id || null, pos_device_code || null, sale.id,
      resolvedStoreName, resolvedCounterName, resolvedBillingCounterAddress,
      JSON.stringify(Array.isArray(split_payment) ? split_payment : []), payment_reference || null, cashRecNum, changeReturned,
      invoice_number,
      empBenefitUserId, empBenefitCardId, empBenefitCode, empDiscountPct, empDiscountAmt, discountType,
      payload.created_at || null,
    ]
  );
  const order = orderRes.rows[0];

  await client.query('UPDATE src_erp_sales SET order_id=$1 WHERE id=$2', [order.id, sale.id]);

  if (empBenefitUserId && empCalc?.applied) {
    await EmployeePrivilegeService.recordPrivilegeTransaction(client, {
      employee: empElig.employee,
      card: empElig.card,
      orderId: order.id,
      posSaleId: sale.id,
      orderRef: order.order_id,
      purchaseChannel: 'website_pos',
      calculation: { ...empCalc, final_payable_amount: grandTotal },
      verificationMethod: ['qr', 'barcode', 'manual'].includes(employee_verification?.verification_method)
        ? employee_verification.verification_method
        : 'manual',
      cashierUser: actorUser,
      paymentStatus: 'paid',
      metadata: {
        bill_no,
        invoice_number,
        pos_device_code,
        counter_name: resolvedCounterName,
        self_purchase_flagged: Boolean(actorUser?.id && Number(actorUser.id) === Number(empBenefitUserId)),
        desktop_pos: true,
      },
    });
  }

  // Insert line items + atomically deduct variant stock via SizeManagementService
  const affectedVariantIds = [];
  for (const it of resolvedItems) {
    await client.query(
      `INSERT INTO src_order_items (order_id, product_id, variant_id, title, size, color, color_hex, sku, barcode, discount_amount, price, quantity, image_url, business_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [order.id, it.product_id, it.variant_id, it.title, it.size, it.color, it.color_hex, it.sku, it.barcode, it.discount_amount, it.unit_price, it.quantity, it.image_url, businessId]
    );
    await client.query(
      `INSERT INTO src_erp_sale_items (sale_id, product_id, variant_id, title, sku, size, color, quantity, unit_price, discount_amount, line_total)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [sale.id, it.product_id, it.variant_id, it.title, it.sku, it.size, it.color, it.quantity, it.unit_price, it.discount_amount, it.line_total]
    );

    await adjustVariantStock(client, {
      variantId: it.variant_id,
      delta: -it.quantity,
      reason: 'pos_sale',
      referenceType: 'order',
      referenceId: order.order_id,
      actorId: cashierId,
    });
    affectedVariantIds.push(it.variant_id);
  }

  // Record cash drawer movement on active shift
  if (session_id && cashPortion > 0) {
    await client.query(
      `INSERT INTO src_pos_cash_movements (business_id, store_id, session_id, movement_type, amount, reason, reference_id, created_by)
       VALUES ($1,$2,$3,'sale',$4,$5,$6,$7)`,
      [businessId, storeId, session_id, cashPortion, `POS Bill ${bill_no}`, order.order_id, cashierId]
    ).catch(() => {});
  }

  // Loyalty points
  if (resolvedCustomerId) {
    const pts = Math.floor(grandTotal / 100);
    if (pts > 0) {
      await client.query(
        'UPDATE src_erp_customers SET loyalty_points = loyalty_points + $1, updated_at = NOW() WHERE id = $2',
        [pts, resolvedCustomerId]
      ).catch(() => {});
    }
  }

  // Audit logs
  await logAudit(client, {
    adminId: cashierId,
    action: 'pos.checkout_completed',
    targetType: 'order',
    targetId: order.id,
    details: `${bill_no} / ${order.order_id} (${resolvedItems.length} items, ₹${grandTotal})`,
  });
  await client.query(
    `INSERT INTO src_pos_audit_events (business_id, device_id, actor_user_id, event_type, ref_type, ref_id, detail)
     VALUES ($1,$2,$3,'pos.sale_completed','order',$4,$5)`,
    [businessId, device_id || null, cashierId, order.order_id, `${bill_no} ₹${grandTotal} (${pmLower})`]
  ).catch(() => {});

  return {
    deduplicated: false,
    sale: { ...sale, order_id: order.id },
    order,
    items: resolvedItems,
    affectedVariantIds,
    finalEmail,
    finalPhone,
  };
};

const checkoutSale = async (req, res) => {
  const businessId = getBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await executePosSaleTx(
      client,
      {
        ...req.body,
        business_id: businessId,
        store_id: req.posDevice?.store_id || getStoreId(req),
        device_id: req.posDevice?.id || req.body.device_id || null,
        pos_device_code: req.posDevice?.device_code || req.body.pos_device_code || null,
        counter_id: req.posDevice?.counter_id || req.body.counter_id || null,
      },
      req.user
    );
    await client.query('COMMIT');

    if (out.deduplicated) {
      return res.json({ message: 'Sale already processed (idempotent)', ...out });
    }

    const ready = await ensureOrderInvoiceReady(out.order.id).catch(() => null);
    const finalOrder = { ...out.order, ...(ready || {}) };

    emitRealtime(businessId, 'stock:updated', { variant_ids: out.affectedVariantIds, source: 'POS' });
    emitRealtime(businessId, 'pos:sale_completed', {
      order_id: finalOrder.order_id,
      bill_no: out.sale.bill_no,
      total: finalOrder.total,
      channel: 'POS',
    });
    const posBiz = require('../services/businessEventService');
    posBiz.recordBusinessEvent({
      idempotencyKey: `pos.sale_created:${out.sale.id}`,
      eventType: 'pos.sale_created',
      source: 'pos',
      title: `POS Bill — ${out.sale.bill_no}`,
      message: `${finalOrder.full_name || 'Walk-in Customer'} · ₹${posBiz.formatCurrency(finalOrder.total)} · ${(finalOrder.payment_method || 'CASH').toUpperCase()}`,
      entityType: 'order',
      entityId: String(finalOrder.order_id || out.sale.bill_no),
      actorUserId: req.user?.id || null,
      metadata: { saleId: out.sale.id, dbOrderId: finalOrder.id, billNo: out.sale.bill_no, total: finalOrder.total },
    }).catch(() => {});
    if (finalOrder.invoice_number) {
      posBiz.recordBusinessEvent({
        idempotencyKey: `invoice.created:${finalOrder.id}:${finalOrder.invoice_number}`,
        eventType: 'invoice.created',
        source: 'pos',
        title: `POS Invoice Ready — ${finalOrder.invoice_number}`,
        message: `Bill ${out.sale.bill_no} · ₹${posBiz.formatCurrency(finalOrder.total)}`,
        entityType: 'invoice',
        entityId: String(finalOrder.invoice_number),
        actorUserId: req.user?.id || null,
        metadata: { dbOrderId: finalOrder.id, saleId: out.sale.id },
      }).catch(() => {});
    }
    if (invalidateCache) invalidateCache('products:*').catch(() => {});

    // Optional instant Email / WhatsApp invoice delivery (non-blocking response status included)
    const commStatus = {
      email: false,
      whatsapp: false,
      whatsapp_error: null,
      whatsapp_mode_used: null,
      whatsapp_sender_phone: null,
      wa_me_url: null,
    };
    if ((req.body.send_email && out.finalEmail) || (req.body.send_whatsapp && out.finalPhone)) {
      try {
        const { pdfBuffer } = await (async () => {
          const { doc } = await generateInvoicePDF(finalOrder.id);
          const chunks = [];
          doc.on('data', c => chunks.push(c));
          await new Promise((r, j) => { doc.on('end', r); doc.on('error', j); doc.end(); });
          return { pdfBuffer: Buffer.concat(chunks) };
        })();
        const company = await getCompanySettings();
        const baseUrl = getSiteUrl();

        if (req.body.send_email && out.finalEmail) {
          const emailData = { ...finalOrder, items: out.items };
          const html = orderInvoiceEmail(emailData, company, baseUrl);
          commStatus.email = await sendMail(
            out.finalEmail,
            `Invoice ${finalOrder.invoice_number} - ${company.company_name || 'Shri Ram Clothings'} (${finalOrder.order_id})`,
            html,
            [{ filename: `Invoice_${finalOrder.invoice_number}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }]
          ).catch(() => false);
        }
        if (req.body.send_whatsapp && out.finalPhone) {
          const devCtx = resolvePosDeviceWaContext(req);
          const formattedPhone = whatsappService.formatPhoneNumber(out.finalPhone);
          const liveInvoiceUrl = resolvePublicInvoiceUrl(finalOrder);
          const waMsg = `Namaste *${finalOrder.full_name}*! Thank you for shopping at *Shri Ram Clothings*.\n🧾 Invoice: *${finalOrder.invoice_number}*\nOrder: *${finalOrder.order_id}*\nAmount Paid: *₹${Number(finalOrder.total).toLocaleString('en-IN')}*\nDownload Invoice PDF: ${liveInvoiceUrl}`;
          commStatus.wa_me_url = formattedPhone ? `https://wa.me/${formattedPhone}?text=${encodeURIComponent(waMsg)}` : null;
          try {
            const waRes = await whatsappService.sendDocument(
              out.finalPhone,
              pdfBuffer,
              `Invoice_${finalOrder.invoice_number}.pdf`,
              waMsg,
              {
                deviceInstanceName: devCtx.deviceInstanceName,
                mode: req.body.whatsapp_mode || devCtx.mode,
                recipientName: finalOrder.full_name || '',
                metadata: {
                  order_id: finalOrder.order_id,
                  bill_no: out.sale.bill_no,
                  source: 'pos_checkout',
                  device_code: devCtx.deviceCode,
                },
              }
            );
            commStatus.whatsapp = Boolean(waRes?.success);
            commStatus.whatsapp_mode_used = waRes?.modeUsed || null;
            commStatus.whatsapp_sender_phone = waRes?.senderPhone || null;
          } catch (waErr) {
            commStatus.whatsapp = false;
            commStatus.whatsapp_error = waErr.message;
            console.warn('[POS checkout WhatsApp failed]', waErr.message);
          }
        }
      } catch (commErr) {
        commStatus.whatsapp_error = commErr.message;
        console.warn('[POS checkout comm]', commErr.message);
      }
    }

    res.status(201).json({
      sale: out.sale,
      order: finalOrder,
      items: out.items,
      comm_status: commStatus,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message, conflict: err.conflict || null });
  } finally {
    client.release();
  }
};

// ─── 5. Unified Orders & Transactions ─────────────────────────────────────────
const getOrders = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { channel = 'all', search = '', status = '', page = 1, limit = 30 } = req.query;
    const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));
    const offset = (Math.max(1, parseInt(page, 10) || 1) - 1) * lim;

    const conds = ['o.business_id = $1'];
    const params = [businessId];
    let idx = 2;

    if (channel === 'POS') conds.push(`o.sales_channel = 'POS'`);
    else if (channel === 'WEBSITE') conds.push(`COALESCE(o.sales_channel, 'WEBSITE') = 'WEBSITE'`);

    if (status) { conds.push(`o.status = $${idx++}`); params.push(status); }
    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(o.order_id ILIKE $${idx} OR o.invoice_number ILIKE $${idx} OR o.full_name ILIKE $${idx} OR o.mobile ILIKE $${idx} OR s.bill_no ILIKE $${idx})`);
      idx++;
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const dataParams = [...params, lim, offset];

    const [rowsRes, cntRes] = await Promise.all([
      pool.query(
        `SELECT o.*, s.bill_no, u.name AS cashier_name, d.device_name,
                COALESCE(NULLIF(o.store_name, ''), st.name) AS store_name,
                COALESCE(NULLIF(o.counter_name, ''), CASE WHEN pc.counter_name IS NOT NULL THEN pc.counter_code || ' — ' || pc.counter_name ELSE NULL END) AS counter_name,
                pc.counter_code,
                COALESCE(NULLIF(o.billing_counter_address, ''), NULLIF(pc.billing_address, ''), st.address) AS billing_counter_address,
                (SELECT json_agg(json_build_object('id',oi.id,'product_id',oi.product_id,'variant_id',oi.variant_id,'title',oi.title,'size',oi.size,'color',oi.color,'sku',oi.sku,'price',oi.price,'quantity',oi.quantity,'image_url',oi.image_url) ORDER BY oi.id)
                 FROM src_order_items oi WHERE oi.order_id = o.id) AS items
         FROM src_orders o
         LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
         LEFT JOIN src_users u ON u.id = o.cashier_id
         LEFT JOIN src_pos_devices d ON d.id = o.pos_device_id
         LEFT JOIN src_stores st ON st.id = o.store_id
         LEFT JOIN src_pos_counters pc ON pc.id = o.counter_id
         ${where}
         ORDER BY o.created_at DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        dataParams
      ),
      pool.query(
        `SELECT COUNT(*) FROM src_orders o LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id ${where}`,
        params
      ),
    ]);

    res.json({ orders: rowsRes.rows, total: parseInt(cntRes.rows[0].count, 10) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 6. Customer Management (Unified Search + Registration + History) ─────────
const getCustomers = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const q = String(req.query.q || '').trim();
    const params = [businessId];
    let where = 'c.business_id = $1';
    if (q) {
      params.push(`%${q}%`);
      where += ` AND (c.name ILIKE $2 OR c.phone ILIKE $2 OR c.email ILIKE $2 OR c.customer_code ILIKE $2)`;
    }
    const custRes = await pool.query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM src_orders o WHERE o.business_id = c.business_id AND ((o.email IS NOT NULL AND LOWER(o.email)=LOWER(c.email)) OR (o.mobile IS NOT NULL AND o.mobile=c.phone))) AS order_count,
              (SELECT COALESCE(SUM(o.total),0) FROM src_orders o WHERE o.business_id = c.business_id AND ((o.email IS NOT NULL AND LOWER(o.email)=LOWER(c.email)) OR (o.mobile IS NOT NULL AND o.mobile=c.phone)) AND o.status NOT IN ('cancelled')) AS total_spent
       FROM src_erp_customers c
       WHERE ${where}
       ORDER BY c.created_at DESC
       LIMIT 60`,
      params
    );
    res.json({ customers: custRes.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createCustomer = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { name, phone, email, address, city, state, pincode, gst_number } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ message: 'Customer name is required' });

    const cleanPhone = String(phone || '').trim() || null;
    const cleanEmail = String(email || '').trim() || null;

    if (cleanPhone || cleanEmail) {
      const dup = await pool.query(
        `SELECT * FROM src_erp_customers WHERE business_id=$1 AND ((phone IS NOT NULL AND phone=$2) OR (email IS NOT NULL AND LOWER(email)=LOWER($3))) LIMIT 1`,
        [businessId, cleanPhone || '__none__', cleanEmail || '__none__']
      );
      if (dup.rows.length) {
        return res.status(409).json({ message: 'Customer with this phone/email already exists', customer: dup.rows[0] });
      }
    }

    const code = `CUST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const uMatch = cleanEmail || cleanPhone
      ? await pool.query('SELECT id FROM src_users WHERE LOWER(email)=LOWER($1) OR phone=$2 LIMIT 1', [cleanEmail || '__none__', cleanPhone || '__none__'])
      : { rows: [] };

    const r = await pool.query(
      `INSERT INTO src_erp_customers (business_id, user_id, customer_code, name, phone, email, address, city, state, pincode, gst_number, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE) RETURNING *`,
      [businessId, uMatch.rows[0]?.id || null, code, name.trim(), cleanPhone, cleanEmail, address || null, city || null, state || null, pincode || null, gst_number || null]
    );
    res.status(201).json({ customer: r.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getCustomerHistory = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const cRes = await pool.query('SELECT * FROM src_erp_customers WHERE id=$1 AND business_id=$2 LIMIT 1', [req.params.id, businessId]);
    if (!cRes.rows.length) return res.status(404).json({ message: 'Customer not found' });
    const c = cRes.rows[0];

    const ordersRes = await pool.query(
      `SELECT o.*, s.bill_no,
              (SELECT json_agg(json_build_object('title',oi.title,'size',oi.size,'color',oi.color,'sku',oi.sku,'quantity',oi.quantity,'price',oi.price)) FROM src_order_items oi WHERE oi.order_id=o.id) AS items
       FROM src_orders o
       LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
       WHERE o.business_id = $4 AND (
          (o.user_id IS NOT NULL AND o.user_id = $1)
          OR (o.email IS NOT NULL AND LOWER(o.email) = LOWER($2))
          OR (o.mobile IS NOT NULL AND o.mobile = $3)
       )
       ORDER BY o.created_at DESC LIMIT 50`,
      [c.user_id || -1, c.email || '__none__', c.phone || '__none__', businessId]
    );
    res.json({ customer: c, orders: ordersRes.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 7. Invoices: PDF Stream, Email & WhatsApp Using Central Services ─────────
async function resolveOrderDbId(orderIdOrCode) {
  const clean = String(orderIdOrCode || '').trim();
  if (/^\d+$/.test(clean)) {
    const r = await pool.query('SELECT id FROM src_orders WHERE id=$1 LIMIT 1', [Number(clean)]);
    if (r.rows.length) return r.rows[0].id;
  }
  const r = await pool.query('SELECT id FROM src_orders WHERE UPPER(order_id)=UPPER($1) OR UPPER(invoice_number)=UPPER($1) LIMIT 1', [clean]);
  if (!r.rows.length) throw Object.assign(new Error('Order not found'), { status: 404 });
  return r.rows[0].id;
}

const streamInvoicePdf = async (req, res) => {
  try {
    const dbOrderId = await resolveOrderDbId(req.params.orderId);
    await ensureOrderInvoiceReady(dbOrderId);
    const { doc, invoiceNumber } = await generateInvoicePDF(dbOrderId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Invoice_${invoiceNumber}.pdf"`);
    doc.pipe(res);
    doc.end();
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const sendInvoiceEmail = async (req, res) => {
  try {
    const dbOrderId = await resolveOrderDbId(req.params.orderId);
    await ensureOrderInvoiceReady(dbOrderId);
    const oRes = await pool.query(
      `SELECT o.*,
              COALESCE(NULLIF(o.store_name, ''), st.name) AS resolved_store_name,
              COALESCE(NULLIF(o.counter_name, ''), CASE WHEN pc.counter_name IS NOT NULL THEN pc.counter_code || ' — ' || pc.counter_name ELSE NULL END) AS resolved_counter_name,
              COALESCE(
                NULLIF(o.billing_counter_address, ''),
                NULLIF(TRIM(CONCAT_WS(', ', NULLIF(pc.billing_address,''), NULLIF(pc.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(pc.state,''), NULLIF(pc.pincode,'')),''))), ''),
                NULLIF(TRIM(CONCAT_WS(', ', NULLIF(st.address,''), NULLIF(st.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(st.state,''), NULLIF(st.pincode,'')),''))), '')
              ) AS resolved_billing_counter_address,
              (SELECT json_agg(json_build_object('title',oi.title,'size',oi.size,'color',oi.color,'sku',oi.sku,'quantity',oi.quantity,'price',oi.price,'image_url',oi.image_url)) FROM src_order_items oi WHERE oi.order_id=o.id) AS items
       FROM src_orders o
       LEFT JOIN src_stores st ON st.id = o.store_id
       LEFT JOIN src_pos_counters pc ON pc.id = o.counter_id
       WHERE o.id=$1`,
      [dbOrderId]
    );
    if (!oRes.rows.length) return res.status(404).json({ message: 'Order not found' });
    const order = oRes.rows[0];
    const targetEmail = req.body.email || order.email;
    if (!targetEmail) return res.status(400).json({ message: 'Customer email address is required' });

    const { doc, invoiceNumber } = await generateInvoicePDF(dbOrderId);
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    await new Promise((r, j) => { doc.on('end', r); doc.on('error', j); doc.end(); });
    const pdfBuffer = Buffer.concat(chunks);

    const company = await getCompanySettings();
    const html = orderInvoiceEmail(order, company, getSiteUrl());
    const ok = await sendMail(
      targetEmail,
      `Invoice ${invoiceNumber} - ${company.company_name || 'Shri Ram Clothings'} (${order.order_id})`,
      html,
      [{ filename: `Invoice_${invoiceNumber}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }]
    );
    res.json({ sent: Boolean(ok), email: targetEmail, invoice_number: invoiceNumber });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const sendInvoiceWhatsapp = async (req, res) => {
  let targetPhone = '';
  let caption = '';
  let waMeUrl = null;
  let invoiceNumber = '';
  try {
    const dbOrderId = await resolveOrderDbId(req.params.orderId);
    await ensureOrderInvoiceReady(dbOrderId);
    const oRes = await pool.query('SELECT * FROM src_orders WHERE id=$1', [dbOrderId]);
    if (!oRes.rows.length) return res.status(404).json({ message: 'Order not found' });
    const order = oRes.rows[0];
    targetPhone = String(req.body.phone || order.mobile || '').trim();
    if (!targetPhone || targetPhone === 'Counter Sale') {
      return res.status(400).json({ message: 'Valid customer WhatsApp number is required' });
    }

    const { doc, invoiceNumber: genInvNo } = await generateInvoicePDF(dbOrderId);
    invoiceNumber = genInvNo;
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    await new Promise((r, j) => { doc.on('end', r); doc.on('error', j); doc.end(); });
    const pdfBuffer = Buffer.concat(chunks);

    const viewUrl = resolvePublicInvoiceUrl({ ...order, invoice_number: invoiceNumber });
    caption = `Namaste *${order.full_name}*! Thank you for shopping with *Shri Ram Clothings*.\n🧾 Invoice: *${invoiceNumber}*\nOrder ID: *${order.order_id}*\nTotal Paid: *₹${Number(order.total).toLocaleString('en-IN')}*\nDownload Invoice PDF: ${viewUrl}`;

    const formatted = whatsappService.formatPhoneNumber(targetPhone);
    waMeUrl = formatted ? `https://wa.me/${formatted}?text=${encodeURIComponent(caption)}` : null;

    const devCtx = resolvePosDeviceWaContext(req);
    const mode = req.body.whatsapp_mode || devCtx.mode || 'auto_fallback';

    const result = await whatsappService.sendDocument(
      targetPhone,
      pdfBuffer,
      `Invoice_${invoiceNumber}.pdf`,
      caption,
      {
        deviceInstanceName: devCtx.deviceInstanceName,
        mode,
        recipientName: order.full_name || '',
        metadata: {
          order_id: order.order_id,
          invoice_number: invoiceNumber,
          source: 'pos_manual_whatsapp',
          device_code: devCtx.deviceCode,
        },
      }
    );

    res.json({
      sent: true,
      phone: targetPhone,
      invoice_number: invoiceNumber,
      mode_used: result.modeUsed,
      sender_instance: result.instanceName,
      sender_phone: result.senderPhone,
      wa_me_url: waMeUrl,
      message: `Invoice PDF sent via ${result.modeUsed === 'device_own' ? 'POS Device WhatsApp' : 'System WhatsApp'} (+${result.senderPhone || result.instanceName})`,
      provider_result: result,
    });
  } catch (err) {
    res.status(err.status || 500).json({
      sent: false,
      message: err.message,
      code: err.code || null,
      invoice_number: invoiceNumber || null,
      wa_me_url: waMeUrl,
    });
  }
};

// ─── 8. Returns & Exchanges (Variant-Safe & Condition-Aware) ──────────────────
const lookupReturnOrder = async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.status(400).json({ message: 'Enter Order ID, Invoice Number, or Bill Number' });
    const r = await pool.query(
      `SELECT o.*, s.bill_no,
              (SELECT json_agg(json_build_object('id',oi.id,'product_id',oi.product_id,'variant_id',oi.variant_id,'title',oi.title,'size',oi.size,'color',oi.color,'sku',oi.sku,'price',oi.price,'quantity',oi.quantity,'image_url',oi.image_url))
               FROM src_order_items oi WHERE oi.order_id=o.id) AS items
       FROM src_orders o
       LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
       WHERE UPPER(o.order_id) = UPPER($1) OR UPPER(o.invoice_number) = UPPER($1) OR UPPER(s.bill_no) = UPPER($1)
       LIMIT 1`,
      [q]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Order or invoice not found' });
    res.json({ order: r.rows[0], items: r.rows[0].items || [] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const processReturn = async (req, res) => {
  const businessId = getBusinessId(req);
  const {
    order_id,
    return_type = 'refund',
    items = [],
    exchange_items = [],
    notes = req.body.reason || '',
    refund_mode = req.body.refund_method || 'cash',
    session_id = null,
  } = req.body;
  if (!order_id || !Array.isArray(items) || !items.length) {
    return res.status(400).json({ message: 'order_id and return items are required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const oRes = await client.query(
      'SELECT * FROM src_orders WHERE id::text=$1 OR UPPER(order_id)=UPPER($1) LIMIT 1 FOR UPDATE',
      [String(order_id).trim()]
    );
    if (!oRes.rows.length) throw Object.assign(new Error('Original order not found'), { status: 404 });
    const orig = oRes.rows[0];
    if (orig.status === 'refunded') {
      throw Object.assign(new Error('Order has already been fully refunded'), { status: 409 });
    }

    const orderItemsRes = await client.query(
      'SELECT id, variant_id, title, price, quantity, discount_amount FROM src_order_items WHERE order_id = $1',
      [orig.id]
    );
    const orderItemByVariant = new Map();
    for (const oi of orderItemsRes.rows) {
      if (oi.variant_id) orderItemByVariant.set(Number(oi.variant_id), oi);
    }

    const prevRetRes = await client.query(
      `SELECT ri.variant_id, COALESCE(SUM(ri.quantity), 0)::numeric AS returned_qty
       FROM src_erp_return_items ri
       JOIN src_erp_returns r ON r.id = ri.return_id
       WHERE r.order_id = $1 AND r.status = 'completed'
       GROUP BY ri.variant_id`,
      [orig.id]
    );
    const prevRetMap = new Map(prevRetRes.rows.map((r) => [Number(r.variant_id), Number(r.returned_qty)]));

    const grossOrderSubtotal = orderItemsRes.rows.reduce(
      (s, oi) => s + Number(oi.price || 0) * Number(oi.quantity || 1),
      0
    ) || Number(orig.subtotal || 0);
    const orderNetRatio = grossOrderSubtotal > 0 && Number(orig.total || 0) >= 0
      ? Math.min(1, Number(orig.total) / grossOrderSubtotal)
      : 1;

    let refundTotalPaise = 0;
    let reversedDiscountPaise = 0;
    const resolvedItems = [];
    for (const it of items) {
      const qty = Math.max(1, parseInt(it.quantity ?? it.qty, 10) || 1);
      const vId = it.variant_id ? Number(it.variant_id) : null;
      const matched = vId ? orderItemByVariant.get(vId) : null;
      if (matched) {
        const soldQty = Number(matched.quantity || 1);
        const alreadyReturned = prevRetMap.get(vId) || 0;
        if (alreadyReturned + qty > soldQty) {
          throw Object.assign(
            new Error(`Duplicate or excess return for "${matched.title || it.title}": already returned ${alreadyReturned} of ${soldQty}`),
            { status: 409 }
          );
        }
        prevRetMap.set(vId, alreadyReturned + qty);
        const grossUnit = Number(matched.price || 0);
        const lineDisc = Number(matched.discount_amount || 0);
        const netUnit = lineDisc > 0
          ? Math.max(0, grossUnit - lineDisc / soldQty)
          : grossUnit * orderNetRatio;
        const linePaise = Math.round(netUnit * qty * 100);
        const grossPaise = Math.round(grossUnit * qty * 100);
        refundTotalPaise += linePaise;
        reversedDiscountPaise += Math.max(0, grossPaise - linePaise);
        resolvedItems.push({
          ...it,
          qty,
          unit_price: Math.round(netUnit * 100) / 100,
          line_total: linePaise / 100,
        });
      } else {
        const netUnit = Number(it.unit_price || 0) * orderNetRatio;
        const linePaise = Math.round(netUnit * qty * 100);
        refundTotalPaise += linePaise;
        resolvedItems.push({
          ...it,
          qty,
          unit_price: Math.round(netUnit * 100) / 100,
          line_total: linePaise / 100,
        });
      }
    }

    const refundTotal = refundTotalPaise / 100;
    const return_no = `RET-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    const retRes = await client.query(
      `INSERT INTO src_erp_returns (business_id, store_id, return_no, original_sale_id, order_id, return_type, status, total_amount, notes, processed_by)
       VALUES ($1,$2,$3,$4,$5,$6,'completed',$7,$8,$9) RETURNING *`,
      [businessId, getStoreId(req), return_no, orig.pos_sale_id || null, orig.id, return_type, refundTotal, notes || null, req.user?.id || null]
    );
    const ret = retRes.rows[0];
    const touchedVariants = [];

    for (const it of resolvedItems) {
      const qty = it.qty;
      const condition = it.condition === 'damaged' ? 'damaged' : 'saleable';
      const restocked = condition === 'saleable';
      await client.query(
        `INSERT INTO src_erp_return_items (return_id, variant_id, title, quantity, unit_price, line_total, condition, restocked)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [ret.id, it.variant_id || null, it.title || null, qty, it.unit_price, it.line_total, condition, restocked]
      );
      if (it.variant_id && restocked) {
        await adjustVariantStock(client, {
          variantId: it.variant_id,
          delta: qty,
          reason: 'pos_return_restock',
          referenceType: 'return',
          referenceId: return_no,
          actorId: req.user?.id || null,
        });
        touchedVariants.push(it.variant_id);
      } else if (it.variant_id && !restocked) {
        await client.query(
          `INSERT INTO src_pos_audit_events (business_id, actor_user_id, event_type, ref_type, ref_id, detail)
           VALUES ($1,$2,'return.damaged_item','return',$3,$4)`,
          [businessId, req.user?.id || null, return_no, `Damaged return not restocked: Variant #${it.variant_id} x${qty}`]
        ).catch(() => {});
      }
    }

    if (return_type === 'exchange' && Array.isArray(exchange_items)) {
      for (const ex of exchange_items) {
        if (!ex.variant_id) continue;
        await adjustVariantStock(client, {
          variantId: ex.variant_id,
          delta: -Math.max(1, parseInt(ex.quantity ?? ex.qty, 10) || 1),
          reason: 'pos_exchange_out',
          referenceType: 'return',
          referenceId: return_no,
          actorId: req.user?.id || null,
        });
        touchedVariants.push(ex.variant_id);
      }
    }

    const allOrderItemsReturned = orderItemsRes.rows.length > 0 && orderItemsRes.rows.every((oi) => {
      const retQty = prevRetMap.get(Number(oi.variant_id)) || 0;
      return retQty >= Number(oi.quantity || 1);
    });

    if (return_type === 'refund' && (refundTotal >= Number(orig.total || 0) || allOrderItemsReturned)) {
      await client.query(`UPDATE src_orders SET status='refunded', payment_status='refunded', updated_at=NOW() WHERE id=$1`, [orig.id]);
      if (orig.pos_sale_id) {
        await client.query(`UPDATE src_erp_sales SET status='returned', updated_at=NOW() WHERE id=$1`, [orig.pos_sale_id]).catch(() => {});
      }
    }

    if (orig.employee_benefit_user_id && refundTotal > 0) {
      await client.query(
        `UPDATE src_employee_benefit_transactions SET
           refunded_amount = LEAST(final_payable_amount, refunded_amount + $1),
           refunded_discount_reversed = LEAST(discount_amount, refunded_discount_reversed + $2),
           status = CASE WHEN $3 THEN 'refunded' ELSE 'partially_refunded' END,
           updated_at = NOW()
         WHERE (order_id = $4 OR ($5::int IS NOT NULL AND pos_sale_id = $5)) AND status <> 'cancelled'`,
        [refundTotal, reversedDiscountPaise / 100, allOrderItemsReturned || refundTotal >= Number(orig.total || 0), orig.id, orig.pos_sale_id || null]
      ).catch(() => {});
    }

    if (session_id && refund_mode === 'cash' && refundTotal > 0 && return_type === 'refund') {
      await client.query(
        `INSERT INTO src_pos_cash_movements (business_id, store_id, session_id, movement_type, amount, reason, reference_id, created_by)
         VALUES ($1,$2,$3,'refund',$4,$5,$6,$7)`,
        [businessId, getStoreId(req), session_id, refundTotal, `Cash refund ${return_no}`, return_no, req.user?.id || null]
      ).catch(() => {});
    }

    await client.query('COMMIT');
    const retBiz = require('../services/businessEventService');
    const retEvtType = return_type === 'refund' ? 'refund.processed' : 'return.created';
    retBiz.recordBusinessEvent({
      idempotencyKey: `${retEvtType}:pos:${ret.id}`,
      eventType: retEvtType,
      source: 'pos',
      title: `${return_type === 'refund' ? 'Refund Processed' : 'Return Processed'} — ${return_no}`,
      message: `Order #${orig.order_id} · ₹${retBiz.formatCurrency(refundTotal)}`,
      entityType: 'return',
      entityId: String(return_no),
      actorUserId: req.user?.id || null,
      metadata: { returnId: ret.id, dbOrderId: orig.id, refundTotal, returnType: return_type },
    }).catch(() => {});
    if (touchedVariants.length) {
      emitRealtime(businessId, 'stock:updated', { variant_ids: touchedVariants, source: 'POS_RETURN' });
      if (invalidateCache) invalidateCache('products:*').catch(() => {});
    }
    res.status(200).json({ return: ret, return_record: ret, refund_amount: refundTotal });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// ─── 9. Cash Register Movements & Shift Summary ───────────────────────────────
const registerMovement = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    let { session_id, shift_id, movement_type, amount, reason = req.body.notes || '' } = req.body;
    session_id = session_id || shift_id || null;
    if (!session_id) {
      const sRes = await pool.query(`SELECT id FROM src_erp_pos_sessions WHERE business_id=$1 AND status='open' ORDER BY opened_at DESC LIMIT 1`, [businessId]);
      session_id = sRes.rows[0]?.id || null;
    }
    if (!session_id || !['deposit', 'withdrawal'].includes(movement_type) || !(Number(amount) > 0)) {
      return res.status(400).json({ message: 'Valid open shift session, movement_type (deposit|withdrawal), and positive amount required' });
    }
    const r = await pool.query(
      `INSERT INTO src_pos_cash_movements (business_id, store_id, session_id, movement_type, amount, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [businessId, getStoreId(req), session_id, movement_type, Number(amount), reason || null, req.user?.id || null]
    );
    await logAudit(pool, { adminId: req.user?.id, action: `pos.cash_${movement_type}`, targetType: 'pos_session', targetId: session_id, details: `₹${amount} ${reason}` });
    res.status(201).json({ movement: r.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getRegisterSummary = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { session_id } = req.query;
    const sessRes = session_id
      ? await pool.query('SELECT * FROM src_erp_pos_sessions WHERE id=$1 AND business_id=$2 LIMIT 1', [session_id, businessId])
      : await pool.query(`SELECT s.*, u.name AS cashier_name FROM src_erp_pos_sessions s LEFT JOIN src_users u ON u.id=s.cashier_id WHERE s.business_id=$1 AND s.status='open' ORDER BY s.opened_at DESC LIMIT 1`, [businessId]);

    if (!sessRes.rows.length) return res.json({ session: null, shift: null, movements: [], summary: null });
    const session = sessRes.rows[0];

    const movRes = await pool.query(
      `SELECT m.*, u.name AS actor_name FROM src_pos_cash_movements m LEFT JOIN src_users u ON u.id=m.created_by WHERE m.session_id=$1 ORDER BY m.created_at DESC`,
      [session.id]
    );

    const sums = { sale: 0, deposit: 0, withdrawal: 0, refund: 0 };
    for (const m of movRes.rows) sums[m.movement_type] = (sums[m.movement_type] || 0) + Number(m.amount || 0);
    const opening = Number(session.opening_cash || 0);
    const expected = opening + sums.sale + sums.deposit - sums.withdrawal - sums.refund;

    res.json({
      session,
      shift: session,
      movements: movRes.rows,
      summary: {
        opening_balance: opening,
        cash_sales: sums.sale,
        cash_deposits: sums.deposit,
        deposits: sums.deposit,
        cash_withdrawals: sums.withdrawal,
        withdrawals: sums.withdrawal,
        cash_refunds: sums.refund,
        expected_closing_cash: expected,
        expected_cash: expected,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 10. Offline Sync Queue & Conflict Detection ──────────────────────────────
const syncBatch = async (req, res) => {
  const businessId = getBusinessId(req);
  const { device_id = null } = req.body;
  const operations = Array.isArray(req.body.operations)
    ? req.body.operations
    : Array.isArray(req.body.transactions)
      ? req.body.transactions
      : null;
  if (!Array.isArray(operations)) return res.status(400).json({ message: 'operations or transactions array required' });

  const results = [];
  for (const op of operations) {
    const opPayload = op.payload || op;
    const idem = op.idempotency_key || opPayload.idempotency_key;
    if (!idem) { results.push({ status: 'failed', error: 'Missing idempotency_key' }); continue; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await executePosSaleTx(client, { ...opPayload, idempotency_key: idem, device_id, created_at: op.created_at || op.client_created_at }, req.user);
      if (device_id) {
        await client.query(
          `INSERT INTO src_pos_sync_queue (device_id, business_id, operation_type, idempotency_key, local_ref, payload, status, server_ref, processed_at)
           VALUES ($1,$2,'invoice_create',$3,$4,$5::jsonb,'done',$6,NOW())
           ON CONFLICT (idempotency_key) DO UPDATE SET status='done', server_ref=$6, processed_at=NOW(), updated_at=NOW()`,
          [device_id, businessId, idem, op.local_ref || op.local_id || null, JSON.stringify(opPayload || {}), out.order.order_id]
        ).catch(() => {});
      }
      await client.query('COMMIT');
      results.push({
        idempotency_key: idem,
        local_ref: op.local_ref || op.local_id || null,
        status: out.deduplicated ? 'duplicate' : 'synced',
        order_id: out.order.order_id,
        bill_no: out.sale?.bill_no || null,
        invoice_number: out.order.invoice_number,
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      const syncStatus = err.conflict || err.status === 409 ? 'conflict' : 'failed';
      if (device_id) {
        await pool.query(
          `INSERT INTO src_pos_sync_queue (device_id, business_id, operation_type, idempotency_key, local_ref, payload, status, last_error)
           VALUES ($1,$2,'invoice_create',$3,$4,$5::jsonb,$6,$7)
           ON CONFLICT (idempotency_key) DO UPDATE SET status=$6, last_error=$7, retry_count=src_pos_sync_queue.retry_count+1, updated_at=NOW()`,
          [device_id, businessId, idem, op.local_ref || op.local_id || null, JSON.stringify(opPayload || {}), syncStatus, err.message]
        ).catch(() => {});
      }
      results.push({ idempotency_key: idem, local_ref: op.local_ref || op.local_id || null, status: syncStatus, error: err.message, conflict: err.conflict || null });
    } finally {
      client.release();
    }
  }
  emitRealtime(businessId, 'stock:updated', { source: 'OFFLINE_SYNC' });
  res.json({ processed: results.length, results });
};

const getSyncQueue = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const r = await pool.query(
      `SELECT q.*, d.device_name FROM src_pos_sync_queue q LEFT JOIN src_pos_devices d ON d.id=q.device_id
       WHERE q.business_id=$1 ORDER BY q.created_at DESC LIMIT 80`,
      [businessId]
    );
    res.json({ queue: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 11. Combined Business Analytics & Excel/CSV Reports ──────────────────────
const getReports = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { range = '30d', start, end } = req.query;
    const { from, to } = resolveDateRange(range, start, end);

    const [summaryRes, byDayRes, byCategoryRes, bySizeRes, byCashierRes, byPaymentRes] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(subtotal) FILTER (WHERE status NOT IN ('cancelled')), 0) AS gross_sales,
           COALESCE(SUM(discount_amount) FILTER (WHERE status NOT IN ('cancelled')), 0) AS total_discounts,
           COALESCE(SUM(tax_amount) FILTER (WHERE status NOT IN ('cancelled')), 0) AS total_tax,
           COALESCE(SUM(total) FILTER (WHERE status NOT IN ('cancelled','refunded')), 0) AS net_sales,
           COALESCE(SUM(total) FILTER (WHERE COALESCE(sales_channel,'WEBSITE')='WEBSITE' AND status NOT IN ('cancelled','refunded')), 0) AS online_sales,
           COALESCE(SUM(total) FILTER (WHERE sales_channel='POS' AND status NOT IN ('cancelled','refunded')), 0) AS instore_sales,
           COUNT(*) FILTER (WHERE status NOT IN ('cancelled','refunded')) AS total_orders
         FROM src_orders WHERE business_id = $1 AND created_at BETWEEN $2 AND $3`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
                COALESCE(SUM(total) FILTER (WHERE COALESCE(sales_channel,'WEBSITE')='WEBSITE' AND status NOT IN ('cancelled','refunded')), 0) AS online_sales,
                COALESCE(SUM(total) FILTER (WHERE sales_channel='POS' AND status NOT IN ('cancelled','refunded')), 0) AS pos_sales,
                COALESCE(SUM(total) FILTER (WHERE status NOT IN ('cancelled','refunded')), 0) AS combined_sales
         FROM src_orders WHERE business_id = $1 AND created_at BETWEEN $2 AND $3
         GROUP BY 1 ORDER BY 1 ASC`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT COALESCE(c.name, 'Uncategorized') AS category,
                SUM(oi.quantity)::INT AS qty_sold,
                COALESCE(SUM(oi.price * oi.quantity), 0) AS revenue
         FROM src_order_items oi
         JOIN src_orders o ON o.id = oi.order_id
         LEFT JOIN src_products p ON p.id = oi.product_id
         LEFT JOIN src_categories c ON c.id = p.category_id
         WHERE o.business_id = $1 AND o.created_at BETWEEN $2 AND $3 AND o.status NOT IN ('cancelled','refunded')
         GROUP BY 1 ORDER BY revenue DESC`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT COALESCE(oi.size, 'Standard') AS size,
                SUM(oi.quantity)::INT AS qty_sold,
                COALESCE(SUM(oi.price * oi.quantity), 0) AS revenue
         FROM src_order_items oi
         JOIN src_orders o ON o.id = oi.order_id
         WHERE o.business_id = $1 AND o.created_at BETWEEN $2 AND $3 AND o.status NOT IN ('cancelled','refunded')
         GROUP BY 1 ORDER BY qty_sold DESC LIMIT 20`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT COALESCE(u.name, 'System / Admin') AS cashier,
                COUNT(*)::INT AS bills,
                COALESCE(SUM(o.total), 0) AS sales
         FROM src_orders o
         LEFT JOIN src_users u ON u.id = o.cashier_id
         WHERE o.business_id = $1 AND o.sales_channel = 'POS' AND o.created_at BETWEEN $2 AND $3 AND o.status NOT IN ('cancelled','refunded')
         GROUP BY 1 ORDER BY sales DESC`,
        [businessId, from, to]
      ),
      pool.query(
        `SELECT UPPER(COALESCE(payment_method,'OTHER')) AS method,
                COUNT(*)::INT AS tx_count,
                COALESCE(SUM(total), 0) AS amount
         FROM src_orders WHERE business_id = $1 AND created_at BETWEEN $2 AND $3 AND status NOT IN ('cancelled','refunded')
         GROUP BY 1 ORDER BY amount DESC`,
        [businessId, from, to]
      ),
    ]);

    const refundRow = await pool.query(
      'SELECT COALESCE(SUM(total_amount),0) AS refunds FROM src_erp_returns WHERE business_id=$1 AND created_at BETWEEN $2 AND $3',
      [businessId, from, to]
    );

    const refundAmt = Number(refundRow.rows[0]?.refunds || 0);
    res.json({
      range: { from, to },
      summary: { ...summaryRes.rows[0], refunds: refundAmt, total_refunds: refundAmt, tax_collected: Number(summaryRes.rows[0]?.total_tax || 0) },
      by_day: byDayRes.rows,
      by_category: byCategoryRes.rows.map(r => ({ ...r, units_sold: r.qty_sold })),
      by_size: bySizeRes.rows.map(r => ({ ...r, units_sold: r.qty_sold })),
      by_cashier: byCashierRes.rows.map(r => ({ ...r, cashier_name: r.cashier, revenue: r.sales })),
      by_payment: byPaymentRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const exportReports = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { range = '30d', start, end, format = 'xlsx' } = req.query;
    const { from, to } = resolveDateRange(range, start, end);
    const r = await pool.query(
      `SELECT o.order_id AS "Order ID", o.invoice_number AS "Invoice Number", COALESCE(o.sales_channel,'WEBSITE') AS "Sales Channel",
              o.full_name AS "Customer", o.mobile AS "Mobile", o.payment_method AS "Payment Method", o.payment_status AS "Payment Status",
              o.subtotal AS "Subtotal", o.discount_amount AS "Discount", o.tax_amount AS "Tax", o.total AS "Total", o.status AS "Status", o.created_at AS "Created At"
       FROM src_orders o WHERE o.business_id = $1 AND o.created_at BETWEEN $2 AND $3 ORDER BY o.created_at DESC`,
      [businessId, from, to]
    );

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(r.rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Omnichannel Sales');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="SRC_Sales_${range}.csv"`);
      return res.send(csv);
    }
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="SRC_Sales_${range}.xlsx"`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 12. Settings & Activity Logs ─────────────────────────────────────────────
async function loadSettingsPayload(businessId, posDevice = null) {
  const [co, bizRes, storesRes, countersRes] = await Promise.all([
    getCompanySettings(),
    pool.query('SELECT * FROM src_businesses WHERE id=$1 LIMIT 1', [businessId]),
    pool.query(
      'SELECT id, name, store_code, address, city, state, pincode, phone, email, currency FROM src_stores WHERE business_id=$1 ORDER BY id ASC',
      [businessId]
    ),
    pool.query(
      `SELECT c.id, c.store_id, c.counter_code, c.counter_name, c.billing_address, c.city, c.state, c.pincode, c.phone, c.is_active,
              c.allow_multiple_devices, s.name AS store_name, s.store_code
       FROM src_pos_counters c
       JOIN src_stores s ON s.id = c.store_id
       WHERE c.business_id=$1
       ORDER BY s.name ASC, c.counter_code ASC`,
      [businessId]
    ),
  ]);

  let currentDevice = null;
  if (posDevice?.id) {
    const devRes = await pool.query(
      `SELECT d.id, d.device_code, d.device_name, d.store_id, d.counter_id, d.status,
              s.name AS store_name, s.store_code, s.address AS store_address, s.city AS store_city, s.state AS store_state, s.pincode AS store_pincode, s.phone AS store_phone,
              c.counter_code, c.counter_name, c.billing_address AS counter_billing_address, c.city AS counter_city, c.state AS counter_state, c.pincode AS counter_pincode, c.phone AS counter_phone
       FROM src_pos_devices d
       LEFT JOIN src_stores s ON s.id = d.store_id
       LEFT JOIN src_pos_counters c ON c.id = d.counter_id
       WHERE d.id=$1 LIMIT 1`,
      [posDevice.id]
    );
    if (devRes.rows.length) {
      const d = devRes.rows[0];
      const effective_billing_address = composeBillingAddress({
        address: d.counter_billing_address || d.store_address || co.address,
        city: d.counter_city || d.store_city || co.city || 'Bharuch',
        state: d.counter_state || d.store_state || co.state || 'Gujarat',
        pincode: d.counter_pincode || d.store_pincode || co.pincode || '392001',
      });
      currentDevice = { ...d, effective_billing_address };
    }
  }

  return {
    company: co,
    business: bizRes.rows[0] || {},
    stores: storesRes.rows,
    counters: countersRes.rows,
    current_device: currentDevice,
    integrations: {
      email_configured: Boolean(process.env.RESEND_API_KEY),
      whatsapp_ready: Boolean(whatsappService),
    },
  };
}

const getSettings = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const data = await loadSettingsPayload(businessId, req.posDevice || null);
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateStoreCounterAddress = async (req, res) => {
  const businessId = getBusinessId(req);
  const {
    store_id,
    store_name,
    store_address,
    store_city,
    store_state,
    store_pincode,
    store_phone,
    store_email,
    counter_id,
    create_counter = false,
    counter_code,
    counter_name,
    counter_billing_address,
    counter_city,
    counter_state,
    counter_pincode,
    counter_phone,
    assign_to_this_device = true,
  } = req.body || {};

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let targetStoreId = store_id ? Number(store_id) : null;
    if (targetStoreId) {
      await client.query(
        `UPDATE src_stores
         SET name = COALESCE(NULLIF($1, ''), name),
             address = COALESCE($2, address),
             city = COALESCE($3, city),
             state = COALESCE($4, state),
             pincode = COALESCE($5, pincode),
             phone = COALESCE($6, phone),
             email = COALESCE($7, email),
             updated_at = NOW()
         WHERE id = $8 AND business_id = $9`,
        [
          store_name || '',
          store_address !== undefined ? store_address : null,
          store_city !== undefined ? store_city : null,
          store_state !== undefined ? store_state : null,
          store_pincode !== undefined ? store_pincode : null,
          store_phone !== undefined ? store_phone : null,
          store_email !== undefined ? store_email : null,
          targetStoreId,
          businessId,
        ]
      );
    }

    let targetCounterId = counter_id ? Number(counter_id) : null;
    if (create_counter && targetStoreId && counter_code && counter_name) {
      const insC = await client.query(
        `INSERT INTO src_pos_counters
           (business_id, store_id, counter_code, counter_name, billing_address, city, state, pincode, phone, allow_multiple_devices, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,TRUE)
         ON CONFLICT (store_id, counter_code)
         DO UPDATE SET counter_name = EXCLUDED.counter_name,
                       billing_address = COALESCE(EXCLUDED.billing_address, src_pos_counters.billing_address),
                       city = COALESCE(EXCLUDED.city, src_pos_counters.city),
                       state = COALESCE(EXCLUDED.state, src_pos_counters.state),
                       pincode = COALESCE(EXCLUDED.pincode, src_pos_counters.pincode),
                       phone = COALESCE(EXCLUDED.phone, src_pos_counters.phone),
                       updated_at = NOW()
         RETURNING id`,
        [
          businessId,
          targetStoreId,
          String(counter_code).trim().toUpperCase(),
          String(counter_name).trim(),
          counter_billing_address || null,
          counter_city || null,
          counter_state || null,
          counter_pincode || null,
          counter_phone || null,
        ]
      );
      targetCounterId = insC.rows[0].id;
    } else if (targetCounterId) {
      await client.query(
        `UPDATE src_pos_counters
         SET counter_name = COALESCE(NULLIF($1, ''), counter_name),
             billing_address = COALESCE($2, billing_address),
             city = COALESCE($3, city),
             state = COALESCE($4, state),
             pincode = COALESCE($5, pincode),
             phone = COALESCE($6, phone),
             updated_at = NOW()
         WHERE id = $7 AND business_id = $8`,
        [
          counter_name || '',
          counter_billing_address !== undefined ? counter_billing_address : null,
          counter_city !== undefined ? counter_city : null,
          counter_state !== undefined ? counter_state : null,
          counter_pincode !== undefined ? counter_pincode : null,
          counter_phone !== undefined ? counter_phone : null,
          targetCounterId,
          businessId,
        ]
      );
      if (!targetStoreId) {
        const scRes = await client.query('SELECT store_id FROM src_pos_counters WHERE id=$1', [targetCounterId]);
        if (scRes.rows.length) targetStoreId = scRes.rows[0].store_id;
      }
    }

    if (assign_to_this_device && req.posDevice?.id && (targetStoreId || targetCounterId)) {
      if (targetCounterId) {
        const cChk = await client.query('SELECT allow_multiple_devices FROM src_pos_counters WHERE id=$1', [targetCounterId]);
        if (cChk.rows.length && !cChk.rows[0].allow_multiple_devices) {
          const conflict = await client.query(
            `SELECT device_code FROM src_pos_devices WHERE counter_id=$1 AND id != $2 AND status IN ('active','approved') LIMIT 1`,
            [targetCounterId, req.posDevice.id]
          );
          if (conflict.rows.length) {
            throw Object.assign(
              new Error(`Counter is already assigned to active terminal ${conflict.rows[0].device_code}`),
              { status: 409 }
            );
          }
        }
      }
      await client.query(
        `UPDATE src_pos_devices
         SET store_id = COALESCE($1, store_id),
             counter_id = COALESCE($2, counter_id),
             updated_at = NOW()
         WHERE id = $3`,
        [targetStoreId, targetCounterId, req.posDevice.id]
      );
      req.posDevice.store_id = targetStoreId || req.posDevice.store_id;
      req.posDevice.counter_id = targetCounterId || req.posDevice.counter_id;
    }

    await client.query(
      `INSERT INTO src_pos_audit_events (business_id, device_id, actor_user_id, event_type, ref_type, ref_id, detail)
       VALUES ($1,$2,$3,'pos.billing_address_updated','store_counter',$4,$5)`,
      [
        businessId,
        req.posDevice?.id || null,
        req.user?.id || null,
        String(targetCounterId || targetStoreId || ''),
        `Updated billing address (Store #${targetStoreId || '-'}, Counter #${targetCounterId || '-'})`,
      ]
    ).catch(() => {});

    await client.query('COMMIT');
    const payload = await loadSettingsPayload(businessId, req.posDevice || null);
    res.json({ message: 'Store & Counter billing address saved.', ...payload });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const getActivityLogs = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const r = await pool.query(
      `SELECT e.*, u.name AS actor_name, d.device_name
       FROM src_pos_audit_events e
       LEFT JOIN src_users u ON u.id = e.actor_user_id
       LEFT JOIN src_pos_devices d ON d.id = e.device_id
       WHERE e.business_id = $1 OR e.business_id IS NULL
       ORDER BY e.created_at DESC LIMIT 100`,
      [businessId]
    );
    res.json({ logs: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ─── 13. Dual-Mode POS WhatsApp (Per-Device QR + System Server Fallback) ──────
function resolvePosDeviceWaContext(req) {
  const dev = req.posDevice || null;
  const rawCode = dev?.device_code || req.headers['x-pos-device-code'] || req.body?.device_code || req.query?.device_code || '';
  const cleanCode = String(rawCode).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  const deviceInstanceName = dev?.wa_instance_name || (cleanCode ? `pos-${cleanCode}` : (req.user?.id ? `pos-user-${req.user.id}` : null));
  const mode = ['device_own', 'system_default', 'auto_fallback'].includes(dev?.wa_mode)
    ? dev.wa_mode
    : 'auto_fallback';
  return {
    device: dev,
    deviceCode: dev?.device_code || rawCode || null,
    deviceInstanceName,
    mode,
    autoSendInvoice: Boolean(dev?.wa_auto_send_invoice),
    customFooter: dev?.wa_custom_footer || '',
  };
}

const getPosWhatsappStatus = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    const sysName = whatsappService.getSystemDefaultInstance() || process.env.WA_DEFAULT_INSTANCE || 'default';
    const [devStatusRes, sysStatusRes] = await Promise.all([
      ctx.deviceInstanceName ? whatsappService.getInstanceStatus(ctx.deviceInstanceName) : Promise.resolve({ instance: null }),
      whatsappService.getInstanceStatus(sysName),
    ]);

    const sysConnected = sysStatusRes?.instance?.status === 'connected';
    const devConnected = devStatusRes?.instance?.status === 'connected';

    res.json({
      success: true,
      device_code: ctx.deviceCode,
      device_instance_name: ctx.deviceInstanceName,
      system_instance_name: sysName,
      preferences: {
        wa_mode: ctx.mode,
        wa_auto_send_invoice: ctx.autoSendInvoice,
        wa_custom_footer: ctx.customFooter,
      },
      device_whatsapp: devStatusRes?.instance || {
        name: ctx.deviceInstanceName,
        status: 'disconnected',
        phoneNumber: null,
        qrCode: null,
        isActive: false,
      },
      system_whatsapp: {
        name: sysName,
        status: sysStatusRes?.instance?.status || 'disconnected',
        phoneNumber: sysStatusRes?.instance?.phoneNumber || null,
        readyForMessages: Boolean(sysStatusRes?.instance?.readyForMessages),
        lastError: sysStatusRes?.instance?.lastError || null,
      },
      effective_ready:
        ctx.mode === 'device_own'
          ? devConnected
          : ctx.mode === 'system_default'
          ? sysConnected
          : devConnected || sysConnected,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const connectPosDeviceWhatsapp = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    if (!ctx.deviceInstanceName) {
      return res.status(400).json({ message: 'POS Device identifier is required to generate a device WhatsApp QR.' });
    }
    const result = await whatsappService.createInstance(ctx.deviceInstanceName, {
      instanceType: 'pos_device',
      deviceCode: ctx.deviceCode,
      storeId: ctx.device?.store_id || null,
      counterId: ctx.device?.counter_id || null,
      ownerName: ctx.device?.device_name || req.user?.name || 'POS Terminal',
    });
    if (ctx.device?.id) {
      await pool.query(
        'UPDATE src_pos_devices SET wa_instance_name = $1, updated_at = NOW() WHERE id = $2',
        [ctx.deviceInstanceName, ctx.device.id]
      ).catch(() => {});
    }
    const st = await whatsappService.getInstanceStatus(ctx.deviceInstanceName);
    res.json({ ...result, instance: st.instance });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const resetPosDeviceWhatsapp = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    if (!ctx.deviceInstanceName) {
      return res.status(400).json({ message: 'POS Device identifier is required.' });
    }
    await whatsappService.createInstance(ctx.deviceInstanceName, {
      instanceType: 'pos_device',
      deviceCode: ctx.deviceCode,
      storeId: ctx.device?.store_id || null,
      counterId: ctx.device?.counter_id || null,
      ownerName: ctx.device?.device_name || req.user?.name || 'POS Terminal',
    }).catch(() => {});
    const result = await whatsappService.resetInstance(ctx.deviceInstanceName);
    if (ctx.device?.id) {
      await pool.query(
        'UPDATE src_pos_devices SET wa_instance_name = $1, updated_at = NOW() WHERE id = $2',
        [ctx.deviceInstanceName, ctx.device.id]
      ).catch(() => {});
    }
    res.json({ ...result, device_instance_name: ctx.deviceInstanceName });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const disconnectPosDeviceWhatsapp = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    if (!ctx.deviceInstanceName) {
      return res.status(400).json({ message: 'POS Device identifier is required.' });
    }
    const result = await whatsappService.disconnectInstance(ctx.deviceInstanceName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updatePosWhatsappPreferences = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    const { wa_mode, wa_auto_send_invoice, wa_custom_footer } = req.body;
    const validMode = ['device_own', 'system_default', 'auto_fallback'].includes(wa_mode) ? wa_mode : ctx.mode;

    if (ctx.device?.id) {
      await pool.query(
        `UPDATE src_pos_devices
         SET wa_mode = $1,
             wa_auto_send_invoice = COALESCE($2, wa_auto_send_invoice),
             wa_custom_footer = COALESCE($3, wa_custom_footer),
             wa_instance_name = COALESCE(wa_instance_name, $4),
             updated_at = NOW()
         WHERE id = $5`,
        [
          validMode,
          wa_auto_send_invoice !== undefined ? Boolean(wa_auto_send_invoice) : null,
          wa_custom_footer !== undefined ? String(wa_custom_footer) : null,
          ctx.deviceInstanceName,
          ctx.device.id,
        ]
      );
      ctx.device.wa_mode = validMode;
      if (wa_auto_send_invoice !== undefined) ctx.device.wa_auto_send_invoice = Boolean(wa_auto_send_invoice);
    }

    res.json({
      success: true,
      preferences: {
        wa_mode: validMode,
        wa_auto_send_invoice: wa_auto_send_invoice !== undefined ? Boolean(wa_auto_send_invoice) : ctx.autoSendInvoice,
        wa_custom_footer: wa_custom_footer !== undefined ? String(wa_custom_footer) : ctx.customFooter,
      },
      message: `WhatsApp delivery mode updated to "${validMode.replace('_', ' ')}".`,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const testPosWhatsappSend = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    const { phone, mode, message } = req.body;
    if (!phone) return res.status(400).json({ message: 'Test recipient phone number is required.' });
    const useMode = mode || ctx.mode || 'auto_fallback';
    const text = String(message || '').trim() || `✅ *Shri Ram Clothings POS — WhatsApp Test*\nTerminal: *${ctx.deviceCode || 'Counter POS'}*\nMode: *${useMode}*\nStatus: Online & ready for Invoice PDFs!\n🕒 ${new Date().toLocaleString('en-IN')}`;

    const result = await whatsappService.sendText(phone, text, {
      deviceInstanceName: ctx.deviceInstanceName,
      mode: useMode,
      messageType: 'pos_connectivity_test',
      metadata: { device_code: ctx.deviceCode, triggered_by: req.user?.id || null },
    });
    res.json({
      success: true,
      message: `Test sent successfully via ${result.modeUsed === 'device_own' ? 'Device QR WhatsApp' : 'System WhatsApp'} (+${result.senderPhone || result.instanceName})`,
      data: result,
    });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message,
      code: err.code || null,
    });
  }
};

const getPosInvoiceWhatsappPayload = async (req, res) => {
  try {
    const dbOrderId = await resolveOrderDbId(req.params.orderId);
    await ensureOrderInvoiceReady(dbOrderId);
    const oRes = await pool.query('SELECT * FROM src_orders WHERE id=$1', [dbOrderId]);
    if (!oRes.rows.length) return res.status(404).json({ message: 'Order not found' });
    const order = oRes.rows[0];
    const targetPhone = String(req.query.phone || order.mobile || '').trim();

    const { doc, invoiceNumber } = await generateInvoicePDF(dbOrderId);
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    await new Promise((r, j) => { doc.on('end', r); doc.on('error', j); doc.end(); });
    const pdfBuffer = Buffer.concat(chunks);

    const viewUrl = resolvePublicInvoiceUrl({ ...order, invoice_number: invoiceNumber });
    const caption = `Namaste *${order.full_name || 'Customer'}*! Thank you for shopping with *Shri Ram Clothings*.\n🧾 Invoice: *${invoiceNumber}*\nOrder ID: *${order.order_id}*\nTotal Paid: *₹${Number(order.total).toLocaleString('en-IN')}*\nDownload Invoice PDF: ${viewUrl}`;
    const formatted = whatsappService.formatPhoneNumber(targetPhone);
    const waMeUrl = formatted ? `https://wa.me/${formatted}?text=${encodeURIComponent(caption)}` : null;

    res.json({
      success: true,
      order_id: order.order_id,
      invoice_number: invoiceNumber,
      customer_name: order.full_name || 'Customer',
      phone: targetPhone,
      formatted_phone: formatted || null,
      file_name: `Invoice_${invoiceNumber}.pdf`,
      caption,
      pdf_base64: pdfBuffer.toString('base64'),
      wa_me_url: waMeUrl,
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const recordPosWhatsappLog = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    const {
      message_type = 'invoice_pdf',
      recipient_phone = '',
      recipient_name = '',
      message_content = '',
      status = 'sent',
      whatsapp_message_id = null,
      error_message = null,
      sender_phone = null,
      metadata = {},
    } = req.body || {};

    if (ctx.deviceInstanceName) {
      await pool.query(
        `INSERT INTO wa_instances (instance_name, status, phone_number, is_active, is_default, instance_type, device_code, store_id, counter_id, owner_name, connected_at, updated_at)
         VALUES ($1, $2, $3, TRUE, FALSE, 'pos_device', $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT (instance_name) DO UPDATE SET
           status = EXCLUDED.status,
           phone_number = COALESCE(NULLIF(EXCLUDED.phone_number, ''), wa_instances.phone_number),
           updated_at = CURRENT_TIMESTAMP`,
        [
          ctx.deviceInstanceName,
          sender_phone ? 'connected' : 'disconnected',
          sender_phone || null,
          ctx.deviceCode || null,
          ctx.device?.store_id || null,
          ctx.device?.counter_id || null,
          ctx.device?.device_name || 'POS Terminal',
        ]
      ).catch(() => {});
    }

    await whatsappService._logDirectMessage({
      instanceName: ctx.deviceInstanceName || 'default',
      messageType: message_type,
      recipientPhone: recipient_phone,
      recipientName: recipient_name,
      messageContent: message_content,
      status: ['sent', 'failed'].includes(status) ? status : 'sent',
      whatsappMessageId: whatsapp_message_id,
      errorMessage: error_message,
      metadata: {
        source: 'pos_local_device',
        device_code: ctx.deviceCode,
        sender_phone,
        ...(metadata || {}),
      },
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getPosWhatsappLogs = async (req, res) => {
  try {
    const ctx = resolvePosDeviceWaContext(req);
    const r = await pool.query(
      `SELECT l.id, l.message_type, l.recipient_phone, l.recipient_name, l.message_content,
              l.status, l.error_message, l.sent_at, l.delivered_at, l.read_at, l.failed_at, l.created_at,
              l.metadata, i.instance_name, i.phone_number AS sender_phone, i.instance_type
       FROM wa_message_logs l
       LEFT JOIN wa_instances i ON i.id = l.instance_id
       WHERE ($1::text IS NULL OR i.instance_name = $1 OR i.instance_name = 'default' OR l.metadata->>'device_code' = $2)
       ORDER BY l.created_at DESC
       LIMIT 60`,
      [ctx.deviceInstanceName || null, ctx.deviceCode || null]
    );
    res.json({ success: true, logs: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = {
  getDashboard,
  getCatalog,
  lookupByCode,
  checkoutSale,
  getOrders,
  getCustomers,
  createCustomer,
  getCustomerHistory,
  streamInvoicePdf,
  sendInvoiceEmail,
  sendInvoiceWhatsapp,
  lookupReturnOrder,
  processReturn,
  registerMovement,
  getRegisterSummary,
  syncBatch,
  getSyncQueue,
  getReports,
  exportReports,
  getSettings,
  updateStoreCounterAddress,
  getActivityLogs,
  getPosWhatsappStatus,
  connectPosDeviceWhatsapp,
  resetPosDeviceWhatsapp,
  disconnectPosDeviceWhatsapp,
  updatePosWhatsappPreferences,
  testPosWhatsappSend,
  getPosWhatsappLogs,
  getPosInvoiceWhatsappPayload,
  recordPosWhatsappLog,
};

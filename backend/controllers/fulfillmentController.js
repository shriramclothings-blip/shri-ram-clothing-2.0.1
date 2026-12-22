/**
 * NOREN Fulfillment Controller  –  v1
 * ─────────────────────────────────────────────────────────────────────────────
 * Covers:
 *   • Full order data viewer (items, shipping, payment, timeline, barcode/QR)
 *   • Fulfillment pipeline  (pack → dispatch → shipped → delivered)
 *   • COD collection        (record cash, generate receipt, mark collected)
 *   • Payment planning      (schedule instalments, track dues)
 *   • Manual payment mark   (mark paid / partial / refunded)
 *   • Payment confirmation  (admin confirms payment evidence)
 *   • Recording notes & order activity log
 *   • Dashboard metrics     (Water-industry style KPIs)
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const { pool }    = require('../config/db');
const bwipjs      = require('bwip-js');
const QRCode      = require('qrcode');
const { sendMail } = require('../services/mailService');

// ─── tiny helpers ─────────────────────────────────────────────────────────────

const Rs = (n) =>
  'Rs. ' +
  Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const nowIST = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() + 330); // UTC+5:30
  return d.toISOString().replace('T', ' ').substring(0, 19) + ' IST';
};

const ipOf = (req) => {
  const v =
    req.headers['cf-connecting-ip'] ||
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    '';
  return v.startsWith('::ffff:') ? v.slice(7) : v.slice(0, 60);
};

const actorLabel = (req) =>
  `${req.user?.role || 'unknown'}#${req.user?.id || 0} (${req.user?.name || '-'})`;

// ─── log to fulfillment activity table ───────────────────────────────────────
const logActivity = async (client, { order_id, actor_id, event, notes, meta }) => {
  await client.query(
    `INSERT INTO src_fulfillment_activity
       (order_id, actor_id, event, notes, meta, created_at)
     VALUES ($1,$2,$3,$4,$5,NOW())
     ON CONFLICT DO NOTHING`,
    [order_id, actor_id || null, event, notes || null, JSON.stringify(meta || {})]
  );
};

// ══════════════════════════════════════════════════════════════════════════════
// MIGRATIONS  –  called on first request or via /api/fulfillment/setup
// ══════════════════════════════════════════════════════════════════════════════
const ensureTables = async () => {
  await pool.query(`
    -- Fulfillment stage tracker
    CREATE TABLE IF NOT EXISTS src_fulfillment_stages (
      id              SERIAL PRIMARY KEY,
      order_id        TEXT        NOT NULL,
      stage           VARCHAR(40) NOT NULL
                        CHECK (stage IN ('pending','packed','dispatched','shipped','out_for_delivery','delivered','returned','cancelled')),
      stage_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      actor_id        INTEGER,
      notes           TEXT,
      courier         VARCHAR(80),
      tracking_id     VARCHAR(120),
      location        VARCHAR(120),
      meta            JSONB       DEFAULT '{}',
      UNIQUE(order_id, stage)
    );
    CREATE INDEX IF NOT EXISTS idx_ffs_order ON src_fulfillment_stages(order_id);

    -- COD collection records
    CREATE TABLE IF NOT EXISTS src_cod_collections (
      id               SERIAL PRIMARY KEY,
      order_id         TEXT        NOT NULL UNIQUE,
      amount_expected  NUMERIC(12,2) NOT NULL,
      amount_collected NUMERIC(12,2) DEFAULT 0,
      collected_by     INTEGER,
      collected_at     TIMESTAMPTZ,
      collection_mode  VARCHAR(30) DEFAULT 'cash'
                         CHECK (collection_mode IN ('cash','upi','card','cheque','other')),
      receipt_number   VARCHAR(40) UNIQUE,
      is_confirmed     BOOLEAN     DEFAULT FALSE,
      confirmed_by     INTEGER,
      confirmed_at     TIMESTAMPTZ,
      shortfall        NUMERIC(12,2) GENERATED ALWAYS AS
                         (amount_expected - amount_collected) STORED,
      notes            TEXT,
      meta             JSONB       DEFAULT '{}',
      created_at       TIMESTAMPTZ DEFAULT NOW(),
      updated_at       TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_cod_order ON src_cod_collections(order_id);
    CREATE INDEX IF NOT EXISTS idx_cod_confirmed ON src_cod_collections(is_confirmed);

    -- Payment plan instalments
    CREATE TABLE IF NOT EXISTS src_payment_plans (
      id              SERIAL PRIMARY KEY,
      order_id        TEXT        NOT NULL,
      instalment_no   SMALLINT    NOT NULL,
      amount_due      NUMERIC(12,2) NOT NULL,
      due_date        DATE        NOT NULL,
      amount_paid     NUMERIC(12,2) DEFAULT 0,
      paid_at         TIMESTAMPTZ,
      status          VARCHAR(20) DEFAULT 'pending'
                        CHECK (status IN ('pending','partial','paid','overdue','waived')),
      payment_ref     VARCHAR(120),
      notes           TEXT,
      created_by      INTEGER,
      created_at      TIMESTAMPTZ DEFAULT NOW(),
      updated_at      TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(order_id, instalment_no)
    );
    CREATE INDEX IF NOT EXISTS idx_pp_order ON src_payment_plans(order_id);
    CREATE INDEX IF NOT EXISTS idx_pp_due   ON src_payment_plans(due_date, status);

    -- Manual payment confirmations
    CREATE TABLE IF NOT EXISTS src_payment_confirmations (
      id               SERIAL PRIMARY KEY,
      order_id         TEXT        NOT NULL,
      confirmed_by     INTEGER     NOT NULL,
      payment_method   VARCHAR(30) NOT NULL
                         CHECK (payment_method IN ('cash','upi','card','bank_transfer','cheque','cod','other')),
      amount           NUMERIC(12,2) NOT NULL,
      reference        VARCHAR(160),
      evidence_url     TEXT,
      status           VARCHAR(20) DEFAULT 'confirmed'
                         CHECK (status IN ('confirmed','pending_review','rejected')),
      notes            TEXT,
      confirmed_at     TIMESTAMPTZ DEFAULT NOW(),
      meta             JSONB       DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS idx_pc_order ON src_payment_confirmations(order_id);

    -- Fulfillment notes / activity log
    CREATE TABLE IF NOT EXISTS src_fulfillment_activity (
      id         BIGSERIAL   PRIMARY KEY,
      order_id   TEXT        NOT NULL,
      actor_id   INTEGER,
      event      VARCHAR(80) NOT NULL,
      notes      TEXT,
      meta       JSONB       DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_fa_order ON src_fulfillment_activity(order_id);
    CREATE INDEX IF NOT EXISTS idx_fa_time  ON src_fulfillment_activity(created_at DESC);
  `);
};

// Run once at startup
ensureTables().catch((e) => console.error('⚠️  Fulfillment table setup error:', e.message));

// ══════════════════════════════════════════════════════════════════════════════
// 1.  GET FULL ORDER DETAIL  –  /api/fulfillment/orders/:orderId
// ══════════════════════════════════════════════════════════════════════════════
const getOrderDetail = async (req, res) => {
  try {
    const { orderId } = req.params;

    // Core order
    const orderRes = await pool.query(
      `SELECT o.*,
              u.name   AS customer_name,
              u.email  AS customer_email,
              u.phone  AS customer_phone,
              u.avatar_url AS customer_avatar
         FROM src_orders o
         LEFT JOIN src_users u ON u.id = o.user_id
        WHERE o.id = $1 OR o.order_id = $1
        LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const order = orderRes.rows[0];
    const oid   = order.id;
    const oref  = order.order_id;

    // Order items
    const itemsRes = await pool.query(
      `SELECT oi.*,
              p.title, p.slug, p.category, p.sku,
              p.images->>0 AS image_url,
              p.weight_grams
         FROM src_order_items oi
         LEFT JOIN src_products p ON p.id = oi.product_id
        WHERE oi.order_id = $1`,
      [oid]
    );

    // Fulfilment stages
    const stagesRes = await pool.query(
      `SELECT fs.*, u.name AS actor_name
         FROM src_fulfillment_stages fs
         LEFT JOIN src_users u ON u.id = fs.actor_id
        WHERE fs.order_id = $1
        ORDER BY fs.stage_at ASC`,
      [oref]
    );

    // COD collection record
    const codRes = await pool.query(
      `SELECT cc.*, u.name AS collector_name, cu.name AS confirmer_name
         FROM src_cod_collections cc
         LEFT JOIN src_users u  ON u.id  = cc.collected_by
         LEFT JOIN src_users cu ON cu.id = cc.confirmed_by
        WHERE cc.order_id = $1`,
      [oref]
    );

    // Payment plan
    const ppRes = await pool.query(
      `SELECT * FROM src_payment_plans WHERE order_id = $1 ORDER BY instalment_no`,
      [oref]
    );

    // Payment confirmations
    const pcRes = await pool.query(
      `SELECT pc.*, u.name AS confirmer_name
         FROM src_payment_confirmations pc
         LEFT JOIN src_users u ON u.id = pc.confirmed_by
        WHERE pc.order_id = $1
        ORDER BY pc.confirmed_at DESC`,
      [oref]
    );

    // Activity log
    const actRes = await pool.query(
      `SELECT fa.*, u.name AS actor_name
         FROM src_fulfillment_activity fa
         LEFT JOIN src_users u ON u.id = fa.actor_id
        WHERE fa.order_id = $1
        ORDER BY fa.created_at ASC`,
      [oref]
    );

    // Generate barcode (Code128) for the order ref
    let barcodeDataUrl = null;
    try {
      const png = await bwipjs.toBuffer({
        bcid:        'code128',
        text:        oref,
        scale:       2,
        height:      10,
        includetext: true,
        textxalign:  'center',
      });
      barcodeDataUrl = 'data:image/png;base64,' + png.toString('base64');
    } catch (_) {}

    // Generate QR for invoice URL
    let qrDataUrl = null;
    try {
      const invoiceToken = order.invoice_token || oref;
      const invoiceUrl   = `${process.env.FRONTEND_URL?.split(',')[0] || 'https://www.shriramclothings.in'}/invoice/${invoiceToken}`;
      qrDataUrl = await QRCode.toDataURL(invoiceUrl, {
        width:            200,
        margin:           1,
        color: { dark: '#000000', light: '#ffffff' },
      });
    } catch (_) {}

    return res.json({
      order:          order,
      items:          itemsRes.rows,
      stages:         stagesRes.rows,
      cod:            codRes.rows[0] || null,
      payment_plan:   ppRes.rows,
      confirmations:  pcRes.rows,
      activity:       actRes.rows,
      barcode:        barcodeDataUrl,
      qr:             qrDataUrl,
      summary: {
        total_items:    itemsRes.rows.reduce((s, r) => s + Number(r.quantity), 0),
        total_weight_g: itemsRes.rows.reduce((s, r) => s + (Number(r.weight_grams || 0) * Number(r.quantity)), 0),
        payment_method: order.payment_method,
        payment_status: order.payment_status,
        order_status:   order.status,
        current_stage:  stagesRes.rows[stagesRes.rows.length - 1]?.stage || 'pending',
      },
    });
  } catch (err) {
    console.error('getOrderDetail error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 2.  LIST ORDERS  –  /api/fulfillment/orders
// ══════════════════════════════════════════════════════════════════════════════
const listOrders = async (req, res) => {
  try {
    const {
      page     = 1,
      limit    = 30,
      status,
      payment_status,
      payment_method,
      stage,
      search,
      date_from,
      date_to,
      sort     = 'created_at',
      dir      = 'DESC',
    } = req.query;

    const offset = (Number(page) - 1) * Number(limit);
    const params = [];
    const conds  = [];

    if (status) {
      params.push(status);
      conds.push(`o.status = $${params.length}`);
    }
    if (payment_status) {
      params.push(payment_status);
      conds.push(`o.payment_status = $${params.length}`);
    }
    if (payment_method) {
      params.push(payment_method);
      conds.push(`o.payment_method = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = params.length;
      conds.push(`(o.order_id ILIKE $${p} OR o.full_name ILIKE $${p} OR o.mobile ILIKE $${p} OR o.email ILIKE $${p})`);
    }
    if (date_from) {
      params.push(date_from);
      conds.push(`o.created_at >= $${params.length}`);
    }
    if (date_to) {
      params.push(date_to);
      conds.push(`o.created_at <= $${params.length}`);
    }

    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';

    // Stage filter via sub-select
    let stageJoin = '';
    let stageWhere = '';
    if (stage) {
      stageJoin  = `LEFT JOIN src_fulfillment_stages fs_cur ON fs_cur.order_id = o.order_id`;
      params.push(stage);
      stageWhere = `AND fs_cur.stage = $${params.length}`;
    }

    const allowedSort = ['created_at', 'total', 'status', 'payment_status', 'order_id'];
    const safeSort = allowedSort.includes(sort) ? `o.${sort}` : 'o.created_at';
    const safeDir  = dir === 'ASC' ? 'ASC' : 'DESC';

    params.push(Number(limit));
    params.push(offset);

    const rows = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.mobile, o.email,
              o.total, o.payment_method, o.payment_status, o.status,
              o.created_at, o.invoice_number,
              o.city, o.state,
              u.name AS customer_name,
              (SELECT stage FROM src_fulfillment_stages
                WHERE order_id = o.order_id
                ORDER BY stage_at DESC LIMIT 1) AS current_stage,
              (SELECT COUNT(*) FROM src_order_items WHERE order_id = o.id) AS item_count
         FROM src_orders o
         LEFT JOIN src_users u ON u.id = o.user_id
         ${stageJoin}
         ${where} ${stageWhere ? stageWhere.replace('AND','WHERE') : ''}
         ORDER BY ${safeSort} ${safeDir}
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    // Count
    params.splice(-2);
    const countRes = await pool.query(
      `SELECT COUNT(*) FROM src_orders o
       ${stageJoin}
       ${where} ${stageWhere ? stageWhere.replace('AND','WHERE') : ''}`,
      params
    );

    return res.json({
      orders: rows.rows,
      total:  Number(countRes.rows[0].count),
      page:   Number(page),
      limit:  Number(limit),
    });
  } catch (err) {
    console.error('listOrders error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 3.  ADVANCE FULFILLMENT STAGE  –  POST /api/fulfillment/orders/:orderId/stage
// ══════════════════════════════════════════════════════════════════════════════
const advanceStage = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId } = req.params;
    const {
      stage,
      notes,
      courier,
      tracking_id,
      location,
      meta = {},
    } = req.body;

    const VALID_STAGES = [
      'pending','packed','dispatched','shipped',
      'out_for_delivery','delivered','returned','cancelled',
    ];
    if (!VALID_STAGES.includes(stage))
      return res.status(400).json({ message: `Invalid stage. Valid: ${VALID_STAGES.join(', ')}` });

    // Verify order exists
    const orderRes = await pool.query(
      `SELECT id, order_id, status, payment_method, payment_status FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const order = orderRes.rows[0];
    const oref  = order.order_id;

    await client.query('BEGIN');

    // Upsert stage
    await client.query(
      `INSERT INTO src_fulfillment_stages
         (order_id, stage, actor_id, notes, courier, tracking_id, location, meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (order_id, stage) DO UPDATE
         SET actor_id   = EXCLUDED.actor_id,
             notes      = EXCLUDED.notes,
             courier    = EXCLUDED.courier,
             tracking_id= EXCLUDED.tracking_id,
             location   = EXCLUDED.location,
             meta       = EXCLUDED.meta,
             stage_at   = NOW()`,
      [oref, stage, req.user.id, notes || null, courier || null, tracking_id || null, location || null, JSON.stringify(meta)]
    );

    // Map stage to order status
    const stageStatusMap = {
      packed:           'confirmed',
      dispatched:       'processing',
      shipped:          'shipped',
      out_for_delivery: 'shipped',
      delivered:        'delivered',
      returned:         'returned',
      cancelled:        'cancelled',
    };
    if (stageStatusMap[stage]) {
      await client.query(
        `UPDATE src_orders SET status = $1 WHERE order_id = $2`,
        [stageStatusMap[stage], oref]
      );
    }

    // Auto-create COD record when order first moves to dispatched
    if (stage === 'dispatched' && order.payment_method === 'cod') {
      await client.query(
        `INSERT INTO src_cod_collections
           (order_id, amount_expected)
         VALUES ($1, (SELECT total FROM src_orders WHERE order_id = $1))
         ON CONFLICT (order_id) DO NOTHING`,
        [oref]
      );
    }

    await logActivity(client, {
      order_id: oref,
      actor_id: req.user.id,
      event:    `STAGE:${stage}`,
      notes,
      meta:     { courier, tracking_id, location },
    });

    if (stageStatusMap[stage]) {
      const { recordBusinessEvent } = require('../services/businessEventService');
      const mapped = stageStatusMap[stage];
      const evtType = mapped === 'cancelled' ? 'order.cancelled' : 'order.status_changed';
      recordBusinessEvent({
        idempotencyKey: `${evtType}:ff:${oref}:${stage}`,
        eventType: evtType,
        source: 'admin',
        title: `Order #${oref} — ${stage.replace(/_/g, ' ').toUpperCase()}`,
        message: `Fulfillment updated to ${stage.replace(/_/g, ' ')}${courier ? ` via ${courier}` : ''}`,
        entityType: 'order',
        entityId: String(oref),
        actorUserId: req.user?.id || null,
        metadata: { stage, courier, tracking_id },
      }).catch(() => {});
    }

    await client.query('COMMIT');

    return res.json({
      message: `Order ${oref} advanced to stage: ${stage}`,
      stage,
      order_id: oref,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('advanceStage error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 4.  COD COLLECTION
// ══════════════════════════════════════════════════════════════════════════════

/** GET /api/fulfillment/cod  –  list all COD orders */
const listCOD = async (req, res) => {
  try {
    const { page = 1, limit = 30, confirmed, search } = req.query;
    const offset = (Number(page) - 1) * Number(limit);
    const conds  = [`o.payment_method = 'cod'`];
    const params = [];

    if (confirmed !== undefined) {
      params.push(confirmed === 'true');
      conds.push(`cc.is_confirmed = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = params.length;
      conds.push(`(o.order_id ILIKE $${p} OR o.full_name ILIKE $${p} OR o.mobile ILIKE $${p})`);
    }

    const where = 'WHERE ' + conds.join(' AND ');
    params.push(Number(limit), offset);

    const rows = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.mobile, o.total,
              o.status, o.created_at, o.city, o.state,
              cc.amount_collected, cc.amount_expected,
              cc.shortfall, cc.is_confirmed, cc.collected_at,
              cc.receipt_number, cc.collection_mode,
              u.name AS collector_name
         FROM src_orders o
         LEFT JOIN src_cod_collections cc ON cc.order_id = o.order_id
         LEFT JOIN src_users u ON u.id = cc.collected_by
         ${where}
         ORDER BY o.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    params.splice(-2);
    const countRes = await pool.query(
      `SELECT COUNT(*) FROM src_orders o
       LEFT JOIN src_cod_collections cc ON cc.order_id = o.order_id
       ${where}`,
      params
    );

    return res.json({
      orders: rows.rows,
      total:  Number(countRes.rows[0].count),
      page:   Number(page),
      limit:  Number(limit),
    });
  } catch (err) {
    console.error('listCOD error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  }
};

/** POST /api/fulfillment/cod/:orderId/collect  –  record COD cash receipt */
const recordCODCollection = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId } = req.params;
    const {
      amount_collected,
      collection_mode = 'cash',
      notes,
    } = req.body;

    if (!amount_collected || isNaN(Number(amount_collected)))
      return res.status(400).json({ message: 'amount_collected is required and must be a number' });

    const orderRes = await pool.query(
      `SELECT order_id, total, payment_method FROM src_orders
        WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const order = orderRes.rows[0];
    if (order.payment_method !== 'cod')
      return res.status(400).json({ message: 'This order is not COD' });

    const oref = order.order_id;

    // Generate receipt number
    const receiptNo = 'RCP' + Date.now().toString(36).toUpperCase();

    await client.query('BEGIN');

    await client.query(
      `INSERT INTO src_cod_collections
         (order_id, amount_expected, amount_collected, collected_by, collected_at, collection_mode, receipt_number, notes)
       VALUES ($1, $2, $3, $4, NOW(), $5, $6, $7)
       ON CONFLICT (order_id) DO UPDATE
         SET amount_collected = EXCLUDED.amount_collected,
             collected_by     = EXCLUDED.collected_by,
             collected_at     = NOW(),
             collection_mode  = EXCLUDED.collection_mode,
             receipt_number   = EXCLUDED.receipt_number,
             notes            = EXCLUDED.notes,
             updated_at       = NOW()`,
      [oref, order.total, Number(amount_collected), req.user.id, collection_mode, receiptNo, notes || null]
    );

    // Auto-mark payment_status based on amount
    const collected = Number(amount_collected);
    const expected  = Number(order.total);
    let paymentStatus = 'partial';
    if (collected >= expected)        paymentStatus = 'paid';
    else if (collected === 0)         paymentStatus = 'pending';

    await client.query(
      `UPDATE src_orders SET payment_status = $1 WHERE order_id = $2`,
      [paymentStatus, oref]
    );

    await logActivity(client, {
      order_id: oref,
      actor_id: req.user.id,
      event:    'COD_COLLECTED',
      notes:    `${Rs(collected)} collected via ${collection_mode}. Receipt: ${receiptNo}`,
      meta:     { amount_collected: collected, collection_mode, receipt_number: receiptNo },
    });

    await client.query('COMMIT');

    return res.json({
      message:        'COD collection recorded',
      receipt_number: receiptNo,
      amount_collected: collected,
      amount_expected:  expected,
      shortfall:        Math.max(0, expected - collected),
      payment_status:   paymentStatus,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('recordCODCollection error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

/** POST /api/fulfillment/cod/:orderId/confirm  –  admin confirms COD collection */
const confirmCODCollection = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId } = req.params;
    const { notes } = req.body;

    const codRes = await pool.query(
      `SELECT cc.*, o.total, o.payment_method
         FROM src_cod_collections cc
         JOIN src_orders o ON o.order_id = cc.order_id
        WHERE cc.order_id = $1 OR o.id::text = $1 OR o.order_id = $1
        LIMIT 1`,
      [orderId]
    );
    if (!codRes.rows.length)
      return res.status(404).json({ message: 'COD collection record not found' });

    const cod = codRes.rows[0];
    if (cod.is_confirmed)
      return res.status(400).json({ message: 'Already confirmed' });

    await client.query('BEGIN');

    await client.query(
      `UPDATE src_cod_collections
          SET is_confirmed = TRUE, confirmed_by = $1, confirmed_at = NOW(), notes = COALESCE($2, notes), updated_at = NOW()
        WHERE order_id = $3`,
      [req.user.id, notes || null, cod.order_id]
    );

    // Final payment status = paid
    await client.query(
      `UPDATE src_orders SET payment_status = 'paid' WHERE order_id = $1`,
      [cod.order_id]
    );

    await logActivity(client, {
      order_id: cod.order_id,
      actor_id: req.user.id,
      event:    'COD_CONFIRMED',
      notes:    notes || null,
      meta:     { confirmed_by: req.user.id },
    });

    await client.query('COMMIT');

    require('../services/businessEventService').recordBusinessEvent({
      idempotencyKey: `payment.completed:cod:${cod.order_id}`,
      eventType: 'payment.completed',
      source: 'admin',
      title: `COD Payment Confirmed — #${cod.order_id}`,
      message: `Cash on Delivery settled by ${req.user?.name || 'Staff'}`,
      entityType: 'payment',
      entityId: String(cod.order_id),
      actorUserId: req.user?.id || null,
      metadata: { orderId: cod.order_id, method: 'cod' },
    }).catch(() => {});

    return res.json({ message: 'COD collection confirmed', order_id: cod.order_id });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('confirmCODCollection error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 5.  PAYMENT PLANNING
// ══════════════════════════════════════════════════════════════════════════════

/** POST /api/fulfillment/orders/:orderId/payment-plan  –  create instalment plan */
const createPaymentPlan = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId } = req.params;
    const { instalments } = req.body;
    // instalments: [{ instalment_no, amount_due, due_date, notes }]

    if (!Array.isArray(instalments) || !instalments.length)
      return res.status(400).json({ message: '`instalments` array is required' });

    const orderRes = await pool.query(
      `SELECT order_id, total FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const oref  = orderRes.rows[0].order_id;
    const total = Number(orderRes.rows[0].total);

    // Validate sum ≤ total
    const sum = instalments.reduce((s, i) => s + Number(i.amount_due), 0);
    if (sum > total + 0.01)
      return res.status(400).json({ message: `Instalment sum (${Rs(sum)}) exceeds order total (${Rs(total)})` });

    await client.query('BEGIN');

    // Delete existing pending instalments
    await client.query(
      `DELETE FROM src_payment_plans WHERE order_id = $1 AND status = 'pending'`,
      [oref]
    );

    for (const ins of instalments) {
      await client.query(
        `INSERT INTO src_payment_plans
           (order_id, instalment_no, amount_due, due_date, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (order_id, instalment_no) DO UPDATE
           SET amount_due = EXCLUDED.amount_due,
               due_date   = EXCLUDED.due_date,
               notes      = EXCLUDED.notes,
               updated_at = NOW()`,
        [oref, ins.instalment_no, Number(ins.amount_due), ins.due_date, ins.notes || null, req.user.id]
      );
    }

    await logActivity(client, {
      order_id: oref,
      actor_id: req.user.id,
      event:    'PAYMENT_PLAN_CREATED',
      notes:    `${instalments.length} instalments created. Total: ${Rs(sum)}`,
      meta:     { instalments },
    });

    await client.query('COMMIT');

    return res.json({ message: 'Payment plan created', order_id: oref, instalments_count: instalments.length, total_planned: sum });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('createPaymentPlan error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

/** GET /api/fulfillment/orders/:orderId/payment-plan  –  get instalment plan */
const getPaymentPlan = async (req, res) => {
  try {
    const { orderId } = req.params;
    const orderRes = await pool.query(
      `SELECT order_id, total, payment_status FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const oref = orderRes.rows[0].order_id;
    const rows = await pool.query(
      `SELECT * FROM src_payment_plans WHERE order_id = $1 ORDER BY instalment_no`,
      [oref]
    );

    const totalDue  = rows.rows.reduce((s, r) => s + Number(r.amount_due), 0);
    const totalPaid = rows.rows.reduce((s, r) => s + Number(r.amount_paid), 0);
    const overdue   = rows.rows.filter(r => r.status === 'pending' && new Date(r.due_date) < new Date());

    return res.json({
      order_id:    oref,
      order_total: orderRes.rows[0].total,
      instalments: rows.rows,
      summary: {
        total_planned: totalDue,
        total_paid:    totalPaid,
        balance_due:   Math.max(0, totalDue - totalPaid),
        overdue_count: overdue.length,
      },
    });
  } catch (err) {
    console.error('getPaymentPlan error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  }
};

/** PATCH /api/fulfillment/orders/:orderId/payment-plan/:instalmentNo  –  record instalment payment */
const recordInstalmentPayment = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId, instalmentNo } = req.params;
    const { amount_paid, payment_ref, notes } = req.body;

    if (!amount_paid || isNaN(Number(amount_paid)))
      return res.status(400).json({ message: 'amount_paid is required' });

    const orderRes = await pool.query(
      `SELECT order_id FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const oref = orderRes.rows[0].order_id;

    const insRes = await pool.query(
      `SELECT * FROM src_payment_plans WHERE order_id = $1 AND instalment_no = $2`,
      [oref, Number(instalmentNo)]
    );
    if (!insRes.rows.length)
      return res.status(404).json({ message: 'Instalment not found' });

    const ins     = insRes.rows[0];
    const paid    = Number(amount_paid);
    const newPaid = Number(ins.amount_paid) + paid;
    let newStatus = 'partial';
    if (newPaid >= Number(ins.amount_due)) newStatus = 'paid';

    await client.query('BEGIN');

    await client.query(
      `UPDATE src_payment_plans
          SET amount_paid = $1, status = $2, paid_at = NOW(),
              payment_ref = COALESCE($3, payment_ref), notes = COALESCE($4, notes), updated_at = NOW()
        WHERE order_id = $5 AND instalment_no = $6`,
      [newPaid, newStatus, payment_ref || null, notes || null, oref, Number(instalmentNo)]
    );

    // Update overall payment status
    const allIns = await client.query(
      `SELECT status FROM src_payment_plans WHERE order_id = $1`,
      [oref]
    );
    const allPaid = allIns.rows.every(r => r.status === 'paid' || r.status === 'waived');
    if (allPaid) {
      await client.query(
        `UPDATE src_orders SET payment_status = 'paid' WHERE order_id = $1`,
        [oref]
      );
    }

    await logActivity(client, {
      order_id: oref,
      actor_id: req.user.id,
      event:    `INSTALMENT_${instalmentNo}_PAID`,
      notes:    `${Rs(paid)} received. Ref: ${payment_ref || '-'}`,
      meta:     { instalment_no: instalmentNo, amount_paid: paid, payment_ref },
    });

    await client.query('COMMIT');

    return res.json({ message: 'Instalment payment recorded', new_status: newStatus, total_paid: newPaid });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('recordInstalmentPayment error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 6.  MANUAL PAYMENT MARK
// ══════════════════════════════════════════════════════════════════════════════

/** POST /api/fulfillment/orders/:orderId/mark-paid  –  mark order as paid manually */
const markOrderPaid = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId } = req.params;
    const {
      payment_method = 'other',
      amount,
      reference,
      evidence_url,
      notes,
      status = 'confirmed',   // 'confirmed' | 'pending_review'
    } = req.body;

    const orderRes = await pool.query(
      `SELECT id, order_id, total, payment_status FROM src_orders
        WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const order = orderRes.rows[0];
    const oref  = order.order_id;
    const amt   = Number(amount || order.total);

    await client.query('BEGIN');

    // Log confirmation record
    await client.query(
      `INSERT INTO src_payment_confirmations
         (order_id, confirmed_by, payment_method, amount, reference, evidence_url, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [oref, req.user.id, payment_method, amt, reference || null, evidence_url || null, status, notes || null]
    );

    // Update order payment status
    if (status === 'confirmed') {
      const newPayStatus = amt >= Number(order.total) ? 'paid' : 'partial';
      await client.query(
        `UPDATE src_orders SET payment_status = $1 WHERE order_id = $2`,
        [newPayStatus, oref]
      );
    }

    await logActivity(client, {
      order_id: oref,
      actor_id: req.user.id,
      event:    'PAYMENT_MARKED',
      notes:    `${Rs(amt)} marked as ${status} via ${payment_method}. Ref: ${reference || '-'}`,
      meta:     { payment_method, amount: amt, reference, status },
    });

    await client.query('COMMIT');

    return res.json({
      message: status === 'confirmed' ? 'Payment marked as paid' : 'Payment submitted for review',
      order_id: oref,
      amount:   amt,
      status,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('markOrderPaid error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

/** PATCH /api/fulfillment/payments/:confirmationId/confirm  –  approve / reject payment evidence */
const reviewPaymentConfirmation = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { confirmationId } = req.params;
    const { action, notes } = req.body;  // action: 'approve' | 'reject'

    if (!['approve', 'reject'].includes(action))
      return res.status(400).json({ message: 'action must be "approve" or "reject"' });

    const pcRes = await pool.query(
      `SELECT * FROM src_payment_confirmations WHERE id = $1`,
      [Number(confirmationId)]
    );
    if (!pcRes.rows.length)
      return res.status(404).json({ message: 'Payment confirmation record not found' });

    const pc     = pcRes.rows[0];
    const newSt  = action === 'approve' ? 'confirmed' : 'rejected';

    await client.query('BEGIN');

    await client.query(
      `UPDATE src_payment_confirmations SET status = $1 WHERE id = $2`,
      [newSt, pc.id]
    );

    if (action === 'approve') {
      const orderRes = await pool.query(
        `SELECT total FROM src_orders WHERE order_id = $1`, [pc.order_id]
      );
      if (orderRes.rows.length) {
        const newPayStatus = Number(pc.amount) >= Number(orderRes.rows[0].total) ? 'paid' : 'partial';
        await client.query(
          `UPDATE src_orders SET payment_status = $1 WHERE order_id = $2`,
          [newPayStatus, pc.order_id]
        );
      }
    }

    await logActivity(client, {
      order_id: pc.order_id,
      actor_id: req.user.id,
      event:    `PAYMENT_${action.toUpperCase()}D`,
      notes,
      meta:     { confirmation_id: pc.id, action },
    });

    await client.query('COMMIT');

    return res.json({ message: `Payment ${newSt}`, confirmation_id: pc.id, new_status: newSt });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('reviewPaymentConfirmation error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 7.  NOTES / ACTIVITY RECORDING
// ══════════════════════════════════════════════════════════════════════════════

/** POST /api/fulfillment/orders/:orderId/notes  –  add note to order */
const addOrderNote = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { orderId } = req.params;
    const { notes, event = 'NOTE', meta = {} } = req.body;

    if (!notes?.trim())
      return res.status(400).json({ message: 'notes is required' });

    const orderRes = await pool.query(
      `SELECT order_id FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const oref = orderRes.rows[0].order_id;

    await client.query('BEGIN');
    await logActivity(client, { order_id: oref, actor_id: req.user.id, event, notes: notes.trim(), meta });
    await client.query('COMMIT');

    return res.json({ message: 'Note added', order_id: oref });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('addOrderNote error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

/** GET /api/fulfillment/orders/:orderId/activity  –  get full activity log */
const getOrderActivity = async (req, res) => {
  try {
    const { orderId } = req.params;
    const orderRes = await pool.query(
      `SELECT order_id FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const oref = orderRes.rows[0].order_id;
    const rows = await pool.query(
      `SELECT fa.*, u.name AS actor_name, u.role AS actor_role
         FROM src_fulfillment_activity fa
         LEFT JOIN src_users u ON u.id = fa.actor_id
        WHERE fa.order_id = $1
        ORDER BY fa.created_at ASC`,
      [oref]
    );

    return res.json({ order_id: oref, activity: rows.rows });
  } catch (err) {
    console.error('getOrderActivity error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 8.  BARCODE  –  GET /api/fulfillment/orders/:orderId/barcode
// ══════════════════════════════════════════════════════════════════════════════
const getOrderBarcode = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { format = 'png', type = 'code128' } = req.query;

    const orderRes = await pool.query(
      `SELECT order_id, invoice_number FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
      [orderId]
    );
    if (!orderRes.rows.length)
      return res.status(404).json({ message: 'Order not found' });

    const oref = orderRes.rows[0].order_id;
    const text = orderRes.rows[0].invoice_number || oref;

    if (type === 'qr') {
      const url = `${(process.env.FRONTEND_URL || 'https://www.shriramclothings.in').split(',')[0]}/order/${oref}`;
      const qrPng = await QRCode.toBuffer(url, { type: 'png', width: 300, margin: 2 });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="qr_${oref}.png"`);
      return res.send(qrPng);
    }

    const png = await bwipjs.toBuffer({
      bcid:        type === 'ean13' ? 'ean13' : 'code128',
      text,
      scale:       3,
      height:      12,
      includetext: true,
      textxalign:  'center',
      backgroundcolor: 'ffffff',
    });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="barcode_${oref}.png"`);
    return res.send(png);
  } catch (err) {
    console.error('getOrderBarcode error:', err);
    res.status(500).json({ message: 'Barcode generation failed', detail: err.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 9.  DASHBOARD METRICS  –  GET /api/fulfillment/dashboard
// ══════════════════════════════════════════════════════════════════════════════
const getDashboard = async (req, res) => {
  try {
    const { period = '30' } = req.query;  // days
    const days = Math.min(Math.max(Number(period) || 30, 1), 365);

    const [
      ordersKpi,
      revenueKpi,
      codKpi,
      fulfillmentKpi,
      paymentBreakdown,
      statusBreakdown,
      stageBreakdown,
      overdueInstalments,
      topProducts,
      dailyFlow,
      pendingPaymentReview,
    ] = await Promise.all([
      // Orders KPI
      pool.query(`
        SELECT
          COUNT(*)                                               AS total_orders,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day') AS orders_today,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') AS orders_7d,
          COUNT(*) FILTER (WHERE status = 'pending')            AS pending,
          COUNT(*) FILTER (WHERE status = 'delivered')          AS delivered,
          COUNT(*) FILTER (WHERE status = 'returned')           AS returned,
          COUNT(*) FILTER (WHERE status = 'cancelled')          AS cancelled
        FROM src_orders
        WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
      `, [days]),

      // Revenue KPI
      pool.query(`
        SELECT
          COALESCE(SUM(total),0)                                              AS gross_revenue,
          COALESCE(SUM(total) FILTER (WHERE payment_status='paid'),0)         AS collected_revenue,
          COALESCE(SUM(total) FILTER (WHERE payment_status='pending'),0)      AS pending_revenue,
          COALESCE(SUM(total) FILTER (WHERE payment_status='partial'),0)      AS partial_revenue,
          COALESCE(AVG(total),0)                                              AS avg_order_value,
          COALESCE(SUM(delivery_charge),0)                                    AS total_delivery_charges,
          COALESCE(SUM(discount_amount),0)                                    AS total_discounts
        FROM src_orders
        WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
      `, [days]),

      // COD KPI
      pool.query(`
        SELECT
          COUNT(o.*)                                             AS cod_orders,
          COALESCE(SUM(o.total),0)                              AS cod_total_expected,
          COALESCE(SUM(cc.amount_collected),0)                  AS cod_collected,
          COALESCE(SUM(cc.shortfall),0)                         AS cod_shortfall,
          COUNT(*) FILTER (WHERE cc.is_confirmed = TRUE)        AS cod_confirmed,
          COUNT(*) FILTER (WHERE cc.is_confirmed = FALSE AND cc.order_id IS NOT NULL) AS cod_pending_confirm,
          COUNT(*) FILTER (WHERE cc.order_id IS NULL)           AS cod_not_yet_collected
        FROM src_orders o
        LEFT JOIN src_cod_collections cc ON cc.order_id = o.order_id
        WHERE o.payment_method = 'cod'
          AND o.created_at >= NOW() - ($1 || ' days')::INTERVAL
      `, [days]),

      // Fulfillment stage KPI
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'pending')            AS awaiting_packing,
          COUNT(*) FILTER (WHERE status = 'confirmed')          AS packing_in_progress,
          COUNT(*) FILTER (WHERE status = 'processing')         AS dispatched,
          COUNT(*) FILTER (WHERE status = 'shipped')            AS in_transit,
          COUNT(*) FILTER (WHERE status = 'delivered')          AS delivered,
          COUNT(*) FILTER (WHERE status = 'returned')           AS returned
        FROM src_orders
        WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
      `, [days]),

      // Payment method breakdown
      pool.query(`
        SELECT payment_method, COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue
        FROM src_orders
        WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
        GROUP BY payment_method
        ORDER BY revenue DESC
      `, [days]),

      // Status breakdown
      pool.query(`
        SELECT status, COUNT(*) AS count, COALESCE(SUM(total),0) AS total
        FROM src_orders
        WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
        GROUP BY status
        ORDER BY count DESC
      `, [days]),

      // Stage breakdown (from fulfillment stages)
      pool.query(`
        SELECT stage, COUNT(DISTINCT order_id) AS count
        FROM src_fulfillment_stages
        WHERE stage_at >= NOW() - ($1 || ' days')::INTERVAL
        GROUP BY stage
        ORDER BY count DESC
      `, [days]),

      // Overdue instalments
      pool.query(`
        SELECT COUNT(*) AS overdue_count,
               COALESCE(SUM(amount_due - amount_paid),0) AS overdue_amount
        FROM src_payment_plans
        WHERE status IN ('pending','partial') AND due_date < CURRENT_DATE
      `),

      // Top products by order count
      pool.query(`
        SELECT p.title, COUNT(oi.id) AS order_count,
               COALESCE(SUM(oi.quantity),0) AS qty_sold,
               COALESCE(SUM(oi.price * oi.quantity),0) AS revenue
          FROM src_order_items oi
          JOIN src_products p ON p.id = oi.product_id
          JOIN src_orders o ON o.id = oi.order_id
         WHERE o.created_at >= NOW() - ($1 || ' days')::INTERVAL
         GROUP BY p.id, p.title
         ORDER BY revenue DESC
         LIMIT 10
      `, [days]),

      // Daily order volume (flow)
      pool.query(`
        SELECT DATE(created_at) AS day,
               COUNT(*)          AS order_count,
               COALESCE(SUM(total),0) AS revenue
          FROM src_orders
         WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
         GROUP BY day
         ORDER BY day ASC
      `, [days]),

      // Pending payment review
      pool.query(`
        SELECT pc.*, o.full_name, o.order_id, o.total, u.name AS confirmer_name
          FROM src_payment_confirmations pc
          JOIN src_orders o ON o.order_id = pc.order_id
          LEFT JOIN src_users u ON u.id = pc.confirmed_by
         WHERE pc.status = 'pending_review'
         ORDER BY pc.confirmed_at DESC
         LIMIT 20
      `),
    ]);

    // Fulfillment rate
    const ord      = ordersKpi.rows[0];
    const rev      = revenueKpi.rows[0];
    const cod      = codKpi.rows[0];
    const ful      = fulfillmentKpi.rows[0];
    const oi       = overdueInstalments.rows[0];

    const totalOrders   = Number(ord.total_orders);
    const deliveredCnt  = Number(ful.delivered);
    const fulfillRate   = totalOrders > 0 ? ((deliveredCnt / totalOrders) * 100).toFixed(1) : '0.0';

    const codCollectionRate =
      Number(cod.cod_orders) > 0
        ? ((Number(cod.cod_confirmed) / Number(cod.cod_orders)) * 100).toFixed(1)
        : '0.0';

    return res.json({
      period_days:   days,
      generated_at:  nowIST(),

      kpi: {
        orders: {
          total:        Number(ord.total_orders),
          today:        Number(ord.orders_today),
          last_7_days:  Number(ord.orders_7d),
          pending:      Number(ord.pending),
          delivered:    Number(ord.delivered),
          returned:     Number(ord.returned),
          cancelled:    Number(ord.cancelled),
          fulfillment_rate_pct: fulfillRate,
        },
        revenue: {
          gross:                 Number(rev.gross_revenue),
          collected:             Number(rev.collected_revenue),
          pending:               Number(rev.pending_revenue),
          partial:               Number(rev.partial_revenue),
          avg_order_value:       Number(rev.avg_order_value),
          total_delivery_charges: Number(rev.total_delivery_charges),
          total_discounts:       Number(rev.total_discounts),
          collection_rate_pct:   Number(rev.gross_revenue) > 0
            ? ((Number(rev.collected_revenue) / Number(rev.gross_revenue)) * 100).toFixed(1)
            : '0.0',
        },
        cod: {
          total_cod_orders:      Number(cod.cod_orders),
          expected:              Number(cod.cod_total_expected),
          collected:             Number(cod.cod_collected),
          shortfall:             Number(cod.cod_shortfall),
          confirmed:             Number(cod.cod_confirmed),
          pending_confirmation:  Number(cod.cod_pending_confirm),
          not_yet_collected:     Number(cod.cod_not_yet_collected),
          collection_rate_pct:   codCollectionRate,
        },
        pipeline: {
          awaiting_packing:    Number(ful.awaiting_packing),
          packing_in_progress: Number(ful.packing_in_progress),
          dispatched:          Number(ful.dispatched),
          in_transit:          Number(ful.in_transit),
          delivered:           Number(ful.delivered),
          returned:            Number(ful.returned),
        },
        payment_plans: {
          overdue_count:  Number(oi.overdue_count),
          overdue_amount: Number(oi.overdue_amount),
        },
      },

      charts: {
        payment_method_breakdown: paymentBreakdown.rows,
        status_breakdown:         statusBreakdown.rows,
        stage_activity:           stageBreakdown.rows,
        daily_flow:               dailyFlow.rows,
        top_products:             topProducts.rows,
      },

      pending_payment_reviews: pendingPaymentReview.rows,
    });
  } catch (err) {
    console.error('getDashboard error:', err);
    res.status(500).json({ message: 'Dashboard error', detail: err.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 10.  OVERDUE PAYMENT PLAN LIST  –  GET /api/fulfillment/payment-plans/overdue
// ══════════════════════════════════════════════════════════════════════════════
const listOverdueInstalments = async (req, res) => {
  try {
    const { page = 1, limit = 30 } = req.query;
    const offset = (Number(page) - 1) * Number(limit);

    const rows = await pool.query(
      `SELECT pp.*, o.full_name, o.mobile, o.total AS order_total,
              o.payment_status AS order_payment_status
         FROM src_payment_plans pp
         JOIN src_orders o ON o.order_id = pp.order_id
        WHERE pp.status IN ('pending','partial') AND pp.due_date < CURRENT_DATE
        ORDER BY pp.due_date ASC
        LIMIT $1 OFFSET $2`,
      [Number(limit), offset]
    );

    const countRes = await pool.query(
      `SELECT COUNT(*) FROM src_payment_plans WHERE status IN ('pending','partial') AND due_date < CURRENT_DATE`
    );

    return res.json({
      instalments: rows.rows,
      total:       Number(countRes.rows[0].count),
      page:        Number(page),
      limit:       Number(limit),
    });
  } catch (err) {
    console.error('listOverdueInstalments error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 11.  BULK STAGE UPDATE  –  POST /api/fulfillment/bulk/stage
// ══════════════════════════════════════════════════════════════════════════════
const bulkAdvanceStage = async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const { order_ids, stage, notes, courier, tracking_id } = req.body;

    if (!Array.isArray(order_ids) || !order_ids.length)
      return res.status(400).json({ message: 'order_ids array is required' });

    const VALID = ['packed','dispatched','shipped','out_for_delivery','delivered','returned','cancelled'];
    if (!VALID.includes(stage))
      return res.status(400).json({ message: `Invalid stage` });

    await client.query('BEGIN');
    const results = [];

    for (const oid of order_ids) {
      try {
        const orderRes = await client.query(
          `SELECT order_id, payment_method FROM src_orders WHERE id::text = $1 OR order_id = $1 LIMIT 1`,
          [oid]
        );
        if (!orderRes.rows.length) {
          results.push({ order_id: oid, success: false, reason: 'not found' });
          continue;
        }
        const oref = orderRes.rows[0].order_id;

        await client.query(
          `INSERT INTO src_fulfillment_stages (order_id, stage, actor_id, notes, courier, tracking_id)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (order_id, stage) DO UPDATE
             SET stage_at = NOW(), actor_id=$3, notes=$4, courier=$5, tracking_id=$6`,
          [oref, stage, req.user.id, notes || null, courier || null, tracking_id || null]
        );

        const stageStatusMap = {
          packed:'confirmed', dispatched:'processing', shipped:'shipped',
          out_for_delivery:'shipped', delivered:'delivered', returned:'returned', cancelled:'cancelled',
        };
        if (stageStatusMap[stage]) {
          await client.query(`UPDATE src_orders SET status=$1 WHERE order_id=$2`, [stageStatusMap[stage], oref]);
        }

        await logActivity(client, { order_id: oref, actor_id: req.user.id, event: `BULK_STAGE:${stage}`, notes, meta: { courier, tracking_id } });
        results.push({ order_id: oref, success: true });
      } catch (e) {
        results.push({ order_id: oid, success: false, reason: e.message });
      }
    }

    await client.query('COMMIT');

    const successCount = results.filter(r => r.success).length;
    return res.json({
      message: `${successCount}/${order_ids.length} orders updated to stage: ${stage}`,
      results,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('bulkAdvanceStage error:', err);
    res.status(500).json({ message: 'Server error', detail: err.message });
  } finally {
    if (client) client.release();
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 12.  SETUP ENDPOINT  –  POST /api/fulfillment/setup
// ══════════════════════════════════════════════════════════════════════════════
const setupTables = async (req, res) => {
  try {
    await ensureTables();
    return res.json({ message: 'Fulfillment tables ensured ✅' });
  } catch (err) {
    console.error('setupTables error:', err);
    res.status(500).json({ message: 'Setup error', detail: err.message });
  }
};

module.exports = {
  // Order viewing
  getOrderDetail,
  listOrders,
  getOrderBarcode,

  // Pipeline
  advanceStage,
  bulkAdvanceStage,

  // COD
  listCOD,
  recordCODCollection,
  confirmCODCollection,

  // Payment planning
  createPaymentPlan,
  getPaymentPlan,
  recordInstalmentPayment,

  // Manual payment
  markOrderPaid,
  reviewPaymentConfirmation,

  // Notes & activity
  addOrderNote,
  getOrderActivity,

  // Dashboard
  getDashboard,
  listOverdueInstalments,

  // Admin setup
  setupTables,
};

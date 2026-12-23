'use strict';

const crypto = require('crypto');
const { pool } = require('../config/db');
const LabelSvc = require('../services/ShippingLabelService');
const Orch = require('../services/ShippingOrchestratorService');

const ADMIN_OR_MANAGER = [
  'super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager',
  'shipment_manager', 'warehouse_manager',
];

const SHIPPING_STAFF_ROLES = [
  ...ADMIN_OR_MANAGER,
  'packing_staff', 'dispatch_staff', 'courier_operator', 'delivery_coordinator',
  'inventory_manager', 'cashier', 'employee',
];

// ─── 1. Centralized Dashboard & Live Analytics ────────────────────────────────
const getDashboard = async (req, res) => {
  try {
    const [orderStatsRes, shipStatsRes, pkgStatsRes, labelStatsRes, printStatsRes, printerStatsRes, recentJobsRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE fulfilment_stage IN ('order_received','pending_verification') AND status != 'cancelled')::int AS incoming_orders,
          COUNT(*) FILTER (WHERE verification_status = 'pending' AND status != 'cancelled')::int AS pending_verification,
          COUNT(*) FILTER (WHERE verification_status = 'verified' AND status != 'cancelled')::int AS verified_orders,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'picking_in_progress')::int AS picking_in_progress,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'packing_in_progress')::int AS packing_in_progress,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'packed')::int AS packed_orders,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'label_generated')::int AS label_generated,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'printing_pending')::int AS printing_pending,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'label_printed')::int AS label_printed,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'ready_for_dispatch')::int AS ready_for_dispatch,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'dispatched' OR status = 'shipped')::int AS dispatched,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'in_transit' OR shipment_status = 'in_transit')::int AS in_transit,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'delivered' OR status = 'delivered')::int AS delivered,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'delivery_failed' OR shipment_status = 'delivery_failed')::int AS failed_deliveries,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'returned' OR status = 'refunded')::int AS returned_orders,
          COUNT(*) FILTER (WHERE fulfilment_stage = 'cancelled' OR status = 'cancelled')::int AS cancelled_orders
        FROM src_orders
        WHERE COALESCE(sales_channel, 'WEBSITE') = 'WEBSITE'
          AND created_at >= NOW() - INTERVAL '90 days'
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_shipments,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_shipments,
          COUNT(*) FILTER (WHERE status IN ('processing','ready_for_dispatch'))::int AS ready_shipments,
          COUNT(*) FILTER (WHERE status IN ('picked_up','in_transit','out_for_delivery'))::int AS active_transit,
          COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered_shipments,
          COUNT(*) FILTER (WHERE status IN ('delivery_failed','rto_initiated','rto_in_transit'))::int AS failed_or_rto
        FROM src_shipments WHERE is_archived = FALSE
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_packages,
          COUNT(*) FILTER (WHERE status = 'packed' AND label_status = 'pending')::int AS packages_ready_for_labels,
          COUNT(*) FILTER (WHERE status = 'label_generated')::int AS packages_label_generated,
          COUNT(*) FILTER (WHERE status = 'printed')::int AS packages_label_printed,
          COUNT(*) FILTER (WHERE status = 'ready_for_dispatch')::int AS packages_ready_for_dispatch
        FROM src_shipment_packages WHERE status != 'cancelled'
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_labels,
          COUNT(*) FILTER (WHERE status IN ('generated','printing_pending'))::int AS labels_pending_print,
          COUNT(*) FILTER (WHERE status IN ('printed','submitted'))::int AS labels_printed,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS labels_failed
        FROM src_shipping_labels WHERE status != 'void'
      `),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status IN ('pending','queued','processing'))::int AS queue_pending,
          COUNT(*) FILTER (WHERE status IN ('printed','submitted'))::int AS jobs_printed,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS jobs_failed
        FROM src_print_jobs
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_printers,
          COUNT(*) FILTER (WHERE status = 'online')::int AS online_printers,
          COUNT(*) FILTER (WHERE status = 'offline')::int AS offline_printers,
          COUNT(*) FILTER (WHERE status = 'error')::int AS error_printers
        FROM src_printer_configurations
      `),
      pool.query(`
        SELECT pj.*, o.order_id AS order_code, o.full_name AS customer_name, l.label_code, p.package_code
        FROM src_print_jobs pj
        LEFT JOIN src_orders o ON o.id = pj.order_id
        LEFT JOIN src_shipping_labels l ON l.id = pj.label_id
        LEFT JOIN src_shipment_packages p ON p.id = pj.package_id
        ORDER BY pj.created_at DESC
        LIMIT 12
      `),
    ]);

    const settings = await Orch.getShippingSettings(pool, 1);

    res.json({
      success: true,
      data: {
        orders: orderStatsRes.rows[0] || {},
        shipments: shipStatsRes.rows[0] || {},
        packages: pkgStatsRes.rows[0] || {},
        labels: labelStatsRes.rows[0] || {},
        print_queue: printStatsRes.rows[0] || {},
        printers: printerStatsRes.rows[0] || {},
        recent_jobs: recentJobsRes.rows || [],
        settings,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── 2. Synchronized Shipping Orders List & Detail ────────────────────────────
const listShippingOrders = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      fulfilment_stage = '',
      verification_status = '',
      payment_method = '',
      courier_id = '',
      label_status = '',
      date_from = '',
      date_to = '',
    } = req.query;

    const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const pg = Math.max(1, parseInt(page, 10) || 1);
    const offset = (pg - 1) * lim;

    const conds = [`COALESCE(o.sales_channel,'WEBSITE') = 'WEBSITE'`];
    const params = [];
    let idx = 1;

    if (search && search.trim()) {
      conds.push(`(
        o.order_id ILIKE $${idx} OR o.invoice_number ILIKE $${idx} OR o.full_name ILIKE $${idx}
        OR o.mobile ILIKE $${idx} OR o.pincode ILIKE $${idx} OR COALESCE(s.tracking_number,'') ILIKE $${idx}
      )`);
      params.push(`%${search.trim()}%`);
      idx++;
    }
    if (fulfilment_stage) {
      conds.push(`o.fulfilment_stage = $${idx}`);
      params.push(fulfilment_stage);
      idx++;
    }
    if (verification_status) {
      conds.push(`o.verification_status = $${idx}`);
      params.push(verification_status);
      idx++;
    }
    if (payment_method) {
      conds.push(`LOWER(o.payment_method) = LOWER($${idx})`);
      params.push(payment_method);
      idx++;
    }
    if (courier_id) {
      conds.push(`s.courier_partner_id = $${idx}`);
      params.push(Number(courier_id));
      idx++;
    }
    if (label_status) {
      conds.push(`COALESCE(s.label_status, 'pending') = $${idx}`);
      params.push(label_status);
      idx++;
    }
    if (date_from) {
      conds.push(`o.created_at >= $${idx}::timestamptz`);
      params.push(date_from);
      idx++;
    }
    if (date_to) {
      conds.push(`o.created_at <= $${idx}::timestamptz`);
      params.push(date_to);
      idx++;
    }

    const whereSql = conds.join(' AND ');
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM src_orders o
       LEFT JOIN src_shipments s ON s.order_id = o.id AND s.is_archived = FALSE
       WHERE ${whereSql}`,
      params
    );

    const rowsRes = await pool.query(
      `SELECT o.*,
              s.id AS shipment_db_id, s.shipment_id AS shipment_code, s.status AS courier_shipment_status,
              s.tracking_number AS awb_number, COALESCE(s.courier_name, cp.name) AS resolved_courier_name,
              s.courier_partner_id, s.label_status AS shipment_label_status,
              (SELECT COUNT(*)::int FROM src_order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT COALESCE(SUM(oi.quantity),0)::int FROM src_order_items oi WHERE oi.order_id = o.id) AS unit_count,
              (SELECT COUNT(*)::int FROM src_shipment_packages p WHERE p.order_id = o.id AND p.status != 'cancelled') AS package_count,
              (SELECT json_agg(json_build_object('id', p.id, 'package_code', p.package_code, 'package_number', p.package_number, 'total_packages', p.total_packages, 'weight_kg', p.weight_kg, 'length_cm', p.length_cm, 'width_cm', p.width_cm, 'height_cm', p.height_cm, 'status', p.status, 'label_status', p.label_status) ORDER BY p.package_number ASC)
               FROM src_shipment_packages p WHERE p.order_id = o.id AND p.status != 'cancelled') AS packages,
              (SELECT row_to_json(lx) FROM (
                SELECT l.id, l.label_code, l.preset_code, l.template_id, l.width_mm, l.height_mm, l.status, l.print_count, l.last_printed_at,
                       l.four_codes_meta->>'qr_payload_type' AS qr_payload_type
                FROM src_shipping_labels l WHERE l.order_id = o.id AND l.status != 'void' ORDER BY l.id DESC LIMIT 1
              ) lx) AS latest_label
       FROM src_orders o
       LEFT JOIN src_shipments s ON s.order_id = o.id AND s.is_archived = FALSE
       LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id
       WHERE ${whereSql}
       ORDER BY o.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, lim, offset]
    );

    res.json({
      success: true,
      orders: rowsRes.rows,
      pagination: {
        page: pg,
        limit: lim,
        total: countRes.rows[0]?.total || 0,
        pages: Math.ceil((countRes.rows[0]?.total || 0) / lim),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const getShippingOrderDetail = async (req, res) => {
  try {
    const idParam = String(req.params.id || '').trim();
    const oRes = await pool.query(
      `SELECT o.*, u.name AS verified_by_name
       FROM src_orders o
       LEFT JOIN src_users u ON u.id = o.verified_by
       WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN o.id = $1::int ELSE UPPER(o.order_id) = UPPER($1) END)
       LIMIT 1`,
      [idParam]
    );
    if (!oRes.rows.length) return res.status(404).json({ success: false, message: 'Order not found' });
    const order = oRes.rows[0];

    const client = await pool.connect();
    let pickingItems = [];
    try {
      pickingItems = await Orch.ensureOrderPickingList(client, order.id);
    } finally {
      client.release();
    }

    const [itemsRes, packagesRes, pkgItemsRes, shipRes, labelsRes, jobsRes] = await Promise.all([
      pool.query(
        `SELECT oi.*, COALESCE(NULLIF(oi.sku,''), v.sku, p.product_code) AS resolved_sku,
                COALESCE(NULLIF(oi.barcode,''), v.barcode, p.barcode) AS resolved_barcode,
                v.stock AS current_variant_stock
         FROM src_order_items oi
         LEFT JOIN src_product_variants v ON v.id = oi.variant_id
         LEFT JOIN src_products p ON p.id = oi.product_id
         WHERE oi.order_id = $1 ORDER BY oi.id ASC`,
        [order.id]
      ),
      pool.query(`SELECT * FROM src_shipment_packages WHERE order_id = $1 AND status != 'cancelled' ORDER BY package_number ASC`, [order.id]),
      pool.query(`SELECT * FROM src_shipment_package_items WHERE order_id = $1 ORDER BY id ASC`, [order.id]),
      pool.query(
        `SELECT s.*, cp.name AS cp_name FROM src_shipments s LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id
         WHERE s.order_id = $1 AND s.is_archived = FALSE ORDER BY s.id DESC LIMIT 1`,
        [order.id]
      ),
      pool.query(
        `SELECT l.*, t.name AS template_name FROM src_shipping_labels l
         LEFT JOIN src_shipping_label_templates t ON t.id = l.template_id
         WHERE l.order_id = $1 AND l.status != 'void' ORDER BY l.id DESC`,
        [order.id]
      ),
      pool.query(
        `SELECT * FROM src_print_jobs WHERE order_id = $1 ORDER BY created_at DESC LIMIT 25`,
        [order.id]
      ),
    ]);

    const pkgs = packagesRes.rows.map((p) => ({
      ...p,
      items: pkgItemsRes.rows.filter((pi) => pi.package_id === p.id),
    }));

    res.json({
      success: true,
      data: {
        order,
        items: itemsRes.rows,
        picking_items: pickingItems,
        packages: pkgs,
        shipment: shipRes.rows[0] || null,
        labels: labelsRes.rows,
        print_jobs: jobsRes.rows,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── 3. Order Verification ────────────────────────────────────────────────────
const verifyOrderForShipping = async (req, res) => {
  const { verification_status = 'verified', verification_notes = '', shipping_notes = '' } = req.body;
  if (!['verified', 'flagged', 'on_hold', 'pending'].includes(verification_status)) {
    return res.status(400).json({ success: false, message: 'Invalid verification_status' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const idParam = String(req.params.id || '').trim();
    const oRes = await client.query(
      `SELECT * FROM src_orders WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN id=$1::int ELSE UPPER(order_id)=UPPER($1) END) FOR UPDATE`,
      [idParam]
    );
    if (!oRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const order = oRes.rows[0];

    if (verification_status === 'verified') {
      if (!order.full_name || !order.mobile || !order.address || !order.pincode) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Incomplete delivery address or PIN code — cannot verify for fulfilment' });
      }
      if (order.status === 'cancelled') {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Cancelled order cannot be verified' });
      }
    }

    const upd = await client.query(
      `UPDATE src_orders
       SET verification_status = $1::text,
           verified_by = CASE WHEN $1::text = 'verified' THEN $2 ELSE verified_by END,
           verified_at = CASE WHEN $1::text = 'verified' THEN NOW() ELSE verified_at END,
           verification_notes = COALESCE(NULLIF($3,''), verification_notes),
           shipping_notes = COALESCE(NULLIF($4,''), shipping_notes),
           fulfilment_stage = CASE
             WHEN $1::text = 'verified' AND fulfilment_stage IN ('order_received','pending_verification') THEN 'verified'
             ELSE fulfilment_stage
           END,
           status = CASE WHEN $1::text = 'verified' AND status = 'pending' THEN 'confirmed' ELSE status END,
           updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [verification_status, req.user.id, verification_notes, shipping_notes, order.id]
    );

    await client.query(
      `UPDATE src_shipments SET verification_status = $1::text, is_verified = ($1::text = 'verified'), updated_at = NOW() WHERE order_id = $2 AND is_archived = FALSE`,
      [verification_status, order.id]
    );

    await Orch.ensureOrderPickingList(client, order.id);
    await client.query('COMMIT');

    Orch.emitShippingEvent('shipping:order_verified', {
      order_id: order.id,
      order_code: order.order_id,
      verification_status,
      fulfilment_stage: upd.rows[0].fulfilment_stage,
    });

    let autoPrint = null;
    if (verification_status === 'verified') {
      autoPrint = await Orch.triggerAutoPrintIfEligible('order_verified', {
        orderId: order.id,
        actorId: req.user.id,
      });
    }

    res.json({ success: true, order: upd.rows[0], auto_print: autoPrint });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

// ─── 4. Warehouse Picking & Barcode Scan Verification ─────────────────────────
const getPickingList = async (req, res) => {
  const client = await pool.connect();
  try {
    const idParam = String(req.params.id || '').trim();
    const oRes = await client.query(
      `SELECT id FROM src_orders WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN id=$1::int ELSE UPPER(order_id)=UPPER($1) END) LIMIT 1`,
      [idParam]
    );
    if (!oRes.rows.length) return res.status(404).json({ success: false, message: 'Order not found' });
    const items = await Orch.ensureOrderPickingList(client, oRes.rows[0].id);
    res.json({ success: true, order_id: oRes.rows[0].id, items });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const scanPickingItem = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const idParam = String(req.params.id || '').trim();
    const oRes = await client.query(
      `SELECT id FROM src_orders WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN id=$1::int ELSE UPPER(order_id)=UPPER($1) END) LIMIT 1`,
      [idParam]
    );
    if (!oRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const { scanned_code, order_item_id, qty = 1 } = req.body;
    const out = await Orch.scanAndPickProduct(client, {
      orderId: oRes.rows[0].id,
      scannedCode: scanned_code,
      orderItemId: order_item_id || null,
      qty,
      actorId: req.user.id,
    });
    await client.query('COMMIT');
    res.json({ success: true, ...out });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  } finally {
    client.release();
  }
};

// ─── 5. Multi-Package Creation, Packing & Dispatch ────────────────────────────
const listPackages = async (req, res) => {
  try {
    const { page = 1, limit = 25, status = '', label_status = '', search = '', order_id = '' } = req.query;
    const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
    const pg = Math.max(1, parseInt(page, 10) || 1);
    const offset = (pg - 1) * lim;

    const conds = [`p.status != 'cancelled'`];
    const params = [];
    let idx = 1;

    if (status) { conds.push(`p.status = $${idx++}`); params.push(status); }
    if (label_status) { conds.push(`p.label_status = $${idx++}`); params.push(label_status); }
    if (order_id) { conds.push(`p.order_id = $${idx++}`); params.push(Number(order_id)); }
    if (search && search.trim()) {
      conds.push(`(p.package_code ILIKE $${idx} OR o.order_id ILIKE $${idx} OR o.full_name ILIKE $${idx} OR COALESCE(s.tracking_number,'') ILIKE $${idx})`);
      params.push(`%${search.trim()}%`);
      idx++;
    }

    const whereSql = conds.join(' AND ');
    const [cnt, rows] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total FROM src_shipment_packages p
         LEFT JOIN src_orders o ON o.id = p.order_id
         LEFT JOIN src_shipments s ON s.id = p.shipment_id
         WHERE ${whereSql}`,
        params
      ),
      pool.query(
        `SELECT p.*, o.order_id AS order_code, o.invoice_number, o.full_name AS customer_name,
                o.mobile, o.pincode, o.city, o.state, o.payment_method, o.payment_status, o.total AS order_total,
                s.shipment_id AS shipment_code, s.tracking_number AS awb_number,
                COALESCE(s.courier_name, cp.name) AS courier_name,
                (SELECT COUNT(*)::int FROM src_shipment_package_items pi WHERE pi.package_id = p.id) AS line_count,
                (SELECT COALESCE(SUM(pi.packed_qty),0)::int FROM src_shipment_package_items pi WHERE pi.package_id = p.id) AS unit_count,
                (SELECT row_to_json(lx) FROM (
                  SELECT l.id, l.label_code, l.preset_code, l.width_mm, l.height_mm, l.status, l.print_count
                  FROM src_shipping_labels l WHERE l.package_id = p.id AND l.status != 'void' ORDER BY l.id DESC LIMIT 1
                ) lx) AS latest_label
         FROM src_shipment_packages p
         LEFT JOIN src_orders o ON o.id = p.order_id
         LEFT JOIN src_shipments s ON s.id = p.shipment_id
         LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id
         WHERE ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, lim, offset]
      ),
    ]);

    res.json({
      success: true,
      packages: rows.rows,
      pagination: { page: pg, limit: lim, total: cnt.rows[0]?.total || 0, pages: Math.ceil((cnt.rows[0]?.total || 0) / lim) },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const createOrderPackage = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const idParam = String(req.params.id || '').trim();
    const oRes = await client.query(
      `SELECT id FROM src_orders WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN id=$1::int ELSE UPPER(order_id)=UPPER($1) END) LIMIT 1`,
      [idParam]
    );
    if (!oRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const orderId = oRes.rows[0].id;
    const {
      shipment_id = null, warehouse_id = null, weight_kg, length_cm, width_cm, height_cm,
      box_type, notes, items = [], mark_packed = true, generate_label = true, preset_code = null, template_key = null,
    } = req.body;

    const pkg = await Orch.createOrUpdatePackage(client, {
      orderId,
      shipmentId: shipment_id,
      warehouseId: warehouse_id,
      weight_kg,
      length_cm,
      width_cm,
      height_cm,
      box_type,
      notes,
      items,
      markPacked: Boolean(mark_packed),
      actorId: req.user.id,
    });

    let labelResult = null;
    if (generate_label) {
      labelResult = await Orch.generateShippingLabel(client, {
        orderId,
        shipmentId: pkg.shipment_id,
        packageId: pkg.id,
        presetCode: preset_code || null,
        templateKey: template_key || null,
        actorId: req.user.id,
      });
    }

    await client.query('COMMIT');

    let autoPrint = null;
    if (mark_packed) {
      autoPrint = await Orch.triggerAutoPrintIfEligible('package_packed', {
        orderId,
        shipmentId: pkg.shipment_id,
        packageId: pkg.id,
        actorId: req.user.id,
      });
    } else {
      autoPrint = await Orch.triggerAutoPrintIfEligible('package_created', {
        orderId,
        shipmentId: pkg.shipment_id,
        packageId: pkg.id,
        actorId: req.user.id,
      });
    }

    res.status(201).json({
      success: true,
      package: pkg,
      label: labelResult?.label || null,
      recommendation: labelResult?.recommendation || null,
      overflow_warnings: labelResult?.overflow_warnings || [],
      auto_print: autoPrint,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const updatePackage = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pRes = await client.query('SELECT * FROM src_shipment_packages WHERE id = $1 LIMIT 1', [req.params.packageId]);
    if (!pRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Package not found' });
    }
    const existing = pRes.rows[0];
    const {
      weight_kg, length_cm, width_cm, height_cm, box_type, notes, items, mark_packed = false,
    } = req.body;

    const pkg = await Orch.createOrUpdatePackage(client, {
      orderId: existing.order_id,
      shipmentId: existing.shipment_id,
      packageId: existing.id,
      weight_kg,
      length_cm,
      width_cm,
      height_cm,
      box_type,
      notes,
      items,
      markPacked: Boolean(mark_packed),
      actorId: req.user.id,
    });
    await client.query('COMMIT');

    let autoPrint = null;
    if (mark_packed) {
      autoPrint = await Orch.triggerAutoPrintIfEligible('package_packed', {
        orderId: existing.order_id,
        shipmentId: pkg.shipment_id,
        packageId: pkg.id,
        actorId: req.user.id,
      });
    }

    res.json({ success: true, package: pkg, auto_print: autoPrint });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const markOrderReadyOrDispatch = async (req, res) => {
  const { stage = 'ready_for_dispatch', tracking_number = null, courier_name = null } = req.body;
  if (!['ready_for_dispatch', 'dispatched'].includes(stage)) {
    return res.status(400).json({ success: false, message: 'stage must be ready_for_dispatch or dispatched' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const idParam = String(req.params.id || '').trim();
    const oRes = await client.query(
      `SELECT * FROM src_orders WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN id=$1::int ELSE UPPER(order_id)=UPPER($1) END) FOR UPDATE`,
      [idParam]
    );
    if (!oRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const order = oRes.rows[0];

    await client.query(
      `UPDATE src_orders
       SET fulfilment_stage = $1::text,
           status = CASE WHEN $1::text = 'dispatched' THEN 'shipped' WHEN status = 'confirmed' THEN 'processing' ELSE status END,
           tracking_id = COALESCE(NULLIF($2,''), tracking_id),
           courier_name = COALESCE(NULLIF($3,''), courier_name),
           shipped_at = CASE WHEN $1::text = 'dispatched' THEN COALESCE(shipped_at, NOW()) ELSE shipped_at END,
           updated_at = NOW()
       WHERE id = $4`,
      [stage, tracking_number || '', courier_name || '', order.id]
    );

    await client.query(
      `UPDATE src_shipment_packages
       SET status = CASE WHEN status NOT IN ('cancelled','delivered') THEN $1::text ELSE status END, updated_at = NOW()
       WHERE order_id = $2`,
      [stage, order.id]
    );

    await client.query(
      `UPDATE src_shipments
       SET status = CASE WHEN $1::text = 'ready_for_dispatch' THEN 'ready_to_ship' ELSE 'in_transit' END,
           tracking_number = COALESCE(NULLIF($2,''), tracking_number),
           courier_name = COALESCE(NULLIF($3,''), courier_name),
           shipped_at = CASE WHEN $1::text = 'dispatched' THEN COALESCE(shipped_at, NOW()) ELSE shipped_at END,
           updated_at = NOW()
       WHERE order_id = $4 AND is_archived = FALSE`,
      [stage, tracking_number || '', courier_name || '', order.id]
    );

    await client.query('COMMIT');
    Orch.emitShippingEvent('shipping:dispatch_updated', { order_id: order.id, stage, tracking_number, courier_name });

    let autoPrint = null;
    if (stage === 'ready_for_dispatch') {
      autoPrint = await Orch.triggerAutoPrintIfEligible('ready_for_dispatch', { orderId: order.id, actorId: req.user.id });
    }

    res.json({ success: true, order_id: order.id, stage, auto_print: autoPrint });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

// ─── 6. Presets, Versioned Templates & Size Recommendation ────────────────────
const listPresets = (_req, res) => {
  res.json({ success: true, presets: LabelSvc.LABEL_DIMENSION_PRESETS });
};

const listTemplates = async (_req, res) => {
  try {
    const r = await pool.query('SELECT * FROM src_shipping_label_templates ORDER BY template_type ASC, is_default DESC, id ASC');
    res.json({ success: true, templates: r.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const createTemplate = async (req, res) => {
  try {
    const {
      template_key, name, description = '', template_type = 'large', preset_code = 'standard_100x150',
      width_mm = 100, height_mm = 150, orientation = 'portrait', margin_mm = 2.5, gap_mm = 2,
      print_density = 8, is_default = false, config = {},
    } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'Template name is required' });
    const key = template_key || `${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${crypto.randomBytes(2).toString('hex')}`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (is_default) {
        await client.query('UPDATE src_shipping_label_templates SET is_default = FALSE WHERE template_type = $1', [template_type]);
      }
      const r = await client.query(
        `INSERT INTO src_shipping_label_templates
           (template_key, name, description, template_type, preset_code, width_mm, height_mm, orientation,
            margin_mm, gap_mm, print_density, is_default, is_active, is_system, config, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,FALSE,$13::jsonb,$14) RETURNING *`,
        [key, name, description, template_type, preset_code, Number(width_mm), Number(height_mm), orientation, Number(margin_mm), Number(gap_mm), Number(print_density), Boolean(is_default), JSON.stringify(config || {}), req.user.id]
      );
      await client.query('COMMIT');
      res.status(201).json({ success: true, template: r.rows[0] });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const updateTemplate = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const curRes = await client.query('SELECT * FROM src_shipping_label_templates WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!curRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Template not found' });
    }
    const cur = curRes.rows[0];
    const {
      name, description, preset_code, width_mm, height_mm, orientation, margin_mm, gap_mm, print_density, is_default, is_active, config,
    } = req.body;

    if (is_default) {
      await client.query('UPDATE src_shipping_label_templates SET is_default = FALSE WHERE template_type = $1 AND id != $2', [cur.template_type, cur.id]);
    }

    const r = await client.query(
      `UPDATE src_shipping_label_templates
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           preset_code = COALESCE($3, preset_code),
           width_mm = COALESCE($4, width_mm),
           height_mm = COALESCE($5, height_mm),
           orientation = COALESCE($6, orientation),
           margin_mm = COALESCE($7, margin_mm),
           gap_mm = COALESCE($8, gap_mm),
           print_density = COALESCE($9, print_density),
           is_default = COALESCE($10, is_default),
           is_active = COALESCE($11, is_active),
           config = COALESCE($12::jsonb, config),
           version = version + 1,
           updated_at = NOW()
       WHERE id = $13 RETURNING *`,
      [
        name ?? null, description ?? null, preset_code ?? null,
        width_mm !== undefined ? Number(width_mm) : null,
        height_mm !== undefined ? Number(height_mm) : null,
        orientation ?? null,
        margin_mm !== undefined ? Number(margin_mm) : null,
        gap_mm !== undefined ? Number(gap_mm) : null,
        print_density !== undefined ? Number(print_density) : null,
        is_default !== undefined ? Boolean(is_default) : null,
        is_active !== undefined ? Boolean(is_active) : null,
        config !== undefined ? JSON.stringify(config) : null,
        cur.id,
      ]
    );
    await client.query('COMMIT');
    res.json({ success: true, template: r.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const deleteTemplate = async (req, res) => {
  try {
    const r = await pool.query('SELECT is_system FROM src_shipping_label_templates WHERE id = $1 LIMIT 1', [req.params.id]);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Template not found' });
    if (r.rows[0].is_system) return res.status(400).json({ success: false, message: 'System default templates cannot be deleted (you can edit or disable them).' });
    await pool.query('DELETE FROM src_shipping_label_templates WHERE id = $1', [req.params.id]);
    res.json({ success: true, message: 'Template deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const recommendLabelSizeEndpoint = async (req, res) => {
  try {
    const { order_id, package_id, printer_id, mode = 'large' } = req.body;
    const settings = await Orch.getShippingSettings(pool, 1);
    let pkg = {};
    let items = [];
    let printer = null;

    if (package_id) {
      const pRes = await pool.query('SELECT * FROM src_shipment_packages WHERE id = $1 LIMIT 1', [package_id]);
      if (pRes.rows.length) {
        pkg = pRes.rows[0];
        const piRes = await pool.query('SELECT * FROM src_shipment_package_items WHERE package_id = $1', [pkg.id]);
        items = piRes.rows;
      }
    } else if (order_id) {
      const oiRes = await pool.query('SELECT * FROM src_order_items WHERE order_id = $1', [order_id]);
      items = oiRes.rows;
    }
    if (printer_id) {
      const pr = await pool.query('SELECT * FROM src_printer_configurations WHERE id = $1 LIMIT 1', [printer_id]);
      printer = pr.rows[0] || null;
    }

    const recommendation = LabelSvc.recommendLabelPreset({ pkg, items, printer, shippingSettings: settings, mode });
    res.json({ success: true, ...recommendation });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── 7. Shipping Label Generation, Render Preview, PDF & Bulk PDF ─────────────
const listLabels = async (req, res) => {
  try {
    const { page = 1, limit = 25, status = '', preset_code = '', search = '', order_id = '' } = req.query;
    const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
    const pg = Math.max(1, parseInt(page, 10) || 1);
    const offset = (pg - 1) * lim;

    const conds = [`l.status != 'void'`];
    const params = [];
    let idx = 1;
    if (status) { conds.push(`l.status = $${idx++}`); params.push(status); }
    if (preset_code) { conds.push(`l.preset_code = $${idx++}`); params.push(preset_code); }
    if (order_id) { conds.push(`l.order_id = $${idx++}`); params.push(Number(order_id)); }
    if (search && search.trim()) {
      conds.push(`(l.label_code ILIKE $${idx} OR o.order_id ILIKE $${idx} OR o.full_name ILIKE $${idx} OR COALESCE(l.awb_number,'') ILIKE $${idx} OR COALESCE(p.package_code,'') ILIKE $${idx})`);
      params.push(`%${search.trim()}%`);
      idx++;
    }

    const whereSql = conds.join(' AND ');
    const [cnt, rows] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM src_shipping_labels l LEFT JOIN src_orders o ON o.id=l.order_id LEFT JOIN src_shipment_packages p ON p.id=l.package_id WHERE ${whereSql}`, params),
      pool.query(
        `SELECT l.*, o.order_id AS order_code, o.full_name AS customer_name, o.pincode, o.payment_method, o.total AS order_total,
                p.package_code, p.package_number, p.total_packages, t.name AS template_name
         FROM src_shipping_labels l
         LEFT JOIN src_orders o ON o.id = l.order_id
         LEFT JOIN src_shipment_packages p ON p.id = l.package_id
         LEFT JOIN src_shipping_label_templates t ON t.id = l.template_id
         WHERE ${whereSql}
         ORDER BY l.created_at DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, lim, offset]
      ),
    ]);

    res.json({
      success: true,
      labels: rows.rows,
      pagination: { page: pg, limit: lim, total: cnt.rows[0]?.total || 0, pages: Math.ceil((cnt.rows[0]?.total || 0) / lim) },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const generateLabel = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const {
      order_id, shipment_id = null, package_id = null, template_key = null, template_id = null,
      preset_code = null, width_mm = null, height_mm = null, orientation = null,
      enqueue_print = false, printer_id = null, device_code = null, print_mode = 'manual', copies = 1,
    } = req.body;

    if (!order_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'order_id is required' });
    }

    const gen = await Orch.generateShippingLabel(client, {
      orderId: Number(order_id),
      shipmentId: shipment_id ? Number(shipment_id) : null,
      packageId: package_id ? Number(package_id) : null,
      templateKey: template_key,
      templateId: template_id ? Number(template_id) : null,
      presetCode: preset_code,
      widthMm: width_mm,
      heightMm: height_mm,
      orientation,
      actorId: req.user.id,
    });

    let job = null;
    if (enqueue_print) {
      const q = await Orch.enqueuePrintJob(client, {
        labelId: gen.label.id,
        printerId: printer_id ? Number(printer_id) : null,
        deviceCode: device_code || null,
        printMode: print_mode,
        copies: Number(copies || 1),
        actorId: req.user.id,
      });
      job = q.job;
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, ...gen, print_job: job });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const renderLabel = async (req, res) => {
  try {
    const lRes = await pool.query('SELECT * FROM src_shipping_labels WHERE id = $1 LIMIT 1', [req.params.id]);
    if (!lRes.rows.length) return res.status(404).json({ success: false, message: 'Label not found' });
    const label = lRes.rows[0];

    const bundle = await Orch.resolveLabelBundleData(pool, label);
    const assets = await LabelSvc.buildFourCodesAssets({
      order: bundle.order,
      shipment: bundle.shipment,
      pkg: bundle.pkg,
      items: bundle.items,
      settings: bundle.settings,
      label,
      dims: bundle.dims,
      securePackageToken: label.secure_package_token,
      secureInvoiceToken: label.secure_invoice_token,
      isMini: bundle.dims.is_mini,
      isQrOnly: bundle.dims.is_qr_only,
      withPngBuffers: false,
    });

    const bodyHtml = LabelSvc.renderSingleLabelBodyHtml({
      label,
      ...bundle,
      assets,
    });
    const fullHtml = LabelSvc.wrapLabelsPrintDocument(bodyHtml, bundle.dims);

    if (req.query.format === 'html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(fullHtml);
    }

    res.json({
      success: true,
      label,
      dims: bundle.dims,
      four_codes_meta: assets.meta,
      overflow_warnings: LabelSvc.detectLabelOverflow({ dims: bundle.dims, order: bundle.order, pkg: bundle.pkg || {}, items: bundle.items }),
      html: fullHtml,
      body_html: bodyHtml,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const downloadLabelPdf = async (req, res) => {
  try {
    const lRes = await pool.query('SELECT * FROM src_shipping_labels WHERE id = $1 LIMIT 1', [req.params.id]);
    if (!lRes.rows.length) return res.status(404).json({ success: false, message: 'Label not found' });
    const label = lRes.rows[0];
    const bundle = await Orch.resolveLabelBundleData(pool, label);
    const assets = await LabelSvc.buildFourCodesAssets({
      order: bundle.order,
      shipment: bundle.shipment,
      pkg: bundle.pkg,
      items: bundle.items,
      settings: bundle.settings,
      label,
      dims: bundle.dims,
      securePackageToken: label.secure_package_token,
      secureInvoiceToken: label.secure_invoice_token,
      isMini: bundle.dims.is_mini,
      isQrOnly: bundle.dims.is_qr_only,
      withPngBuffers: true,
    });
    const pdfBuf = await LabelSvc.generateShippingLabelPdfBuffer([{ label, ...bundle, assets }]);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${label.label_code}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const downloadBulkLabelPdf = async (req, res) => {
  try {
    const { label_ids = [], order_ids = [], preset_code = null } = req.body;
    let labels = [];
    if (Array.isArray(label_ids) && label_ids.length) {
      const r = await pool.query('SELECT * FROM src_shipping_labels WHERE id = ANY($1::int[]) ORDER BY id ASC', [label_ids.map(Number)]);
      labels = r.rows;
    } else if (Array.isArray(order_ids) && order_ids.length) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const oid of order_ids.map(Number)) {
          const ex = await client.query(`SELECT * FROM src_shipping_labels WHERE order_id = $1 AND status != 'void' ORDER BY id DESC LIMIT 1`, [oid]);
          if (ex.rows.length) labels.push(ex.rows[0]);
          else {
            const gen = await Orch.generateShippingLabel(client, { orderId: oid, presetCode: preset_code, actorId: req.user.id });
            labels.push(gen.label);
          }
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }

    if (!labels.length) return res.status(400).json({ success: false, message: 'No labels selected for bulk PDF export' });

    const entries = [];
    for (const label of labels) {
      const bundle = await Orch.resolveLabelBundleData(pool, label);
      const assets = await LabelSvc.buildFourCodesAssets({
        order: bundle.order,
        shipment: bundle.shipment,
        pkg: bundle.pkg,
        items: bundle.items,
        settings: bundle.settings,
        label,
        dims: bundle.dims,
        securePackageToken: label.secure_package_token,
        secureInvoiceToken: label.secure_invoice_token,
        isMini: bundle.dims.is_mini,
        isQrOnly: bundle.dims.is_qr_only,
        withPngBuffers: true,
      });
      entries.push({ label, ...bundle, assets });
    }

    const pdfBuf = await LabelSvc.generateShippingLabelPdfBuffer(entries);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="SRC-Shipping-Labels-Batch-${Date.now()}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── 8. Secure QR Scan Verification (Auth-Guarded Against PII Leakage) ──────
const verifyPackageQrToken = async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    const r = await pool.query(
      `SELECT l.label_code, l.preset_code, l.status AS label_status, l.order_id, l.package_id, l.awb_number,
              o.order_id AS order_code, o.invoice_number, p.package_code, p.package_number, p.total_packages
       FROM src_shipping_labels l
       LEFT JOIN src_orders o ON o.id = l.order_id
       LEFT JOIN src_shipment_packages p ON p.id = l.package_id
       WHERE l.secure_package_token = $1 LIMIT 1`,
      [token]
    );
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Package verification token not recognized' });
    const row = r.rows[0];

    // If unauthenticated public scan -> return zero PII, only non-sensitive authenticity marker
    const isStaff = req.user && SHIPPING_STAFF_ROLES.includes(String(req.user.role || '').toLowerCase());
    if (!isStaff) {
      return res.json({
        success: true,
        verified_brand: 'SHRI RAM CLOTHINGS',
        label_code: row.label_code,
        package_code: row.package_code,
        order_ref: row.order_code,
        status: row.label_status,
        note: 'Sign in as authorized Shri Ram Clothings warehouse/shipping staff to inspect full package contents.',
      });
    }

    const itemsRes = row.package_id
      ? await pool.query('SELECT product_id, variant_id, title, sku, barcode, color, size, packed_qty FROM src_shipment_package_items WHERE package_id = $1 ORDER BY id ASC', [row.package_id])
      : await pool.query('SELECT product_id, variant_id, title, sku, color, size, quantity AS packed_qty FROM src_order_items WHERE order_id = $1 ORDER BY id ASC', [row.order_id]);

    res.json({
      success: true,
      verified_brand: 'SHRI RAM CLOTHINGS',
      ...row,
      contents: itemsRes.rows,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const verifyInvoiceQrToken = async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    const r = await pool.query(
      `SELECT l.label_code, l.invoice_number, o.order_id AS order_code, o.invoice_token
       FROM src_shipping_labels l
       LEFT JOIN src_orders o ON o.id = l.order_id
       WHERE l.secure_invoice_token = $1 LIMIT 1`,
      [token]
    );
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Invoice reference not found' });
    const row = r.rows[0];
    const isStaff = req.user && SHIPPING_STAFF_ROLES.includes(String(req.user.role || '').toLowerCase());
    if (!isStaff) {
      return res.json({
        success: true,
        verified_brand: 'SHRI RAM CLOTHINGS',
        invoice_number: row.invoice_number || 'PENDING',
        order_ref: row.order_code,
        requires_verification_portal: true,
      });
    }
    res.json({ success: true, ...row });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── 9. Printer Management, Profiles, Print Queue & POS Print Agent Sync ──────
const listPrinters = async (_req, res) => {
  try {
    const r = await pool.query(`
      SELECT pr.*, d.device_name, d.hostname, d.status AS device_status,
             (d.last_seen_at >= NOW() - INTERVAL '5 minutes' AND d.status IN ('active','approved')) AS device_online,
             d.last_seen_at AS device_last_seen
      FROM src_printer_configurations pr
      LEFT JOIN src_pos_devices d ON d.id = pr.pos_device_id
      ORDER BY pr.is_default DESC, (pr.status='online') DESC, pr.updated_at DESC
    `);
    res.json({ success: true, printers: r.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const syncDevicePrinters = async (req, res) => {
  const { device_code, printers = [] } = req.body;
  const code = device_code || req.posDevice?.device_code || req.headers['x-pos-device-code'] || null;
  if (!code) return res.status(400).json({ success: false, message: 'device_code is required to register POS printers' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const devRes = await client.query('SELECT id, device_code FROM src_pos_devices WHERE device_code = $1 LIMIT 1', [code]);
    const posDeviceId = devRes.rows[0]?.id || null;

    const detectedNames = new Set();
    const saved = [];
    for (const p of Array.isArray(printers) ? printers : []) {
      const pName = String(p.name || p.printer_name || '').trim();
      if (!pName) continue;
      detectedNames.add(pName);

      const profileName = String(p.profile_name || `${pName} Profile`).trim();
      const presets = Array.isArray(p.supported_presets) && p.supported_presets.length
        ? p.supported_presets
        : ['standard_100x150', 'small_100x75', 'large_150x100', 'xl_150x200', 'mini_50x25', 'qr_square_75x75', 'qr_square_50x50'];
      const status = p.status || 'online';

      const ins = await client.query(
        `INSERT INTO src_printer_configurations
           (pos_device_id, device_code, printer_name, profile_name, driver_name, supported_presets,
            default_for_presets, orientation, margin_mm, gap_mm, print_density, auto_print_enabled, is_default, status, last_seen_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,NOW(),NOW())
         ON CONFLICT (device_code, printer_name, profile_name) DO UPDATE SET
           pos_device_id = COALESCE(EXCLUDED.pos_device_id, src_printer_configurations.pos_device_id),
           driver_name = COALESCE(EXCLUDED.driver_name, src_printer_configurations.driver_name),
           status = EXCLUDED.status,
           last_error = NULL,
           last_seen_at = NOW(),
           updated_at = NOW()
         RETURNING *`,
        [
          posDeviceId, code, pName, profileName, p.driver_name || p.description || null,
          JSON.stringify(presets), JSON.stringify(p.default_for_presets || []),
          p.orientation || 'portrait', Number(p.margin_mm ?? 2), Number(p.gap_mm ?? 2),
          Number(p.print_density ?? 8), p.auto_print_enabled !== false, Boolean(p.is_default), status,
        ]
      );
      saved.push(ins.rows[0]);
    }

    // Mark printers previously attached to this POS terminal as offline if unplugged
    if (detectedNames.size > 0) {
      await client.query(
        `UPDATE src_printer_configurations
         SET status = 'offline', updated_at = NOW()
         WHERE device_code = $1 AND NOT (printer_name = ANY($2::text[])) AND status = 'online'`,
        [code, [...detectedNames]]
      );
    }

    await client.query('COMMIT');
    Orch.emitShippingEvent('shipping:printers_synced', { device_code: code, count: saved.length });
    res.json({ success: true, printers: saved });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const updatePrinterConfig = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const {
      profile_name, supported_presets, default_for_presets, orientation, margin_mm, gap_mm,
      print_density, auto_print_enabled, is_default, status, last_error,
    } = req.body;

    if (is_default) {
      await client.query('UPDATE src_printer_configurations SET is_default = FALSE WHERE id != $1', [req.params.id]);
    }

    const upd = await client.query(
      `UPDATE src_printer_configurations
       SET profile_name = COALESCE($1, profile_name),
           supported_presets = COALESCE($2::jsonb, supported_presets),
           default_for_presets = COALESCE($3::jsonb, default_for_presets),
           orientation = COALESCE($4, orientation),
           margin_mm = COALESCE($5, margin_mm),
           gap_mm = COALESCE($6, gap_mm),
           print_density = COALESCE($7, print_density),
           auto_print_enabled = COALESCE($8, auto_print_enabled),
           is_default = COALESCE($9, is_default),
           status = COALESCE($10, status),
           last_error = $11,
           updated_at = NOW()
       WHERE id = $12 RETURNING *`,
      [
        profile_name ?? null,
        supported_presets ? JSON.stringify(supported_presets) : null,
        default_for_presets ? JSON.stringify(default_for_presets) : null,
        orientation ?? null,
        margin_mm !== undefined ? Number(margin_mm) : null,
        gap_mm !== undefined ? Number(gap_mm) : null,
        print_density !== undefined ? Number(print_density) : null,
        auto_print_enabled !== undefined ? Boolean(auto_print_enabled) : null,
        is_default !== undefined ? Boolean(is_default) : null,
        status ?? null,
        last_error !== undefined ? last_error : null,
        req.params.id,
      ]
    );
    if (!upd.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Printer profile not found' });
    }
    await client.query('COMMIT');
    res.json({ success: true, printer: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const listPrintJobs = async (req, res) => {
  try {
    const { page = 1, limit = 30, status = '', print_mode = '', search = '', device_code = '' } = req.query;
    const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));
    const pg = Math.max(1, parseInt(page, 10) || 1);
    const offset = (pg - 1) * lim;

    const conds = ['1=1'];
    const params = [];
    let idx = 1;
    if (status) { conds.push(`pj.status = $${idx++}`); params.push(status); }
    if (print_mode) { conds.push(`pj.print_mode = $${idx++}`); params.push(print_mode); }
    if (device_code) { conds.push(`pj.device_code = $${idx++}`); params.push(device_code); }
    if (search && search.trim()) {
      conds.push(`(pj.job_code ILIKE $${idx} OR o.order_id ILIKE $${idx} OR o.full_name ILIKE $${idx} OR l.label_code ILIKE $${idx})`);
      params.push(`%${search.trim()}%`);
      idx++;
    }

    const whereSql = conds.join(' AND ');
    const [cnt, rows] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM src_print_jobs pj LEFT JOIN src_orders o ON o.id=pj.order_id LEFT JOIN src_shipping_labels l ON l.id=pj.label_id WHERE ${whereSql}`, params),
      pool.query(
        `SELECT pj.*, o.order_id AS order_code, o.full_name AS customer_name, l.label_code, l.preset_code,
                p.package_code, u.name AS initiated_by_name
         FROM src_print_jobs pj
         LEFT JOIN src_orders o ON o.id = pj.order_id
         LEFT JOIN src_shipping_labels l ON l.id = pj.label_id
         LEFT JOIN src_shipment_packages p ON p.id = pj.package_id
         LEFT JOIN src_users u ON u.id = pj.initiated_by
         WHERE ${whereSql}
         ORDER BY pj.created_at DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, lim, offset]
      ),
    ]);

    res.json({
      success: true,
      jobs: rows.rows,
      pagination: { page: pg, limit: lim, total: cnt.rows[0]?.total || 0, pages: Math.ceil((cnt.rows[0]?.total || 0) / lim) },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Polled / triggered by the existing Desktop POS agent (`device_code`) to pull pending jobs cleanly.
 */
const pullPendingJobsForDevice = async (req, res) => {
  try {
    const code = req.query.device_code || req.posDevice?.device_code || req.headers['x-pos-device-code'] || null;
    const includeUnassigned = req.query.include_unassigned !== 'false';

    const jobsRes = await pool.query(
      `SELECT pj.*, l.label_code, l.preset_code, o.order_id AS order_code, o.full_name AS customer_name, p.package_code
       FROM src_print_jobs pj
       JOIN src_shipping_labels l ON l.id = pj.label_id
       LEFT JOIN src_orders o ON o.id = pj.order_id
       LEFT JOIN src_shipment_packages p ON p.id = pj.package_id
       WHERE pj.status IN ('pending','queued')
         AND (
           ($1::text IS NOT NULL AND pj.device_code = $1)
           OR ($2::boolean = TRUE AND pj.device_code IS NULL)
         )
       ORDER BY pj.created_at ASC
       LIMIT 20`,
      [code, includeUnassigned]
    );

    const enriched = [];
    for (const job of jobsRes.rows) {
      const lRes = await pool.query('SELECT * FROM src_shipping_labels WHERE id = $1 LIMIT 1', [job.label_id]);
      if (!lRes.rows.length) continue;
      const label = lRes.rows[0];
      const bundle = await Orch.resolveLabelBundleData(pool, label);
      const assets = await LabelSvc.buildFourCodesAssets({
        order: bundle.order,
        shipment: bundle.shipment,
        pkg: bundle.pkg,
        items: bundle.items,
        settings: bundle.settings,
        label,
        dims: bundle.dims,
        securePackageToken: label.secure_package_token,
        secureInvoiceToken: label.secure_invoice_token,
        isMini: bundle.dims.is_mini,
        isQrOnly: bundle.dims.is_qr_only,
        withPngBuffers: false,
      });
      const bodyHtml = LabelSvc.renderSingleLabelBodyHtml({ label, ...bundle, assets });
      enriched.push({
        ...job,
        dims: bundle.dims,
        html: LabelSvc.wrapLabelsPrintDocument(bodyHtml, bundle.dims),
      });
    }

    res.json({ success: true, jobs: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const enqueuePrintJobEndpoint = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let {
      label_id, order_id, package_id, preset_code, template_key,
      printer_id = null, device_code = null, print_mode = 'manual', copies = 1, idempotency_key = null,
    } = req.body;

    if (!label_id) {
      if (!order_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Provide label_id or order_id to print' });
      }
      const ex = await client.query(
        `SELECT id FROM src_shipping_labels WHERE order_id = $1 AND ($2::int IS NULL OR package_id = $2) AND status != 'void' ORDER BY id DESC LIMIT 1`,
        [Number(order_id), package_id ? Number(package_id) : null]
      );
      if (ex.rows.length && !template_key && !preset_code) {
        label_id = ex.rows[0].id;
      } else {
        const gen = await Orch.generateShippingLabel(client, {
          orderId: Number(order_id),
          packageId: package_id ? Number(package_id) : null,
          presetCode: preset_code || null,
          templateKey: template_key || null,
          actorId: req.user.id,
        });
        label_id = gen.label.id;
      }
    }

    const q = await Orch.enqueuePrintJob(client, {
      labelId: Number(label_id),
      printerId: printer_id ? Number(printer_id) : null,
      deviceCode: device_code || null,
      printMode: print_mode,
      copies: Number(copies || 1),
      idempotencyKey: idempotency_key,
      actorId: req.user.id,
    });
    await client.query('COMMIT');
    res.status(201).json({ success: true, ...q });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const bulkEnqueuePrintJobs = async (req, res) => {
  const {
    label_ids = [],
    order_ids = [],
    package_ids = [],
    printer_id = null,
    device_code = null,
    preset_code = null,
    template_key = null,
    print_mode = 'bulk',
    allow_reprint = false,
  } = req.body;

  const results = [];
  const targets = [
    ...(Array.isArray(label_ids) ? label_ids.map((id) => ({ type: 'label', id: Number(id) })) : []),
    ...(Array.isArray(package_ids) ? package_ids.map((id) => ({ type: 'package', id: Number(id) })) : []),
    ...(Array.isArray(order_ids) ? order_ids.map((id) => ({ type: 'order', id: Number(id) })) : []),
  ];

  if (!targets.length) {
    return res.status(400).json({ success: false, message: 'Select at least one label, package, or order' });
  }

  // Isolate each package/order in its own transaction so 1 failure never stops the batch
  for (const t of targets) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let labelId = t.type === 'label' ? t.id : null;
      if (t.type === 'package') {
        const pRes = await client.query('SELECT id, order_id FROM src_shipment_packages WHERE id = $1 LIMIT 1', [t.id]);
        if (!pRes.rows.length) throw new Error(`Package #${t.id} not found`);
        const ex = await client.query(`SELECT id, status FROM src_shipping_labels WHERE package_id = $1 AND status != 'void' ORDER BY id DESC LIMIT 1`, [t.id]);
        if (ex.rows.length) {
          if (!allow_reprint && ['printed', 'submitted'].includes(ex.rows[0].status)) {
            throw new Error(`Label already printed for Package #${t.id} (enable Reprint to override)`);
          }
          labelId = ex.rows[0].id;
        } else {
          const gen = await Orch.generateShippingLabel(client, { orderId: pRes.rows[0].order_id, packageId: t.id, presetCode: preset_code, templateKey: template_key, actorId: req.user.id });
          labelId = gen.label.id;
        }
      } else if (t.type === 'order') {
        const ex = (!template_key && !preset_code)
          ? await client.query(`SELECT id, status FROM src_shipping_labels WHERE order_id = $1 AND status != 'void' ORDER BY id DESC LIMIT 1`, [t.id])
          : { rows: [] };
        if (ex.rows.length) {
          if (!allow_reprint && ['printed', 'submitted'].includes(ex.rows[0].status)) {
            throw new Error(`Label already printed for Order #${t.id} (enable Reprint to override)`);
          }
          labelId = ex.rows[0].id;
        } else {
          const gen = await Orch.generateShippingLabel(client, { orderId: t.id, presetCode: preset_code, templateKey: template_key, actorId: req.user.id });
          labelId = gen.label.id;
        }
      } else if (t.type === 'label' && !allow_reprint) {
        const ex = await client.query('SELECT status FROM src_shipping_labels WHERE id = $1 LIMIT 1', [labelId]);
        if (ex.rows.length && ['printed', 'submitted'].includes(ex.rows[0].status)) {
          throw new Error(`Label #${labelId} already printed (enable Reprint to override)`);
        }
      }

      const idemp = allow_reprint ? null : `bulk:${t.type}:${t.id}:${labelId}`;
      const q = await Orch.enqueuePrintJob(client, {
        labelId,
        printerId: printer_id ? Number(printer_id) : null,
        deviceCode: device_code || null,
        printMode: allow_reprint ? 'reprint' : print_mode,
        idempotencyKey: idemp,
        actorId: req.user.id,
      });
      await client.query('COMMIT');
      results.push({ target: t, success: true, job_id: q.job.id, job_code: q.job.job_code, deduplicated: q.deduplicated });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      results.push({ target: t, success: false, error: err.message });
    } finally {
      client.release();
    }
  }

  const succeeded = results.filter((r) => r.success).length;
  res.json({ success: true, total: results.length, queued: succeeded, failed: results.length - succeeded, results });
};

const ackPrintJobEndpoint = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { status, confirmation_level, error_message, device_code, printer_name } = req.body;
    const updated = await Orch.ackPrintJob(client, {
      jobId: Number(req.params.id),
      status,
      confirmationLevel: confirmation_level,
      errorMessage: error_message,
      deviceCode: device_code || req.posDevice?.device_code || req.headers['x-pos-device-code'] || null,
      printerName: printer_name || null,
      actorId: req.user?.id || null,
    });
    await client.query('COMMIT');
    res.json({ success: true, job: updated });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const retryPrintJob = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const jRes = await client.query('SELECT * FROM src_print_jobs WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!jRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Print job not found' });
    }
    const job = jRes.rows[0];
    const upd = await client.query(
      `UPDATE src_print_jobs SET status = CASE WHEN device_code IS NOT NULL THEN 'queued' ELSE 'pending' END, error_message = NULL, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [job.id]
    );
    await client.query(
      `INSERT INTO src_print_history (job_id, label_id, order_id, package_id, printer_id, pos_device_id, printer_name, print_mode, status, detail, initiated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'queued','Manual retry triggered',$9)`,
      [job.id, job.label_id, job.order_id, job.package_id, job.printer_id, job.pos_device_id, job.printer_name, job.print_mode, req.user.id]
    );
    await client.query('COMMIT');
    Orch.emitShippingEvent('shipping:print_job_created', { job_id: upd.rows[0].id, job_code: upd.rows[0].job_code, device_code: upd.rows[0].device_code, label_id: upd.rows[0].label_id });
    res.json({ success: true, job: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
};

const listPrintHistory = async (req, res) => {
  try {
    const { limit = 50, order_id = '' } = req.query;
    const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const where = order_id ? 'WHERE h.order_id = $2' : '';
    const params = order_id ? [lim, Number(order_id)] : [lim];
    const r = await pool.query(
      `SELECT h.*, pj.job_code, o.order_id AS order_code, l.label_code, p.package_code, u.name AS actor_name
       FROM src_print_history h
       LEFT JOIN src_print_jobs pj ON pj.id = h.job_id
       LEFT JOIN src_orders o ON o.id = h.order_id
       LEFT JOIN src_shipping_labels l ON l.id = h.label_id
       LEFT JOIN src_shipment_packages p ON p.id = h.package_id
       LEFT JOIN src_users u ON u.id = h.initiated_by
       ${where}
       ORDER BY h.created_at DESC
       LIMIT $1`,
      params
    );
    res.json({ success: true, history: r.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── 10. Global Shipping & Auto-Print Configuration ───────────────────────────
const getSettings = async (_req, res) => {
  try {
    const settings = await Orch.getShippingSettings(pool, 1);
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const updateSettings = async (req, res) => {
  try {
    const cur = await Orch.getShippingSettings(pool, 1);
    const {
      auto_print_enabled, auto_print_trigger, require_complete_info,
      default_large_template_key, default_mini_template_key, default_preset,
      auto_recommend_size, sender_name, warehouse_address, return_address, support_phone, support_email,
    } = req.body;

    const r = await pool.query(
      `UPDATE src_shipping_settings
       SET auto_print_enabled = COALESCE($1, auto_print_enabled),
           auto_print_trigger = COALESCE($2, auto_print_trigger),
           require_complete_info = COALESCE($3, require_complete_info),
           default_large_template_key = COALESCE($4, default_large_template_key),
           default_mini_template_key = COALESCE($5, default_mini_template_key),
           default_preset = COALESCE($6, default_preset),
           auto_recommend_size = COALESCE($7, auto_recommend_size),
           sender_name = COALESCE($8, sender_name),
           warehouse_address = COALESCE($9, warehouse_address),
           return_address = COALESCE($10, return_address),
           support_phone = COALESCE($11, support_phone),
           support_email = COALESCE($12, support_email),
           updated_by = $13,
           updated_at = NOW()
       WHERE id = $14 RETURNING *`,
      [
        auto_print_enabled !== undefined ? Boolean(auto_print_enabled) : null,
        auto_print_trigger ?? null,
        require_complete_info !== undefined ? Boolean(require_complete_info) : null,
        default_large_template_key ?? null,
        default_mini_template_key ?? null,
        default_preset ?? null,
        auto_recommend_size !== undefined ? Boolean(auto_recommend_size) : null,
        sender_name ?? null,
        warehouse_address ?? null,
        return_address ?? null,
        support_phone ?? null,
        support_email ?? null,
        req.user.id,
        cur.id,
      ]
    );

    Orch.emitShippingEvent('shipping:settings_updated', { settings: r.rows[0] });
    res.json({ success: true, settings: r.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  ADMIN_OR_MANAGER,
  SHIPPING_STAFF_ROLES,
  getDashboard,
  listShippingOrders,
  getShippingOrderDetail,
  verifyOrderForShipping,
  getPickingList,
  scanPickingItem,
  listPackages,
  createOrderPackage,
  updatePackage,
  markOrderReadyOrDispatch,
  listPresets,
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  recommendLabelSizeEndpoint,
  listLabels,
  generateLabel,
  renderLabel,
  downloadLabelPdf,
  downloadBulkLabelPdf,
  verifyPackageQrToken,
  verifyInvoiceQrToken,
  listPrinters,
  syncDevicePrinters,
  updatePrinterConfig,
  listPrintJobs,
  pullPendingJobsForDevice,
  enqueuePrintJobEndpoint,
  bulkEnqueuePrintJobs,
  ackPrintJobEndpoint,
  retryPrintJob,
  listPrintHistory,
  getSettings,
  updateSettings,
};

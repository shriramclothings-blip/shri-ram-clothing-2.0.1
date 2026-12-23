'use strict';

/**
 * SHRI RAM CLOTHINGS — Centralized Shipping, Picking, Multi-Package & Print Queue Orchestrator
 * Coordinates state across Website Orders, Shipment Portal Warehouse Ops, and Desktop POS Print Agents.
 */

const crypto = require('crypto');
const { pool } = require('../config/db');
const realtime = require('../realtime');
const LabelSvc = require('./ShippingLabelService');

function emitShippingEvent(event, payload = {}, businessId = 1) {
  try {
    const io = realtime.get?.();
    if (!io) return;
    io.to(`business:${businessId || 1}`).emit(event, {
      ...payload,
      ts: new Date().toISOString(),
    });
    // Also notify monitor/portal sockets in the same server process
    io.emit(event, { ...payload, ts: new Date().toISOString() });
  } catch { /* non-blocking */ }
}

async function getShippingSettings(clientOrPool = pool, businessId = 1) {
  const res = await clientOrPool.query(
    'SELECT * FROM src_shipping_settings WHERE business_id = $1 LIMIT 1',
    [businessId]
  );
  if (res.rows.length) return res.rows[0];
  const ins = await clientOrPool.query(
    'INSERT INTO src_shipping_settings (business_id) VALUES ($1) ON CONFLICT (business_id) DO NOTHING RETURNING *',
    [businessId]
  );
  if (ins.rows.length) return ins.rows[0];
  const again = await clientOrPool.query('SELECT * FROM src_shipping_settings WHERE business_id = $1 LIMIT 1', [businessId]);
  return again.rows[0] || {};
}

async function ensureOrderPickingList(client, orderId) {
  const oiRes = await client.query(
    `SELECT oi.id AS order_item_id, oi.order_id, oi.product_id, oi.variant_id,
            oi.title, oi.size, oi.color, oi.quantity,
            COALESCE(NULLIF(oi.sku,''), v.sku, p.product_code) AS resolved_sku,
            COALESCE(NULLIF(oi.barcode,''), v.barcode, p.barcode) AS resolved_barcode
     FROM src_order_items oi
     LEFT JOIN src_product_variants v ON v.id = oi.variant_id
     LEFT JOIN src_products p ON p.id = oi.product_id
     WHERE oi.order_id = $1
     ORDER BY oi.id ASC`,
    [orderId]
  );

  for (const row of oiRes.rows) {
    await client.query(
      `INSERT INTO src_order_picking_items
         (order_id, order_item_id, product_id, variant_id, expected_title, expected_sku,
          expected_barcode, expected_color, expected_size, ordered_qty)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (order_id, order_item_id) DO UPDATE SET
         expected_sku = COALESCE(NULLIF(src_order_picking_items.expected_sku,''), EXCLUDED.expected_sku),
         expected_barcode = COALESCE(NULLIF(src_order_picking_items.expected_barcode,''), EXCLUDED.expected_barcode)`,
      [
        row.order_id, row.order_item_id, row.product_id, row.variant_id,
        row.title, row.resolved_sku || null, row.resolved_barcode || null,
        row.color || null, row.size || null, Number(row.quantity || 1),
      ]
    );
  }

  const pickRes = await client.query(
    `SELECT pk.*, p.product_code,
            COALESCE(
              (SELECT img.image_url FROM src_product_images img
               WHERE img.product_id = pk.product_id AND NULLIF(pk.expected_color,'') IS NOT NULL AND LOWER(COALESCE(img.color_name,'')) = LOWER(pk.expected_color)
               ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1),
              (SELECT image_url FROM src_product_images img WHERE img.product_id=pk.product_id ORDER BY is_primary DESC, sort_order ASC LIMIT 1)
            ) AS image_url
     FROM src_order_picking_items pk
     LEFT JOIN src_products p ON p.id = pk.product_id
     WHERE pk.order_id = $1
     ORDER BY pk.id ASC`,
    [orderId]
  );
  return pickRes.rows;
}

async function scanAndPickProduct(client, { orderId, scannedCode, orderItemId = null, qty = 1, actorId = null }) {
  const code = String(scannedCode || '').trim();
  if (!code && !orderItemId) {
    throw Object.assign(new Error('Scan barcode/SKU or select item to pick'), { status: 400 });
  }

  const pickingRows = await ensureOrderPickingList(client, orderId);
  if (!pickingRows.length) {
    throw Object.assign(new Error('Order has no line items to pick'), { status: 400 });
  }

  // Match scanned code against remaining unpicked lines ONLY — prevent wrong product picking
  const codeUpper = code.toUpperCase();
  const matched = pickingRows.find((r) => {
    if (Number(r.picked_qty) >= Number(r.ordered_qty)) return false;
    if (orderItemId && Number(r.order_item_id) === Number(orderItemId)) return true;
    const candidates = [r.expected_barcode, r.expected_sku, r.product_code]
      .filter(Boolean)
      .map((x) => String(x).trim().toUpperCase());
    return codeUpper && candidates.includes(codeUpper);
  });

  if (!matched) {
    // Check if already fully picked
    const alreadyDone = pickingRows.find((r) => {
      const candidates = [r.expected_barcode, r.expected_sku, r.product_code]
        .filter(Boolean)
        .map((x) => String(x).trim().toUpperCase());
      return (codeUpper && candidates.includes(codeUpper)) || (orderItemId && Number(r.order_item_id) === Number(orderItemId));
    });

    if (alreadyDone) {
      throw Object.assign(
        new Error(`Item "${alreadyDone.expected_title}" (${[alreadyDone.expected_color, alreadyDone.expected_size].filter(Boolean).join('/')}) is already fully picked (${alreadyDone.picked_qty}/${alreadyDone.ordered_qty}).`),
        { status: 409, code: 'ALREADY_PICKED' }
      );
    }

    // Record mismatch on pending picking rows to flag incorrect scan attempts
    await client.query(
      `UPDATE src_order_picking_items
       SET mismatch_count = mismatch_count + 1,
           last_error = $2,
           updated_at = NOW()
       WHERE order_id = $1 AND picked_qty < ordered_qty`,
      [orderId, `Incorrect scan: "${code}"`]
    );
    throw Object.assign(
      new Error(`Incorrect product scanned ("${code}") — does not match any remaining SKU/barcode in this order.`),
      { status: 400, code: 'WRONG_PRODUCT_SCANNED' }
    );
  }

  const nextPicked = Math.min(Number(matched.ordered_qty), Number(matched.picked_qty) + Math.max(1, Number(qty) || 1));
  const nextStatus = nextPicked >= Number(matched.ordered_qty) ? 'picked' : 'partial';

  await client.query(
    `UPDATE src_order_picking_items
     SET picked_qty = $1, status = $2, last_scanned_code = $3, picked_by = $4, picked_at = NOW(), updated_at = NOW()
     WHERE id = $5`,
    [nextPicked, nextStatus, code || matched.expected_sku || 'MANUAL', actorId, matched.id]
  );

  const refreshed = await ensureOrderPickingList(client, orderId);
  const allPicked = refreshed.every((r) => Number(r.picked_qty) >= Number(r.ordered_qty));

  await client.query(
    `UPDATE src_orders
     SET picking_started_at = COALESCE(picking_started_at, NOW()),
         picking_completed_at = CASE WHEN $2 THEN NOW() ELSE picking_completed_at END,
         fulfilment_stage = CASE
           WHEN $2 AND fulfilment_stage IN ('order_received','pending_verification','verified','picking_in_progress') THEN 'picking_in_progress'
           WHEN fulfilment_stage IN ('order_received','pending_verification','verified') THEN 'picking_in_progress'
           ELSE fulfilment_stage
         END,
         updated_at = NOW()
     WHERE id = $1`,
    [orderId, allPicked]
  );

  await client.query(
    `UPDATE src_shipments SET picking_status = $2, updated_at = NOW() WHERE order_id = $1 AND is_archived = FALSE`,
    [orderId, allPicked ? 'completed' : 'in_progress']
  );

  emitShippingEvent('shipping:picking_updated', { order_id: orderId, all_picked: allPicked });
  return { matched_item: matched, all_picked: allPicked, items: refreshed };
}

async function createOrUpdatePackage(client, {
  orderId,
  shipmentId = null,
  warehouseId = null,
  packageId = null,
  weight_kg = null,
  length_cm = null,
  width_cm = null,
  height_cm = null,
  box_type = null,
  notes = null,
  items = [],
  markPacked = false,
  actorId = null,
}) {
  const oRes = await client.query('SELECT * FROM src_orders WHERE id = $1 LIMIT 1', [orderId]);
  if (!oRes.rows.length) throw Object.assign(new Error('Order not found'), { status: 404 });
  const order = oRes.rows[0];

  // Auto-resolve shipment if linked
  let resolvedShipmentId = shipmentId;
  if (!resolvedShipmentId) {
    const sh = await client.query(
      'SELECT id FROM src_shipments WHERE order_id = $1 AND is_archived = FALSE ORDER BY id DESC LIMIT 1',
      [orderId]
    );
    if (sh.rows.length) resolvedShipmentId = sh.rows[0].id;
  }

  const l = length_cm !== null && length_cm !== '' ? Number(length_cm) : null;
  const w = width_cm !== null && width_cm !== '' ? Number(width_cm) : null;
  const h = height_cm !== null && height_cm !== '' ? Number(height_cm) : null;
  const wt = weight_kg !== null && weight_kg !== '' ? Number(weight_kg) : null;
  const vol = l && w && h ? Number(((l * w * h) / 5000).toFixed(3)) : null;

  let pkg;
  if (packageId) {
    const upd = await client.query(
      `UPDATE src_shipment_packages
       SET shipment_id = COALESCE($1, shipment_id),
           warehouse_id = COALESCE($2, warehouse_id),
           weight_kg = COALESCE($3, weight_kg),
           length_cm = COALESCE($4, length_cm),
           width_cm = COALESCE($5, width_cm),
           height_cm = COALESCE($6, height_cm),
           volumetric_weight = COALESCE($7, volumetric_weight),
           box_type = COALESCE($8, box_type),
           notes = COALESCE($9, notes),
           status = CASE WHEN $10 THEN 'packed' ELSE status END,
           packed_by = CASE WHEN $10 THEN COALESCE($11, packed_by) ELSE packed_by END,
           packed_at = CASE WHEN $10 THEN COALESCE(packed_at, NOW()) ELSE packed_at END,
           updated_at = NOW()
       WHERE id = $12 AND order_id = $13
       RETURNING *`,
      [resolvedShipmentId, warehouseId, wt, l, w, h, vol, box_type, notes, markPacked, actorId, packageId, orderId]
    );
    if (!upd.rows.length) throw Object.assign(new Error('Package not found for this order'), { status: 404 });
    pkg = upd.rows[0];
  } else {
    const cntRes = await client.query('SELECT COUNT(*)::int AS cnt FROM src_shipment_packages WHERE order_id = $1', [orderId]);
    const pkgNum = Number(cntRes.rows[0]?.cnt || 0) + 1;
    const pkgCode = `PKG-${String(order.order_id || order.id).replace(/[^A-Z0-9]/gi, '').slice(-8)}-${pkgNum}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const ins = await client.query(
      `INSERT INTO src_shipment_packages
         (package_code, order_id, shipment_id, warehouse_id, package_number, total_packages,
          weight_kg, length_cm, width_cm, height_cm, volumetric_weight, box_type, notes,
          status, packed_by, packed_at)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        pkgCode, orderId, resolvedShipmentId, warehouseId, pkgNum,
        wt, l, w, h, vol, box_type || null, notes || null,
        markPacked ? 'packed' : 'packing',
        markPacked ? actorId : null,
        markPacked ? new Date() : null,
      ]
    );
    pkg = ins.rows[0];

    // Keep total_packages accurate across all packages of the same order
    await client.query(
      'UPDATE src_shipment_packages SET total_packages = $1, updated_at = NOW() WHERE order_id = $2',
      [pkgNum, orderId]
    );
    pkg.total_packages = pkgNum;
  }

  // Attach items (explicit items payload OR default remaining order items)
  if (Array.isArray(items) && items.length > 0) {
    await client.query('DELETE FROM src_shipment_package_items WHERE package_id = $1', [pkg.id]);
    const oiRes = await client.query(
      `SELECT oi.*, COALESCE(NULLIF(oi.sku,''), v.sku, p.product_code) AS res_sku,
              COALESCE(NULLIF(oi.barcode,''), v.barcode, p.barcode) AS res_barcode
       FROM src_order_items oi
       LEFT JOIN src_product_variants v ON v.id = oi.variant_id
       LEFT JOIN src_products p ON p.id = oi.product_id
       WHERE oi.order_id = $1`,
      [orderId]
    );
    const oiMap = new Map(oiRes.rows.map((r) => [Number(r.id), r]));

    for (const rawItem of items) {
      const oi = rawItem.order_item_id ? oiMap.get(Number(rawItem.order_item_id)) : null;
      const qty = Math.max(1, Number(rawItem.packed_qty ?? rawItem.quantity ?? oi?.quantity ?? 1));
      await client.query(
        `INSERT INTO src_shipment_package_items
           (package_id, order_id, order_item_id, product_id, variant_id, title, sku, barcode, color, size,
            ordered_qty, picked_qty, packed_qty, scan_verified, scanned_by, scanned_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())`,
        [
          pkg.id, orderId, oi?.id || rawItem.order_item_id || null,
          oi?.product_id || rawItem.product_id || null,
          oi?.variant_id || rawItem.variant_id || null,
          oi?.title || rawItem.title || 'Apparel',
          oi?.res_sku || rawItem.sku || null,
          oi?.res_barcode || rawItem.barcode || null,
          oi?.color || rawItem.color || null,
          oi?.size || rawItem.size || null,
          Number(oi?.quantity || qty),
          Number(rawItem.picked_qty ?? qty),
          qty,
          Boolean(rawItem.scan_verified ?? true),
          actorId,
        ]
      );
    }
  } else {
    const existingPkgItems = await client.query('SELECT COUNT(*)::int AS cnt FROM src_shipment_package_items WHERE package_id = $1', [pkg.id]);
    if (Number(existingPkgItems.rows[0]?.cnt || 0) === 0) {
      const oiRes = await client.query(
        `SELECT oi.*, COALESCE(NULLIF(oi.sku,''), v.sku, p.product_code) AS res_sku,
                COALESCE(NULLIF(oi.barcode,''), v.barcode, p.barcode) AS res_barcode
         FROM src_order_items oi
         LEFT JOIN src_product_variants v ON v.id = oi.variant_id
         LEFT JOIN src_products p ON p.id = oi.product_id
         WHERE oi.order_id = $1`,
        [orderId]
      );
      for (const oi of oiRes.rows) {
        await client.query(
          `INSERT INTO src_shipment_package_items
             (package_id, order_id, order_item_id, product_id, variant_id, title, sku, barcode, color, size, ordered_qty, picked_qty, packed_qty, scan_verified)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$11,FALSE)`,
          [pkg.id, orderId, oi.id, oi.product_id, oi.variant_id, oi.title, oi.res_sku, oi.res_barcode, oi.color, oi.size, Number(oi.quantity || 1)]
        );
      }
    }
  }

  // Update order & shipment fulfilment status
  const pkgStats = await client.query(
    `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status IN ('packed','label_generated','printed','ready_for_dispatch','dispatched'))::int AS packed_cnt,
            SUM(COALESCE(weight_kg,0)) AS sum_weight
     FROM src_shipment_packages WHERE order_id = $1 AND status != 'cancelled'`,
    [orderId]
  );
  const allPacked = Number(pkgStats.rows[0]?.total || 0) > 0 && pkgStats.rows[0].total === pkgStats.rows[0].packed_cnt;

  await client.query(
    `UPDATE src_orders
     SET fulfilment_stage = CASE
           WHEN $2 THEN 'packed'
           WHEN fulfilment_stage NOT IN ('ready_for_dispatch','dispatched','in_transit','delivered','cancelled') THEN 'packing_in_progress'
           ELSE fulfilment_stage
         END,
         status = CASE WHEN $2 AND status = 'confirmed' THEN 'processing' ELSE status END,
         updated_at = NOW()
     WHERE id = $1`,
    [orderId, markPacked && allPacked]
  );

  if (resolvedShipmentId) {
    await client.query(
      `UPDATE src_shipments
       SET number_of_packages = $1,
           weight = COALESCE(NULLIF($2,0), weight),
           length = COALESCE($3, length),
           width = COALESCE($4, width),
           height = COALESCE($5, height),
           packing_status = CASE WHEN $6 THEN 'packed' ELSE 'in_progress' END,
           packed_at = CASE WHEN $6 THEN COALESCE(packed_at, NOW()) ELSE packed_at END,
           updated_at = NOW()
       WHERE id = $7`,
      [pkgStats.rows[0]?.total || 1, Number(pkgStats.rows[0]?.sum_weight || wt || 0), l, w, h, markPacked && allPacked, resolvedShipmentId]
    );
  }

  emitShippingEvent('shipping:package_updated', { order_id: orderId, package_id: pkg.id, status: pkg.status });
  return pkg;
}

async function resolveLabelBundleData(clientOrPool, labelRow) {
  const [oRes, shRes, pkgRes, tplRes, settings] = await Promise.all([
    clientOrPool.query('SELECT * FROM src_orders WHERE id = $1 LIMIT 1', [labelRow.order_id]),
    labelRow.shipment_id
      ? clientOrPool.query(
          `SELECT s.*, cp.name AS courier_partner_name
           FROM src_shipments s LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id
           WHERE s.id = $1 LIMIT 1`,
          [labelRow.shipment_id]
        )
      : clientOrPool.query(
          `SELECT s.*, cp.name AS courier_partner_name
           FROM src_shipments s LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id
           WHERE s.order_id = $1 AND s.is_archived = FALSE ORDER BY s.id DESC LIMIT 1`,
          [labelRow.order_id]
        ),
    labelRow.package_id
      ? clientOrPool.query('SELECT * FROM src_shipment_packages WHERE id = $1 LIMIT 1', [labelRow.package_id])
      : Promise.resolve({ rows: [] }),
    labelRow.template_id
      ? clientOrPool.query('SELECT * FROM src_shipping_label_templates WHERE id = $1 LIMIT 1', [labelRow.template_id])
      : Promise.resolve({ rows: [] }),
    getShippingSettings(clientOrPool, 1),
  ]);

  const order = oRes.rows[0] || {};
  const shipment = shRes.rows[0] ? { ...shRes.rows[0], courier_name: shRes.rows[0].courier_name || shRes.rows[0].courier_partner_name } : null;
  const pkg = pkgRes.rows[0] || null;
  const template = (labelRow.template_snapshot && Object.keys(labelRow.template_snapshot).length)
    ? labelRow.template_snapshot
    : (tplRes.rows[0] || {});

  let items = [];
  if (pkg?.id) {
    const piRes = await clientOrPool.query('SELECT * FROM src_shipment_package_items WHERE package_id = $1 ORDER BY id ASC', [pkg.id]);
    items = piRes.rows;
  }
  if (!items.length && order.id) {
    const oiRes = await clientOrPool.query(
      `SELECT oi.*, COALESCE(NULLIF(oi.sku,''), v.sku, p.product_code) AS sku
       FROM src_order_items oi
       LEFT JOIN src_product_variants v ON v.id = oi.variant_id
       LEFT JOIN src_products p ON p.id = oi.product_id
       WHERE oi.order_id = $1 ORDER BY oi.id ASC`,
      [order.id]
    );
    items = oiRes.rows;
  }

  const dims = LabelSvc.resolvePhysicalDimensions(template, {
    preset_code: labelRow.preset_code,
    width_mm: labelRow.width_mm,
    height_mm: labelRow.height_mm,
    orientation: labelRow.orientation,
    template_type: template.template_type,
    template_key: template.template_key,
    is_qr_only: labelRow.four_codes_meta?.qr_payload_type === 'full_json',
  });

  return { order, shipment, pkg, items, template, settings, dims };
}

async function generateShippingLabel(client, {
  orderId,
  shipmentId = null,
  packageId = null,
  templateKey = null,
  templateId = null,
  presetCode = null,
  widthMm = null,
  heightMm = null,
  orientation = null,
  actorId = null,
}) {
  const oRes = await client.query('SELECT * FROM src_orders WHERE id = $1 LIMIT 1', [orderId]);
  if (!oRes.rows.length) throw Object.assign(new Error('Order not found'), { status: 404 });
  const order = oRes.rows[0];

  const settings = await getShippingSettings(client, 1);

  const pkgRes = packageId
    ? await client.query('SELECT * FROM src_shipment_packages WHERE id = $1 AND order_id = $2 LIMIT 1', [packageId, orderId])
    : await client.query('SELECT * FROM src_shipment_packages WHERE order_id = $1 AND status != \'cancelled\' ORDER BY package_number ASC LIMIT 1', [orderId]);
  const pkg = pkgRes.rows[0] || null;

  const shRes = shipmentId
    ? await client.query('SELECT s.*, cp.name AS cp_name FROM src_shipments s LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id WHERE s.id = $1 LIMIT 1', [shipmentId])
    : await client.query('SELECT s.*, cp.name AS cp_name FROM src_shipments s LEFT JOIN src_courier_partners cp ON cp.id = s.courier_partner_id WHERE s.order_id = $1 AND s.is_archived = FALSE ORDER BY s.id DESC LIMIT 1', [orderId]);
  const shipment = shRes.rows[0] ? { ...shRes.rows[0], courier_name: shRes.rows[0].courier_name || shRes.rows[0].cp_name } : null;

  // Items
  let items = [];
  if (pkg?.id) {
    const piRes = await client.query('SELECT * FROM src_shipment_package_items WHERE package_id = $1 ORDER BY id ASC', [pkg.id]);
    items = piRes.rows;
  }
  if (!items.length) {
    const oiRes = await client.query(
      `SELECT oi.*, COALESCE(NULLIF(oi.sku,''), v.sku, p.product_code) AS sku
       FROM src_order_items oi
       LEFT JOIN src_product_variants v ON v.id = oi.variant_id
       LEFT JOIN src_products p ON p.id = oi.product_id
       WHERE oi.order_id = $1 ORDER BY oi.id ASC`,
      [orderId]
    );
    items = oiRes.rows;
  }

  // Pick recommendation
  const rec = LabelSvc.recommendLabelPreset({
    pkg: pkg || {},
    items,
    shippingSettings: settings,
    mode: presetCode === 'mini_50x25' || templateKey === 'mini_qr_50x25' ? 'mini' : 'large',
  });

  // Resolve Template (explicit id/key -> preset match -> system default)
  let tpl = null;
  if (templateId) {
    const tr = await client.query('SELECT * FROM src_shipping_label_templates WHERE id = $1 LIMIT 1', [templateId]);
    tpl = tr.rows[0] || null;
  } else if (templateKey) {
    const tr = await client.query('SELECT * FROM src_shipping_label_templates WHERE template_key = $1 LIMIT 1', [templateKey]);
    tpl = tr.rows[0] || null;
  }
  if (!tpl && presetCode) {
    const tr = await client.query('SELECT * FROM src_shipping_label_templates WHERE preset_code = $1 AND is_active = TRUE ORDER BY is_default DESC, id ASC LIMIT 1', [presetCode]);
    tpl = tr.rows[0] || null;
  }
  if (!tpl) {
    const targetKey = presetCode === 'mini_50x25' ? settings.default_mini_template_key : settings.default_large_template_key;
    const tr = await client.query(
      `SELECT * FROM src_shipping_label_templates WHERE template_key = $1 OR (template_type = 'large' AND is_default = TRUE) ORDER BY (template_key = $1) DESC LIMIT 1`,
      [targetKey || 'standard_ecommerce']
    );
    tpl = tr.rows[0] || { template_key: 'standard_ecommerce', template_type: 'large', preset_code: 'standard_100x150', width_mm: 100, height_mm: 150, orientation: 'portrait', version: 1, config: {} };
  }

  const dims = LabelSvc.resolvePhysicalDimensions(tpl, {
    preset_code: presetCode || tpl.preset_code,
    width_mm: widthMm,
    height_mm: heightMm,
    orientation,
    template_type: tpl.template_type,
    template_key: tpl.template_key,
  });

  const labelCode = `LBL-${String(order.order_id || order.id).replace(/[^A-Z0-9]/gi, '').slice(-8)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const overflowWarnings = LabelSvc.detectLabelOverflow({ dims, order, pkg: pkg || {}, items });
  const securePackageToken = LabelSvc.generateSecureToken('PKG');
  const secureInvoiceToken = LabelSvc.generateSecureToken('INV');
  const assets = await LabelSvc.buildFourCodesAssets({
    order,
    shipment,
    pkg,
    items,
    settings,
    label: { label_code: labelCode, preset_code: dims.preset_code, template_key: tpl.template_key },
    dims,
    securePackageToken,
    secureInvoiceToken,
    isMini: dims.is_mini,
    isQrOnly: dims.is_qr_only,
    withPngBuffers: false,
  });
  const ins = await client.query(
    `INSERT INTO src_shipping_labels
       (label_code, order_id, invoice_number, shipment_id, package_id, template_id, template_version,
        template_snapshot, preset_code, width_mm, height_mm, orientation, recommended_preset,
        awb_number, courier_name, secure_package_token, secure_invoice_token,
        four_codes_meta, overflow_warnings, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19::jsonb,'generated',$20)
     RETURNING *`,
    [
      labelCode, orderId, order.invoice_number || null, shipment?.id || shipmentId || null, pkg?.id || null,
      tpl.id || null, tpl.version || 1, JSON.stringify(tpl), dims.preset_code, dims.width_mm, dims.height_mm, dims.orientation,
      rec.recommended_preset, shipment?.tracking_number || order.tracking_number || order.tracking_id || null,
      shipment?.courier_name || order.courier_name || null,
      securePackageToken, secureInvoiceToken,
      JSON.stringify(assets.meta), JSON.stringify(overflowWarnings), actorId,
    ]
  );

  const label = ins.rows[0];
  if (pkg?.id) {
    await client.query(`UPDATE src_shipment_packages SET label_status='generated', status=CASE WHEN status IN ('draft','packing','packed') THEN 'label_generated' ELSE status END, updated_at=NOW() WHERE id=$1`, [pkg.id]);
  }
  if (shipment?.id) {
    await client.query(`UPDATE src_shipments SET label_status='generated', updated_at=NOW() WHERE id=$1`, [shipment.id]);
  }
  await client.query(
    `UPDATE src_orders
     SET fulfilment_stage = CASE
       WHEN fulfilment_stage IN ('order_received','pending_verification','verified','picking_in_progress','packing_in_progress','packed') THEN 'label_generated'
       ELSE fulfilment_stage
     END, updated_at = NOW()
     WHERE id = $1`,
    [orderId]
  );

  emitShippingEvent('shipping:label_generated', { order_id: orderId, package_id: pkg?.id || null, label_id: label.id, label_code: label.label_code });
  return { label, recommendation: rec, overflow_warnings: overflowWarnings };
}

async function resolveTargetPrinter(client, { printerId = null, posDeviceId = null, deviceCode = null, presetCode = null }) {
  if (printerId) {
    const r = await client.query('SELECT * FROM src_printer_configurations WHERE id = $1 LIMIT 1', [printerId]);
    if (r.rows.length) return r.rows[0];
  }
  if (deviceCode) {
    const r = await client.query(
      `SELECT * FROM src_printer_configurations
       WHERE device_code = $1 AND status != 'not_configured'
       ORDER BY (default_for_presets @> $2::jsonb) DESC, is_default DESC, (status='online') DESC, id ASC LIMIT 1`,
      [deviceCode, JSON.stringify(presetCode ? [presetCode] : [])]
    );
    if (r.rows.length) return r.rows[0];
  }
  if (posDeviceId) {
    const r = await client.query(
      `SELECT * FROM src_printer_configurations
       WHERE pos_device_id = $1 AND status != 'not_configured'
       ORDER BY (default_for_presets @> $2::jsonb) DESC, is_default DESC, (status='online') DESC, id ASC LIMIT 1`,
      [posDeviceId, JSON.stringify(presetCode ? [presetCode] : [])]
    );
    if (r.rows.length) return r.rows[0];
  }
  const any = await client.query(
    `SELECT * FROM src_printer_configurations
     ORDER BY (status='online') DESC, (default_for_presets @> $1::jsonb) DESC, is_default DESC, last_seen_at DESC LIMIT 1`,
    [JSON.stringify(presetCode ? [presetCode] : [])]
  );
  return any.rows[0] || null;
}

async function enqueuePrintJob(client, {
  labelId,
  printerId = null,
  posDeviceId = null,
  deviceCode = null,
  printMode = 'manual',
  copies = 1,
  idempotencyKey = null,
  actorId = null,
}) {
  if (idempotencyKey) {
    const dup = await client.query('SELECT * FROM src_print_jobs WHERE idempotency_key = $1 LIMIT 1', [idempotencyKey]);
    if (dup.rows.length) return { job: dup.rows[0], deduplicated: true };
  }

  const lRes = await client.query('SELECT * FROM src_shipping_labels WHERE id = $1 LIMIT 1', [labelId]);
  if (!lRes.rows.length) throw Object.assign(new Error('Shipping label not found'), { status: 404 });
  const label = lRes.rows[0];

  const printer = await resolveTargetPrinter(client, {
    printerId,
    posDeviceId,
    deviceCode,
    presetCode: label.preset_code,
  });

  const targetDeviceId = posDeviceId || printer?.pos_device_id || null;
  const targetDeviceCode = deviceCode || printer?.device_code || null;
  const targetPrinterName = printer?.printer_name || null;

  const jobCode = `PJ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const initialStatus = targetDeviceCode || targetDeviceId ? 'queued' : 'pending';

  const ins = await client.query(
    `INSERT INTO src_print_jobs
       (job_code, idempotency_key, label_id, order_id, shipment_id, package_id, printer_id,
        pos_device_id, device_code, printer_name, template_id, width_mm, height_mm, orientation,
        copies, print_mode, status, confirmation_level, initiated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pending',$18)
     RETURNING *`,
    [
      jobCode, idempotencyKey || null, label.id, label.order_id, label.shipment_id, label.package_id,
      printer?.id || null, targetDeviceId, targetDeviceCode, targetPrinterName, label.template_id,
      label.width_mm, label.height_mm, label.orientation, Math.max(1, Number(copies) || 1),
      printMode, initialStatus, actorId,
    ]
  );
  const job = ins.rows[0];

  await client.query(
    `INSERT INTO src_print_history (job_id, label_id, order_id, package_id, printer_id, pos_device_id, printer_name, print_mode, status, confirmation_level, detail, initiated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,$11)`,
    [job.id, label.id, label.order_id, label.package_id, job.printer_id, job.pos_device_id, job.printer_name, printMode, initialStatus, `Print job queued (${printMode})`, actorId]
  );

  await client.query(`UPDATE src_shipping_labels SET status = 'printing_pending', updated_at = NOW() WHERE id = $1 AND status = 'generated'`, [label.id]);
  if (label.package_id) {
    await client.query(`UPDATE src_shipment_packages SET label_status = 'printing_pending', updated_at = NOW() WHERE id = $1`, [label.package_id]);
  }
  if (label.shipment_id) {
    await client.query(`UPDATE src_shipments SET label_status = 'printing_pending', updated_at = NOW() WHERE id = $1`, [label.shipment_id]);
  }
  await client.query(
    `UPDATE src_orders SET fulfilment_stage = CASE WHEN fulfilment_stage IN ('packed','label_generated') THEN 'printing_pending' ELSE fulfilment_stage END, updated_at = NOW() WHERE id = $1`,
    [label.order_id]
  );

  emitShippingEvent('shipping:print_job_created', {
    job_id: job.id,
    job_code: job.job_code,
    label_id: label.id,
    order_id: label.order_id,
    package_id: label.package_id,
    device_code: job.device_code,
    pos_device_id: job.pos_device_id,
    printer_name: job.printer_name,
    print_mode: job.print_mode,
    width_mm: Number(job.width_mm),
    height_mm: Number(job.height_mm),
  });

  return { job, deduplicated: false };
}

async function ackPrintJob(client, {
  jobId,
  status,
  confirmationLevel = null,
  errorMessage = null,
  deviceCode = null,
  printerName = null,
  actorId = null,
}) {
  const jRes = await client.query('SELECT * FROM src_print_jobs WHERE id = $1 FOR UPDATE', [jobId]);
  if (!jRes.rows.length) throw Object.assign(new Error('Print job not found'), { status: 404 });
  const job = jRes.rows[0];

  const valid = ['pending', 'queued', 'processing', 'submitted', 'printed', 'failed', 'cancelled'];
  if (!valid.includes(status)) throw Object.assign(new Error(`Invalid print job status "${status}"`), { status: 400 });

  const resolvedConf = confirmationLevel || (status === 'printed' ? 'spool_confirmed' : status === 'submitted' ? 'spool_submitted' : status === 'failed' ? 'error' : job.confirmation_level);
  const nextRetry = status === 'failed' ? Number(job.retry_count || 0) + 1 : Number(job.retry_count || 0);

  const upd = await client.query(
    `UPDATE src_print_jobs
     SET status = $1::text,
         confirmation_level = $2::text,
         error_message = $3,
         retry_count = $4,
         device_code = COALESCE($5, device_code),
         printer_name = COALESCE($6, printer_name),
         processing_at = CASE WHEN $1::text = 'processing' THEN COALESCE(processing_at, NOW()) ELSE processing_at END,
         submitted_at = CASE WHEN $1::text = 'submitted' THEN COALESCE(submitted_at, NOW()) ELSE submitted_at END,
         completed_at = CASE WHEN $1::text IN ('printed','failed','cancelled') THEN NOW() ELSE completed_at END,
         updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [status, resolvedConf, errorMessage || null, nextRetry, deviceCode || null, printerName || null, job.id]
  );
  const updated = upd.rows[0];

  await client.query(
    `INSERT INTO src_print_history (job_id, label_id, order_id, package_id, printer_id, pos_device_id, printer_name, print_mode, status, confirmation_level, detail, error_message, initiated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      updated.id, updated.label_id, updated.order_id, updated.package_id, updated.printer_id,
      updated.pos_device_id, updated.printer_name, updated.print_mode, status, resolvedConf,
      status === 'printed' ? `Printed on ${updated.printer_name || 'POS printer'} (${resolvedConf})` : `Print status -> ${status}`,
      errorMessage || null, actorId || updated.initiated_by || null,
    ]
  );

  // Synchronize parent label, package, shipment, and order state
  if (status === 'printed' || status === 'submitted') {
    await client.query(
      `UPDATE src_shipping_labels
       SET status = $1::text,
           print_count = print_count + CASE WHEN $1::text = 'printed' THEN 1 ELSE 0 END,
           last_printed_at = CASE WHEN $1::text = 'printed' THEN NOW() ELSE last_printed_at END,
           updated_at = NOW()
       WHERE id = $2`,
      [status, updated.label_id]
    );
    if (updated.package_id) {
      await client.query(
        `UPDATE src_shipment_packages SET label_status = $1::text, status = CASE WHEN $1::text='printed' AND status IN ('packed','label_generated') THEN 'printed' ELSE status END, updated_at = NOW() WHERE id = $2`,
        [status, updated.package_id]
      );
    }
    if (updated.shipment_id) {
      await client.query(`UPDATE src_shipments SET label_status = $1, updated_at = NOW() WHERE id = $2`, [status, updated.shipment_id]);
    }
    if (status === 'printed') {
      await client.query(
        `UPDATE src_orders SET fulfilment_stage = CASE WHEN fulfilment_stage IN ('packed','label_generated','printing_pending') THEN 'label_printed' ELSE fulfilment_stage END, updated_at = NOW() WHERE id = $1`,
        [updated.order_id]
      );
    }
  } else if (status === 'failed') {
    await client.query(`UPDATE src_shipping_labels SET status = 'failed', updated_at = NOW() WHERE id = $1`, [updated.label_id]);
    if (updated.package_id) await client.query(`UPDATE src_shipment_packages SET label_status = 'failed', updated_at = NOW() WHERE id = $1`, [updated.package_id]);
    if (updated.shipment_id) await client.query(`UPDATE src_shipments SET label_status = 'failed', updated_at = NOW() WHERE id = $1`, [updated.shipment_id]);
  }

  emitShippingEvent('shipping:print_job_updated', {
    job_id: updated.id,
    job_code: updated.job_code,
    label_id: updated.label_id,
    order_id: updated.order_id,
    package_id: updated.package_id,
    status: updated.status,
    confirmation_level: updated.confirmation_level,
    error_message: updated.error_message,
  });

  return updated;
}

/**
 * Evaluates configured Automatic Printing trigger without ever printing incomplete labels.
 */
async function triggerAutoPrintIfEligible(triggerEvent, { orderId, shipmentId = null, packageId = null, actorId = null }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const settings = await getShippingSettings(client, 1);
    if (!settings.auto_print_enabled || settings.auto_print_trigger !== triggerEvent) {
      await client.query('COMMIT');
      return { triggered: false, reason: 'trigger_not_matched' };
    }

    const oRes = await client.query('SELECT * FROM src_orders WHERE id = $1 LIMIT 1', [orderId]);
    if (!oRes.rows.length) {
      await client.query('COMMIT');
      return { triggered: false, reason: 'order_not_found' };
    }
    const order = oRes.rows[0];

    if (settings.require_complete_info) {
      const hasAddress = Boolean(order.full_name && order.address && order.pincode && order.mobile);
      if (!hasAddress) {
        await client.query('COMMIT');
        return { triggered: false, reason: 'incomplete_shipping_info' };
      }
    }

    // Reuse existing generated label for package if present, or generate fresh
    let labelId = null;
    const existingLbl = await client.query(
      `SELECT id FROM src_shipping_labels WHERE order_id = $1 AND ($2::int IS NULL OR package_id = $2) AND status != 'void' ORDER BY id DESC LIMIT 1`,
      [orderId, packageId]
    );
    if (existingLbl.rows.length) {
      labelId = existingLbl.rows[0].id;
    } else {
      const gen = await generateShippingLabel(client, {
        orderId,
        shipmentId,
        packageId,
        presetCode: settings.default_preset || 'standard_100x150',
        actorId,
      });
      labelId = gen.label.id;
    }

    const idemp = `auto:${triggerEvent}:${orderId}:${packageId || 0}:${labelId}`;
    const q = await enqueuePrintJob(client, {
      labelId,
      printMode: 'auto',
      idempotencyKey: idemp,
      actorId,
    });

    await client.query('COMMIT');
    return { triggered: true, label_id: labelId, job: q.job, deduplicated: q.deduplicated };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn(`[AutoPrint] Non-fatal trigger skipped (${triggerEvent}):`, err.message);
    return { triggered: false, error: err.message };
  } finally {
    client.release();
  }
}

module.exports = {
  emitShippingEvent,
  getShippingSettings,
  ensureOrderPickingList,
  scanAndPickProduct,
  createOrUpdatePackage,
  resolveLabelBundleData,
  generateShippingLabel,
  enqueuePrintJob,
  ackPrintJob,
  triggerAutoPrintIfEligible,
};

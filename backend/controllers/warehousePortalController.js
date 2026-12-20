// ═══════════════════════════════════════════════════════════════════════════════
// WAREHOUSE PORTAL CONTROLLER — column-verified against live DB
// ═══════════════════════════════════════════════════════════════════════════════
const { pool } = require('../config/db');
const { sendShipmentPacked, sendShipmentDispatched } = require('../services/shipmentMailService');

// ─── tracking event helper (uses correct columns) ─────────────────────────────
async function addTracking(client, shipment_id, status, description, location, updated_by) {
  await client.query(
    `INSERT INTO src_shipment_tracking_events
       (shipment_id, status, description, location, event_source, updated_by, event_timestamp, created_at)
     VALUES ($1,$2,$3,$4,'manual',$5,NOW(),NOW())`,
    [shipment_id, status, description, location || null, updated_by || null]
  );
}

// ─── audit log helper (uses correct columns) ──────────────────────────────────
async function addAudit(client, shipment_id, action_type, action_category, performed_by, role, name, summary) {
  await client.query(
    `INSERT INTO src_shipment_audit_logs
       (shipment_id, action_type, action_category, performed_by, performed_by_role, performed_by_name, change_summary, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())`,
    [shipment_id, action_type, action_category, performed_by, role, name, summary]
  );
}

// ─── GET /warehouses ──────────────────────────────────────────────────────────
const getWarehouses = async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT w.*,
        (SELECT COUNT(*) FROM src_shipments WHERE warehouse_id=w.id AND is_archived=FALSE)::int AS total_shipments,
        (SELECT COUNT(*) FROM src_shipments WHERE warehouse_id=w.id AND status='ready_to_ship' AND is_archived=FALSE)::int AS ready_to_ship
      FROM src_warehouses w WHERE w.is_active=TRUE ORDER BY w.name`);
    res.json({ success: true, data: r.rows });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── GET /warehouse/dashboard ─────────────────────────────────────────────────
const getWarehouseDashboard = async (req, res) => {
  try {
    const { warehouse_id } = req.query;
    const wf = warehouse_id ? 'AND warehouse_id=$1' : '';
    const wp = warehouse_id ? [warehouse_id] : [];

    const stats = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status='pending')::int      AS pending_picking,
        COUNT(*) FILTER (WHERE status='processing')::int   AS packing_in_progress,
        COUNT(*) FILTER (WHERE status='ready_to_ship')::int AS ready_for_dispatch,
        COUNT(*) FILTER (WHERE DATE(shipped_at)=CURRENT_DATE)::int AS dispatched
      FROM src_shipments WHERE is_archived=FALSE ${wf}`, wp);

    const pending = await pool.query(`
      SELECT s.*, o.full_name AS customer_name, o.city,
        (SELECT COUNT(*) FROM src_order_items WHERE order_id=o.id)::int AS item_count
      FROM src_shipments s LEFT JOIN src_orders o ON s.order_id=o.id
      WHERE s.is_archived=FALSE AND s.status IN ('pending','processing') ${wf}
      ORDER BY s.created_at ASC LIMIT 50`, wp);

    const ready = await pool.query(`
      SELECT s.*, o.full_name AS customer_name, o.city, cp.name AS courier_name
      FROM src_shipments s
      LEFT JOIN src_orders o ON s.order_id=o.id
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id=cp.id
      WHERE s.is_archived=FALSE AND s.status='ready_to_ship' ${wf}
      ORDER BY s.created_at ASC LIMIT 50`, wp);

    res.json({ success: true, data: { queues: stats.rows[0], pending: pending.rows, ready_for_dispatch: ready.rows } });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── POST /packing/start ──────────────────────────────────────────────────────
const startPacking = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { shipment_id } = req.body;

    const result = await client.query(`
      UPDATE src_shipments SET status='processing', assigned_packer_id=$1, updated_at=NOW()
      WHERE id=$2 AND status='pending' RETURNING *`,
      [req.user.id, shipment_id]);

    if (!result.rows.length) throw new Error('Shipment not found or already in process');

    // packing_records uses packed_by (not packer_id)
    await client.query(`
      INSERT INTO src_packing_records (shipment_id, packed_by, packing_started_at, created_at)
      VALUES ($1,$2,NOW(),NOW())
      ON CONFLICT (shipment_id) DO UPDATE SET packed_by=$2, packing_started_at=NOW()`,
      [shipment_id, req.user.id]);

    await addTracking(client, shipment_id, 'processing', 'Packing started', 'Warehouse', req.user.id);
    await addAudit(client, shipment_id, 'packing_started', 'warehouse', req.user.id, req.user.role, req.user.name, 'Packing started');

    await client.query('COMMIT');
    res.json({ success: true, message: 'Packing started', data: result.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

// ─── POST /packing/:id/complete ───────────────────────────────────────────────
const completePacking = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const { actual_weight, length, width, height, package_count = 1,
      quality_check_passed = true, quality_check_notes, box_type, packing_notes } = req.body;

    const vol = length && width && height ? (length * width * height) / 5000 : null;

    const result = await client.query(`
      UPDATE src_shipments SET status='ready_to_ship',
        weight=COALESCE($1,weight), length=COALESCE($2,length),
        width=COALESCE($3,width), height=COALESCE($4,height),
        volumetric_weight=$5, number_of_packages=$6,
        packed_at=NOW(), updated_at=NOW()
      WHERE id=$7 RETURNING *`,
      [actual_weight, length, width, height, vol, package_count, id]);

    if (!result.rows.length) throw new Error('Shipment not found');

    // packing_records has packing_completed_at, actual_weight, quality_check_passed, quality_check_notes, box_type, packing_notes
    await client.query(`
      UPDATE src_packing_records SET
        packing_completed_at=NOW(),
        actual_weight=$1,
        total_packages=$2,
        is_quality_checked=TRUE,
        quality_check_passed=$3,
        quality_check_notes=$4,
        box_type=$5,
        packing_notes=$6
      WHERE shipment_id=$7`,
      [actual_weight, package_count, quality_check_passed, quality_check_notes, box_type, packing_notes, id]);

    await addTracking(client, id, 'ready_to_ship', 'Packing completed — ready for dispatch', 'Warehouse', req.user.id);
    await addAudit(client, id, 'packing_completed', 'warehouse', req.user.id, req.user.role, req.user.name,
      `Packed: ${package_count} pkg(s), ${actual_weight || '?'}kg`);

    await client.query(
      `UPDATE src_shipments SET packing_status = 'packed', updated_at = NOW() WHERE id = $1`,
      [id]
    ).catch(() => {});
    await client.query(
      `UPDATE src_orders SET fulfilment_stage = 'packed', updated_at = NOW() WHERE id = $1 AND fulfilment_stage NOT IN ('ready_for_dispatch','dispatched','in_transit','delivered')`,
      [result.rows[0].order_id]
    ).catch(() => {});

    await client.query('COMMIT');

    // Trigger centralized shipping sync & auto-print if configured for package_packed
    try {
      const ShippingOrch = require('../services/ShippingOrchestratorService');
      ShippingOrch.emitShippingEvent('shipping:package_updated', { order_id: result.rows[0].order_id, shipment_id: result.rows[0].id, status: 'packed' });
      ShippingOrch.triggerAutoPrintIfEligible('package_packed', { orderId: result.rows[0].order_id, shipmentId: result.rows[0].id, actorId: req.user.id }).catch(() => {});
    } catch (_) {}

    // Send packing email
    try {
      const r = await pool.query(
        `SELECT s.*, o.email, o.full_name, cp.name AS courier_name FROM src_shipments s
         LEFT JOIN src_orders o ON s.order_id=o.id
         LEFT JOIN src_courier_partners cp ON s.courier_partner_id=cp.id WHERE s.id=$1`, [id]);
      if (r.rows[0]?.email) sendShipmentPacked(r.rows[0].email, r.rows[0].full_name, r.rows[0]).catch(() => {});
    } catch {}

    res.json({ success: true, message: 'Packing completed', data: result.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

// ─── GET /dispatch/manifests ──────────────────────────────────────────────────
const getManifests = async (req, res) => {
  try {
    const { warehouse_id, status, limit = 50 } = req.query;
    const filters = ['1=1'];
    const params = [];
    let p = 1;
    if (warehouse_id) { filters.push(`dm.warehouse_id=$${p++}`); params.push(warehouse_id); }
    if (status)       { filters.push(`dm.status=$${p++}`);       params.push(status); }
    params.push(parseInt(limit));

    const r = await pool.query(`
      SELECT dm.*, w.name AS warehouse_name, cp.name AS courier_name, u.name AS created_by_name
      FROM src_dispatch_manifests dm
      LEFT JOIN src_warehouses w ON dm.warehouse_id=w.id
      LEFT JOIN src_courier_partners cp ON dm.courier_partner_id=cp.id
      LEFT JOIN src_users u ON dm.created_by=u.id
      WHERE ${filters.join(' AND ')} ORDER BY dm.created_at DESC LIMIT $${p}`, params);

    res.json({ success: true, data: r.rows });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── POST /dispatch/manifests ─────────────────────────────────────────────────
const createManifest = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { warehouse_id, courier_partner_id, shipment_ids, pickup_date, pickup_time_slot, dispatch_notes } = req.body;

    if (!shipment_ids?.length) throw new Error('Select at least one shipment');

    const seqR = await client.query(
      `SELECT 'MAN'||TO_CHAR(NOW(),'YYMMDD')||LPAD(NEXTVAL('manifest_id_seq')::TEXT,5,'0') AS manifest_id`);
    const manifest_id = seqR.rows[0].manifest_id;

    const totals = await client.query(
      `SELECT COUNT(*)::int AS ts, SUM(number_of_packages)::int AS tp,
         SUM(weight) AS tw, SUM(CASE WHEN payment_method='cod' THEN cod_amount ELSE 0 END) AS tc
       FROM src_shipments WHERE id=ANY($1::int[])`, [shipment_ids]);
    const t = totals.rows[0];

    const mr = await client.query(`
      INSERT INTO src_dispatch_manifests
        (manifest_id, warehouse_id, courier_partner_id, manifest_date, pickup_date,
         pickup_time_slot, total_shipments, total_packages, total_weight,
         total_cod_amount, dispatch_notes, status, created_by, created_at, updated_at)
      VALUES ($1,$2,$3,CURRENT_DATE,$4,$5,$6,$7,$8,$9,$10,'ready',$11,NOW(),NOW()) RETURNING *`,
      [manifest_id, warehouse_id, courier_partner_id, pickup_date || null, pickup_time_slot || null,
       t.ts, t.tp, t.tw, t.tc, dispatch_notes || null, req.user.id]);

    await client.query(
      `UPDATE src_shipments SET status='manifest_created', manifest_id=$1, updated_at=NOW() WHERE id=ANY($2::int[])`,
      [mr.rows[0].id, shipment_ids]);

    for (const sid of shipment_ids) {
      await addTracking(client, sid, 'manifest_created', `Added to manifest ${manifest_id}`, 'Warehouse', req.user.id);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, message: 'Manifest created', data: mr.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

// ─── POST /dispatch/manifests/:id/confirm-pickup ──────────────────────────────
const confirmPickup = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const { pickup_person_name } = req.body;

    // manifest has pickup_person_name column directly
    const mr = await client.query(`
      UPDATE src_dispatch_manifests
      SET status='picked_up', pickup_person_name=$1, picked_up_at=NOW(), updated_at=NOW()
      WHERE id=$2 RETURNING *`,
      [pickup_person_name || null, id]);

    if (!mr.rows.length) throw new Error('Manifest not found');

    await client.query(
      `UPDATE src_shipments SET status='picked_up', shipped_at=NOW(), picked_up_at=NOW(), updated_at=NOW()
       WHERE manifest_id=$1`, [id]);

    // Add tracking for all shipments in manifest
    const shipRows = await client.query(
      `SELECT s.id, o.email, o.full_name, s.*, cp.name AS courier_name
       FROM src_shipments s LEFT JOIN src_orders o ON s.order_id=o.id
       LEFT JOIN src_courier_partners cp ON s.courier_partner_id=cp.id
       WHERE s.manifest_id=$1`, [id]);

    for (const s of shipRows.rows) {
      await addTracking(client, s.id, 'picked_up',
        `Picked up by ${pickup_person_name || 'courier'}`, 'Warehouse', req.user.id);
      await addAudit(client, s.id, 'picked_up', 'dispatch', req.user.id, req.user.role, req.user.name,
        `Courier pickup confirmed by ${pickup_person_name || 'courier'}`);
    }

    await client.query('COMMIT');

    // Send dispatch email to all customers
    for (const s of shipRows.rows) {
      if (s.email) sendShipmentDispatched(s.email, s.full_name, s).catch(() => {});
    }

    res.json({ success: true, message: 'Pickup confirmed', data: mr.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

module.exports = { getWarehouses, getWarehouseDashboard, startPacking, completePacking, getManifests, createManifest, confirmPickup };

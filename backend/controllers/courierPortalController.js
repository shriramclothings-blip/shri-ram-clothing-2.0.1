// ═══════════════════════════════════════════════════════════════════════════════
// COURIER PORTAL CONTROLLER — column-verified
// ═══════════════════════════════════════════════════════════════════════════════
const { pool } = require('../config/db');
const { sendOutForDelivery, sendShipmentDelivered, sendDeliveryFailed, sendRTOInitiated, sendShipmentCancelled } = require('../services/shipmentMailService');

async function addTracking(client, shipment_id, status, description, location, city, state, updated_by) {
  await client.query(
    `INSERT INTO src_shipment_tracking_events
       (shipment_id, status, description, location, city, state, event_source, updated_by, event_timestamp, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,'manual',$7,NOW(),NOW())`,
    [shipment_id, status, description, location || null, city || null, state || null, updated_by || null]);
}

async function addAudit(client, shipment_id, action_type, action_category, performed_by, role, name, summary) {
  await client.query(
    `INSERT INTO src_shipment_audit_logs
       (shipment_id, action_type, action_category, performed_by, performed_by_role, performed_by_name, change_summary, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())`,
    [shipment_id, action_type, action_category, performed_by, role, name, summary]);
}

const getCouriers = async (req, res) => {
  try {
    const { active_only } = req.query;
    const where = (active_only === 'true' || active_only === 'active') ? 'WHERE cp.is_active=TRUE' : '';
    const r = await pool.query(`
      SELECT cp.*,
        (SELECT COUNT(*) FROM src_shipments WHERE courier_partner_id=cp.id AND is_archived=FALSE)::int AS total_shipments,
        (SELECT COUNT(*) FROM src_shipments WHERE courier_partner_id=cp.id AND status='delivered' AND is_archived=FALSE)::int AS delivered_shipments
      FROM src_courier_partners cp ${where} ORDER BY cp.name`);
    res.json({ success: true, data: r.rows });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const getCourierDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const cr = await pool.query('SELECT * FROM src_courier_partners WHERE id=$1', [id]);
    if (!cr.rows.length) return res.status(404).json({ success: false, message: 'Courier not found' });

    const sr = await pool.query('SELECT * FROM src_courier_service_configs WHERE courier_partner_id=$1', [id]);
    const st = await pool.query(`
      SELECT COUNT(*)::int AS total_shipments,
        COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
        COUNT(*) FILTER (WHERE status='delivery_failed')::int AS failed,
        ROUND(AVG(CASE WHEN delivered_at IS NOT NULL AND shipped_at IS NOT NULL
          THEN EXTRACT(EPOCH FROM (delivered_at-shipped_at))/86400 END)::numeric,1) AS avg_delivery_days
      FROM src_shipments WHERE courier_partner_id=$1 AND is_archived=FALSE`, [id]);

    const c = cr.rows[0];
    c.services = sr.rows;
    c.performance = st.rows[0];
    res.json({ success: true, data: c });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const createCourier = async (req, res) => {
  try {
    const { name, display_name, courier_code, integration_type = 'manual',
      is_active = true, is_cod_available = true, is_prepaid_available = true,
      support_email, support_phone, contact_person } = req.body;

    if (!name) return res.status(400).json({ success: false, message: 'Name is required' });
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    const ex = await pool.query('SELECT id FROM src_courier_partners WHERE slug=$1', [slug]);
    if (ex.rows.length) return res.status(400).json({ success: false, message: 'Courier already exists' });

    const r = await pool.query(`
      INSERT INTO src_courier_partners
        (name, slug, display_name, courier_code, integration_type, is_active,
         is_cod_available, is_prepaid_available, support_email, support_phone,
         contact_person, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW()) RETURNING *`,
      [name, slug, display_name || name, courier_code || null, integration_type,
       is_active, is_cod_available, is_prepaid_available,
       support_email || null, support_phone || null, contact_person || null]);

    res.status(201).json({ success: true, message: 'Courier created', data: r.rows[0] });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const updateCourier = async (req, res) => {
  try {
    const { id } = req.params;
    const allowed = ['display_name','is_active','is_cod_available','is_prepaid_available',
      'is_international','support_email','support_phone','contact_person','logo_url',
      'base_rate','rate_per_kg','cod_charges_percent','cod_charges_flat',
      'avg_delivery_days','sla_hours'];

    const sets = [], vals = [];
    let p = 1;
    for (const [k, v] of Object.entries(req.body)) {
      if (allowed.includes(k)) { sets.push(`${k}=$${p++}`); vals.push(v); }
    }
    if (!sets.length) return res.status(400).json({ success: false, message: 'No valid fields' });
    sets.push(`updated_at=NOW()`);
    vals.push(id);

    const r = await pool.query(
      `UPDATE src_courier_partners SET ${sets.join(',')} WHERE id=$${p} RETURNING *`, vals);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Courier not found' });
    res.json({ success: true, message: 'Courier updated', data: r.rows[0] });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const manualBooking = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { shipment_id, courier_partner_id, courier_service, tracking_number,
      weight, length, width, height, shipping_charges,
      estimated_delivery_date, number_of_packages } = req.body;

    if (!tracking_number) throw new Error('AWB / tracking number is required');

    const r = await client.query(`
      UPDATE src_shipments SET
        courier_partner_id=$1, courier_service=$2, tracking_number=$3,
        weight=COALESCE($4,weight), length=COALESCE($5,length),
        width=COALESCE($6,width), height=COALESCE($7,height),
        shipping_charges=COALESCE($8,shipping_charges),
        estimated_delivery_date=COALESCE($9,estimated_delivery_date),
        number_of_packages=COALESCE($10,number_of_packages),
        status='processing', updated_at=NOW()
      WHERE id=$11 RETURNING *`,
      [courier_partner_id || null, courier_service || null, tracking_number,
       weight || null, length || null, width || null, height || null,
       shipping_charges || null, estimated_delivery_date || null,
       number_of_packages || null, shipment_id]);

    if (!r.rows.length) throw new Error('Shipment not found');

    await addTracking(client, shipment_id, 'booked', `Manual booking: AWB ${tracking_number}`, 'Warehouse', null, null, req.user.id);
    await addAudit(client, shipment_id, 'manual_booking', 'courier', req.user.id, req.user.role, req.user.name, `AWB: ${tracking_number}`);

    if (r.rows[0].order_id) {
      await client.query(
        `UPDATE src_orders SET tracking_id = $1, courier_name = COALESCE((SELECT name FROM src_courier_partners WHERE id=$2), courier_name), updated_at = NOW() WHERE id = $3`,
        [tracking_number, courier_partner_id || null, r.rows[0].order_id]
      ).catch(() => {});
      await client.query(
        `UPDATE src_shipping_labels SET awb_number = $1, courier_name = COALESCE((SELECT name FROM src_courier_partners WHERE id=$2), courier_name), updated_at = NOW() WHERE order_id = $3 AND status != 'void'`,
        [tracking_number, courier_partner_id || null, r.rows[0].order_id]
      ).catch(() => {});
    }

    await client.query('COMMIT');
    try {
      const ShippingOrch = require('../services/ShippingOrchestratorService');
      ShippingOrch.emitShippingEvent('shipping:awb_assigned', { order_id: r.rows[0].order_id, shipment_id: r.rows[0].id, tracking_number });
      ShippingOrch.triggerAutoPrintIfEligible('awb_assigned', { orderId: r.rows[0].order_id, shipmentId: r.rows[0].id, actorId: req.user.id }).catch(() => {});
    } catch (_) {}
    res.json({ success: true, message: 'Booking completed', data: r.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

const updateShipmentStatus = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const { status, description, location, city, state, pincode } = req.body;

    if (!status) throw new Error('Status is required');

    // Build extra timestamp fields based on status
    let extraSet = '';
    if (status === 'delivered')         extraSet = ', delivered_at=NOW()';
    else if (status === 'picked_up')    extraSet = ', picked_up_at=NOW(), shipped_at=NOW()';
    else if (status === 'out_for_delivery') extraSet = ', out_for_delivery_at=NOW()';
    else if (status === 'rto_initiated')    extraSet = ', rto_initiated_at=NOW()';

    const r = await client.query(
      `UPDATE src_shipments SET status=$1, updated_at=NOW() ${extraSet} WHERE id=$2 RETURNING *`,
      [status, id]);
    if (!r.rows.length) throw new Error('Shipment not found');

    await addTracking(client, id, status, description || `Status updated to ${status}`,
      location || null, city || null, state || null, req.user.id);
    await addAudit(client, id, 'status_update', 'shipment', req.user.id, req.user.role, req.user.name,
      `Status → ${status}${city ? ' @ ' + city : ''}`);

    if (r.rows[0].order_id) {
      const stageMap = {
        ready_to_ship: 'ready_for_dispatch',
        ready_for_dispatch: 'ready_for_dispatch',
        picked_up: 'dispatched',
        in_transit: 'in_transit',
        out_for_delivery: 'in_transit',
        delivered: 'delivered',
        delivery_failed: 'delivery_failed',
        returned: 'returned',
        rto_delivered: 'returned',
        cancelled: 'cancelled',
      };
      const mappedStage = stageMap[status];
      await client.query(
        `UPDATE src_orders
         SET shipment_status = $1,
             fulfilment_stage = COALESCE($2, fulfilment_stage),
             status = CASE WHEN $1 = 'delivered' THEN 'delivered' WHEN $1 IN ('picked_up','in_transit','out_for_delivery') THEN 'shipped' ELSE status END,
             delivered_at = CASE WHEN $1 = 'delivered' THEN COALESCE(delivered_at, NOW()) ELSE delivered_at END,
             shipped_at = CASE WHEN $1 IN ('picked_up','in_transit') THEN COALESCE(shipped_at, NOW()) ELSE shipped_at END,
             updated_at = NOW()
         WHERE id = $3`,
        [status, mappedStage || null, r.rows[0].order_id]
      ).catch(() => {});
    }

    await client.query('COMMIT');
    try {
      const ShippingOrch = require('../services/ShippingOrchestratorService');
      ShippingOrch.emitShippingEvent('shipping:status_updated', { order_id: r.rows[0].order_id, shipment_id: r.rows[0].id, status });
    } catch (_) {}

    // Trigger emails
    try {
      const dr = await pool.query(
        `SELECT s.*, o.email, o.full_name, cp.name AS courier_name
         FROM src_shipments s LEFT JOIN src_orders o ON s.order_id=o.id
         LEFT JOIN src_courier_partners cp ON s.courier_partner_id=cp.id WHERE s.id=$1`, [id]);
      const d = dr.rows[0];
      if (d?.email) {
        if (status === 'out_for_delivery') sendOutForDelivery(d.email, d.full_name, d).catch(() => {});
        if (status === 'delivered')        sendShipmentDelivered(d.email, d.full_name, d).catch(() => {});
        if (status === 'delivery_failed')  sendDeliveryFailed(d.email, d.full_name, d).catch(() => {});
        if (status === 'rto_initiated')    sendRTOInitiated(d.email, d.full_name, d).catch(() => {});
      }
    } catch {}

    res.json({ success: true, message: 'Status updated', data: r.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

const cancelShipment = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const { reason } = req.body;

    const r = await client.query(`
      UPDATE src_shipments SET status='cancelled', cancellation_reason=$1, cancelled_at=NOW(), updated_at=NOW()
      WHERE id=$2 AND status NOT IN ('delivered','cancelled') RETURNING *`,
      [reason || null, id]);
    if (!r.rows.length) throw new Error('Shipment not found or cannot be cancelled');

    await addTracking(client, id, 'cancelled', `Cancelled: ${reason || 'No reason'}`, null, null, null, req.user.id);
    await addAudit(client, id, 'cancelled', 'shipment', req.user.id, req.user.role, req.user.name, `Cancelled: ${reason}`);

    await client.query('COMMIT');

    try {
      const dr = await pool.query(
        `SELECT s.*, o.email, o.full_name, cp.name AS courier_name
         FROM src_shipments s LEFT JOIN src_orders o ON s.order_id=o.id
         LEFT JOIN src_courier_partners cp ON s.courier_partner_id=cp.id WHERE s.id=$1`, [id]);
      const d = dr.rows[0];
      if (d?.email) sendShipmentCancelled(d.email, d.full_name, d, reason).catch(() => {});
    } catch {}

    res.json({ success: true, message: 'Shipment cancelled', data: r.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

module.exports = { getCouriers, getCourierDetails, createCourier, updateCourier, manualBooking, updateShipmentStatus, cancelShipment };

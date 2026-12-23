// ═══════════════════════════════════════════════════════════════════════════════
// RETURNS PORTAL CONTROLLER — column-verified against live DB
// src_return_shipments: return_id, original_shipment_id, original_order_id,
//   return_type, return_reason, customer_remarks, approval_status,
//   approved_by, approved_at, rejection_reason, actual_condition,
//   qc_notes, refund_amount, status, received_at, requested_by, requested_at
// ═══════════════════════════════════════════════════════════════════════════════
const { pool } = require('../config/db');
const { sendReturnInitiated, sendReturnApproved } = require('../services/shipmentMailService');

async function addTracking(client, shipment_id, status, description, updated_by) {
  await client.query(
    `INSERT INTO src_shipment_tracking_events
       (shipment_id, status, description, event_source, updated_by, event_timestamp, created_at)
     VALUES ($1,$2,$3,'manual',$4,NOW(),NOW())`,
    [shipment_id, status, description, updated_by || null]);
}

const getReturns = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, type } = req.query;
    const offset = (page - 1) * limit;
    const filters = ['1=1'];
    const params = [];
    let p = 1;
    if (status) { filters.push(`rs.status=$${p++}`); params.push(status); }
    if (type)   { filters.push(`rs.return_type=$${p++}`); params.push(type); }

    const cnt = await pool.query(
      `SELECT COUNT(*) FROM src_return_shipments rs WHERE ${filters.join(' AND ')}`,
      params);
    const total = parseInt(cnt.rows[0].count);

    params.push(limit, offset);
    const rows = await pool.query(`
      SELECT rs.*, s.shipment_id AS original_shipment_number, o.order_id,
        o.full_name AS customer_name, o.mobile AS customer_phone, cp.name AS courier_name
      FROM src_return_shipments rs
      LEFT JOIN src_shipments s ON rs.original_shipment_id=s.id
      LEFT JOIN src_orders o ON s.order_id=o.id
      LEFT JOIN src_courier_partners cp ON rs.reverse_courier_partner_id=cp.id
      WHERE ${filters.join(' AND ')}
      ORDER BY rs.created_at DESC LIMIT $${p} OFFSET $${p+1}`, params);

    res.json({ success: true, data: {
      returns: rows.rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) },
    }});
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const getReturnDetails = async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT rs.*, s.shipment_id AS original_shipment_number, o.order_id,
        o.full_name AS customer_name, o.mobile AS customer_phone, o.email AS customer_email,
        o.address, o.city, o.state, o.pincode, cp.name AS courier_name
      FROM src_return_shipments rs
      LEFT JOIN src_shipments s ON rs.original_shipment_id=s.id
      LEFT JOIN src_orders o ON s.order_id=o.id
      LEFT JOIN src_courier_partners cp ON rs.reverse_courier_partner_id=cp.id
      WHERE rs.id=$1`, [req.params.id]);

    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Return not found' });
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const createReturn = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { original_shipment_id, return_type = 'customer_return', return_reason, return_notes } = req.body;

    const shipR = await client.query('SELECT * FROM src_shipments WHERE id=$1', [original_shipment_id]);
    if (!shipR.rows.length) throw new Error('Original shipment not found');
    const ship = shipR.rows[0];

    const seqR = await client.query(
      `SELECT 'RET'||TO_CHAR(NOW(),'YYMMDD')||LPAD(NEXTVAL('return_shipment_id_seq')::TEXT,6,'0') AS rid`);
    const return_id = seqR.rows[0].rid;

    // return_shipments uses: return_id, original_shipment_id, original_order_id,
    //   return_type, return_reason, customer_remarks, status, approval_status, requested_by, requested_at
    const result = await client.query(`
      INSERT INTO src_return_shipments
        (return_id, original_shipment_id, original_order_id,
         return_type, return_reason, customer_remarks,
         status, approval_status, requested_by, requested_at, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,'initiated','pending',$7,NOW(),NOW(),NOW()) RETURNING *`,
      [return_id, original_shipment_id, ship.order_id,
       return_type, return_reason || null, return_notes || null, req.user.id]);

    await addTracking(client, original_shipment_id, 'return_initiated',
      `Return requested: ${return_reason || 'No reason'}`, req.user.id);
    await client.query('COMMIT');

    // Email customer
    try {
      const r = await pool.query(
        `SELECT o.email, o.full_name, s.shipment_id, s.order_id
         FROM src_shipments s LEFT JOIN src_orders o ON s.order_id=o.id WHERE s.id=$1`,
        [original_shipment_id]);
      if (r.rows[0]?.email) {
        sendReturnInitiated(r.rows[0].email, r.rows[0].full_name,
          r.rows[0], return_id, return_reason).catch(() => {});
      }
    } catch {}

    res.status(201).json({ success: true, message: 'Return created', data: result.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

const updateReturnApproval = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { action, approval_notes } = req.body;
    if (!['approve', 'reject'].includes(action)) throw new Error('Invalid action');

    const approval_status = action === 'approve' ? 'approved' : 'rejected';
    const tsCol = action === 'approve' ? 'approved_at=NOW(),' : '';
    const rejCol = action === 'reject' ? `rejection_reason='${(approval_notes || '').replace(/'/g, "''")}'` : 'admin_notes=$3';
    const params = [approval_status, req.user.id, approval_notes || null, req.params.id];

    const r = await client.query(`
      UPDATE src_return_shipments SET
        approval_status=$1, approved_by=$2, ${tsCol} admin_notes=$3, updated_at=NOW()
      WHERE id=$4 RETURNING *`, params);

    if (!r.rows.length) throw new Error('Return not found');
    await client.query('COMMIT');

    if (action === 'approve') {
      try {
        const dr = await pool.query(
          `SELECT o.email, o.full_name, s.shipment_id, s.order_id, rs.return_id
           FROM src_return_shipments rs
           LEFT JOIN src_shipments s ON rs.original_shipment_id=s.id
           LEFT JOIN src_orders o ON s.order_id=o.id WHERE rs.id=$1`, [req.params.id]);
        const d = dr.rows[0];
        if (d?.email) sendReturnApproved(d.email, d.full_name, d, d.return_id).catch(() => {});
      } catch {}
    }

    res.json({ success: true, message: `Return ${action}d`, data: r.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

const receiveReturn = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { received_condition, qc_notes, refund_amount } = req.body;

    const curRes = await client.query(
      `SELECT rs.*, o.total AS order_total, o.subtotal AS order_subtotal, o.employee_discount_amount, o.employee_benefit_user_id
       FROM src_return_shipments rs
       LEFT JOIN src_orders o ON o.id = rs.original_order_id
       WHERE rs.id = $1 FOR UPDATE`,
      [req.params.id]
    );
    if (!curRes.rows.length) throw new Error('Return not found');
    const curRet = curRes.rows[0];
    if (curRet.status === 'received' || curRet.approval_status === 'received') {
      throw new Error('This return has already been marked received and processed (duplicate refund prevented).');
    }

    let safeRefundAmount = refund_amount != null && refund_amount !== '' ? Number(refund_amount) : Number(curRet.order_total || 0);
    if (curRet.original_order_id && curRet.order_total != null) {
      const priorRes = await client.query(
        `SELECT COALESCE(SUM(refund_amount), 0)::numeric AS prior_refunds
         FROM src_return_shipments WHERE original_order_id = $1 AND id <> $2 AND status = 'received'`,
        [curRet.original_order_id, curRet.id]
      );
      const maxRemaining = Math.max(0, Number(curRet.order_total) - Number(priorRes.rows[0]?.prior_refunds || 0));
      safeRefundAmount = Math.min(Math.max(0, safeRefundAmount), maxRemaining);
    }

    const r = await client.query(`
      UPDATE src_return_shipments SET
        status='received', actual_condition=$1, qc_notes=$2,
        refund_amount=$3, received_at=NOW(), received_by=$4,
        approval_status='received', updated_at=NOW()
      WHERE id=$5 RETURNING *`,
      [received_condition || null, qc_notes || null, safeRefundAmount, req.user.id, req.params.id]);

    if (curRet.original_order_id && curRet.employee_benefit_user_id && safeRefundAmount > 0) {
      const ordTotal = Math.max(1, Number(curRet.order_total || 1));
      const reversedDisc = Math.round((safeRefundAmount / ordTotal) * Number(curRet.employee_discount_amount || 0) * 100) / 100;
      const isFull = safeRefundAmount >= Number(curRet.order_total || 0) - 0.5;
      await client.query(
        `UPDATE src_employee_benefit_transactions SET
           refunded_amount = LEAST(final_payable_amount, refunded_amount + $1),
           refunded_discount_reversed = LEAST(discount_amount, refunded_discount_reversed + $2),
           status = CASE WHEN $3 THEN 'refunded' ELSE 'partially_refunded' END,
           updated_at = NOW()
         WHERE order_id = $4 AND status <> 'cancelled'`,
        [safeRefundAmount, reversedDisc, isFull, curRet.original_order_id]
      ).catch(() => {});
    }

    await client.query('COMMIT');
    res.json({ success: true, message: 'Return received', data: r.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: e.message });
  } finally { client.release(); }
};

const getRTOs = async (req, res) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const offset = (page - 1) * limit;
    const filters = ['1=1'];
    const params = [];
    let p = 1;
    // rto_shipments uses rto_status (not status)
    if (status) { filters.push(`rto.rto_status=$${p++}`); params.push(status); }
    params.push(limit, offset);

    const cnt = await pool.query(
      `SELECT COUNT(*) FROM src_rto_shipments rto WHERE ${filters.join(' AND ')}`,
      params.slice(0, p - 1));
    const total = parseInt(cnt.rows[0].count);

    const rows = await pool.query(`
      SELECT rto.*, s.shipment_id AS original_shipment_number, o.order_id,
        o.full_name AS customer_name, o.mobile AS customer_phone, cp.name AS courier_name
      FROM src_rto_shipments rto
      LEFT JOIN src_shipments s ON rto.shipment_id=s.id
      LEFT JOIN src_orders o ON s.order_id=o.id
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id=cp.id
      WHERE ${filters.join(' AND ')}
      ORDER BY rto.created_at DESC LIMIT $${p} OFFSET $${p+1}`, params);

    res.json({ success: true, data: {
      rtos: rows.rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) },
    }});
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const getStaff = async (req, res) => {
  try {
    const { role, warehouse_id } = req.query;
    const filters = [`u.role IN ('warehouse_manager','warehouse_staff','delivery_agent','shipment_manager','admin','packer','dispatcher','courier_operator')`];
    const params = [];
    let p = 1;
    if (role)         { filters.push(`u.role=$${p++}`);         params.push(role); }
    if (warehouse_id) { filters.push(`u.warehouse_id=$${p++}`); params.push(warehouse_id); }

    const r = await pool.query(`
      SELECT u.id, u.name, u.email, u.phone, u.role,
        u.employee_code, u.warehouse_id, u.is_banned,
        w.name AS warehouse_name
      FROM src_users u LEFT JOIN src_warehouses w ON u.warehouse_id=w.id
      WHERE ${filters.join(' AND ')} ORDER BY u.name`, params);

    res.json({ success: true, data: r.rows });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const createStaff = async (req, res) => {
  try {
    const { name, email, password, role, phone, warehouse_id, employee_code } = req.body;
    if (!name || !email) return res.status(400).json({ success: false, message: 'Name and email required' });

    const bcrypt = require('bcryptjs');
    const ex = await pool.query('SELECT id FROM src_users WHERE email=$1', [email]);
    if (ex.rows.length) return res.status(400).json({ success: false, message: 'Email already exists' });

    const hash = password ? await bcrypt.hash(password, 10) : null;
    const r = await pool.query(`
      INSERT INTO src_users (name, email, password, role, phone, warehouse_id, employee_code, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
      RETURNING id, name, email, role, phone, warehouse_id, employee_code`,
      [name, email, hash, role || 'warehouse_staff', phone || null,
       warehouse_id ? parseInt(warehouse_id) : null, employee_code || null]);

    res.status(201).json({ success: true, message: 'Staff created', data: r.rows[0] });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

const updateStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const allowed = ['name','phone','role','warehouse_id','employee_code','is_banned'];
    const sets = [], vals = [];
    let p = 1;
    for (const [k, v] of Object.entries(req.body)) {
      if (allowed.includes(k)) { sets.push(`${k}=$${p++}`); vals.push(v); }
    }
    if (req.body.password) {
      const bcrypt = require('bcryptjs');
      sets.push(`password=$${p++}`);
      vals.push(await bcrypt.hash(req.body.password, 10));
    }
    if (!sets.length) return res.status(400).json({ success: false, message: 'No valid fields' });
    vals.push(id);

    const r = await pool.query(
      `UPDATE src_users SET ${sets.join(',')} WHERE id=$${p}
       RETURNING id, name, email, role, phone, warehouse_id, is_banned`, vals);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Staff not found' });
    res.json({ success: true, message: 'Staff updated', data: r.rows[0] });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

module.exports = { getReturns, getReturnDetails, createReturn, updateReturnApproval, receiveReturn, getRTOs, getStaff, createStaff, updateStaff };

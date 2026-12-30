/**
 * Staff Call & Counter Assistance REST API
 * Mounted at /api/staff-calls
 */

'use strict';

const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');
const svc = require('../services/staffCallService');

const adminGuard = [auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager')];

function bizId(req) {
  return Number(req.tenant?.business_id || req.user?.business_id || req.headers['x-business-id'] || 1) || 1;
}

// Public iceServers config (100% free open-source STUN servers)
router.get('/ice-servers', (_req, res) => {
  res.json({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  });
});

// Employee ID Login (allows staff to sign into Android App using Employee Code e.g. SRCL-00101 OR email!)
router.post('/employee-login', async (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    const clean = String(identifier || '').trim();
    if (!clean || !password) return res.status(400).json({ message: 'Employee ID / Email and password are required' });

    const uRes = await pool.query(
      `SELECT id, name, email, phone, password_hash, role, business_id, store_id, employee_code, is_banned
       FROM src_users
       WHERE (UPPER(COALESCE(employee_code, '')) = UPPER($1) OR LOWER(email) = LOWER($1))
       LIMIT 1`,
      [clean]
    );
    if (!uRes.rows.length) return res.status(401).json({ message: 'Invalid Employee ID or email' });
    const u = uRes.rows[0];
    if (u.is_banned) return res.status(403).json({ message: 'Account is disabled' });
    const match = await bcrypt.compare(password, u.password_hash || '');
    if (!match) return res.status(401).json({ message: 'Invalid password' });

    let permissions = [];
    try {
      const pRes = await pool.query(
        `SELECT p.name FROM src_permissions p
         JOIN src_role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role = $1`,
        [u.role]
      );
      permissions = pRes.rows.map((r) => r.name);
    } catch {}

    const token = jwt.sign(
      { id: u.id, role: u.role, business_id: u.business_id || 1, email: u.email },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );
    res.json({
      token,
      user: {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        business_id: u.business_id || 1,
        employee_code: u.employee_code || `EMP-${String(u.id).padStart(4, '0')}`,
        isOwner: ['super_admin', 'admin', 'business_owner'].includes(u.role),
        permissions,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// List counters with assigned call-pickup staff
router.get('/counters', async (req, res) => {
  try {
    const counters = await svc.listCountersWithAssignments(bizId(req));
    res.json({ counters });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Counters assigned to the currently logged-in employee
router.get('/my-counters', auth, async (req, res) => {
  try {
    await svc.ensureSchema();
    const r = await pool.query(
      `SELECT counter_key, counter_label, store_id, is_primary, priority
       FROM src_counter_staff_assignments
       WHERE user_id = $1 AND is_active = TRUE
       ORDER BY is_primary DESC, priority ASC`,
      [req.user.id]
    );
    res.json({ counters: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Assign primary + backup staff to a counter
router.put('/counters/:counterKey/assign', ...adminGuard, async (req, res) => {
  try {
    const updated = await svc.assignStaffToCounter({
      businessId: bizId(req),
      counterKey: req.params.counterKey,
      counterLabel: req.body?.counter_label || req.params.counterKey,
      storeId: req.body?.store_id || null,
      staff: Array.isArray(req.body?.staff) ? req.body.staff : [],
    });
    res.json({ message: 'Counter staff assignment saved!', counter: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// List employees eligible for counter assignment
router.get('/staff-list', ...adminGuard, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = `is_banned = FALSE AND role IN ('super_admin','admin','business_owner','store_admin','store_manager','cashier','employee','warehouse_manager','accountant','staff')`;
    if (q) {
      params.push(`%${q}%`);
      where += ` AND (name ILIKE $1 OR email ILIKE $1 OR COALESCE(employee_code,'') ILIKE $1)`;
    }
    const r = await pool.query(
      `SELECT id, name, email, phone, role, COALESCE(employee_code, 'EMP-' || LPAD(id::text, 4, '0')) AS employee_code
       FROM src_users WHERE ${where} ORDER BY name ASC LIMIT 120`,
      params
    );
    res.json({ staff: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Customer initiates live staff call (from Customer Facing Display / POS)
router.post('/initiate', async (req, res) => {
  try {
    const call = await svc.initiateCall({
      businessId: bizId(req),
      counterKey: req.body?.counter_key || 'main-counter',
      counterLabel: req.body?.counter_label || 'Main Billing Counter',
      storeId: req.body?.store_id || null,
      customerName: req.body?.customer_name || 'Walk-in Guest',
      customerPhone: req.body?.customer_phone || '',
      cartSnapshot: req.body?.cart_snapshot || [],
      cartTotal: req.body?.cart_total || 0,
      paymentMethod: req.body?.payment_method || '',
      reason: req.body?.reason || 'Customer requested assistance',
    });
    res.status(201).json({ call });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Staff accepts call
router.post('/:callId/accept', auth, async (req, res) => {
  try {
    const call = await svc.acceptCall(req.params.callId, req.user);
    res.json({ call });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Staff declines call
router.post('/:callId/reject', auth, async (req, res) => {
  try {
    const call = await svc.rejectCall(req.params.callId, req.user);
    res.json({ call });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// End call (customer or staff)
router.post('/:callId/end', async (req, res) => {
  try {
    const call = await svc.endCall(req.params.callId, req.body?.reason || 'ended');
    res.json({ call });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Push live cart & customer activity update during active call
router.post('/:callId/activity', async (req, res) => {
  try {
    const call = await svc.updateLiveCallCart(req.params.callId, req.body || {});
    res.json({ call });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// List active & ringing calls (for POS, Admin & Android App)
router.get('/active', auth, async (req, res) => {
  try {
    await svc.ensureSchema();
    const biz = bizId(req);
    const r = await pool.query(
      `SELECT * FROM src_staff_call_logs
       WHERE business_id = $1 AND status IN ('ringing', 'accepted')
       ORDER BY started_at DESC LIMIT 30`,
      [biz]
    );
    const calls = [];
    for (const row of r.rows) {
      const act = await pool.query(
        `SELECT event_type, label, created_at FROM src_staff_call_activity WHERE call_id = $1 ORDER BY created_at DESC LIMIT 15`,
        [row.id]
      );
      calls.push(svc.serializeCall(row, act.rows));
    }
    res.json({ calls });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get single call details + live activity (public for Customer Display or auth for staff)
router.get('/:callId', async (req, res) => {
  try {
    await svc.ensureSchema();
    const r = await pool.query(`SELECT * FROM src_staff_call_logs WHERE id = $1 LIMIT 1`, [req.params.callId]);
    if (!r.rows.length) return res.status(404).json({ message: 'Call not found' });
    const act = await pool.query(
      `SELECT event_type, label, created_at FROM src_staff_call_activity WHERE call_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.params.callId]
    );
    res.json({ call: svc.serializeCall(r.rows[0], act.rows) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Call history & stats for Admin Panel
router.get('/admin/history', ...adminGuard, async (req, res) => {
  try {
    await svc.ensureSchema();
    const biz = bizId(req);
    const [logsRes, statsRes] = await Promise.all([
      pool.query(
        `SELECT * FROM src_staff_call_logs WHERE business_id = $1 ORDER BY started_at DESC LIMIT 100`,
        [biz]
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status IN ('accepted','ended'))::int AS answered,
           COUNT(*) FILTER (WHERE status = 'missed')::int AS missed,
           COALESCE(AVG(duration_sec) FILTER (WHERE duration_sec > 0), 0)::int AS avg_duration_sec
         FROM src_staff_call_logs WHERE business_id = $1 AND started_at >= CURRENT_DATE`,
        [biz]
      ),
    ]);
    res.json({
      stats: statsRes.rows[0] || { total: 0, answered: 0, missed: 0, avg_duration_sec: 0 },
      calls: logsRes.rows.map((r) => svc.serializeCall(r)),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;

/**
 * Staff Call & Counter Assistance Ecosystem — Backend Service
 * Shri Ram Clothings
 *
 * Manages:
 *  - Auto-provisioned PostgreSQL tables for per-counter staff assignment,
 *    call records, and live customer activity logs.
 *  - Real-time Socket.IO `/staff-calls` namespace for WebRTC P2P voice calls,
 *    instant ringing, live cart streaming, and customer activity updates.
 *  - Escalation & atomic call locking (only one staff member can answer a call).
 *  - Push / business-event notifications for the Android Admin & Staff App.
 */

'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const bizSvc = require('./businessEventService');

let _schemaReady = false;
let _schemaPromise = null;
let _ns = null;

// In-memory fast index of active/ringing calls for sub-ms signaling
const liveCalls = new Map();

function setNamespace(ns) {
  _ns = ns;
}

function getNamespace() {
  return _ns;
}

async function ensureSchema() {
  if (_schemaReady) return;
  if (_schemaPromise) return _schemaPromise;

  _schemaPromise = (async () => {
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS src_counter_staff_assignments (
          id SERIAL PRIMARY KEY,
          business_id INTEGER NOT NULL DEFAULT 1,
          counter_key VARCHAR(80) NOT NULL,
          counter_label VARCHAR(140) NOT NULL,
          store_id INTEGER,
          user_id INTEGER NOT NULL,
          staff_name VARCHAR(160),
          employee_code VARCHAR(60),
          role_label VARCHAR(80) DEFAULT 'Assistant',
          is_primary BOOLEAN NOT NULL DEFAULT FALSE,
          priority INTEGER NOT NULL DEFAULT 10,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (business_id, counter_key, user_id)
        );
        CREATE INDEX IF NOT EXISTS idx_counter_staff_lookup
          ON src_counter_staff_assignments(business_id, counter_key, is_active);
        CREATE INDEX IF NOT EXISTS idx_counter_staff_user
          ON src_counter_staff_assignments(user_id, is_active);
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_staff_call_logs (
          id VARCHAR(64) PRIMARY KEY,
          business_id INTEGER NOT NULL DEFAULT 1,
          counter_key VARCHAR(80) NOT NULL DEFAULT 'main-counter',
          counter_label VARCHAR(140) NOT NULL DEFAULT 'Main Billing Counter',
          store_id INTEGER,
          customer_name VARCHAR(160) DEFAULT 'Walk-in Guest',
          customer_phone_masked VARCHAR(40) DEFAULT '',
          cart_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
          cart_total NUMERIC(12,2) NOT NULL DEFAULT 0,
          item_count INTEGER NOT NULL DEFAULT 0,
          payment_method VARCHAR(40) DEFAULT '',
          reason VARCHAR(200) DEFAULT 'Customer requested assistance',
          status VARCHAR(24) NOT NULL DEFAULT 'ringing',
          assigned_staff_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          picked_by_user_id INTEGER,
          picked_by_name VARCHAR(160),
          picked_by_code VARCHAR(60),
          rejected_by_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          answered_at TIMESTAMPTZ,
          ended_at TIMESTAMPTZ,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_staff_calls_status
          ON src_staff_call_logs(business_id, status, started_at DESC);
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_staff_call_activity (
          id BIGSERIAL PRIMARY KEY,
          call_id VARCHAR(64) NOT NULL,
          event_type VARCHAR(60) NOT NULL,
          label VARCHAR(240) NOT NULL,
          meta JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_staff_call_activity_call
          ON src_staff_call_activity(call_id, created_at DESC);
      `);

      _schemaReady = true;
      console.log('✅ Staff Call & Counter Assignment schema initialized');
    } catch (err) {
      _schemaPromise = null;
      console.error('❌ Staff Call schema error:', err.message);
      throw err;
    } finally {
      client.release();
    }
  })();

  return _schemaPromise;
}

function normalizeCounterKey(raw) {
  const s = String(raw || 'main-counter')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return s || 'main-counter';
}

function maskPhone(phone = '') {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 6) return phone ? '••••••' : '';
  return `${digits.slice(0, 2)}••••${digits.slice(-4)}`;
}

async function getAssignedStaffForCounter(businessId, counterKey) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const key = normalizeCounterKey(counterKey);
  const res = await pool.query(
    `SELECT a.*, u.email, u.role, u.phone, COALESCE(u.employee_code, a.employee_code) AS resolved_code
     FROM src_counter_staff_assignments a
     LEFT JOIN src_users u ON u.id = a.user_id
     WHERE a.business_id = $1 AND a.counter_key = $2 AND a.is_active = TRUE
     ORDER BY a.is_primary DESC, a.priority ASC, a.id ASC`,
    [biz, key]
  );
  return res.rows;
}

async function listCountersWithAssignments(businessId = 1) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const map = new Map();

  // Seed from existing enterprise POS counters if table exists
  try {
    const posCounters = await pool.query(
      `SELECT id, code, name, store_id FROM src_pos_counters WHERE business_id = $1 ORDER BY id ASC`,
      [biz]
    );
    for (const c of posCounters.rows) {
      const key = normalizeCounterKey(c.code || `counter-${c.id}`);
      map.set(key, {
        counter_key: key,
        counter_label: c.name || c.code || `Counter ${c.id}`,
        store_id: c.store_id || null,
        assignments: [],
      });
    }
  } catch {}

  // Ensure default Main Billing Counter always exists
  if (!map.has('main-counter')) {
    map.set('main-counter', {
      counter_key: 'main-counter',
      counter_label: 'Main Billing Counter',
      store_id: null,
      assignments: [],
    });
  }

  const res = await pool.query(
    `SELECT a.*, u.name AS user_name, u.email, u.role, u.phone, COALESCE(u.employee_code, a.employee_code) AS resolved_code
     FROM src_counter_staff_assignments a
     LEFT JOIN src_users u ON u.id = a.user_id
     WHERE a.business_id = $1 AND a.is_active = TRUE
     ORDER BY a.counter_key, a.is_primary DESC, a.priority ASC`,
    [biz]
  );
  for (const row of res.rows) {
    if (!map.has(row.counter_key)) {
      map.set(row.counter_key, {
        counter_key: row.counter_key,
        counter_label: row.counter_label,
        store_id: row.store_id,
        assignments: [],
      });
    }
    map.get(row.counter_key).assignments.push({
      id: row.id,
      user_id: row.user_id,
      name: row.user_name || row.staff_name || 'Staff',
      email: row.email || '',
      role: row.role || row.role_label || 'staff',
      employee_code: row.resolved_code || `EMP-${String(row.user_id).padStart(4, '0')}`,
      is_primary: Boolean(row.is_primary),
      priority: Number(row.priority || 10),
    });
  }
  return Array.from(map.values());
}

async function assignStaffToCounter({ businessId = 1, counterKey, counterLabel, storeId = null, staff = [] }) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const key = normalizeCounterKey(counterKey);
  const label = String(counterLabel || key).trim().slice(0, 140);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `DELETE FROM src_counter_staff_assignments WHERE business_id = $1 AND counter_key = $2`,
      [biz, key]
    );
    for (let i = 0; i < staff.length; i++) {
      const s = staff[i];
      const userId = Number(s.user_id || s.id);
      if (!userId) continue;
      const uRes = await client.query(
        `SELECT id, name, role, employee_code FROM src_users WHERE id = $1 LIMIT 1`,
        [userId]
      );
      const u = uRes.rows[0];
      if (!u) continue;
      await client.query(
        `INSERT INTO src_counter_staff_assignments (
          business_id, counter_key, counter_label, store_id, user_id,
          staff_name, employee_code, role_label, is_primary, priority, is_active, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE,NOW())`,
        [
          biz, key, label, storeId || null, u.id,
          u.name, u.employee_code || `EMP-${String(u.id).padStart(4, '0')}`,
          u.role || 'staff', s.is_primary === true || i === 0,
          Number.isFinite(Number(s.priority)) ? Number(s.priority) : i + 1,
        ]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const counters = await listCountersWithAssignments(biz);
  return counters.find((c) => c.counter_key === key) || { counter_key: key, counter_label: label, assignments: [] };
}

function serializeCall(row, activities = null) {
  return {
    id: row.id,
    callId: row.id,
    businessId: Number(row.business_id || 1),
    counterKey: row.counter_key,
    counterLabel: row.counter_label,
    storeId: row.store_id,
    customerName: row.customer_name || 'Walk-in Guest',
    customerPhoneMasked: row.customer_phone_masked || '',
    cartSnapshot: Array.isArray(row.cart_snapshot) ? row.cart_snapshot : [],
    cartTotal: Number(row.cart_total || 0),
    itemCount: Number(row.item_count || 0),
    paymentMethod: row.payment_method || '',
    reason: row.reason || 'Customer requested assistance',
    status: row.status,
    assignedStaffIds: Array.isArray(row.assigned_staff_ids) ? row.assigned_staff_ids : [],
    pickedBy: row.picked_by_user_id ? {
      userId: row.picked_by_user_id,
      name: row.picked_by_name,
      employeeCode: row.picked_by_code,
    } : null,
    startedAt: row.started_at,
    answeredAt: row.answered_at,
    endedAt: row.ended_at,
    durationSec: Number(row.duration_sec || 0),
    activities: activities || undefined,
  };
}

function emitCallEvent(businessId, assignedStaffIds, callObj, eventName) {
  const ns = getNamespace();
  if (!ns) return;

  // Broadcast to customer call room
  ns.to(`call:${callObj.id}`).emit(eventName, callObj);

  // Target assigned staff directly first
  if (Array.isArray(assignedStaffIds) && assignedStaffIds.length > 0) {
    for (const sid of assignedStaffIds) {
      ns.to(`staff:${sid}`).emit(eventName, callObj);
    }
  }
  // Also broadcast to business room (for POS/Admin live monitor + fallback pickup)
  ns.to(`biz:${businessId || 1}`).emit(eventName, callObj);
}

async function initiateCall({
  businessId = 1,
  counterKey = 'main-counter',
  counterLabel = 'Main Billing Counter',
  storeId = null,
  customerName = 'Walk-in Guest',
  customerPhone = '',
  cartSnapshot = [],
  cartTotal = 0,
  paymentMethod = '',
  reason = 'Customer requested assistance',
}) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const key = normalizeCounterKey(counterKey);
  const label = String(counterLabel || 'Main Billing Counter').trim().slice(0, 140);
  const safeCart = Array.isArray(cartSnapshot)
    ? cartSnapshot.slice(0, 50).map((it) => ({
        title: String(it.title || it.name || 'Item').slice(0, 120),
        size: it.size || '',
        color: it.color || '',
        qty: Number(it.qty || it.quantity || 1),
        unit_price: Number(it.unit_price || it.price || 0),
        discount: Number(it.discount || 0),
        image_url: it.image_url || '',
      }))
    : [];
  const itemCount = safeCart.reduce((s, it) => s + Number(it.qty || 1), 0);

  const assigned = await getAssignedStaffForCounter(biz, key);
  const assignedIds = assigned.map((a) => Number(a.user_id));

  const callId = 'sc_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const maskedPhone = maskPhone(customerPhone);

  const res = await pool.query(
    `INSERT INTO src_staff_call_logs (
      id, business_id, counter_key, counter_label, store_id,
      customer_name, customer_phone_masked, cart_snapshot, cart_total, item_count,
      payment_method, reason, status, assigned_staff_ids
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,'ringing',$13::jsonb)
    RETURNING *`,
    [
      callId, biz, key, label, storeId || null,
      String(customerName || 'Walk-in Guest').slice(0, 120),
      maskedPhone, JSON.stringify(safeCart), Number(cartTotal || 0), itemCount,
      String(paymentMethod || '').slice(0, 40),
      String(reason || 'Customer requested assistance').slice(0, 200),
      JSON.stringify(assignedIds),
    ]
  );

  await pool.query(
    `INSERT INTO src_staff_call_activity (call_id, event_type, label, meta) VALUES ($1,'call_started',$2,$3::jsonb)`,
    [callId, `Call started from ${label} (${itemCount} item(s), ₹${Number(cartTotal || 0).toLocaleString('en-IN')})`, JSON.stringify({ paymentMethod })]
  );

  const callObj = serializeCall(res.rows[0], [{ event_type: 'call_started', label: `Requested staff at ${label}`, created_at: new Date().toISOString() }]);
  callObj.assignedStaff = assigned.map((a) => ({
    userId: a.user_id,
    name: a.staff_name || 'Staff',
    employeeCode: a.resolved_code || `EMP-${String(a.user_id).padStart(4, '0')}`,
    isPrimary: Boolean(a.is_primary),
  }));
  liveCalls.set(callId, callObj);

  // Instant Socket.IO ring to assigned staff + business POS/admin rooms
  emitCallEvent(biz, assignedIds, callObj, 'sc:call_incoming');

  // Record shared business event so Android App FCM / Polling rings even in background!
  bizSvc.recordBusinessEvent({
    idempotencyKey: `staff_call:${callId}`,
    eventType: 'staff.call.incoming',
    source: 'pos_cfd',
    title: `📞 Staff Call — ${label}`,
    message: `${customerName || 'Guest'} · ₹${Number(cartTotal || 0).toLocaleString('en-IN')} (${itemCount} item${itemCount === 1 ? '' : 's'})`,
    entityType: 'staff_call',
    entityId: callId,
    metadata: { callId, counterKey: key, counterLabel: label, cartTotal: Number(cartTotal || 0), itemCount, assignedStaffIds: assignedIds },
  }).catch(() => {});

  // Auto-mark missed after 60s if still ringing
  const t = setTimeout(async () => {
    try {
      const mRes = await pool.query(
        `UPDATE src_staff_call_logs SET status = 'missed', ended_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND status = 'ringing' RETURNING *`,
        [callId]
      );
      if (mRes.rows.length) {
        const missedObj = serializeCall(mRes.rows[0]);
        liveCalls.delete(callId);
        emitCallEvent(biz, assignedIds, missedObj, 'sc:call_ended');
      }
    } catch {}
  }, 60000);
  if (typeof t.unref === 'function') t.unref();

  return callObj;
}

async function acceptCall(callId, user) {
  await ensureSchema();
  let staffName = user.name || 'Staff';
  let staffCode = user.employee_code || '';
  if (!staffCode && user.id) {
    try {
      const uRes = await pool.query(`SELECT name, employee_code FROM src_users WHERE id = $1 LIMIT 1`, [user.id]);
      if (uRes.rows.length) {
        staffName = staffName || uRes.rows[0].name || 'Staff';
        staffCode = uRes.rows[0].employee_code || '';
      }
    } catch {}
  }
  staffCode = staffCode || `EMP-${String(user.id).padStart(4, '0')}`;
  const res = await pool.query(
    `UPDATE src_staff_call_logs
     SET status = 'accepted', picked_by_user_id = $1, picked_by_name = $2, picked_by_code = $3,
         answered_at = NOW(), updated_at = NOW()
     WHERE id = $4 AND status = 'ringing'
     RETURNING *`,
    [user.id, staffName, staffCode, callId]
  );
  if (!res.rows.length) {
    const check = await pool.query('SELECT * FROM src_staff_call_logs WHERE id = $1 LIMIT 1', [callId]);
    if (!check.rows.length) throw Object.assign(new Error('Call not found'), { status: 404 });
    throw Object.assign(new Error(`Call already ${check.rows[0].status}${check.rows[0].picked_by_name ? ` by ${check.rows[0].picked_by_name}` : ''}`), { status: 409 });
  }
  const row = res.rows[0];
  await pool.query(
    `INSERT INTO src_staff_call_activity (call_id, event_type, label) VALUES ($1,'call_accepted',$2)`,
    [callId, `${user.name} answered the call`]
  );
  const callObj = serializeCall(row);
  liveCalls.set(callId, callObj);
  emitCallEvent(row.business_id, row.assigned_staff_ids, callObj, 'sc:call_accepted');
  return callObj;
}

async function rejectCall(callId, user) {
  await ensureSchema();
  const res = await pool.query(
    `UPDATE src_staff_call_logs
     SET rejected_by_ids = rejected_by_ids || to_jsonb($1::int), updated_at = NOW()
     WHERE id = $2 AND status = 'ringing'
     RETURNING *`,
    [Number(user.id), callId]
  );
  if (!res.rows.length) return { ok: true };
  const row = res.rows[0];
  const callObj = serializeCall(row);
  emitCallEvent(row.business_id, row.assigned_staff_ids, { ...callObj, rejectedBy: user.name }, 'sc:call_rejected');
  return callObj;
}

async function endCall(callId, reason = 'ended') {
  await ensureSchema();
  const res = await pool.query(
    `UPDATE src_staff_call_logs
     SET status = CASE WHEN status = 'ringing' THEN 'missed' ELSE 'ended' END,
         ended_at = NOW(),
         duration_sec = CASE WHEN answered_at IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (NOW() - answered_at))::int) ELSE 0 END,
         updated_at = NOW()
     WHERE id = $1 AND status IN ('ringing', 'accepted')
     RETURNING *`,
    [callId]
  );
  if (!res.rows.length) return null;
  const row = res.rows[0];
  await pool.query(
    `INSERT INTO src_staff_call_activity (call_id, event_type, label) VALUES ($1,'call_ended',$2)`,
    [callId, `Call ended (${reason})`]
  ).catch(() => {});
  const callObj = serializeCall(row);
  liveCalls.delete(callId);
  emitCallEvent(row.business_id, row.assigned_staff_ids, { ...callObj, endReason: reason }, 'sc:call_ended');
  return callObj;
}

async function updateLiveCallCart(callId, { cartSnapshot, cartTotal, paymentMethod, activityLabel, eventType = 'cart_updated' }) {
  await ensureSchema();
  const safeCart = Array.isArray(cartSnapshot) ? cartSnapshot.slice(0, 50) : null;
  const itemCount = safeCart ? safeCart.reduce((s, it) => s + Number(it.qty || it.quantity || 1), 0) : null;

  const res = await pool.query(
    `UPDATE src_staff_call_logs
     SET cart_snapshot = COALESCE($1::jsonb, cart_snapshot),
         cart_total = COALESCE($2, cart_total),
         item_count = COALESCE($3, item_count),
         payment_method = COALESCE($4, payment_method),
         updated_at = NOW()
     WHERE id = $5 RETURNING *`,
    [
      safeCart ? JSON.stringify(safeCart) : null,
      cartTotal !== undefined ? Number(cartTotal) : null,
      itemCount,
      paymentMethod || null,
      callId,
    ]
  );
  if (!res.rows.length) return null;
  if (activityLabel) {
    await pool.query(
      `INSERT INTO src_staff_call_activity (call_id, event_type, label) VALUES ($1,$2,$3)`,
      [callId, eventType, String(activityLabel).slice(0, 240)]
    ).catch(() => {});
  }
  const actRes = await pool.query(
    `SELECT event_type, label, created_at FROM src_staff_call_activity WHERE call_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [callId]
  );
  const callObj = serializeCall(res.rows[0], actRes.rows);
  liveCalls.set(callId, callObj);
  emitCallEvent(callObj.businessId, callObj.assignedStaffIds, callObj, 'sc:live_cart');
  return callObj;
}

/**
 * Registers the dedicated `/staff-calls` Socket.IO namespace for
 * ultra-fast Customer Display <-> Android App <-> POS signaling + WebRTC voice.
 */
function attachSocketNamespace(io) {
  const ns = io.of('/staff-calls');
  setNamespace(ns);

  ns.on('connection', (socket) => {
    // 1. Customer Display joins (counter-scoped, no staff JWT required)
    socket.on('sc:join_customer', ({ callId, counterKey } = {}) => {
      if (counterKey) socket.join(`counter:${normalizeCounterKey(counterKey)}`);
      if (callId) socket.join(`call:${callId}`);
      socket.emit('sc:joined', { role: 'customer', callId: callId || null });
    });

    // 2. Staff / Admin / POS authenticates with JWT and joins personal + business rooms
    socket.on('sc:join_staff', async ({ token } = {}) => {
      try {
        if (!token) return socket.emit('sc:auth_error', { message: 'Token required' });
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const uRes = await pool.query(
          `SELECT id, name, role, business_id, store_id, employee_code FROM src_users WHERE id = $1 AND is_banned = FALSE`,
          [payload.id]
        );
        if (!uRes.rows.length) return socket.emit('sc:auth_error', { message: 'User not found' });
        const u = uRes.rows[0];
        socket.staffUser = u;
        socket.join(`staff:${u.id}`);
        socket.join(`biz:${u.business_id || 1}`);
        socket.emit('sc:joined', { role: 'staff', userId: u.id, name: u.name, employeeCode: u.employee_code });
      } catch (err) {
        socket.emit('sc:auth_error', { message: 'Invalid token' });
      }
    });

    socket.on('sc:join_call', ({ callId } = {}) => {
      if (callId) socket.join(`call:${callId}`);
    });

    // 3. WebRTC Peer-to-Peer Voice Signaling (pure open-source STUN relay)
    socket.on('sc:webrtc_offer', (data = {}) => {
      if (!data.callId || !data.sdp) return;
      socket.to(`call:${data.callId}`).emit('sc:webrtc_offer', data);
    });
    socket.on('sc:webrtc_answer', (data = {}) => {
      if (!data.callId || !data.sdp) return;
      socket.to(`call:${data.callId}`).emit('sc:webrtc_answer', data);
    });
    socket.on('sc:webrtc_ice', (data = {}) => {
      if (!data.callId || !data.candidate) return;
      socket.to(`call:${data.callId}`).emit('sc:webrtc_ice', data);
    });

    // 3b. Internal one-way counter camera stream (kiosk webcam -> authorized staff/admin only)
    socket.on('sc:cam_request', (data = {}) => {
      if (!socket.staffUser || !data.counterKey || !data.streamId) return;
      const room = `counter:${normalizeCounterKey(data.counterKey)}`;
      socket.join(`cam:${data.streamId}`);
      ns.to(room).emit('sc:cam_request', {
        streamId: data.streamId,
        counterKey: normalizeCounterKey(data.counterKey),
        requestedBy: socket.staffUser.name || 'Staff',
      });
    });
    socket.on('sc:cam_offer', (data = {}) => {
      if (!data.streamId || !data.sdp) return;
      socket.join(`cam:${data.streamId}`);
      socket.to(`cam:${data.streamId}`).emit('sc:cam_offer', data);
    });
    socket.on('sc:cam_answer', (data = {}) => {
      if (!data.streamId || !data.sdp) return;
      socket.to(`cam:${data.streamId}`).emit('sc:cam_answer', data);
    });
    socket.on('sc:cam_ice', (data = {}) => {
      if (!data.streamId || !data.candidate) return;
      socket.to(`cam:${data.streamId}`).emit('sc:cam_ice', data);
    });
    socket.on('sc:cam_stop', (data = {}) => {
      if (!data.streamId) return;
      socket.to(`cam:${data.streamId}`).emit('sc:cam_stop', data);
    });

    // 4. Live Cart & Customer Activity Streaming from Display -> Employee Phone
    socket.on('sc:live_cart', async (data = {}) => {
      if (!data.callId) return;
      try {
        await updateLiveCallCart(data.callId, data);
      } catch {}
    });

    // 5. Quick accept / reject / end directly over socket for lowest latency
    socket.on('sc:accept', async ({ callId } = {}) => {
      if (!socket.staffUser || !callId) return;
      try {
        socket.join(`call:${callId}`);
        await acceptCall(callId, socket.staffUser);
      } catch (err) {
        socket.emit('sc:error', { message: err.message });
      }
    });
    socket.on('sc:reject', async ({ callId } = {}) => {
      if (!socket.staffUser || !callId) return;
      try { await rejectCall(callId, socket.staffUser); } catch {}
    });
    socket.on('sc:end', async ({ callId, reason } = {}) => {
      if (!callId) return;
      try { await endCall(callId, reason || 'peer_ended'); } catch {}
    });
  });

  console.log('✅ Socket.IO /staff-calls WebRTC voice namespace attached');
  return ns;
}

module.exports = {
  ensureSchema,
  attachSocketNamespace,
  normalizeCounterKey,
  getAssignedStaffForCounter,
  listCountersWithAssignments,
  assignStaffToCounter,
  initiateCall,
  acceptCall,
  rejectCall,
  endCall,
  updateLiveCallCart,
  serializeCall,
};

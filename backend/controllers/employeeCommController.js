'use strict';

const { pool } = require('../config/db');
const whatsappService = require('../services/whatsappService');
const empComm = require('../services/employeeNotificationService');

const getCommDashboard = async (req, res) => {
  try {
    await empComm.ensureEmployeeCommSchema();
    const channel = String(req.query.channel || '').trim();
    const status = String(req.query.status || '').trim();
    const eventType = String(req.query.event_type || '').trim();
    const search = String(req.query.search || '').trim();
    const employeeId = parseInt(req.query.employee_id, 10) || null;
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 60));

    const where = ['1=1'];
    const params = [];
    if (channel) { params.push(channel); where.push(`channel = $${params.length}`); }
    if (status) { params.push(status); where.push(`status = $${params.length}`); }
    if (eventType) { params.push(eventType); where.push(`event_type = $${params.length}`); }
    if (employeeId) { params.push(employeeId); where.push(`employee_id = $${params.length}`); }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      where.push(`(COALESCE(employee_name,'') ILIKE $${idx} OR COALESCE(employee_code,'') ILIKE $${idx} OR COALESCE(recipient,'') ILIKE $${idx} OR COALESCE(subject,'') ILIKE $${idx})`);
    }

    params.push(limit);
    const [statsRes, logsRes, noticesRes, expRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE channel = 'email' AND status = 'sent')::int AS emails_sent,
          COUNT(*) FILTER (WHERE channel = 'whatsapp' AND status = 'sent')::int AS wa_sent,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_count,
          COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped_count,
          COUNT(*)::int AS total_logs
        FROM src_employee_comm_logs
      `),
      pool.query(
        `SELECT * FROM src_employee_comm_logs
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT $${params.length}`,
        params
      ),
      pool.query(`
        SELECT n.*,
               (SELECT COUNT(*)::int FROM src_employee_notice_reads r WHERE r.notice_id = n.id) AS acknowledged_count
        FROM src_employee_notices n
        ORDER BY n.created_at DESC
        LIMIT 30
      `),
      pool.query(`
        SELECT COUNT(*)::int AS expiring_count
        FROM src_id_cards
        WHERE status = 'active' AND expiry_date IS NOT NULL
          AND expiry_date >= CURRENT_DATE AND expiry_date <= CURRENT_DATE + INTERVAL '30 days'
      `),
    ]);

    let waStatus = { connected: false, phoneNumber: null, instanceName: null };
    try {
      const defName = whatsappService.getSystemDefaultInstance?.() || whatsappService.getDefaultInstance?.();
      if (defName && whatsappService.instances?.get(defName)?.state === 'connected') {
        waStatus = {
          connected: true,
          instanceName: defName,
          phoneNumber: whatsappService.instances.get(defName).phoneNumber || null,
        };
      }
    } catch (_) {}

    return res.json({
      stats: {
        ...(statsRes.rows[0] || {}),
        notices_count: noticesRes.rows.length,
        expiring_cards_count: expRes.rows[0]?.expiring_count || 0,
      },
      whatsapp_status: waStatus,
      email_configured: Boolean(process.env.RESEND_API_KEY),
      logs: logsRes.rows,
      notices: noticesRes.rows,
    });
  } catch (err) {
    console.error('getCommDashboard error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const listNotices = async (_req, res) => {
  try {
    await empComm.ensureEmployeeCommSchema();
    const { rows } = await pool.query(`
      SELECT n.*,
             (SELECT COUNT(*)::int FROM src_employee_notice_reads r WHERE r.notice_id = n.id) AS acknowledged_count
      FROM src_employee_notices n
      ORDER BY n.created_at DESC
      LIMIT 60
    `);
    return res.json({ notices: rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const publishNotice = async (req, res) => {
  try {
    const b = req.body || {};
    if (!String(b.title || '').trim() || !String(b.body || '').trim()) {
      return res.status(400).json({ message: 'Notice title and message body are required' });
    }
    const result = await empComm.sendNoticeBroadcast({
      title: b.title,
      category: b.category || 'announcement',
      priority: b.priority || 'normal',
      body: b.body,
      targetScope: b.target_scope || 'all',
      targetValue: b.target_value || '',
      targetEmployeeIds: b.target_employee_ids || [],
      sendEmail: b.send_email !== false,
      sendWhatsapp: b.send_whatsapp !== false,
      actorId: req.user?.id || null,
      actorName: req.user?.name || req.user?.email || 'HR Administration',
    });
    return res.status(201).json(result);
  } catch (err) {
    console.error('publishNotice error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const sendDirectMessage = async (req, res) => {
  try {
    const b = req.body || {};
    const employeeIds = Array.isArray(b.employee_ids)
      ? b.employee_ids
      : b.employee_id
        ? [b.employee_id]
        : [];
    if (!employeeIds.length) {
      return res.status(400).json({ message: 'Select at least one employee recipient' });
    }
    if (!String(b.subject || '').trim() || !String(b.message || '').trim()) {
      return res.status(400).json({ message: 'Subject and message are required' });
    }

    const out = await empComm.sendDirectEmployeeMessage({
      employeeIds,
      subject: String(b.subject).trim(),
      message: String(b.message).trim(),
      sendEmail: b.send_email !== false,
      sendWhatsapp: b.send_whatsapp !== false,
      attachIdCard: Boolean(b.attach_id_card),
      actorId: req.user?.id || null,
      actorName: req.user?.name || req.user?.email || 'Shri Ram Clothings Admin',
    });
    return res.json(out);
  } catch (err) {
    console.error('sendDirectMessage error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const sendEmployeeIdCard = async (req, res) => {
  try {
    const b = req.body || {};
    const empId = parseInt(b.employee_id, 10) || null;
    let cardId = parseInt(b.card_id, 10) || null;

    if (!cardId && empId) {
      const cRes = await pool.query(
        `SELECT id FROM src_id_cards WHERE employee_id = $1 AND status <> 'replaced' ORDER BY (status = 'active') DESC, id DESC LIMIT 1`,
        [empId]
      );
      if (!cRes.rows.length) {
        return res.status(404).json({ message: 'No ID Card issued for this employee yet. Issue an ID card first.' });
      }
      cardId = cRes.rows[0].id;
    }
    if (!cardId) return res.status(400).json({ message: 'card_id or employee_id is required' });

    const result = await empComm.notifyIdCardEvent(cardId, {
      eventType: 'id_card_resend',
      attachPdf: b.attach_pdf !== false,
      reason: b.reason || null,
      actorId: req.user?.id || null,
    });
    return res.json({ sent: true, delivery: result });
  } catch (err) {
    return res.status(err.status || 500).json({ message: err.message });
  }
};

const sendMyIdCardToSelf = async (req, res) => {
  try {
    const cRes = await pool.query(
      `SELECT id FROM src_id_cards WHERE employee_id = $1 AND status = 'active' ORDER BY id DESC LIMIT 1`,
      [req.user.id]
    );
    if (!cRes.rows.length) {
      return res.status(404).json({ message: 'No active ID card found on your profile.' });
    }
    const result = await empComm.notifyIdCardEvent(cRes.rows[0].id, {
      eventType: 'id_card_resend',
      attachPdf: true,
      reason: 'Requested directly from Employee Portal',
      actorId: req.user.id,
    });
    return res.json({ sent: true, delivery: result });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const runExpiryReminders = async (req, res) => {
  try {
    const withinDays = parseInt(req.body?.within_days, 10) || 30;
    const out = await empComm.sendExpiringCardReminders({ withinDays, actorId: req.user?.id || null });
    return res.json(out);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const retryLogEntry = async (req, res) => {
  try {
    const out = await empComm.retryCommLog(req.params.logId, { actorId: req.user?.id || null });
    return res.json({ retried: true, delivery: out });
  } catch (err) {
    return res.status(err.status || 500).json({ message: err.message });
  }
};

const getMyNoticesAndPrefs = async (req, res) => {
  try {
    await empComm.ensureEmployeeCommSchema();
    const uRes = await pool.query(
      `SELECT u.id, u.department, COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name, u.role,
              COALESCE(u.emp_email_opt_in, TRUE) AS emp_email_opt_in,
              COALESCE(u.emp_whatsapp_opt_in, TRUE) AS emp_whatsapp_opt_in
       FROM src_users u LEFT JOIN src_stores s ON s.id = u.store_id
       WHERE u.id = $1 LIMIT 1`,
      [req.user.id]
    );
    const u = uRes.rows[0];
    if (!u) return res.status(404).json({ message: 'User not found' });

    const [noticesRes, logsRes] = await Promise.all([
      pool.query(
        `SELECT n.*, r.acknowledged_at
         FROM src_employee_notices n
         LEFT JOIN src_employee_notice_reads r ON r.notice_id = n.id AND r.employee_id = $1
         WHERE n.target_scope = 'all'
            OR (n.target_scope = 'department' AND LOWER(COALESCE(n.target_value,'')) = LOWER(COALESCE($2,'')))
            OR (n.target_scope = 'branch' AND LOWER(COALESCE(n.target_value,'')) = LOWER(COALESCE($3,'')))
            OR (n.target_scope = 'role' AND LOWER(COALESCE(n.target_value,'')) = LOWER($4))
            OR (n.target_scope = 'selected' AND $1 = ANY(n.target_employee_ids))
         ORDER BY n.created_at DESC
         LIMIT 25`,
        [u.id, u.department || '', u.branch_name || '', u.role || '']
      ),
      pool.query(
        `SELECT id, event_type, channel, recipient, subject, status, has_attachment, attachment_name, created_at
         FROM src_employee_comm_logs
         WHERE employee_id = $1
         ORDER BY created_at DESC
         LIMIT 20`,
        [u.id]
      ),
    ]);

    return res.json({
      preferences: {
        emp_email_opt_in: u.emp_email_opt_in,
        emp_whatsapp_opt_in: u.emp_whatsapp_opt_in,
      },
      notices: noticesRes.rows,
      recent_deliveries: logsRes.rows,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const acknowledgeNotice = async (req, res) => {
  try {
    await empComm.ensureEmployeeCommSchema();
    const noticeId = parseInt(req.params.noticeId, 10);
    if (!noticeId) return res.status(400).json({ message: 'Invalid notice ID' });
    await pool.query(
      `INSERT INTO src_employee_notice_reads (notice_id, employee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [noticeId, req.user.id]
    );
    return res.json({ acknowledged: true });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const updateMyCommPrefs = async (req, res) => {
  try {
    await empComm.ensureEmployeeCommSchema();
    const b = req.body || {};
    const upd = await pool.query(
      `UPDATE src_users SET
         emp_email_opt_in = COALESCE($1, emp_email_opt_in),
         emp_whatsapp_opt_in = COALESCE($2, emp_whatsapp_opt_in)
       WHERE id = $3
       RETURNING emp_email_opt_in, emp_whatsapp_opt_in`,
      [
        b.emp_email_opt_in !== undefined ? Boolean(b.emp_email_opt_in) : null,
        b.emp_whatsapp_opt_in !== undefined ? Boolean(b.emp_whatsapp_opt_in) : null,
        req.user.id,
      ]
    );
    return res.json({ preferences: upd.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

module.exports = {
  getCommDashboard,
  listNotices,
  publishNotice,
  sendDirectMessage,
  sendEmployeeIdCard,
  sendMyIdCardToSelf,
  runExpiryReminders,
  retryLogEntry,
  getMyNoticesAndPrefs,
  acknowledgeNotice,
  updateMyCommPrefs,
};

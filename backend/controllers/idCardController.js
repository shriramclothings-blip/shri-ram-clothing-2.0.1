'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const PDFDocument = require('pdfkit');
const XLSX = require('xlsx');
const { pool } = require('../config/db');
const {
  generateSecureQrToken,
  buildVerifyUrl,
  generateVerificationRef,
  normalizePhoneDigits,
  extractLookupCandidates,
  evaluateCardState,
  generateCardsPdfBuffer,
  generateCardPngBuffer,
  writeIdCardAudit,
} = require('../services/IdCardService');
const empComm = require('../services/employeeNotificationService');

const hasPermission = (user, perm) => {
  if (!user) return false;
  if (user.role === 'super_admin' || user.role === 'admin') return true;
  if (user.role === 'business_owner' && String(perm).startsWith('erp.')) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
};

const getActorName = (req) => req.user?.name || req.user?.email || 'System';
const getClientIp = (req) =>
  req.headers['cf-connecting-ip'] ||
  req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
  req.headers['x-real-ip'] ||
  req.socket?.remoteAddress ||
  null;

const EMPLOYEE_BASE_SELECT = `
  u.id, u.name, u.name AS full_name, u.email, u.phone, u.phone AS mobile,
  u.role, u.avatar_url, u.id_photo_url, COALESCE(u.id_photo_url, u.avatar_url) AS photo_url,
  u.business_id, u.store_id, s.name AS store_name,
  u.warehouse_id, w.name AS warehouse_name,
  u.employee_code, u.is_banned,
  u.date_of_birth, u.gender, u.blood_group, u.residential_address,
  COALESCE(u.company_name, 'SHRI RAM CLOTHINGS') AS company_name,
  u.department, u.designation, COALESCE(u.branch_name, s.name, w.name, 'Main Branch') AS branch_name,
  u.joining_date, u.employee_category, u.reporting_manager_id,
  mgr.name AS reporting_manager_name,
  COALESCE(u.employment_status, CASE WHEN u.is_banned THEN 'suspended' ELSE 'active' END) AS employment_status,
  u.emergency_contact, u.created_at
`;

const CARD_FULL_SELECT = `
  c.*,
  cat.name AS category_name, cat.slug AS category_slug, cat.code_prefix AS category_prefix, cat.badge_color AS category_badge_color,
  t.name AS template_name, t.orientation, t.width_mm, t.height_mm,
  t.logo_url AS template_logo_url, t.signature_url AS template_signature_url,
  t.front_background_url AS template_front_background_url, t.back_background_url AS template_back_background_url,
  t.design_json AS design,
  u.name AS full_name, u.email AS employee_email, u.phone AS employee_phone,
  u.employee_code, COALESCE(u.id_photo_url, u.avatar_url) AS photo_url,
  u.id_photo_url, u.avatar_url,
  COALESCE(u.company_name, 'SHRI RAM CLOTHINGS') AS company_name,
  u.department, u.designation, COALESCE(u.branch_name, s.name, w.name, 'Main Branch') AS branch_name,
  u.date_of_birth, u.gender, u.blood_group, u.residential_address, u.joining_date,
  u.employee_category, u.emergency_contact, u.is_banned AS employee_is_banned,
  COALESCE(u.employment_status, CASE WHEN u.is_banned THEN 'suspended' ELSE 'active' END) AS employment_status,
  s.name AS store_name, w.name AS warehouse_name,
  sett.default_signature_url, sett.default_logo_url
`;

const CARD_FULL_JOINS = `
  FROM src_id_cards c
  JOIN src_users u ON u.id = c.employee_id
  LEFT JOIN src_id_card_categories cat ON cat.id = c.category_id
  LEFT JOIN src_id_card_templates t ON t.id = c.template_id
  LEFT JOIN src_stores s ON s.id = COALESCE(c.store_id, u.store_id)
  LEFT JOIN src_warehouses w ON w.id = COALESCE(c.warehouse_id, u.warehouse_id)
  LEFT JOIN src_id_card_settings sett ON sett.id = 1
`;

async function getSettingsRow() {
  const res = await pool.query('SELECT * FROM src_id_card_settings WHERE id = 1');
  if (res.rows.length) return res.rows[0];
  return {
    id: 1,
    mandatory_fields: ['name', 'employee_code', 'phone', 'email', 'department', 'designation'],
    card_number_prefix: 'SRCL',
    employee_code_prefix: 'EMP',
    default_validity_months: 24,
    default_company_name: 'SHRI RAM CLOTHINGS',
    default_website_url: 'www.shriramclothings.in',
    default_tagline: 'Fashion • Style • Trust',
    default_back_policy:
      'This card is valid only for Shri Ram Clothings.\nMisuse of this card is punishable under company policy.\nPlease return this card if found.',
    default_logo_url: '/logo-dark.png',
    require_approval: false,
  };
}

async function generateNextEmployeeCode(client, prefix = 'EMP') {
  const cleanPrefix = String(prefix || 'EMP').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'EMP';
  const res = await client.query(
    `SELECT employee_code FROM src_users WHERE employee_code ~ $1 ORDER BY id DESC LIMIT 50`,
    [`^${cleanPrefix}-[0-9]+$`]
  );
  let maxNum = 0;
  for (const r of res.rows) {
    const m = String(r.employee_code || '').match(/-([0-9]+)$/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM src_users WHERE role <> 'user'`);
  const next = Math.max(maxNum + 1, Number(countRes.rows[0]?.cnt || 0) + 1);
  return `${cleanPrefix}-${String(next).padStart(5, '0')}`;
}

async function generateNextCardNumber(client, prefix = 'SRCL') {
  const cleanPrefix = String(prefix || 'SRCL').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SRCL';
  const res = await client.query(
    `SELECT card_number FROM src_id_cards WHERE card_number ~ $1 ORDER BY id DESC LIMIT 50`,
    [`^${cleanPrefix}-[0-9]+$`]
  );
  let maxNum = 0;
  for (const r of res.rows) {
    const m = String(r.card_number || '').match(/-([0-9]+)$/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  const seqRes = await client.query(`SELECT COALESCE(MAX(id), 0)::int AS max_id FROM src_id_cards`);
  let candidate = Math.max(maxNum + 1, Number(seqRes.rows[0]?.max_id || 0) + 1);
  while (true) {
    const code = `${cleanPrefix}-${String(candidate).padStart(5, '0')}`;
    const exists = await client.query(
      'SELECT 1 FROM src_id_cards WHERE UPPER(card_number) = UPPER($1) OR UPPER(barcode_value) = UPPER($1)',
      [code]
    );
    if (!exists.rows.length) return code;
    candidate += 1;
  }
}

async function findDuplicateEmployees(client, { email, phone, employee_code, excludeId = null }) {
  const conditions = [];
  const params = [];

  if (email && String(email).trim()) {
    params.push(String(email).trim().toLowerCase());
    conditions.push(`LOWER(TRIM(email)) = $${params.length}`);
  }
  const normPhone = normalizePhoneDigits(phone);
  if (normPhone && normPhone.length >= 8) {
    params.push(normPhone);
    conditions.push(`RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $${params.length}`);
  }
  if (employee_code && String(employee_code).trim()) {
    params.push(String(employee_code).trim().toUpperCase());
    conditions.push(`UPPER(TRIM(COALESCE(employee_code, ''))) = $${params.length}`);
  }

  if (!conditions.length) return [];

  let sql = `SELECT id, name, email, phone, employee_code, department, designation, branch_name, role
             FROM src_users WHERE (${conditions.join(' OR ')})`;
  if (excludeId) {
    params.push(Number(excludeId));
    sql += ` AND id <> $${params.length}`;
  }
  sql += ' LIMIT 5';
  const res = await client.query(sql, params);
  return res.rows;
}

function buildPublicVerificationPayload(card, evalState, isAuthenticated, canViewSensitive, verificationRef, timestamp) {
  const baseEmployee = {
    id: card.employee_id,
    full_name: card.full_name,
    employee_code: card.employee_code || `EMP-${String(card.employee_id).padStart(5, '0')}`,
    designation: card.designation || card.category_name || 'Staff',
    department: card.department || 'Operations',
    company_name: card.company_name || 'SHRI RAM CLOTHINGS',
    branch_name: card.branch_name || card.store_name || 'Main Branch',
    photo_url: card.photo_url || null,
  };

  if (isAuthenticated) {
    baseEmployee.employment_status = card.employment_status;
    baseEmployee.joining_date = card.joining_date || null;
    baseEmployee.employee_category = card.employee_category || card.category_name || null;
    baseEmployee.store_name = card.store_name || null;
    baseEmployee.warehouse_name = card.warehouse_name || null;
  }

  if (canViewSensitive) {
    baseEmployee.email = card.employee_email || null;
    baseEmployee.phone = card.employee_phone || null;
    baseEmployee.date_of_birth = card.date_of_birth || null;
    baseEmployee.gender = card.gender || null;
    baseEmployee.blood_group = card.blood_group || null;
    baseEmployee.residential_address = card.residential_address || null;
    baseEmployee.emergency_contact = card.emergency_contact || null;
  }

  return {
    found: true,
    valid: evalState.valid,
    verification_result: evalState.result,
    indicator_color: evalState.indicatorColor, // GREEN | ORANGE | RED
    status_label: evalState.label,
    message: evalState.message,
    verification_ref: verificationRef,
    verified_at: timestamp,
    sensitive_fields_included: Boolean(canViewSensitive),
    card: {
      id: card.id,
      card_number: card.card_number,
      barcode_value: card.barcode_value,
      status: evalState.result === 'expired' ? 'expired' : card.status,
      raw_status: card.status,
      status_reason: card.status_reason || null,
      category_name: card.category_name || 'Employee ID',
      category_badge_color: card.category_badge_color || '#112239',
      issue_date: card.issue_date,
      expiry_date: card.expiry_date,
      qr_url: card.qr_token ? buildVerifyUrl(card.qr_token) : card.qr_url,
      replaced_by_card_id: card.replaced_by_card_id || null,
      replaces_card_id: card.replaces_card_id || null,
    },
    employee: baseEmployee,
  };
}

// =============================================================================
// 1. EMPLOYEES (Central src_users with HR extensions + duplicate prevention)
// =============================================================================

const listEmployees = async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const department = String(req.query.department || '').trim();
    const branch = String(req.query.branch || '').trim();
    const status = String(req.query.employment_status || '').trim();
    const roleFilter = String(req.query.role || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const conditions = ["u.role NOT IN ('user', 'seller')"];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(
        u.name ILIKE $${idx} OR u.email ILIKE $${idx} OR u.phone ILIKE $${idx}
        OR COALESCE(u.employee_code, '') ILIKE $${idx}
        OR COALESCE(u.department, '') ILIKE $${idx}
        OR COALESCE(u.designation, '') ILIKE $${idx}
        OR COALESCE(u.branch_name, '') ILIKE $${idx}
      )`);
    }
    if (department) {
      params.push(department);
      conditions.push(`LOWER(COALESCE(u.department, '')) = LOWER($${params.length})`);
    }
    if (branch) {
      params.push(branch);
      conditions.push(`LOWER(COALESCE(u.branch_name, s.name, '')) = LOWER($${params.length})`);
    }
    if (status) {
      params.push(status);
      conditions.push(`LOWER(COALESCE(u.employment_status, 'active')) = LOWER($${params.length})`);
    }
    if (roleFilter) {
      params.push(roleFilter);
      conditions.push(`u.role = $${params.length}`);
    }

    const where = conditions.join(' AND ');
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM src_users u LEFT JOIN src_stores s ON s.id = u.store_id WHERE ${where}`,
      params
    );

    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    const rowsRes = await pool.query(
      `SELECT ${EMPLOYEE_BASE_SELECT},
              lc.id AS active_card_id, lc.card_number AS active_card_number,
              lc.status AS active_card_status, lc.expiry_date AS active_card_expiry,
              lc.qr_token AS active_card_qr_token, lc.qr_url AS active_card_qr_url, lc.barcode_value AS active_card_barcode,
              COALESCE(cc.card_count, 0)::int AS card_count
       FROM src_users u
       LEFT JOIN src_stores s ON s.id = u.store_id
       LEFT JOIN src_warehouses w ON w.id = u.warehouse_id
       LEFT JOIN src_users mgr ON mgr.id = u.reporting_manager_id
       LEFT JOIN LATERAL (
         SELECT id, card_number, status, expiry_date, qr_token, qr_url, barcode_value
         FROM src_id_cards c2
         WHERE c2.employee_id = u.id
         ORDER BY (c2.status = 'active') DESC, c2.created_at DESC
         LIMIT 1
       ) lc ON TRUE
       LEFT JOIN LATERAL (
         SELECT COUNT(*) AS card_count FROM src_id_cards c3 WHERE c3.employee_id = u.id
       ) cc ON TRUE
       WHERE ${where}
       ORDER BY u.created_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, limit, offset]
    );

    return res.json({
      employees: rowsRes.rows.map((r) => ({
        ...r,
        active_card_qr_url: r.active_card_qr_token ? buildVerifyUrl(r.active_card_qr_token) : r.active_card_qr_url,
      })),
      total: countRes.rows[0]?.total || 0,
      page,
      limit,
    });
  } catch (err) {
    console.error('listEmployees (v1) error:', err);
    return res.status(500).json({ message: err.message || 'Failed to fetch employees' });
  }
};

const checkDuplicate = async (req, res) => {
  try {
    const { email, phone, mobile, employee_code, exclude_id } = req.body || req.query;
    const matches = await findDuplicateEmployees(pool, {
      email,
      phone: phone || mobile,
      employee_code,
      excludeId: exclude_id,
    });
    return res.json({ duplicate: matches.length > 0, matches });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const getEmployeeById = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ message: 'Invalid employee ID' });

    const empRes = await pool.query(
      `SELECT ${EMPLOYEE_BASE_SELECT}
       FROM src_users u
       LEFT JOIN src_stores s ON s.id = u.store_id
       LEFT JOIN src_warehouses w ON w.id = u.warehouse_id
       LEFT JOIN src_users mgr ON mgr.id = u.reporting_manager_id
       WHERE u.id = $1`,
      [id]
    );
    if (!empRes.rows.length) return res.status(404).json({ message: 'Employee not found' });

    const [cardsRes, logsRes] = await Promise.all([
      pool.query(
        `SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.employee_id = $1 ORDER BY c.created_at DESC`,
        [id]
      ),
      pool.query(
        `SELECT vl.*, c.card_number
         FROM src_id_card_verification_logs vl
         LEFT JOIN src_id_cards c ON c.id = vl.card_id
         WHERE vl.employee_id = $1
         ORDER BY vl.verified_at DESC LIMIT 25`,
        [id]
      ),
    ]);

    return res.json({
      employee: empRes.rows[0],
      cards: cardsRes.rows.map((row) => ({
        ...row,
        qr_url: row.qr_token ? buildVerifyUrl(row.qr_token) : row.qr_url,
        computed_state: evaluateCardState(row),
      })),
      verification_logs: logsRes.rows,
    });
  } catch (err) {
    console.error('getEmployeeById error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const createEmployee = async (req, res) => {
  const b = req.body || {};
  const name = String(b.full_name || b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const phone = String(b.phone || b.mobile || '').trim();
  const sourcePlatform = String(b.source_platform || 'website_admin').trim();

  const settings = await getSettingsRow().catch(() => ({ mandatory_fields: ['name', 'email'] }));
  const mandatory = Array.isArray(settings.mandatory_fields) ? settings.mandatory_fields : [];

  if (!name) return res.status(400).json({ message: 'Full name is required' });
  if (!email) return res.status(400).json({ message: 'Email address is required' });

  const fieldChecks = {
    phone: phone,
    mobile: phone,
    department: b.department,
    designation: b.designation,
    branch_name: b.branch_name || b.store_id,
    date_of_birth: b.date_of_birth,
    gender: b.gender,
    blood_group: b.blood_group,
    residential_address: b.residential_address,
    joining_date: b.joining_date,
    id_photo_url: b.id_photo_url || b.photo_url || b.avatar_url,
  };
  for (const key of mandatory) {
    if (key in fieldChecks && !String(fieldChecks[key] || '').trim()) {
      return res.status(400).json({ message: `Required field missing per ID Card Policy: ${key.replace(/_/g, ' ')}` });
    }
  }

  const allowedRoles = new Set([
    'employee', 'cashier', 'store_manager', 'store_admin',
    'warehouse_manager', 'accountant', 'business_owner', 'admin',
  ]);
  const role = allowedRoles.has(b.role) ? b.role : 'employee';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const duplicates = await findDuplicateEmployees(client, {
      email,
      phone,
      employee_code: b.employee_code,
    });
    if (duplicates.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        duplicate: true,
        message: 'A matching employee record already exists in the centralized directory.',
        matches: duplicates,
      });
    }

    const empCode = b.employee_code && String(b.employee_code).trim()
      ? String(b.employee_code).trim().toUpperCase()
      : await generateNextEmployeeCode(client, settings.employee_code_prefix || 'EMP');

    const rawPassword = b.password && String(b.password).trim()
      ? String(b.password).trim()
      : crypto.randomBytes(6).toString('hex');
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const businessId = b.business_id || req.user?.business_id || 1;
    const photoUrl = b.id_photo_url || b.photo_url || b.avatar_url || null;

    const ins = await client.query(
      `INSERT INTO src_users (
        name, email, password, role, avatar_url, id_photo_url, phone,
        business_id, store_id, warehouse_id, employee_code, auth_provider,
        date_of_birth, gender, blood_group, residential_address,
        company_name, department, designation, branch_name,
        joining_date, employee_category, reporting_manager_id,
        employment_status, emergency_contact
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, 'local',
        $12, $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22,
        $23, $24
      ) RETURNING id`,
      [
        name,
        email,
        passwordHash,
        role,
        photoUrl,
        photoUrl,
        phone || null,
        businessId,
        b.store_id ? parseInt(b.store_id, 10) : null,
        b.warehouse_id ? parseInt(b.warehouse_id, 10) : null,
        empCode,
        b.date_of_birth || null,
        b.gender || null,
        b.blood_group || null,
        b.residential_address || null,
        b.company_name || settings.default_company_name || 'SHRI RAM CLOTHINGS',
        b.department || null,
        b.designation || null,
        b.branch_name || null,
        b.joining_date || null,
        b.employee_category || 'Employee ID',
        b.reporting_manager_id ? parseInt(b.reporting_manager_id, 10) : null,
        b.employment_status || 'active',
        b.emergency_contact || null,
      ]
    );

    const newId = ins.rows[0].id;
    await writeIdCardAudit(client, {
      entityType: 'employee',
      entityId: newId,
      action: 'register_employee',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      sourcePlatform,
      details: { name, email, employee_code: empCode, department: b.department, designation: b.designation },
    });

    await client.query('COMMIT');

    const fresh = await pool.query(
      `SELECT ${EMPLOYEE_BASE_SELECT}
       FROM src_users u
       LEFT JOIN src_stores s ON s.id = u.store_id
       LEFT JOIN src_warehouses w ON w.id = u.warehouse_id
       LEFT JOIN src_users mgr ON mgr.id = u.reporting_manager_id
       WHERE u.id = $1`,
      [newId]
    );
    empComm.notifyEmployeeOnboarded(fresh.rows[0], {
      tempPassword: rawPassword || null,
      actorId: req.user?.id || null,
    }).catch(() => {});

    return res.status(201).json({ employee: fresh.rows[0], message: 'Employee registered in centralized directory' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('createEmployee (v1) error:', err);
    if (err.code === '23505') {
      return res.status(409).json({ duplicate: true, message: 'Duplicate email or employee ID detected' });
    }
    return res.status(500).json({ message: err.message || 'Failed to create employee' });
  } finally {
    client.release();
  }
};

const updateEmployee = async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ message: 'Invalid employee ID' });

  const b = req.body || {};
  const sourcePlatform = String(b.source_platform || 'website_admin').trim();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existRes = await client.query('SELECT * FROM src_users WHERE id = $1', [id]);
    if (!existRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Employee not found' });
    }

    const email = b.email !== undefined ? String(b.email).trim().toLowerCase() : existRes.rows[0].email;
    const phone = (b.phone ?? b.mobile) !== undefined ? String(b.phone ?? b.mobile).trim() : existRes.rows[0].phone;
    const empCode = b.employee_code !== undefined ? String(b.employee_code).trim().toUpperCase() : existRes.rows[0].employee_code;

    const duplicates = await findDuplicateEmployees(client, {
      email,
      phone,
      employee_code: empCode,
      excludeId: id,
    });
    if (duplicates.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        duplicate: true,
        message: 'Email, phone, or employee code conflicts with another employee.',
        matches: duplicates,
      });
    }

    const photoUrl = b.id_photo_url ?? b.photo_url ?? b.avatar_url;
    const isBanned = b.employment_status === 'suspended' || b.employment_status === 'terminated' ? true : (b.employment_status === 'active' ? false : existRes.rows[0].is_banned);

    await client.query(
      `UPDATE src_users SET
        name = COALESCE($1, name),
        email = COALESCE($2, email),
        phone = COALESCE($3, phone),
        employee_code = COALESCE($4, employee_code),
        date_of_birth = COALESCE($5, date_of_birth),
        gender = COALESCE($6, gender),
        blood_group = COALESCE($7, blood_group),
        residential_address = COALESCE($8, residential_address),
        company_name = COALESCE($9, company_name),
        department = COALESCE($10, department),
        designation = COALESCE($11, designation),
        branch_name = COALESCE($12, branch_name),
        joining_date = COALESCE($13, joining_date),
        employee_category = COALESCE($14, employee_category),
        reporting_manager_id = COALESCE($15, reporting_manager_id),
        employment_status = COALESCE($16, employment_status),
        emergency_contact = COALESCE($17, emergency_contact),
        store_id = COALESCE($18, store_id),
        warehouse_id = COALESCE($19, warehouse_id),
        id_photo_url = CASE WHEN $23::boolean THEN NULL ELSE COALESCE($20, id_photo_url) END,
        avatar_url = CASE WHEN $23::boolean THEN NULL ELSE COALESCE($20, avatar_url) END,
        is_banned = $21
      WHERE id = $22`,
      [
        b.full_name || b.name || null,
        email || null,
        phone || null,
        empCode || null,
        b.date_of_birth || null,
        b.gender || null,
        b.blood_group || null,
        b.residential_address || null,
        b.company_name || null,
        b.department || null,
        b.designation || null,
        b.branch_name || null,
        b.joining_date || null,
        b.employee_category || null,
        b.reporting_manager_id ? parseInt(b.reporting_manager_id, 10) : null,
        b.employment_status || null,
        b.emergency_contact || null,
        b.store_id ? parseInt(b.store_id, 10) : null,
        b.warehouse_id ? parseInt(b.warehouse_id, 10) : null,
        photoUrl || null,
        isBanned,
        id,
        Boolean(b.remove_photo),
      ]
    );

    await writeIdCardAudit(client, {
      entityType: 'employee',
      entityId: id,
      action: 'update_employee',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      sourcePlatform,
      details: { updated_fields: Object.keys(b) },
    });

    await client.query('COMMIT');

    const fresh = await pool.query(
      `SELECT ${EMPLOYEE_BASE_SELECT}
       FROM src_users u
       LEFT JOIN src_stores s ON s.id = u.store_id
       LEFT JOIN src_warehouses w ON w.id = u.warehouse_id
       LEFT JOIN src_users mgr ON mgr.id = u.reporting_manager_id
       WHERE u.id = $1`,
      [id]
    );
    empComm.notifyProfileUpdated(fresh.rows[0], {
      changesSummary: Object.keys(b).filter((k) => b[k] !== undefined && b[k] !== '').map((k) => `${k.replace(/_/g, ' ')} updated`),
      actorId: req.user?.id || null,
    }).catch(() => {});

    return res.json({ employee: fresh.rows[0], message: 'Employee updated' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const uploadEmployeePhoto = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ message: 'Invalid employee ID' });
    const removeFlag = req.body?.remove_photo === true || req.body?.remove_photo === 'true';
    let photoUrl = req.body?.photo_url || null;

    if (req.file) {
      photoUrl = req.file.path || req.file.secure_url || `/uploads/${req.file.filename}`;
    }
    if (!photoUrl && !removeFlag) return res.status(400).json({ message: 'No photograph uploaded' });

    const upd = await pool.query(
      `UPDATE src_users SET id_photo_url = $1, avatar_url = $1 WHERE id = $2 RETURNING id, name, id_photo_url, avatar_url`,
      [removeFlag ? null : photoUrl, id]
    );
    if (!upd.rows.length) return res.status(404).json({ message: 'Employee not found' });

    await writeIdCardAudit(pool, {
      entityType: 'employee',
      entityId: id,
      action: removeFlag ? 'remove_employee_photo' : 'upload_employee_photo',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      sourcePlatform: req.body?.source_platform || 'website_admin',
      details: { photoUrl: removeFlag ? null : photoUrl },
    });

    empComm.notifyPhotoUpdated(upd.rows[0], {
      action: removeFlag ? 'removed' : 'updated',
      actorId: req.user?.id || null,
    }).catch(() => {});

    return res.json({ photo_url: removeFlag ? null : photoUrl, employee: upd.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const uploadAsset = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const url = req.file.path || req.file.secure_url || `/uploads/${req.file.filename}`;
    return res.json({ url, filename: req.file.filename || null });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// =============================================================================
// 2. DASHBOARD ANALYTICS, SETTINGS, CATEGORIES, TEMPLATES
// =============================================================================

const getDashboard = async (req, res) => {
  try {
    const [
      empCountRes,
      cardCountsRes,
      recentCardsRes,
      recentVerifsRes,
      failedVerifsRes,
      trendRes,
      byCategoryRes,
      byChannelRes,
      storesRes,
    ] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total_employees FROM src_users WHERE role NOT IN ('user', 'seller')`),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_cards,
          COUNT(*) FILTER (WHERE status = 'active' AND (expiry_date IS NULL OR expiry_date >= CURRENT_DATE))::int AS active_cards,
          COUNT(*) FILTER (WHERE status = 'expired' OR (status = 'active' AND expiry_date < CURRENT_DATE))::int AS expired_cards,
          COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended_cards,
          COUNT(*) FILTER (WHERE status = 'revoked')::int AS revoked_cards,
          COUNT(*) FILTER (WHERE status IN ('pending_approval', 'draft'))::int AS pending_cards,
          COUNT(*) FILTER (WHERE status = 'replaced')::int AS replaced_cards
        FROM src_id_cards
      `),
      pool.query(
        `SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} ORDER BY c.created_at DESC LIMIT 10`
      ),
      pool.query(
        `SELECT vl.*, c.card_number, u.name AS employee_name, u.employee_code, u.designation,
                COALESCE(u.id_photo_url, u.avatar_url) AS photo_url
         FROM src_id_card_verification_logs vl
         LEFT JOIN src_id_cards c ON c.id = vl.card_id
         LEFT JOIN src_users u ON u.id = vl.employee_id
         ORDER BY vl.verified_at DESC LIMIT 15`
      ),
      pool.query(
        `SELECT vl.*, c.card_number, u.name AS employee_name, u.employee_code
         FROM src_id_card_verification_logs vl
         LEFT JOIN src_id_cards c ON c.id = vl.card_id
         LEFT JOIN src_users u ON u.id = vl.employee_id
         WHERE vl.indicator_color IN ('RED', 'ORANGE')
         ORDER BY vl.verified_at DESC LIMIT 15`
      ),
      pool.query(`
        SELECT TO_CHAR(DATE(verified_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE indicator_color = 'GREEN')::int AS passed,
               COUNT(*) FILTER (WHERE indicator_color <> 'GREEN')::int AS flagged
        FROM src_id_card_verification_logs
        WHERE verified_at >= NOW() - INTERVAL '14 days'
        GROUP BY DATE(verified_at)
        ORDER BY DATE(verified_at) ASC
      `),
      pool.query(`
        SELECT COALESCE(cat.name, 'Uncategorized') AS category, COUNT(c.id)::int AS count
        FROM src_id_cards c
        LEFT JOIN src_id_card_categories cat ON cat.id = c.category_id
        GROUP BY cat.name
        ORDER BY count DESC
      `),
      pool.query(`
        SELECT source_channel, COUNT(*)::int AS count
        FROM src_id_cards
        GROUP BY source_channel
      `),
      pool.query(`SELECT id, name, address FROM src_stores ORDER BY name ASC`).catch(() => ({ rows: [] })),
    ]);

    return res.json({
      stats: {
        total_registered_employees: empCountRes.rows[0]?.total_employees || 0,
        ...(cardCountsRes.rows[0] || {}),
      },
      recent_cards: recentCardsRes.rows.map((r) => ({
        ...r,
        qr_url: r.qr_token ? buildVerifyUrl(r.qr_token) : r.qr_url,
        computed_state: evaluateCardState(r),
      })),
      recent_verifications: recentVerifsRes.rows,
      failed_verifications: failedVerifsRes.rows,
      verification_trend: trendRes.rows,
      by_category: byCategoryRes.rows,
      by_channel: byChannelRes.rows,
      stores: storesRes.rows,
    });
  } catch (err) {
    console.error('ID Card Dashboard error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const getSettings = async (_req, res) => {
  try {
    const settings = await getSettingsRow();
    return res.json({ settings });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const updateSettings = async (req, res) => {
  try {
    const b = req.body || {};
    const cur = await getSettingsRow();
    const upd = await pool.query(
      `INSERT INTO src_id_card_settings (
        id, mandatory_fields, card_number_prefix, employee_code_prefix,
        default_validity_months, default_company_name, default_website_url,
        default_tagline, default_back_policy, default_signature_url,
        default_logo_url, require_approval, updated_at
      ) VALUES (1, $1::jsonb, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
      ON CONFLICT (id) DO UPDATE SET
        mandatory_fields = EXCLUDED.mandatory_fields,
        card_number_prefix = EXCLUDED.card_number_prefix,
        employee_code_prefix = EXCLUDED.employee_code_prefix,
        default_validity_months = EXCLUDED.default_validity_months,
        default_company_name = EXCLUDED.default_company_name,
        default_website_url = EXCLUDED.default_website_url,
        default_tagline = EXCLUDED.default_tagline,
        default_back_policy = EXCLUDED.default_back_policy,
        default_signature_url = EXCLUDED.default_signature_url,
        default_logo_url = EXCLUDED.default_logo_url,
        require_approval = EXCLUDED.require_approval,
        updated_at = NOW()
      RETURNING *`,
      [
        JSON.stringify(Array.isArray(b.mandatory_fields) ? b.mandatory_fields : cur.mandatory_fields),
        b.card_number_prefix || cur.card_number_prefix || 'SRCL',
        b.employee_code_prefix || cur.employee_code_prefix || 'EMP',
        parseInt(b.default_validity_months ?? cur.default_validity_months, 10) || 24,
        b.default_company_name || cur.default_company_name || 'SHRI RAM CLOTHINGS',
        b.default_website_url || cur.default_website_url || 'www.shriramclothings.in',
        b.default_tagline || cur.default_tagline || 'Fashion • Style • Trust',
        b.default_back_policy ?? cur.default_back_policy,
        b.default_signature_url !== undefined ? b.default_signature_url : cur.default_signature_url,
        b.default_logo_url || cur.default_logo_url || '/logo-dark.png',
        b.require_approval !== undefined ? Boolean(b.require_approval) : Boolean(cur.require_approval),
      ]
    );
    await writeIdCardAudit(pool, {
      entityType: 'settings',
      entityId: 1,
      action: 'update_id_card_settings',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      details: b,
    });
    return res.json({ settings: upd.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const listCategories = async (_req, res) => {
  try {
    const resRows = await pool.query(
      `SELECT cat.*, COUNT(c.id)::int AS card_count
       FROM src_id_card_categories cat
       LEFT JOIN src_id_cards c ON c.category_id = cat.id
       GROUP BY cat.id
       ORDER BY cat.is_system DESC, cat.id ASC`
    );
    return res.json({ categories: resRows.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const createCategory = async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) return res.status(400).json({ message: 'Category name is required' });
    const slug = (b.slug || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const prefix = String(b.code_prefix || name.slice(0, 4)).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SRCL';

    const ins = await pool.query(
      `INSERT INTO src_id_card_categories
        (slug, name, code_prefix, badge_color, accent_color, description, default_validity_months, is_system, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, TRUE, $8)
       RETURNING *`,
      [
        slug,
        name,
        prefix,
        b.badge_color || '#112239',
        b.accent_color || '#E6D5BE',
        b.description || null,
        parseInt(b.default_validity_months, 10) || 24,
        req.user?.id || null,
      ]
    );
    await writeIdCardAudit(pool, {
      entityType: 'category',
      entityId: ins.rows[0].id,
      action: 'create_category',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      details: ins.rows[0],
    });
    return res.status(201).json({ category: ins.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'Category already exists' });
    return res.status(500).json({ message: err.message });
  }
};

const updateCategory = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    const upd = await pool.query(
      `UPDATE src_id_card_categories SET
        name = COALESCE($1, name),
        code_prefix = COALESCE($2, code_prefix),
        badge_color = COALESCE($3, badge_color),
        accent_color = COALESCE($4, accent_color),
        description = COALESCE($5, description),
        default_validity_months = COALESCE($6, default_validity_months),
        is_active = COALESCE($7, is_active),
        updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [
        b.name || null,
        b.code_prefix ? String(b.code_prefix).toUpperCase().replace(/[^A-Z0-9]/g, '') : null,
        b.badge_color || null,
        b.accent_color || null,
        b.description ?? null,
        b.default_validity_months ? parseInt(b.default_validity_months, 10) : null,
        b.is_active !== undefined ? Boolean(b.is_active) : null,
        id,
      ]
    );
    if (!upd.rows.length) return res.status(404).json({ message: 'Category not found' });
    return res.json({ category: upd.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const listTemplates = async (_req, res) => {
  try {
    const resRows = await pool.query(
      `SELECT t.*, cat.name AS category_name
       FROM src_id_card_templates t
       LEFT JOIN src_id_card_categories cat ON cat.id = t.category_id
       ORDER BY t.is_default DESC, t.id ASC`
    );
    return res.json({ templates: resRows.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const createTemplate = async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) return res.status(400).json({ message: 'Template name is required' });
    const orientation = b.orientation === 'landscape' ? 'landscape' : 'portrait';
    const widthMm = Number(b.width_mm) || (orientation === 'landscape' ? 85.60 : 53.98);
    const heightMm = Number(b.height_mm) || (orientation === 'landscape' ? 53.98 : 85.60);

    if (b.is_default) {
      await pool.query('UPDATE src_id_card_templates SET is_default = FALSE');
    }

    const ins = await pool.query(
      `INSERT INTO src_id_card_templates (
        name, category_id, orientation, width_mm, height_mm, is_default,
        logo_url, signature_url, front_background_url, back_background_url,
        design_json, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
      RETURNING *`,
      [
        name,
        b.category_id ? parseInt(b.category_id, 10) : null,
        orientation,
        widthMm,
        heightMm,
        Boolean(b.is_default),
        b.logo_url || '/logo-dark.png',
        b.signature_url || null,
        b.front_background_url || null,
        b.back_background_url || null,
        JSON.stringify(b.design_json || {}),
        req.user?.id || null,
      ]
    );
    await writeIdCardAudit(pool, {
      entityType: 'template',
      entityId: ins.rows[0].id,
      action: 'create_template',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      details: { name, orientation },
    });
    return res.status(201).json({ template: ins.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const updateTemplate = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    if (b.is_default) {
      await pool.query('UPDATE src_id_card_templates SET is_default = FALSE WHERE id <> $1', [id]);
    }
    const orientation = b.orientation ? (b.orientation === 'landscape' ? 'landscape' : 'portrait') : null;
    const upd = await pool.query(
      `UPDATE src_id_card_templates SET
        name = COALESCE($1, name),
        category_id = COALESCE($2, category_id),
        orientation = COALESCE($3, orientation),
        width_mm = COALESCE($4, width_mm),
        height_mm = COALESCE($5, height_mm),
        is_default = COALESCE($6, is_default),
        logo_url = COALESCE($7, logo_url),
        signature_url = COALESCE($8, signature_url),
        front_background_url = COALESCE($9, front_background_url),
        back_background_url = COALESCE($10, back_background_url),
        design_json = COALESCE($11::jsonb, design_json),
        updated_at = NOW()
       WHERE id = $12 RETURNING *`,
      [
        b.name || null,
        b.category_id ? parseInt(b.category_id, 10) : null,
        orientation,
        b.width_mm ? Number(b.width_mm) : null,
        b.height_mm ? Number(b.height_mm) : null,
        b.is_default !== undefined ? Boolean(b.is_default) : null,
        b.logo_url ?? null,
        b.signature_url ?? null,
        b.front_background_url ?? null,
        b.back_background_url ?? null,
        b.design_json ? JSON.stringify(b.design_json) : null,
        id,
      ]
    );
    if (!upd.rows.length) return res.status(404).json({ message: 'Template not found' });
    await writeIdCardAudit(pool, {
      entityType: 'template',
      entityId: id,
      action: 'update_template',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      details: { name: upd.rows[0].name },
    });
    return res.json({ template: upd.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const deleteTemplate = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const totalRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM src_id_card_templates');
    if (totalRes.rows[0].cnt <= 1) {
      return res.status(400).json({ message: 'Cannot delete the last ID card template' });
    }
    await pool.query('DELETE FROM src_id_card_templates WHERE id = $1', [id]);
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// =============================================================================
// 3. ID CARD GENERATION, LIFECYCLE, REPLACEMENT, RENEWAL & EXPORTS
// =============================================================================

async function createSingleCardInTx(client, params, reqUser) {
  const {
    employeeId,
    categoryId,
    templateId,
    issueDate,
    expiryDate,
    requestedStatus,
    sourcePlatform,
    customFields,
    replaceExisting,
    replacesCardId,
    statusReason,
  } = params;

  const empRes = await client.query('SELECT * FROM src_users WHERE id = $1', [employeeId]);
  if (!empRes.rows.length) {
    const e = new Error(`Employee #${employeeId} not found`);
    e.status = 404;
    throw e;
  }
  const emp = empRes.rows[0];
  const settings = await getSettingsRow();

  let cat = null;
  if (categoryId) {
    const cRes = await client.query('SELECT * FROM src_id_card_categories WHERE id = $1', [categoryId]);
    cat = cRes.rows[0] || null;
  } else {
    const cRes = await client.query('SELECT * FROM src_id_card_categories ORDER BY is_system DESC, id ASC LIMIT 1');
    cat = cRes.rows[0] || null;
  }

  let tpl = null;
  if (templateId) {
    const tRes = await client.query('SELECT * FROM src_id_card_templates WHERE id = $1', [templateId]);
    tpl = tRes.rows[0] || null;
  }
  if (!tpl) {
    const tRes = await client.query('SELECT * FROM src_id_card_templates ORDER BY is_default DESC, id ASC LIMIT 1');
    tpl = tRes.rows[0] || null;
  }

  const prefix = cat?.code_prefix || settings.card_number_prefix || 'SRCL';
  const cardNumber = await generateNextCardNumber(client, prefix);
  const barcodeValue = cardNumber;
  const qrToken = generateSecureQrToken();
  const qrUrl = buildVerifyUrl(qrToken);

  const effIssueDate = issueDate || new Date().toISOString().slice(0, 10);
  let effExpiryDate = expiryDate || null;
  if (!effExpiryDate) {
    const months = Number(cat?.default_validity_months || settings.default_validity_months || 24);
    const d = new Date(effIssueDate);
    d.setMonth(d.getMonth() + months);
    effExpiryDate = d.toISOString().slice(0, 10);
  }

  let status = requestedStatus || (settings.require_approval ? 'pending_approval' : 'active');
  if (!['draft', 'pending_approval', 'active'].includes(status)) status = 'active';
  if (status === 'active' && settings.require_approval && !hasPermission(reqUser, 'id_cards.approve_revoke')) {
    status = 'pending_approval';
  }

  const snapshot = {
    full_name: emp.name,
    employee_code: emp.employee_code,
    department: emp.department,
    designation: emp.designation,
    branch_name: emp.branch_name,
    company_name: emp.company_name || 'SHRI RAM CLOTHINGS',
  };

  if (replaceExisting && !replacesCardId) {
    await client.query(
      `UPDATE src_id_cards SET status = 'replaced', status_reason = 'Superseded by newly issued card', updated_at = NOW()
       WHERE employee_id = $1 AND status IN ('active', 'pending_approval', 'draft', 'suspended', 'expired')`,
      [employeeId]
    );
  }

  const ins = await client.query(
    `INSERT INTO src_id_cards (
      card_number, employee_id, category_id, template_id,
      business_id, store_id, warehouse_id,
      qr_token, qr_url, barcode_value, status,
      issue_date, expiry_date, source_channel,
      replaces_card_id, status_reason, approved_by, approved_at,
      custom_fields, snapshot_json, created_by
    ) VALUES (
      $1, $2, $3, $4,
      $5, $6, $7,
      $8, $9, $10, $11,
      $12, $13, $14,
      $15, $16, $17, $18,
      $19::jsonb, $20::jsonb, $21
    ) RETURNING id`,
    [
      cardNumber,
      employeeId,
      cat?.id || null,
      tpl?.id || null,
      emp.business_id || reqUser?.business_id || 1,
      emp.store_id || null,
      emp.warehouse_id || null,
      qrToken,
      qrUrl,
      barcodeValue,
      status,
      effIssueDate,
      effExpiryDate,
      sourcePlatform || 'website_admin',
      replacesCardId || null,
      statusReason || null,
      status === 'active' ? (reqUser?.id || null) : null,
      status === 'active' ? new Date() : null,
      JSON.stringify(customFields || {}),
      JSON.stringify(snapshot),
      reqUser?.id || null,
    ]
  );

  const newCardId = ins.rows[0].id;
  if (replacesCardId) {
    await client.query(
      `UPDATE src_id_cards SET status = 'replaced', replaced_by_card_id = $1, status_reason = COALESCE($2, 'Replaced by ' || $3), updated_at = NOW()
       WHERE id = $4`,
      [newCardId, statusReason || null, cardNumber, replacesCardId]
    );
  }

  await writeIdCardAudit(client, {
    entityType: 'id_card',
    entityId: newCardId,
    action: replacesCardId ? 'replace_id_card' : 'generate_id_card',
    actorId: reqUser?.id || null,
    actorName: reqUser?.name || reqUser?.email || 'System',
    sourcePlatform: sourcePlatform || 'website_admin',
    details: { card_number: cardNumber, employee_id: employeeId, status, replaces_card_id: replacesCardId || null },
  });

  return newCardId;
}

const createIdCards = async (req, res) => {
  const b = req.body || {};
  const empIds = Array.isArray(b.employee_ids)
    ? b.employee_ids.map((x) => parseInt(x, 10)).filter(Boolean)
    : b.employee_id
      ? [parseInt(b.employee_id, 10)]
      : [];

  if (!empIds.length) {
    return res.status(400).json({ message: 'Please select at least one employee' });
  }

  const sourcePlatform = String(b.source_platform || 'website_admin').trim();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const createdIds = [];
    for (const eid of empIds) {
      const id = await createSingleCardInTx(
        client,
        {
          employeeId: eid,
          categoryId: b.category_id ? parseInt(b.category_id, 10) : null,
          templateId: b.template_id ? parseInt(b.template_id, 10) : null,
          issueDate: b.issue_date || null,
          expiryDate: b.expiry_date || null,
          requestedStatus: b.status || null,
          sourcePlatform,
          customFields: b.custom_fields || {},
          replaceExisting: Boolean(b.replace_existing),
          statusReason: b.status_reason || null,
        },
        req.user
      );
      createdIds.push(id);
    }
    await client.query('COMMIT');

    const rowsRes = await pool.query(
      `SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = ANY($1::int[]) ORDER BY c.id DESC`,
      [createdIds]
    );
    const cards = rowsRes.rows.map((r) => ({
      ...r,
      qr_url: r.qr_token ? buildVerifyUrl(r.qr_token) : r.qr_url,
      computed_state: evaluateCardState(r),
    }));
    for (const c of cards) {
      empComm.notifyIdCardEvent(c.id, {
        eventType: 'id_card_issued',
        attachPdf: true,
        actorId: req.user?.id || null,
      }).catch(() => {});
    }
    return res.status(201).json({
      card: cards[0] || null,
      cards,
      count: cards.length,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('createIdCards error:', err);
    return res.status(err.status || 500).json({ message: err.message || 'Failed to generate ID cards' });
  } finally {
    client.release();
  }
};

const listIdCards = async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const categoryId = parseInt(req.query.category_id, 10) || null;
    const employeeId = parseInt(req.query.employee_id, 10) || null;
    const department = String(req.query.department || '').trim();
    const branch = String(req.query.branch || '').trim();
    const sourceChannel = String(req.query.source_channel || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const conditions = ['1=1'];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(
        c.card_number ILIKE $${idx}
        OR c.barcode_value ILIKE $${idx}
        OR u.name ILIKE $${idx}
        OR COALESCE(u.employee_code, '') ILIKE $${idx}
        OR COALESCE(u.department, '') ILIKE $${idx}
        OR COALESCE(u.designation, '') ILIKE $${idx}
        OR COALESCE(u.phone, '') ILIKE $${idx}
      )`);
    }
    if (status) {
      if (status === 'expired') {
        conditions.push(`(c.status = 'expired' OR (c.status = 'active' AND c.expiry_date < CURRENT_DATE))`);
      } else {
        params.push(status);
        conditions.push(`c.status = $${params.length}`);
      }
    }
    if (categoryId) {
      params.push(categoryId);
      conditions.push(`c.category_id = $${params.length}`);
    }
    if (employeeId) {
      params.push(employeeId);
      conditions.push(`c.employee_id = $${params.length}`);
    }
    if (department) {
      params.push(department);
      conditions.push(`LOWER(COALESCE(u.department, '')) = LOWER($${params.length})`);
    }
    if (branch) {
      params.push(branch);
      conditions.push(`LOWER(COALESCE(u.branch_name, s.name, '')) = LOWER($${params.length})`);
    }
    if (sourceChannel) {
      params.push(sourceChannel);
      conditions.push(`c.source_channel = $${params.length}`);
    }

    const where = conditions.join(' AND ');
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total ${CARD_FULL_JOINS} WHERE ${where}`, params);
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const rowsRes = await pool.query(
      `SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE ${where} ORDER BY c.created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, limit, offset]
    );

    return res.json({
      cards: rowsRes.rows.map((r) => ({
        ...r,
        qr_url: r.qr_token ? buildVerifyUrl(r.qr_token) : r.qr_url,
        computed_state: evaluateCardState(r),
      })),
      total: countRes.rows[0]?.total || 0,
      page,
      limit,
    });
  } catch (err) {
    console.error('listIdCards error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const getIdCardById = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ message: 'Invalid ID card ID' });
    const rowRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = $1`, [id]);
    if (!rowRes.rows.length) return res.status(404).json({ message: 'ID card not found' });
    const rawCard = rowRes.rows[0];
    const card = {
      ...rawCard,
      qr_url: rawCard.qr_token ? buildVerifyUrl(rawCard.qr_token) : rawCard.qr_url,
      computed_state: evaluateCardState(rawCard),
    };

    const [logsRes, auditsRes] = await Promise.all([
      pool.query('SELECT * FROM src_id_card_verification_logs WHERE card_id = $1 ORDER BY verified_at DESC LIMIT 30', [id]),
      pool.query("SELECT * FROM src_id_card_audit_logs WHERE entity_type = 'id_card' AND entity_id = $1 ORDER BY created_at DESC LIMIT 30", [id]),
    ]);

    return res.json({ card, verification_logs: logsRes.rows, audit_logs: auditsRes.rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const updateIdCardStatus = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { status, reason, source_platform } = req.body || {};
    const validStatuses = ['draft', 'pending_approval', 'active', 'suspended', 'expired', 'revoked'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: `Invalid status. Allowed: ${validStatuses.join(', ')}` });
    }

    const cur = await pool.query('SELECT * FROM src_id_cards WHERE id = $1', [id]);
    if (!cur.rows.length) return res.status(404).json({ message: 'ID card not found' });
    if (cur.rows[0].status === 'replaced' && status === 'active') {
      return res.status(400).json({ message: 'Replaced cards cannot be reactivated. Issue or renew the active replacement card instead.' });
    }

    const upd = await pool.query(
      `UPDATE src_id_cards SET
        status = $1::varchar,
        status_reason = COALESCE($2::text, status_reason),
        approved_by = CASE WHEN $1::varchar = 'active' THEN $3::int ELSE approved_by END,
        approved_at = CASE WHEN $1::varchar = 'active' THEN NOW() ELSE approved_at END,
        revoked_by = CASE WHEN $1::varchar = 'revoked' THEN $3::int ELSE revoked_by END,
        revoked_at = CASE WHEN $1::varchar = 'revoked' THEN NOW() ELSE revoked_at END,
        updated_at = NOW()
       WHERE id = $4::int RETURNING *`,
      [status, reason || null, req.user?.id || null, id]
    );

    await writeIdCardAudit(pool, {
      entityType: 'id_card',
      entityId: id,
      action: `status_${status}`,
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      sourcePlatform: source_platform || 'website_admin',
      details: { previous_status: cur.rows[0].status, new_status: status, reason: reason || null },
    });

    empComm.notifyIdCardEvent(id, {
      eventType: 'id_card_status_changed',
      reason: reason || null,
      attachPdf: status === 'active',
      actorId: req.user?.id || null,
    }).catch(() => {});

    return res.json({ card: upd.rows[0], computed_state: evaluateCardState({ ...cur.rows[0], ...upd.rows[0] }) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const replaceIdCard = async (req, res) => {
  const oldId = parseInt(req.params.id, 10);
  const b = req.body || {};
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const oldRes = await client.query('SELECT * FROM src_id_cards WHERE id = $1', [oldId]);
    if (!oldRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Original ID card not found' });
    }
    const oldCard = oldRes.rows[0];
    const newId = await createSingleCardInTx(
      client,
      {
        employeeId: oldCard.employee_id,
        categoryId: b.category_id ? parseInt(b.category_id, 10) : oldCard.category_id,
        templateId: b.template_id ? parseInt(b.template_id, 10) : oldCard.template_id,
        issueDate: b.issue_date || null,
        expiryDate: b.expiry_date || null,
        requestedStatus: b.status || 'active',
        sourcePlatform: b.source_platform || 'website_admin',
        customFields: b.custom_fields || oldCard.custom_fields,
        replacesCardId: oldId,
        statusReason: b.reason || 'Card replacement requested',
      },
      req.user
    );
    await client.query('COMMIT');

    const freshRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = $1`, [newId]);
    const freshCard = freshRes.rows[0];
    if (freshCard?.qr_token) freshCard.qr_url = buildVerifyUrl(freshCard.qr_token);
    empComm.notifyIdCardEvent(newId, {
      eventType: 'id_card_reissued',
      oldCardNumber: oldCard.card_number,
      reason: b.reason || 'Card replacement requested',
      attachPdf: true,
      actorId: req.user?.id || null,
    }).catch(() => {});
    return res.status(201).json({
      card: { ...freshCard, computed_state: evaluateCardState(freshCard) },
      replaced_card_id: oldId,
      message: 'Replacement card issued and previous card automatically invalidated.',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const renewIdCard = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const b = req.body || {};
    const curRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = $1`, [id]);
    if (!curRes.rows.length) return res.status(404).json({ message: 'ID card not found' });
    const cur = curRes.rows[0];
    if (cur.status === 'replaced' || cur.status === 'revoked') {
      return res.status(400).json({ message: `Cannot renew a ${cur.status} ID card. Issue a replacement card instead.` });
    }

    let newExpiry = b.expiry_date || null;
    if (!newExpiry) {
      const months = parseInt(b.extend_months, 10) || 24;
      const base = cur.expiry_date && new Date(cur.expiry_date) > new Date() ? new Date(cur.expiry_date) : new Date();
      base.setMonth(base.getMonth() + months);
      newExpiry = base.toISOString().slice(0, 10);
    }

    const upd = await pool.query(
      `UPDATE src_id_cards SET expiry_date = $1, status = 'active', status_reason = COALESCE($2, 'Card renewed'), updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [newExpiry, b.reason || null, id]
    );
    await writeIdCardAudit(pool, {
      entityType: 'id_card',
      entityId: id,
      action: 'renew_id_card',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      sourcePlatform: b.source_platform || 'website_admin',
      details: { previous_expiry: cur.expiry_date, new_expiry: newExpiry },
    });
    empComm.notifyIdCardEvent(id, {
      eventType: 'id_card_renewed',
      reason: b.reason || `Extended until ${newExpiry}`,
      attachPdf: true,
      actorId: req.user?.id || null,
    }).catch(() => {});
    return res.json({ card: { ...cur, ...upd.rows[0], qr_url: (upd.rows[0].qr_token || cur.qr_token) ? buildVerifyUrl(upd.rows[0].qr_token || cur.qr_token) : cur.qr_url, computed_state: evaluateCardState({ ...cur, ...upd.rows[0] }) } });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const exportCardPdf = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const mode = req.query.mode === 'sheet' ? 'sheet' : 'card';
    const rowRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = $1`, [id]);
    if (!rowRes.rows.length) return res.status(404).json({ message: 'ID card not found' });
    const card = rowRes.rows[0];

    const pdfBuf = await generateCardsPdfBuffer([card], { mode });
    await pool.query('UPDATE src_id_cards SET print_count = print_count + 1, last_printed_at = NOW() WHERE id = $1', [id]);
    await writeIdCardAudit(pool, {
      entityType: 'id_card',
      entityId: id,
      action: 'export_pdf',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      sourcePlatform: req.query.source_platform || 'website_admin',
      details: { mode },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${card.card_number}.pdf"`);
    return res.send(pdfBuf);
  } catch (err) {
    console.error('exportCardPdf error:', err);
    return res.status(500).json({ message: err.message || 'Failed to export ID card PDF' });
  }
};

const exportCardPng = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const side = ['front', 'back', 'both'].includes(req.query.side) ? req.query.side : 'both';
    const rowRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = $1`, [id]);
    if (!rowRes.rows.length) return res.status(404).json({ message: 'ID card not found' });
    const card = rowRes.rows[0];

    const pngBuf = await generateCardPngBuffer(card, side);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="${card.card_number}-${side}.png"`);
    return res.send(pngBuf);
  } catch (err) {
    console.error('exportCardPng error:', err);
    return res.status(500).json({ message: err.message || 'Failed to export ID card PNG' });
  }
};

const exportBulkPdf = async (req, res) => {
  try {
    const b = req.body || {};
    const cardIds = Array.isArray(b.card_ids) ? b.card_ids.map((x) => parseInt(x, 10)).filter(Boolean) : [];
    const mode = b.mode === 'card' ? 'card' : 'sheet';

    let rowsRes;
    if (cardIds.length) {
      rowsRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.id = ANY($1::int[]) ORDER BY c.id ASC`, [cardIds]);
    } else {
      rowsRes = await pool.query(`SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS} WHERE c.status = 'active' ORDER BY c.id DESC LIMIT 50`);
    }
    if (!rowsRes.rows.length) return res.status(404).json({ message: 'No matching ID cards for bulk export' });

    const pdfBuf = await generateCardsPdfBuffer(rowsRes.rows, { mode });
    await pool.query('UPDATE src_id_cards SET print_count = print_count + 1, last_printed_at = NOW() WHERE id = ANY($1::int[])', [
      rowsRes.rows.map((r) => r.id),
    ]);
    await writeIdCardAudit(pool, {
      entityType: 'id_card',
      action: 'bulk_export_pdf',
      actorId: req.user?.id || null,
      actorName: getActorName(req),
      details: { count: rowsRes.rows.length, mode },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="shri-ram-id-cards-bulk-${Date.now()}.pdf"`);
    return res.send(pdfBuf);
  } catch (err) {
    console.error('exportBulkPdf error:', err);
    return res.status(500).json({ message: err.message });
  }
};

// =============================================================================
// 4. AUTHORITATIVE VERIFICATION ENGINE + LOGGING + REPORTS
// =============================================================================

async function performAuthoritativeVerification({ rawInput, scanMethod, sourcePlatform, req }) {
  const candidates = extractLookupCandidates(rawInput);
  const verificationRef = generateVerificationRef();
  const timestamp = new Date().toISOString();

  if (!candidates.length) {
    return { status: 400, payload: { found: false, valid: false, message: 'Empty or invalid verification code' } };
  }
  const upperCandidates = candidates.map((c) => c.toUpperCase());

  const cardRes = await pool.query(
    `SELECT ${CARD_FULL_SELECT} ${CARD_FULL_JOINS}
     WHERE c.qr_token = ANY($1::text[])
        OR UPPER(c.barcode_value) = ANY($2::text[])
        OR UPPER(c.card_number) = ANY($2::text[])
     ORDER BY (c.status = 'active') DESC, c.id DESC
     LIMIT 1`,
    [candidates, upperCandidates]
  );

  const card = cardRes.rows[0] || null;
  const evalState = evaluateCardState(card);

  // Persist verification log
  try {
    await pool.query(
      `INSERT INTO src_id_card_verification_logs (
        verification_ref, card_id, employee_id, scanned_code,
        scan_method, source_platform, verification_result, indicator_color,
        verified_by_user_id, verified_by_name, ip_address, user_agent, device_info, verified_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
      [
        verificationRef,
        card?.id || null,
        card?.employee_id || null,
        String(rawInput).slice(0, 255),
        scanMethod || 'qr',
        sourcePlatform || 'website_public',
        evalState.result,
        evalState.indicatorColor,
        req.user?.id || null,
        req.user ? getActorName(req) : 'Public Scanner',
        getClientIp(req),
        req.headers['user-agent'] || null,
        req.body?.device_info || req.query?.device_info || null,
      ]
    );
  } catch (logErr) {
    console.warn('Verification log write warning:', logErr.message);
  }

  if (!card) {
    return {
      status: 200,
      payload: {
        found: false,
        valid: false,
        verification_result: 'not_found',
        indicator_color: 'RED',
        status_label: 'NOT FOUND / INVALID',
        message: evalState.message,
        verification_ref: verificationRef,
        verified_at: timestamp,
        scanned_code: String(rawInput),
      },
    };
  }

  const isAuthenticated = Boolean(req.user?.id);
  const canViewSensitive = isAuthenticated && hasPermission(req.user, 'id_cards.view_sensitive');
  return {
    status: 200,
    payload: buildPublicVerificationPayload(card, evalState, isAuthenticated, canViewSensitive, verificationRef, timestamp),
  };
}

const verifyByQr = async (req, res) => {
  try {
    const b = req.body || {};
    const rawInput = b.token || b.code || b.qr_url || b.qr_token || '';
    const out = await performAuthoritativeVerification({
      rawInput,
      scanMethod: 'qr',
      sourcePlatform: b.source_platform || 'android_app',
      req,
    });
    return res.status(out.status).json(out.payload);
  } catch (err) {
    console.error('verifyByQr error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const verifyByBarcode = async (req, res) => {
  try {
    const b = req.body || {};
    const rawInput = b.barcode || b.code || b.card_number || '';
    const out = await performAuthoritativeVerification({
      rawInput,
      scanMethod: 'barcode',
      sourcePlatform: b.source_platform || 'android_app',
      req,
    });
    return res.status(out.status).json(out.payload);
  } catch (err) {
    console.error('verifyByBarcode error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const verifyByTokenGet = async (req, res) => {
  try {
    const token = req.params.token || '';
    const out = await performAuthoritativeVerification({
      rawInput: token,
      scanMethod: 'web_link',
      sourcePlatform: req.user ? (req.query.source_platform || 'website_admin') : 'website_public',
      req,
    });
    return res.status(out.status).json(out.payload);
  } catch (err) {
    console.error('verifyByTokenGet error:', err);
    return res.status(500).json({ message: err.message });
  }
};

const listVerificationLogs = async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const result = String(req.query.result || '').trim();
    const color = String(req.query.indicator_color || '').trim().toUpperCase();
    const source = String(req.query.source_platform || '').trim();
    const department = String(req.query.department || '').trim();
    const dateFrom = String(req.query.date_from || '').trim();
    const dateTo = String(req.query.date_to || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const conditions = ['1=1'];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(
        vl.verification_ref ILIKE $${idx}
        OR vl.scanned_code ILIKE $${idx}
        OR COALESCE(c.card_number, '') ILIKE $${idx}
        OR COALESCE(u.name, '') ILIKE $${idx}
        OR COALESCE(u.employee_code, '') ILIKE $${idx}
      )`);
    }
    if (result) {
      params.push(result);
      conditions.push(`vl.verification_result = $${params.length}`);
    }
    if (['GREEN', 'ORANGE', 'RED'].includes(color)) {
      params.push(color);
      conditions.push(`vl.indicator_color = $${params.length}`);
    }
    if (source) {
      params.push(source);
      conditions.push(`vl.source_platform = $${params.length}`);
    }
    if (department) {
      params.push(department);
      conditions.push(`LOWER(COALESCE(u.department, '')) = LOWER($${params.length})`);
    }
    if (dateFrom) {
      params.push(dateFrom);
      conditions.push(`DATE(vl.verified_at) >= $${params.length}`);
    }
    if (dateTo) {
      params.push(dateTo);
      conditions.push(`DATE(vl.verified_at) <= $${params.length}`);
    }

    const where = conditions.join(' AND ');
    const baseJoins = `
      FROM src_id_card_verification_logs vl
      LEFT JOIN src_id_cards c ON c.id = vl.card_id
      LEFT JOIN src_users u ON u.id = vl.employee_id
    `;
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total ${baseJoins} WHERE ${where}`, params);
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const rowsRes = await pool.query(
      `SELECT vl.*, c.card_number, c.status AS current_card_status,
              u.name AS employee_name, u.employee_code, u.designation, u.department,
              COALESCE(u.branch_name, 'Main Branch') AS branch_name,
              COALESCE(u.id_photo_url, u.avatar_url) AS photo_url
       ${baseJoins}
       WHERE ${where}
       ORDER BY vl.verified_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, limit, offset]
    );

    return res.json({ logs: rowsRes.rows, total: countRes.rows[0]?.total || 0, page, limit });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const listAuditLogs = async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 60));
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const offset = (page - 1) * limit;
    const [countRes, rowsRes] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total FROM src_id_card_audit_logs'),
      pool.query('SELECT * FROM src_id_card_audit_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2', [limit, offset]),
    ]);
    return res.json({ logs: rowsRes.rows, total: countRes.rows[0]?.total || 0, page, limit });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const getReports = async (req, res) => {
  try {
    const format = String(req.query.format || 'json').toLowerCase();
    const dateFrom = String(req.query.date_from || '').trim();
    const dateTo = String(req.query.date_to || '').trim();
    const department = String(req.query.department || '').trim();
    const branch = String(req.query.branch || '').trim();
    const categoryId = parseInt(req.query.category_id, 10) || null;
    const status = String(req.query.status || '').trim();

    const cardConds = ['1=1'];
    const cardParams = [];
    if (dateFrom) {
      cardParams.push(dateFrom);
      cardConds.push(`c.issue_date >= $${cardParams.length}`);
    }
    if (dateTo) {
      cardParams.push(dateTo);
      cardConds.push(`c.issue_date <= $${cardParams.length}`);
    }
    if (department) {
      cardParams.push(department);
      cardConds.push(`LOWER(COALESCE(u.department, '')) = LOWER($${cardParams.length})`);
    }
    if (branch) {
      cardParams.push(branch);
      cardConds.push(`LOWER(COALESCE(u.branch_name, s.name, '')) = LOWER($${cardParams.length})`);
    }
    if (categoryId) {
      cardParams.push(categoryId);
      cardConds.push(`c.category_id = $${cardParams.length}`);
    }
    if (status) {
      cardParams.push(status);
      cardConds.push(`c.status = $${cardParams.length}`);
    }

    const cardsRes = await pool.query(
      `SELECT c.card_number, c.status, c.issue_date, c.expiry_date, c.source_channel, c.print_count,
              cat.name AS category_name,
              u.name AS full_name, u.employee_code, u.department, u.designation,
              COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name, u.phone, u.email
       FROM src_id_cards c
       JOIN src_users u ON u.id = c.employee_id
       LEFT JOIN src_id_card_categories cat ON cat.id = c.category_id
       LEFT JOIN src_stores s ON s.id = COALESCE(c.store_id, u.store_id)
       WHERE ${cardConds.join(' AND ')}
       ORDER BY c.created_at DESC LIMIT 1000`,
      cardParams
    );

    const verConds = ['1=1'];
    const verParams = [];
    if (dateFrom) {
      verParams.push(dateFrom);
      verConds.push(`DATE(vl.verified_at) >= $${verParams.length}`);
    }
    if (dateTo) {
      verParams.push(dateTo);
      verConds.push(`DATE(vl.verified_at) <= $${verParams.length}`);
    }
    if (department) {
      verParams.push(department);
      verConds.push(`LOWER(COALESCE(u.department, '')) = LOWER($${verParams.length})`);
    }
    if (branch) {
      verParams.push(branch);
      verConds.push(`LOWER(COALESCE(u.branch_name, '')) = LOWER($${verParams.length})`);
    }

    const verRes = await pool.query(
      `SELECT vl.verification_ref, vl.verified_at, vl.scan_method, vl.source_platform,
              vl.verification_result, vl.indicator_color, vl.verified_by_name,
              c.card_number, u.name AS employee_name, u.employee_code, u.department,
              COALESCE(u.branch_name, 'Main Branch') AS branch_name
       FROM src_id_card_verification_logs vl
       LEFT JOIN src_id_cards c ON c.id = vl.card_id
       LEFT JOIN src_users u ON u.id = vl.employee_id
       WHERE ${verConds.join(' AND ')}
       ORDER BY vl.verified_at DESC LIMIT 1000`,
      verParams
    );

    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const wsCards = XLSX.utils.json_to_sheet(cardsRes.rows);
      const wsVerifs = XLSX.utils.json_to_sheet(verRes.rows);
      XLSX.utils.book_append_sheet(wb, wsCards, 'ID Cards');
      XLSX.utils.book_append_sheet(wb, wsVerifs, 'Verification Activity');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="shri-ram-id-cards-report-${Date.now()}.xlsx"`);
      return res.send(buf);
    }

    if (format === 'pdf') {
      const pdfBuf = await new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', margin: 36 });
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.font('Helvetica-Bold').fontSize(16).fillColor('#112239').text('SHRI RAM CLOTHINGS — ID CARD & VERIFICATION REPORT');
        doc.font('Helvetica').fontSize(9).fillColor('#475569')
          .text(`Generated: ${new Date().toLocaleString('en-IN')} | Cards: ${cardsRes.rows.length} | Scans: ${verRes.rows.length}`);
        doc.moveDown(0.8);

        doc.font('Helvetica-Bold').fontSize(11).fillColor('#112239').text('Issued ID Cards Summary');
        doc.moveDown(0.3);
        cardsRes.rows.slice(0, 45).forEach((r) => {
          doc.font('Helvetica').fontSize(8.2).fillColor('#1E293B').text(
            `${r.card_number}  |  ${r.full_name} (${r.employee_code || '-'})  |  ${r.category_name || '-'}  |  ${r.department || '-'}  |  ${r.status.toUpperCase()}  |  Exp: ${r.expiry_date ? new Date(r.expiry_date).toLocaleDateString('en-GB') : '-'}`
          );
        });

        doc.addPage();
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#112239').text('Verification Activity Logs');
        doc.moveDown(0.3);
        verRes.rows.slice(0, 50).forEach((v) => {
          doc.font('Helvetica').fontSize(8).fillColor('#1E293B').text(
            `${v.verification_ref}  |  ${v.card_number || 'UNKNOWN'}  |  ${v.employee_name || '-'}  |  ${v.scan_method.toUpperCase()} (${v.source_platform})  |  ${v.verification_result.toUpperCase()} [${v.indicator_color}]  |  ${new Date(v.verified_at).toLocaleString('en-IN')}`
          );
        });

        doc.end();
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="shri-ram-id-cards-report-${Date.now()}.pdf"`);
      return res.send(pdfBuf);
    }

    return res.json({
      summary: {
        total_cards: cardsRes.rows.length,
        total_verifications: verRes.rows.length,
        passed_verifications: verRes.rows.filter((x) => x.indicator_color === 'GREEN').length,
        flagged_verifications: verRes.rows.filter((x) => x.indicator_color !== 'GREEN').length,
      },
      cards: cardsRes.rows,
      verifications: verRes.rows,
    });
  } catch (err) {
    console.error('getReports error:', err);
    return res.status(500).json({ message: err.message });
  }
};

module.exports = {
  listEmployees,
  checkDuplicate,
  getEmployeeById,
  createEmployee,
  updateEmployee,
  uploadEmployeePhoto,
  uploadAsset,
  getDashboard,
  getSettings,
  updateSettings,
  listCategories,
  createCategory,
  updateCategory,
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  createIdCards,
  listIdCards,
  getIdCardById,
  updateIdCardStatus,
  replaceIdCard,
  renewIdCard,
  exportCardPdf,
  exportCardPng,
  exportBulkPdf,
  verifyByQr,
  verifyByBarcode,
  verifyByTokenGet,
  listVerificationLogs,
  listAuditLogs,
  getReports,
  performAuthoritativeVerification,
};

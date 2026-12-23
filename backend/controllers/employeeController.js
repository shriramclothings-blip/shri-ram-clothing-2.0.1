'use strict';

const { pool, logAudit } = require('../config/db');
const bcrypt = require('bcryptjs');
const empComm = require('../services/employeeNotificationService');

const getScopedBusinessId = (req) => req.tenant?.business_id || req.user?.business_id || null;
const getScopedStoreId = (req) => {
  if (req.tenant?.store_id) return req.tenant.store_id;
  if (['cashier', 'store_manager', 'store_admin', 'employee'].includes(req.user?.role)) {
    return req.user?.store_id || null;
  }
  return null;
};
const getScopedWarehouseId = (req) => {
  if (req.tenant?.warehouse_id) return req.tenant.warehouse_id;
  if (req.user?.role === 'warehouse_manager') {
    return req.user?.warehouse_id || null;
  }
  return null;
};

const validateLocationForBusiness = async (businessId, store_id, warehouse_id) => {
  if (store_id !== undefined && store_id !== null) {
    const storeRes = await pool.query(
      'SELECT id FROM src_stores WHERE id = $1 AND business_id = $2',
      [store_id, businessId]
    );
    if (!storeRes.rows.length) {
      return { valid: false, message: 'Invalid store selected for this business' };
    }
  }
  if (warehouse_id !== undefined && warehouse_id !== null) {
    const warehouseRes = await pool.query(
      'SELECT id FROM src_warehouses WHERE id = $1 AND business_id = $2',
      [warehouse_id, businessId]
    );
    if (!warehouseRes.rows.length) {
      return { valid: false, message: 'Invalid warehouse selected for this business' };
    }
  }
  return { valid: true };
};

// Default permission names per role
const ROLE_PERMISSIONS = {
  cashier:           ['erp.manage_pos', 'erp.manage_orders'],
  store_manager:     ['erp.manage_inventory', 'erp.manage_orders', 'erp.view_reports'],
  warehouse_manager: ['erp.manage_warehouse', 'erp.manage_inventory'],
  accountant:        ['erp.view_reports', 'erp.manage_finance'],
  employee:          ['erp.view_dashboard'],
  store_admin:       [
    'erp.manage_pos', 'erp.manage_orders', 'erp.manage_inventory',
    'erp.manage_users', 'erp.view_reports', 'erp.manage_settings',
  ],
  // business_owner gets all erp.* — handled below via wildcard
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/erp/employees
// List employees scoped to business_id
// ─────────────────────────────────────────────────────────────────────────────
const listEmployees = async (req, res) => {
  try {
    const businessId = getScopedBusinessId(req);
    if (!businessId) return res.status(400).json({ message: 'Business context required' });

    const search   = (req.query.search || '').trim();
    const page     = Math.max(1, parseInt(req.query.page)  || 1);
    const limit    = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset   = (page - 1) * limit;
    const roleFilter = req.query.role || '';

    const params     = [businessId];
    const conditions = ["u.business_id = $1", "u.role NOT IN ('user', 'super_admin')"];
    const storeId     = getScopedStoreId(req);
    const warehouseId = getScopedWarehouseId(req);

    if (warehouseId) {
      params.push(warehouseId);
      conditions.push(`u.warehouse_id = $${params.length}`);
    } else if (storeId) {
      params.push(storeId);
      conditions.push(`u.store_id = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(u.name ILIKE $${idx} OR u.email ILIKE $${idx} OR u.phone ILIKE $${idx} OR u.employee_code ILIKE $${idx})`
      );
    }

    if (roleFilter) {
      params.push(roleFilter);
      conditions.push(`u.role = $${params.length}`);
    }

    const where = conditions.join(' AND ');

    const countResult = await pool.query(
      `SELECT COUNT(*) FROM src_users u WHERE ${where}`,
      params
    );
    const total = parseInt(countResult.rows[0].count);

    // Push limit and offset AFTER count query, capture their indices
    const limitIdx  = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(limit, offset);

    const dataResult = await pool.query(
      `SELECT
         u.id, u.name, u.name AS full_name, u.email, u.phone, u.role,
         u.employee_code, u.is_banned, u.created_at,
         u.avatar_url, u.id_photo_url, COALESCE(u.id_photo_url, u.avatar_url) AS photo_url,
         u.department, u.designation,
         COALESCE(u.branch_name, s.name, 'Main Branch') AS branch_name,
         u.employee_category, u.joining_date, u.date_of_birth, u.gender, u.blood_group,
         u.residential_address, u.emergency_contact, u.employment_status,
         COALESCE(u.employee_privilege_suspended, FALSE) AS employee_privilege_suspended,
         u.employee_privilege_discount_override,
         u.store_id,   s.name  AS store_name,
         u.warehouse_id, w.name AS warehouse_name,
         card.id AS active_card_id,
         card.card_number AS active_card_number,
         card.status AS active_card_status
       FROM src_users u
       LEFT JOIN src_stores     s ON s.id = u.store_id
       LEFT JOIN src_warehouses w ON w.id = u.warehouse_id
       LEFT JOIN LATERAL (
         SELECT id, card_number, status
         FROM src_id_cards
         WHERE employee_id = u.id AND status <> 'replaced'
         ORDER BY (status = 'active') DESC, id DESC
         LIMIT 1
       ) card ON TRUE
       WHERE ${where}
       ORDER BY u.created_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    return res.json({ employees: dataResult.rows, total, page, limit });
  } catch (err) {
    console.error('listEmployees error:', err.message);
    return res.status(500).json({ message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/erp/employees
// Create a new employee (transactional)
// ─────────────────────────────────────────────────────────────────────────────
const createEmployee = async (req, res) => {
  // super_admin can pass business_id explicitly in the request body
  const isSuperAdmin = req.user?.role === 'super_admin';
  const businessId = isSuperAdmin
    ? (req.body.business_id ? parseInt(req.body.business_id) : getScopedBusinessId(req))
    : getScopedBusinessId(req);

  if (!businessId) return res.status(400).json({ message: 'Business context required. Please select a business.' });

  const creatorStoreId = getScopedStoreId(req);
  const creatorWarehouseId = getScopedWarehouseId(req);
  let {
    name, email, phone, role, store_id, warehouse_id, employee_code, password,
    department, designation, branch_name, employee_category, joining_date,
    date_of_birth, gender, blood_group, residential_address, emergency_contact,
    employment_status, id_photo_url, avatar_url,
  } = req.body;

  if (creatorStoreId) {
    if (warehouse_id) return res.status(403).json({ message: 'Cannot assign warehouse employees from a store-level account' });
    if (store_id && Number(store_id) !== Number(creatorStoreId)) {
      return res.status(403).json({ message: 'Cannot assign employee to a different store' });
    }
    store_id = creatorStoreId;
  }

  if (creatorWarehouseId) {
    if (store_id) return res.status(403).json({ message: 'Cannot assign store employees from a warehouse-level account' });
    if (warehouse_id && Number(warehouse_id) !== Number(creatorWarehouseId)) {
      return res.status(403).json({ message: 'Cannot assign employee to a different warehouse' });
    }
    warehouse_id = creatorWarehouseId;
  }

  const validation = await validateLocationForBusiness(businessId, store_id, warehouse_id);
  if (!validation.valid) return res.status(400).json({ message: validation.message });

  if (!name || !name.trim()) return res.status(400).json({ message: 'Name is required' });
  if (!email || !email.trim()) return res.status(400).json({ message: 'Email is required' });
  if (!role || !role.trim()) return res.status(400).json({ message: 'Role is required' });

  // Generate random 8-char password if none provided
  const rawPassword = password && password.trim()
    ? password.trim()
    : Math.random().toString(36).slice(-8);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const hash = await bcrypt.hash(rawPassword, 10);

    // Check email uniqueness
    const existing = await client.query(
      'SELECT id FROM src_users WHERE email = $1',
      [email.trim().toLowerCase()]
    );
    if (existing.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    // Insert user
    const photoUrl = id_photo_url || avatar_url || null;
    const insertResult = await client.query(
      `INSERT INTO src_users
         (name, email, password, phone, role, business_id, store_id, warehouse_id, employee_code,
          avatar_url, id_photo_url, department, designation, branch_name, employee_category,
          joining_date, date_of_birth, gender, blood_group, residential_address, emergency_contact,
          employment_status, auth_provider)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, COALESCE($22, 'active'), 'local')
       RETURNING id, name, email, phone, role, business_id, store_id, warehouse_id, employee_code, avatar_url, id_photo_url, department, designation, branch_name, employment_status, is_banned, created_at`,
      [
        name.trim(),
        email.trim().toLowerCase(),
        hash,
        phone  || null,
        role,
        businessId,
        store_id     || null,
        warehouse_id || null,
        employee_code || null,
        photoUrl,
        photoUrl,
        department || null,
        designation || null,
        branch_name || null,
        employee_category || 'Employee ID',
        joining_date || null,
        date_of_birth || null,
        gender || null,
        blood_group || null,
        residential_address || null,
        emergency_contact || null,
        employment_status || 'active',
      ]
    );
    const newUser = insertResult.rows[0];

    // Seed default role permissions
    let permNames = ROLE_PERMISSIONS[role] || [];

    // business_owner gets all erp.* permissions
    if (role === 'business_owner') {
      const allErp = await client.query(
        `SELECT id FROM src_permissions WHERE name LIKE 'erp.%'`
      );
      for (const row of allErp.rows) {
        await client.query(
          `INSERT INTO src_role_permissions (role, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [role, row.id]
        );
      }
    } else {
      for (const permName of permNames) {
        const permRow = await client.query(
          'SELECT id FROM src_permissions WHERE name = $1',
          [permName]
        );
        if (permRow.rows.length) {
          await client.query(
            `INSERT INTO src_role_permissions (role, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [role, permRow.rows[0].id]
          );
        }
      }
    }

    await logAudit(client, {
      adminId:    req.user?.id,
      action:     'create_employee',
      targetType: 'user',
      targetId:   newUser.id,
      details:    JSON.stringify({ name: newUser.name, email: newUser.email, role }),
    });

    await client.query('COMMIT');

    // Dual-channel welcome (Email + WhatsApp) + offer letter email
    empComm.notifyEmployeeOnboarded(newUser, {
      tempPassword: rawPassword,
      actorId: req.user?.id || null,
    }).catch(() => {});

    let businessName = '';
    try {
      const bizRes = await pool.query('SELECT name FROM src_businesses WHERE id=$1', [businessId]);
      businessName = bizRes.rows[0]?.name || '';
    } catch (_) {}

    const today = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
    const { sendMail } = require('../services/mailService');
    const { employeeOfferLetter } = require('../services/emailTemplates');

    setTimeout(() => {
      sendMail(
        email.trim().toLowerCase(),
        `Shri Ram Clothings – Offer Letter & Appointment Confirmation`,
        employeeOfferLetter(name.trim(), role, businessName, today)
      ).catch(e => console.error('employee offer letter email:', e.message));
    }, 2000).unref?.();

    return res.status(201).json(newUser);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('createEmployee error:', err.message);
    return res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/erp/employees/:id
// Update an existing employee scoped to business_id
// ─────────────────────────────────────────────────────────────────────────────
const updateEmployee = async (req, res) => {
  try {
    const businessId = getScopedBusinessId(req);
    if (!businessId) return res.status(400).json({ message: 'Business context required' });

    const { id } = req.params;
    let {
      name, phone, role, store_id, warehouse_id, employee_code, is_banned,
      department, designation, branch_name, employee_category, joining_date,
      date_of_birth, gender, blood_group, residential_address, emergency_contact,
      employment_status, id_photo_url, avatar_url,
    } = req.body;

    const existing = await pool.query(
      'SELECT id FROM src_users WHERE id = $1 AND business_id = $2',
      [id, businessId]
    );
    if (!existing.rows.length) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const creatorStoreId = getScopedStoreId(req);
    const creatorWarehouseId = getScopedWarehouseId(req);

    if (creatorStoreId) {
      if (warehouse_id !== undefined && warehouse_id !== null) {
        return res.status(403).json({ message: 'Cannot assign warehouse employees from a store-level account' });
      }
      if (store_id !== undefined && store_id !== null && Number(store_id) !== Number(creatorStoreId)) {
        return res.status(403).json({ message: 'Cannot assign employee to a different store' });
      }
      store_id = creatorStoreId;
    }

    if (creatorWarehouseId) {
      if (store_id !== undefined && store_id !== null) {
        return res.status(403).json({ message: 'Cannot assign store employees from a warehouse-level account' });
      }
      if (warehouse_id !== undefined && warehouse_id !== null && Number(warehouse_id) !== Number(creatorWarehouseId)) {
        return res.status(403).json({ message: 'Cannot assign employee to a different warehouse' });
      }
      warehouse_id = creatorWarehouseId;
    }

    const validation = await validateLocationForBusiness(businessId, store_id, warehouse_id);
    if (!validation.valid) return res.status(400).json({ message: validation.message });

    const photoUrl = id_photo_url ?? avatar_url;
    const result = await pool.query(
      `UPDATE src_users
       SET
         name                = COALESCE($1,  name),
         phone               = COALESCE($2,  phone),
         role                = COALESCE($3,  role),
         store_id            = COALESCE($4,  store_id),
         warehouse_id        = COALESCE($5,  warehouse_id),
         employee_code       = COALESCE($6,  employee_code),
         is_banned           = COALESCE($7,  is_banned),
         department          = COALESCE($8,  department),
         designation         = COALESCE($9,  designation),
         branch_name         = COALESCE($10, branch_name),
         employee_category   = COALESCE($11, employee_category),
         joining_date        = COALESCE($12, joining_date),
         date_of_birth       = COALESCE($13, date_of_birth),
         gender              = COALESCE($14, gender),
         blood_group         = COALESCE($15, blood_group),
         residential_address = COALESCE($16, residential_address),
         emergency_contact   = COALESCE($17, emergency_contact),
         employment_status   = COALESCE($18, employment_status),
         id_photo_url        = CASE WHEN $19::text IS NOT NULL THEN NULLIF($19::text, '') ELSE id_photo_url END,
         avatar_url          = CASE WHEN $19::text IS NOT NULL THEN NULLIF($19::text, '') ELSE avatar_url END
       WHERE id = $20 AND business_id = $21
       RETURNING id, name, email, phone, role, business_id, store_id, warehouse_id, employee_code, avatar_url, id_photo_url, department, designation, branch_name, employment_status, is_banned, created_at`,
      [
        name          != null ? (name.trim()          || null) : null,
        phone         != null ? (phone.trim()         || null) : null,
        role          != null ? (role                 || null) : null,
        store_id      !== undefined ? (store_id       || null) : null,
        warehouse_id  !== undefined ? (warehouse_id   || null) : null,
        employee_code != null ? (employee_code.trim() || null) : null,
        is_banned     !== undefined ? Boolean(is_banned) : null,
        department    != null ? (department.trim()    || null) : null,
        designation   != null ? (designation.trim()   || null) : null,
        branch_name   != null ? (branch_name.trim()   || null) : null,
        employee_category != null ? (employee_category.trim() || null) : null,
        joining_date  || null,
        date_of_birth || null,
        gender        != null ? (gender.trim()        || null) : null,
        blood_group   != null ? (blood_group.trim()   || null) : null,
        residential_address != null ? (residential_address.trim() || null) : null,
        emergency_contact   != null ? (emergency_contact.trim()   || null) : null,
        employment_status   || null,
        photoUrl !== undefined ? String(photoUrl ?? '') : null,
        id,
        businessId,
      ]
    );

    const changedFields = ['name', 'phone', 'role', 'store_id', 'warehouse_id', 'employee_code', 'department', 'designation', 'branch_name', 'employment_status', 'is_banned']
      .filter((k) => req.body[k] !== undefined && req.body[k] !== '')
      .map((k) => `${k.replace(/_/g, ' ')} updated`);
    empComm.notifyProfileUpdated(result.rows[0], {
      changesSummary: changedFields,
      actorId: req.user?.id || null,
    }).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) {
    console.error('updateEmployee error:', err.message);
    return res.status(500).json({ message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/erp/employees/:id
// Soft-ban or hard-delete an employee scoped to business_id
// ─────────────────────────────────────────────────────────────────────────────
const deleteEmployee = async (req, res) => {
  try {
    const businessId = getScopedBusinessId(req);
    if (!businessId) return res.status(400).json({ message: 'Business context required' });
    const { id } = req.params;
    const existing = await pool.query(
      'SELECT id, role FROM src_users WHERE id = $1 AND business_id = $2',
      [id, businessId]
    );
    if (!existing.rows.length) return res.status(404).json({ message: 'Employee not found' });
    if (existing.rows[0].role === 'super_admin') {
      return res.status(403).json({ message: 'Cannot delete super admin' });
    }
    await pool.query('DELETE FROM src_users WHERE id = $1 AND business_id = $2', [id, businessId]);
    await logAudit(pool, { adminId: req.user?.id, action: 'delete_employee', targetType: 'user', targetId: id });
    return res.json({ message: 'Employee deleted' });
  } catch (err) {
    console.error('deleteEmployee error:', err.message);
    return res.status(500).json({ message: err.message });
  }
};

module.exports = { listEmployees, createEmployee, updateEmployee, deleteEmployee };

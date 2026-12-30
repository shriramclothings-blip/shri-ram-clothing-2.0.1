const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const auth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'No token provided' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload?.id) return res.status(401).json({ message: 'Invalid token' });

    const userRes = await pool.query(
      `SELECT id, name, email, role, avatar_url, phone, business_id, store_id, warehouse_id, is_banned
       FROM src_users WHERE id=$1`,
      [payload.id]
    );

    if (!userRes.rows.length) return res.status(401).json({ message: 'User not found' });
    const user = userRes.rows[0];
    if (user.is_banned) return res.status(403).json({ message: 'Account has been banned' });

    // Strict Multi-Tenant Session Isolation:
    // Non-super_admin users may ONLY access the business tenant they belong to.
    if (user.role !== 'super_admin' && req.tenant?.business_id && req.tenant?.is_explicit_tenant) {
      const userBizId = user.business_id ? Number(user.business_id) : null;
      const reqBizId = Number(req.tenant.business_id);
      let belongs = userBizId === reqBizId;

      if (!belongs) {
        try {
          const mem = await pool.query(
            `SELECT 1 FROM src_tenant_memberships WHERE business_id=$1 AND user_id=$2 AND is_active=TRUE LIMIT 1`,
            [reqBizId, user.id]
          );
          belongs = mem.rows.length > 0;
        } catch {
          belongs = false;
        }
      }

      if (!belongs) {
        return res.status(403).json({ message: 'Access denied: account does not belong to this business' });
      }
    }

    const permRes = await pool.query(
      `SELECT p.name
       FROM src_permissions p
       JOIN src_role_permissions rp ON rp.permission_id = p.id
       WHERE rp.role = $1`,
      [user.role]
    );

    // For super_admin with no business_id, resolve to active tenant or first business
    if (!user.business_id && (user.role === 'super_admin' || user.role === 'admin')) {
      if (req.tenant?.business_id) {
        user.business_id = req.tenant.business_id;
      } else {
        try {
          const bizRes = await pool.query(
            `SELECT id FROM src_businesses WHERE is_active = TRUE ORDER BY id ASC LIMIT 1`
          );
          if (bizRes.rows.length) {
            user.business_id = bizRes.rows[0].id;
          }
        } catch {
          // silently ignore
        }
      }
    }

    req.user = {
      ...user,
      permissions: permRes.rows.map(r => r.name),
    };
    next();
  } catch (err) {
    console.error('Auth middleware error:', err.message);
    res.status(401).json({ message: 'Invalid token' });
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(403).json({ message: 'Access denied' });
  // super_admin bypasses all role checks
  if (req.user.role === 'super_admin') return next();
  if (!roles.includes(req.user.role))
    return res.status(403).json({ message: 'Access denied' });
  next();
};

const requirePermission = (permission) => (req, res, next) => {
  if (req.user?.role === 'super_admin' || req.user?.role === 'admin') return next();
  if (!req.user || !req.user.permissions || !req.user.permissions.includes(permission)) {
    return res.status(403).json({ message: 'Permission denied' });
  }
  next();
};

const requireAnyPermission = (...permissions) => (req, res, next) => {
  if (req.user?.role === 'super_admin' || req.user?.role === 'admin') return next();
  const userPermissions = req.user?.permissions || [];
  if (!permissions.length || permissions.some((permission) => userPermissions.includes(permission))) {
    return next();
  }
  return res.status(403).json({ message: 'Permission denied' });
};

const optionalAuth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    req.user = { id: 0, role: 'guest' };
    return next();
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload?.id) {
      req.user = { id: 0, role: 'guest' };
      return next();
    }

    const userRes = await pool.query(
      `SELECT id, name, email, role, avatar_url, phone, business_id, store_id, warehouse_id, is_banned
       FROM src_users WHERE id=$1`,
      [payload.id]
    );

    if (!userRes.rows.length || userRes.rows[0].is_banned) {
      req.user = { id: 0, role: 'guest' };
      return next();
    }
    const user = userRes.rows[0];

    // Treat cross-tenant token as guest for optional public routes
    if (user.role !== 'super_admin' && req.tenant?.business_id && req.tenant?.is_explicit_tenant) {
      if (user.business_id && Number(user.business_id) !== Number(req.tenant.business_id)) {
        req.user = { id: 0, role: 'guest' };
        return next();
      }
    }

    req.user = user;
    next();
  } catch {
    req.user = { id: 0, role: 'guest' };
    next();
  }
};

module.exports = { auth, optionalAuth, requireRole, requirePermission, requireAnyPermission };

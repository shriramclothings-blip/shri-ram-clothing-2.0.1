const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { sendMail } = require('../services/mailService');
const { recordSession } = require('../services/sessionService');
const loginBlock = require('../services/loginBlockService');
const { sendLoginAlert } = require('../utils/whatsappNotifications');
const { getEffectiveBusinessId } = require('../middleware/tenant');
// Lazy import to avoid circular — notificationController requires db which is fine
const getNotifCtrl = () => require('./notificationController');

function getTenantBranding(req) {
  const b = req?.tenant || {};
  const brandName = b.business_name || 'Shri Ram Clothings';
  const supportEmail = b.branding?.supportEmail || 'support@shriramclothings.in';
  const primaryColor = b.branding?.primaryColor || '#1e1b18';
  const accentColor = b.branding?.accentColor || '#c9a96e';
  const tagline = b.branding?.tagline || 'Style | Comfort | Confidence';
  const origin = req?.headers?.origin && /^https?:\/\//i.test(req.headers.origin)
    ? req.headers.origin.replace(/\/$/, '')
    : require('../utils/publicUrls').getPublicSiteUrl();
  return { brandName, supportEmail, primaryColor, accentColor, tagline, siteUrl: origin };
}

// ── Login Block Check Middleware ──────────────────────────────────────────────
const checkLoginBlock = async (req, res, next) => {
  if (loginBlock.isBlocked()) {
    const status = await loginBlock.getStatus();
    return res.status(503).json({ 
      error: 'Login service temporarily blocked',
      message: 'ALL LOGIN SERVICES ARE CURRENTLY BLOCKED. Please contact system administrator.',
      reason: status.reason,
      blockedAt: status.blockedAt,
    });
  }
  next();
};

// ── Monitor helper ────────────────────────────────────────────────────────────
const emitAuthEvent = (type, label, detail, level = 'info', meta = {}) => {
  try {
    const mon = require('../monitor');
    const ev = mon.recordActivity({ type, label, detail, level, meta });
    const io = require('../realtime').get?.();
    if (io) io.of('/monitor').emit('activity', ev);
  } catch (_) {}
};

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role, business_id: user.business_id || null, store_id: user.store_id || null, warehouse_id: user.warehouse_id || null }, process.env.JWT_SECRET, { expiresIn: '7d' });

const getRolePermissions = async (role) => {
  if (!role) return [];
  const permRes = await pool.query(
    `SELECT p.name
     FROM src_permissions p
     JOIN src_role_permissions rp ON rp.permission_id = p.id
     WHERE rp.role = $1`,
    [role]
  );
  return permRes.rows.map((row) => row.name);
};

const enrichUser = async (user) => ({
  ...user,
  permissions: await getRolePermissions(user.role),
});

const register = async (req, res) => {
  // Check if login service is blocked
  if (loginBlock.isBlocked()) {
    const status = await loginBlock.getStatus();
    return res.status(503).json({ 
      error: 'Registration service temporarily blocked',
      message: 'ALL LOGIN/REGISTRATION SERVICES ARE CURRENTLY BLOCKED. Please contact administrator.',
      reason: status.reason,
      blockedAt: status.blockedAt,
    });
  }
  
  const { name, email, password, phone } = req.body;
  if (!name || !email || !password)
    return res.status(400).json({ message: 'Name, email and password are required' });
  try {
    const businessId = getEffectiveBusinessId(req);
    const brand = getTenantBranding(req);
    const exists = await pool.query('SELECT id FROM src_users WHERE LOWER(email)=LOWER($1)', [email]);
    if (exists.rows.length) return res.status(409).json({ message: 'Email already registered' });
    const hash = await bcrypt.hash(password, 12);
    // Generate unique 6-digit user code & username (required NOT NULL on live DB)
    const countRes = await pool.query('SELECT COALESCE(MAX(id), 0) as max_id FROM src_users');
    const nextId = (parseInt(countRes.rows[0]?.max_id || 0) + 1);
    const userCode = (100000 + nextId).toString().slice(-6);
    const username = `${email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 20) || 'user'}_${userCode}`;

    const result = await pool.query(
      `INSERT INTO src_users (name, email, username, password, phone, business_id, store_id, user_code)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, name, email, username, role, avatar_url, phone, business_id, store_id, warehouse_id, user_code`,
      [name, email, username, hash, phone || null, businessId, req.tenant?.store_id || null, userCode]
    );
    const user = result.rows[0];

    // Record explicit tenant membership for strict multi-tenant authorization
    await pool.query(
      `INSERT INTO src_tenant_memberships (business_id, user_id, role, is_active)
       VALUES ($1,$2,$3,TRUE)
       ON CONFLICT (business_id, user_id) DO NOTHING`,
      [businessId, user.id, user.role || 'user']
    ).catch(() => {});

    // Record registration session
    await recordSession(req, user.id, 'register');

    // Tenant-branded Welcome email
    sendMail(email, `Welcome to ${brand.brandName} – Account Created`,
      `<div style="font-family:'Inter',Arial,sans-serif;max-width:520px;margin:auto;background:#ffffff;padding:0;border:1px solid #e6e0d8;border-radius:12px;overflow:hidden">
        <div style="background:${brand.primaryColor};padding:26px 40px;text-align:center;border-bottom:3px solid ${brand.accentColor}">
          <div style="font-size:22px;font-weight:800;letter-spacing:0.06em;color:#ffffff">${brand.brandName.toUpperCase()}</div>
          <div style="font-size:10px;letter-spacing:0.22em;color:rgba(255,255,255,0.85);text-transform:uppercase;margin-top:6px">${brand.tagline}</div>
        </div>
        <div style="padding:36px 40px 28px">
          <p style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${brand.accentColor};margin-bottom:10px">Welcome</p>
          <h2 style="font-size:22px;font-weight:700;color:#111827;margin:0 0 16px">Hi ${name},</h2>
          <p style="color:#4b5563;line-height:1.7;font-size:14px;margin-bottom:24px">Your ${brand.brandName} account has been created successfully. You can now explore our catalogue and place orders.</p>
          <div style="background:#f9fafb;padding:16px 20px;border-radius:8px;margin-bottom:24px;border:1px solid #e5e7eb">
            <p style="margin:0 0 4px;font-size:11px;color:#6b7280;letter-spacing:0.08em;text-transform:uppercase">Registered Email</p>
            <p style="margin:0;font-size:14px;color:#111827;font-weight:600">${email}</p>
          </div>
          <a href="${brand.siteUrl}" style="display:inline-block;background:${brand.primaryColor};color:#ffffff;padding:13px 32px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:600">Start Shopping</a>
          <p style="color:#9ca3af;font-size:12px;margin-top:28px;padding-top:20px;border-top:1px solid #e5e7eb">If you did not create this account, please contact us at ${brand.supportEmail}</p>
        </div>
        <div style="padding:18px 40px;text-align:center;background:#f9fafb">
          <p style="color:#6b7280;font-size:11px;margin:0">© ${new Date().getFullYear()} ${brand.brandName}. All Rights Reserved.</p>
        </div>
      </div>`
    ).catch(() => {});

    // Notify admin — new user registered (tenant-scoped)
    getNotifCtrl().notifyAdminNewUser({ userId: user.id, name, email, businessId }).catch(() => {});
    require('../services/businessEventService').recordBusinessEvent({
      idempotencyKey: `customer.created:${user.id}`,
      eventType: 'customer.created',
      source: 'website',
      title: 'New Customer Registered',
      message: `${name} (${email}) joined ${brand.brandName}`,
      entityType: 'customer',
      entityId: String(user.id),
      actorUserId: user.id,
      businessId,
    }).catch(() => {});

    emitAuthEvent('signup', 'New Registration', `${name} (${email})`, 'success', { email, role: user.role });
    res.status(201).json({ token: signToken(user), user: await enrichUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const login = async (req, res) => {
  // Check if login service is blocked
  if (loginBlock.isBlocked()) {
    const status = await loginBlock.getStatus();
    emitAuthEvent('login_blocked', '🚫 Login Attempt Blocked', `Email: ${req.body?.email || 'unknown'}`, 'warn', { ip: req.ip });
    return res.status(503).json({ 
      error: 'Login service temporarily blocked',
      message: 'ALL LOGIN SERVICES ARE CURRENTLY BLOCKED. Please contact administrator.',
      reason: status.reason,
      blockedAt: status.blockedAt,
    });
  }
  
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password required' });
  try {
    const businessId = getEffectiveBusinessId(req);
    const brand = getTenantBranding(req);
    const result = await pool.query('SELECT * FROM src_users WHERE LOWER(email)=LOWER($1)', [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password || '')))
      return res.status(401).json({ message: 'Invalid credentials' });
    if (user.is_banned) return res.status(403).json({ message: 'Account has been banned' });

    // Strict tenant isolation on login: non-super_admin users cannot log into another business
    if (user.role !== 'super_admin' && req.tenant?.is_explicit_tenant && businessId) {
      let belongs = Number(user.business_id) === Number(businessId);
      if (!belongs) {
        const mem = await pool.query(
          `SELECT 1 FROM src_tenant_memberships WHERE business_id=$1 AND user_id=$2 AND is_active=TRUE LIMIT 1`,
          [businessId, user.id]
        ).catch(() => ({ rows: [] }));
        belongs = mem.rows.length > 0;
      }
      if (!belongs) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }
    }

    // Record session & capture client details
    const ip = req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] ? req.headers['x-forwarded-for'].split(',')[0].trim() : req.socket.remoteAddress || '').replace('::ffff:', '');
    const userAgent = req.headers['user-agent'] || 'Unknown Device';
    await recordSession(req, user.id, 'local');

    // Fetch precise location for detailed email & notification
    const { fetchGeoLocation } = require('../services/sessionService');
    fetchGeoLocation(ip).then(geo => {
      const locationStr = [geo.city, geo.region, geo.country].filter(Boolean).join(', ') || 'Unknown Location';
      const loginTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'medium' });

      // Detailed Security Email (tenant-branded)
      sendMail(user.email, `Security Alert: New Login to Your ${brand.brandName} Account`,
        `<div style="font-family:'Inter',Arial,sans-serif;max-width:560px;margin:auto;background:#1e1b18;color:#ffffff;padding:0;border-radius:16px;overflow:hidden;border:1px solid #35302a">
          <div style="background:${brand.primaryColor};padding:26px 40px;text-align:center;border-bottom:2px solid ${brand.accentColor}">
            <div style="font-size:20px;font-weight:800;letter-spacing:0.06em;color:#ffffff">${brand.brandName.toUpperCase()}</div>
            <div style="font-size:9px;letter-spacing:0.2em;color:rgba(255,255,255,0.85);text-transform:uppercase;margin-top:6px">Account Security Notification</div>
          </div>
          <div style="padding:32px 36px">
            <div style="display:inline-block;padding:4px 12px;border-radius:20px;background:rgba(239,68,68,0.15);color:#f87171;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:16px;border:1px solid rgba(239,68,68,0.3)">New Login Alert</div>
            <h2 style="font-size:20px;font-weight:700;color:#ffffff;margin:0 0 12px">Hi ${user.name},</h2>
            <p style="color:#cccccc;line-height:1.6;font-size:13px;margin-bottom:24px">A new login was detected for your ${brand.brandName} account. Here are the connection details:</p>

            <div style="background:#141210;border-radius:12px;padding:20px;border:1px solid rgba(255,255,255,0.1);margin-bottom:24px">
              <table style="width:100%;font-size:12px;color:#dddddd;border-collapse:collapse">
                <tr><td style="color:#888888;padding:6px 0;width:35%">Precise Location</td><td style="color:#ffffff;font-weight:600;padding:6px 0">${locationStr}</td></tr>
                <tr><td style="color:#888888;padding:6px 0">IP Address</td><td style="color:#ffffff;font-weight:600;padding:6px 0">${ip || '127.0.0.1'}</td></tr>
                <tr><td style="color:#888888;padding:6px 0">User Agent / Device</td><td style="color:#ffffff;font-weight:500;padding:6px 0">${userAgent.slice(0, 100)}</td></tr>
                <tr><td style="color:#888888;padding:6px 0">Time (IST)</td><td style="color:#ffffff;font-weight:500;padding:6px 0">${loginTime} IST</td></tr>
              </table>
            </div>

            <p style="color:#888888;font-size:11px;line-height:1.5">If this login was you, no action is needed. If you did not perform this login, please reset your password immediately or contact ${brand.supportEmail}.</p>
          </div>
          <div style="padding:16px 36px;background:#141210;text-align:center;border-top:1px solid rgba(255,255,255,0.08)">
            <p style="color:#9e9a94;font-size:10px;margin:0">© ${new Date().getFullYear()} ${brand.brandName}. All rights reserved.</p>
          </div>
        </div>`
      ).catch(() => {});

      // Record In-App Notification (tenant-scoped)
      pool.query(
        `INSERT INTO src_notifications (business_id, user_id, message, type, is_read) VALUES ($1, $2, $3, 'security', FALSE)`,
        [businessId, user.id, `New login from ${locationStr} (IP: ${ip})`]
      ).catch(() => {});

      // Send WhatsApp login alert
      sendLoginAlert(user.id, {
        device: userAgent.split(/[/(]/)[0].trim() || 'Unknown Device',
        location: locationStr,
        ip: ip || 'N/A'
      }).catch(() => {});
    }).catch(() => {});

    const { password: _, ...safeUser } = user;
    emitAuthEvent('login', 'User Login', `${user.email} (${user.role})`, 'success', { email: user.email, role: user.role });
    res.json({ token: signToken(user), user: await enrichUser(safeUser) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getMe = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, avatar_url, id_photo_url, employee_code, department, designation, branch_name, phone, is_banned, created_at, business_id, store_id, warehouse_id, auth_provider, username, bio, website, is_verified, is_private, followers_count, following_count, posts_count FROM src_users WHERE id=$1',
      [req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'User not found' });
    if (result.rows[0].is_banned) return res.status(403).json({ message: 'Account banned' });
    res.json({
      ...result.rows[0],
      permissions: req.user.permissions || await getRolePermissions(result.rows[0].role),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateProfile = async (req, res) => {
  const { name, phone, remove_avatar } = req.body;
  const avatar_url = req.file?.path || req.file?.secure_url || (req.file?.filename ? `/uploads/${req.file.filename}` : null);
  try {
    const fields = [], values = [];
    let idx = 1;
    if (name) { fields.push(`name=$${idx++}`); values.push(name); }
    if (phone !== undefined) { fields.push(`phone=$${idx++}`); values.push(phone); }
    if (avatar_url) {
      fields.push(`avatar_url=$${idx++}`); values.push(avatar_url);
      fields.push(`id_photo_url=$${idx++}`); values.push(avatar_url);
    } else if (remove_avatar === 'true' || remove_avatar === true) {
      fields.push(`avatar_url=NULL`);
      fields.push(`id_photo_url=NULL`);
    }
    if (!fields.length) return res.status(400).json({ message: 'Nothing to update' });
    values.push(req.user.id);
    const result = await pool.query(
      `UPDATE src_users SET ${fields.join(',')} WHERE id=$${idx} RETURNING id, name, email, role, avatar_url, id_photo_url, employee_code, department, designation, branch_name, phone, business_id, store_id, warehouse_id, auth_provider`,
      values
    );
    const updatedRow = result.rows[0];
    if ((avatar_url || remove_avatar) && updatedRow && !['user', 'seller'].includes(String(updatedRow.role || '').toLowerCase())) {
      try {
        const empComm = require('../services/employeeNotificationService');
        empComm.notifyPhotoUpdated(updatedRow.id, {
          action: avatar_url ? 'updated' : 'removed',
          actorId: req.user.id,
        }).catch(() => {});
      } catch (_) {}
    }
    res.json(await enrichUser(updatedRow));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ message: 'Both passwords required' });
  try {
    const result = await pool.query('SELECT password, name, email FROM src_users WHERE id=$1', [req.user.id]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(currentPassword, user.password || '')))
      return res.status(401).json({ message: 'Current password is incorrect' });
    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE src_users SET password=$1 WHERE id=$2', [hash, req.user.id]);

    // Password changed notification
    const changedTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
    sendMail(user.email, 'Your Shri Ram Clothings Password Was Changed',
      `<div style="font-family:'Inter',Arial,sans-serif;max-width:520px;margin:auto;background:#faf7f2;padding:0;border:1px solid #e6e0d8">
        <div style="background:#1e1b18;padding:26px 40px;text-align:center;border-bottom:2px solid #c9a96e">
          <img src="https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png" alt="Shri Ram Clothings" style="height:52px;width:auto;max-width:220px;display:block;margin:0 auto 8px" />
          <div style="font-size:8px;letter-spacing:0.28em;color:#c9a96e;text-transform:uppercase">Style | Comfort | Confidence</div>
        </div>
        <div style="padding:40px 40px 32px">
          <p style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#c9a96e;margin-bottom:12px">Security Alert</p>
          <h2 style="font-family:Georgia,serif;font-size:24px;font-weight:600;color:#1e1b18;margin:0 0 20px">Hi ${user.name},</h2>
          <p style="color:#5a5750;line-height:1.8;font-size:14px;margin-bottom:24px">Your Shri Ram Clothings account password was successfully changed on <strong style="color:#1e1b18">${changedTime} IST</strong>.</p>
          <p style="color:#8a8275;font-size:12px;padding-top:24px;border-top:1px solid #e6e0d8">If you did not make this change, contact us immediately at support@shriramclothings.in</p>
        </div>
        <div style="padding:20px 40px;text-align:center;background:#f5f0e8">
          <p style="color:#6d665c;font-size:11px;letter-spacing:0.06em">© ${new Date().getFullYear()} Shri Ram Clothings. All Rights Reserved.</p>
        </div>
      </div>`
    ).catch(() => {});

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── OTP helpers ────────────────────────────────────────────────────────────
const generateOTP = () => Math.floor(100000 + Math.random() * 900000).toString();

const forgotPassword = async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email required' });
  try {
    const result = await pool.query('SELECT id, name FROM src_users WHERE email=$1', [email]);
    // Always return success to prevent email enumeration
    if (!result.rows.length) return res.json({ message: 'If this email exists, an OTP has been sent.' });

    const otp = generateOTP();
    const expires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Delete any existing reset record for this email, then insert fresh
    await pool.query('DELETE FROM src_password_resets WHERE email=$1', [email]).catch(() => {});
    await pool.query(
      'INSERT INTO src_password_resets (email, token, expires_at, used) VALUES ($1,$2,$3,FALSE)',
      [email, otp, expires]
    );

    // Send OTP email — non-blocking, never crash the response
    const { forgotPasswordOTP } = require('../services/emailTemplates');
    sendMail(email, 'Your Shri Ram Clothings Password Reset OTP', forgotPasswordOTP(result.rows[0].name, otp))
      .catch(e => console.error('[OTP mail error]', e.message));

    emitAuthEvent('otp', 'OTP Sent', `Password reset OTP → ${email}`, 'info', { email });
    res.json({ message: 'If this email exists, an OTP has been sent.' });
  } catch (err) {
    console.error('forgotPassword error:', err.message);
    res.status(500).json({ message: err.message });
  }
};

const resetPassword = async (req, res) => {
  const { email, otp, password } = req.body;
  // Support both OTP flow (new) and legacy token flow
  if ((!otp && !req.body.token) || !password) return res.status(400).json({ message: 'OTP/token and password required' });
  if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });
  try {
    const tokenOrOtp = (otp || req.body.token).trim();
    const emailClean = email?.trim().toLowerCase();
    const query = emailClean
      ? 'SELECT * FROM src_password_resets WHERE email=$1 AND token=$2 AND used=FALSE AND expires_at > NOW()'
      : 'SELECT * FROM src_password_resets WHERE token=$1 AND used=FALSE AND expires_at > NOW()';
    const params = emailClean ? [emailClean, tokenOrOtp] : [tokenOrOtp];
    const result = await pool.query(query, params);
    if (!result.rows.length) return res.status(400).json({ message: 'Invalid or expired OTP. Please request a new one.' });
    const resetEmail = result.rows[0].email;
    const hash = await bcrypt.hash(password, 12);
    await pool.query('UPDATE src_users SET password=$1 WHERE email=$2', [hash, resetEmail]);
    await pool.query('UPDATE src_password_resets SET used=TRUE WHERE email=$1', [resetEmail]);
    res.json({ message: 'Password reset successfully. You can now login.' });
  } catch (err) {
    console.error('resetPassword error:', err.message);
    res.status(500).json({ message: err.message });
  }
};

const googleLogin = async (req, res) => {
  const { credential } = req.body;
  if (!credential) return res.status(400).json({ message: 'Google credential required' });

  if (!process.env.GOOGLE_CLIENT_ID) {
    console.error('Google login error: GOOGLE_CLIENT_ID env variable is not set');
    return res.status(500).json({ message: 'Google login is not configured on the server.' });
  }

  try {
    const { OAuth2Client } = require('google-auth-library');
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;
    if (!email) return res.status(400).json({ message: 'Google account has no email' });

    // Emails that are always granted super_admin on Google login
    // Hardcoded fallback + env var support (comma-separated)
    const HARDCODED_SUPER_ADMINS = ['supportnoren1@gmail.com'];
    const ENV_SUPER_ADMINS = (process.env.SUPER_ADMIN_EMAILS || '')
      .split(',')
      .map(e => e.trim().toLowerCase())
      .filter(Boolean);
    const SUPER_ADMIN_EMAILS = [...new Set([...HARDCODED_SUPER_ADMINS, ...ENV_SUPER_ADMINS])];

    const isDesignatedSuperAdmin = SUPER_ADMIN_EMAILS.includes(email.toLowerCase());

    // Check if user exists by email
    let result = await pool.query('SELECT * FROM src_users WHERE email=$1', [email]);
    let user = result.rows[0];

    if (user) {
      // Build UPDATE only for fields that need changing
      const setClauses = [];
      const values    = [];

      if (!user.google_id) {
        values.push(googleId);   setClauses.push(`google_id=$${values.length}`);
        values.push('google');   setClauses.push(`auth_provider=$${values.length}`);
        values.push(picture || null); setClauses.push(`avatar_url=COALESCE(avatar_url,$${values.length})`);
      }

      if (isDesignatedSuperAdmin && !['super_admin', 'admin'].includes(user.role)) {
        values.push('super_admin');
        setClauses.push(`role=$${values.length}`);
      }

      if (setClauses.length) {
        values.push(user.id);
        await pool.query(
          `UPDATE src_users SET ${setClauses.join(', ')} WHERE id=$${values.length}`,
          values
        );
      }

      if (user.is_banned) return res.status(403).json({ message: 'Account has been banned' });
    } else {
      // New user — create account, assign super_admin role if designated
      const assignedRole = isDesignatedSuperAdmin ? 'super_admin' : 'user';
      const newUser = await pool.query(
        `INSERT INTO src_users (name, email, google_id, auth_provider, avatar_url, role, business_id, store_id)
         VALUES ($1,$2,$3,'google',$4,$5,$6,$7)
         RETURNING id, name, email, role, avatar_url, phone, is_banned, created_at`,
        [name, email, googleId, picture || null, assignedRole, req.tenant?.business_id || null, req.tenant?.store_id || null]
      );
      user = newUser.rows[0];
      require('../services/businessEventService').recordBusinessEvent({
        idempotencyKey: `customer.created:${user.id}`,
        eventType: 'customer.created',
        source: 'website',
        title: 'New Customer (Google)',
        message: `${name} (${email}) joined via Google Sign-In`,
        entityType: 'customer',
        entityId: String(user.id),
        actorUserId: user.id,
      }).catch(() => {});
    }

    // Re-fetch clean user
    const fresh = await pool.query(
      'SELECT id, name, email, role, avatar_url, phone, is_banned, created_at, auth_provider, business_id, store_id, warehouse_id FROM src_users WHERE id=$1',
      [user.id]
    );
    const safeUser = fresh.rows[0];
    // Record Google session
    await recordSession(req, safeUser.id, 'google');

    // Send email — welcome if new user, login alert if existing
    const loginTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
    if (!result.rows.length) {
      // New Google user — welcome email
      sendMail(safeUser.email, 'Welcome to Shri Ram Clothings – Account Created',
        `<div style="font-family:'Inter',Arial,sans-serif;max-width:520px;margin:auto;background:#faf7f2;padding:0;border:1px solid #e6e0d8">
          <div style="background:#1e1b18;padding:26px 40px;text-align:center;border-bottom:2px solid #c9a96e">
            <img src="https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png" alt="Shri Ram Clothings" style="height:52px;width:auto;max-width:220px;display:block;margin:0 auto 8px" />
            <div style="font-size:8px;letter-spacing:0.28em;color:#c9a96e;text-transform:uppercase">Style | Comfort | Confidence</div>
          </div>
          <div style="padding:40px 40px 32px">
            <p style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#c9a96e;margin-bottom:12px">Welcome</p>
            <h2 style="font-family:Georgia,serif;font-size:24px;font-weight:600;color:#1e1b18;margin:0 0 20px">Hi ${safeUser.name},</h2>
            <p style="color:#5a5750;line-height:1.8;font-size:14px;margin-bottom:24px">Your Shri Ram Clothings account has been created using Google Sign-In. You can now explore our collections and place orders.</p>
            <div style="background:#f5f0e8;padding:20px 24px;margin-bottom:28px">
              <p style="margin:0;font-size:12px;color:#5a5750;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:6px">Registered Email</p>
              <p style="margin:0;font-size:14px;color:#1e1b18;font-weight:500">${safeUser.email}</p>
            </div>
            <a href="${require('../utils/publicUrls').getPublicSiteUrl()}" style="display:inline-block;background:#1e1b18;color:#faf7f2;padding:14px 36px;text-decoration:none;font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase">Shop Now</a>
            <p style="color:#8a8275;font-size:12px;margin-top:28px;padding-top:24px;border-top:1px solid #e6e0d8">If you did not create this account, contact us at support@shriramclothings.in</p>
          </div>
          <div style="padding:20px 40px;text-align:center;background:#f5f0e8">
            <p style="color:#6d665c;font-size:11px;letter-spacing:0.06em">© ${new Date().getFullYear()} Shri Ram Clothings. All Rights Reserved.</p>
          </div>
        </div>`
      ).catch(() => {});
    } else {
      // Existing Google user — login alert
      sendMail(safeUser.email, 'New Login to Your Shri Ram Clothings Account',
        `<div style="font-family:'Inter',Arial,sans-serif;max-width:520px;margin:auto;background:#faf7f2;padding:0;border:1px solid #e6e0d8">
          <div style="background:#1e1b18;padding:26px 40px;text-align:center;border-bottom:2px solid #c9a96e">
            <img src="https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png" alt="Shri Ram Clothings" style="height:52px;width:auto;max-width:220px;display:block;margin:0 auto 8px" />
            <div style="font-size:8px;letter-spacing:0.28em;color:#c9a96e;text-transform:uppercase">Style | Comfort | Confidence</div>
          </div>
          <div style="padding:40px 40px 32px">
            <p style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#c9a96e;margin-bottom:12px">Security Alert</p>
            <h2 style="font-family:Georgia,serif;font-size:24px;font-weight:600;color:#1e1b18;margin:0 0 20px">Hi ${safeUser.name},</h2>
            <p style="color:#5a5750;line-height:1.8;font-size:14px;margin-bottom:24px">A new login was detected on your Shri Ram Clothings account.</p>
            <div style="background:#f5f0e8;padding:20px 24px;margin-bottom:28px">
              <table style="width:100%;font-size:13px">
                <tr><td style="color:#9e9a94;padding:4px 0;width:40%">Time</td><td style="color:#1e1b18;font-weight:500">${loginTime} IST</td></tr>
                <tr><td style="color:#9e9a94;padding:4px 0">Method</td><td style="color:#1e1b18;font-weight:500">Google Sign-In</td></tr>
              </table>
            </div>
            <p style="color:#8a8275;font-size:12px;padding-top:24px;border-top:1px solid #e6e0d8">If this wasn't you, contact us immediately at support@shriramclothings.in</p>
          </div>
          <div style="padding:20px 40px;text-align:center;background:#f5f0e8">
            <p style="color:#6d665c;font-size:11px;letter-spacing:0.06em">© ${new Date().getFullYear()} Shri Ram Clothings. All Rights Reserved.</p>
          </div>
        </div>`
      ).catch(() => {});
    }

    res.json({ token: signToken(safeUser), user: await enrichUser(safeUser) });
  } catch (err) {
    console.error('Google login error:', err.message, err.stack);
    res.status(401).json({ message: 'Google authentication failed. Please try again.' });
  }
};

const sendOrderEmail = async (userEmail, userName, orderId, total, items) => {
  const { orderConfirm } = require('../services/emailTemplates');
  await sendMail(
    userEmail,
    `Order Confirmed – #${orderId} | Shri Ram Clothings`,
    orderConfirm(userName, orderId, total, items, null)
  );
};

const logout = async (req, res) => {
  try {
    await pool.query(
      `UPDATE src_login_sessions SET is_active=FALSE, logged_out_at=NOW()
       WHERE user_id=$1 AND is_active=TRUE`,
      [req.user.id]
    );
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Verify OTP is valid (for frontend step 2 check before showing new-password form)
const verifyOTP = async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) return res.status(400).json({ message: 'Email and OTP required' });
  try {
    const result = await pool.query(
      'SELECT id FROM src_password_resets WHERE email=$1 AND token=$2 AND used=FALSE AND expires_at > NOW()',
      [email.trim().toLowerCase(), otp.trim()]
    );
    if (!result.rows.length) return res.status(400).json({ valid: false, message: 'Invalid or expired OTP' });
    res.json({ valid: true, message: 'OTP verified' });
  } catch (err) {
    console.error('verifyOTP error:', err.message);
    res.status(500).json({ message: err.message });
  }
};

module.exports = { 
    register, login, getMe, updateProfile, changePassword, 
    forgotPassword, resetPassword, verifyOTP, sendOrderEmail, 
    googleLogin, logout,
    sendWhatsAppResetOTP, verifyWhatsAppOTPAndReset,
    phoneSendOTP, phoneVerifyOTP
};


// WhatsApp OTP endpoints
const { sendWhatsAppOTP, verifyWhatsAppOTP } = require('../utils/whatsappOTP');

/**
 * Send OTP via WhatsApp for password reset
 * POST /api/auth/send-whatsapp-otp
 */
function sendWhatsAppResetOTP(req, res) {
    return (async () => {
    try {
        let { phone } = req.body;

        if (!phone) {
            return res.status(400).json({ message: 'Phone number is required' });
        }

        // Auto-add +91 for Indian numbers if not present
        if (!phone.startsWith('+')) {
            phone = '+91' + phone;
        }

        // Check if user exists with this phone
        const userResult = await pool.query(
            'SELECT id, email, name FROM src_users WHERE phone = $1',
            [phone]
        );

        if (userResult.rows.length === 0) {
            return res.status(404).json({ message: 'No account found with this phone number' });
        }

        console.log(`📱 Password reset OTP requested for: ${phone}`);

        // Send OTP
        const result = await sendWhatsAppOTP(phone, 'password_reset');

        if (result.success) {
            res.json({
                success: true,
                message: 'OTP sent to your WhatsApp',
                phone: phone
            });
        } else {
            // Return specific error message from the service
            res.status(500).json({
                success: false,
                message: result.message || 'Failed to send OTP',
                details: result.error
            });
        }

    } catch (error) {
        console.error('Error sending WhatsApp OTP:', error);
        res.status(500).json({ 
            message: 'Failed to send OTP. Please try again or contact support.', 
            error: error.message 
        });
    }
    })();
}

/**
 * Verify WhatsApp OTP and reset password
 * POST /api/auth/verify-whatsapp-otp-reset
 */
function verifyWhatsAppOTPAndReset(req, res) {
    return (async () => {
    try {
        let { phone, otp, newPassword } = req.body;

        if (!phone || !otp || !newPassword) {
            return res.status(400).json({ message: 'Phone, OTP, and new password are required' });
        }

        // Auto-add +91 for Indian numbers
        if (!phone.startsWith('+')) {
            phone = '+91' + phone;
        }

        // Verify OTP
        const otpResult = await verifyWhatsAppOTP(phone, otp, 'password_reset');

        if (!otpResult.success) {
            return res.status(400).json({ message: otpResult.message });
        }

        // OTP verified - update password
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        await pool.query(
            'UPDATE src_users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE phone = $2',
            [hashedPassword, phone]
        );

        console.log(`✅ Password reset via WhatsApp OTP for ${phone}`);

        res.json({
            success: true,
            message: 'Password reset successfully'
        });

    } catch (error) {
        console.error('Error verifying WhatsApp OTP:', error);
        res.status(500).json({ message: 'Failed to verify OTP', error: error.message });
    }
    })();
}


/**
 * ═══════════════════════════════════════════════════════════
 * PHONE NUMBER LOGIN/SIGNUP WITH WHATSAPP OTP
 * ═══════════════════════════════════════════════════════════
 */

/**
 * Step 1: Send OTP to phone number for login/signup
 * POST /api/auth/phone-send-otp
 */
function phoneSendOTP(req, res) {
    return (async () => {
    try {
        let { phone } = req.body;

        if (!phone) {
            return res.status(400).json({ message: 'Phone number is required' });
        }

        // Auto-add +91 for Indian numbers if not present
        if (!phone.startsWith('+')) {
            phone = '+91' + phone;
        }

        // Validate phone format
        const cleanPhone = phone.replace(/\D/g, '');
        if (cleanPhone.length < 10 || cleanPhone.length > 13) {
            return res.status(400).json({ message: 'Invalid phone number format' });
        }

        // Check if user exists
        const userCheck = await pool.query(
            'SELECT id, name, email FROM src_users WHERE phone = $1',
            [phone]
        );

        const purpose = userCheck.rows.length > 0 ? 'login' : 'registration';

        console.log(`📱 OTP requested for ${phone} - Purpose: ${purpose}`);

        // Send OTP via WhatsApp
        const result = await sendWhatsAppOTP(phone, purpose);

        if (result.success) {
            res.json({
                success: true,
                message: 'OTP sent to your WhatsApp',
                phone: phone,
                isNewUser: purpose === 'registration'
            });
        } else {
            // Return detailed error from WhatsApp service
            res.status(500).json({
                success: false,
                message: result.message || 'Failed to send OTP',
                details: result.error
            });
        }

    } catch (error) {
        console.error('Error sending phone OTP:', error);
        res.status(500).json({ 
            message: 'Failed to send OTP. Please try again or contact support.', 
            error: error.message 
        });
    }
    })();
}

/**
 * Step 2: Verify OTP and Login/Register
 * POST /api/auth/phone-verify-otp
 */
function phoneVerifyOTP(req, res) {
    return (async () => {
    try {
        let { phone, otp, name } = req.body;

        if (!phone || !otp) {
            return res.status(400).json({ message: 'Phone and OTP are required' });
        }

        // Auto-add +91
        if (!phone.startsWith('+')) {
            phone = '+91' + phone;
        }

        // Check if user exists
        const userCheck = await pool.query(
            'SELECT id, name, email, phone, role, avatar_url FROM src_users WHERE phone = $1',
            [phone]
        );

        const isNewUser = userCheck.rows.length === 0;
        const purpose = isNewUser ? 'registration' : 'login';

        // Verify OTP
        const otpResult = await verifyWhatsAppOTP(phone, otp, purpose);

        if (!otpResult.success) {
            return res.status(400).json({ message: otpResult.message });
        }

        let user;

        if (isNewUser) {
            // Create new user
            if (!name || name.trim().length === 0) {
                return res.status(400).json({ 
                    message: 'Name is required for registration' 
                });
            }

            // Generate email from phone
            const generatedEmail = `user${phone.replace(/\D/g, '')}@shriramclothings.in`;

            const insertResult = await pool.query(
                `INSERT INTO src_users (name, email, phone, role, password)
                 VALUES ($1, $2, $3, 'customer', 'whatsapp_login')
                 RETURNING id, name, email, phone, role, avatar_url`,
                [name.trim(), generatedEmail, phone]
            );

            user = insertResult.rows[0];
            console.log(`✅ New user registered via WhatsApp: ${phone}`);
            require('../services/businessEventService').recordBusinessEvent({
              idempotencyKey: `customer.created:${user.id}`,
              eventType: 'customer.created',
              source: 'website',
              title: 'New Customer (WhatsApp OTP)',
              message: `${name.trim()} (${phone}) registered via WhatsApp`,
              entityType: 'customer',
              entityId: String(user.id),
              actorUserId: user.id,
            }).catch(() => {});

            // Send welcome WhatsApp message
            try {
                const whatsappService = require('../services/whatsappService');
                await whatsappService.sendText(
                    phone,
                    `🎉 *Welcome to Shri Ram Clothings!*

Hello ${name}! 👋

Thank you for joining the Shri Ram Clothings family! 💫

Your account is now active and you can:
✅ Browse our exclusive collections
✅ Add items to your wishlist
✅ Get personalized recommendations
✅ Enjoy member-only discounts

Start shopping: https://www.shriramclothings.in

Need help? We're here for you!
📞 +91 7984626447

*Shri Ram Clothings* - Style | Comfort | Confidence ✨`,
                    { mode: 'system_default', messageType: 'welcome_message', recipientName: name }
                );
            } catch (err) {
                console.error('Failed to send welcome message:', err);
            }

        } else {
            user = userCheck.rows[0];
            console.log(`✅ User logged in via WhatsApp: ${phone}`);
        }

        // Generate JWT token
        const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
            expiresIn: '30d'
        });

        // Update last login
        await pool.query(
            'UPDATE src_users SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
            [user.id]
        );

        res.json({
            success: true,
            message: isNewUser ? 'Account created successfully!' : 'Login successful!',
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role,
                avatar: user.avatar_url
            },
            isNewUser
        });

    } catch (error) {
        console.error('Error verifying phone OTP:', error);
        res.status(500).json({ 
            message: 'Failed to verify OTP', 
            error: error.message 
        });
    }
    })();
}

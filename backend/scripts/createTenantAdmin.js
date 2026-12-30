'use strict';
/**
 * Create or promote a tenant-scoped admin (business_owner) account.
 * Zero hardcoded passwords: pass via CLI or let the script generate a strong random password.
 *
 * Usage:
 *   node backend/scripts/createTenantAdmin.js --tenant shiv_novelty_nx --email admin@shivnoveltynx.com --name "Shiv Novelty Admin"
 *   node backend/scripts/createTenantAdmin.js --tenant shiv_novelty_nx --email admin@shivnoveltynx.com --password "YourStrongPassword!"
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

async function main() {
  const tenantKey = parseArg('--tenant') || 'shiv_novelty_nx';
  const email = (parseArg('--email') || 'admin@shivnoveltynx.com').trim().toLowerCase();
  const name = (parseArg('--name') || 'Shiv Novelty NX Admin').trim();
  const providedPass = parseArg('--password');
  const password = providedPass || `Snnx#${crypto.randomBytes(6).toString('base64url')}9!`;
  const role = parseArg('--role') || 'business_owner';

  const bizRes = await pool.query(
    `SELECT id, name, slug, tenant_key FROM src_businesses WHERE tenant_key=$1 OR slug=$1 LIMIT 1`,
    [tenantKey]
  );
  if (!bizRes.rows.length) {
    throw new Error(`Tenant "${tenantKey}" not found. Run Migration 011 first!`);
  }
  const biz = bizRes.rows[0];
  const hash = await bcrypt.hash(password, 12);

  const countRes = await pool.query('SELECT COALESCE(MAX(id), 0) AS max_id FROM src_users');
  const userCode = String(100000 + Number(countRes.rows[0].max_id) + 1).slice(-6);
  const username = `${email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 20)}_${userCode}`;

  const userRes = await pool.query(
    `INSERT INTO src_users (name, email, username, password, role, business_id, user_code, is_banned)
     VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE)
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           password = EXCLUDED.password,
           role = EXCLUDED.role,
           business_id = EXCLUDED.business_id,
           is_banned = FALSE
     RETURNING id, name, email, username, role, business_id`,
    [name, email, username, hash, role, biz.id, userCode]
  );
  const user = userRes.rows[0];

  await pool.query(
    `INSERT INTO src_tenant_memberships (business_id, user_id, role, is_active)
     VALUES ($1,$2,$3,TRUE)
     ON CONFLICT (business_id, user_id) DO UPDATE
       SET role = EXCLUDED.role, is_active = TRUE, updated_at = NOW()`,
    [biz.id, user.id, role]
  );

  console.log('==============================================');
  console.log(`Tenant Admin Ready: ${biz.name} (${biz.tenant_key})`);
  console.log(`Business ID : ${biz.id}`);
  console.log(`User ID     : ${user.id}`);
  console.log(`Role        : ${user.role}`);
  console.log(`Email       : ${user.email}`);
  console.log(`Password    : ${password}`);
  console.log('==============================================');
  if (!providedPass) {
    console.log('NOTE: Save this password securely and change it after first login.');
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('CREATE_TENANT_ADMIN_ERROR:', err.message);
  process.exit(1);
});

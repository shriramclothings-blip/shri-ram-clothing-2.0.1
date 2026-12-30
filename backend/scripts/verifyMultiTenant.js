'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { pool } = require('../config/db');

async function main() {
  const b = await pool.query('SELECT id, name, slug, is_active FROM src_businesses ORDER BY id');
  console.log('BUSINESSES:', JSON.stringify(b.rows, null, 2));

  const d = await pool.query('SELECT id, business_id, host, type, is_active FROM src_domains ORDER BY id').catch(() => ({ rows: [] }));
  console.log('DOMAINS:', JSON.stringify(d.rows, null, 2));

  const p = await pool.query('SELECT COUNT(*)::int AS cnt FROM src_products WHERE deleted_at IS NULL');
  console.log('ACTIVE_PRODUCTS:', p.rows[0].cnt);

  const c = await pool.query('SELECT COUNT(*)::int AS cnt FROM src_categories');
  console.log('CATEGORIES:', c.rows[0].cnt);

  const o = await pool.query('SELECT COUNT(*)::int AS cnt FROM src_orders');
  console.log('ORDERS:', o.rows[0].cnt);

  const u = await pool.query(
    `SELECT id, email, role, business_id, is_banned FROM src_users
     WHERE role IN ('super_admin','admin','business_owner','store_admin')
     ORDER BY id`
  );
  console.log('ADMINS:', JSON.stringify(u.rows, null, 2));

  const cols = await pool.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_name IN ('src_businesses','src_categories','src_products','src_orders','src_cart','src_coupons','src_banners','src_reviews')
       AND column_name IN ('business_id','tenant_key','parent_id','product_type')
     ORDER BY table_name, column_name`
  );
  console.log('TENANT_COLUMNS:', cols.rows.map(r => `${r.table_name}.${r.column_name}`).join(', '));

  const migs = await pool.query(`SELECT name, executed_at FROM src_migrations WHERE name LIKE '%tenant%'`).catch(() => ({ rows: [] }));
  console.log('TENANT_MIGRATIONS:', migs.rows);

  process.exit(0);
}

main().catch((err) => {
  console.error('CHECK_ERROR:', err.message);
  process.exit(1);
});

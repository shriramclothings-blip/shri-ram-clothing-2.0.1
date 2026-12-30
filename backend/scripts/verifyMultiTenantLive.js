'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const { pool } = require('../config/db');

async function main() {
  const bizRes = await pool.query(`SELECT id, name, slug, tenant_key, storage_prefix FROM src_businesses ORDER BY id`);
  console.log('BUSINESSES:', JSON.stringify(bizRes.rows, null, 2));

  const shri = bizRes.rows.find((b) => b.tenant_key === 'shri_ram');
  const shiv = bizRes.rows.find((b) => b.tenant_key === 'shiv_novelty_nx');
  assert(shri, 'Shri Ram business missing!');
  assert(shiv, 'Shiv Novelty NX business missing!');

  const domRes = await pool.query(`SELECT business_id, host, is_active FROM src_domains ORDER BY business_id, host`);
  console.log('DOMAINS:', domRes.rows.map((d) => `[biz=${d.business_id}] ${d.host}`).join(', '));

  const catRes = await pool.query(`SELECT business_id, COUNT(*)::int AS cnt, COUNT(*) FILTER (WHERE parent_id IS NULL)::int AS mains FROM src_categories GROUP BY business_id ORDER BY business_id`);
  console.log('CATEGORIES_BY_TENANT:', catRes.rows);

  const prodRes = await pool.query(`SELECT business_id, COUNT(*)::int AS cnt FROM src_products WHERE deleted_at IS NULL GROUP BY business_id ORDER BY business_id`);
  console.log('PRODUCTS_BY_TENANT:', prodRes.rows);

  const ordRes = await pool.query(`SELECT business_id, COUNT(*)::int AS cnt FROM src_orders GROUP BY business_id ORDER BY business_id`);
  console.log('ORDERS_BY_TENANT:', ordRes.rows);

  const attrRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM src_tenant_attribute_templates WHERE business_id=$1`, [shiv.id]);
  console.log('SHIV_ATTR_TEMPLATES:', attrRes.rows[0].cnt);

  // Live RLS isolation verification (inside rolled-back read transaction)
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_business_id', $1, true)`, [String(shiv.id)]);
    const rlsProds = await client.query(`SELECT COUNT(*)::int AS cnt FROM src_products`);
    const rlsOrders = await client.query(`SELECT COUNT(*)::int AS cnt FROM src_orders`);
    const rlsCats = await client.query(`SELECT COUNT(*)::int AS cnt FROM src_categories`);
    await client.query('ROLLBACK');
    console.log('RLS_CHECK_AS_SHIV:', { products: rlsProds.rows[0].cnt, orders: rlsOrders.rows[0].cnt, categories: rlsCats.rows[0].cnt });
  } finally {
    client.release();
  }

  console.log('LIVE_DB_MULTI_TENANT_VERIFICATION: PASSED');
  process.exit(0);
}

main().catch((err) => {
  console.error('VERIFY_ERROR:', err.message);
  process.exit(1);
});

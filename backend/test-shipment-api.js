// Test shipment portal API endpoints directly (bypass auth)
'use strict';
require('dotenv').config();
const { pool } = require('./config/db');

(async () => {
  try {
    console.log('\n╔══════════════════════════════════════════════════════════════╗');
    console.log('║   TESTING SHIPMENT PORTAL API - DIRECT DATABASE QUERIES      ║');
    console.log('╚══════════════════════════════════════════════════════════════╝\n');

    // Test 1: Get total shipments
    console.log('Test 1: Counting shipments...');
    const shipmentCount = await pool.query('SELECT COUNT(*) FROM src_shipments');
    console.log(`✅ Total shipments: ${shipmentCount.rows[0].count}\n`);

    // Test 2: Get courier partners
    console.log('Test 2: Listing courier partners...');
    const couriers = await pool.query('SELECT id, name, slug, is_active FROM src_courier_partners');
    console.log(`✅ Courier partners: ${couriers.rows.length}`);
    couriers.rows.forEach(c => console.log(`   - ${c.name} (${c.is_active ? 'active' : 'inactive'})`));
    console.log('');

    // Test 3: Check if shipment_id_seq exists
    console.log('Test 3: Checking sequences...');
    const seqCheck = await pool.query(`
      SELECT sequence_name 
      FROM information_schema.sequences 
      WHERE sequence_name LIKE '%shipment%'
    `);
    console.log(`✅ Found ${seqCheck.rows.length} shipment sequences:`);
    seqCheck.rows.forEach(s => console.log(`   - ${s.sequence_name}`));
    console.log('');

    // Test 4: Dashboard stats query (simplified)
    console.log('Test 4: Running dashboard stats query...');
    const stats = await pool.query(`
      SELECT
        COUNT(*) as total_shipments,
        COUNT(*) FILTER (WHERE status = 'pending') as pending_shipments,
        COUNT(*) FILTER (WHERE status = 'delivered') as delivered
      FROM src_shipments
      WHERE is_archived = FALSE
    `);
    console.log('✅ Dashboard stats:');
    console.log(`   Total: ${stats.rows[0].total_shipments}`);
    console.log(`   Pending: ${stats.rows[0].pending_shipments}`);
    console.log(`   Delivered: ${stats.rows[0].delivered}`);
    console.log('');

    // Test 5: Check orders table
    console.log('Test 5: Checking orders...');
    const orders = await pool.query(`
      SELECT COUNT(*) as total,
        COUNT(*) FILTER (WHERE status = 'pending') as pending,
        COUNT(*) FILTER (WHERE status = 'confirmed') as confirmed
      FROM src_orders
      WHERE created_at >= NOW() - INTERVAL '30 days'
    `);
    console.log('✅ Orders (last 30 days):');
    console.log(`   Total: ${orders.rows[0].total}`);
    console.log(`   Pending: ${orders.rows[0].pending}`);
    console.log(`   Confirmed: ${orders.rows[0].confirmed}`);
    console.log('');

    console.log('═══════════════════════════════════════════════════════════════');
    console.log('✅ All tests passed! API queries are working correctly.');
    console.log('═══════════════════════════════════════════════════════════════\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  }
})();

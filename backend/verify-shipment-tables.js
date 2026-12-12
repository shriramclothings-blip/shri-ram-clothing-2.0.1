// Verify shipment portal tables were created
'use strict';
require('dotenv').config();
const { pool } = require('./config/db');

(async () => {
  try {
    console.log('\n🔍 Verifying shipment portal tables...\n');
    
    const tables = [
      'shipment_portal_access',
      'shipment_portal_orders',
      'shipment_portal_shipments',
      'shipment_portal_shipment_items',
      'shipment_portal_tracking_events',
      'shipment_portal_notifications',
      'shipment_portal_logistics_partners',
      'shipment_portal_settings'
    ];
    
    for (const table of tables) {
      const result = await pool.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_name = $1
        )
      `, [table]);
      
      const exists = result.rows[0].exists;
      console.log(`${exists ? '✅' : '❌'} ${table}`);
    }
    
    // Check row counts
    console.log('\n📊 Row counts:\n');
    const accessCount = await pool.query('SELECT COUNT(*) FROM shipment_portal_access');
    const ordersCount = await pool.query('SELECT COUNT(*) FROM shipment_portal_orders');
    const shipmentsCount = await pool.query('SELECT COUNT(*) FROM shipment_portal_shipments');
    
    console.log(`   shipment_portal_access: ${accessCount.rows[0].count}`);
    console.log(`   shipment_portal_orders: ${ordersCount.rows[0].count}`);
    console.log(`   shipment_portal_shipments: ${shipmentsCount.rows[0].count}`);
    
    console.log('\n✅ Verification complete!\n');
    process.exit(0);
  } catch (err) {
    console.error('❌ Verification failed:', err.message);
    process.exit(1);
  }
})();

// Verify all shipment-related tables
'use strict';
require('dotenv').config();
const { pool } = require('./config/db');

const expectedTables = [
  'src_courier_partners',
  'src_dispatch_manifests',
  'src_shipments',
  'src_shipment_items',
  'src_courier_service_configs',
  'src_shipment_tracking_events',
  'src_warehouse_tasks',
  'src_packing_records',
  'src_delivery_assignments',
  'src_delivery_attempts',
  'src_proof_of_delivery',
  'src_return_shipments',
  'src_rto_shipments',
  'src_shipment_staff_assignments',
  'src_shipment_notifications',
  'src_shipment_automation_rules',
  'src_shipment_automation_logs',
  'src_shipment_audit_logs',
  'src_shipment_whatsapp_templates',
  'src_shipment_email_templates'
];

(async () => {
  try {
    console.log('\n╔══════════════════════════════════════════════════════════════╗');
    console.log('║   SHIPMENT & LOGISTICS PORTAL - TABLE VERIFICATION           ║');
    console.log('╚══════════════════════════════════════════════════════════════╝\n');
    
    console.log(`Checking ${expectedTables.length} tables...\n`);
    
    let found = 0;
    let missing = 0;
    
    for (const table of expectedTables) {
      const result = await pool.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' AND table_name = $1
        )
      `, [table]);
      
      const exists = result.rows[0].exists;
      if (exists) {
        console.log(`✅ ${table}`);
        found++;
      } else {
        console.log(`❌ ${table}`);
        missing++;
      }
    }
    
    console.log('\n' + '─'.repeat(66));
    console.log(`📊 Summary: ${found}/${expectedTables.length} tables exist`);
    if (missing > 0) {
      console.log(`⚠️  ${missing} tables missing!`);
    }
    console.log('─'.repeat(66) + '\n');
    
    if (missing === 0) {
      console.log('✅ All shipment portal tables verified successfully!\n');
      process.exit(0);
    } else {
      console.error('❌ Some tables are missing. Re-run migration.\n');
      process.exit(1);
    }
  } catch (err) {
    console.error('❌ Verification failed:', err.message);
    process.exit(1);
  }
})();

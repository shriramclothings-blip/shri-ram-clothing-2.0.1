// List all tables in the database
'use strict';
require('dotenv').config();
const { pool } = require('./config/db');

(async () => {
  try {
    console.log('\n📋 Listing all tables in database...\n');
    
    const result = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    
    console.log(`Found ${result.rows.length} tables:\n`);
    
    const shipmentTables = [];
    const otherTables = [];
    
    result.rows.forEach(row => {
      if (row.table_name.startsWith('shipment_portal')) {
        shipmentTables.push(row.table_name);
      } else {
        otherTables.push(row.table_name);
      }
    });
    
    if (shipmentTables.length > 0) {
      console.log('✅ Shipment Portal Tables:');
      shipmentTables.forEach(t => console.log(`   - ${t}`));
      console.log('');
    } else {
      console.log('⚠️  No shipment_portal tables found!\n');
    }
    
    console.log(`Other tables (${otherTables.length} total):`);
    otherTables.slice(0, 10).forEach(t => console.log(`   - ${t}`));
    if (otherTables.length > 10) {
      console.log(`   ... and ${otherTables.length - 10} more`);
    }
    
    console.log('\n');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    console.error('Stack:', err.stack);
    process.exit(1);
  }
})();

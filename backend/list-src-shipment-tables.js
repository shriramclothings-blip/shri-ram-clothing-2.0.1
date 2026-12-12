// List src_* shipment-related tables
'use strict';
require('dotenv').config();
const { pool } = require('./config/db');

(async () => {
  try {
    console.log('\n📋 Looking for src_courier* and src_dispatch* tables...\n');
    
    const result = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      AND (table_name LIKE 'src_courier%' OR table_name LIKE 'src_dispatch%')
      ORDER BY table_name
    `);
    
    if (result.rows.length > 0) {
      console.log(`✅ Found ${result.rows.length} tables:\n`);
      result.rows.forEach(row => console.log(`   - ${row.table_name}`));
    } else {
      console.log('⚠️  No matching tables found!');
    }
    
    console.log('\n');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
})();

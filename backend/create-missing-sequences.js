// Create missing sequences for shipment portal
'use strict';
require('dotenv').config();
const { pool } = require('./config/db');
const fs = require('fs');

(async () => {
  try {
    console.log('\n🔧 Creating missing sequences...\n');
    
    const sql = fs.readFileSync('add-missing-sequences.sql', 'utf8');
    
    await pool.query(sql);
    
    console.log('✅ Sequences created successfully!\n');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
})();

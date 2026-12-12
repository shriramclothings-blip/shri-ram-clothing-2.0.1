// Test reading and parsing the migration file
'use strict';

console.log('Step 1: Script started');

try {
  require('dotenv').config();
  const fs = require('fs');
  const path = require('path');
  
  const MIGRATION_FILE = path.join(__dirname, 'migrations', '010_create_shipment_portal_tables.sql');
  
  console.log('Step 2: Migration file path:', MIGRATION_FILE);
  console.log('Step 3: Checking if file exists...');
  
  if (!fs.existsSync(MIGRATION_FILE)) {
    throw new Error('Migration file does not exist!');
  }
  
  console.log('Step 4: Reading file...');
  const sql = fs.readFileSync(MIGRATION_FILE, 'utf8');
  
  console.log('Step 5: File read successfully');
  console.log('File size:', sql.length, 'characters');
  console.log('First 200 chars:', sql.substring(0, 200));
  
  console.log('\n✅ Migration file read test passed!\n');
  process.exit(0);
} catch (err) {
  console.error('\n❌ Test failed:', err.message);
  console.error('Stack:', err.stack);
  process.exit(1);
}

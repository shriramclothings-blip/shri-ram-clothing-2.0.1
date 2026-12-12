// Simple test to isolate the import failure
'use strict';

console.log('Step 1: Script started');

try {
  console.log('Step 2: Requiring dotenv...');
  require('dotenv').config();
  console.log('Step 3: dotenv loaded');

  console.log('Step 4: Requiring fs and path...');
  const fs = require('fs');
  const path = require('path');
  console.log('Step 5: fs and path loaded');

  console.log('Step 6: Requiring db config...');
  const { pool } = require('./config/db');
  console.log('Step 7: db config loaded');

  console.log('Step 8: Checking pool object...');
  console.log('pool.query:', typeof pool.query);
  console.log('pool.connect:', typeof pool.connect);
  
  console.log('\n✅ All imports successful!\n');
  process.exit(0);
} catch (err) {
  console.error('\n❌ Import failed:', err.message);
  console.error('Stack:', err.stack);
  process.exit(1);
}

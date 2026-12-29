'use strict';

const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

let _initialized = false;

async function ensurePrivateFileTables() {
  if (_initialized) return true;
  const sqlPath = path.join(__dirname, '..', 'migrations', 'add_private_file_collection.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await pool.query(sql);
  _initialized = true;
  console.log('✅ Private File Collection tables ensured');
  return true;
}

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  ensurePrivateFileTables()
    .then(() => {
      console.log('Migration complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { ensurePrivateFileTables };

'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, '012_order_docs_fulfillment.sql'), 'utf8');
  const client = await pool.connect();
  try {
    await client.query(sql);
    await client.query(`
      CREATE TABLE IF NOT EXISTS src_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP DEFAULT NOW()
      );
      INSERT INTO src_migrations (name) VALUES ('012_order_docs_fulfillment.sql')
      ON CONFLICT (name) DO NOTHING;
    `);
    console.log('✅ Migration 012 applied successfully!');
  } catch (err) {
    console.error('❌ Migration 012 failed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    process.exit(process.exitCode || 0);
  }
}

main();

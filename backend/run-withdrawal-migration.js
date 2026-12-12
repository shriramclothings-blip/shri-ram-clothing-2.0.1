'use strict';
require('dotenv').config();
const fs   = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('render.com') || process.env.DATABASE_URL?.includes('supabase')
    ? { rejectUnauthorized: false }
    : false,
});

async function run() {
  const sql = fs.readFileSync(
    path.join(__dirname, 'migrations', 'add_influencer_withdrawals.sql'),
    'utf8'
  );
  try {
    await pool.query(sql);
    console.log('✅  Influencer withdrawal migration complete');
  } catch (err) {
    console.error('❌  Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

run();

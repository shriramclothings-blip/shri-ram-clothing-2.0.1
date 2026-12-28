#!/usr/bin/env node
/**
 * Check which database has email portal tables
 */

require('dotenv').config();
const { Client } = require('pg');

async function checkDatabase(url, name) {
  const client = new Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    const result = await client.query(`
      SELECT COUNT(*) as count
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name LIKE 'src_email%'
    `);
    
    const count = parseInt(result.rows[0].count);
    console.log(`${name}: ${count} email portal tables`);
    
    if (count > 0) {
      const tables = await client.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
          AND table_name LIKE 'src_email%'
        ORDER BY table_name
      `);
      tables.rows.forEach(t => console.log(`     • ${t.table_name}`));
    }
    
    await client.end();
    return count;
  } catch (error) {
    console.log(`${name}: ERROR - ${error.message}`);
    return 0;
  }
}

const { getConfiguredDatabaseEntries } = require('./config/dbUrls');

async function checkAll() {
  console.log('🔍 Checking all databases for email portal tables...\n');
  const dbs = getConfiguredDatabaseEntries();
  const counts = [];

  for (const db of dbs) {
    const count = await checkDatabase(db.url, db.key);
    counts.push({ key: db.key, count });
    console.log('');
  }
  
  console.log('\n' + '='.repeat(60));
  for (const { key, count } of counts) {
    if (count >= 11) console.log(`✅ ${key} is ready`);
    else console.log(`❌ ${key} needs migration`);
  }
  
  console.log('');
  process.exit(0);
}

checkAll();

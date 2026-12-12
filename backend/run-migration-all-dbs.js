// Run shipment portal migration on ALL databases
'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const MIGRATION_FILE = path.join(__dirname, 'migrations', '010_create_shipment_portal_tables.sql');

// Get all database URLs
const dbUrls = [
  process.env.DATABASE_URL_1,
  process.env.DATABASE_URL_2,
  process.env.DATABASE_URL_3,
].filter(Boolean);

function cleanUrl(raw) {
  if (!raw) return '';
  return raw
    .replace(/[?&]sslmode=[^&]*/g, '')
    .replace(/[?&]channel_binding=[^&]*/g, '')
    .replace(/\?&/, '?')
    .replace(/[?&]+$/, '');
}

function splitStatements(sql) {
  const stmts = [];
  let current = '';
  let inDollar = false;

  for (const line of sql.split('\n')) {
    const dollars = (line.match(/\$\$/g) || []).length;
    if (dollars % 2 !== 0) inDollar = !inDollar;
    current += line + '\n';
    if (!inDollar && line.trim().endsWith(';')) {
      const trimmed = current.trim();
      if (trimmed && trimmed !== ';') stmts.push(trimmed);
      current = '';
    }
  }
  if (current.trim()) stmts.push(current.trim());
  return stmts;
}

async function migrateDatabase(dbUrl, dbIndex) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`📦 DATABASE ${dbIndex}: ${dbUrl.substring(0, 60)}...`);
  console.log('='.repeat(70));
  
  const pool = new Pool({
    connectionString: cleanUrl(dbUrl),
    ssl: { rejectUnauthorized: false },
    max: 1,
    connectionTimeoutMillis: 10000,
  });

  try {
    const client = await pool.connect();
    console.log('✅ Connected');
    
    const sql = fs.readFileSync(MIGRATION_FILE, 'utf8');
    const statements = splitStatements(sql).filter(s => {
      const noComment = s.replace(/--[^\n]*/g, '').trim();
      return noComment.length > 1;
    });
    
    console.log(`📋 ${statements.length} statements to execute`);
    
    let executed = 0;
    let skipped = 0;
    let errors = 0;
    
    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i];
      try {
        await client.query(stmt);
        executed++;
      } catch (err) {
        const benign = ['42P07', '42710', '23505', '42701'];
        if (benign.includes(err.code)) {
          skipped++;
        } else {
          errors++;
          console.error(`❌ [${i + 1}] ${err.code}: ${err.message.substring(0, 80)}`);
        }
      }
    }
    
    client.release();
    await pool.end();
    
    console.log(`\n✅ DB${dbIndex} - Executed: ${executed}, Skipped: ${skipped}, Errors: ${errors}`);
    return { success: true, executed, skipped, errors };
    
  } catch (err) {
    console.error(`❌ DB${dbIndex} - Connection failed: ${err.message}`);
    await pool.end().catch(() => {});
    return { success: false, error: err.message };
  }
}

(async () => {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║   SHIPMENT PORTAL MIGRATION - ALL DATABASES                  ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  
  const results = [];
  for (let i = 0; i < dbUrls.length; i++) {
    const result = await migrateDatabase(dbUrls[i], i + 1);
    results.push(result);
  }
  
  console.log('\n' + '='.repeat(70));
  console.log('📊 MIGRATION SUMMARY');
  console.log('='.repeat(70));
  
  results.forEach((r, i) => {
    if (r.success) {
      console.log(`DB${i + 1}: ✅ Success (${r.executed} executed, ${r.skipped} skipped, ${r.errors} errors)`);
    } else {
      console.log(`DB${i + 1}: ❌ Failed - ${r.error}`);
    }
  });
  
  console.log('\n✅ All databases processed!\n');
  process.exit(0);
})();

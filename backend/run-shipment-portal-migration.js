// ═══════════════════════════════════════════════════════════════════════════════
// NOREN SHIPMENT & LOGISTICS PORTAL — DATABASE MIGRATION RUNNER (v2)
// Idempotent: safe to re-run. Executes each statement individually so a
// failure doesn't roll back the entire migration.
// ═══════════════════════════════════════════════════════════════════════════════

'use strict';

// Global error handlers to catch any unhandled errors
process.on('uncaughtException', (err) => {
  console.error('\n❌ UNCAUGHT EXCEPTION:', err.message);
  console.error('Stack:', err.stack);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('\n❌ UNHANDLED REJECTION:', reason);
  process.exit(1);
});

console.log('Loading dotenv...');
require('dotenv').config();
console.log('Dotenv loaded');

console.log('Loading modules...');
const fs   = require('fs');
const path = require('path');
console.log('fs and path loaded');

console.log('Loading database pool...');
const { pool } = require('./config/db');
console.log('Database pool loaded');

const MIGRATION_FILE = path.join(__dirname, 'migrations', '010_create_shipment_portal_tables.sql');

// Split SQL into individual statements (handles $$ block bodies)
function splitStatements(sql) {
  const stmts = [];
  let current = '';
  let inDollar = false;

  for (const line of sql.split('\n')) {
    // Track $$ quoting (plpgsql function bodies)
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

async function run() {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║   NOREN SHIPMENT & LOGISTICS PORTAL — DATABASE MIGRATION     ║');
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  const sql = fs.readFileSync(MIGRATION_FILE, 'utf8');
  const statements = splitStatements(sql).filter(s => {
    // Skip pure comments and blank lines
    const noComment = s.replace(/--[^\n]*/g, '').trim();
    return noComment.length > 1;
  });

  console.log(`📋 ${statements.length} statements to execute\n`);

  const client = await pool.connect();
  let executed = 0;
  let skipped  = 0;
  let errors   = 0;

  try {
    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i];
      // A label for logging: first meaningful word + table name heuristic
      const label = stmt.substring(0, 80).replace(/\n/g, ' ').trim() + (stmt.length > 80 ? '…' : '');

      try {
        await client.query(stmt);
        executed++;
        if (process.env.MIGRATION_VERBOSE === 'true') {
          console.log(`  ✅ [${i + 1}/${statements.length}] ${label}`);
        }
      } catch (err) {
        const benign = [
          '42P07', // relation already exists
          '42710', // object already exists (index/constraint)
          '23505', // unique violation (seed insert on conflict should use ON CONFLICT)
          '42701', // column already exists
        ];

        if (benign.includes(err.code)) {
          skipped++;
          if (process.env.MIGRATION_VERBOSE === 'true') {
            console.log(`  ⚠️  [${i + 1}/${statements.length}] SKIP (${err.code}): ${label}`);
          }
        } else {
          errors++;
          console.error(`\n  ❌ [${i + 1}/${statements.length}] ERROR ${err.code}: ${err.message}`);
          console.error(`     Statement: ${label}`);
        }
      }
    }
  } finally {
    client.release();
  }

  console.log('\n──────────────────────────────────────────────────────────────');
  console.log(`  Executed : ${executed}`);
  console.log(`  Skipped  : ${skipped}  (already existed)`);
  console.log(`  Errors   : ${errors}`);
  console.log('──────────────────────────────────────────────────────────────\n');

  if (errors > 0) {
    console.error('❌ Migration completed with errors. Review output above.\n');
    process.exit(1);
  } else {
    console.log('✅ Migration completed successfully!\n');
    console.log('📌 Next steps:');
    console.log('   1. Restart backend:   cd backend && npm start');
    console.log('   2. Install portal:    cd shipment-portal && npm install');
    console.log('   3. Start portal:      cd shipment-portal && npm run dev');
    console.log('   4. Open browser:      http://localhost:5174\n');
    process.exit(0);
  }
}

// Wrap in async IIFE with proper error handling
(async () => {
  try {
    await run();
  } catch (err) {
    console.error('\n❌ FATAL ERROR:', err.message);
    console.error('Stack trace:', err.stack);
    process.exit(1);
  }
})();

'use strict';
/**
 * Safe runner for Migration 011 (Multi-Tenant Isolation)
 * Usage:
 *   node migrations/runMultiTenantMigration.js
 *   node migrations/runMultiTenantMigration.js --dry-run
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const sqlPath = path.join(__dirname, '011_multi_tenant_isolation.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log(`🔧 Multi-Tenant Migration Runner (${dryRun ? 'DRY RUN' : 'APPLY'})`);
  console.log(`📄 File: ${sqlPath} (${sql.length} bytes)`);

  if (dryRun) {
    console.log('✅ Dry run succeeded — SQL file loaded and readable. No DB changes made.');
    process.exit(0);
  }

  const client = await pool.connect();
  try {
    await client.query(sql);
    await client.query(`
      CREATE TABLE IF NOT EXISTS src_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP DEFAULT NOW()
      );
      INSERT INTO src_migrations (name)
      VALUES ('011_multi_tenant_isolation.sql')
      ON CONFLICT (name) DO NOTHING;
    `);
    console.log('✅ Migration 011 applied successfully!');
  } catch (err) {
    console.error('❌ Migration failed (rolled back):', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    process.exit(process.exitCode || 0);
  }
}

main();

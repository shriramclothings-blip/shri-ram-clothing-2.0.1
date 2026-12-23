/**
 * broadcastMigrations.js
 * ──────────────────────────────────────────────────────────────────────────────
 * Runs critical migrations on EVERY configured Neon database, not just the
 * current primary.  This is essential because the 3-DB failover system means
 * any of the three databases can become active at any time.
 *
 * Usage (called automatically by autoMigrate.js at server startup):
 *   const { broadcastMigrations } = require('./migrations/broadcastMigrations');
 *   await broadcastMigrations();
 *
 * Also runnable manually:
 *   node backend/migrations/broadcastMigrations.js
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs   = require('fs');
const path = require('path');
const { Pool } = require('pg');

// ── Build a one-off Pool for each raw DB URL ───────────────────────────────────
const RAW_URLS = [
  process.env.DATABASE_URL_1,
  process.env.DATABASE_URL_2,
  process.env.DATABASE_URL_3,
].filter(Boolean);

function cleanUrl(raw) {
  return raw
    .replace(/[?&]sslmode=[^&]*/g, '')
    .replace(/[?&]channel_binding=[^&]*/g, '')
    .replace(/\?&/, '?')
    .replace(/[?&]+$/, '');
}

function makeDirectPool(url) {
  return new Pool({
    connectionString: cleanUrl(url),
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
  });
}

// ── The migrations to broadcast to every database ──────────────────────────────
const BROADCAST_MIGRATIONS = [
  'ensure_fashion_tables_all_dbs.sql',
  'upgrade_size_management_system.sql',
  'relax_variant_size_constraint.sql',
  'upgrade_enterprise_pos_desktop.sql',
  'upgrade_enterprise_pos_v2.sql',
  'add_store_counter_billing_addresses.sql',
  'add_pos_release_feed_columns.sql',
  'upgrade_whatsapp_pos_dual_mode.sql',
  'upgrade_unique_6char_product_id.sql',
  'upgrade_colour_size_variants.sql',
  'upgrade_shipping_ecosystem.sql',
  'fix_src_users_role_check_and_inf_comm.sql',
  'add_mobile_admin_ecosystem.sql',
  'add_mobile_releases_and_pricing.sql',
  'add_qr_only_shipping_labels.sql',
  'add_centralized_id_card_system.sql',
  'add_employee_privilege_program.sql',
  'add_employee_communications.sql',
  'fix_online_urls.sql',
];

async function runSqlOnPool(sql, dbPool, label) {
  // Execute statement by statement with $$ block awareness
  const statements = [];
  let current = '';
  let inDollarQuote = false;
  let dollarTag = '';

  for (const line of sql.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('--') || trimmed.length === 0) continue;

    const matches = line.match(/\$(\w*)\$/g);
    if (matches) {
      for (const m of matches) {
        if (!inDollarQuote) { inDollarQuote = true; dollarTag = m; }
        else if (m === dollarTag) { inDollarQuote = false; dollarTag = ''; }
      }
    }

    current += line + '\n';
    if (!inDollarQuote && trimmed.endsWith(';')) {
      if (current.trim().length > 4) statements.push(current.trim());
      current = '';
    }
  }
  if (current.trim().length > 4) statements.push(current.trim());

  let ok = 0, skipped = 0;
  for (const stmt of statements) {
    if (stmt.startsWith('--') || stmt.length < 5) continue;
    try {
      await dbPool.query(stmt);
      ok++;
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('already exists') || msg.includes('does not exist') || msg.includes('duplicate')) {
        skipped++;
      } else {
        console.warn(`  ⚠️  [${label}] stmt warning: ${msg.split('\n')[0]}`);
      }
    }
  }
  return { ok, skipped };
}

async function runOnDatabase(url, dbIndex) {
  const label = `DB${dbIndex + 1}`;
  const dbPool = makeDirectPool(url);

  try {
    // Ensure migrations tracking table exists
    await dbPool.query(`
      CREATE TABLE IF NOT EXISTS src_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP DEFAULT NOW()
      )
    `);

    for (const migFile of BROADCAST_MIGRATIONS) {
      const filePath = path.join(__dirname, migFile);
      if (!fs.existsSync(filePath)) {
        console.warn(`  ⚠️  [${label}] Migration file not found: ${migFile}`);
        continue;
      }

      // Always re-run ensure_fashion_tables_all_dbs.sql (it's fully idempotent)
      // — do NOT skip based on src_migrations, so it fixes any DB that missed it.
      const sql = fs.readFileSync(filePath, 'utf8');
      console.log(`  🔄 [${label}] Applying: ${migFile}`);
      const result = await runSqlOnPool(sql, dbPool, label);
      console.log(`  ✅ [${label}] Done: ${migFile} (${result.ok} stmts applied, ${result.skipped} already exist)`);

      // Record in migrations table (idempotent)
      await dbPool.query(
        `INSERT INTO src_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [migFile]
      );
    }
  } catch (err) {
    console.error(`  ❌ [${label}] Fatal error: ${err.message}`);
  } finally {
    await dbPool.end().catch(() => {});
  }
}

async function broadcastMigrations() {
  if (RAW_URLS.length === 0) {
    console.warn('⚠️  broadcastMigrations: No DATABASE_URL_* env vars found — skipping');
    return;
  }

  console.log(`🌐 Broadcasting migrations to ${RAW_URLS.length} database(s)...`);

  // Run on all DBs in parallel
  await Promise.allSettled(
    RAW_URLS.map((url, i) => runOnDatabase(url, i))
  );

  console.log('✅ Broadcast migrations complete');
}

module.exports = { broadcastMigrations };

// Allow direct execution
if (require.main === module) {
  broadcastMigrations()
    .then(() => { console.log('\n✅ All databases synced.'); process.exit(0); })
    .catch(err => { console.error('Fatal:', err.message); process.exit(1); });
}

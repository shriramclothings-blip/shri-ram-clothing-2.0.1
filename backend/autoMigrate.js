/**
 * Auto-Migration Runner
 * Automatically runs pending migrations on server startup
 * Safe to run multiple times - skips already executed migrations
 */

const fs = require('fs');
const path = require('path');
const { pool } = require('./config/db');

// ─── Generic migration runner (shared by all migrations) ─────────────────────
async function runMigrationFile(migrationFile) {
  const MIGRATION_PATH = path.join(__dirname, 'migrations', migrationFile);
  if (!fs.existsSync(MIGRATION_PATH)) {
    console.warn(`⚠️  Migration file not found: ${MIGRATION_PATH}`);
    return false;
  }

  const checkRes = await pool.query(
    'SELECT id FROM src_migrations WHERE name = $1',
    [migrationFile]
  );
  if (checkRes.rows.length > 0) {
    console.log(`✅ Migration already executed — skipping: ${migrationFile}`);
    return true;
  }

  console.log(`🚀 Running migration: ${migrationFile}...`);
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

  try {
    await pool.query(sql);
    console.log(`✅ Migration executed: ${migrationFile}`);
  } catch (err) {
    // Fallback: statement-by-statement with $$ awareness
    console.log(`⚠️  Batch execution failed for ${migrationFile}, trying statement-by-statement...`);
    const statements = [];
    let current = '';
    let inDollarQuote = false;
    let dollarTag = '';

    for (const line of sql.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('--') || trimmed.length === 0) continue;
      const dollarMatches = line.match(/\$(\w*)\$/g);
      if (dollarMatches) {
        for (const match of dollarMatches) {
          if (!inDollarQuote) { inDollarQuote = true; dollarTag = match; }
          else if (match === dollarTag) { inDollarQuote = false; dollarTag = ''; }
        }
      }
      current += line + '\n';
      if (!inDollarQuote && trimmed.endsWith(';')) {
        if (current.trim().length > 0) statements.push(current.trim());
        current = '';
      }
    }
    if (current.trim().length > 0) statements.push(current.trim());

    let created = 0;
    for (const statement of statements) {
      if (statement.startsWith('--') || statement.length < 5) continue;
      try {
        await pool.query(statement);
        if (statement.toUpperCase().includes('CREATE TABLE')) created++;
      } catch (stmtErr) {
        const msg = stmtErr.message;
        if (!msg.includes('already exists') && !msg.includes('does not exist')) {
          console.warn(`Migration warning (${migrationFile}):`, msg.split('\n')[0]);
        }
      }
    }
    console.log(`✅ Migration completed (${created} tables created): ${migrationFile}`);
  }

  await pool.query(
    'INSERT INTO src_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
    [migrationFile]
  );
  console.log(`✅ Migration recorded: ${migrationFile}`);
  return true;
}

async function autoMigrate() {
  console.log('🔄 Checking for pending migrations...');

  try {
    // Ensure migrations tracking table exists
    await pool.query(`
      CREATE TABLE IF NOT EXISTS src_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // ── Ordered list of all migrations (run on primary DB) ────────────────
    const MIGRATIONS = [
      'fix_sequence_sync.sql',          // must run first — resets all PK sequences
      'expand_segment_gender_columns.sql',
      '007_create_email_portal_tables.sql',
      '009_create_pos_integration_tables.sql',
      'add_influencer_withdrawals.sql',
      'add_withdrawal_processed_at.sql',
      'upgrade_fashion_commerce_engine.sql',
      'upgrade_size_management_system.sql',
      'relax_variant_size_constraint.sql',
      'fix_payment_status_constraint.sql',
      'upgrade_enterprise_pos_desktop.sql',
      'upgrade_enterprise_pos_v2.sql',
      'add_store_counter_billing_addresses.sql',
      'add_pos_release_feed_columns.sql',
      'upgrade_whatsapp_pos_dual_mode.sql',
      'upgrade_unique_6char_product_id.sql',
      'upgrade_colour_size_variants.sql',
      'fix_variant_colour_uniqueness.sql',
      'upgrade_shipping_ecosystem.sql',
      'fix_src_users_role_check_and_inf_comm.sql',
      'add_mobile_admin_ecosystem.sql',
      'add_mobile_releases_and_pricing.sql',
      'add_qr_only_shipping_labels.sql',
      'add_centralized_id_card_system.sql',
      'add_employee_privilege_program.sql',
      'add_private_file_collection.sql',
    ];

    for (const m of MIGRATIONS) {
      await runMigrationFile(m).catch(err =>
        console.warn(`⚠️  Migration ${m} skipped:`, err.message)
      );
    }

    // ── CRITICAL: Broadcast new-feature tables to ALL databases ───────────
    // The multi-DB failover means any of DB1/DB2/DB3/DB4/... can become active
    // at any time. New tables (recommendation engine, homepage CMS, outfit
    // combos, etc.) must exist on EVERY database or the app crashes on failover.
    try {
      const { broadcastMigrations } = require('./migrations/broadcastMigrations');
      await broadcastMigrations();
    } catch (broadcastErr) {
      console.warn('⚠️  Broadcast migrations warning (non-fatal):', broadcastErr.message);
    }

    return true;

  } catch (error) {
    console.error('❌ Auto-migration error:', error.message);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// LEGACY COMPAT — keep the old single-migration path working for callers that
// import autoMigrate.js directly.  The new code runs everything above.
// ─────────────────────────────────────────────────────────────────────────────
async function _legacyEmailPortalMigrate() {
  console.log('🔄 Checking for pending migrations...');

  try {
    // Ensure migrations tracking table exists
    await pool.query(`
      CREATE TABLE IF NOT EXISTS src_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // Check if email portal migration already executed
    const MIGRATION_FILE = '007_create_email_portal_tables.sql';
    const checkRes = await pool.query(
      'SELECT id FROM src_migrations WHERE name = $1',
      [MIGRATION_FILE]
    );

    if (checkRes.rows.length > 0) {
      console.log('✅ Email portal migration already executed - skipping');
      return true;
    }

    // Run the migration
    console.log('🚀 Running email portal migration...');
    const MIGRATION_PATH = path.join(__dirname, 'migrations', MIGRATION_FILE);
    
    if (!fs.existsSync(MIGRATION_PATH)) {
      console.warn('⚠️  Migration file not found:', MIGRATION_PATH);
      return false;
    }

    const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
    
    // Execute entire SQL file at once to preserve complex statements
    // This is safer than splitting as it respects triggers, functions, etc.
    try {
      await pool.query(sql);
      console.log('✅ Email portal migration executed successfully');
    } catch (err) {
      // If batch execution fails, try individual statements (fallback)
      console.log('⚠️  Batch execution failed, trying statement-by-statement...');
      
      // Better splitting that respects $$ delimiters and function bodies
      const statements = [];
      let current = '';
      let inDollarQuote = false;
      let dollarTag = '';
      
      for (const line of sql.split('\n')) {
        const trimmed = line.trim();
        
        // Skip comments
        if (trimmed.startsWith('--') || trimmed.length === 0) {
          continue;
        }
        
        // Track $$ or $tag$ delimiters for functions/triggers
        const dollarMatches = line.match(/\$(\w*)\$/g);
        if (dollarMatches) {
          for (const match of dollarMatches) {
            if (!inDollarQuote) {
              inDollarQuote = true;
              dollarTag = match;
            } else if (match === dollarTag) {
              inDollarQuote = false;
              dollarTag = '';
            }
          }
        }
        
        current += line + '\n';
        
        // Only split on ; if not inside a dollar-quoted block
        if (!inDollarQuote && trimmed.endsWith(';')) {
          if (current.trim().length > 0) {
            statements.push(current.trim());
          }
          current = '';
        }
      }
      
      // Add any remaining statement
      if (current.trim().length > 0) {
        statements.push(current.trim());
      }

      let created = 0;
      for (const statement of statements) {
        if (statement.startsWith('--') || statement.length < 5) continue;
        
        try {
          await pool.query(statement);
          if (statement.toUpperCase().includes('CREATE TABLE')) created++;
        } catch (err) {
          // Only log unexpected errors
          const msg = err.message;
          if (!msg.includes('already exists') && !msg.includes('does not exist')) {
            console.warn('Migration warning:', msg.split('\n')[0]);
          }
        }
      }
      
      console.log(`✅ Migration completed (${created} tables created)`);
    }

    // Mark as executed
    await pool.query(
      'INSERT INTO src_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
      [MIGRATION_FILE]
    );

    console.log('✅ Email portal migration recorded');
    return true;

  } catch (error) {
    console.error('❌ Auto-migration error:', error.message);
    return false;
  }
}

module.exports = { autoMigrate };

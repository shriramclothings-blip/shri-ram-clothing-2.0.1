/**
 * AUTOMATIC INVOICE SYSTEM SETUP
 * Uses the existing smart failover pool from db.js
 * Tries each database, skips quota-exceeded ones
 * Auto-syncs when previously failed databases recover
 */

const { Pool } = require('pg');

// ── Reuse the same URL cleaning logic as db.js ─────────────────────────────
function cleanUrl(raw) {
  if (!raw) return '';
  return raw
    .replace(/[?&]sslmode=[^&]*/g, '')
    .replace(/[?&]channel_binding=[^&]*/g, '')
    .replace(/\?&/, '?')
    .replace(/[?&]+$/, '');
}

function isQuotaError(err) {
  if (!err) return false;
  return /quota|compute time|upgrade your plan|suspended|exceeded|project is disabled/i
    .test(err.message || '');
}

// ── Run setup SQL on a single client ──────────────────────────────────────
async function runSetupOnClient(client) {
  // 1. Add invoice columns to src_orders (safe - IF NOT EXISTS)
  await client.query(`
    ALTER TABLE src_orders
      ADD COLUMN IF NOT EXISTS invoice_number       VARCHAR(20),
      ADD COLUMN IF NOT EXISTS invoice_generated_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS invoice_token        VARCHAR(255),
      ADD COLUMN IF NOT EXISTS invoice_qr_data      TEXT;
  `);

  // 2. Add unique constraints only if not present
  await client.query(`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'src_orders_invoice_number_key'
      ) THEN
        ALTER TABLE src_orders ADD CONSTRAINT src_orders_invoice_number_key UNIQUE (invoice_number);
      END IF;
    END $$;
  `);

  await client.query(`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'src_orders_invoice_token_key'
      ) THEN
        ALTER TABLE src_orders ADD CONSTRAINT src_orders_invoice_token_key UNIQUE (invoice_token);
      END IF;
    END $$;
  `);

  // 3. Tracking + settings tables
  await client.query(`
    CREATE TABLE IF NOT EXISTS src_invoice_downloads (
      id            SERIAL PRIMARY KEY,
      order_id      INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
      invoice_number VARCHAR(20) NOT NULL,
      downloaded_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
      download_type VARCHAR(20) NOT NULL,
      ip_address    VARCHAR(60),
      user_agent    TEXT,
      downloaded_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS src_invoice_admin_logs (
      id             SERIAL PRIMARY KEY,
      admin_id       INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
      invoice_number VARCHAR(20) NOT NULL,
      order_id       INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
      action         VARCHAR(50) NOT NULL,
      details        JSONB,
      ip_address     VARCHAR(60),
      created_at     TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS src_company_settings (
      id               SERIAL PRIMARY KEY,
      company_name     VARCHAR(255) DEFAULT 'Shri Ram Clothings',
      company_tagline  VARCHAR(255) DEFAULT 'STYLE | COMFORT | CONFIDENCE',
      logo_url         TEXT,
      signature_url    TEXT,
      address          TEXT    DEFAULT 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001',
      phone            VARCHAR(20)  DEFAULT '+91 79846 26447',
      email            VARCHAR(100) DEFAULT 'support@shriramclothings.in',
      website          VARCHAR(255) DEFAULT 'www.shriramclothings.in',
      gstin            VARCHAR(20),
      pan              VARCHAR(20),
      invoice_footer   TEXT    DEFAULT 'Thank you for shopping with Shri Ram Clothings!',
      invoice_prefix   VARCHAR(10)  DEFAULT 'INV',
      updated_at       TIMESTAMP DEFAULT NOW()
    );

    INSERT INTO src_company_settings (company_name, company_tagline, address, phone, email, website, invoice_footer)
    SELECT
      'Shri Ram Clothings',
      'STYLE | COMFORT | CONFIDENCE',
      'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001',
      '+91 79846 26447',
      'support@shriramclothings.in',
      'www.shriramclothings.in',
      'Thank you for shopping with Shri Ram Clothings!'
    WHERE NOT EXISTS (SELECT 1 FROM src_company_settings LIMIT 1);

    UPDATE src_company_settings
       SET company_name    = 'Shri Ram Clothings',
           company_tagline = 'STYLE | COMFORT | CONFIDENCE',
           address         = CASE WHEN address IS NULL OR address ILIKE '%SURAT%' OR address ILIKE '%NOREN%' THEN 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001' ELSE address END,
           email           = CASE WHEN email IS NULL OR email ILIKE '%noren%' THEN 'support@shriramclothings.in' ELSE email END,
           website         = CASE WHEN website IS NULL OR website ILIKE '%noren%' THEN 'www.shriramclothings.in' ELSE website END,
           invoice_footer  = CASE WHEN invoice_footer IS NULL OR invoice_footer ILIKE '%noren%' THEN 'Thank you for shopping with Shri Ram Clothings!' ELSE invoice_footer END,
           updated_at      = NOW()
     WHERE company_name ILIKE '%noren%' OR email ILIKE '%noren%' OR website ILIKE '%noren%';
  `);

  // 4. Invoice number generator function
  await client.query(`
    CREATE OR REPLACE FUNCTION generate_invoice_number()
    RETURNS VARCHAR(20) AS $$
    DECLARE
      prefix        VARCHAR(10) := 'INV';
      timestamp_part VARCHAR(10);
      random_part   VARCHAR(5);
      new_num       VARCHAR(20);
      attempt       INTEGER := 0;
    BEGIN
      LOOP
        timestamp_part := TO_CHAR(NOW(), 'YYMMDDHH24');
        random_part    := LPAD(FLOOR(RANDOM() * 10000)::TEXT, 4, '0');
        new_num        := prefix || '-' || timestamp_part || random_part;
        EXIT WHEN NOT EXISTS (SELECT 1 FROM src_orders WHERE invoice_number = new_num);
        attempt := attempt + 1;
        IF attempt >= 10 THEN
          RAISE EXCEPTION 'Cannot generate unique invoice number';
        END IF;
      END LOOP;
      RETURN new_num;
    END;
    $$ LANGUAGE plpgsql;
  `);

  // 5. Trigger function + trigger
  await client.query(`
    CREATE OR REPLACE FUNCTION auto_generate_invoice()
    RETURNS TRIGGER AS $$
    BEGIN
      -- Always assign invoice number on insert if missing
      IF NEW.invoice_number IS NULL THEN
        NEW.invoice_number       := generate_invoice_number();
        NEW.invoice_generated_at := NOW();
      END IF;
      -- Refresh timestamp when payment status changes
      IF TG_OP = 'UPDATE'
         AND OLD.payment_status IS DISTINCT FROM NEW.payment_status THEN
        NEW.invoice_generated_at := NOW();
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `);

  await client.query(`DROP TRIGGER IF EXISTS trigger_auto_generate_invoice ON src_orders;`);
  await client.query(`
    CREATE TRIGGER trigger_auto_generate_invoice
      BEFORE INSERT OR UPDATE ON src_orders
      FOR EACH ROW EXECUTE FUNCTION auto_generate_invoice();
  `);

  // 6. Back-fill invoices for any existing orders that have none
  await client.query(`
    DO $$
    DECLARE
      rec RECORD;
    BEGIN
      FOR rec IN
        SELECT id FROM src_orders WHERE invoice_number IS NULL ORDER BY id
      LOOP
        UPDATE src_orders
           SET invoice_number       = generate_invoice_number(),
               invoice_generated_at = created_at
         WHERE id = rec.id;
      END LOOP;
    END $$;
  `);

  // 7. Indexes for fast lookups
  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_orders_invoice_number ON src_orders(invoice_number);
    CREATE INDEX IF NOT EXISTS idx_orders_invoice_token  ON src_orders(invoice_token);
  `);
}

// ── Try to setup one database URL ─────────────────────────────────────────
async function setupOneDb(label, rawUrl) {
  const pool = new Pool({
    connectionString: cleanUrl(rawUrl),
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 10000,
  });

  let client;
  try {
    client = await pool.connect();
    await runSetupOnClient(client);

    // Count how many orders now have invoices
    const { rows } = await client.query(
      `SELECT COUNT(*) AS total,
              COUNT(invoice_number) AS with_inv
       FROM src_orders`
    );
    console.log(
      `✅ ${label}: invoice system ready` +
      ` (${rows[0].with_inv}/${rows[0].total} orders have invoices)`
    );
    return { success: true };

  } catch (err) {
    if (isQuotaError(err)) {
      console.warn(`⚠️  ${label}: quota exceeded – skipping (will retry later)`);
      return { success: false, quota: true };
    }
    console.error(`❌ ${label}: setup error – ${err.message}`);
    return { success: false, error: err.message };
  } finally {
    if (client) client.release();
    await pool.end().catch(() => {});
  }
}

// ── Main entry: try all databases, skip quota-exceeded ones ───────────────
async function autoSetup() {
  const dbs = [
    { label: 'DB1', url: process.env.DATABASE_URL_1 },
    { label: 'DB2', url: process.env.DATABASE_URL_2 },
    { label: 'DB3', url: process.env.DATABASE_URL_3 },
  ].filter(d => d.url);

  if (dbs.length === 0) {
    console.warn('⚠️  No database URLs configured – invoice setup skipped');
    return;
  }

  console.log('\n🔧 Auto-checking invoice system...\n');

  let anySuccess = false;
  const failed = [];

  for (const db of dbs) {
    const result = await setupOneDb(db.label, db.url);
    if (result.success) {
      anySuccess = true;
    } else {
      failed.push(db);
    }
  }

  if (anySuccess) {
    console.log('\n✅ Invoice system ready\n');
  } else {
    console.warn('\n⚠️  Invoice system could not be setup on any database\n');
  }

  // ── Retry failed databases every 30 minutes ──────────────────────────
  if (failed.length > 0) {
    console.log(`🔁 Will retry ${failed.length} failed database(s) every 30 minutes...`);

    setInterval(async () => {
      console.log('\n🔁 Retrying invoice setup on previously failed databases...');
      for (const db of failed) {
        const result = await setupOneDb(db.label, db.url);
        if (result.success) {
          // Remove from failed list
          const idx = failed.indexOf(db);
          if (idx > -1) failed.splice(idx, 1);
          console.log(`✅ ${db.label} recovered – invoice system synced`);
        }
      }
    }, 30 * 60 * 1000); // 30 minutes
  }
}

module.exports = { autoSetup };

// Allow running directly: node backend/auto-setup-invoice-system.js
if (require.main === module) {
  autoSetup()
    .then(() => process.exit(0))
    .catch(err => { console.error(err); process.exit(1); });
}

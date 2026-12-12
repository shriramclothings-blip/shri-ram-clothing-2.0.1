/**
 * COMPLETE INVOICE SYSTEM SETUP FOR PRODUCTION
 * Run this ONCE after deployment: node backend/complete-invoice-setup-production.js
 * 
 * This script:
 * 1. Adds invoice columns to src_orders table
 * 2. Creates invoice tracking tables
 * 3. Creates invoice generation function
 * 4. Creates automatic invoice trigger
 * 5. Generates invoices for existing orders
 */

require('dotenv').config();
const { Pool } = require('pg');

const databases = [
  { name: 'DATABASE_URL_1', url: process.env.DATABASE_URL_1 },
  { name: 'DATABASE_URL_2', url: process.env.DATABASE_URL_2 },
  { name: 'DATABASE_URL_3', url: process.env.DATABASE_URL_3 }
];

async function setupDatabase(dbName, dbUrl) {
  if (!dbUrl) {
    console.log(`⏭️  Skipping ${dbName} (not configured)\n`);
    return { success: false, skipped: true };
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
  });

  const client = await pool.connect();

  try {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`🔧 SETTING UP ${dbName}`);
    console.log('='.repeat(70));

    // ═══════════════════════════════════════════════════════════════
    // STEP 1: Add invoice columns to src_orders
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 1: Add invoice columns to src_orders');
    console.log('─'.repeat(70));

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_number') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_number VARCHAR(20) UNIQUE;
          RAISE NOTICE 'Added column: invoice_number';
        ELSE
          RAISE NOTICE 'Column invoice_number already exists';
        END IF;
      END $$;
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_generated_at') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_generated_at TIMESTAMP;
          RAISE NOTICE 'Added column: invoice_generated_at';
        ELSE
          RAISE NOTICE 'Column invoice_generated_at already exists';
        END IF;
      END $$;
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_token') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_token VARCHAR(255) UNIQUE;
          RAISE NOTICE 'Added column: invoice_token';
        ELSE
          RAISE NOTICE 'Column invoice_token already exists';
        END IF;
      END $$;
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_qr_data') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_qr_data TEXT;
          RAISE NOTICE 'Added column: invoice_qr_data';
        ELSE
          RAISE NOTICE 'Column invoice_qr_data already exists';
        END IF;
      END $$;
    `);

    console.log('✅ Invoice columns added/verified');

    // ═══════════════════════════════════════════════════════════════
    // STEP 2: Create invoice downloads tracking table
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 2: Create invoice tracking tables');
    console.log('─'.repeat(70));

    await client.query(`
      CREATE TABLE IF NOT EXISTS src_invoice_downloads (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
        invoice_number VARCHAR(20) NOT NULL,
        downloaded_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
        download_type VARCHAR(20) NOT NULL CHECK (download_type IN ('pdf', 'email', 'whatsapp', 'admin')),
        ip_address VARCHAR(60),
        user_agent TEXT,
        downloaded_at TIMESTAMP DEFAULT NOW()
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_invoice_downloads_order ON src_invoice_downloads(order_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_invoice_downloads_invoice_num ON src_invoice_downloads(invoice_number)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS src_invoice_admin_logs (
        id SERIAL PRIMARY KEY,
        admin_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
        invoice_number VARCHAR(20) NOT NULL,
        order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
        action VARCHAR(50) NOT NULL,
        details JSONB,
        ip_address VARCHAR(60),
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_invoice_admin_logs_invoice ON src_invoice_admin_logs(invoice_number)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS src_company_settings (
        id SERIAL PRIMARY KEY,
        company_name VARCHAR(255) DEFAULT 'NOREN Fashion',
        company_tagline VARCHAR(255) DEFAULT 'Premium Fashion & Lifestyle',
        logo_url TEXT,
        signature_url TEXT,
        address TEXT DEFAULT 'SURAT, GUJARAT - 395001, INDIA',
        phone VARCHAR(20) DEFAULT '+91 798 462 6447',
        email VARCHAR(100) DEFAULT 'supportnoren1@gmail.com',
        website VARCHAR(255) DEFAULT 'www.norenfastion.shop',
        gstin VARCHAR(20),
        pan VARCHAR(20),
        bank_name VARCHAR(100),
        bank_account VARCHAR(50),
        bank_ifsc VARCHAR(20),
        terms_conditions TEXT,
        invoice_footer TEXT DEFAULT 'Thank you for shopping with us!',
        invoice_prefix VARCHAR(10) DEFAULT 'INV',
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);

    await client.query(`
      INSERT INTO src_company_settings (company_name, company_tagline)
      SELECT 'NOREN Fashion', 'Premium Fashion & Lifestyle'
      WHERE NOT EXISTS (SELECT 1 FROM src_company_settings LIMIT 1);
    `);

    console.log('✅ Tracking tables created/verified');

    // ═══════════════════════════════════════════════════════════════
    // STEP 3: Create invoice generation function
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 3: Create invoice generation function');
    console.log('─'.repeat(70));

    await client.query(`
      CREATE OR REPLACE FUNCTION generate_invoice_number()
      RETURNS VARCHAR(20) AS $$
      DECLARE
        prefix VARCHAR(10);
        timestamp_part VARCHAR(10);
        random_part VARCHAR(5);
        new_invoice_number VARCHAR(20);
        max_attempts INTEGER := 10;
        attempt INTEGER := 0;
      BEGIN
        BEGIN
          SELECT invoice_prefix INTO prefix FROM src_company_settings LIMIT 1;
        EXCEPTION WHEN OTHERS THEN
          prefix := 'INV';
        END;
        
        IF prefix IS NULL THEN
          prefix := 'INV';
        END IF;
        
        LOOP
          timestamp_part := TO_CHAR(NOW(), 'YYMMDDHH24');
          random_part := LPAD(FLOOR(RANDOM() * 10000)::TEXT, 4, '0');
          new_invoice_number := prefix || '-' || timestamp_part || random_part;
          
          IF NOT EXISTS (SELECT 1 FROM src_orders WHERE invoice_number = new_invoice_number) THEN
            RETURN new_invoice_number;
          END IF;
          
          attempt := attempt + 1;
          IF attempt >= max_attempts THEN
            RAISE EXCEPTION 'Failed to generate unique invoice number after % attempts', max_attempts;
          END IF;
        END LOOP;
      END;
      $$ LANGUAGE plpgsql;
    `);

    console.log('✅ Invoice generation function created');

    // ═══════════════════════════════════════════════════════════════
    // STEP 4: Create automatic invoice trigger
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 4: Create automatic invoice trigger');
    console.log('─'.repeat(70));

    await client.query(`
      CREATE OR REPLACE FUNCTION auto_generate_invoice()
      RETURNS TRIGGER AS $$
      BEGIN
        IF NEW.invoice_number IS NULL THEN
          NEW.invoice_number := generate_invoice_number();
          NEW.invoice_generated_at := NOW();
        END IF;
        
        IF OLD.payment_status IS NOT NULL 
           AND OLD.payment_status != NEW.payment_status THEN
          NEW.invoice_generated_at := NOW();
        END IF;
        
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await client.query(`DROP TRIGGER IF EXISTS trigger_auto_generate_invoice ON src_orders`);
    
    await client.query(`
      CREATE TRIGGER trigger_auto_generate_invoice
        BEFORE INSERT OR UPDATE ON src_orders
        FOR EACH ROW
        EXECUTE FUNCTION auto_generate_invoice();
    `);

    console.log('✅ Automatic invoice trigger created');

    // ═══════════════════════════════════════════════════════════════
    // STEP 5: Create indexes for performance
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 5: Create indexes');
    console.log('─'.repeat(70));

    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_invoice_number ON src_orders(invoice_number)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_invoice_token ON src_orders(invoice_token)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON src_orders(payment_status)`);

    console.log('✅ Indexes created');

    // ═══════════════════════════════════════════════════════════════
    // STEP 6: Generate invoices for existing orders
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 6: Generate invoices for existing orders');
    console.log('─'.repeat(70));

    const countResult = await client.query(`
      SELECT COUNT(*) as count
      FROM src_orders 
      WHERE invoice_number IS NULL
    `);

    const ordersWithoutInvoices = parseInt(countResult.rows[0].count);
    
    if (ordersWithoutInvoices > 0) {
      console.log(`Found ${ordersWithoutInvoices} orders without invoices. Generating...`);
      
      await client.query(`
        DO $$
        DECLARE
          order_record RECORD;
          new_invoice_num VARCHAR(20);
        BEGIN
          FOR order_record IN 
            SELECT id, created_at FROM src_orders 
            WHERE invoice_number IS NULL 
            ORDER BY created_at
          LOOP
            new_invoice_num := generate_invoice_number();
            UPDATE src_orders 
            SET invoice_number = new_invoice_num,
                invoice_generated_at = created_at
            WHERE id = order_record.id;
          END LOOP;
        END $$;
      `);
      
      console.log(`✅ Generated ${ordersWithoutInvoices} invoices`);
    } else {
      console.log('✅ All orders already have invoices');
    }

    // ═══════════════════════════════════════════════════════════════
    // STEP 7: Verify setup
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 7: Verification');
    console.log('─'.repeat(70));

    const statsResult = await client.query(`
      SELECT 
        COUNT(*) as total_orders,
        COUNT(CASE WHEN invoice_number IS NOT NULL THEN 1 END) as with_invoices,
        COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid,
        COUNT(CASE WHEN payment_status = 'pending' THEN 1 END) as pending,
        COUNT(CASE WHEN payment_status = 'failed' THEN 1 END) as failed
      FROM src_orders
    `);

    const stats = statsResult.rows[0];
    console.log(`✅ Total Orders: ${stats.total_orders}`);
    console.log(`✅ With Invoices: ${stats.with_invoices}`);
    console.log(`   - Paid: ${stats.paid}`);
    console.log(`   - Pending: ${stats.pending}`);
    console.log(`   - Failed: ${stats.failed}`);

    console.log(`\n✅ ${dbName} SETUP COMPLETE!`);
    
    return { success: true, stats };

  } catch (error) {
    console.error(`\n❌ Error setting up ${dbName}:`, error.message);
    console.error('Stack:', error.stack);
    return { success: false, error: error.message };
  } finally {
    client.release();
    await pool.end();
  }
}

async function completeSetup() {
  console.log('\n╔════════════════════════════════════════════════════════════════════╗');
  console.log('║       COMPLETE INVOICE SYSTEM SETUP FOR PRODUCTION                 ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');
  console.log('\nThis will setup invoice system on all configured databases.\n');

  const results = [];

  for (const db of databases) {
    const result = await setupDatabase(db.name, db.url);
    results.push({ name: db.name, ...result });
  }

  console.log('\n' + '='.repeat(70));
  console.log('📊 FINAL SUMMARY');
  console.log('='.repeat(70));

  for (const result of results) {
    if (result.skipped) {
      console.log(`⏭️  ${result.name}: Skipped (not configured)`);
    } else if (result.success) {
      console.log(`✅ ${result.name}: Setup complete - ${result.stats.with_invoices}/${result.stats.total_orders} orders with invoices`);
    } else {
      console.log(`❌ ${result.name}: Failed - ${result.error}`);
    }
  }

  const successCount = results.filter(r => r.success).length;
  const totalConfigured = databases.filter(db => db.url).length;

  console.log('\n' + '='.repeat(70));
  if (successCount === totalConfigured && totalConfigured > 0) {
    console.log(`✅ SUCCESS! All ${successCount} database(s) setup successfully!`);
    console.log('\n🎉 Invoice system is fully operational!');
    console.log('\n📝 Payment Status Display:');
    console.log('   • COD (pending) → Invoice shows: "PAYMENT PENDING" (Red)');
    console.log('   • COD (paid)    → Invoice shows: "PAID ON DELIVERY" (Green)');
    console.log('   • Online (paid) → Invoice shows: "PAID" with Txn ID (Green)');
    console.log('\n✅ Next order will work perfectly!\n');
  } else {
    console.log(`⚠️  Setup completed with ${successCount}/${totalConfigured} success(es)`);
    console.log('\nPlease check errors above and retry if needed.\n');
  }
}

completeSetup().catch(error => {
  console.error('\n❌ Fatal error:', error);
  process.exit(1);
});

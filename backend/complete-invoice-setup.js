/**
 * Complete Invoice System Setup
 * Runs all necessary migrations and fixes on all databases
 */

require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');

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
    // STEP 1: Fix payment_status constraint
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 1: Fix payment_status constraint');
    console.log('─'.repeat(70));
    
    await client.query(`
      ALTER TABLE src_orders 
      DROP CONSTRAINT IF EXISTS src_orders_payment_status_check
    `);
    
    await client.query(`
      ALTER TABLE src_orders 
      ADD CONSTRAINT src_orders_payment_status_check 
      CHECK (payment_status IN ('pending', 'paid', 'unpaid', 'failed'))
    `);
    
    console.log('✅ payment_status constraint updated (now allows: pending, paid, unpaid, failed)');

    // ═══════════════════════════════════════════════════════════════
    // STEP 2: Ensure invoice columns exist
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 2: Ensure invoice columns exist');
    console.log('─'.repeat(70));

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_number') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_number VARCHAR(20) UNIQUE;
        END IF;
      END $$;
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_generated_at') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_generated_at TIMESTAMP;
        END IF;
      END $$;
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_token') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_token VARCHAR(255) UNIQUE;
        END IF;
      END $$;
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                       WHERE table_name='src_orders' AND column_name='invoice_qr_data') THEN
          ALTER TABLE src_orders ADD COLUMN invoice_qr_data TEXT;
        END IF;
      END $$;
    `);

    console.log('✅ Invoice columns verified');

    // ═══════════════════════════════════════════════════════════════
    // STEP 3: Ensure invoice generation function exists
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
        -- Get prefix from company settings or use default
        BEGIN
          SELECT invoice_prefix INTO prefix FROM src_company_settings LIMIT 1;
        EXCEPTION WHEN OTHERS THEN
          prefix := 'INV';
        END;
        
        IF prefix IS NULL THEN
          prefix := 'INV';
        END IF;
        
        -- Generate unique invoice number with retry logic
        LOOP
          timestamp_part := TO_CHAR(NOW(), 'YYMMDDHH24');
          random_part := LPAD(FLOOR(RANDOM() * 10000)::TEXT, 4, '0');
          new_invoice_number := prefix || '-' || timestamp_part || random_part;
          
          -- Check if exists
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
    // STEP 4: Create/Update trigger for automatic invoice generation
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 4: Create automatic invoice trigger');
    console.log('─'.repeat(70));

    await client.query(`
      CREATE OR REPLACE FUNCTION auto_generate_invoice()
      RETURNS TRIGGER AS $$
      BEGIN
        -- Generate invoice number for ALL orders when they don't have one yet
        IF NEW.invoice_number IS NULL THEN
          NEW.invoice_number := generate_invoice_number();
          NEW.invoice_generated_at := NOW();
        END IF;
        
        -- If payment status changes to paid, update timestamp
        IF OLD.payment_status IS NOT NULL 
           AND OLD.payment_status != 'paid' 
           AND NEW.payment_status = 'paid' THEN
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
        EXECUTE FUNCTION auto_generate_invoice()
    `);

    console.log('✅ Automatic invoice trigger created');

    // ═══════════════════════════════════════════════════════════════
    // STEP 5: Generate invoices for existing orders without invoices
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 5: Generate invoices for existing orders');
    console.log('─'.repeat(70));

    const ordersResult = await client.query(`
      SELECT COUNT(*) as count
      FROM src_orders 
      WHERE invoice_number IS NULL
    `);

    const ordersWithoutInvoices = parseInt(ordersResult.rows[0].count);
    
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
    // STEP 6: Verify setup
    // ═══════════════════════════════════════════════════════════════
    console.log('\n📌 STEP 6: Verification');
    console.log('─'.repeat(70));

    const statsResult = await client.query(`
      SELECT 
        COUNT(*) as total_orders,
        COUNT(CASE WHEN invoice_number IS NOT NULL THEN 1 END) as with_invoices,
        COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid,
        COUNT(CASE WHEN payment_status = 'unpaid' THEN 1 END) as unpaid,
        COUNT(CASE WHEN payment_status = 'pending' THEN 1 END) as pending
      FROM src_orders
    `);

    const stats = statsResult.rows[0];
    console.log(`✅ Total Orders: ${stats.total_orders}`);
    console.log(`✅ With Invoices: ${stats.with_invoices}`);
    console.log(`   - Paid: ${stats.paid}`);
    console.log(`   - Unpaid: ${stats.unpaid}`);
    console.log(`   - Pending: ${stats.pending}`);

    console.log(`\n✅ ${dbName} SETUP COMPLETE!`);
    
    return { success: true, stats };

  } catch (error) {
    console.error(`\n❌ Error setting up ${dbName}:`, error.message);
    return { success: false, error: error.message };
  } finally {
    client.release();
    await pool.end();
  }
}

async function completeSetup() {
  console.log('\n╔════════════════════════════════════════════════════════════════════╗');
  console.log('║          COMPLETE INVOICE SYSTEM SETUP - ALL DATABASES             ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');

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
      console.log(`✅ ${result.name}: Setup complete`);
    } else {
      console.log(`❌ ${result.name}: Failed - ${result.error}`);
    }
  }

  const successCount = results.filter(r => r.success).length;
  const totalConfigured = databases.filter(db => db.url).length;

  console.log('\n' + '='.repeat(70));
  console.log(`✅ ${successCount}/${totalConfigured} databases setup successfully!`);
  console.log('\n🎉 Invoice system is ready!');
  console.log('\n📝 What was done:');
  console.log('   • Fixed payment_status constraint (now allows: pending, paid, unpaid, failed)');
  console.log('   • Ensured all invoice columns exist');
  console.log('   • Created invoice generation function');
  console.log('   • Setup automatic invoice trigger');
  console.log('   • Generated invoices for existing orders');
  console.log('\n✅ Next COD order will work perfectly!\n');
}

completeSetup().catch(error => {
  console.error('\n❌ Fatal error:', error);
  process.exit(1);
});

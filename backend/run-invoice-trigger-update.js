/**
 * Run Invoice Trigger Update Migration
 * Updates trigger to generate invoices for ALL orders (paid and unpaid)
 */

require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');

// Get DATABASE_URL from environment
const getDatabaseUrl = () => {
  return process.env.DATABASE_URL || process.env.DATABASE_URL_1;
};

const pool = new Pool({
  connectionString: getDatabaseUrl(),
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
});

async function runMigration() {
  const client = await pool.connect();
  
  try {
    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║      UPDATE INVOICE TRIGGER - GENERATE FOR ALL ORDERS         ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    // Read migration SQL file
    const migrationPath = path.join(__dirname, 'migrations', 'update_invoice_trigger_all_orders.sql');
    const migrationSQL = await fs.readFile(migrationPath, 'utf8');

    console.log('📄 Running migration...\n');

    // Execute migration
    await client.query(migrationSQL);

    console.log('✅ Migration completed successfully!\n');

    // Verify results
    console.log('🔍 Verification:\n');
    
    const ordersResult = await client.query(`
      SELECT 
        COUNT(*) as total_orders,
        COUNT(CASE WHEN invoice_number IS NOT NULL THEN 1 END) as with_invoices,
        COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid_orders,
        COUNT(CASE WHEN payment_status = 'unpaid' THEN 1 END) as unpaid_orders
      FROM src_orders
    `);

    const stats = ordersResult.rows[0];
    console.log(`   Total Orders: ${stats.total_orders}`);
    console.log(`   With Invoices: ${stats.with_invoices}`);
    console.log(`   Paid Orders: ${stats.paid_orders}`);
    console.log(`   Unpaid Orders: ${stats.unpaid_orders}`);

    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║                     ✅ UPDATE COMPLETE                         ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    console.log('📝 Changes:');
    console.log('   • Invoices now generated for ALL orders (paid & unpaid)');
    console.log('   • Invoice regenerated when payment status changes');
    console.log('   • UNPAID status shown on invoices for unpaid orders');

  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

// Run migration
runMigration().catch(console.error);

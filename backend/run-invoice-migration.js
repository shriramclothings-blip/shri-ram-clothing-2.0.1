/**
 * Run Invoice System Migration
 * Sets up invoice tables, triggers, and functions
 */

require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');
const { pool } = require('./config/db');

async function runMigration() {
  console.log('═'.repeat(70));
  console.log('🧾 INVOICE SYSTEM MIGRATION');
  console.log('═'.repeat(70));
  console.log('');

  try {
    // Read migration file
    const migrationPath = path.join(__dirname, 'migrations', 'add_invoice_system.sql');
    console.log('📄 Reading migration file...');
    const migrationSQL = await fs.readFile(migrationPath, 'utf-8');

    // Execute migration
    console.log('⚙️  Executing migration...');
    console.log('');

    await pool.query(migrationSQL);

    console.log('✅ Migration completed successfully!');
    console.log('');
    console.log('📊 Created:');
    console.log('   • Invoice tracking columns in src_orders table');
    console.log('   • src_invoice_downloads table (tracking)');
    console.log('   • src_invoice_admin_logs table (audit log)');
    console.log('   • src_company_settings table (branding)');
    console.log('   • generate_invoice_number() function');
    console.log('   • auto_generate_invoice() trigger');
    console.log('   • Indexes for performance');
    console.log('');

    // Test invoice generation
    console.log('🧪 Testing invoice generation...');
    const testResult = await pool.query('SELECT generate_invoice_number() as invoice_number');
    console.log(`   Generated test invoice number: ${testResult.rows[0].invoice_number}`);
    console.log('');

    // Show statistics
    console.log('📈 Current Statistics:');
    const stats = await pool.query(`
      SELECT 
        COUNT(*) as total_orders,
        COUNT(CASE WHEN invoice_number IS NOT NULL THEN 1 END) as orders_with_invoices,
        COUNT(CASE WHEN payment_status = 'paid' AND invoice_number IS NOT NULL THEN 1 END) as paid_invoices
      FROM src_orders
    `);
    
    if (stats.rows.length > 0) {
      const s = stats.rows[0];
      console.log(`   Total Orders: ${s.total_orders}`);
      console.log(`   Orders with Invoices: ${s.orders_with_invoices}`);
      console.log(`   Paid Invoices: ${s.paid_invoices}`);
    }

    console.log('');
    console.log('═'.repeat(70));
    console.log('✨ Invoice System Ready!');
    console.log('═'.repeat(70));
    console.log('');
    console.log('📌 Next Steps:');
    console.log('   1. Add your company logo URL in company settings');
    console.log('   2. Add signature image (optional)');
    console.log('   3. Configure GSTIN/PAN for tax invoices');
    console.log('   4. Test invoice generation from admin panel');
    console.log('');
    console.log('🔗 Invoice endpoints now available:');
    console.log('   • GET  /api/invoices/download/:orderId');
    console.log('   • POST /api/invoices/email/:orderId');
    console.log('   • POST /api/invoices/whatsapp/:orderId');
    console.log('   • GET  /api/invoices/public/:token');
    console.log('   • GET  /api/invoices/admin/all');
    console.log('   • GET  /api/invoices/admin/search/:invoiceNumber');
    console.log('');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('');
    console.error('Stack trace:', error.stack);
    process.exit(1);
  } finally {
    // Pool cleanup handled by process exit
    process.exit(0);
  }
}

// Run migration
runMigration();

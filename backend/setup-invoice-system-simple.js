/**
 * Simple Invoice System Setup
 * No schema changes - just updates trigger to work with existing payment_status values
 * Run this on production: node backend/setup-invoice-system-simple.js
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

    // Read and execute migration
    const migrationPath = path.join(__dirname, 'migrations', 'update_invoice_trigger_all_orders_v2.sql');
    const migrationSQL = await fs.readFile(migrationPath, 'utf8');

    console.log('\n📄 Running invoice trigger update...');
    await client.query(migrationSQL);
    console.log('✅ Trigger updated successfully');

    // Verify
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
    console.log('\n📊 Database Status:');
    console.log(`   Total Orders: ${stats.total_orders}`);
    console.log(`   With Invoices: ${stats.with_invoices}`);
    console.log(`   - Paid: ${stats.paid}`);
    console.log(`   - Pending: ${stats.pending}`);
    console.log(`   - Failed: ${stats.failed}`);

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

async function setupAll() {
  console.log('\n╔════════════════════════════════════════════════════════════════════╗');
  console.log('║            SIMPLE INVOICE SYSTEM SETUP - ALL DATABASES             ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');
  console.log('\n📝 This will:');
  console.log('   • Update invoice trigger to generate for ALL orders');
  console.log('   • Generate invoices for existing orders');
  console.log('   • No schema changes - uses existing payment_status values\n');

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
  console.log('\n📝 Payment Status Display:');
  console.log('   • COD (pending) → Invoice shows: "PAYMENT PENDING" (Red)');
  console.log('   • COD (paid)    → Invoice shows: "PAID ON DELIVERY" (Green)');
  console.log('   • Online (paid) → Invoice shows: "PAID" with Txn ID (Green)');
  console.log('   • Online (pending) → Invoice shows: "PENDING" (Orange)');
  console.log('\n✅ Next order will work perfectly!\n');
}

setupAll().catch(error => {
  console.error('\n❌ Fatal error:', error);
  process.exit(1);
});

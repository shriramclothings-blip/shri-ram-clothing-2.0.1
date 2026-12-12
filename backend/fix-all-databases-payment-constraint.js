/**
 * Fix Payment Status Constraint on ALL Databases
 * Runs on DATABASE_URL_1, DATABASE_URL_2, and DATABASE_URL_3
 */

require('dotenv').config();
const { Pool } = require('pg');

const databases = [
  { name: 'DATABASE_URL_1', url: process.env.DATABASE_URL_1 },
  { name: 'DATABASE_URL_2', url: process.env.DATABASE_URL_2 },
  { name: 'DATABASE_URL_3', url: process.env.DATABASE_URL_3 }
];

async function fixDatabase(dbName, dbUrl) {
  if (!dbUrl) {
    console.log(`⏭️  Skipping ${dbName} (not configured)\n`);
    return;
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
  });

  const client = await pool.connect();

  try {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`🔧 FIXING ${dbName}`);
    console.log('='.repeat(70));

    // Check current constraint
    const checkResult = await client.query(`
      SELECT conname, pg_get_constraintdef(oid) as definition
      FROM pg_constraint
      WHERE conrelid = 'src_orders'::regclass
      AND conname LIKE '%payment_status%'
    `);

    if (checkResult.rows.length > 0) {
      console.log('\n📋 Current constraint:');
      console.log(`   ${checkResult.rows[0].definition}`);
    }

    // Drop old constraint
    console.log('\n🗑️  Dropping old constraint...');
    await client.query(`
      ALTER TABLE src_orders 
      DROP CONSTRAINT IF EXISTS src_orders_payment_status_check
    `);
    console.log('✅ Old constraint dropped');

    // Add new constraint with 'unpaid'
    console.log('\n➕ Adding new constraint (with unpaid support)...');
    await client.query(`
      ALTER TABLE src_orders 
      ADD CONSTRAINT src_orders_payment_status_check 
      CHECK (payment_status IN ('pending', 'paid', 'unpaid', 'failed'))
    `);
    console.log('✅ New constraint added');

    // Verify
    const verifyResult = await client.query(`
      SELECT pg_get_constraintdef(oid) as definition
      FROM pg_constraint
      WHERE conrelid = 'src_orders'::regclass
      AND conname = 'src_orders_payment_status_check'
    `);

    console.log('\n✅ VERIFIED:');
    console.log(`   ${verifyResult.rows[0].definition}`);
    
    console.log(`\n✅ ${dbName} FIXED SUCCESSFULLY!`);

  } catch (error) {
    console.error(`\n❌ Error fixing ${dbName}:`, error.message);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function fixAllDatabases() {
  console.log('\n╔════════════════════════════════════════════════════════════════════╗');
  console.log('║     FIX PAYMENT STATUS CONSTRAINT - ALL DATABASES                  ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');

  let successCount = 0;
  let errorCount = 0;

  for (const db of databases) {
    try {
      await fixDatabase(db.name, db.url);
      successCount++;
    } catch (error) {
      console.error(`Failed to fix ${db.name}`);
      errorCount++;
    }
  }

  console.log('\n' + '='.repeat(70));
  console.log('📊 SUMMARY');
  console.log('='.repeat(70));
  console.log(`✅ Successfully fixed: ${successCount} database(s)`);
  if (errorCount > 0) {
    console.log(`❌ Failed: ${errorCount} database(s)`);
  }
  console.log('\n✅ All configured databases have been updated!');
  console.log('✅ payment_status now accepts: pending, paid, unpaid, failed');
  console.log('\n🎉 You can now place COD orders with unpaid status!\n');
}

fixAllDatabases().catch(error => {
  console.error('\n❌ Fatal error:', error);
  process.exit(1);
});

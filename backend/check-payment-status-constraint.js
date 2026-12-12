/**
 * Check and Fix payment_status constraint
 */

require('dotenv').config();
const { Pool } = require('pg');

const getDatabaseUrl = () => {
  return process.env.DATABASE_URL || process.env.DATABASE_URL_1;
};

const pool = new Pool({
  connectionString: getDatabaseUrl(),
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
});

async function checkAndFixConstraint() {
  const client = await pool.connect();
  
  try {
    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║           CHECK PAYMENT_STATUS CONSTRAINT                      ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    // Check current constraint
    console.log('🔍 Checking current constraint...\n');
    
    const constraintResult = await client.query(`
      SELECT conname, pg_get_constraintdef(oid) as definition
      FROM pg_constraint
      WHERE conrelid = 'src_orders'::regclass
      AND conname LIKE '%payment_status%'
    `);

    if (constraintResult.rows.length > 0) {
      console.log('Current constraint:');
      constraintResult.rows.forEach(row => {
        console.log(`   Name: ${row.conname}`);
        console.log(`   Definition: ${row.definition}\n`);
      });
    } else {
      console.log('No payment_status constraint found.\n');
    }

    // Drop old constraint if exists
    console.log('🔧 Dropping old constraint...');
    await client.query(`
      ALTER TABLE src_orders 
      DROP CONSTRAINT IF EXISTS src_orders_payment_status_check
    `);
    console.log('✅ Old constraint dropped\n');

    // Add new constraint with 'unpaid' included
    console.log('🔧 Adding new constraint with unpaid support...');
    await client.query(`
      ALTER TABLE src_orders 
      ADD CONSTRAINT src_orders_payment_status_check 
      CHECK (payment_status IN ('pending', 'paid', 'unpaid', 'failed'))
    `);
    console.log('✅ New constraint added\n');

    // Verify new constraint
    const newConstraintResult = await client.query(`
      SELECT conname, pg_get_constraintdef(oid) as definition
      FROM pg_constraint
      WHERE conrelid = 'src_orders'::regclass
      AND conname = 'src_orders_payment_status_check'
    `);

    console.log('✅ New constraint verified:');
    console.log(`   ${newConstraintResult.rows[0].definition}\n`);

    console.log('╔════════════════════════════════════════════════════════════════╗');
    console.log('║                     ✅ FIX COMPLETE                            ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    console.log('payment_status now accepts: pending, paid, unpaid, failed');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error('Stack:', error.stack);
  } finally {
    client.release();
    await pool.end();
  }
}

checkAndFixConstraint().catch(console.error);

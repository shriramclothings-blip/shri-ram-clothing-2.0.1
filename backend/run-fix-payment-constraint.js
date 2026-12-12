/**
 * Run Payment Status Constraint Fix
 * Allows 'unpaid' status for COD orders
 */

require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');

const getDatabaseUrl = () => {
  return process.env.DATABASE_URL || process.env.DATABASE_URL_1;
};

const pool = new Pool({
  connectionString: getDatabaseUrl(),
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
});

async function runFix() {
  const client = await pool.connect();
  
  try {
    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║        FIX PAYMENT STATUS CONSTRAINT - ADD UNPAID              ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    // Read migration SQL
    const migrationPath = path.join(__dirname, 'migrations', 'fix_payment_status_constraint.sql');
    const migrationSQL = await fs.readFile(migrationPath, 'utf8');

    console.log('📄 Running constraint fix...\n');

    // Execute fix
    await client.query(migrationSQL);

    console.log('✅ Constraint fixed successfully!\n');

    // Verify
    const constraintResult = await client.query(`
      SELECT pg_get_constraintdef(oid) as definition
      FROM pg_constraint
      WHERE conrelid = 'src_orders'::regclass
      AND conname = 'src_orders_payment_status_check'
    `);

    if (constraintResult.rows.length > 0) {
      console.log('✅ Verified new constraint:');
      console.log(`   ${constraintResult.rows[0].definition}\n`);
    }

    console.log('╔════════════════════════════════════════════════════════════════╗');
    console.log('║                     ✅ FIX COMPLETE                            ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    console.log('✅ payment_status now accepts: pending, paid, unpaid, failed');
    console.log('✅ COD orders can now be marked as unpaid');

  } catch (error) {
    console.error('\n❌ Fix failed:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runFix().catch(console.error);

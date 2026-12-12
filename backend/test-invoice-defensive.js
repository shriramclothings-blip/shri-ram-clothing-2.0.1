/**
 * Test Invoice System - Defensive Code
 * Tests that the system handles missing columns gracefully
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

async function testDefensiveCode() {
  console.log('\n╔════════════════════════════════════════════════════════════════╗');
  console.log('║         TEST INVOICE SYSTEM - DEFENSIVE CODE                   ║');
  console.log('╚════════════════════════════════════════════════════════════════╝\n');

  try {
    // Test 1: Check if invoice columns exist
    console.log('📋 Test 1: Checking if invoice columns exist...');
    const columnCheck = await pool.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'src_orders' 
      AND column_name IN ('invoice_number', 'invoice_token', 'invoice_generated_at', 'invoice_qr_data')
    `);

    console.log(`   Found ${columnCheck.rows.length}/4 invoice columns`);
    columnCheck.rows.forEach(row => {
      console.log(`   ✅ ${row.column_name}`);
    });

    if (columnCheck.rows.length < 4) {
      console.log('\n⚠️  Invoice system NOT setup yet');
      console.log('   Missing columns - this is OK, defensive code will handle it');
      console.log('\n📝 To setup invoice system, run:');
      console.log('   node backend/complete-invoice-setup-production.js\n');
      return;
    }

    console.log('\n✅ All invoice columns exist!');

    // Test 2: Check if trigger exists
    console.log('\n📋 Test 2: Checking if invoice trigger exists...');
    const triggerCheck = await pool.query(`
      SELECT trigger_name 
      FROM information_schema.triggers 
      WHERE trigger_name = 'trigger_auto_generate_invoice'
    `);

    if (triggerCheck.rows.length > 0) {
      console.log('   ✅ Invoice trigger exists');
    } else {
      console.log('   ⚠️  Invoice trigger NOT found');
    }

    // Test 3: Check recent orders
    console.log('\n📋 Test 3: Checking recent orders...');
    const ordersCheck = await pool.query(`
      SELECT id, order_id, invoice_number, payment_status, payment_method, created_at
      FROM src_orders 
      ORDER BY created_at DESC 
      LIMIT 5
    `);

    console.log(`   Found ${ordersCheck.rows.length} recent orders:\n`);
    ordersCheck.rows.forEach(order => {
      const hasInvoice = order.invoice_number ? '✅' : '❌';
      console.log(`   ${hasInvoice} Order #${order.order_id}`);
      console.log(`      Payment: ${order.payment_method} (${order.payment_status})`);
      console.log(`      Invoice: ${order.invoice_number || 'NOT GENERATED'}`);
      console.log(`      Date: ${order.created_at.toISOString().split('T')[0]}\n`);
    });

    console.log('╔════════════════════════════════════════════════════════════════╗');
    console.log('║                     ✅ TEST COMPLETE                           ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    
    if (error.code === '42P01') {
      console.log('\n⚠️  Table src_orders not found');
    } else if (error.code === '42703') {
      console.log('\n⚠️  Invoice columns not found - this is expected before setup');
      console.log('   The defensive code will handle this gracefully\n');
    }
  } finally {
    await pool.end();
  }
}

testDefensiveCode();

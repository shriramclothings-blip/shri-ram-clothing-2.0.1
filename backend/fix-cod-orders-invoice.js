/**
 * Fix COD Orders - Update payment_status to 'paid' and generate invoices
 * Run this once to fix existing COD orders that don't have invoices
 */

require('dotenv').config();
const { Pool } = require('pg');

// Get DATABASE_URL from environment (uses DATABASE_URL_1 by default)
const getDatabaseUrl = () => {
  return process.env.DATABASE_URL || process.env.DATABASE_URL_1;
};

const pool = new Pool({
  connectionString: getDatabaseUrl(),
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
});

async function fixCODOrders() {
  const client = await pool.connect();
  
  try {
    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║           FIX COD ORDERS - GENERATE INVOICES                   ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    // Find COD orders with payment_status='pending' and no invoice
    console.log('🔍 Finding COD orders without invoices...\n');
    
    const ordersResult = await client.query(`
      SELECT id, order_id, payment_method, payment_status, invoice_number, total, created_at
      FROM src_orders
      WHERE payment_method = 'cod' 
        AND payment_status = 'pending'
        AND invoice_number IS NULL
      ORDER BY created_at DESC
    `);

    if (ordersResult.rows.length === 0) {
      console.log('✅ No COD orders found that need fixing!\n');
      return;
    }

    console.log(`Found ${ordersResult.rows.length} COD orders that need invoices:\n`);
    
    for (const order of ordersResult.rows) {
      console.log(`📦 Order #${order.order_id} (ID: ${order.id})`);
      console.log(`   - Total: ₹${order.total}`);
      console.log(`   - Status: ${order.payment_status}`);
      console.log(`   - Created: ${order.created_at.toISOString().split('T')[0]}`);
    }

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    console.log('🔧 Updating payment_status to "paid" and generating invoices...\n');

    // Update all COD orders to paid (this will trigger invoice generation)
    const updateResult = await client.query(`
      UPDATE src_orders
      SET payment_status = 'paid'
      WHERE payment_method = 'cod' 
        AND payment_status = 'pending'
        AND invoice_number IS NULL
      RETURNING id, order_id, invoice_number
    `);

    console.log(`✅ Updated ${updateResult.rows.length} orders!\n`);

    // Show generated invoices
    if (updateResult.rows.length > 0) {
      console.log('📄 Generated invoices:\n');
      for (const order of updateResult.rows) {
        if (order.invoice_number) {
          console.log(`   ✓ Order #${order.order_id} → Invoice: ${order.invoice_number}`);
        } else {
          console.log(`   ⚠ Order #${order.order_id} → Invoice not generated (check trigger)`);
        }
      }
    }

    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║                     ✅ FIX COMPLETE                            ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error('Stack:', error.stack);
  } finally {
    client.release();
    await pool.end();
  }
}

// Run the fix
fixCODOrders().catch(console.error);

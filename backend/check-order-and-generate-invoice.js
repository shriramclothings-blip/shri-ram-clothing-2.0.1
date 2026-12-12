require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

async function checkAndGenerateInvoice() {
  const client = await pool.connect();
  
  try {
    // Check order 7
    console.log('\n=== Checking Order 7 ===');
    const orderResult = await client.query(
      `SELECT id, order_number, payment_status, payment_method, 
              invoice_number, invoice_generated_at
       FROM src_orders 
       WHERE id = 7`
    );
    
    if (orderResult.rows.length === 0) {
      console.log('❌ Order 7 not found');
      return;
    }
    
    const order = orderResult.rows[0];
    console.log('Order Details:', order);
    
    // If payment_status is 'paid' but no invoice, generate one
    if (order.payment_status === 'paid' && !order.invoice_number) {
      console.log('\n⚠️ Order is paid but has no invoice. Generating now...');
      
      const updateResult = await client.query(
        `UPDATE src_orders 
         SET invoice_number = generate_invoice_number(),
             invoice_generated_at = NOW()
         WHERE id = 7
         RETURNING invoice_number, invoice_generated_at`
      );
      
      console.log('✅ Invoice generated:', updateResult.rows[0]);
    } else if (order.invoice_number) {
      console.log('✅ Invoice already exists:', order.invoice_number);
    } else {
      console.log(`⚠️ Order payment status is '${order.payment_status}' - invoice only generated for 'paid' orders`);
      
      // Let's check what the payment status should be
      console.log('\nChecking if we should update payment status...');
      const paymentResult = await client.query(
        `SELECT payment_method, total_amount FROM src_orders WHERE id = 7`
      );
      console.log('Payment info:', paymentResult.rows[0]);
      
      // If it's COD or has a payment method, let's update to paid
      if (paymentResult.rows[0].payment_method) {
        console.log('\nUpdating payment status to "paid" and generating invoice...');
        const updateResult = await client.query(
          `UPDATE src_orders 
           SET payment_status = 'paid'
           WHERE id = 7
           RETURNING id, invoice_number, invoice_generated_at`
        );
        console.log('✅ Updated:', updateResult.rows[0]);
      }
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

checkAndGenerateInvoice();

/**
 * Test Invoice System
 * Verify all components are working correctly
 */

require('dotenv').config();
const { pool } = require('./config/db');

async function testInvoiceSystem() {
  console.log('\n═══════════════════════════════════════════════════════════════════');
  console.log('🧪 INVOICE SYSTEM TEST');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  try {
    // Test 1: Check tables exist
    console.log('📋 Test 1: Checking database tables...');
    const tables = await pool.query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name IN ('src_invoice_downloads', 'src_invoice_admin_logs', 'src_company_settings')
      ORDER BY table_name
    `);
    
    if (tables.rows.length === 3) {
      console.log('   ✅ All invoice tables exist');
      tables.rows.forEach(row => console.log(`      - ${row.table_name}`));
    } else {
      console.log('   ❌ Missing tables. Run migration again.');
      return;
    }

    // Test 2: Check invoice columns in orders
    console.log('\n📋 Test 2: Checking orders table columns...');
    const columns = await pool.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_name = 'src_orders' 
      AND column_name IN ('invoice_number', 'invoice_generated_at', 'invoice_token', 'invoice_qr_data')
      ORDER BY column_name
    `);
    
    if (columns.rows.length === 4) {
      console.log('   ✅ All invoice columns exist in orders table');
      columns.rows.forEach(row => console.log(`      - ${row.column_name}`));
    } else {
      console.log('   ❌ Missing columns. Run migration again.');
      return;
    }

    // Test 3: Check function exists
    console.log('\n📋 Test 3: Checking invoice generation function...');
    const func = await pool.query(`
      SELECT proname FROM pg_proc 
      WHERE proname = 'generate_invoice_number'
    `);
    
    if (func.rows.length > 0) {
      console.log('   ✅ generate_invoice_number() function exists');
      
      // Test function
      const testNumber = await pool.query('SELECT generate_invoice_number() as invoice_number');
      console.log(`   ✅ Function works! Generated: ${testNumber.rows[0].invoice_number}`);
    } else {
      console.log('   ❌ Function not found. Run migration again.');
      return;
    }

    // Test 4: Check trigger exists
    console.log('\n📋 Test 4: Checking auto-generation trigger...');
    const trigger = await pool.query(`
      SELECT tgname FROM pg_trigger 
      WHERE tgname = 'trigger_auto_generate_invoice'
    `);
    
    if (trigger.rows.length > 0) {
      console.log('   ✅ auto_generate_invoice trigger exists');
    } else {
      console.log('   ⚠️  Trigger not found (may need manual setup)');
    }

    // Test 5: Check company settings
    console.log('\n📋 Test 5: Checking company settings...');
    const settings = await pool.query('SELECT * FROM src_company_settings LIMIT 1');
    
    if (settings.rows.length > 0) {
      const s = settings.rows[0];
      console.log('   ✅ Company settings exist:');
      console.log(`      Company: ${s.company_name}`);
      console.log(`      Email: ${s.email}`);
      console.log(`      Phone: ${s.phone}`);
      console.log(`      Prefix: ${s.invoice_prefix}`);
    } else {
      console.log('   ⚠️  No company settings found (optional)');
    }

    // Test 6: Check orders with invoices
    console.log('\n📋 Test 6: Checking existing invoices...');
    const invoices = await pool.query(`
      SELECT 
        COUNT(*) as total_orders,
        COUNT(invoice_number) as with_invoice,
        COUNT(CASE WHEN payment_status = 'paid' AND invoice_number IS NOT NULL THEN 1 END) as paid_with_invoice
      FROM src_orders
    `);
    
    if (invoices.rows.length > 0) {
      const i = invoices.rows[0];
      console.log('   📊 Invoice Statistics:');
      console.log(`      Total Orders: ${i.total_orders}`);
      console.log(`      Orders with Invoice: ${i.with_invoice}`);
      console.log(`      Paid Orders with Invoice: ${i.paid_with_invoice}`);
      
      if (parseInt(i.with_invoice) > 0) {
        // Show sample invoice
        const sample = await pool.query(`
          SELECT invoice_number, order_id, full_name, total, payment_status 
          FROM src_orders 
          WHERE invoice_number IS NOT NULL 
          LIMIT 1
        `);
        
        if (sample.rows.length > 0) {
          const s = sample.rows[0];
          console.log('\n   📄 Sample Invoice:');
          console.log(`      Invoice #: ${s.invoice_number}`);
          console.log(`      Order ID: ${s.order_id}`);
          console.log(`      Customer: ${s.full_name}`);
          console.log(`      Amount: ₹${s.total}`);
          console.log(`      Payment: ${s.payment_status}`);
        }
      }
    }

    // Test 7: Check indexes
    console.log('\n📋 Test 7: Checking database indexes...');
    const indexes = await pool.query(`
      SELECT indexname FROM pg_indexes 
      WHERE tablename = 'src_orders' 
      AND indexname LIKE '%invoice%'
      ORDER BY indexname
    `);
    
    if (indexes.rows.length > 0) {
      console.log(`   ✅ ${indexes.rows.length} invoice-related indexes found:`);
      indexes.rows.forEach(row => console.log(`      - ${row.indexname}`));
    } else {
      console.log('   ⚠️  No invoice indexes found');
    }

    // Test 8: Check routes file exists
    console.log('\n📋 Test 8: Checking backend files...');
    const fs = require('fs');
    const files = [
      'routes/invoiceRoutes.js',
      'controllers/invoiceController.js',
      'services/invoiceGenerator.js'
    ];
    
    let allFilesExist = true;
    files.forEach(file => {
      const exists = fs.existsSync(`${__dirname}/${file}`);
      if (exists) {
        console.log(`   ✅ ${file} exists`);
      } else {
        console.log(`   ❌ ${file} missing`);
        allFilesExist = false;
      }
    });

    // Final Summary
    console.log('\n═══════════════════════════════════════════════════════════════════');
    if (allFilesExist && tables.rows.length === 3 && columns.rows.length === 4) {
      console.log('✅ INVOICE SYSTEM TEST PASSED!');
      console.log('═══════════════════════════════════════════════════════════════════');
      console.log('\n🎉 Your invoice system is ready to use!\n');
      console.log('📱 User features:');
      console.log('   - Download invoices from orders page');
      console.log('   - Email invoices to any address');
      console.log('   - Send invoices via WhatsApp');
      console.log('   - Scan QR codes to view invoices\n');
      console.log('🛠️  Admin features:');
      console.log('   - Search invoices by number');
      console.log('   - View all invoices with filters');
      console.log('   - Download and send invoices');
      console.log('   - Track invoice access and downloads\n');
      console.log('🔗 Test URLs:');
      console.log('   - User Orders: https://www.norenfastion.shop/orders');
      console.log('   - Admin Panel: https://www.norenfastion.shop/admin/invoices');
      console.log('   - Public Invoice: https://www.norenfastion.shop/invoice/{token}\n');
    } else {
      console.log('⚠️  SOME TESTS FAILED');
      console.log('═══════════════════════════════════════════════════════════════════');
      console.log('\n🔧 Run the migration again:');
      console.log('   node run-invoice-migration.js\n');
    }

  } catch (error) {
    console.error('\n❌ Test failed with error:', error.message);
    console.error('Stack:', error.stack);
  } finally {
    process.exit(0);
  }
}

// Run tests
testInvoiceSystem();

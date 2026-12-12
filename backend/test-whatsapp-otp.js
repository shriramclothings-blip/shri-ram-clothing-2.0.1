/**
 * Test Script for WhatsApp OTP Functionality
 * Run this to diagnose WhatsApp OTP issues
 */

require('dotenv').config();
const { pool } = require('./config/db');
const { sendWhatsAppOTP } = require('./utils/whatsappOTP');

async function testWhatsAppOTP() {
    console.log('═══════════════════════════════════════════════');
    console.log('  WhatsApp OTP Diagnostic Test');
    console.log('═══════════════════════════════════════════════\n');

    // Step 1: Check environment variables
    console.log('1️⃣  CHECKING ENVIRONMENT VARIABLES...');
    console.log(`   WA_ENABLED: ${process.env.WA_ENABLED || 'NOT SET'}`);
    console.log(`   WA_DEFAULT_INSTANCE: ${process.env.WA_DEFAULT_INSTANCE || 'NOT SET'}`);
    console.log(`   WA_BUSINESS_NAME: ${process.env.WA_BUSINESS_NAME || 'NOT SET'}`);
    console.log(`   WA_SUPPORT_PHONE: ${process.env.WA_SUPPORT_PHONE || 'NOT SET'}\n`);

    // Step 2: Check database connection
    console.log('2️⃣  CHECKING DATABASE CONNECTION...');
    try {
        await pool.query('SELECT NOW()');
        console.log('   ✅ Database connected\n');
    } catch (error) {
        console.error('   ❌ Database error:', error.message);
        process.exit(1);
    }

    // Step 3: Check if otp_codes table exists
    console.log('3️⃣  CHECKING OTP TABLE...');
    try {
        const result = await pool.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_name = 'otp_codes'
        `);
        if (result.rows.length > 0) {
            console.log('   ✅ otp_codes table exists');
            
            // Check table structure
            const cols = await pool.query(`
                SELECT column_name, data_type 
                FROM information_schema.columns 
                WHERE table_name = 'otp_codes'
            `);
            console.log('   Columns:', cols.rows.map(r => r.column_name).join(', '));
        } else {
            console.error('   ❌ otp_codes table does NOT exist');
            console.log('   Run migration: node backend/migrations/008_create_otp_table.sql');
        }
        console.log('');
    } catch (error) {
        console.error('   ❌ Error checking table:', error.message);
    }

    // Step 4: Check WhatsApp instances
    console.log('4️⃣  CHECKING WHATSAPP INSTANCES...');
    try {
        const instances = await pool.query(`
            SELECT instance_name, status, phone_number, connected_at 
            FROM wa_instances
            ORDER BY updated_at DESC
        `);
        
        if (instances.rows.length === 0) {
            console.log('   ⚠️  No WhatsApp instances found in database');
            console.log('   Go to Admin Panel > WhatsApp Manager to set up WhatsApp');
        } else {
            console.log(`   Found ${instances.rows.length} instance(s):\n`);
            instances.rows.forEach(inst => {
                const statusIcon = inst.status === 'connected' ? '✅' : '❌';
                console.log(`   ${statusIcon} ${inst.instance_name}`);
                console.log(`      Status: ${inst.status}`);
                console.log(`      Phone: ${inst.phone_number || 'Not connected'}`);
                console.log(`      Connected: ${inst.connected_at || 'Never'}\n`);
            });
        }
    } catch (error) {
        console.error('   ❌ Error checking instances:', error.message);
    }

    // Step 5: Check WhatsApp service status
    console.log('5️⃣  CHECKING WHATSAPP SERVICE...');
    try {
        const whatsappService = require('./services/whatsappService');
        
        console.log(`   Initialized: ${whatsappService.initialized || false}`);
        console.log(`   Ready (has connected instance): ${whatsappService.isReady ? whatsappService.isReady() : 'Method not available'}`);
        
        const defaultInstance = whatsappService.getDefaultInstance ? whatsappService.getDefaultInstance() : null;
        console.log(`   Default instance: ${defaultInstance || 'None'}\n`);
        
        if (!whatsappService.isReady || !whatsappService.isReady()) {
            console.log('   ⚠️  WhatsApp service is NOT ready');
            console.log('   Go to Admin Panel > WhatsApp Manager and:');
            console.log('      1. Click "Generate QR Code"');
            console.log('      2. Scan QR with WhatsApp mobile app');
            console.log('      3. Wait for "Connected" status\n');
        }
    } catch (error) {
        console.error('   ❌ Error loading WhatsApp service:', error.message);
        console.log('   Stack:', error.stack);
    }

    // Step 6: Test OTP generation (optional - requires phone number)
    const testPhone = process.argv[2]; // Pass phone as argument: node test-whatsapp-otp.js +919876543210
    
    if (testPhone) {
        console.log('6️⃣  TESTING OTP SEND...');
        console.log(`   Test phone: ${testPhone}`);
        
        try {
            const result = await sendWhatsAppOTP(testPhone, 'login');
            console.log('\n   Result:', result);
            
            if (result.success) {
                console.log('\n   ✅ SUCCESS! OTP sent via WhatsApp');
                console.log('   Check the WhatsApp number for the OTP message');
            } else {
                console.log('\n   ❌ FAILED:', result.message);
            }
        } catch (error) {
            console.error('\n   ❌ Error sending OTP:', error.message);
            console.error('   Stack:', error.stack);
        }
    } else {
        console.log('6️⃣  SKIPPING OTP SEND TEST');
        console.log('   To test OTP send, run: node test-whatsapp-otp.js +919876543210\n');
    }

    console.log('\n═══════════════════════════════════════════════');
    console.log('  Diagnostic Complete');
    console.log('═══════════════════════════════════════════════');
    
    process.exit(0);
}

// Run test
testWhatsAppOTP().catch(error => {
    console.error('\n❌ FATAL ERROR:', error.message);
    console.error(error.stack);
    process.exit(1);
});

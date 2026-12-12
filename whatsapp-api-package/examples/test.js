/**
 * Quick Test Script
 * 
 * Run this to test your WhatsApp API setup
 */

const WhatsAppAPI = require('../index');

async function runTest() {
  console.log('🧪 Testing WhatsApp API...\n');
  
  const wa = new WhatsAppAPI();
  
  try {
    // Test 1: Initialize
    console.log('📡 Test 1: Initializing API...');
    await wa.init();
    console.log('✅ API initialized\n');
    
    // Test 2: Check connection status
    console.log('📱 Test 2: Checking WhatsApp connection...');
    const status = await wa.getInstanceStatus();
    console.log('Status:', status.instance?.status);
    console.log('Phone:', status.instance?.phoneNumber || 'Not connected');
    
    if (status.instance?.qrCode) {
      console.log('📱 QR Code available - scan to connect');
    }
    console.log('✅ Status check complete\n');
    
    // Test 3: List templates
    console.log('📝 Test 3: Fetching templates...');
    const templates = await wa.getTemplates();
    console.log(`Found ${templates.templates?.length || 0} templates`);
    console.log('✅ Templates fetched\n');
    
    // Test 4: Check analytics
    console.log('📊 Test 4: Fetching analytics...');
    const analytics = await wa.getAnalytics();
    console.log('Analytics data received');
    console.log('✅ Analytics fetched\n');
    
    console.log('🎉 All tests passed!');
    console.log('\n📌 Next steps:');
    console.log('1. Make sure WhatsApp is connected (scan QR if needed)');
    console.log('2. Try sending a test message using basic-usage.js examples');
    console.log('3. Customize config.js with your branding');
    
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    console.log('\n💡 Troubleshooting:');
    console.log('1. Check if backend URL is correct in config.js');
    console.log('2. Verify your auth credentials');
    console.log('3. Make sure backend server is running');
    console.log('4. Check network connection');
  }
}

// Run test
runTest();

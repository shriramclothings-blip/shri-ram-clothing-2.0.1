/**
 * Basic Usage Examples
 * 
 * Simple examples to get started with WhatsApp API
 */

const WhatsAppAPI = require('../index');

// ═══════════════════════════════════════════════════════════════
// Example 1: Send a Simple Message
// ═══════════════════════════════════════════════════════════════

async function sendSimpleMessage() {
  const wa = new WhatsAppAPI();
  
  try {
    // Initialize (login + ensure instance exists)
    await wa.init();
    
    // Send message
    const result = await wa.sendMessage(
      '7984626447', // Phone number
      'Hello! This is a test message from Shri Ram Clothings.' // Message
    );
    
    console.log('✅ Message sent:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 2: Quick Send (One-liner)
// ═══════════════════════════════════════════════════════════════

async function quickSendExample() {
  const wa = new WhatsAppAPI();
  
  try {
    // Send message directly (auto-init)
    const result = await wa.quickSend(
      '7984626447',
      'Quick message sent without manual init!'
    );
    
    console.log('✅ Quick send successful:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 3: Send OTP
// ═══════════════════════════════════════════════════════════════

async function sendOTPExample() {
  const wa = new WhatsAppAPI();
  
  try {
    const otp = Math.floor(100000 + Math.random() * 900000); // Generate 6-digit OTP
    
    const result = await wa.sendOTP('7984626447', otp);
    
    console.log('✅ OTP sent:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 4: Send Order Confirmation
// ═══════════════════════════════════════════════════════════════

async function sendOrderConfirmationExample() {
  const wa = new WhatsAppAPI();
  
  try {
    const orderDetails = {
      orderId: 'ORD-2024-001',
      amount: 2999,
      customerName: 'John Doe'
    };
    
    const result = await wa.sendOrderConfirmation('7984626447', orderDetails);
    
    console.log('✅ Order confirmation sent:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 5: Send Shipping Update
// ═══════════════════════════════════════════════════════════════

async function sendShippingUpdateExample() {
  const wa = new WhatsAppAPI();
  
  try {
    const trackingDetails = {
      orderId: 'ORD-2024-001',
      trackingNumber: 'DELH123456789',
      expectedDate: '20 Oct 2026'
    };
    
    const result = await wa.sendShippingUpdate('7984626447', trackingDetails);
    
    console.log('✅ Shipping update sent:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 6: Check WhatsApp Connection Status
// ═══════════════════════════════════════════════════════════════

async function checkConnectionStatus() {
  const wa = new WhatsAppAPI();
  
  try {
    const status = await wa.getInstanceStatus();
    
    console.log('📱 WhatsApp Status:', status.instance);
    
    if (status.instance.status === 'connected') {
      console.log('✅ WhatsApp is connected!');
      console.log('📞 Phone:', status.instance.phoneNumber);
    } else if (status.instance.qrCode) {
      console.log('📱 Please scan QR code to connect');
      console.log('QR:', status.instance.qrCode);
    } else {
      console.log('⏳ Connecting...');
    }
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 7: Send Bulk Messages
// ═══════════════════════════════════════════════════════════════

async function sendBulkMessagesExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    const phoneNumbers = [
      '7984626447',
      '9876543210',
      '8765432109'
    ];
    
    const message = '🎉 Special offer! Get 50% off on all products today!';
    
    const results = await wa.sendBulk(phoneNumbers, message);
    
    console.log('📊 Bulk send results:');
    console.log(`Total: ${results.total}`);
    console.log(`Sent: ${results.sent}`);
    console.log(`Failed: ${results.failed}`);
    console.log('Details:', results.results);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Run Examples
// ═══════════════════════════════════════════════════════════════

// Uncomment the example you want to run:

// sendSimpleMessage();
// quickSendExample();
// sendOTPExample();
// sendOrderConfirmationExample();
// sendShippingUpdateExample();
// checkConnectionStatus();
// sendBulkMessagesExample();

module.exports = {
  sendSimpleMessage,
  quickSendExample,
  sendOTPExample,
  sendOrderConfirmationExample,
  sendShippingUpdateExample,
  checkConnectionStatus,
  sendBulkMessagesExample
};

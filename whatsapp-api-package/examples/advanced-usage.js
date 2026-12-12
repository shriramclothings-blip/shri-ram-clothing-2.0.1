/**
 * Advanced Usage Examples
 * 
 * Complex scenarios and advanced features
 */

const WhatsAppAPI = require('../index');

// ═══════════════════════════════════════════════════════════════
// Example 1: Custom Configuration
// ═══════════════════════════════════════════════════════════════

async function customConfigExample() {
  // Create instance with custom configuration
  const wa = new WhatsAppAPI({
    BACKEND_URL: 'https://your-custom-backend.com',
    DEFAULT_INSTANCE: 'my-custom-instance',
    BRANDING: {
      businessName: 'My Custom Business',
      supportPhone: '+919999999999',
      websiteUrl: 'https://mybusiness.com'
    },
    DEBUG: true
  });
  
  try {
    await wa.init();
    console.log('✅ Custom configured API ready');
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 2: Template Messages
// ═══════════════════════════════════════════════════════════════

async function templateMessageExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    // Send using template
    const result = await wa.sendTemplate(
      'order_confirmation', // Template name
      '7984626447', // Phone
      { // Variables
        customerName: 'John Doe',
        orderId: 'ORD-2024-001',
        amount: '2999'
      }
    );
    
    console.log('✅ Template message sent:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 3: Create and Use Custom Template
// ═══════════════════════════════════════════════════════════════

async function createCustomTemplateExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    // Create template
    const template = await wa.saveTemplate({
      templateName: 'welcome_message',
      templateType: 'text',
      category: 'marketing',
      subject: 'Welcome Message',
      messageBody: 'Hello {{customerName}}! Welcome to {{businessName}}. Use code {{promoCode}} for 10% off your first order!',
      variables: ['customerName', 'businessName', 'promoCode'],
      isActive: true
    });
    
    console.log('✅ Template created:', template);
    
    // Use the template
    const result = await wa.sendTemplate(
      'welcome_message',
      '7984626447',
      {
        customerName: 'John',
        businessName: 'Shri Ram Clothings',
        promoCode: 'WELCOME10'
      }
    );
    
    console.log('✅ Message sent using custom template:', result);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 4: Multiple WhatsApp Instances
// ═══════════════════════════════════════════════════════════════

async function multipleInstancesExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    // Create multiple instances for different purposes
    await wa.createInstance('sales-whatsapp');
    await wa.createInstance('support-whatsapp');
    await wa.createInstance('marketing-whatsapp');
    
    // Send from specific instance
    await wa.sendMessage(
      '7984626447',
      'Message from Sales team',
      'sales-whatsapp'
    );
    
    await wa.sendMessage(
      '7984626447',
      'Message from Support team',
      'support-whatsapp'
    );
    
    // List all instances
    const instances = await wa.listInstances();
    console.log('📱 All instances:', instances);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 5: Get and Display QR Code for Connection
// ═══════════════════════════════════════════════════════════════

async function getQRCodeExample() {
  const wa = new WhatsAppAPI();
  
  try {
    // Create instance if doesn't exist
    await wa.createInstance('default');
    
    // Get QR code
    const qrCode = await wa.getQRCode();
    
    if (qrCode) {
      console.log('📱 Scan this QR code with WhatsApp:');
      console.log(qrCode); // This is a data URL - can be displayed in browser
      
      // Save QR to file (optional)
      const fs = require('fs');
      const base64Data = qrCode.replace(/^data:image\/png;base64,/, '');
      fs.writeFileSync('whatsapp-qr.png', base64Data, 'base64');
      console.log('✅ QR code saved to whatsapp-qr.png');
      
      // Wait for connection
      console.log('⏳ Waiting for you to scan the QR code...');
      await wa.waitForConnection('default', 120000); // Wait up to 2 minutes
      console.log('✅ WhatsApp connected successfully!');
    } else {
      console.log('✅ Already connected!');
    }
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 6: Get Incoming Messages
// ═══════════════════════════════════════════════════════════════

async function getIncomingMessagesExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    // Get unread messages
    const unreadMessages = await wa.getIncomingMessages({ isRead: false });
    
    console.log('📩 Unread messages:', unreadMessages);
    
    // Mark messages as read
    for (const msg of unreadMessages.messages) {
      await wa.markMessageRead(msg.id);
      console.log(`✅ Marked message ${msg.id} as read`);
    }
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 7: Campaign Management
// ═══════════════════════════════════════════════════════════════

async function campaignExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    // Create campaign
    const campaign = await wa.createCampaign({
      name: 'Diwali Sale 2026',
      description: 'Special Diwali discount campaign',
      templateName: 'festival_offer',
      targetAudience: 'all_customers',
      scheduledAt: '2026-10-20 10:00:00'
    });
    
    console.log('✅ Campaign created:', campaign);
    
    // Launch campaign
    await wa.launchCampaign(campaign.id);
    console.log('🚀 Campaign launched!');
    
    // Get campaign status
    const status = await wa.getCampaign(campaign.id);
    console.log('📊 Campaign status:', status);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 8: Analytics and Reporting
// ═══════════════════════════════════════════════════════════════

async function analyticsExample() {
  const wa = new WhatsAppAPI();
  
  try {
    await wa.init();
    
    // Get analytics
    const analytics = await wa.getAnalytics({
      startDate: '2026-10-01',
      endDate: '2026-10-16'
    });
    
    console.log('📊 WhatsApp Analytics:');
    console.log('Status breakdown:', analytics.analytics.statusStats);
    console.log('Message types:', analytics.analytics.typeStats);
    console.log('Daily stats:', analytics.analytics.dailyStats);
    console.log('Instance stats:', analytics.analytics.instanceStats);
    
    // Get message logs
    const logs = await wa.getMessageLogs({
      status: 'sent',
      limit: 10
    });
    
    console.log('📝 Recent sent messages:', logs);
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 9: Error Handling and Retry
// ═══════════════════════════════════════════════════════════════

async function errorHandlingExample() {
  const wa = new WhatsAppAPI({
    RETRY_FAILED_REQUESTS: true,
    MAX_RETRIES: 3,
    DEBUG: true
  });
  
  try {
    await wa.init();
    
    // Try sending message with automatic retry on failure
    const result = await wa.sendMessage(
      'invalid-phone', // This might fail
      'Test message'
    );
    
    console.log('✅ Message sent:', result);
  } catch (error) {
    console.error('❌ Failed after retries:', error.message);
    
    // Handle error gracefully
    // Maybe log to error tracking service, notify admin, etc.
  }
}

// ═══════════════════════════════════════════════════════════════
// Example 10: Integration with Express.js API
// ═══════════════════════════════════════════════════════════════

function expressIntegrationExample() {
  const express = require('express');
  const app = express();
  app.use(express.json());
  
  const wa = new WhatsAppAPI();
  wa.init();
  
  // Send message endpoint
  app.post('/api/send-whatsapp', async (req, res) => {
    try {
      const { phone, message } = req.body;
      
      if (!phone || !message) {
        return res.status(400).json({
          success: false,
          message: 'Phone and message are required'
        });
      }
      
      const result = await wa.sendMessage(phone, message);
      
      res.json({
        success: true,
        result
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  });
  
  // Get status endpoint
  app.get('/api/whatsapp-status', async (req, res) => {
    try {
      const status = await wa.getInstanceStatus();
      res.json(status);
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  });
  
  app.listen(3000, () => {
    console.log('🚀 API server running on http://localhost:3000');
  });
}

// ═══════════════════════════════════════════════════════════════
// Run Examples
// ═══════════════════════════════════════════════════════════════

// Uncomment the example you want to run:

// customConfigExample();
// templateMessageExample();
// createCustomTemplateExample();
// multipleInstancesExample();
// getQRCodeExample();
// getIncomingMessagesExample();
// campaignExample();
// analyticsExample();
// errorHandlingExample();
// expressIntegrationExample();

module.exports = {
  customConfigExample,
  templateMessageExample,
  createCustomTemplateExample,
  multipleInstancesExample,
  getQRCodeExample,
  getIncomingMessagesExample,
  campaignExample,
  analyticsExample,
  errorHandlingExample,
  expressIntegrationExample
};

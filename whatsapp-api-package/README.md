# 🚀 NOREN WhatsApp API - Copy-Paste Ready

**Plug-and-play WhatsApp messaging for any project!**

This package connects to your NOREN backend and provides a simple, powerful API for WhatsApp messaging. Just copy this folder into any project and you're ready to send messages!

---

## 📦 What's Included

- ✅ **Complete WhatsApp API Client** - Send messages, manage templates, handle campaigns
- ✅ **Custom Branding Support** - Use your own business name, phone, website
- ✅ **Multi-Instance Support** - Run multiple WhatsApp numbers from one backend
- ✅ **Rate Limiting** - Automatic rate limiting to prevent spam
- ✅ **Error Handling** - Automatic retry logic for failed messages
- ✅ **Ready-to-use Examples** - 20+ examples for common use cases

---

## 🎯 Quick Start (3 Steps)

### Step 1: Copy the Package

Copy the entire `whatsapp-api-package` folder into your project:

```bash
# Copy to your project
cp -r whatsapp-api-package /path/to/your/project/
```

### Step 2: Install Dependencies

```bash
cd whatsapp-api-package
npm install
```

### Step 3: Configure Your Settings

Edit `config.js` with your details:

```javascript
module.exports = {
  // Your backend URL
  BACKEND_URL: 'https://noren-iqk3.onrender.com',
  
  // Your credentials
  AUTH_EMAIL: 'admin@norenfashion.in',
  AUTH_PASSWORD: 'Noren@Admin2024',
  
  // Your branding (customize this!)
  BRANDING: {
    businessName: 'YOUR BUSINESS NAME',
    supportPhone: '+91XXXXXXXXXX',
    websiteUrl: 'https://yourbusiness.com'
  }
};
```

### Step 4: Test It!

```bash
npm test
```

---

## 💡 Basic Usage

### Send a Simple Message

```javascript
const WhatsAppAPI = require('./whatsapp-api-package');

const wa = new WhatsAppAPI();

// Send message
await wa.quickSend('7984626447', 'Hello from WhatsApp!');
```

### Send OTP

```javascript
const wa = new WhatsAppAPI();

const otp = '123456';
await wa.sendOTP('7984626447', otp);
```

### Send Order Confirmation

```javascript
const wa = new WhatsAppAPI();

await wa.sendOrderConfirmation('7984626447', {
  orderId: 'ORD-001',
  amount: 2999
});
```

---

## 🎨 Custom Branding

Your messages automatically include your branding from `config.js`:

```javascript
// In config.js
BRANDING: {
  businessName: 'My Store',
  supportPhone: '+919999999999',
  websiteUrl: 'https://mystore.com'
}

// Messages will include:
// "My Store"
// "+919999999999"
```

---

## 📱 Complete API Reference

### Instance Management

```javascript
const wa = new WhatsAppAPI();
await wa.init();

// Create instance
await wa.createInstance('my-whatsapp');

// Get status
const status = await wa.getInstanceStatus();

// Get QR code
const qr = await wa.getQRCode();

// List all instances
const instances = await wa.listInstances();

// Disconnect
await wa.disconnectInstance();
```

### Messaging

```javascript
// Simple message
await wa.sendMessage('7984626447', 'Hello!');

// Template message
await wa.sendTemplate('order_confirmation', '7984626447', {
  orderId: 'ORD-001',
  amount: '2999'
});

// Bulk messages
await wa.sendBulk(['7984626447', '9876543210'], 'Bulk message');

// Quick helpers
await wa.sendOTP('7984626447', '123456');
await wa.sendOrderConfirmation('7984626447', { orderId: 'ORD-001', amount: 2999 });
await wa.sendShippingUpdate('7984626447', { orderId: 'ORD-001', trackingNumber: 'TRK123' });
```

### Templates

```javascript
// Get all templates
const templates = await wa.getTemplates();

// Create template
await wa.saveTemplate({
  templateName: 'welcome',
  messageBody: 'Hello {{name}}!',
  variables: ['name'],
  category: 'marketing'
});

// Delete template
await wa.deleteTemplate(templateId);
```

### Incoming Messages

```javascript
// Get unread messages
const messages = await wa.getIncomingMessages({ isRead: false });

// Mark as read
await wa.markMessageRead(messageId);
```

### Campaigns

```javascript
// Create campaign
const campaign = await wa.createCampaign({
  name: 'Summer Sale',
  templateName: 'sale_offer'
});

// Launch campaign
await wa.launchCampaign(campaign.id);

// Get campaigns
const campaigns = await wa.getCampaigns();
```

### Analytics

```javascript
// Get analytics
const analytics = await wa.getAnalytics();

// Get message logs
const logs = await wa.getMessageLogs({
  status: 'sent',
  limit: 100
});
```

---

## 🔌 Integration Examples

### Express.js API

```javascript
const express = require('express');
const WhatsAppAPI = require('./whatsapp-api-package');

const app = express();
const wa = new WhatsAppAPI();

app.post('/send-whatsapp', async (req, res) => {
  const { phone, message } = req.body;
  const result = await wa.quickSend(phone, message);
  res.json(result);
});

app.listen(3000);
```

### React/Next.js Frontend

```javascript
// API route: /api/whatsapp/send
export default async function handler(req, res) {
  const WhatsAppAPI = require('./whatsapp-api-package');
  const wa = new WhatsAppAPI();
  
  const result = await wa.sendMessage(
    req.body.phone,
    req.body.message
  );
  
  res.json(result);
}
```

### Webhook Integration

```javascript
// Order webhook
app.post('/webhooks/order-created', async (req, res) => {
  const order = req.body;
  
  await wa.sendOrderConfirmation(order.phone, {
    orderId: order.id,
    amount: order.total
  });
  
  res.json({ success: true });
});
```

---

## 🔐 Authentication Options

### Option 1: Direct Token

```javascript
const wa = new WhatsAppAPI({
  AUTH_TOKEN: 'your-jwt-token-here'
});
```

### Option 2: Email/Password (Auto-login)

```javascript
// In config.js
AUTH_EMAIL: 'admin@norenfashion.in',
AUTH_PASSWORD: 'Noren@Admin2024'
```

---

## 🌍 Multi-Instance Setup

Use different WhatsApp numbers for different purposes:

```javascript
// Create instances
await wa.createInstance('sales');
await wa.createInstance('support');

// Send from specific instance
await wa.sendMessage('7984626447', 'From Sales', 'sales');
await wa.sendMessage('7984626447', 'From Support', 'support');
```

---

## 🎯 Use Cases

### E-commerce
- ✅ Order confirmations
- ✅ Shipping updates
- ✅ Delivery notifications
- ✅ Abandoned cart reminders

### Authentication
- ✅ OTP verification
- ✅ Password reset codes
- ✅ Login alerts

### Customer Support
- ✅ Automated responses
- ✅ Ticket updates
- ✅ Support notifications

### Marketing
- ✅ Promotional campaigns
- ✅ Product launches
- ✅ Special offers
- ✅ Event reminders

---

## 📂 File Structure

```
whatsapp-api-package/
├── index.js              # Main API client
├── config.js             # Configuration (EDIT THIS!)
├── package.json          # Dependencies
├── README.md            # This file
└── examples/
    ├── test.js          # Quick test script
    ├── basic-usage.js   # Simple examples
    └── advanced-usage.js # Advanced features
```

---

## 🔧 Configuration Reference

### config.js Options

```javascript
{
  // Required
  BACKEND_URL: 'https://your-backend.com',
  AUTH_EMAIL: 'your@email.com',
  AUTH_PASSWORD: 'your-password',
  
  // Optional
  DEFAULT_INSTANCE: 'default',
  AUTO_CREATE_INSTANCE: true,
  REQUEST_TIMEOUT: 30000,
  RETRY_FAILED_REQUESTS: true,
  MAX_RETRIES: 3,
  DEBUG: false,
  
  // Branding (customize for your business!)
  BRANDING: {
    businessName: 'Your Business',
    supportPhone: '+919999999999',
    websiteUrl: 'https://yourbusiness.com',
    companyInfo: {
      name: 'Your Company',
      address: 'Your Address',
      email: 'your@email.com'
    }
  },
  
  // Rate limiting
  RATE_LIMIT: {
    enabled: true,
    maxRequestsPerMinute: 20
  }
}
```

---

## 🚨 Troubleshooting

### Issue: "Instance not connected"
**Solution:** Scan the QR code first
```javascript
const qr = await wa.getQRCode();
console.log(qr); // Scan this with WhatsApp
```

### Issue: "Authentication failed"
**Solution:** Check credentials in config.js
```javascript
AUTH_EMAIL: 'correct@email.com',
AUTH_PASSWORD: 'correct-password'
```

### Issue: "Rate limit exceeded"
**Solution:** Reduce message frequency or adjust rate limit
```javascript
RATE_LIMIT: {
  enabled: true,
  maxRequestsPerMinute: 10  // Reduce this
}
```

### Issue: "Backend not reachable"
**Solution:** Verify backend URL
```javascript
BACKEND_URL: 'https://correct-backend-url.com'
```

---

## 📞 Support

- **Backend API:** https://noren-iqk3.onrender.com
- **Business:** NOREN Fashion
- **Phone:** +917984626447
- **Email:** supportnoren1@gmail.com

---

## 🎉 You're Ready!

1. ✅ Copy the package to your project
2. ✅ Edit `config.js` with your details
3. ✅ Run `npm install`
4. ✅ Test with `npm test`
5. ✅ Start sending WhatsApp messages!

**That's it! Your WhatsApp API is ready to use across any project!** 🚀

---

## 📝 Quick Reference Card

```javascript
// Initialize
const WhatsAppAPI = require('./whatsapp-api-package');
const wa = new WhatsAppAPI();
await wa.init();

// Send message
await wa.sendMessage('7984626447', 'Hello!');

// Quick helpers
await wa.sendOTP('7984626447', '123456');
await wa.sendOrderConfirmation('7984626447', { orderId: 'ORD-001', amount: 2999 });

// Check status
const status = await wa.getInstanceStatus();

// Get QR code
const qr = await wa.getQRCode();
```

---

## 🔒 Security Best Practices

1. **Never commit config.js with real credentials**
   - Add to `.gitignore`
   - Use environment variables in production

2. **Use environment variables**
   ```javascript
   AUTH_EMAIL: process.env.WA_EMAIL,
   AUTH_PASSWORD: process.env.WA_PASSWORD
   ```

3. **Implement rate limiting**
   - Already built-in!
   - Configurable in config.js

4. **Validate phone numbers**
   - API automatically formats numbers
   - Add your own validation for business logic

---

## 📄 License

MIT License - Feel free to use in any project!

---

**Made with ❤️ by NOREN Fashion**

*Copy-paste ready WhatsApp API for developers*

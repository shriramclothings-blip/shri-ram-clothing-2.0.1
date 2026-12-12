# 📖 How to Use - Step by Step

This document explains exactly how to use the WhatsApp API package in your project.

---

## 🎯 Copy-Paste into ANY Project

This package works with:
- ✅ Node.js / Express
- ✅ React / Next.js / Vue
- ✅ PHP / Laravel / WordPress
- ✅ Python / Django / Flask
- ✅ Any other web framework

---

## 📦 Installation (3 Steps)

### Step 1: Copy the Package

Copy the **entire** `whatsapp-api-package` folder into your project:

```bash
# Copy to your project root
cp -r whatsapp-api-package /path/to/your/project/
```

### Step 2: Install Dependencies

```bash
cd whatsapp-api-package
npm install
```

### Step 3: Configure

Edit `config.js` with your details:

```javascript
module.exports = {
  BACKEND_URL: 'https://noren-iqk3.onrender.com',
  AUTH_EMAIL: 'admin@norenfashion.in',
  AUTH_PASSWORD: 'Noren@Admin2024',
  
  // CUSTOMIZE YOUR BRANDING HERE ↓
  BRANDING: {
    businessName: 'YOUR BUSINESS NAME',
    supportPhone: '+91XXXXXXXXXX',
    websiteUrl: 'https://yourbusiness.com'
  }
};
```

---

## ✅ Test Your Setup

Run the test script to verify everything works:

```bash
npm test
```

You should see:
```
✅ API initialized
✅ Status check complete
✅ Templates fetched
🎉 All tests passed!
```

---

## 💬 Send Your First Message

### Method 1: Quick Send (Easiest)

```javascript
const WhatsAppAPI = require('./whatsapp-api-package');

const wa = new WhatsAppAPI();

// That's it! Send a message
await wa.quickSend('7984626447', 'Hello from WhatsApp!');
```

### Method 2: Initialize First

```javascript
const WhatsAppAPI = require('./whatsapp-api-package');

const wa = new WhatsAppAPI();

// Initialize once
await wa.init();

// Send messages
await wa.sendMessage('7984626447', 'Hello!');
await wa.sendMessage('9876543210', 'Another message');
```

---

## 🔥 Common Use Cases

### 1. Send OTP

```javascript
const wa = new WhatsAppAPI();

const otp = '123456';
await wa.sendOTP('7984626447', otp);
```

**Output message:**
```
Your OTP for NOREN Fashion is: 123456

Valid for 10 minutes. Do not share with anyone.
```

### 2. Order Confirmation

```javascript
const wa = new WhatsAppAPI();

await wa.sendOrderConfirmation('7984626447', {
  orderId: 'ORD-2024-001',
  amount: 2999
});
```

**Output message:**
```
✅ Order Confirmed!

Order ID: ORD-2024-001
Amount: ₹2999

Thank you for shopping with NOREN Fashion!

Track: https://www.norenfastion.shop/orders/ORD-2024-001
```

### 3. Shipping Update

```javascript
const wa = new WhatsAppAPI();

await wa.sendShippingUpdate('7984626447', {
  orderId: 'ORD-2024-001',
  trackingNumber: 'DELH123456789',
  expectedDate: '20 Oct 2026'
});
```

**Output message:**
```
📦 Your order is on the way!

Order ID: ORD-2024-001
Tracking: DELH123456789
Expected Delivery: 20 Oct 2026

NOREN Fashion
```

### 4. Custom Branded Message

```javascript
const wa = new WhatsAppAPI();

await wa.sendBrandedMessage(
  '7984626447',
  'Thank you for your purchase! Your order will arrive soon.'
);
```

**Output message:**
```
Thank you for your purchase! Your order will arrive soon.

---
NOREN Fashion
+917984626447
```

---

## 🚀 Integration Examples

### Express.js Server

```javascript
const express = require('express');
const WhatsAppAPI = require('./whatsapp-api-package');

const app = express();
app.use(express.json());

const wa = new WhatsAppAPI();
wa.init();

// Send message endpoint
app.post('/send-whatsapp', async (req, res) => {
  const { phone, message } = req.body;
  const result = await wa.sendMessage(phone, message);
  res.json(result);
});

app.listen(3000);
```

### Next.js API Route

```javascript
// pages/api/whatsapp.js
const WhatsAppAPI = require('../../whatsapp-api-package');

let wa = null;

export default async function handler(req, res) {
  if (!wa) {
    wa = new WhatsAppAPI();
    await wa.init();
  }
  
  const result = await wa.sendMessage(
    req.body.phone,
    req.body.message
  );
  
  res.json(result);
}
```

### React Component

```javascript
// Send WhatsApp from React frontend
const SendWhatsApp = () => {
  const sendMessage = async () => {
    const response = await fetch('/api/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '7984626447',
        message: 'Hello from React!'
      })
    });
    
    const data = await response.json();
    console.log(data);
  };
  
  return <button onClick={sendMessage}>Send WhatsApp</button>;
};
```

---

## 📱 Check WhatsApp Connection

### Check if Connected

```javascript
const wa = new WhatsAppAPI();

const status = await wa.getInstanceStatus();

if (status.instance.status === 'connected') {
  console.log('✅ WhatsApp is connected');
  console.log('📞 Phone:', status.instance.phoneNumber);
} else {
  console.log('❌ Not connected');
}
```

### Get QR Code to Connect

```javascript
const wa = new WhatsAppAPI();

const qrCode = await wa.getQRCode();

if (qrCode) {
  console.log('📱 Scan this QR code with WhatsApp:');
  console.log(qrCode); // Data URL - can display in browser
  
  // Save to file
  const fs = require('fs');
  const base64 = qrCode.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync('qr.png', base64, 'base64');
} else {
  console.log('✅ Already connected!');
}
```

---

## 🎨 Customize Your Branding

All messages use your branding from `config.js`:

```javascript
// config.js
BRANDING: {
  businessName: 'My Store',        // Used in messages
  supportPhone: '+919999999999',    // Shown to customers
  websiteUrl: 'https://mystore.com', // Used in links
  companyInfo: {
    name: 'My Company Pvt Ltd',
    address: 'Mumbai, India',
    email: 'support@mystore.com'
  }
}
```

Then all messages automatically include your branding!

---

## 🔧 Advanced Features

### Send Bulk Messages

```javascript
const wa = new WhatsAppAPI();
await wa.init();

const phones = ['7984626447', '9876543210', '8765432109'];
const message = '🎉 Special offer! 50% off today!';

const results = await wa.sendBulk(phones, message);

console.log(`Sent: ${results.sent}`);
console.log(`Failed: ${results.failed}`);
```

### Use Message Templates

```javascript
const wa = new WhatsAppAPI();
await wa.init();

// Send using pre-defined template
await wa.sendTemplate('order_confirmation', '7984626447', {
  customerName: 'John Doe',
  orderId: 'ORD-001',
  amount: '2999'
});
```

### Multiple WhatsApp Instances

```javascript
const wa = new WhatsAppAPI();
await wa.init();

// Create different instances for different purposes
await wa.createInstance('sales');
await wa.createInstance('support');

// Send from specific instance
await wa.sendMessage('7984626447', 'From Sales', 'sales');
await wa.sendMessage('7984626447', 'From Support', 'support');
```

---

## 🆘 Troubleshooting

### Problem: "Module not found"
**Solution:** Make sure you installed dependencies
```bash
cd whatsapp-api-package
npm install
```

### Problem: "Authentication failed"
**Solution:** Check credentials in `config.js`
```javascript
AUTH_EMAIL: 'correct@email.com',
AUTH_PASSWORD: 'correct-password'
```

### Problem: "Instance not connected"
**Solution:** Get QR code and scan with WhatsApp
```javascript
const qr = await wa.getQRCode();
console.log(qr); // Scan this
```

### Problem: "Backend not reachable"
**Solution:** Check backend URL in `config.js`
```javascript
BACKEND_URL: 'https://noren-iqk3.onrender.com'
```

---

## 📚 More Help

- **Complete API Reference:** See `README.md`
- **Integration Guides:** See `INTEGRATION_GUIDE.md`
- **Examples:** See `examples/` folder
- **Quick Reference:** See `QUICK_START.txt`

---

## 🎉 You're Ready!

1. ✅ Copy package to your project
2. ✅ Run `npm install`
3. ✅ Edit `config.js`
4. ✅ Run `npm test`
5. ✅ Start using `wa.quickSend()`

**That's it! You can now send WhatsApp messages from any project!**

---

## 💡 Pro Tips

1. **Initialize once** - Call `wa.init()` once at app startup, not on every request
2. **Reuse instance** - Create one WhatsAppAPI instance and reuse it
3. **Handle errors** - Always wrap in try-catch for production
4. **Test first** - Use test.js to verify setup before integrating
5. **Custom branding** - Always set your BRANDING in config.js

---

**Made with ❤️ by NOREN Fashion**

*Copy-paste ready for ANY project!*

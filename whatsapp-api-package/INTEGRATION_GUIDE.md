# 🚀 Integration Guide - Copy-Paste into ANY Project

This guide shows you how to integrate the NOREN WhatsApp API into different types of projects.

---

## 📋 Table of Contents

1. [Node.js/Express Project](#nodejs-express)
2. [React/Next.js Project](#react-nextjs)
3. [PHP Project](#php-project)
4. [Python/Django/Flask Project](#python-project)
5. [WordPress Plugin](#wordpress)
6. [Standalone Microservice](#microservice)
7. [Webhook Integration](#webhooks)

---

## 🟢 Node.js/Express Project {#nodejs-express}

### Step 1: Copy Package
```bash
cp -r whatsapp-api-package /your/project/root/
cd /your/project/root/whatsapp-api-package
npm install
```

### Step 2: Configure
Edit `whatsapp-api-package/config.js`:
```javascript
BACKEND_URL: 'https://noren-iqk3.onrender.com',
AUTH_EMAIL: 'admin@norenfashion.in',
AUTH_PASSWORD: 'Noren@Admin2024',
BRANDING: {
  businessName: 'YOUR BUSINESS NAME HERE'
}
```

### Step 3: Use in Express
```javascript
// server.js
const express = require('express');
const WhatsAppAPI = require('./whatsapp-api-package');

const app = express();
app.use(express.json());

const wa = new WhatsAppAPI();
wa.init(); // Initialize once at startup

// Send message endpoint
app.post('/api/send-whatsapp', async (req, res) => {
  try {
    const { phone, message } = req.body;
    const result = await wa.sendMessage(phone, message);
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Send OTP endpoint
app.post('/api/send-otp', async (req, res) => {
  try {
    const { phone, otp } = req.body;
    const result = await wa.sendOTP(phone, otp);
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Order confirmation endpoint
app.post('/api/orders/notify', async (req, res) => {
  try {
    const { phone, orderId, amount } = req.body;
    const result = await wa.sendOrderConfirmation(phone, { orderId, amount });
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(3000, () => console.log('Server running on port 3000'));
```

### Step 4: Use in Your Code
```javascript
// In your order processing code
const wa = require('./whatsapp-api-package').default;

// After order creation
app.post('/orders', async (req, res) => {
  const order = await createOrder(req.body);
  
  // Send WhatsApp notification
  await wa.sendOrderConfirmation(order.customerPhone, {
    orderId: order.id,
    amount: order.total
  });
  
  res.json(order);
});
```

---

## ⚛️ React/Next.js Project {#react-nextjs}

### Step 1: Copy Package
```bash
cp -r whatsapp-api-package /your/nextjs/project/
cd whatsapp-api-package
npm install
```

### Step 2: Create API Route
```javascript
// pages/api/whatsapp/send.js
const WhatsAppAPI = require('../../../whatsapp-api-package');

let wa = null;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  
  try {
    // Initialize once
    if (!wa) {
      wa = new WhatsAppAPI();
      await wa.init();
    }
    
    const { phone, message } = req.body;
    const result = await wa.sendMessage(phone, message);
    
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
}
```

### Step 3: Use in Frontend
```javascript
// components/SendWhatsApp.jsx
import { useState } from 'react';

export default function SendWhatsApp() {
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  
  const sendMessage = async () => {
    setStatus('Sending...');
    
    const response = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, message })
    });
    
    const data = await response.json();
    
    if (data.success) {
      setStatus('✅ Message sent!');
    } else {
      setStatus('❌ Failed: ' + data.error);
    }
  };
  
  return (
    <div>
      <input 
        placeholder="Phone" 
        value={phone} 
        onChange={(e) => setPhone(e.target.value)} 
      />
      <textarea 
        placeholder="Message" 
        value={message} 
        onChange={(e) => setMessage(e.target.value)} 
      />
      <button onClick={sendMessage}>Send WhatsApp</button>
      <p>{status}</p>
    </div>
  );
}
```

---

## 🐘 PHP Project {#php-project}

### Step 1: Create API Wrapper
```bash
cp -r whatsapp-api-package /var/www/html/
cd whatsapp-api-package
npm install
```

### Step 2: Create PHP Bridge
```php
<?php
// whatsapp.php

class WhatsAppAPI {
    private $nodeScriptPath;
    
    public function __construct() {
        $this->nodeScriptPath = __DIR__ . '/whatsapp-api-package';
    }
    
    public function sendMessage($phone, $message) {
        $command = sprintf(
            'node %s/send.js %s %s',
            escapeshellarg($this->nodeScriptPath),
            escapeshellarg($phone),
            escapeshellarg($message)
        );
        
        $output = shell_exec($command);
        return json_decode($output, true);
    }
    
    public function sendOTP($phone, $otp) {
        $message = "Your OTP is: $otp\n\nValid for 10 minutes.";
        return $this->sendMessage($phone, $message);
    }
    
    public function sendOrderConfirmation($phone, $orderId, $amount) {
        $command = sprintf(
            'node %s/send-order.js %s %s %s',
            escapeshellarg($this->nodeScriptPath),
            escapeshellarg($phone),
            escapeshellarg($orderId),
            escapeshellarg($amount)
        );
        
        $output = shell_exec($command);
        return json_decode($output, true);
    }
}

// Usage
$wa = new WhatsAppAPI();
$result = $wa->sendOTP('7984626447', '123456');
echo json_encode($result);
?>
```

### Step 3: Create Node.js Helpers
```javascript
// whatsapp-api-package/send.js
const WhatsAppAPI = require('./index');

(async () => {
  const wa = new WhatsAppAPI();
  const phone = process.argv[2];
  const message = process.argv[3];
  
  const result = await wa.quickSend(phone, message);
  console.log(JSON.stringify(result));
})();
```

---

## 🐍 Python/Django/Flask Project {#python-project}

### Step 1: Copy Package
```bash
cp -r whatsapp-api-package /your/python/project/
cd whatsapp-api-package
npm install
```

### Step 2: Create Python Bridge
```python
# whatsapp.py
import subprocess
import json
import os

class WhatsAppAPI:
    def __init__(self):
        self.script_path = os.path.join(
            os.path.dirname(__file__), 
            'whatsapp-api-package'
        )
    
    def send_message(self, phone, message):
        """Send WhatsApp message"""
        result = subprocess.run(
            ['node', f'{self.script_path}/send.js', phone, message],
            capture_output=True,
            text=True
        )
        return json.loads(result.stdout)
    
    def send_otp(self, phone, otp):
        """Send OTP via WhatsApp"""
        message = f"Your OTP is: {otp}\n\nValid for 10 minutes."
        return self.send_message(phone, message)
    
    def send_order_confirmation(self, phone, order_id, amount):
        """Send order confirmation"""
        result = subprocess.run(
            [
                'node', 
                f'{self.script_path}/send-order.js',
                phone, 
                order_id, 
                str(amount)
            ],
            capture_output=True,
            text=True
        )
        return json.loads(result.stdout)

# Usage
wa = WhatsAppAPI()
result = wa.send_otp('7984626447', '123456')
print(result)
```

### Step 3: Use in Django Views
```python
# views.py
from django.http import JsonResponse
from .whatsapp import WhatsAppAPI

wa = WhatsAppAPI()

def send_otp(request):
    phone = request.POST.get('phone')
    otp = request.POST.get('otp')
    
    result = wa.send_otp(phone, otp)
    
    return JsonResponse(result)

def order_created(request):
    order = Order.objects.create(**request.POST)
    
    # Send WhatsApp notification
    wa.send_order_confirmation(
        order.customer_phone,
        order.id,
        order.total
    )
    
    return JsonResponse({'order': order.id})
```

---

## 📱 WordPress Plugin {#wordpress}

### Step 1: Create Plugin Structure
```
wp-content/plugins/noren-whatsapp/
├── noren-whatsapp.php
├── whatsapp-api-package/  (copy here)
└── includes/
    └── whatsapp-api.php
```

### Step 2: Main Plugin File
```php
<?php
/**
 * Plugin Name: NOREN WhatsApp Integration
 * Description: Send WhatsApp messages from WordPress
 * Version: 1.0.0
 */

require_once plugin_dir_path(__FILE__) . 'includes/whatsapp-api.php';

// Initialize
function noren_whatsapp_init() {
    if (class_exists('NOREN_WhatsApp_API')) {
        global $noren_whatsapp;
        $noren_whatsapp = new NOREN_WhatsApp_API();
    }
}
add_action('plugins_loaded', 'noren_whatsapp_init');

// Send WhatsApp on new order (WooCommerce)
add_action('woocommerce_new_order', function($order_id) {
    global $noren_whatsapp;
    
    $order = wc_get_order($order_id);
    $phone = $order->get_billing_phone();
    
    $noren_whatsapp->send_order_confirmation(
        $phone,
        $order_id,
        $order->get_total()
    );
});
?>
```

---

## 🔧 Standalone Microservice {#microservice}

### Create Dedicated WhatsApp Service
```javascript
// whatsapp-service.js
const express = require('express');
const WhatsAppAPI = require('./whatsapp-api-package');

const app = express();
app.use(express.json());

const wa = new WhatsAppAPI();
wa.init();

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'whatsapp-api' });
});

// Send message
app.post('/send', async (req, res) => {
  const { phone, message } = req.body;
  const result = await wa.sendMessage(phone, message);
  res.json(result);
});

// Send OTP
app.post('/otp', async (req, res) => {
  const { phone, otp } = req.body;
  const result = await wa.sendOTP(phone, otp);
  res.json(result);
});

// Send order confirmation
app.post('/order', async (req, res) => {
  const { phone, orderId, amount } = req.body;
  const result = await wa.sendOrderConfirmation(phone, { orderId, amount });
  res.json(result);
});

// Get status
app.get('/status', async (req, res) => {
  const status = await wa.getInstanceStatus();
  res.json(status);
});

app.listen(4000, () => {
  console.log('🚀 WhatsApp Microservice running on port 4000');
});
```

### Docker Deployment
```dockerfile
# Dockerfile
FROM node:18-alpine

WORKDIR /app

COPY whatsapp-api-package/package*.json ./
RUN npm install

COPY whatsapp-api-package ./
COPY whatsapp-service.js ./

EXPOSE 4000

CMD ["node", "whatsapp-service.js"]
```

---

## 🔗 Webhook Integration {#webhooks}

### Stripe Webhooks
```javascript
// stripe-webhook.js
const express = require('express');
const WhatsAppAPI = require('./whatsapp-api-package');

const app = express();
const wa = new WhatsAppAPI();

app.post('/webhooks/stripe', express.raw({type: 'application/json'}), async (req, res) => {
  const event = JSON.parse(req.body);
  
  if (event.type === 'payment_intent.succeeded') {
    const payment = event.data.object;
    
    await wa.sendMessage(
      payment.customer_phone,
      `Payment of ₹${payment.amount / 100} received successfully!`
    );
  }
  
  res.json({ received: true });
});
```

### Shopify Webhooks
```javascript
app.post('/webhooks/shopify/order-created', async (req, res) => {
  const order = req.body;
  
  await wa.sendOrderConfirmation(order.phone, {
    orderId: order.id,
    amount: order.total_price
  });
  
  res.json({ success: true });
});
```

---

## ✅ Verification Checklist

After integration, verify:

- [ ] `config.js` has your backend URL
- [ ] Auth credentials are correct
- [ ] Custom branding is set
- [ ] Dependencies installed (`npm install`)
- [ ] Test script works (`npm test`)
- [ ] Messages are sending successfully
- [ ] Error handling is in place
- [ ] Rate limiting is configured

---

## 🆘 Common Integration Issues

### Issue: Module not found
```bash
# Make sure you're in the right directory
cd whatsapp-api-package
npm install
```

### Issue: Authentication failed
```javascript
// Check config.js
AUTH_EMAIL: 'correct@email.com',
AUTH_PASSWORD: 'correct-password'
```

### Issue: CORS errors (frontend)
```javascript
// Add CORS middleware
app.use(cors({
  origin: 'http://localhost:3000'
}));
```

---

## 🎯 Ready to Go!

Choose your integration method above, copy-paste the code, and you're done!

**Need help?** Contact: supportnoren1@gmail.com

---

**Made with ❤️ by NOREN Fashion**

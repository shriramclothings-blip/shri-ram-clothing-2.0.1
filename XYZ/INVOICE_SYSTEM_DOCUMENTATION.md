# 🧾 Professional Invoice System Documentation

## Overview

A comprehensive, industry-standard invoice management system with PDF generation, QR codes, unique invoice IDs, WhatsApp/Email delivery, and advanced admin features.

---

## ✨ Features

### **User Features**
- ✅ **Automatic Invoice Generation** - Invoices auto-generated for all paid orders
- ✅ **Download PDF Anytime** - Professional PDF invoices available from order history
- ✅ **Email Delivery** - Send invoices directly to email
- ✅ **WhatsApp Delivery** - Share invoices via WhatsApp
- ✅ **QR Code Access** - Each invoice has a unique QR code for instant verification
- ✅ **10-Digit Unique Invoice ID** - Format: `INV-YYMMDDHHXX` (e.g., INV-2611281530)
- ✅ **Public Invoice Viewer** - View invoices without login via secure token

### **Admin Features**
- ✅ **Invoice Management Dashboard** - View all invoices with advanced filters
- ✅ **Search by Invoice Number** - Instant invoice lookup
- ✅ **QR Code Scanner** - Scan customer QR codes to access invoices
- ✅ **Bulk Operations** - Download, email, or WhatsApp invoices to customers
- ✅ **Invoice Statistics** - Total revenue, pending payments, monthly trends
- ✅ **Download Tracking** - Track when and how invoices are accessed
- ✅ **Admin Audit Logs** - Complete audit trail of all invoice operations
- ✅ **Company Settings** - Configure logo, signature, GSTIN, bank details

### **Professional Invoice Design**
- 📄 **Industry-Standard Layout** - Clean, professional PDF design
- 🏢 **Company Branding** - Logo, tagline, and custom colors
- 📊 **Detailed Breakdown** - Itemized list with quantities, prices, taxes
- 💰 **Payment Calculations** - Subtotal, discounts, delivery, total with breakdown
- 📍 **Customer Details** - Complete billing and shipping address
- ✍️ **Digital Signature** - Authorized signature section
- 🔐 **QR Code** - Embedded QR code for instant verification
- 📱 **Mobile Responsive** - Looks great on all devices

---

## 🚀 Installation & Setup

### 1. Install Dependencies

```bash
cd backend
npm install pdfkit qrcode sharp
```

### 2. Run Database Migration

```bash
node run-invoice-migration.js
```

This will create:
- Invoice tracking columns in orders table
- Invoice downloads tracking table
- Admin logs table
- Company settings table
- Invoice generation functions and triggers

### 3. Configure Company Settings (Optional)

Update company branding via API or database:

```sql
UPDATE src_company_settings SET
  company_name = 'NOREN Fashion',
  company_tagline = 'Premium Fashion & Lifestyle',
  logo_url = 'https://your-cdn.com/logo.png',
  signature_url = 'https://your-cdn.com/signature.png',
  address = 'SURAT, GUJARAT - 395001, INDIA',
  phone = '+91 798 462 6447',
  email = 'supportnoren1@gmail.com',
  website = 'www.norenfastion.shop',
  gstin = 'YOUR_GSTIN_NUMBER',
  pan = 'YOUR_PAN_NUMBER',
  invoice_footer = 'Thank you for shopping with us!';
```

### 4. Test Invoice Generation

Create a test order and verify:
- Invoice number is auto-generated
- Invoice token is created
- QR code is generated
- PDF downloads correctly

---

## 📡 API Endpoints

### **User Endpoints** (Requires Authentication)

#### Download Invoice PDF
```http
GET /api/invoices/download/:orderId
Authorization: Bearer <token>
Response: application/pdf
```

#### Email Invoice
```http
POST /api/invoices/email/:orderId
Authorization: Bearer <token>
Body: { "email": "customer@example.com" } (optional - defaults to order email)
```

#### WhatsApp Invoice
```http
POST /api/invoices/whatsapp/:orderId
Authorization: Bearer <token>
```

---

### **Public Endpoints** (No Authentication)

#### Get Invoice Details by Token
```http
GET /api/invoices/public/:token
Response: JSON with invoice details
```

#### Download Invoice PDF by Token
```http
GET /api/invoices/public/:token/download
Response: application/pdf
```

---

### **Admin Endpoints** (Requires Admin Role)

#### Get All Invoices
```http
GET /api/invoices/admin/all?page=1&limit=20&status=paid&search=INV-2024
Authorization: Bearer <admin-token>
Query Parameters:
  - page: number (default: 1)
  - limit: number (default: 20)
  - status: string (pending, confirmed, shipped, etc.)
  - payment_status: string (paid, pending)
  - search: string (invoice number, order ID, customer name, email, phone)
  - from_date: string (YYYY-MM-DD)
  - to_date: string (YYYY-MM-DD)
```

#### Search Invoice by Number
```http
GET /api/invoices/admin/search/:invoiceNumber
Authorization: Bearer <admin-token>
Example: GET /api/invoices/admin/search/INV-2611281530
```

#### Download Invoice (Admin)
```http
GET /api/invoices/admin/download/:orderId
Authorization: Bearer <admin-token>
Response: application/pdf
```

#### Send Invoice to Customer
```http
POST /api/invoices/admin/send/:orderId
Authorization: Bearer <admin-token>
Body: {
  "method": "email" | "whatsapp",
  "email": "customer@example.com" (optional for email),
  "phone": "+919876543210" (optional for whatsapp)
}
```

#### Get Invoice Statistics
```http
GET /api/invoices/admin/stats
Authorization: Bearer <admin-token>
Response: {
  "total_invoices": number,
  "paid_invoices": number,
  "pending_invoices": number,
  "total_revenue": number,
  "today_invoices": number,
  "week_invoices": number,
  "month_invoices": number
}
```

#### Update Company Settings
```http
PUT /api/invoices/admin/settings
Authorization: Bearer <admin-token>
Body: {
  "company_name": string,
  "company_tagline": string,
  "logo_url": string,
  "signature_url": string,
  "address": string,
  "phone": string,
  "email": string,
  "website": string,
  "gstin": string,
  "pan": string,
  "invoice_footer": string,
  "invoice_prefix": string (default: "INV"),
  "terms_conditions": string
}
```

#### Get Company Settings
```http
GET /api/invoices/admin/settings
Authorization: Bearer <admin-token>
```

---

## 🎨 Frontend Integration

### User Orders Page

Updated `Orders.jsx` with invoice buttons:
- Download PDF button
- Email Invoice button
- WhatsApp Invoice button

All buttons appear only for paid orders with generated invoices.

### Invoice Viewer Page

New public route: `/invoice/:token`

Features:
- View complete invoice details
- Download PDF
- Share link
- No login required (secure token-based access)

### Admin Invoice Management

New admin route: `/admin/invoices`

Features:
- Dashboard with statistics
- Search and filter invoices
- Download PDFs
- Send via email/WhatsApp
- Track downloads and actions
- Pagination support

---

## 🔐 Security Features

1. **Secure Tokens** - Cryptographically secure random tokens for public access
2. **Unique Invoice Numbers** - Generated server-side with collision prevention
3. **Admin Audit Logs** - All admin actions are logged with IP and details
4. **Download Tracking** - Track when and how invoices are accessed
5. **Role-Based Access** - Admin features restricted to authorized users
6. **QR Code Verification** - Each invoice has a verifiable QR code

---

## 📊 Database Schema

### src_orders (Extended)
```sql
invoice_number VARCHAR(20) UNIQUE
invoice_generated_at TIMESTAMP
invoice_token VARCHAR(255) UNIQUE
invoice_qr_data TEXT
```

### src_invoice_downloads
```sql
id SERIAL PRIMARY KEY
order_id INTEGER REFERENCES src_orders(id)
invoice_number VARCHAR(20)
downloaded_by INTEGER REFERENCES src_users(id)
download_type VARCHAR(20) -- 'pdf', 'email', 'whatsapp', 'admin'
ip_address VARCHAR(60)
user_agent TEXT
downloaded_at TIMESTAMP
```

### src_invoice_admin_logs
```sql
id SERIAL PRIMARY KEY
admin_id INTEGER REFERENCES src_users(id)
invoice_number VARCHAR(20)
order_id INTEGER REFERENCES src_orders(id)
action VARCHAR(50) -- 'search', 'download', 'send_email', 'send_whatsapp'
details JSONB
ip_address VARCHAR(60)
created_at TIMESTAMP
```

### src_company_settings
```sql
id SERIAL PRIMARY KEY
company_name VARCHAR(255)
company_tagline VARCHAR(255)
logo_url TEXT
signature_url TEXT
address TEXT
phone VARCHAR(20)
email VARCHAR(100)
website VARCHAR(255)
gstin VARCHAR(20)
pan VARCHAR(20)
bank_name VARCHAR(100)
bank_account VARCHAR(50)
bank_ifsc VARCHAR(20)
terms_conditions TEXT
invoice_footer TEXT
invoice_prefix VARCHAR(10)
updated_at TIMESTAMP
```

---

## 📱 Usage Examples

### Customer Downloads Invoice

1. Customer goes to Orders page (`/orders`)
2. Expands their order
3. Clicks "Invoice" button (blue download button)
4. PDF downloads automatically with filename `Invoice_INV-2611281530.pdf`

### Customer Receives Invoice via WhatsApp

1. Customer clicks "WhatsApp" button in orders
2. Invoice link sent to their registered mobile number
3. Customer receives message with invoice number and direct link
4. Clicking link opens public invoice viewer
5. Can view online or download PDF

### Admin Searches Invoice

1. Admin goes to Invoice Management (`/admin/invoices`)
2. Enters invoice number in search: `INV-2611281530`
3. Clicks search button
4. Invoice details displayed instantly
5. Can download, email, or WhatsApp from admin panel

### QR Code Workflow

1. Customer receives physical receipt with QR code
2. Scans QR code with phone camera
3. Automatically opens: `https://www.norenfastion.shop/invoice/{token}`
4. Views complete invoice details online
5. Can download PDF if needed

---

## 🎯 Key Benefits

### For Customers
- ✅ Instant access to professional invoices
- ✅ Download anytime from order history
- ✅ Receive via email or WhatsApp
- ✅ QR code for easy verification
- ✅ No login needed to view (via token)

### For Business
- ✅ Professional, branded invoices
- ✅ Automatic generation (zero manual work)
- ✅ Complete audit trail
- ✅ Reduce support queries
- ✅ Industry-standard compliance
- ✅ Track invoice access and downloads

### For Support Team
- ✅ Instant invoice lookup by number
- ✅ QR code scanner for quick access
- ✅ Resend invoices easily
- ✅ Complete customer order history
- ✅ Audit logs for troubleshooting

---

## 🔧 Customization

### Change Invoice Prefix

```sql
UPDATE src_company_settings SET invoice_prefix = 'INV';
```

Supported formats: `INV`, `BILL`, `RCPT`, etc.

### Customize PDF Design

Edit `backend/services/invoiceGenerator.js`:
- Colors: Search for hex colors like `#4A90E2`
- Fonts: Change font families and sizes
- Layout: Adjust positioning and spacing
- Logo: Update logo dimensions and placement

### Add Custom Fields

1. Add fields to company_settings table
2. Update `getCompanySettings()` function
3. Modify PDF template in `generateInvoicePDF()`

---

## 🐛 Troubleshooting

### Invoice Not Generating

**Check:**
1. Order payment_status is 'paid'
2. Database trigger is active: `SELECT * FROM pg_trigger WHERE tgname = 'trigger_auto_generate_invoice';`
3. Run migration again if needed

### PDF Download Fails

**Check:**
1. pdfkit and qrcode packages installed
2. Order has invoice_number and invoice_token
3. Check server logs for errors

### QR Code Not Working

**Check:**
1. `SITE_URL` environment variable is set correctly
2. Invoice token exists in database
3. Frontend route `/invoice/:token` is configured
4. Public invoice endpoint is accessible

---

## 📈 Performance Optimization

### Indexes Created
- `idx_orders_invoice_number` - Fast invoice number lookup
- `idx_orders_invoice_token` - Fast token-based access
- `idx_invoice_downloads_order` - Download history queries
- `idx_invoice_admin_logs_invoice` - Admin log searches

### Caching Recommendations
- Cache company settings (rarely change)
- Use CDN for logo and signature images
- Consider PDF caching for frequently accessed invoices

---

## 🚀 Future Enhancements

Potential additions:
- [ ] Multiple language support
- [ ] Tax calculation engine (GST/VAT)
- [ ] Credit note generation
- [ ] Invoice templates library
- [ ] Batch PDF generation
- [ ] Email scheduling
- [ ] Invoice reminders
- [ ] Export to accounting software

---

## 📞 Support

For issues or questions:
- Check logs: `backend/server.js` console output
- Database issues: Run migration again
- API issues: Check route registration in `server.js`
- Frontend issues: Check console for errors

---

## ✅ Checklist

After installation, verify:
- [ ] Database migration completed successfully
- [ ] Company settings configured
- [ ] Test order has invoice generated
- [ ] PDF downloads correctly
- [ ] QR code scans and loads invoice
- [ ] Email delivery works
- [ ] WhatsApp delivery works
- [ ] Admin panel accessible
- [ ] Invoice search works
- [ ] Public invoice viewer works

---

## 🎉 You're All Set!

Your professional invoice system is now ready. Customers can download invoices anytime, and your support team can quickly access any invoice by number or QR code.

**Happy invoicing! 🧾✨**

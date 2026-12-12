# NOREN AI Order Placement - Production Deployment Guide

## 🎯 Overview
This guide covers deploying the complete AI order placement system that allows the NOREN AI chatbot to place **real, production orders** on behalf of logged-in users.

## ✅ Features Implemented

### 1. **Real Order Placement**
- AI chatbot places actual COD orders in `src_orders` database
- Full transaction safety with retry logic (5 attempts on collision)
- Automatic stock reduction on `src_product_variants`
- Order confirmation emails sent via Resend
- Auto-generated invoices (3-second delay for DB trigger)
- Notification creation for user

### 2. **Smart Address Selection**
- Fetches all saved addresses from `src_addresses` table
- Auto-selects if user has only one address
- Shows address picker UI if user has multiple addresses
- Falls back to last order address if no saved addresses
- Prompts user to add address in profile if none found

### 3. **Admin Identification**
- New `placed_by_ai` boolean column on `src_orders`
- 🤖 AI badge shown on admin orders list (both collapsed and expanded)
- Prominent green banner in expanded order details
- AI badge on fulfillment order detail page
- Indexed for fast filtering

### 4. **Email Capabilities**
- Send full product catalog (up to 50 products)
- Send specific product details with photos
- Order confirmation emails with NOREN branding
- Uses verified domain: `noreply@norenfastion.shop`

## 📁 Files Changed

### Backend
1. **`backend/controllers/chatbotController.js`**
   - Updated `placeOrderByAI()` to set `placed_by_ai=true`
   - Full order placement flow mirroring `orderController.js`
   - Fresh user data fetch from database
   - Email sending with `sendOrderEmail()` from `authController`
   - Invoice generation and delivery

2. **`backend/migrations/add_ai_order_flag.sql`** ⭐ NEW
   - Adds `placed_by_ai` column (boolean, default FALSE)
   - Creates index on the column
   - Updates existing AI orders based on notes

3. **`backend/migrations/run_ai_migration.js`** ⭐ NEW
   - Helper script to run the migration locally (testing only)

### Frontend
1. **`frontend/src/pages/admin/AdminOrders.jsx`**
   - Added 🤖 AI badge in collapsed order row
   - Added prominent AI order banner in expanded detail panel

2. **`frontend/src/pages/admin/erp/FulfillmentOrderDetail.jsx`**
   - Added 🤖 AI badge in order header

## 🚀 Deployment Steps

### Step 1: Update Environment Variables (Render Dashboard)
```bash
# Render Dashboard → noren-backend → Environment
EMAIL_FROM=NOREN <noreply@norenfastion.shop>  # ⚠️ CRITICAL - must be verified domain
```

**Why this matters:**
- Previous value was Gmail (`supportnoren1@gmail.com`) which Resend REJECTS
- Must use your verified Resend domain: `noreply@norenfastion.shop`
- If wrong, AI orders will be placed but NO EMAIL will be sent

### Step 2: Deploy Backend (Render)
```bash
# Option A: Push to trigger auto-deploy
git push origin main

# Option B: Manual deploy on Render dashboard
# Navigate to: Render → noren-backend → Manual Deploy → Deploy Latest Commit
```

### Step 3: Run Database Migration
```bash
# SSH into Render backend shell OR use DB client
psql $DATABASE_URL_1

# Run migration SQL
\i backend/migrations/add_ai_order_flag.sql

# OR copy-paste the SQL content:
-- (see add_ai_order_flag.sql)

# Verify column was added
\d src_orders;
# Should show: placed_by_ai | boolean | not null default false

# Check for existing AI orders
SELECT COUNT(*) FROM src_orders WHERE placed_by_ai=true;
```

**Alternative:** If using a migration runner:
```bash
node backend/migrations/run_ai_migration.js
```

### Step 4: Deploy Frontend (Vercel)
```bash
# Option A: Push to trigger auto-deploy
git push origin main

# Option B: Vercel Dashboard
# Navigate to: Vercel → noren-frontend → Redeploy
```

### Step 5: Verify Deployment

#### Test 1: AI Order Placement
1. Go to: `https://www.norenfastion.shop`
2. Log in with a test account
3. Open AI chatbot
4. Say: "I want to order a t-shirt size L"
5. ✅ AI should:
   - Find product
   - Ask for address (if multiple) or auto-select
   - Place order
   - Return order ID (format: `SRC[TIMESTAMP][HEX]`)
   - Send confirmation email

#### Test 2: Check Database
```sql
-- Find the latest AI order
SELECT order_id, full_name, total, placed_by_ai, notes, created_at
FROM src_orders
WHERE placed_by_ai = true
ORDER BY created_at DESC
LIMIT 5;

-- Check order items
SELECT oi.title, oi.size, oi.quantity, oi.price
FROM src_order_items oi
JOIN src_orders o ON oi.order_id = o.id
WHERE o.placed_by_ai = true
ORDER BY o.created_at DESC
LIMIT 10;
```

#### Test 3: Check Email
- Check the inbox of the email used to log in
- Subject should be: "Order Confirmed - NOREN Fashion"
- From: `NOREN <noreply@norenfastion.shop>`
- Should contain order details, items, prices, delivery address

#### Test 4: Admin Dashboard
1. Go to: `https://www.norenfastion.shop/admin/orders`
2. Log in as admin
3. Find the test order
4. ✅ Should show:
   - Green 🤖 AI badge in collapsed row (next to COD badge)
   - When expanded: Green banner saying "AI-PLACED ORDER"

## 🔧 Troubleshooting

### Problem: "Order placed but not found in database"
**Cause:** Multi-database pool routing issue OR transaction not committed

**Fix:**
1. Check backend logs on Render for transaction errors
2. Verify `DATABASE_URL_1`, `DATABASE_URL_2`, `DATABASE_URL_3` are set
3. Check `backend/config/db.js` pool configuration

**Verify fix:**
```sql
SELECT order_id, status, created_at 
FROM src_orders 
ORDER BY created_at DESC 
LIMIT 10;
```

### Problem: "No email received"
**Cause:** Wrong `EMAIL_FROM` domain (not verified on Resend)

**Fix:**
1. Go to Render Dashboard → Environment Variables
2. Set `EMAIL_FROM=NOREN <noreply@norenfastion.shop>`
3. Redeploy backend
4. Test again

**Verify domain on Resend:**
- Login to Resend dashboard
- Check "Domains" section
- `norenfastion.shop` should be VERIFIED ✅

### Problem: "AI badge not showing in admin"
**Cause:** Migration not run OR frontend not deployed

**Fix:**
1. Check column exists:
   ```sql
   SELECT column_name FROM information_schema.columns 
   WHERE table_name='src_orders' AND column_name='placed_by_ai';
   ```
2. If empty, run migration (Step 3)
3. Clear browser cache
4. Hard refresh admin page (Ctrl+Shift+R)

### Problem: "Order ID shows as 4-digit number instead of SRC format"
**Cause:** Old bug (already fixed)

**Current code returns:** `order.order_id` (string like `SRC1234ABCD`)
**Not:** `order.id` (integer like `9876`)

**If still happening:**
- Check `chatbotController.js` line with `orderId: order.order_id` (not `.id`)
- Redeploy backend

## 📊 Monitoring & Analytics

### Check AI Order Stats
```sql
-- Total AI orders
SELECT COUNT(*) as total_ai_orders, 
       SUM(total) as total_revenue,
       AVG(total) as avg_order_value
FROM src_orders 
WHERE placed_by_ai = true;

-- AI orders by date
SELECT DATE(created_at) as date,
       COUNT(*) as orders,
       SUM(total) as revenue
FROM src_orders
WHERE placed_by_ai = true
GROUP BY DATE(created_at)
ORDER BY date DESC;

-- AI vs Manual orders comparison
SELECT 
  CASE WHEN placed_by_ai THEN 'AI' ELSE 'Manual' END as source,
  COUNT(*) as orders,
  SUM(total) as revenue,
  AVG(total) as avg_value
FROM src_orders
WHERE status NOT IN ('cancelled', 'refunded')
GROUP BY placed_by_ai;
```

### Backend Logs to Watch
```bash
# Render Dashboard → Logs

# Success indicators:
✅ AI Order inserted: order_id=SRC... db_id=...
✅ AI Order committed: #SRC... ₹... → email@...
📧 AI Order email sent to email@...
🧾 AI Order invoice generated and sent for #SRC...

# Error indicators:
❌ AI Order transaction failed: ...
⚠️  AI Order id collision attempt N, retrying...
📧 AI Order email error: ...
```

## 🔐 Security Checklist

- ✅ Orders only placed for logged-in users (`userId` required)
- ✅ Fresh user data fetched from DB (not trusting frontend)
- ✅ Transaction-safe order creation (rollback on error)
- ✅ Email domain verified (prevents spoofing)
- ✅ COD only (no payment gateway fraud risk)
- ✅ Stock reduction automatic (prevents overselling)
- ✅ Admin flagging for AI orders (audit trail)

## 🎉 Success Criteria

After deployment, all of these should work:

1. ✅ User can place order via AI chatbot while logged in
2. ✅ Order appears in database with real order ID
3. ✅ User receives confirmation email from `noreply@norenfastion.shop`
4. ✅ Invoice PDF generated and sent automatically
5. ✅ Order shows in admin panel with 🤖 AI badge
6. ✅ Stock reduces for ordered product variant
7. ✅ User receives notification in their profile
8. ✅ Admin can filter AI orders using `placed_by_ai` flag

## 📝 Next Steps (Future Enhancements)

1. **AI Order Analytics Dashboard**
   - Conversion rate: chat sessions → orders
   - Popular products ordered via AI
   - Time-to-order metrics

2. **Admin Filters**
   - Add "AI Orders" filter pill in AdminOrders.jsx
   - Separate AI order report in analytics

3. **Smart Recommendations**
   - AI suggests complementary products
   - Size recommendations based on past orders

4. **Multi-Item Orders**
   - Allow AI to add multiple products to cart
   - "Add another product" flow

5. **Order Modifications**
   - AI can cancel orders (before shipping)
   - Change address before dispatch

---

**Last Updated:** 2024
**Version:** 1.0.0
**Status:** ✅ Production Ready

For issues or questions, check backend logs on Render dashboard.

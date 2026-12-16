# 🔧 Quick Troubleshooting Guide — Fashion Recommendation Engine

## 🚨 Common Production Issues & Fixes

### Issue 1: "Relation does not exist" Error in Render Logs

**Symptom:**
```
ERROR relation "src_recommendation_config" does not exist
ERROR relation "src_outfit_combos" does not exist
```

**Cause:** Migrations didn't run on all 3 databases

**Fix:**
```bash
# In Render Shell:
npm run migrate:broadcast

# Or locally:
cd backend
node migrations/broadcastMigrations.js
```

---

### Issue 2: Product Detail Page Shows No Recommendations

**Symptom:** Product page loads but "Complete Your Look" and recommendation sections are empty (not showing 500 error)

**Cause:** Database has no outfit combos or recommendation config

**Fix:**
1. Login as admin
2. Go to Admin → Recommendation Studio
3. Click "Colour Matching & Config" tab
4. Click "Save Configuration" (this creates the config row)
5. Go to "Combo Discounts" tab → Verify 2 default rules exist
6. Reload product page

---

### Issue 3: 500 Error on Product Page After Deployment

**Symptom:** Any product detail page returns 500 Internal Server Error

**Check Render Logs For:**
```
table "src_recommendation_config" does not exist
```

**Quick Fix (triggers self-healing):**
1. Wait 30 seconds (broadcast migration runs in background)
2. Reload page
3. If still failing, run manual migration (see Issue 1 fix)

---

### Issue 4: Neon "Quota Exceeded" Error

**Symptom:**
```
ERROR Database query failed: quota exceeded
ERROR upgrade your Neon plan
```

**Immediate Fix:**
1. Add Redis to Render (reduces DB queries by 90%):
   - Render Dashboard → Environment → Add `REDIS_URL`
   - Use Upstash free tier: https://upstash.com/
   
2. **OR** upgrade Neon to paid plan ($19/month): https://neon.tech/pricing

**Temporary Workaround:**
The system now auto-fails over to your other 2 Neon databases. Just wait 5-10 seconds and reload.

---

### Issue 5: Homepage Visual Builder Not Loading

**Symptom:** Admin → Homepage → Visual Builder shows blank or 500 error

**Fix:**
```bash
# Run broadcast migration
npm run migrate:broadcast

# Then access Visual Builder again
```

---

### Issue 6: Recommendations Work on Some Products, Not Others

**Symptom:** Some products show recommendations, others don't

**Cause:** Products missing colour/fashion attributes

**Fix:**
1. Admin → Recommendation Studio → "Colour & Fashion Attributes"
2. Click "Auto-Classify All Products" button
3. Wait 10-30 seconds
4. Reload product pages

---

### Issue 7: Combo Discounts Not Applying

**Symptom:** "Complete Your Look" shows products but no discount calculation

**Fix:**
1. Admin → Recommendation Studio → "Combo Discounts" tab
2. Verify at least one rule exists:
   - "Duo Style Savings (2+ Items)" → 5% off
   - "Complete Look Savings (3+ Items)" → 10% off
3. If missing, click "Add Combo Discount" and create them

---

### Issue 8: Can't Login to Admin Dashboard

**Symptom:** Admin login fails or redirects to login page immediately

**Cause:** Token mismatch between old and new brand

**Fix:**
```javascript
// Open browser console (F12) and run:
localStorage.clear();
sessionStorage.clear();
// Then login again
```

---

### Issue 9: Vercel Build Fails

**Symptom:** Vercel deployment shows build error

**Common Causes:**
1. **Validation script fails:** 
   - Check `frontend/.env.production` has correct `VITE_API_URL`
   - Should be: `https://shri-ram-clothing-2-0-1.onrender.com/api`

2. **Out of memory:**
   - Vercel automatically retries
   - If persistent, disable Cesium plugin temporarily in `vite.config.js`

**Fix:** Check deployment logs, usually auto-resolves on retry.

---

### Issue 10: Product Images Not Loading

**Symptom:** Product cards show broken image icons

**Cause:** Cloudinary URLs broken or rate-limited

**Fix:**
1. Check `backend/.env` for `CLOUDINARY_*` variables
2. Verify Cloudinary account is active
3. Check Render logs for Cloudinary API errors

---

## 🔍 Diagnostic Commands

### Check Database Tables Exist
```bash
# In Render Shell or locally with DATABASE_URL_1:
psql $DATABASE_URL_1 -c "
SELECT table_name FROM information_schema.tables 
WHERE table_schema='public' 
  AND table_name LIKE 'src_%' 
ORDER BY table_name;"
```

**Expected Output Should Include:**
- `src_recommendation_config`
- `src_product_relationships`
- `src_outfit_combos`
- `src_outfit_combo_items`
- `src_combo_discounts`
- `src_customer_activity`
- `src_recommendation_events`
- `src_homepage_draft_state`

### Check Recommendation Config Exists
```bash
psql $DATABASE_URL_1 -c "SELECT * FROM src_recommendation_config LIMIT 1;"
```

**If Empty:** Run this to create default:
```sql
INSERT INTO src_recommendation_config (business_id) VALUES (1);
```

### Check Backend Health
```bash
curl https://shri-ram-clothing-2-0-1.onrender.com/api/health
```

**Expected:**
```json
{
  "status": "ok",
  "brand": "Shri Ram Clothings",
  "timestamp": "2025-05-25T...",
  "database": "connected",
  "server": "running"
}
```

### Check Frontend API Connection
Open browser console on https://shriramclothings.in and run:
```javascript
fetch('/api/health').then(r => r.json()).then(console.log)
```

Should show `{status: "ok", ...}`

---

## 📱 Contact & Logs

### Where to Find Logs

**Render Backend Logs:**
1. Render Dashboard → Your Service
2. Click "Logs" tab
3. Set to "Live" mode

**Vercel Frontend Logs:**
1. Vercel Dashboard → Deployments
2. Click latest deployment
3. Click "Build Logs" or "Function Logs"

**Browser Console:**
1. Open site (Ctrl+Shift+I)
2. Console tab
3. Look for red errors

---

## ✅ Verification Checklist

After fixing any issue, verify these all work:

- [ ] Homepage loads with banners
- [ ] Shop page shows products
- [ ] Product detail page loads
- [ ] "Complete Your Look" section appears
- [ ] Recommendation sections scroll horizontally
- [ ] Can add outfit bundle to cart
- [ ] Cart shows correct total with combo discount
- [ ] Admin login works
- [ ] Admin → Recommendation Studio loads
- [ ] Admin → Homepage → Visual Builder loads

---

## 🆘 Still Broken?

If none of the above fixes work:

1. **Share Render logs** (last 100 lines during error)
2. **Share browser console errors** (screenshot red errors)
3. **Share which URL is failing** (product page, admin page, etc.)
4. **Share error message exactly** (copy full text)

The system has comprehensive error logging — every service logs warnings when tables are missing, so the logs will tell you exactly what's wrong.

---

**Most issues are fixed by running:**
```bash
npm run migrate:broadcast
```

**This command is idempotent — safe to run any time.**

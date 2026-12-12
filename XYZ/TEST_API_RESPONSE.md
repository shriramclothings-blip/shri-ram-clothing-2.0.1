# Testing API Responses

## How to Test

### 1. Open Browser DevTools
1. Open influencer dashboard in browser
2. Press F12 to open DevTools
3. Go to **Console** tab
4. Look for console logs showing API responses

### 2. Check Network Tab
1. Open DevTools
2. Go to **Network** tab
3. Filter by "XHR" or "Fetch"
4. Click on `/influencer/me/dashboard` request
5. Click **Response** tab
6. See the actual JSON data

### 3. What to Look For

#### Dashboard API Response Should Include:
```json
{
  "profile": {...},
  "total_clicks": 123,
  "total_conversions": 45,
  "total_commission": 50000,
  "approved_commission": 50000,
  "pending_commission": 0,
  "paid_payout": 0,          // OLD system paid amount
  "paid_withdrawal": 10000,  // NEW system paid amount
  "pending_withdrawal": 5000, // Pending withdrawal requests
  "total_paid_out": 10000,    // Combined: paid_payout + paid_withdrawal
  "available_balance": 40000, // approved_commission - total_paid_out
  "daily_stats": [...],
  "top_links": [...]
}
```

#### Financial API Response Should Include:
```json
{
  "payment_method": "upi",
  "payment_details": {...},
  "tax_info": {...},
  "upi_qr_url": "...",
  "balance": {
    "approved_commission": 50000,
    "total_paid_out": 10000,
    "pending_withdrawals": 5000,
    "available_balance": 40000,
    "withdrawable_balance": 35000  // available_balance - pending_withdrawals
  }
}
```

## Common Issues

### Issue 1: Frontend Shows ₹0.00 for Everything
**Cause:** API is returning incorrect data or database has no data
**Fix:**
1. Check if influencer has any approved commissions in database
2. Run query: `SELECT * FROM src_inf_conversions WHERE influencer_id=X AND status='approved'`

### Issue 2: Available Balance Shows Wrong Amount
**Cause:** Backend calculation is incorrect
**Fix:**
1. Check console logs for API response
2. Verify: `available_balance = approved_commission - total_paid_out`
3. Verify: `total_paid_out = paid_payout + paid_withdrawal`

### Issue 3: Withdrawable Amount Mismatch
**Cause:** Frontend calculation error
**Fix:**
1. Check console log: "Financials Calculations"
2. Verify: `withdrawable = available - pendingWithdrawals`

### Issue 4: Data Not Updating After Withdrawal Marked as Paid
**Cause:** Page not refreshing or backend not calculating correctly
**Fix:**
1. Hard refresh page (Ctrl+F5)
2. Check if admin actually marked status as "paid" (not just "approved")
3. Check database: `SELECT * FROM src_inf_withdrawal_requests WHERE status='paid'`

## Manual Database Check

Run these queries to see actual data:

### Check Influencer Balance
```sql
-- Replace :id with actual influencer_id
SELECT 
  COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) as approved,
  COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=:id AND status='paid'),0) as old_paid,
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=:id AND status='paid'),0) as new_paid,
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=:id AND status IN ('pending','approved','processing')),0) as pending
FROM src_inf_conversions 
WHERE influencer_id=:id;
```

Expected calculation:
- **available_balance** = approved - old_paid - new_paid
- **withdrawable_balance** = available_balance - pending

### Check Withdrawal Requests
```sql
-- Replace :id with actual influencer_id
SELECT id, amount, status, created_at, updated_at, transaction_ref
FROM src_inf_withdrawal_requests
WHERE influencer_id=:id
ORDER BY created_at DESC;
```

## Debugging Steps

1. **Open influencer dashboard**
2. **Open browser console** (F12)
3. **Look for logs:**
   ```
   Dashboard API Response: {...}
   Financials Calculations: {...}
   ```
4. **Compare values:**
   - Does API response have correct numbers?
   - Are frontend calculations correct?
   - Do numbers match what's in database?

5. **If numbers are wrong in API response:**
   - Backend issue - check `backend/controllers/influencerController.js`
   - Restart backend server
   - Check database queries

6. **If numbers are correct in API but wrong on screen:**
   - Frontend issue - check React component
   - Clear browser cache (Ctrl+Shift+Delete)
   - Hard refresh (Ctrl+F5)

## Expected Behavior

After admin marks ₹100 withdrawal as paid:

**Before:**
```
Approved: ₹500
Available: ₹500 (₹500 - ₹0 paid)
Pending: ₹100
Withdrawable: ₹400
```

**After:**
```
Approved: ₹500 (unchanged)
Available: ₹400 (₹500 - ₹100 paid) ✅
Pending: ₹0 ✅
Withdrawable: ₹400 ✅
```

## If Still Not Working

1. **Clear everything:**
   ```bash
   # Stop backend
   # Delete node_modules in both frontend and backend
   # Reinstall
   cd backend && npm install
   cd ../frontend && npm install
   ```

2. **Check commit:**
   ```bash
   git log --oneline -1
   # Should show: 35137af debug: add console logging
   ```

3. **Verify files updated:**
   ```bash
   git diff HEAD~1 HEAD --name-only
   # Should show influencer files changed
   ```

4. **Test API directly with curl:**
   ```bash
   curl -H "Authorization: Bearer <token>" \
     http://localhost:5000/api/influencer/me/dashboard
   ```

## Contact Points

- Backend calculations: `backend/controllers/influencerController.js` lines 1314-1374 (getMyDashboard)
- Frontend display: `frontend/src/pages/influencer/sections/InfluencerHome.jsx` lines 76-92
- Financials page: `frontend/src/pages/influencer/sections/InfluencerFinancials.jsx` lines 755-760

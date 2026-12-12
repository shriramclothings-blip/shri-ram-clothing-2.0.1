# Testing Guide: Withdrawal Balance Deduction

## Critical Fix Applied
Both **backend** and **frontend** have been updated to properly calculate and display influencer balance after withdrawals are marked as paid.

## What Was Fixed

### Backend (Commit 3c9a14a)
✅ `getMyDashboard` - Now combines old payouts + new withdrawals  
✅ `getMyFinancialDetails` - Returns complete balance breakdown  
✅ `requestWithdrawal` - Validates against correct available balance  

### Frontend (Commit 009cac2)
✅ `InfluencerHome` - Displays `available_balance`, `total_paid_out`, `pending_withdrawal`  
✅ `InfluencerFinancials` - Uses backend-calculated balance values  
✅ Removed manual calculations, now trusts API response  

## Step-by-Step Testing

### Prerequisites
1. Have an influencer account with approved commissions (e.g., ₹500)
2. Have admin access to the withdrawal management panel
3. Backend server running
4. Frontend app running

### Test Scenario

#### Step 1: Check Initial Balance
**Influencer Dashboard:**
- Navigate to Influencer Dashboard
- Note the values:
  - Approved Commission: ₹500
  - Available Balance: ₹500
  - Total Paid Out: ₹0
  - Pending Withdrawal: ₹0

**Expected:** All values match above

#### Step 2: Request Withdrawal (₹100)
**Influencer Portal:**
1. Go to Financials → Request Withdrawal tab
2. Enter amount: 100
3. Select payment method (or use default)
4. Click "Submit Request"
5. Toast notification: "Withdrawal request submitted"

**Check Dashboard After Request:**
- Approved Commission: ₹500 (unchanged)
- Available Balance: ₹500 (unchanged - request is pending)
- Pending Withdrawal: ₹100 ✅ (shows the request)
- Total Paid Out: ₹0 (unchanged)

**Expected:** Pending withdrawal shows ₹100, can't request more than ₹400 now

#### Step 3: Admin Marks as Paid
**Admin Panel:**
1. Navigate to `/admin/erp/inf-withdrawals`
2. Find the ₹100 withdrawal request (status: Pending)
3. Click the row to open details modal
4. Update Status → Select "Paid"
5. Enter Transaction Reference: "TXN123456789"
6. Add Admin Note: "Payment processed via UPI"
7. Click "Update Status"
8. Toast notification: "Withdrawal status updated"

**Expected:** Status changes to "Paid" with green badge

#### Step 4: Verify Balance Updated (CRITICAL TEST)
**Influencer Dashboard (Refresh Page):**
- Approved Commission: ₹500 (unchanged)
- **Available Balance: ₹400** ✅ **MUST BE REDUCED!**
- Pending Withdrawal: ₹0 ✅ (request is now paid)
- **Total Paid Out: ₹100** ✅ **MUST SHOW PAID AMOUNT!**

**Influencer Financials Page:**
Top cards should show:
- Approved Commission: ₹500
- Available Balance: ₹400 ✅
- Pending Withdrawal: ₹0 ✅
- Total Paid Out: ₹100 ✅

**Withdrawal History Tab:**
- Should show ₹100 request with status "Paid"
- Transaction ref should display: "TXN123456789"
- Admin note visible

**Expected:** Balance correctly reduced to ₹400!

#### Step 5: Request Second Withdrawal (₹50)
**Influencer Portal:**
1. Go to Financials → Request Withdrawal
2. Try to enter ₹500 (should fail)
3. Error: "Maximum available: ₹400.00"
4. Enter ₹50 instead
5. Submit successfully

**Check Dashboard:**
- Available Balance: ₹400 (approved - ₹100 paid = ₹400, but ₹50 pending)
- Pending Withdrawal: ₹50 ✅
- Withdrawable in form: ₹350 (₹400 - ₹50 pending)

**Expected:** System prevents over-withdrawal

#### Step 6: Admin Marks Second as Paid
**Admin Panel:**
1. Mark the ₹50 request as "Paid"
2. Transaction ref: "TXN987654321"

**Influencer Dashboard (Refresh):**
- Approved Commission: ₹500
- **Available Balance: ₹350** ✅
- Pending Withdrawal: ₹0
- **Total Paid Out: ₹150** ✅ (₹100 + ₹50)

**Expected:** Balance stacks correctly!

## API Verification

### Check Dashboard API Response
```bash
curl -H "Authorization: Bearer <influencer_token>" \
  http://localhost:5000/api/influencer/me/dashboard
```

**Expected Response:**
```json
{
  "approved_commission": 500,
  "paid_payout": 0,
  "paid_withdrawal": 150,
  "total_paid_out": 150,
  "available_balance": 350,
  "pending_withdrawal": 0,
  ...
}
```

### Check Financial Details API
```bash
curl -H "Authorization: Bearer <influencer_token>" \
  http://localhost:5000/api/influencer/me/financial
```

**Expected Response:**
```json
{
  "payment_method": "upi",
  "payment_details": {...},
  "upi_qr_url": "...",
  "balance": {
    "approved_commission": 500,
    "total_paid_out": 150,
    "pending_withdrawals": 0,
    "available_balance": 350
  }
}
```

## Database Verification

### Check Withdrawal Records
```sql
SELECT id, influencer_id, amount, status, transaction_ref, 
       created_at, processed_at
FROM src_inf_withdrawal_requests
WHERE influencer_id = :influencer_id
ORDER BY created_at DESC;
```

**Expected:**
| amount | status | transaction_ref  |
|--------|--------|------------------|
| 50     | paid   | TXN987654321     |
| 100    | paid   | TXN123456789     |

### Manual Balance Calculation Query
```sql
-- Replace :influencer_id with actual ID
SELECT 
  COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) as approved,
  COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts 
            WHERE influencer_id=:influencer_id AND status='paid'),0) as old_paid,
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests 
            WHERE influencer_id=:influencer_id AND status='paid'),0) as new_paid
FROM src_inf_conversions 
WHERE influencer_id=:influencer_id;
```

**Expected Result:**
| approved | old_paid | new_paid |
|----------|----------|----------|
| 500      | 0        | 150      |

**Available = 500 - 0 - 150 = 350** ✅

## Common Issues & Fixes

### ❌ Balance Not Updating After Marking as Paid

**Possible Causes:**
1. Frontend not fetching new data after page load
2. Browser cache showing old data
3. Backend not calculating correctly

**Solutions:**
1. Hard refresh page (Ctrl+F5)
2. Check browser console for API errors
3. Check Network tab → Response for `/api/influencer/me/dashboard`
4. Verify backend logs for errors

### ❌ Available Balance Shows Wrong Amount

**Check:**
1. Database: `SELECT * FROM src_inf_withdrawal_requests WHERE status='paid'`
2. API response: Does `total_paid_out` include new withdrawals?
3. Frontend console: `console.log(data.available_balance)`

**Fix:**
- Ensure backend commit `3c9a14a` is deployed
- Ensure frontend commit `009cac2` is deployed
- Clear browser cache

### ❌ Can Request More Than Available

**Check:**
1. `requestWithdrawal` function in backend
2. Does it query both tables for paid amounts?
3. Frontend validation using correct `available` value?

**Fix:**
- Backend should sum: `old_paid_out + new_paid_out`
- Frontend should use `data.available_balance` from API

## Success Criteria

✅ When admin marks withdrawal as "paid", influencer dashboard immediately shows:
- Reduced available balance
- Increased total paid out
- Zero pending withdrawal (if no other pending requests)

✅ Influencer cannot request more than actual available balance

✅ Multiple paid withdrawals compound correctly (each deduction stacks)

✅ Dashboard shows real-time accurate balance after every status change

✅ No manual refresh required (data fetches on mount/tab switch)

## Deployment Checklist

Backend:
- [ ] Pull latest code with commit `3c9a14a`
- [ ] Run database migration (auto-runs on restart)
- [ ] Restart backend server
- [ ] Verify no console errors on startup

Frontend:
- [ ] Pull latest code with commit `009cac2`
- [ ] Run `npm run build`
- [ ] Deploy build to hosting
- [ ] Clear CDN cache if applicable
- [ ] Test in incognito/private window

## Rollback Plan

If issues occur:
```bash
# Backend
git revert 3c9a14a
pm2 restart noren-backend

# Frontend
git revert 009cac2
npm run build
# deploy
```

## Support Contacts

- Backend issues: Check `backend/controllers/influencerController.js`
- Frontend issues: Check `frontend/src/pages/influencer/sections/InfluencerHome.jsx`
- Database issues: Check `backend/migrations/add_influencer_withdrawals.sql`

## Notes

- Minimum withdrawal: ₹100
- Withdrawal processing time: 2-5 business days
- Admin approval required before payment
- Transaction reference mandatory when marking as paid
- Audit trail maintained in `src_inf_audit_logs` table

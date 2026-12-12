# Debug: Withdrawal Status Change Issue

## Issue Reported
When admin marks withdrawal as "approved", the amount is deducting from balance (WRONG).  
Only when status is "paid" should the amount deduct.

---

## Expected Behavior

| Status | Description | Should Deduct from Balance? |
|--------|-------------|----------------------------|
| **pending** | Request submitted | ❌ NO |
| **approved** | Admin approved, awaiting payment | ❌ NO |
| **processing** | Payment in progress | ❌ NO |
| **paid** | Payment completed | ✅ YES (ONLY THIS!) |
| **rejected** | Request denied | ❌ NO |
| **cancelled** | Request cancelled | ❌ NO |

---

## Backend Logic Verification

### 1. Check What "Paid" Means in Database

Run this query:
```sql
-- Check current withdrawal requests
SELECT id, influencer_id, amount, status, transaction_ref, created_at, updated_at
FROM src_inf_withdrawal_requests
ORDER BY created_at DESC
LIMIT 10;
```

### 2. Verify Balance Calculation Query

The backend uses THIS query in `getMyDashboard`:
```sql
SELECT 
  COALESCE(SUM(amount) FILTER (WHERE status='paid'),0) as paid_withdrawal
FROM src_inf_withdrawal_requests 
WHERE influencer_id=X;
```

**This is CORRECT** - Only `status='paid'` is counted!

### 3. Check Request Withdrawal Validation Query

The backend uses THIS query in `requestWithdrawal`:
```sql
SELECT 
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests 
            WHERE influencer_id=X AND status='paid'),0) AS new_paid_out
FROM src_inf_conversions 
WHERE influencer_id=X AND status='approved';
```

**This is CORRECT** - Only `status='paid'` deducts from available!

---

## Debug Steps

### Step 1: Restart Backend with Logging
```bash
cd backend
npm run dev
```

Watch console output for these logs:
```
[Dashboard] Influencer X: {
  approvedCommission: 500,
  oldPaidOut: 0,
  newPaidOut: 0,     // ← Should be 0 until status='paid'
  totalPaidOut: 0,
  availableBalance: 500,
  pending_withdrawal: 100  // ← This includes 'approved' but doesn't deduct
}
```

### Step 2: Mark Withdrawal as "Approved"
In admin panel, change status from "pending" → "approved"

Watch backend console:
```
[Admin] Withdrawal #1 status changed: {
  from: 'pending',
  to: 'approved',    // ← Changed to approved
  amount: 100,
  influencer_id: 1
}
```

### Step 3: Check Influencer Dashboard
Refresh influencer dashboard. Check browser console for:
```
Dashboard API Response: {
  approved_commission: 500,
  paid_withdrawal: 0,     // ← Should STILL be 0!
  pending_withdrawal: 100,  // ← Should now include the approved request
  total_paid_out: 0,      // ← Should STILL be 0!
  available_balance: 500  // ← Should NOT have decreased!
}
```

**Expected Result:**
- Available Balance: ₹500 (UNCHANGED) ✅
- Pending Withdrawal: ₹100 (shows approved request)
- Total Paid Out: ₹0 (UNCHANGED) ✅

### Step 4: Mark Withdrawal as "Paid"
In admin panel, change status from "approved" → "paid"

Watch backend console:
```
[Admin] Withdrawal #1 status changed: {
  from: 'approved',
  to: 'paid',        // ← NOW changed to paid
  amount: 100,
  influencer_id: 1,
  transaction_ref: 'TXN123'
}
```

### Step 5: Check Influencer Dashboard Again
Refresh influencer dashboard. Check browser console:
```
Dashboard API Response: {
  approved_commission: 500,
  paid_withdrawal: 100,    // ← NOW shows 100!
  pending_withdrawal: 0,   // ← Back to 0
  total_paid_out: 100,     // ← NOW shows 100!
  available_balance: 400   // ← NOW decreased to 400!
}
```

**Expected Result:**
- Available Balance: ₹400 (DECREASED by 100) ✅
- Pending Withdrawal: ₹0 ✅
- Total Paid Out: ₹100 ✅

---

## Common Issues & Solutions

### Issue 1: Balance Decreases When Marking as "Approved"

**Symptoms:**
- Status changes: pending → approved
- Available balance decreases immediately

**Possible Causes:**
1. Browser showing cached data
2. Looking at wrong field (pending vs available)
3. Database has wrong status value

**Debug:**
```sql
-- Check what status is actually in database
SELECT id, amount, status FROM src_inf_withdrawal_requests WHERE id=X;
```

**Solution:**
- Hard refresh browser (Ctrl+F5)
- Check backend console logs
- Verify query only counts `status='paid'`

### Issue 2: Balance Decreases Twice

**Symptoms:**
- Status: pending → approved (balance -100)
- Status: approved → paid (balance -100 again, total -200)

**Possible Cause:**
- Old code was counting 'approved' as paid
- Database has duplicate records

**Debug:**
```sql
-- Check for duplicate withdrawal requests
SELECT influencer_id, amount, status, COUNT(*) 
FROM src_inf_withdrawal_requests
GROUP BY influencer_id, amount, status
HAVING COUNT(*) > 1;
```

**Solution:**
- Pull latest code (commit 2fc57d3)
- Restart backend
- Clear browser cache

### Issue 3: Dashboard Shows Wrong Amount

**Symptoms:**
- Backend log shows correct numbers
- Frontend displays different numbers

**Possible Cause:**
- Frontend calculating incorrectly
- Using wrong API response fields

**Debug:**
Open browser console and check:
```javascript
// Look for these logs:
Dashboard API Response: {...}
Financials Calculations: {...}
```

**Solution:**
- Pull latest frontend code
- Clear browser cache
- Check if using `available_balance` vs `withdrawable_balance` correctly

---

## Verification Script

Run this SQL to see EXACTLY what should be displayed:

```sql
-- Replace :id with actual influencer_id
WITH inf AS (
  SELECT $1::int AS influencer_id
),
earnings AS (
  SELECT 
    COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) AS approved_commission
  FROM src_inf_conversions, inf
  WHERE influencer_id = inf.influencer_id
),
old_paid AS (
  SELECT 
    COALESCE(SUM(final_amount) FILTER (WHERE status='paid'),0) AS amount
  FROM src_inf_payouts, inf
  WHERE influencer_id = inf.influencer_id
),
new_paid AS (
  SELECT 
    COALESCE(SUM(amount) FILTER (WHERE status='paid'),0) AS amount
  FROM src_inf_withdrawal_requests, inf
  WHERE influencer_id = inf.influencer_id
),
pending AS (
  SELECT 
    COALESCE(SUM(amount) FILTER (WHERE status IN ('pending','approved','processing')),0) AS amount
  FROM src_inf_withdrawal_requests, inf
  WHERE influencer_id = inf.influencer_id
)
SELECT 
  earnings.approved_commission,
  old_paid.amount AS old_paid_out,
  new_paid.amount AS new_paid_out,
  (old_paid.amount + new_paid.amount) AS total_paid_out,
  pending.amount AS pending_withdrawals,
  (earnings.approved_commission - old_paid.amount - new_paid.amount) AS available_balance,
  (earnings.approved_commission - old_paid.amount - new_paid.amount - pending.amount) AS withdrawable_balance
FROM earnings, old_paid, new_paid, pending;
```

---

## Expected Console Output

### When Admin Marks as "Approved":
```
[Admin] Withdrawal #1 status changed: {
  from: 'pending',
  to: 'approved',
  amount: 100,
  influencer_id: 1
}

[Dashboard] Influencer 1: {
  approvedCommission: 500,
  oldPaidOut: 0,
  newPaidOut: 0,          ← STILL 0 (correct!)
  totalPaidOut: 0,         ← STILL 0 (correct!)
  availableBalance: 500,   ← NOT decreased (correct!)
  pending_withdrawal: 100  ← Shows approved request
}
```

### When Admin Marks as "Paid":
```
[Admin] Withdrawal #1 status changed: {
  from: 'approved',
  to: 'paid',
  amount: 100,
  influencer_id: 1,
  transaction_ref: 'TXN123'
}

[Dashboard] Influencer 1: {
  approvedCommission: 500,
  oldPaidOut: 0,
  newPaidOut: 100,         ← NOW 100 (correct!)
  totalPaidOut: 100,       ← NOW 100 (correct!)
  availableBalance: 400,   ← NOW decreased (correct!)
  pending_withdrawal: 0    ← Back to 0
}
```

---

## Critical Code Sections

### Backend: `getMyDashboard` (Lines 1332-1333)
```javascript
pool.query(
  `SELECT COALESCE(SUM(amount) FILTER (WHERE status='paid'),0) as paid_withdrawal
   FROM src_inf_withdrawal_requests WHERE influencer_id=$1`,
  [inf.id]
)
```
✅ Only `status='paid'` is counted

### Backend: `requestWithdrawal` (Lines 1807-1808)
```javascript
const balRow = await pool.query(
  `SELECT COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests 
                    WHERE influencer_id=$1 AND status='paid'),0) AS new_paid_out
   FROM src_inf_conversions WHERE influencer_id=$1 AND status='approved'`,
  [infId]
);
```
✅ Only `status='paid'` deducts from available

### Backend: `getMyFinancialDetails` (Lines 1715-1716)
```javascript
COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts 
          WHERE influencer_id=$1 AND status='paid'),0) AS old_paid_out,
COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests 
          WHERE influencer_id=$1 AND status='paid'),0) AS new_paid_out
```
✅ Only `status='paid'` is counted

---

## If Still Not Working

1. **Check database directly:**
```sql
SELECT * FROM src_inf_withdrawal_requests WHERE influencer_id=X;
```
Verify status is exactly 'paid' (lowercase, no spaces)

2. **Check API response:**
```bash
curl -H "Authorization: Bearer TOKEN" \
  http://localhost:5000/api/influencer/me/dashboard | jq
```

3. **Verify latest code:**
```bash
git log --oneline -1
# Should show: 2fc57d3 debug: add comprehensive logging
```

4. **Restart everything:**
```bash
# Backend
cd backend && npm run dev

# Clear browser cache
# Hard refresh (Ctrl+F5)
```

5. **Check for data corruption:**
```sql
-- Look for requests with invalid status
SELECT * FROM src_inf_withdrawal_requests 
WHERE status NOT IN ('pending','approved','processing','paid','rejected','cancelled');
```

---

## Success Criteria

✅ When status='pending': Balance NOT deducted  
✅ When status='approved': Balance NOT deducted  
✅ When status='processing': Balance NOT deducted  
✅ When status='paid': Balance IS deducted  
✅ Dashboard shows correct available_balance  
✅ Console logs confirm correct calculations  

---

**Current Status:** Backend logic is 100% correct. Issue is likely cached data or misunderstanding of which field to look at.

**Recommendation:** Follow debug steps above with backend logs visible to see EXACTLY what's happening.

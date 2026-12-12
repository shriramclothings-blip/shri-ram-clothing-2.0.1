# Debug Steps - Withdrawal Not Deducting Issue

## Please Follow These Steps EXACTLY:

### Step 1: Check What's in Database RIGHT NOW

Open your database tool and run:

```sql
-- Check withdrawal requests
SELECT id, influencer_id, amount, status, created_at, updated_at, processed_at
FROM src_inf_withdrawal_requests
ORDER BY id DESC
LIMIT 10;
```

**Write down:**
- Which withdrawal ID you're testing (e.g., ID = 2)
- Current status (is it actually 'paid'?)
- Amount (e.g., 100.00)
- Influencer ID (e.g., 1)

### Step 2: Check Influencer Balance Calculation

Run this query with YOUR influencer_id:

```sql
-- Replace 1 with your actual influencer_id
WITH inf_id AS (SELECT 1 AS id)
SELECT 
  'Approved Commission' as item,
  COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) AS amount
FROM src_inf_conversions, inf_id
WHERE influencer_id = inf_id.id

UNION ALL

SELECT 
  'Old Paid Out (payouts)',
  COALESCE(SUM(final_amount) FILTER (WHERE status='paid'),0)
FROM src_inf_payouts, inf_id
WHERE influencer_id = inf_id.id

UNION ALL

SELECT 
  'New Paid Out (withdrawals)',
  COALESCE(SUM(amount) FILTER (WHERE status='paid'),0)
FROM src_inf_withdrawal_requests, inf_id
WHERE influencer_id = inf_id.id

UNION ALL

SELECT 
  'Pending Withdrawals',
  COALESCE(SUM(amount) FILTER (WHERE status IN ('pending','approved','processing')),0)
FROM src_inf_withdrawal_requests, inf_id
WHERE influencer_id = inf_id.id;
```

**Expected Result Example:**
```
Approved Commission:        500.00
Old Paid Out (payouts):       0.00
New Paid Out (withdrawals): 100.00  ← Should show your paid withdrawal!
Pending Withdrawals:          0.00
```

### Step 3: Mark Withdrawal as Paid in Admin Panel

1. Go to admin panel → Withdrawals
2. Find the withdrawal request
3. Click to open modal
4. Status: Select "paid"
5. Transaction Ref: Enter "TEST123"
6. Click "Update Status"

### Step 4: Check Backend Console Log

You should see:
```
[Admin] Withdrawal #2 status changed: {
  from: 'pending',  // or 'approved'
  to: 'paid',
  amount: 100,
  influencer_id: 1,
  transaction_ref: 'TEST123'
}
```

### Step 5: Verify Database Updated

Run Step 1 query again:
```sql
SELECT id, influencer_id, amount, status, transaction_ref
FROM src_inf_withdrawal_requests
WHERE id = 2;  -- Your withdrawal ID
```

**Expected:**
- status = 'paid' (lowercase!)
- transaction_ref = 'TEST123'
- processed_at = should have timestamp

### Step 6: Check API Response

Open influencer dashboard, open browser console (F12), and look for:

```javascript
Dashboard API Response: {
  approved_commission: 500,
  paid_withdrawal: 100,     // ← Should show your amount!
  pending_withdrawal: 0,
  total_paid_out: 100,      // ← Should show total!
  available_balance: 400    // ← Should be reduced!
}
```

### Step 7: Hard Refresh Dashboard

- Press Ctrl+F5 (Windows) or Cmd+Shift+R (Mac)
- Clear browser cache
- Or open in Incognito/Private window

---

## Common Issues & Fixes

### Issue A: Status in DB is NOT 'paid'

**Check:**
```sql
SELECT status FROM src_inf_withdrawal_requests WHERE id = 2;
```

If it shows 'pending' or 'approved' instead of 'paid':
- Admin panel might not be saving
- Check network tab for errors
- Check backend logs for errors

**Fix:** Make sure admin actually clicked "Update Status" button

### Issue B: Status IS 'paid' but Amount Not Deducting

**Check database query result from Step 2.**

If "New Paid Out (withdrawals)" shows 0.00 even though status='paid':
- There's a database query issue
- Backend is querying wrong table

**Run this debug query:**
```sql
-- This is EXACTLY what backend uses
SELECT 
  COALESCE(SUM(amount) FILTER (WHERE status='paid'),0) as paid_withdrawal
FROM src_inf_withdrawal_requests 
WHERE influencer_id=1;  -- Your ID
```

Expected: Should return the sum of paid withdrawals (e.g., 100.00)

If it returns 0.00, then the status is NOT actually 'paid' in database!

### Issue C: Backend Calculates Correctly but Frontend Shows Wrong

**Check browser console logs:**

Look for:
```
Dashboard API Response: { ... }
```

If API response shows correct values but dashboard displays wrong values:
- Frontend component is using wrong fields
- Browser cache is showing old data

**Fix:**
- Hard refresh (Ctrl+F5)
- Clear site data in DevTools
- Use Incognito mode

### Issue D: Admin Panel Shows Error

Check backend console for:
```
❌ ERROR PATCH /admin/withdrawal-requests/2
adminUpdateWithdrawal: [error message]
```

**Common Errors:**
- "Request not found" → Wrong ID
- "Invalid status" → Status value not in allowed list
- "column does not exist" → Migration not run

---

## What Should Happen (Step by Step)

1. **Admin marks as 'paid'** → Database status updated to 'paid'
2. **Frontend refreshes** → Calls `/api/influencer/me/dashboard`
3. **Backend queries:** 
   ```sql
   SELECT SUM(amount) FROM src_inf_withdrawal_requests 
   WHERE influencer_id=X AND status='paid'
   ```
4. **Backend calculates:**
   - paid_withdrawal = 100
   - total_paid_out = old_paid + paid_withdrawal = 0 + 100 = 100
   - available_balance = approved_commission - total_paid_out = 500 - 100 = 400
5. **Frontend displays:**
   - Available Balance: ₹400 ✅
   - Total Paid Out: ₹100 ✅
   - Pending Withdrawal: ₹0 ✅

---

## Critical Questions to Answer:

Please run the queries and tell me:

1. **What is the actual status in database?**
   ```sql
   SELECT id, status FROM src_inf_withdrawal_requests WHERE id=2;
   ```
   Answer: status = ?

2. **What does the balance query return?**
   ```sql
   SELECT COALESCE(SUM(amount) FILTER (WHERE status='paid'),0) 
   FROM src_inf_withdrawal_requests WHERE influencer_id=1;
   ```
   Answer: amount = ?

3. **What does backend console show?**
   After marking as paid, copy the `[Admin] Withdrawal #X status changed:` log

4. **What does API response show?**
   From browser console, copy the `Dashboard API Response:` object

5. **What does frontend display?**
   - Available Balance: ₹?
   - Total Paid Out: ₹?
   - Pending Withdrawal: ₹?

---

## If Still Not Working:

Take screenshots of:
1. Admin panel withdrawal modal (showing status = 'paid')
2. Database query result showing status
3. Backend console logs
4. Browser console showing API response
5. Dashboard showing wrong amounts

This will help me identify the EXACT point where the data is wrong.

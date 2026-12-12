# URGENT: Withdrawal Balance Issue - Complete Debug Process

## 🚨 CURRENT PROBLEM
When admin marks withdrawal as "paid", the amount is NOT deducting from influencer balance and NOT showing in Payouts section.

## 📋 WHAT WE NEED TO FIND
1. Is the status actually being saved as 'paid' in the database?
2. Is the backend query correctly counting 'paid' withdrawals?
3. Is the API returning the correct balance to the frontend?
4. Is the frontend displaying the data it receives?

---

## ✅ STEP-BY-STEP DEBUG PROCESS

### STEP 1: Check Database After Marking as PAID

**ACTION:** After marking a withdrawal as "paid" in admin panel, immediately run this in your database:

```sql
-- Run: DEBUG_REALTIME.sql
```

**WHAT TO LOOK FOR:**
- In Step 1: Does the withdrawal show `status = 'paid'`?
- In Step 2: Does `paid_withdrawal` show the correct total?
- In Step 5: Does `available_balance` show the reduced amount?
- In Step 6: Check if status has any spaces or weird characters

**IF status is NOT 'paid':** Database update is failing. Check backend logs for errors.

**IF status IS 'paid' but Step 2 shows 0:** There's a database query issue.

---

### STEP 2: Check Backend Logs

**ACTION:** Restart your backend server with:
```bash
npm run dev
```

**THEN:** Mark a withdrawal as "paid" in admin panel.

**WHAT TO LOOK FOR in console:**
```
[Admin] Withdrawal #123 status changed: { from: 'pending', to: 'paid', ... }
[Balance Check] Influencer 1 after marking withdrawal as paid: {
  approved_commission: 500,
  old_paid_out: 0,
  new_paid_out: 100,  <-- Should show the TOTAL of all paid withdrawals
  total_paid_out: 100,
  available_balance: 400  <-- Should be 500 - 100 = 400
}
```

**IF you DON'T see these logs:** The adminUpdateWithdrawal function isn't being called.

**IF logs show correct values:** Backend is working. Issue is in frontend or data refresh.

---

### STEP 3: Test Debug API Endpoint

**ACTION:** Log in as the influencer, then open browser console and run:

```javascript
fetch('/api/influencer/me/debug-balance', {
  headers: {
    'Authorization': 'Bearer ' + localStorage.getItem('token')
  }
})
.then(r => r.json())
.then(data => {
  console.log('=== DEBUG BALANCE DATA ===');
  console.log('Withdrawals:', data.withdrawals);
  console.log('Calculation:', data.calculation);
  console.table(data.withdrawals);
});
```

**WHAT TO LOOK FOR:**
```json
{
  "withdrawals": [
    { "id": 1, "amount": 100, "status": "paid", ... }  <-- Check status
  ],
  "calculation": {
    "approved_commission": 500,
    "old_paid_out": 0,
    "new_paid_out": 100,  <-- Should match sum of paid withdrawals
    "total_paid_out": 100,
    "available_balance": 400
  }
}
```

**IF `new_paid_out` is 0:** Backend query is not finding paid withdrawals.

**IF values are correct:** Backend is working perfectly. Issue is frontend not refreshing.

---

### STEP 4: Check Frontend Display

**ACTION:** After marking withdrawal as paid:

1. Open browser DevTools → Network tab
2. Click on the influencer dashboard
3. Find the request to `/api/influencer/me/dashboard`
4. Check the **Response** tab

**WHAT TO LOOK FOR:**
```json
{
  "available_balance": 400,  <-- Should be reduced
  "total_paid_out": 100,     <-- Should include withdrawal
  "paid_withdrawal": 100     <-- Should show sum of paid withdrawals
}
```

**IF response shows correct values but UI doesn't update:**
- Try hard refresh: `Ctrl + Shift + R`
- Clear localStorage and log in again
- Check browser console for React errors

---

### STEP 5: Check Payouts Page

**ACTION:** 
1. Go to Payouts section in influencer panel
2. Open browser console
3. Look for logs starting with "Payouts data:"

**WHAT TO LOOK FOR:**
- Withdrawals with `status: 'paid'` should appear in the list
- They should have a "Withdrawal" badge
- The summary at top should show correct totals

**IF withdrawals don't appear:**
```javascript
// In browser console, manually check the API:
fetch('/api/influencer/me/withdrawal-requests', {
  headers: { 'Authorization': 'Bearer ' + localStorage.getItem('token') }
})
.then(r => r.json())
.then(data => console.table(data.requests));
```

---

## 🔍 COMMON ISSUES AND SOLUTIONS

### Issue 1: Status Not Actually 'paid'
**Solution:** Check if admin panel is sending correct status value. Check Network tab → Payload when clicking "Mark as Paid".

### Issue 2: Query Returns 0 for paid_withdrawal
**Solution:** Database constraint or query syntax issue. Run:
```sql
SELECT * FROM src_inf_withdrawal_requests WHERE status='paid';
```
If returns 0 rows, status is not being saved correctly.

### Issue 3: Frontend Shows Old Data
**Solution:** 
- Clear browser cache: `Ctrl + Shift + Delete`
- Clear localStorage: `localStorage.clear()` in console
- Hard refresh: `Ctrl + Shift + R`

### Issue 4: Transaction Not Committed
**Solution:** Check if database query has proper transaction handling. Backend should use `pool.query` not `pool.connect()` with manual transactions.

---

## 📝 WHAT TO REPORT BACK

After running these steps, tell me:

1. **Database Check (Step 1):** "Status is 'paid', paid_withdrawal shows ₹100" OR "Status is still 'pending'"

2. **Backend Logs (Step 2):** Copy the exact log output from `[Balance Check]`

3. **Debug API (Step 3):** Copy the JSON response from `/me/debug-balance`

4. **Frontend Response (Step 4):** Copy the JSON response from `/me/dashboard`

5. **Payouts Page (Step 5):** "Withdrawals appear" OR "Withdrawals don't appear"

---

## 🚀 QUICK TEST SCENARIO

1. Create withdrawal request for ₹100
2. Admin marks it as "paid"
3. Run SQL: `SELECT status, amount FROM src_inf_withdrawal_requests ORDER BY id DESC LIMIT 1;`
4. Expected: `status = 'paid', amount = 100`
5. Check influencer dashboard: available_balance should decrease by ₹100
6. Check Payouts page: withdrawal should appear with "Paid" badge

**If ANY step fails, that's where the bug is.**

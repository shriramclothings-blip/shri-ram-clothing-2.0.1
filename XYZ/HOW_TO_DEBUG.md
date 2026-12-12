# How to Find Why Withdrawals Aren't Deducting

## 🎯 What We Added

I've added powerful debug tools to help us find exactly where the issue is happening.

---

## 🚀 START HERE - Quick Test

### 1. Restart Backend
```bash
cd backend
npm run dev
```

### 2. Mark a Withdrawal as "Paid" in Admin Panel

Watch your backend console. You should see:
```
[Admin] Withdrawal #123 status changed: { from: 'pending', to: 'paid', ... }
[Balance Check] Influencer 1 after marking withdrawal as paid: {
  approved_commission: 500,
  old_paid_out: 0,
  new_paid_out: 100,
  total_paid_out: 100,
  available_balance: 400
}
```

**If you DON'T see these logs:** Something is wrong with the update endpoint.

**If you DO see correct values:** Backend is working! Continue to step 3.

---

### 3. Test the Debug API

Log in as influencer, open browser console (F12), paste this:

```javascript
fetch('/api/influencer/me/debug-balance', {
  headers: { 'Authorization': 'Bearer ' + localStorage.getItem('token') }
})
.then(r => r.json())
.then(data => {
  console.log('=== BALANCE DEBUG ===');
  console.log('Withdrawals:', data.withdrawals);
  console.table(data.withdrawals);
  console.log('Calculation:', data.calculation);
});
```

This shows:
- All your withdrawal requests and their status
- The exact calculation the backend is using
- Whether `status='paid'` withdrawals are being counted

---

### 4. Check Database

Run this SQL query:
```sql
-- See file: DEBUG_REALTIME.sql
```

This will show you:
- The actual status values in the database
- What the query sees for "paid" withdrawals
- The calculated balance at database level

---

## 📋 What to Tell Me

After running these tests, copy and paste:

1. **Backend console logs** (the [Balance Check] part)
2. **Debug API response** (from browser console)
3. **Database query results** (from DEBUG_REALTIME.sql)

Then I can tell you exactly what's wrong and how to fix it.

---

## 📖 Detailed Instructions

If you need step-by-step instructions with screenshots and explanations, see:
- **URGENT_DEBUG_PROCESS.md** - Complete troubleshooting guide

---

## 🔧 What These Tools Do

### debugBalanceCalculation endpoint
- `/api/influencer/me/debug-balance`
- Returns raw data from database
- Shows exactly what the backend sees
- No caching, no transformation

### DEBUG_REALTIME.sql
- Run directly in your database client
- Shows status values character-by-character
- Checks for typos, spaces, case issues
- Calculates balance using same queries as backend

### Enhanced Logging
- Backend logs every withdrawal status change
- Frontend logs every API response
- Shows data at each layer of the system
- Helps identify if issue is database, API, or frontend

---

## 💡 Common Issues We're Looking For

1. **Status not actually 'paid'** - Database shows something else
2. **Query syntax wrong** - SQL not matching correctly
3. **Frontend caching** - Browser showing old data
4. **Data type mismatch** - String 'paid' vs something else
5. **Transaction not committed** - Update succeeds but doesn't save

The debug tools will tell us which one it is.

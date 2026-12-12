# Influencer Balance Calculation Fix

## Problem
The influencer dashboard and withdrawal system were showing incorrect balance calculations. When a withdrawal was marked as "paid" by admin, the amount was not being deducted from the available balance. This caused the dashboard to show inflated commission amounts.

## Root Cause
The balance calculation logic in three critical functions was only checking the old `src_inf_payouts` table and completely ignoring paid withdrawals from the new `src_inf_withdrawal_requests` table:

1. **`getMyDashboard`** - Only queried old payouts, never added withdrawal data
2. **`requestWithdrawal`** - Only deducted old payouts when checking available balance
3. **`getMyFinancialDetails`** - Didn't include any balance calculation at all

## Solution
Updated all three functions to properly combine both old and new payment systems:

### 1. `getMyDashboard` (Lines 1312-1374)
**Changes:**
- Added `withdrawalStats` query to fetch paid and pending withdrawals
- Calculate `totalPaidOut = old_paid_out + new_paid_out`
- Calculate `availableBalance = approved_commission - totalPaidOut`
- Return both values in the response

**New Response Fields:**
```json
{
  "pending_withdrawal": 0,
  "paid_withdrawal": 100,
  "total_paid_out": 100,
  "available_balance": 400
}
```

### 2. `getMyFinancialDetails` (Lines 1704-1748)
**Changes:**
- Added parallel query to fetch balance breakdown
- Calculate available balance after deducting both paid amounts AND pending withdrawals
- Return comprehensive balance object

**New Response Structure:**
```json
{
  "payment_method": "upi",
  "payment_details": {...},
  "tax_info": {...},
  "upi_qr_url": "...",
  "balance": {
    "approved_commission": 500,
    "total_paid_out": 100,
    "pending_withdrawals": 0,
    "available_balance": 400
  }
}
```

### 3. `requestWithdrawal` (Lines 1759-1777)
**Changes:**
- Query now fetches both `old_paid_out` and `new_paid_out`
- Calculate: `available = earned - old_paid_out - new_paid_out`
- Then deduct pending withdrawals for final withdrawable amount

**Balance Check Logic:**
```javascript
const earned = approved_commission
const available = earned - old_paid_out - new_paid_out
const withdrawable = available - pending_withdrawals
```

## Testing Scenario

### Initial State
```
Approved Commission: ₹500
Old Payouts (paid): ₹0
New Withdrawals (paid): ₹0
Pending Withdrawals: ₹0
---
Available Balance: ₹500
```

### Step 1: Request Withdrawal (₹100)
```
Approved Commission: ₹500
Old Payouts (paid): ₹0
New Withdrawals (paid): ₹0
Pending Withdrawals: ₹100
---
Available Balance: ₹500 (commission not changed)
Withdrawable: ₹400 (can't request more until this is processed)
```

### Step 2: Admin Marks as Paid
```
Approved Commission: ₹500
Old Payouts (paid): ₹0
New Withdrawals (paid): ₹100 ✅
Pending Withdrawals: ₹0
---
Available Balance: ₹400 ✅ (correctly deducted!)
Withdrawable: ₹400
```

### Step 3: Request Another Withdrawal (₹50)
```
Approved Commission: ₹500
Old Payouts (paid): ₹0
New Withdrawals (paid): ₹100
Pending Withdrawals: ₹50
---
Available Balance: ₹400
Withdrawable: ₹350
```

### Step 4: Admin Marks Second as Paid
```
Approved Commission: ₹500
Old Payouts (paid): ₹0
New Withdrawals (paid): ₹150 ✅
Pending Withdrawals: ₹0
---
Available Balance: ₹350 ✅
Withdrawable: ₹350
```

## Verification Checklist

### Backend API Tests
- [ ] GET `/api/influencer/my-dashboard` returns correct `available_balance`
- [ ] GET `/api/influencer/my-dashboard` returns correct `total_paid_out`
- [ ] GET `/api/influencer/financials` returns balance breakdown
- [ ] POST `/api/influencer/withdraw` correctly validates available balance
- [ ] POST `/api/influencer/withdraw` rejects amount > withdrawable

### Frontend Dashboard Tests
- [ ] Dashboard shows correct "Available Balance" after paid withdrawal
- [ ] Dashboard shows correct "Total Paid Out" combining both systems
- [ ] Financials page shows accurate balance breakdown
- [ ] Withdrawal form validates against correct available amount
- [ ] Error message shows correct withdrawable amount

### Admin Panel Tests
- [ ] Admin can mark withdrawal as "paid"
- [ ] After marking as paid, influencer's available balance updates immediately
- [ ] Multiple withdrawals compound correctly (each deduction stacks)

## Database Queries for Manual Verification

### Check Influencer Balance
```sql
-- Replace :influencer_id with actual ID
SELECT 
  COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) AS approved_commission,
  COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=:influencer_id AND status='paid'),0) AS old_paid_out,
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=:influencer_id AND status='paid'),0) AS new_paid_out
FROM src_inf_conversions 
WHERE influencer_id=:influencer_id;
```

### Check Withdrawal History
```sql
-- Replace :influencer_id with actual ID
SELECT id, amount, status, created_at, updated_at
FROM src_inf_withdrawal_requests
WHERE influencer_id=:influencer_id
ORDER BY created_at DESC;
```

## Related Files Modified
- `backend/controllers/influencerController.js` - All balance calculation logic
- Commit: `3c9a14a` - "fix: properly calculate influencer balance by including paid withdrawals"

## Notes
- The fix gracefully handles missing withdrawal table with `.catch()` fallback
- All calculations use `Math.max(0, ...)` to prevent negative balances
- Pending withdrawals are excluded from available balance to prevent double-requesting
- Both old payout system and new withdrawal system are supported simultaneously

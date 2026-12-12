# Balance Terminology - Complete Guide

## Understanding the Difference

There are **two different balance amounts** in the influencer withdrawal system:

### 1. **Available Balance** (Shown on Dashboard)
**Formula:** `Approved Commission - Total Paid Out`

**Example:**
```
Approved Commission:  ₹500
Total Paid Out:       ₹100 (previously paid)
---
Available Balance:    ₹400 ✅
```

**What it means:** This is the total commission you've earned and not yet received. It shows on the main dashboard and financial overview.

### 2. **Withdrawable Balance** (Used in Withdrawal Form)
**Formula:** `Available Balance - Pending Withdrawals`

**Example:**
```
Available Balance:    ₹400
Pending Withdrawals:  ₹100 (request awaiting approval)
---
Withdrawable Balance: ₹300 ✅
```

**What it means:** This is the amount you can actually request RIGHT NOW. If you have pending withdrawal requests, you can't request that amount again until they're processed.

---

## Real-World Example

### Scenario: You earned ₹500 total

**Step 1: Initial State**
```
✓ Approved Commission:  ₹500
✓ Paid Out:             ₹0
✓ Pending Withdrawals:  ₹0
---
→ Available Balance:    ₹500
→ Withdrawable Balance: ₹500
✅ You can request up to ₹500
```

**Step 2: Request ₹100 Withdrawal**
```
✓ Approved Commission:  ₹500 (unchanged)
✓ Paid Out:             ₹0 (not paid yet)
✓ Pending Withdrawals:  ₹100 (new request)
---
→ Available Balance:    ₹500 (unchanged - request is pending)
→ Withdrawable Balance: ₹400 (₹500 - ₹100 pending)
✅ You can request up to ₹400 more
❌ You CANNOT request another ₹500 (would exceed withdrawable)
```

**Step 3: Admin Marks ₹100 as Paid**
```
✓ Approved Commission:  ₹500
✓ Paid Out:             ₹100 (payment processed!)
✓ Pending Withdrawals:  ₹0 (request is now paid)
---
→ Available Balance:    ₹400 (₹500 - ₹100 paid)
→ Withdrawable Balance: ₹400 (no pending requests)
✅ You can request up to ₹400
```

**Step 4: Request ₹50 More**
```
✓ Approved Commission:  ₹500
✓ Paid Out:             ₹100
✓ Pending Withdrawals:  ₹50 (new request)
---
→ Available Balance:    ₹400 (₹500 - ₹100 paid)
→ Withdrawable Balance: ₹350 (₹400 - ₹50 pending)
✅ You can request up to ₹350 more
```

**Step 5: Admin Marks ₹50 as Paid**
```
✓ Approved Commission:  ₹500
✓ Paid Out:             ₹150 (₹100 + ₹50)
✓ Pending Withdrawals:  ₹0
---
→ Available Balance:    ₹350 (₹500 - ₹150 paid)
→ Withdrawable Balance: ₹350
✅ You can request up to ₹350
```

---

## Where You See Each Balance

### Dashboard (Homepage)
Shows **Available Balance** in prominent cards:
- "Available Balance: ₹400" (green card)
- "Total Paid Out: ₹100" (amber card)
- "Pending Withdrawal: ₹100" (yellow card)

### Financials Page - Overview Tab
Shows all three values in summary cards:
1. Approved Commission: ₹500
2. Available Balance: ₹400
3. Pending Withdrawal: ₹100
4. Total Paid Out: ₹100

The "Request Withdrawal" button shows **withdrawable amount**: "Available: ₹300"

### Financials Page - Withdraw Tab
Large card at top shows **Withdrawable Balance**:
- "Withdrawable Balance: ₹300"
- Form input max is set to this amount
- Quick amount buttons only show values ≤ withdrawable

---

## Why This Distinction Matters

### Without Pending Deduction (Wrong):
```
Available: ₹400
Pending: ₹100
→ Shows "You can withdraw ₹400"
→ User requests ₹400
→ ❌ ERROR: Would exceed balance (₹400 + ₹100 pending = ₹500)
```

### With Pending Deduction (Correct):
```
Available: ₹400
Pending: ₹100
→ Shows "You can withdraw ₹300"
→ User requests ₹300
→ ✅ SUCCESS: Total pending now ₹400 (₹100 + ₹300)
→ Still within available balance
```

---

## Error Messages Explained

### Old Error (Confusing):
```
"Insufficient balance. Available: ₹300"
```
But dashboard shows ₹400... user is confused!

### New Error (Clear):
```
"Insufficient balance. You can withdraw up to ₹300 
(₹400 available minus ₹100 pending)"
```
Now user understands the breakdown!

---

## Technical Implementation

### Backend API Response Structure

**GET /api/influencer/me/dashboard**
```json
{
  "approved_commission": 500,
  "total_paid_out": 100,
  "paid_payout": 0,
  "paid_withdrawal": 100,
  "pending_withdrawal": 100,
  "available_balance": 400,
  ...
}
```

**GET /api/influencer/me/financial**
```json
{
  "payment_method": "upi",
  "balance": {
    "approved_commission": 500,
    "total_paid_out": 100,
    "pending_withdrawals": 100,
    "available_balance": 400,
    "withdrawable_balance": 300
  }
}
```

### Frontend Calculation
```javascript
const available = Number(dashboard?.available_balance || 0);
const pending = Number(dashboard?.pending_withdrawal || 0);
const withdrawable = Math.max(0, available - pending);

// Dashboard cards show: available
// Withdrawal form shows: withdrawable
```

---

## Common Questions

### Q: Why does my dashboard show ₹400 but I can only withdraw ₹300?
**A:** You have ₹100 in pending withdrawal requests. Once admin processes those, you can request more.

### Q: I requested ₹100, why didn't my available balance decrease?
**A:** Available balance only decreases when admin marks the withdrawal as "paid". Pending requests don't deduct from available, they deduct from withdrawable.

### Q: What happens if admin rejects my ₹100 request?
**A:** The ₹100 moves from "pending" back to "withdrawable". Your available balance was never affected, so now you can request again.

### Q: Can I cancel my pending request and request a different amount?
**A:** Currently no, but you can contact admin to cancel/reject your request, then submit a new one.

### Q: Why can't I just see one "balance" number?
**A:** Because showing only "withdrawable" would hide pending requests, and showing only "available" would let you over-request. Both are important for different purposes.

---

## Admin View

When admin sees a withdrawal request:
- Influencer: John Doe
- Amount: ₹100
- Payment Method: UPI
- Current Available Balance: ₹400
- After Payment: ₹300

Admin marking as "paid" triggers:
1. ✅ Update status: pending → paid
2. ✅ Record transaction reference
3. ✅ Influencer's available balance updates automatically
4. ✅ Pending withdrawal decreases
5. ✅ Total paid out increases

---

## Summary

| Term | Formula | Purpose | Shown Where |
|------|---------|---------|-------------|
| **Approved Commission** | SUM(approved conversions) | Total earned | All pages |
| **Total Paid Out** | SUM(paid withdrawals) | Historical payments | Dashboard, financials |
| **Pending Withdrawals** | SUM(pending/approved requests) | Requests in review | Dashboard, financials |
| **Available Balance** | Approved - Paid Out | Money not yet received | Dashboard cards |
| **Withdrawable Balance** | Available - Pending | Can request now | Withdrawal form |

---

## Related Files

- **Backend:** `backend/controllers/influencerController.js`
  - `getMyDashboard` (lines 1314-1374)
  - `getMyFinancialDetails` (lines 1704-1748)
  - `requestWithdrawal` (lines 1794-1850)

- **Frontend:** `frontend/src/pages/influencer/sections/InfluencerFinancials.jsx`
  - Balance calculation (lines 755-760)
  - WithdrawTab component (lines 551-650)
  - OverviewTab component (lines 51-130)

- **Frontend:** `frontend/src/pages/influencer/sections/InfluencerHome.jsx`
  - Dashboard cards (lines 76-92)

---

## Recent Fixes (Commit: b744fcb)

✅ Separated available_balance and withdrawable_balance in backend  
✅ Frontend now calculates withdrawable = available - pending  
✅ Withdrawal form uses withdrawable instead of available  
✅ Error messages show breakdown of balance calculation  
✅ Dashboard labels clarified ("Withdrawable Balance" in form)  

**Result:** Dashboard shows ₹449.50 available, withdrawal form correctly limits to ₹349.50 withdrawable!

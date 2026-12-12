# Influencer Withdrawal System - Complete Implementation

## Overview
Complete financial management system for influencers with multiple payment methods, QR code upload for UPI, withdrawal requests, and admin approval workflow.

## Features Implemented

### 1. Multiple Payment Methods
- **UPI** - With QR code upload capability
- **Bank Transfer** - Full bank account details
- **Net Banking** - Online banking credentials
- **PayPal** - Email-based payments
- **CashApp** - Username/tag
- **Crypto** - Wallet addresses for various cryptocurrencies

### 2. Payment Method Management
**Location:** `/influencer/financials` (tab: Payment Methods)

Influencers can:
- Select preferred payment method
- Enter payment details specific to each method
- Update tax information (PAN, GST, etc.)
- View saved payment preferences

### 3. UPI QR Code Upload
**Location:** `/influencer/financials` (tab: UPI QR Code)

Features:
- Upload QR code image for UPI payments
- Preview uploaded QR
- Inline uploader in Payment Methods tab
- Admin can view/download QR from withdrawal requests

**Technical:**
- Separate Cloudinary storage (`upiQrStorage`)
- No crop transformation (preserves QR readability)
- Stored in `src_inf_profiles.upi_qr_url`

### 4. Financial Overview Dashboard
**Location:** `/influencer/financials` (tab: Overview)

Displays:
- **Total Commission Earned** - All approved commissions
- **Total Paid Out** - Sum of old payouts + new withdrawals (paid)
- **Pending Withdrawals** - Withdrawal requests awaiting approval
- **Available Balance** - Commission minus paid amounts and pending requests
- Recent activity and stats

### 5. Withdrawal Request System
**Location:** `/influencer/financials` (tab: Request Withdrawal)

Workflow:
1. Influencer enters amount to withdraw
2. System validates against available balance
3. Selects payment method (or uses default)
4. Adds optional notes
5. Submits request with status: `pending`

**Validation:**
- Must have approved commission
- Cannot exceed: `approved_commission - paid_out - pending_withdrawals`
- Proper error messages with available amount

### 6. Withdrawal History
**Location:** `/influencer/financials` (tab: History)

Shows:
- All withdrawal requests
- Status: pending, approved, processing, paid, rejected, cancelled
- Amount, payment method, dates
- Admin notes (if any)
- Transaction reference (when paid)

### 7. Admin Withdrawal Management Panel
**Location:** `/admin/erp/inf-withdrawals`

Admin capabilities:
- View all withdrawal requests across all influencers
- Filter by status, influencer, date range
- Search influencers by name/email
- View influencer details (email, payment method, QR code)
- Update request status with reason tracking
- Add transaction reference when marking as paid
- Add admin notes for communication

**Status Workflow:**
```
pending → approved → processing → paid
        ↓         ↓             ↓
     rejected  cancelled    failed
```

**Admin Actions:**
- **Approve** - Acknowledge request validity
- **Reject** - Deny with reason
- **Mark as Processing** - Payment in progress
- **Mark as Paid** - Confirm payment completion
  - Deducts from available balance ✅
  - Updates influencer dashboard ✅
  - Records transaction reference
- **Cancel** - Admin cancels request

### 8. Audit Trail
Every action is logged in `src_inf_audit_logs`:
- Withdrawal request created
- Status changes (approved, rejected, paid, etc.)
- Financial details updated
- UPI QR uploaded
- Actor, timestamp, IP, user agent recorded

## Database Schema

### `src_inf_profiles` (Extended)
```sql
ALTER TABLE src_inf_profiles 
ADD COLUMN upi_qr_url TEXT;
```

### `src_inf_withdrawal_requests`
```sql
CREATE TABLE src_inf_withdrawal_requests (
  id SERIAL PRIMARY KEY,
  influencer_id INT REFERENCES src_inf_profiles(id),
  amount DECIMAL(12,2) NOT NULL,
  payment_method VARCHAR(50), -- upi, bank_transfer, paypal, etc.
  payment_details JSONB DEFAULT '{}',
  notes TEXT,
  status VARCHAR(50) DEFAULT 'pending', -- pending, approved, processing, paid, rejected, cancelled
  admin_note TEXT,
  transaction_ref VARCHAR(255),
  processed_by INT REFERENCES src_users(id),
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

## API Endpoints

### Influencer Endpoints
```
GET    /api/influencer/financials              - Get payment details + balance
POST   /api/influencer/financials              - Update payment details
POST   /api/influencer/financials/upload-qr    - Upload UPI QR code
POST   /api/influencer/withdraw                - Request withdrawal
GET    /api/influencer/withdrawals             - Get withdrawal history
GET    /api/influencer/my-dashboard            - Get dashboard with balance
```

### Admin Endpoints
```
GET    /api/influencer/admin/withdrawals       - List all withdrawals (filterable)
PATCH  /api/influencer/admin/withdrawals/:id   - Update withdrawal status
```

## Balance Calculation Logic

### Core Formula
```javascript
approved_commission = SUM(conversions WHERE status='approved')
old_paid_out = SUM(src_inf_payouts WHERE status='paid')
new_paid_out = SUM(src_inf_withdrawal_requests WHERE status='paid')
pending_withdrawals = SUM(src_inf_withdrawal_requests WHERE status IN ('pending','approved','processing'))

total_paid_out = old_paid_out + new_paid_out
available_balance = approved_commission - total_paid_out
withdrawable = available_balance - pending_withdrawals
```

### Implementation Locations
1. **`getMyDashboard`** - Returns `available_balance`, `total_paid_out`, withdrawal stats
2. **`getMyFinancialDetails`** - Returns detailed balance breakdown
3. **`requestWithdrawal`** - Validates against `withdrawable` amount

## Frontend Components

### Main Component
**File:** `frontend/src/pages/influencer/sections/InfluencerFinancials.jsx`

**Structure:**
```
InfluencerFinancials (Parent)
├── Tab 1: Overview
│   ├── Balance Cards (Total, Paid, Pending, Available)
│   └── Stats Cards
├── Tab 2: Payment Methods
│   ├── Method Selector (Radio buttons)
│   ├── Dynamic Form (per method)
│   └── InlineUpiQr Component (when UPI selected)
├── Tab 3: UPI QR Code
│   ├── Upload Form
│   └── QR Preview
├── Tab 4: Request Withdrawal
│   ├── Amount Input (validated)
│   ├── Payment Method Selector
│   └── Notes Field
└── Tab 5: History
    └── Withdrawal Requests Table
```

### Admin Component
**File:** `frontend/src/pages/admin/erp/AdminInfluencerWithdrawals.jsx`

**Features:**
- Searchable, filterable table
- Modal with influencer details
- QR code display/download
- Status update with reason input
- Transaction reference entry

## Payment Method Details Structure

### UPI
```json
{
  "upi_id": "user@paytm",
  "account_name": "John Doe"
}
```

### Bank Transfer
```json
{
  "account_number": "1234567890",
  "ifsc_code": "SBIN0001234",
  "account_name": "John Doe",
  "bank_name": "State Bank of India",
  "branch": "Main Branch"
}
```

### Net Banking
```json
{
  "bank_name": "HDFC Bank",
  "account_number": "9876543210",
  "customer_id": "CUST12345"
}
```

### PayPal
```json
{
  "paypal_email": "user@example.com",
  "account_name": "John Doe"
}
```

### CashApp
```json
{
  "cashtag": "$johndoe",
  "phone": "+1234567890"
}
```

### Crypto
```json
{
  "currency": "BTC",
  "wallet_address": "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
  "network": "Bitcoin Mainnet"
}
```

## Security Features

1. **Influencer Access Control**
   - Only authenticated influencers can access financial pages
   - `resolveInfluencerProfile` middleware validates role
   - Suspended accounts blocked from operations

2. **Admin Authorization**
   - Only admins can view all withdrawals
   - Only admins can change withdrawal status
   - Reason required for all status changes

3. **Validation**
   - Amount must be positive decimal
   - Cannot withdraw more than available
   - Payment method must be from allowed list
   - Status must be valid enum value

4. **Audit Logging**
   - All financial actions logged
   - IP address, user agent captured
   - Before/after values stored
   - Immutable audit trail

## Error Handling

### Upload Errors
- JSON response instead of HTML (via `withUpload` wrapper)
- Specific error messages for file type, size issues
- Graceful handling of Cloudinary failures

### Balance Errors
- Clear error messages: "Insufficient balance. Available: ₹X"
- Validation before database operations
- Transaction rollback on failures

### Database Errors
- Graceful handling of missing tables (new vs old systems)
- `.catch()` fallbacks return zero values
- 503 status when withdrawal table not set up

## Testing Recommendations

### Manual Testing Flow
1. **Setup**: Create influencer with approved commissions
2. **Payment Method**: Set UPI with QR upload
3. **Request**: Submit withdrawal for partial amount
4. **Admin Approve**: Mark as approved in admin panel
5. **Admin Pay**: Mark as paid with transaction ref
6. **Verify Balance**: Check dashboard shows reduced available balance
7. **Request Again**: Ensure new limit reflects paid amount

### Edge Cases
- [ ] Request when balance is zero
- [ ] Request more than available
- [ ] Multiple pending requests
- [ ] Cancel pending request
- [ ] Reject request and verify balance not affected
- [ ] Switch payment method with pending requests
- [ ] Upload non-image file as QR (should fail)
- [ ] Upload 10MB+ QR image (should fail)

## Future Enhancements

1. **Automatic Payments**
   - Integration with payment gateways
   - Auto-mark as paid when API confirms
   - Webhook handling

2. **Scheduled Withdrawals**
   - Recurring withdrawal setup
   - Monthly/bi-weekly auto-requests

3. **Tax Deductions**
   - TDS calculation and deduction
   - Tax certificate generation
   - Annual tax reports

4. **Multi-Currency**
   - Support USD, EUR, etc.
   - Currency conversion rates
   - Country-specific payment methods

5. **Minimum Withdrawal Limits**
   - Configurable minimum amount
   - Accumulation threshold alerts

6. **Email Notifications**
   - Request submitted confirmation
   - Status change notifications
   - Payment received confirmation

## Migration & Deployment

### Database Migration
**File:** `backend/migrations/add_influencer_withdrawals.sql`

**Applied via:** `backend/autoMigrate.js`

**Verification:**
```sql
-- Check table exists
SELECT * FROM src_inf_withdrawal_requests LIMIT 1;

-- Check column exists
SELECT upi_qr_url FROM src_inf_profiles LIMIT 1;
```

### Environment Variables
No new variables required. Uses existing:
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

### Frontend Build
```bash
cd frontend
npm run build
```

### Backend Restart
```bash
cd backend
npm run dev  # or pm2 restart noren-backend
```

## Troubleshooting

### "Withdrawal table not set up yet"
- Migration didn't run
- Check `backend/autoMigrate.js` includes `add_influencer_withdrawals.sql`
- Restart backend to trigger auto-migration

### QR Image Upload Returns HTML Error
- Missing `withUpload()` wrapper
- Check `backend/routes/influencer.js` line with `/financials/upload-qr`

### Balance Not Updating After Paid
- Check `adminUpdateWithdrawal` marks status as 'paid'
- Verify `getMyDashboard` queries both tables
- Check database: `SELECT * FROM src_inf_withdrawal_requests WHERE status='paid'`

### Admin Can't See QR Code
- Check `src_inf_profiles.upi_qr_url IS NOT NULL`
- Verify Cloudinary URL is accessible
- Check CORS if loading from different domain

## Related Commits
- `301c9eb` - Initial withdrawal system implementation
- `a6e7922` - Added inline UPI QR upload
- `19e4676` - Separate QR storage without crop
- `ffa3091` - Fixed table name src_influencers → src_inf_profiles
- `96c5ce0` - Added migration to autoMigrate list
- `752556f` - Fixed admin query JOIN for email
- `3c9a14a` - Fixed balance calculation logic ✅

## Documentation
- [Balance Calculation Fix Details](./BALANCE_CALCULATION_FIX.md)
- API documentation: See controller comments in `influencerController.js`
- Database schema: See `add_influencer_withdrawals.sql`

-- ==============================================
-- REAL-TIME WITHDRAWAL DEBUG SCRIPT
-- Run this IMMEDIATELY after marking withdrawal as PAID
-- ==============================================

-- Step 1: Show ALL withdrawal requests and their current status
SELECT 
    id,
    influencer_id,
    amount,
    status,
    created_at,
    updated_at,
    processed_at,
    transaction_ref
FROM src_inf_withdrawal_requests
ORDER BY created_at DESC
LIMIT 10;

-- Step 2: Check what the backend query sees for PAID withdrawals
SELECT 
    influencer_id,
    SUM(amount) FILTER (WHERE status IN ('pending','approved','processing')) as pending_withdrawal,
    SUM(amount) FILTER (WHERE status='paid') as paid_withdrawal
FROM src_inf_withdrawal_requests
GROUP BY influencer_id;

-- Step 3: Check approved commission
SELECT 
    influencer_id,
    COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) as approved_commission
FROM src_inf_conversions
GROUP BY influencer_id;

-- Step 4: Check old payouts system
SELECT 
    influencer_id,
    COALESCE(SUM(final_amount) FILTER (WHERE status='paid'),0) as paid_payout
FROM src_inf_payouts
GROUP BY influencer_id;

-- Step 5: COMBINED VIEW - This is what the backend should calculate
SELECT 
    i.id as influencer_id,
    i.display_name,
    -- Approved commission
    COALESCE((SELECT SUM(commission_amount) FROM src_inf_conversions WHERE influencer_id=i.id AND status='approved'), 0) as approved_commission,
    -- Old paid payouts
    COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=i.id AND status='paid'), 0) as old_paid_out,
    -- NEW paid withdrawals (THIS IS THE KEY!)
    COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=i.id AND status='paid'), 0) as new_paid_out,
    -- Total paid
    COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=i.id AND status='paid'), 0) + 
    COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=i.id AND status='paid'), 0) as total_paid_out,
    -- Available balance
    COALESCE((SELECT SUM(commission_amount) FROM src_inf_conversions WHERE influencer_id=i.id AND status='approved'), 0) -
    COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=i.id AND status='paid'), 0) - 
    COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=i.id AND status='paid'), 0) as available_balance
FROM src_inf_profiles i
ORDER BY i.id;

-- Step 6: Show the EXACT status values (check for typos/whitespace)
SELECT 
    id,
    amount,
    status,
    LENGTH(status) as status_length,
    CASE 
        WHEN status = 'paid' THEN 'EXACT MATCH'
        ELSE 'NOT MATCHING - Check for spaces or case issues'
    END as status_check
FROM src_inf_withdrawal_requests
WHERE id IN (SELECT id FROM src_inf_withdrawal_requests ORDER BY created_at DESC LIMIT 5);

-- Quick check influencer balance data
-- Replace :influencer_id with actual ID (usually 1 or check src_inf_profiles table)

-- 1. Check if influencer profile exists
SELECT id, user_id, display_name, username, status, commission_type, commission_rate
FROM src_inf_profiles
WHERE user_id IN (SELECT id FROM src_users WHERE role='influencer')
LIMIT 5;

-- 2. Check approved commissions (earnings)
SELECT 
  influencer_id,
  COUNT(*) as conversion_count,
  COALESCE(SUM(commission_amount) FILTER (WHERE status='approved'),0) as approved_commission,
  COALESCE(SUM(commission_amount) FILTER (WHERE status='pending'),0) as pending_commission,
  COALESCE(SUM(order_total),0) as total_revenue
FROM src_inf_conversions
GROUP BY influencer_id;

-- 3. Check old payouts (if any)
SELECT 
  influencer_id,
  COUNT(*) as payout_count,
  COALESCE(SUM(final_amount) FILTER (WHERE status='paid'),0) as paid_amount,
  COALESCE(SUM(final_amount) FILTER (WHERE status='pending'),0) as pending_amount
FROM src_inf_payouts
GROUP BY influencer_id;

-- 4. Check new withdrawal requests
SELECT 
  influencer_id,
  COUNT(*) as request_count,
  COALESCE(SUM(amount) FILTER (WHERE status='paid'),0) as paid_withdrawals,
  COALESCE(SUM(amount) FILTER (WHERE status IN ('pending','approved','processing')),0) as pending_withdrawals
FROM src_inf_withdrawal_requests
GROUP BY influencer_id;

-- 5. COMBINED VIEW - Full balance calculation for each influencer
SELECT 
  p.id as influencer_id,
  p.display_name,
  u.email,
  -- Earnings
  COALESCE((SELECT SUM(commission_amount) FROM src_inf_conversions WHERE influencer_id=p.id AND status='approved'),0) as approved_commission,
  -- Old system paid
  COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=p.id AND status='paid'),0) as old_paid_out,
  -- New system paid
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=p.id AND status='paid'),0) as new_paid_out,
  -- Pending withdrawals
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=p.id AND status IN ('pending','approved','processing')),0) as pending_withdrawals,
  -- Calculated balances
  COALESCE((SELECT SUM(commission_amount) FROM src_inf_conversions WHERE influencer_id=p.id AND status='approved'),0) -
  COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=p.id AND status='paid'),0) -
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=p.id AND status='paid'),0) as available_balance,
  
  COALESCE((SELECT SUM(commission_amount) FROM src_inf_conversions WHERE influencer_id=p.id AND status='approved'),0) -
  COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id=p.id AND status='paid'),0) -
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=p.id AND status='paid'),0) -
  COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id=p.id AND status IN ('pending','approved','processing')),0) as withdrawable_balance
FROM src_inf_profiles p
JOIN src_users u ON u.id=p.user_id
WHERE u.role='influencer'
ORDER BY p.id;

-- 6. Check specific withdrawal requests details
SELECT 
  id,
  influencer_id,
  amount,
  payment_method,
  status,
  transaction_ref,
  created_at,
  updated_at,
  processed_at
FROM src_inf_withdrawal_requests
ORDER BY created_at DESC
LIMIT 10;

-- 7. Quick check if data exists
SELECT 
  'Influencers' as table_name, COUNT(*) as count FROM src_inf_profiles
UNION ALL
SELECT 'Conversions', COUNT(*) FROM src_inf_conversions
UNION ALL
SELECT 'Approved Conversions', COUNT(*) FROM src_inf_conversions WHERE status='approved'
UNION ALL
SELECT 'Old Payouts', COUNT(*) FROM src_inf_payouts
UNION ALL
SELECT 'Withdrawal Requests', COUNT(*) FROM src_inf_withdrawal_requests
UNION ALL
SELECT 'Paid Withdrawals', COUNT(*) FROM src_inf_withdrawal_requests WHERE status='paid';

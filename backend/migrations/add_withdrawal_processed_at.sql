-- Add processed_at column to track when withdrawal was actually paid
-- This is a hotfix for existing installations where the column is missing

ALTER TABLE src_inf_withdrawal_requests ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

-- Set processed_at for existing paid withdrawals based on updated_at
UPDATE src_inf_withdrawal_requests 
SET processed_at = updated_at 
WHERE status = 'paid' AND processed_at IS NULL;

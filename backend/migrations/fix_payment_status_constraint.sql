-- Fix payment_status constraint to allow 'unpaid' status
-- This enables COD orders to be marked as unpaid initially

-- Drop old constraint
ALTER TABLE src_orders 
DROP CONSTRAINT IF EXISTS src_orders_payment_status_check;

-- Add new constraint with 'unpaid' included
ALTER TABLE src_orders 
ADD CONSTRAINT src_orders_payment_status_check 
CHECK (payment_status IN ('pending', 'paid', 'unpaid', 'failed'));

-- Verify constraint
SELECT conname, pg_get_constraintdef(oid) as definition
FROM pg_constraint
WHERE conrelid = 'src_orders'::regclass
AND conname = 'src_orders_payment_status_check';

-- Update Invoice System to Generate Invoices for ALL Orders
-- Works with existing payment_status values: pending, paid, failed
-- No schema changes needed - just trigger logic update

-- ══════════════════════════════════════════════════════════════════════════════
-- 1. Update trigger function to generate invoice for ALL orders
-- ══════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION auto_generate_invoice()
RETURNS TRIGGER AS $$
BEGIN
  -- Generate invoice number for ALL orders when they don't have one yet
  -- This includes pending, paid, and failed orders
  IF NEW.invoice_number IS NULL THEN
    NEW.invoice_number := generate_invoice_number();
    NEW.invoice_generated_at := NOW();
  END IF;
  
  -- If payment status changes, update the invoice timestamp
  -- This allows invoice regeneration with updated status
  IF OLD.payment_status IS NOT NULL 
     AND OLD.payment_status != NEW.payment_status THEN
    NEW.invoice_generated_at := NOW();
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Recreate trigger
DROP TRIGGER IF EXISTS trigger_auto_generate_invoice ON src_orders;
CREATE TRIGGER trigger_auto_generate_invoice
  BEFORE INSERT OR UPDATE ON src_orders
  FOR EACH ROW
  EXECUTE FUNCTION auto_generate_invoice();

-- ══════════════════════════════════════════════════════════════════════════════
-- 2. Generate invoices for existing orders that don't have them
-- ══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  order_record RECORD;
  new_invoice_num VARCHAR(20);
  updated_count INTEGER := 0;
BEGIN
  FOR order_record IN 
    SELECT id, created_at FROM src_orders 
    WHERE invoice_number IS NULL 
    ORDER BY created_at
  LOOP
    new_invoice_num := generate_invoice_number();
    UPDATE src_orders 
    SET invoice_number = new_invoice_num,
        invoice_generated_at = created_at
    WHERE id = order_record.id;
    updated_count := updated_count + 1;
  END LOOP;
  
  RAISE NOTICE 'Generated % invoices for existing orders', updated_count;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- Migration Complete
-- - Invoices now generated for ALL orders regardless of payment_status
-- - COD orders with payment_status='pending' show as "PAYMENT PENDING" on invoice
-- - When admin marks as paid, invoice regenerates with "PAID ON DELIVERY"
-- ══════════════════════════════════════════════════════════════════════════════

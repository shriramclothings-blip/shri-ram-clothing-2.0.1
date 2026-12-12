-- Update Invoice System to Generate Invoices for ALL Orders (Paid and Unpaid)
-- This allows tracking of unpaid COD orders and regenerating when marked as paid

-- ══════════════════════════════════════════════════════════════════════════════
-- 1. Update trigger function to generate invoice for ALL orders
-- ══════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION auto_generate_invoice()
RETURNS TRIGGER AS $$
BEGIN
  -- Generate invoice number for ALL orders when they don't have one yet
  -- This includes both paid and unpaid orders
  IF NEW.invoice_number IS NULL THEN
    NEW.invoice_number := generate_invoice_number();
    NEW.invoice_generated_at := NOW();
  END IF;
  
  -- If payment status changes from unpaid to paid, regenerate invoice with new timestamp
  -- This ensures the invoice reflects the current payment status
  IF OLD.payment_status IS NOT NULL 
     AND OLD.payment_status != 'paid' 
     AND NEW.payment_status = 'paid' THEN
    -- Keep the same invoice number but update timestamp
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
  END LOOP;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- Migration Complete - All orders now get invoices regardless of payment status
-- ══════════════════════════════════════════════════════════════════════════════

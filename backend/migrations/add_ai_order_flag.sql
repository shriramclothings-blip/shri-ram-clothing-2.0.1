-- Add AI Order Placement Tracking
-- Adds flag to identify orders placed by NOREN AI Assistant
-- ═══════════════════════════════════════════════════════════════════════════════
-- 1. Add placed_by_ai column to orders table
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='src_orders' AND column_name='placed_by_ai') THEN
    ALTER TABLE src_orders ADD COLUMN placed_by_ai BOOLEAN DEFAULT FALSE NOT NULL;
    COMMENT ON COLUMN src_orders.placed_by_ai IS 'TRUE if order was placed by NOREN AI Assistant on behalf of user';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 2. Create index for AI order filtering (admin dashboard)
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE INDEX IF NOT EXISTS idx_orders_placed_by_ai ON src_orders(placed_by_ai) WHERE placed_by_ai = TRUE;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 3. Update existing AI orders (if any) based on notes field
-- ═══════════════════════════════════════════════════════════════════════════════
UPDATE src_orders 
SET placed_by_ai = TRUE 
WHERE notes LIKE '%NOREN AI Assistant%' OR notes LIKE '%Placed via NOREN AI%'
  AND placed_by_ai = FALSE;

-- Success message
DO $$
BEGIN
  RAISE NOTICE '✅ AI order tracking column added successfully';
END $$;

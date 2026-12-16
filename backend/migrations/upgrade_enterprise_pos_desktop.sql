-- Enterprise Desktop POS & Unified Omnichannel Integration Migration
-- Safe, idempotent, backward-compatible: reuses central src_orders, src_erp_sales, src_product_variants, src_erp_customers.

-- 1. Unify sales_channel & POS traceability directly on central src_orders
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS sales_channel VARCHAR(20) NOT NULL DEFAULT 'WEBSITE';
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'WEBSITE';
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS cashier_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS pos_device_id INTEGER REFERENCES src_pos_devices(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS pos_sale_id INTEGER REFERENCES src_erp_sales(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS store_id INTEGER REFERENCES src_stores(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS split_payment JSONB DEFAULT '[]'::jsonb;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(120);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS cash_received NUMERIC(12,2);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS change_returned NUMERIC(12,2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'src_orders_sales_channel_check') THEN
    ALTER TABLE src_orders ADD CONSTRAINT src_orders_sales_channel_check CHECK (sales_channel IN ('WEBSITE', 'POS'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_sales_channel ON src_orders(sales_channel, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_pos_sale_id ON src_orders(pos_sale_id);
CREATE INDEX IF NOT EXISTS idx_orders_cashier_id ON src_orders(cashier_id);

-- 2. Link src_erp_sales 1:1 back to canonical src_orders + payment change fields
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS order_id INTEGER REFERENCES src_orders(id) ON DELETE SET NULL;
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS cash_received NUMERIC(12,2);
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS change_returned NUMERIC(12,2);
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(120);
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(80);
CREATE INDEX IF NOT EXISTS idx_erp_sales_order_id ON src_erp_sales(order_id);

-- 3. Link src_erp_sale_items to central e-commerce product & size variant
ALTER TABLE src_erp_sale_items ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL;
ALTER TABLE src_erp_sale_items ADD COLUMN IF NOT EXISTS variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL;
ALTER TABLE src_erp_sale_items ADD COLUMN IF NOT EXISTS size VARCHAR(40);
ALTER TABLE src_erp_sale_items ADD COLUMN IF NOT EXISTS color VARCHAR(60);
CREATE INDEX IF NOT EXISTS idx_erp_sale_items_variant ON src_erp_sale_items(variant_id);

-- 4. Cash register cash movements (deposits, withdrawals, cash sales, cash refunds)
CREATE TABLE IF NOT EXISTS src_pos_cash_movements (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  store_id INTEGER REFERENCES src_stores(id) ON DELETE SET NULL,
  session_id INTEGER NOT NULL REFERENCES src_erp_pos_sessions(id) ON DELETE CASCADE,
  movement_type VARCHAR(20) NOT NULL CHECK (movement_type IN ('deposit', 'withdrawal', 'sale', 'refund')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  reason TEXT,
  reference_id VARCHAR(100),
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pos_cash_mov_session ON src_pos_cash_movements(session_id, created_at DESC);

-- 5. Link ERP customers to src_users when matched/registered from POS
ALTER TABLE src_erp_customers ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_erp_customers_user_id ON src_erp_customers(user_id);

-- 6. Damaged/non-sellable return quantity tracking on src_erp_return_items
ALTER TABLE src_erp_return_items ADD COLUMN IF NOT EXISTS condition VARCHAR(20) DEFAULT 'saleable';
ALTER TABLE src_erp_return_items ADD COLUMN IF NOT EXISTS variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL;
ALTER TABLE src_erp_return_items ADD COLUMN IF NOT EXISTS restocked BOOLEAN DEFAULT TRUE;
ALTER TABLE src_erp_returns ADD COLUMN IF NOT EXISTS order_id INTEGER REFERENCES src_orders(id) ON DELETE SET NULL;

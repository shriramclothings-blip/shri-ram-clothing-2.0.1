-- 014_snnx_business_app.sql
-- Additive, non-destructive schema extensions for Shiv Novelty NX Business Management Android App.
-- Safe for all existing Shri Ram Clothings data (all new tables are strictly scoped by business_id).

-- 1. Optional QR & location/bucket tracking columns on src_products
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS qr_identifier VARCHAR(80);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS warehouse_stock INTEGER DEFAULT 0;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS store_stock INTEGER DEFAULT 0;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS storage_location VARCHAR(120);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS shelf_code VARCHAR(40);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS rack_code VARCHAR(40);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS min_stock_threshold INTEGER DEFAULT 5;

-- 2. Optional QR & location/bucket tracking columns on src_product_variants
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS qr_identifier VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS warehouse_stock INTEGER DEFAULT 0;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS store_stock INTEGER DEFAULT 0;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS storage_location VARCHAR(120);

-- Unique indexes scoped per business (partial so NULLs never conflict)
CREATE UNIQUE INDEX IF NOT EXISTS ux_src_products_biz_qr
  ON src_products (business_id, qr_identifier)
  WHERE qr_identifier IS NOT NULL AND qr_identifier <> '' AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_src_products_biz_barcode
  ON src_products (business_id, barcode)
  WHERE barcode IS NOT NULL AND barcode <> '' AND deleted_at IS NULL;

-- 3. Product verification scan history
CREATE TABLE IF NOT EXISTS src_snnx_scan_logs (
  id BIGSERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  scanned_code VARCHAR(160) NOT NULL,
  scan_mode VARCHAR(30) DEFAULT 'single',
  result_status VARCHAR(30) NOT NULL,
  product_id INTEGER,
  variant_id INTEGER,
  product_title VARCHAR(255),
  stock_snapshot INTEGER,
  actor_user_id INTEGER,
  actor_name VARCHAR(120),
  device_label VARCHAR(120),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_snnx_scan_logs_biz_created
  ON src_snnx_scan_logs (business_id, created_at DESC);

-- 4. Immutable inventory transaction ledger (with offline idempotency client_txn_id)
CREATE TABLE IF NOT EXISTS src_snnx_inventory_txns (
  id BIGSERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  variant_id INTEGER,
  action_type VARCHAR(40) NOT NULL,
  quantity_delta INTEGER NOT NULL DEFAULT 0,
  prev_available INTEGER,
  new_available INTEGER,
  prev_reserved INTEGER,
  new_reserved INTEGER,
  prev_damaged INTEGER,
  new_damaged INTEGER,
  prev_warehouse INTEGER,
  new_warehouse INTEGER,
  prev_store INTEGER,
  new_store INTEGER,
  from_location VARCHAR(120),
  to_location VARCHAR(120),
  reason TEXT,
  actor_user_id INTEGER,
  actor_name VARCHAR(120),
  client_txn_id VARCHAR(120),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_snnx_inv_txns_client_id
  ON src_snnx_inventory_txns (business_id, client_txn_id)
  WHERE client_txn_id IS NOT NULL AND client_txn_id <> '';
CREATE INDEX IF NOT EXISTS idx_snnx_inv_txns_biz_prod
  ON src_snnx_inventory_txns (business_id, product_id, created_at DESC);

-- 5. Barcode & QR assignment/replacement audit history
CREATE TABLE IF NOT EXISTS src_snnx_code_history (
  id BIGSERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  variant_id INTEGER,
  code_type VARCHAR(20) NOT NULL,
  old_value VARCHAR(160),
  new_value VARCHAR(160) NOT NULL,
  reason TEXT,
  actor_user_id INTEGER,
  actor_name VARCHAR(120),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_snnx_code_hist_biz_prod
  ON src_snnx_code_history (business_id, product_id, created_at DESC);

-- 6. Physical stock audit / reconciliation sessions (never silently overwrites stock)
CREATE TABLE IF NOT EXISTS src_snnx_audit_sessions (
  id BIGSERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  session_name VARCHAR(160),
  total_scanned INTEGER DEFAULT 0,
  matched_count INTEGER DEFAULT 0,
  discrepancy_count INTEGER DEFAULT 0,
  unknown_count INTEGER DEFAULT 0,
  report_json JSONB DEFAULT '[]'::jsonb,
  actor_user_id INTEGER,
  actor_name VARCHAR(120),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_snnx_audit_biz_created
  ON src_snnx_audit_sessions (business_id, created_at DESC);

-- 7. Order packing barcode verification logs (prevents wrong-item & duplicate pack confirmations)
CREATE TABLE IF NOT EXISTS src_snnx_packing_verifications (
  id BIGSERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL,
  order_item_id INTEGER,
  product_id INTEGER,
  scanned_code VARCHAR(160) NOT NULL,
  matched BOOLEAN NOT NULL,
  notes TEXT,
  actor_user_id INTEGER,
  actor_name VARCHAR(120),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_snnx_pack_ver_biz_order
  ON src_snnx_packing_verifications (business_id, order_id, created_at DESC);

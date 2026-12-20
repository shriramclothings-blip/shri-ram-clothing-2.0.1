-- ═══════════════════════════════════════════════════════════════════════════════
-- SHRI RAM CLOTHINGS — CENTRALIZED SHIPPING, PACKAGE, 4-CODE LABEL & PRINT ENGINE
-- Safe, idempotent migration preserving all existing orders, shipments & barcodes
-- ═══════════════════════════════════════════════════════════════════════════════

-- 1. Extend central src_orders with verification & fulfilment tracking
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS verification_status VARCHAR(30) NOT NULL DEFAULT 'pending';
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS verification_notes TEXT;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS fulfilment_stage VARCHAR(40) NOT NULL DEFAULT 'order_received';
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS picking_started_at TIMESTAMPTZ;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS picking_completed_at TIMESTAMPTZ;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS shipping_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_fulfilment_stage ON src_orders(fulfilment_stage, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_verification_status ON src_orders(verification_status);

-- 2. Extend src_shipments safely
ALTER TABLE src_shipments ADD COLUMN IF NOT EXISTS verification_status VARCHAR(30) NOT NULL DEFAULT 'pending';
ALTER TABLE src_shipments ADD COLUMN IF NOT EXISTS picking_status VARCHAR(30) NOT NULL DEFAULT 'pending';
ALTER TABLE src_shipments ADD COLUMN IF NOT EXISTS packing_status VARCHAR(30) NOT NULL DEFAULT 'pending';
ALTER TABLE src_shipments ADD COLUMN IF NOT EXISTS label_status VARCHAR(30) NOT NULL DEFAULT 'pending';
ALTER TABLE src_shipments ADD COLUMN IF NOT EXISTS default_label_preset VARCHAR(40) DEFAULT 'standard_100x150';

-- 3. Multi-Package Management per Order
CREATE TABLE IF NOT EXISTS src_shipment_packages (
  id SERIAL PRIMARY KEY,
  package_code VARCHAR(60) UNIQUE NOT NULL,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE SET NULL,
  warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
  package_number INTEGER NOT NULL DEFAULT 1,
  total_packages INTEGER NOT NULL DEFAULT 1,
  weight_kg NUMERIC(10,3),
  length_cm NUMERIC(10,2),
  width_cm NUMERIC(10,2),
  height_cm NUMERIC(10,2),
  volumetric_weight NUMERIC(10,3),
  box_type VARCHAR(60),
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  label_status VARCHAR(30) NOT NULL DEFAULT 'pending',
  notes TEXT,
  packed_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  packed_at TIMESTAMPTZ,
  verified_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ship_packages_order ON src_shipment_packages(order_id);
CREATE INDEX IF NOT EXISTS idx_ship_packages_shipment ON src_shipment_packages(shipment_id);
CREATE INDEX IF NOT EXISTS idx_ship_packages_status ON src_shipment_packages(status);

-- 4. Package Contents & Barcode Pick Verification
CREATE TABLE IF NOT EXISTS src_shipment_package_items (
  id SERIAL PRIMARY KEY,
  package_id INTEGER NOT NULL REFERENCES src_shipment_packages(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  order_item_id INTEGER REFERENCES src_order_items(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
  variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL,
  title VARCHAR(255),
  sku VARCHAR(120),
  barcode VARCHAR(120),
  color VARCHAR(80),
  size VARCHAR(40),
  ordered_qty INTEGER NOT NULL DEFAULT 1,
  picked_qty INTEGER NOT NULL DEFAULT 0,
  packed_qty INTEGER NOT NULL DEFAULT 1,
  scan_verified BOOLEAN NOT NULL DEFAULT FALSE,
  scanned_code VARCHAR(120),
  scanned_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ship_pkg_items_pkg ON src_shipment_package_items(package_id);
CREATE INDEX IF NOT EXISTS idx_ship_pkg_items_order ON src_shipment_package_items(order_id);

-- 5. Order-level Barcode Picking Ledger (verifies products before packing)
CREATE TABLE IF NOT EXISTS src_order_picking_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  order_item_id INTEGER REFERENCES src_order_items(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
  variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL,
  expected_title VARCHAR(255),
  expected_sku VARCHAR(120),
  expected_barcode VARCHAR(120),
  expected_color VARCHAR(80),
  expected_size VARCHAR(40),
  ordered_qty INTEGER NOT NULL DEFAULT 1,
  picked_qty INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  last_scanned_code VARCHAR(120),
  mismatch_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  picked_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  picked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(order_id, order_item_id)
);

CREATE INDEX IF NOT EXISTS idx_order_picking_order ON src_order_picking_items(order_id);

-- 6. Versioned Shipping Label Templates
CREATE TABLE IF NOT EXISTS src_shipping_label_templates (
  id SERIAL PRIMARY KEY,
  template_key VARCHAR(60) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  template_type VARCHAR(20) NOT NULL DEFAULT 'large' CHECK (template_type IN ('large','mini')),
  preset_code VARCHAR(40) NOT NULL DEFAULT 'standard_100x150',
  width_mm NUMERIC(6,2) NOT NULL DEFAULT 100,
  height_mm NUMERIC(6,2) NOT NULL DEFAULT 150,
  orientation VARCHAR(20) NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait','landscape')),
  margin_mm NUMERIC(5,2) NOT NULL DEFAULT 2.5,
  gap_mm NUMERIC(5,2) NOT NULL DEFAULT 2.0,
  print_density INTEGER NOT NULL DEFAULT 8,
  version INTEGER NOT NULL DEFAULT 1,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed 5 standard templates (4 large + 1 mini 50x25mm)
INSERT INTO src_shipping_label_templates
  (template_key, name, description, template_type, preset_code, width_mm, height_mm, orientation, margin_mm, is_default, is_active, is_system, config)
VALUES
  (
    'standard_ecommerce',
    'Template A — Standard E-Commerce (100 × 150 mm)',
    'Balanced commercial e-commerce shipping label with brand header, consignee block, COD/Prepaid box, product summary, 2 barcodes & 2 QR codes.',
    'large', 'standard_100x150', 100, 150, 'portrait', 3.0, TRUE, TRUE, TRUE,
    '{"showLogo":true,"showSender":true,"showReturnAddress":true,"showCustomerPhone":true,"showOrderSummary":true,"showPackageMeta":true,"showFourCodes":true,"accentStyle":"monochrome","fontScale":1.0}'::jsonb
  ),
  (
    'warehouse_shipping',
    'Template B — Warehouse Shipping (150 × 100 mm)',
    'High-visibility PIN code, courier routing & SKU/Colour/Size breakdown for high-volume warehouse fulfilment.',
    'large', 'large_150x100', 150, 100, 'landscape', 3.0, FALSE, TRUE, TRUE,
    '{"showLogo":true,"showSender":true,"showReturnAddress":true,"showCustomerPhone":true,"showOrderSummary":true,"showPackageMeta":true,"showFourCodes":true,"highlightPincode":true,"accentStyle":"monochrome","fontScale":1.0}'::jsonb
  ),
  (
    'compact_shipping',
    'Template C — Compact Shipping (100 × 75 mm)',
    'Dense compact parcel label preserving recipient details, tracking & 4 compact identification codes.',
    'large', 'small_100x75', 100, 75, 'landscape', 2.0, FALSE, TRUE, TRUE,
    '{"showLogo":true,"showSender":true,"showReturnAddress":false,"showCustomerPhone":true,"showOrderSummary":true,"showPackageMeta":false,"showFourCodes":true,"compactMode":true,"accentStyle":"monochrome","fontScale":0.88}'::jsonb
  ),
  (
    'advanced_fulfilment',
    'Template D — Advanced Fulfilment (150 × 200 mm)',
    'Full dispatch & multi-item sorting sheet with complete invoice/package metrics, sorting zone and all 4 codes.',
    'large', 'xl_150x200', 150, 200, 'portrait', 4.0, FALSE, TRUE, TRUE,
    '{"showLogo":true,"showSender":true,"showReturnAddress":true,"showCustomerPhone":true,"showOrderSummary":true,"showPackageMeta":true,"showFourCodes":true,"showSortingZone":true,"maxItems":10,"accentStyle":"monochrome","fontScale":1.08}'::jsonb
  ),
  (
    'mini_qr_50x25',
    'Template E — Mini QR Label (50 × 25 mm)',
    'Minimal package identifier sticker with logo, customer name, optional masked mobile, order ref, and exactly 1 QR code.',
    'mini', 'mini_50x25', 50, 25, 'landscape', 1.5, TRUE, TRUE, TRUE,
    '{"showLogo":true,"showMaskedMobile":true,"showOrderRef":true,"singleQrOnly":true,"accentStyle":"monochrome","fontScale":0.95}'::jsonb
  )
ON CONFLICT (template_key) DO NOTHING;

-- 7. Generated Shipping Labels (Immutable versioned snapshots)
CREATE TABLE IF NOT EXISTS src_shipping_labels (
  id SERIAL PRIMARY KEY,
  label_code VARCHAR(60) UNIQUE NOT NULL,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  invoice_number VARCHAR(100),
  shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE SET NULL,
  package_id INTEGER REFERENCES src_shipment_packages(id) ON DELETE SET NULL,
  template_id INTEGER REFERENCES src_shipping_label_templates(id) ON DELETE SET NULL,
  template_version INTEGER NOT NULL DEFAULT 1,
  template_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  preset_code VARCHAR(40) NOT NULL DEFAULT 'standard_100x150',
  width_mm NUMERIC(6,2) NOT NULL DEFAULT 100,
  height_mm NUMERIC(6,2) NOT NULL DEFAULT 150,
  orientation VARCHAR(20) NOT NULL DEFAULT 'portrait',
  recommended_preset VARCHAR(40),
  awb_number VARCHAR(120),
  courier_name VARCHAR(120),
  secure_package_token VARCHAR(80) UNIQUE NOT NULL,
  secure_invoice_token VARCHAR(80),
  four_codes_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  overflow_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(30) NOT NULL DEFAULT 'generated',
  print_count INTEGER NOT NULL DEFAULT 0,
  last_printed_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipping_labels_order ON src_shipping_labels(order_id);
CREATE INDEX IF NOT EXISTS idx_shipping_labels_pkg ON src_shipping_labels(package_id);
CREATE INDEX IF NOT EXISTS idx_shipping_labels_pkg_token ON src_shipping_labels(secure_package_token);

-- 8. Connected Printer Profiles (mapped to registered Desktop POS terminals)
CREATE TABLE IF NOT EXISTS src_printer_configurations (
  id SERIAL PRIMARY KEY,
  pos_device_id INTEGER REFERENCES src_pos_devices(id) ON DELETE CASCADE,
  device_code VARCHAR(60),
  printer_name VARCHAR(180) NOT NULL,
  profile_name VARCHAR(120) NOT NULL DEFAULT 'Default Thermal Profile',
  driver_name VARCHAR(180),
  supported_presets JSONB NOT NULL DEFAULT '["standard_100x150","small_100x75"]'::jsonb,
  default_for_presets JSONB NOT NULL DEFAULT '[]'::jsonb,
  orientation VARCHAR(20) NOT NULL DEFAULT 'portrait',
  margin_mm NUMERIC(5,2) NOT NULL DEFAULT 2.0,
  gap_mm NUMERIC(5,2) NOT NULL DEFAULT 2.0,
  print_density INTEGER NOT NULL DEFAULT 8,
  auto_print_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(30) NOT NULL DEFAULT 'online',
  last_error TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(device_code, printer_name, profile_name)
);

CREATE INDEX IF NOT EXISTS idx_printer_cfg_device ON src_printer_configurations(pos_device_id);
CREATE INDEX IF NOT EXISTS idx_printer_cfg_code ON src_printer_configurations(device_code);

-- 9. Centralized Print Queue (Idempotent & Resilient across POS / Network disconnects)
CREATE TABLE IF NOT EXISTS src_print_jobs (
  id SERIAL PRIMARY KEY,
  job_code VARCHAR(60) UNIQUE NOT NULL,
  idempotency_key VARCHAR(140) UNIQUE,
  label_id INTEGER NOT NULL REFERENCES src_shipping_labels(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE SET NULL,
  package_id INTEGER REFERENCES src_shipment_packages(id) ON DELETE SET NULL,
  printer_id INTEGER REFERENCES src_printer_configurations(id) ON DELETE SET NULL,
  pos_device_id INTEGER REFERENCES src_pos_devices(id) ON DELETE SET NULL,
  device_code VARCHAR(60),
  printer_name VARCHAR(180),
  template_id INTEGER REFERENCES src_shipping_label_templates(id) ON DELETE SET NULL,
  width_mm NUMERIC(6,2) NOT NULL DEFAULT 100,
  height_mm NUMERIC(6,2) NOT NULL DEFAULT 150,
  orientation VARCHAR(20) NOT NULL DEFAULT 'portrait',
  copies INTEGER NOT NULL DEFAULT 1,
  print_mode VARCHAR(20) NOT NULL DEFAULT 'manual' CHECK (print_mode IN ('auto','manual','bulk','reprint','test')),
  status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','queued','processing','submitted','printed','failed','cancelled')),
  confirmation_level VARCHAR(30) NOT NULL DEFAULT 'pending',
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  error_message TEXT,
  initiated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processing_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_print_jobs_status ON src_print_jobs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_print_jobs_device ON src_print_jobs(pos_device_id, status);
CREATE INDEX IF NOT EXISTS idx_print_jobs_label ON src_print_jobs(label_id);

-- 10. Immutable Print History Ledger
CREATE TABLE IF NOT EXISTS src_print_history (
  id SERIAL PRIMARY KEY,
  job_id INTEGER REFERENCES src_print_jobs(id) ON DELETE CASCADE,
  label_id INTEGER REFERENCES src_shipping_labels(id) ON DELETE SET NULL,
  order_id INTEGER REFERENCES src_orders(id) ON DELETE SET NULL,
  package_id INTEGER REFERENCES src_shipment_packages(id) ON DELETE SET NULL,
  printer_id INTEGER REFERENCES src_printer_configurations(id) ON DELETE SET NULL,
  pos_device_id INTEGER REFERENCES src_pos_devices(id) ON DELETE SET NULL,
  printer_name VARCHAR(180),
  print_mode VARCHAR(20),
  status VARCHAR(30) NOT NULL,
  confirmation_level VARCHAR(30),
  detail TEXT,
  error_message TEXT,
  initiated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_print_history_job ON src_print_history(job_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_print_history_created ON src_print_history(created_at DESC);

-- 11. Global Shipping & Automatic Printing Configuration
CREATE TABLE IF NOT EXISTS src_shipping_settings (
  id SERIAL PRIMARY KEY,
  business_id INTEGER UNIQUE NOT NULL DEFAULT 1,
  auto_print_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_print_trigger VARCHAR(40) NOT NULL DEFAULT 'package_packed',
  require_complete_info BOOLEAN NOT NULL DEFAULT TRUE,
  default_large_template_key VARCHAR(60) NOT NULL DEFAULT 'standard_ecommerce',
  default_mini_template_key VARCHAR(60) NOT NULL DEFAULT 'mini_qr_50x25',
  default_preset VARCHAR(40) NOT NULL DEFAULT 'standard_100x150',
  auto_recommend_size BOOLEAN NOT NULL DEFAULT TRUE,
  sender_name VARCHAR(160) DEFAULT 'Shri Ram Clothings',
  warehouse_address TEXT DEFAULT 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001',
  return_address TEXT DEFAULT 'Shri Ram Clothings Return Desk, Silver Square Link, Bharuch, Gujarat - 392001',
  support_phone VARCHAR(40) DEFAULT '7984626447',
  support_email VARCHAR(160) DEFAULT 'support@shriramclothings.in',
  updated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO src_shipping_settings (business_id)
VALUES (1)
ON CONFLICT (business_id) DO NOTHING;

-- Backfill verification/fulfilment stage conservatively for historical already-shipped/delivered orders
UPDATE src_orders
SET
  verification_status = CASE
    WHEN status IN ('confirmed','processing','shipped','delivered') THEN 'verified'
    ELSE verification_status
  END,
  fulfilment_stage = CASE
    WHEN status = 'cancelled' THEN 'cancelled'
    WHEN status = 'delivered' THEN 'delivered'
    WHEN status = 'shipped' AND shipment_status = 'in_transit' THEN 'in_transit'
    WHEN status = 'shipped' THEN 'dispatched'
    WHEN status = 'processing' THEN 'packing_in_progress'
    WHEN status = 'confirmed' THEN 'pending_verification'
    ELSE 'order_received'
  END
WHERE fulfilment_stage = 'order_received';

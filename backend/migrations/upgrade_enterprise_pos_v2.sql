-- ============================================================================
-- SHRI RAM CLOTHINGS — Enterprise POS, Central Inventory, Multi-Device,
-- Multi-Store/Counter, Download/Install Analytics & App Releases Migration
-- ============================================================================

-- 1. Expand src_products for full POS/ERP product publishing & attributes
ALTER TABLE src_products DROP CONSTRAINT IF EXISTS src_products_status_check;
ALTER TABLE src_products ADD CONSTRAINT src_products_status_check
  CHECK (status IN ('pending','approved','rejected','draft','archived','hidden','active'));

ALTER TABLE src_products ADD COLUMN IF NOT EXISTS brand_id INTEGER REFERENCES src_erp_brands(id) ON DELETE SET NULL;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS supplier_id INTEGER REFERENCES src_erp_suppliers(id) ON DELETE SET NULL;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS manufacturer VARCHAR(200);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS purchase_price NUMERIC(12,2) DEFAULT 0;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS mrp NUMERIC(12,2);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) DEFAULT 5;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(32);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS barcode VARCHAR(100);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS attributes JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS specifications JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS website_visible BOOLEAN DEFAULT TRUE;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS created_from_channel VARCHAR(20) DEFAULT 'WEBSITE';
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Variant extensions: low-stock thresholds, reserved/damaged, cost, color, material
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER DEFAULT 5;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS reserved_stock INTEGER DEFAULT 0;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS damaged_stock INTEGER DEFAULT 0;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12,2);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS color VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS material VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_variants_barcode_lookup ON src_product_variants(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_variants_sku_lookup     ON src_product_variants(sku) WHERE sku IS NOT NULL;

-- 3. Multi-Store & Warehouse Variant Stock Matrix (linked to central variants)
CREATE TABLE IF NOT EXISTS src_store_variant_stock (
  id                  SERIAL PRIMARY KEY,
  business_id         INTEGER NOT NULL DEFAULT 1,
  store_id            INTEGER REFERENCES src_stores(id) ON DELETE CASCADE,
  warehouse_id        INTEGER REFERENCES src_warehouses(id) ON DELETE CASCADE,
  product_id          INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  variant_id          INTEGER NOT NULL REFERENCES src_product_variants(id) ON DELETE CASCADE,
  available_stock     INTEGER NOT NULL DEFAULT 0,
  reserved_stock      INTEGER NOT NULL DEFAULT 0,
  damaged_stock       INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_store_variant_stock_store
  ON src_store_variant_stock(store_id, variant_id) WHERE store_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_store_variant_stock_wh
  ON src_store_variant_stock(warehouse_id, variant_id) WHERE warehouse_id IS NOT NULL;

-- 4. Stock Reservations & Store/Warehouse Variant Transfers
CREATE TABLE IF NOT EXISTS src_stock_reservations (
  id              SERIAL PRIMARY KEY,
  business_id     INTEGER NOT NULL DEFAULT 1,
  store_id        INTEGER REFERENCES src_stores(id) ON DELETE SET NULL,
  product_id      INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  variant_id      INTEGER NOT NULL REFERENCES src_product_variants(id) ON DELETE CASCADE,
  quantity        INTEGER NOT NULL CHECK (quantity > 0),
  reference_type  VARCHAR(40) NOT NULL DEFAULT 'order',
  reference_id    VARCHAR(100),
  status          VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','released','fulfilled')),
  notes           TEXT,
  expires_at      TIMESTAMPTZ,
  created_by      INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_stock_transfers (
  id                SERIAL PRIMARY KEY,
  business_id       INTEGER NOT NULL DEFAULT 1,
  transfer_no       VARCHAR(60) NOT NULL UNIQUE,
  from_store_id     INTEGER REFERENCES src_stores(id) ON DELETE SET NULL,
  from_warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
  to_store_id       INTEGER REFERENCES src_stores(id) ON DELETE SET NULL,
  to_warehouse_id   INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
  product_id        INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  variant_id        INTEGER NOT NULL REFERENCES src_product_variants(id) ON DELETE CASCADE,
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  status            VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_transit','completed','cancelled')),
  notes             TEXT,
  requested_by      INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  approved_by       INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  completed_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Multi-Store Billing Counters
CREATE TABLE IF NOT EXISTS src_pos_counters (
  id                   SERIAL PRIMARY KEY,
  business_id          INTEGER NOT NULL DEFAULT 1,
  store_id             INTEGER NOT NULL REFERENCES src_stores(id) ON DELETE CASCADE,
  counter_code         VARCHAR(40) NOT NULL,
  counter_name         VARCHAR(120) NOT NULL,
  shared_group         VARCHAR(80),
  allow_multiple_devices BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_employee_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, counter_code)
);

-- 6. Enterprise Multi-Device Registration, Identity, Telemetry & Lifecycle
CREATE SEQUENCE IF NOT EXISTS src_pos_device_code_seq START 1;

ALTER TABLE src_pos_devices DROP CONSTRAINT IF EXISTS src_pos_devices_status_check;
ALTER TABLE src_pos_devices ADD CONSTRAINT src_pos_devices_status_check
  CHECK (status IN ('pending','approved','rejected','active','suspended','revoked'));

ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS device_code VARCHAR(32) UNIQUE;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS installation_id VARCHAR(120) UNIQUE;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS counter_id INTEGER REFERENCES src_pos_counters(id) ON DELETE SET NULL;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS assigned_employee_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS branch_id VARCHAR(60);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS installation_location TEXT;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS hostname VARCHAR(160);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS os_name VARCHAR(80);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS os_version VARCHAR(160);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS cpu_arch VARCHAR(40);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS processor_info VARCHAR(220);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS ram_gb NUMERIC(8,2);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS storage_gb NUMERIC(10,2);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS app_version VARCHAR(40);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS installed_at TIMESTAMPTZ;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS first_activated_at TIMESTAMPTZ;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS rejected_reason TEXT;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS required_update_version VARCHAR(40);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS force_update BOOLEAN DEFAULT FALSE;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS update_status VARCHAR(40) DEFAULT 'up_to_date';
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS force_sync_requested_at TIMESTAMPTZ;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS connection_status VARCHAR(20) DEFAULT 'offline';
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS location_permission_granted BOOLEAN DEFAULT FALSE;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS reported_coordinates JSONB;

-- Backfill device_code on any legacy device rows cleanly
UPDATE src_pos_devices
SET device_code = 'SRC-POS-' || LPAD(id::text, 6, '0')
WHERE device_code IS NULL;

CREATE TABLE IF NOT EXISTS src_device_installations (
  id              SERIAL PRIMARY KEY,
  installation_id VARCHAR(120) NOT NULL UNIQUE,
  device_id       INTEGER REFERENCES src_pos_devices(id) ON DELETE CASCADE,
  business_id     INTEGER NOT NULL DEFAULT 1,
  app_version     VARCHAR(40),
  os_name         VARCHAR(80),
  os_version      VARCHAR(160),
  hostname        VARCHAR(160),
  hardware_specs  JSONB DEFAULT '{}'::jsonb,
  status          VARCHAR(30) NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','activated','rejected','reset')),
  first_launched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  registered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_device_activations (
  id              SERIAL PRIMARY KEY,
  device_id       INTEGER NOT NULL REFERENCES src_pos_devices(id) ON DELETE CASCADE,
  business_id     INTEGER NOT NULL DEFAULT 1,
  actor_user_id   INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  action          VARCHAR(40) NOT NULL,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_device_telemetry (
  id                SERIAL PRIMARY KEY,
  device_id         INTEGER NOT NULL REFERENCES src_pos_devices(id) ON DELETE CASCADE,
  app_version       VARCHAR(40),
  os_name           VARCHAR(80),
  os_version        VARCHAR(160),
  ram_gb            NUMERIC(8,2),
  storage_gb        NUMERIC(10,2),
  connection_status VARCHAR(20) DEFAULT 'online',
  ip_address        VARCHAR(64),
  reported_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_device_telemetry_dev ON src_device_telemetry(device_id, reported_at DESC);

CREATE TABLE IF NOT EXISTS src_employee_device_assignments (
  id            SERIAL PRIMARY KEY,
  business_id   INTEGER NOT NULL DEFAULT 1,
  device_id     INTEGER NOT NULL REFERENCES src_pos_devices(id) ON DELETE CASCADE,
  store_id      INTEGER REFERENCES src_stores(id) ON DELETE SET NULL,
  counter_id    INTEGER REFERENCES src_pos_counters(id) ON DELETE SET NULL,
  employee_id   INTEGER NOT NULL REFERENCES src_users(id) ON DELETE CASCADE,
  assigned_by   INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Software Releases, Download Events & App Update Tracking
CREATE TABLE IF NOT EXISTS src_app_releases (
  id                    SERIAL PRIMARY KEY,
  business_id           INTEGER NOT NULL DEFAULT 1,
  version               VARCHAR(40) NOT NULL UNIQUE,
  platform              VARCHAR(30) NOT NULL DEFAULT 'win32',
  channel               VARCHAR(30) NOT NULL DEFAULT 'stable',
  installer_url         TEXT,
  portable_url          TEXT,
  sha512_checksum       VARCHAR(256),
  signature_verified    BOOLEAN NOT NULL DEFAULT FALSE,
  signer_subject        VARCHAR(200),
  file_size_bytes       BIGINT DEFAULT 0,
  release_notes         TEXT,
  is_mandatory          BOOLEAN NOT NULL DEFAULT FALSE,
  rollout_percentage    INTEGER NOT NULL DEFAULT 100 CHECK (rollout_percentage BETWEEN 0 AND 100),
  rollout_stage         VARCHAR(20) NOT NULL DEFAULT 'all' CHECK (rollout_stage IN ('all','staged','paused','disabled')),
  min_supported_version VARCHAR(40) DEFAULT '1.0.0',
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  download_count        INTEGER NOT NULL DEFAULT 0,
  published_by          INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_app_download_events (
  id              SERIAL PRIMARY KEY,
  download_id     VARCHAR(100) NOT NULL UNIQUE,
  release_id      INTEGER REFERENCES src_app_releases(id) ON DELETE SET NULL,
  version         VARCHAR(40) NOT NULL,
  installer_type  VARCHAR(30) NOT NULL DEFAULT 'nsis',
  download_source VARCHAR(60) NOT NULL DEFAULT 'website_admin',
  ip_hash         VARCHAR(64),
  user_agent      TEXT,
  status          VARCHAR(20) NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','completed','failed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_app_update_logs (
  id            SERIAL PRIMARY KEY,
  device_id     INTEGER NOT NULL REFERENCES src_pos_devices(id) ON DELETE CASCADE,
  from_version  VARCHAR(40),
  to_version    VARCHAR(40) NOT NULL,
  status        VARCHAR(30) NOT NULL CHECK (status IN ('notified','downloading','verified','installed','failed')),
  error_message TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed initial 1.0.0 Windows release entry if none exists
INSERT INTO src_app_releases (version, platform, channel, release_notes, signature_verified, is_active)
SELECT '1.0.0', 'win32', 'stable', 'Initial SHRI RAM CLOTHINGS Enterprise Desktop POS Windows release.', FALSE, TRUE
WHERE NOT EXISTS (SELECT 1 FROM src_app_releases WHERE version = '1.0.0');

-- 8. Sales & Orders Counter/Device Attribution
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS counter_id INTEGER REFERENCES src_pos_counters(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS pos_device_code VARCHAR(32);
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS counter_id INTEGER REFERENCES src_pos_counters(id) ON DELETE SET NULL;
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS pos_device_code VARCHAR(32);

-- 9. Granular Permissions Seed (aligned with existing src_permissions / src_role_permissions)
INSERT INTO src_permissions (name, description, group_name) VALUES
  ('pos.product_create',    'Create products from Desktop POS or Admin',        'POS & Inventory'),
  ('pos.product_edit',      'Edit product details & variants',                  'POS & Inventory'),
  ('pos.website_publish',   'Publish, hide, or archive products on Website',    'POS & Inventory'),
  ('pos.stock_adjust',      'Add, reduce, or mark damaged stock',               'POS & Inventory'),
  ('pos.stock_transfer',    'Transfer stock between stores and warehouses',     'POS & Inventory'),
  ('pos.purchase_manage',   'Manage purchase orders and supplier receipts',     'POS & Inventory'),
  ('pos.sales_billing',     'Create POS bills and collect customer payments',   'POS Billing'),
  ('pos.refunds',           'Authorize returns, exchanges, and refunds',        'POS Billing'),
  ('pos.device_register',   'Register new POS counter terminals',               'Device Control'),
  ('pos.device_approve',    'Approve, suspend, revoke, and configure devices',  'Device Control'),
  ('pos.employee_manage',   'Manage employees, stores, counters & assignments', 'Administration'),
  ('pos.reports_financial', 'Access combined financial and audit reports',      'Analytics'),
  ('pos.settings_business', 'Modify store, tax, release & business settings',   'Administration')
ON CONFLICT (name) DO NOTHING;

-- Seed role->permission mappings cleanly for new/existing enterprise roles
INSERT INTO src_role_permissions (role, permission_id)
SELECT 'store_manager', id FROM src_permissions
WHERE name IN ('pos.product_create','pos.product_edit','pos.stock_adjust','pos.stock_transfer','pos.sales_billing','pos.refunds','pos.employee_manage','pos.reports_financial')
ON CONFLICT DO NOTHING;

INSERT INTO src_role_permissions (role, permission_id)
SELECT 'inventory_manager', id FROM src_permissions
WHERE name IN ('pos.product_create','pos.product_edit','pos.website_publish','pos.stock_adjust','pos.stock_transfer','pos.purchase_manage')
ON CONFLICT DO NOTHING;

INSERT INTO src_role_permissions (role, permission_id)
SELECT 'cashier', id FROM src_permissions
WHERE name IN ('pos.sales_billing')
ON CONFLICT DO NOTHING;

INSERT INTO src_role_permissions (role, permission_id)
SELECT 'auditor', id FROM src_permissions
WHERE name IN ('pos.reports_financial','erp.view_reports','erp.view_audit_logs','erp.view_dashboard')
ON CONFLICT DO NOTHING;

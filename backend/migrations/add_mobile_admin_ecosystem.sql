-- ============================================================================
-- Migration: Mobile Admin App Ecosystem (Shared Events, FCM Push, Refresh Tokens)
-- Reversible: See rollback_mobile_admin_ecosystem.sql
-- Safe & Idempotent: Preserves all existing website & POS tables and data
-- ============================================================================

-- 1. Shared Idempotent Business Event Stream (Website + POS + Admin)
CREATE TABLE IF NOT EXISTS src_business_events (
  id              BIGSERIAL PRIMARY KEY,
  idempotency_key VARCHAR(160) UNIQUE NOT NULL,
  event_type      VARCHAR(60) NOT NULL,
  source          VARCHAR(30) NOT NULL DEFAULT 'system'
                    CHECK (source IN ('website', 'pos', 'admin', 'mobile', 'system')),
  title           VARCHAR(200) NOT NULL,
  message         TEXT NOT NULL,
  entity_type     VARCHAR(40),
  entity_id       VARCHAR(80),
  actor_user_id   INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_biz_events_id_asc ON src_business_events(id ASC);
CREATE INDEX IF NOT EXISTS idx_biz_events_type_created ON src_business_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_biz_events_created ON src_business_events(created_at DESC);

-- 2. Registered Mobile Devices for Firebase Cloud Messaging (FCM)
CREATE TABLE IF NOT EXISTS src_fcm_devices (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES src_users(id) ON DELETE CASCADE,
  fcm_token     TEXT UNIQUE NOT NULL,
  device_id     VARCHAR(120),
  device_name   VARCHAR(120),
  platform      VARCHAR(20) NOT NULL DEFAULT 'android',
  app_version   VARCHAR(30),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fcm_devices_user_active ON src_fcm_devices(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_fcm_devices_active ON src_fcm_devices(is_active) WHERE is_active = TRUE;

-- 3. Rotating Refresh Tokens for Mobile Sessions
CREATE TABLE IF NOT EXISTS src_mobile_refresh_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES src_users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(128) UNIQUE NOT NULL,
  device_id   VARCHAR(120),
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mobile_rt_user ON src_mobile_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_mobile_rt_expires ON src_mobile_refresh_tokens(expires_at);

-- 4. Safe Extensions to Invoice Download Tracking (supports POS bills & customer attribution)
ALTER TABLE src_invoice_downloads ADD COLUMN IF NOT EXISTS sale_id INTEGER;
ALTER TABLE src_invoice_downloads ADD COLUMN IF NOT EXISTS customer_name VARCHAR(180);
ALTER TABLE src_invoice_downloads ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(30);
ALTER TABLE src_invoice_downloads ADD COLUMN IF NOT EXISTS channel VARCHAR(20) DEFAULT 'website';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'src_invoice_downloads' AND column_name = 'invoice_number'
      AND character_maximum_length < 50
  ) THEN
    ALTER TABLE src_invoice_downloads ALTER COLUMN invoice_number TYPE VARCHAR(50);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_invoice_downloads_sale ON src_invoice_downloads(sale_id) WHERE sale_id IS NOT NULL;

-- 5. Mobile App Permissions & Role Assignments
INSERT INTO src_permissions (name, description, group_name) VALUES
  ('mobile.access',      'Sign in to Shri Ram Clothings Mobile Admin App', 'Mobile'),
  ('mobile.scan',        'Scan and verify invoices, orders, and product codes', 'Mobile'),
  ('mobile.view_stats',  'View mobile dashboard KPIs and sales charts', 'Mobile')
ON CONFLICT (name) DO NOTHING;

INSERT INTO src_role_permissions (role, permission_id)
SELECT r.role, p.id
FROM (VALUES
  ('super_admin'), ('admin'), ('business_owner'),
  ('store_admin'), ('store_manager'), ('cashier'),
  ('warehouse_manager'), ('shipment_manager'), ('returns_staff'),
  ('accountant'), ('manager'), ('staff'), ('employee')
) AS r(role)
JOIN src_permissions p ON p.name IN ('mobile.access', 'mobile.scan')
ON CONFLICT DO NOTHING;

INSERT INTO src_role_permissions (role, permission_id)
SELECT r.role, p.id
FROM (VALUES
  ('super_admin'), ('admin'), ('business_owner'),
  ('store_admin'), ('store_manager'), ('accountant'), ('manager')
) AS r(role)
JOIN src_permissions p ON p.name = 'mobile.view_stats'
ON CONFLICT DO NOTHING;

-- Ensure cashiers/warehouse/shipment staff can scan & view orders/products where appropriate
INSERT INTO src_role_permissions (role, permission_id)
SELECT 'warehouse_manager', p.id FROM src_permissions p WHERE p.name = 'erp.manage_inventory'
ON CONFLICT DO NOTHING;
INSERT INTO src_role_permissions (role, permission_id)
SELECT 'shipment_manager', p.id FROM src_permissions p WHERE p.name IN ('erp.manage_orders', 'mobile.access', 'mobile.scan')
ON CONFLICT DO NOTHING;

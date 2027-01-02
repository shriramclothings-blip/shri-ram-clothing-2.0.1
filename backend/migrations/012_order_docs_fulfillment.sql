-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration 012: Multi-Tenant Invoice, Order Fulfilment & Documentation Centre
-- Non-destructive, idempotent, preserves all existing Shri Ram Clothings data.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Extend src_orders with optional fulfilment & COD columns ───────────────
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS fulfillment_stage VARCHAR(40) DEFAULT 'new_order';
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS courier_name VARCHAR(100);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS tracking_number VARCHAR(120);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS cod_collected_amount NUMERIC(10,2);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS cod_collected_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS credit_note_number VARCHAR(64);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS packed_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(64);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS invoice_token VARCHAR(128);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS invoice_qr_data TEXT;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS invoice_generated_at TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_src_orders_biz_stage ON src_orders(business_id, fulfillment_stage);
CREATE INDEX IF NOT EXISTS idx_src_orders_inv_num ON src_orders(invoice_number) WHERE invoice_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_src_orders_tracking_num ON src_orders(tracking_number) WHERE tracking_number IS NOT NULL;

-- ── 2. Per-Tenant Invoice Settings (atomic sequential numbering per business) ─
CREATE TABLE IF NOT EXISTS src_tenant_invoice_settings (
  business_id INTEGER PRIMARY KEY REFERENCES src_businesses(id) ON DELETE CASCADE,
  business_name VARCHAR(200) NOT NULL,
  tagline VARCHAR(200) DEFAULT 'Shop Smart. Live Better.',
  logo_url TEXT,
  registered_address TEXT,
  phone VARCHAR(40),
  email VARCHAR(150),
  website VARCHAR(200),
  gst_enabled BOOLEAN DEFAULT FALSE,
  gstin VARCHAR(30),
  state_name VARCHAR(80) DEFAULT 'Gujarat',
  state_code VARCHAR(10) DEFAULT '24',
  invoice_prefix VARCHAR(20) DEFAULT 'SNX',
  credit_note_prefix VARCHAR(24) DEFAULT 'SNX-CN',
  debit_note_prefix VARCHAR(24) DEFAULT 'SNX-DN',
  financial_year VARCHAR(16) DEFAULT '2026-27',
  next_invoice_seq INTEGER DEFAULT 1,
  next_credit_seq INTEGER DEFAULT 1,
  next_debit_seq INTEGER DEFAULT 1,
  auto_generate_stage VARCHAR(40) DEFAULT 'confirmed',
  default_currency VARCHAR(10) DEFAULT 'INR',
  signatory_label VARCHAR(120) DEFAULT 'Authorised Signatory',
  terms_json JSONB DEFAULT '["All products are carefully quality-checked before dispatch.","Please verify your order details at the time of delivery.","For any order assistance, please reach out to our support team.","Thank you for shopping with us!"]'::jsonb,
  footer_note VARCHAR(200) DEFAULT 'Thank You for Shopping with us!',
  accent_color VARCHAR(20) DEFAULT '#0F2142',
  notify_settings JSONB DEFAULT '{"order_confirmed":true,"invoice_generated":true,"order_dispatched":true,"order_delivered":true,"refund_processed":true}'::jsonb,
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Seed Shiv Novelty NX invoice settings (GST defaults FALSE — toggle ON anytime in Admin)
INSERT INTO src_tenant_invoice_settings (
  business_id, business_name, tagline, registered_address, phone, email, website,
  gst_enabled, state_name, state_code, invoice_prefix, credit_note_prefix,
  financial_year, next_invoice_seq, auto_generate_stage, signatory_label, accent_color
)
SELECT
  b.id,
  'SHIV NOVELTY NX',
  'SHOP SMART. LIVE BETTER.',
  'India',
  '+91 79846 26447',
  'support@shivnoveltynx.in',
  'www.shivnoveltynx.in',
  FALSE,
  'Gujarat',
  '24',
  'SNX',
  'SNX-CN',
  '2026-27',
  1,
  'confirmed',
  'For SHIV NOVELTY NX',
  '#0F2142'
FROM src_businesses b
WHERE b.tenant_key = 'shiv_novelty_nx'
ON CONFLICT (business_id) DO NOTHING;

-- Seed Shri Ram Clothings settings entry safely (does not alter legacy invoiceGenerator)
INSERT INTO src_tenant_invoice_settings (
  business_id, business_name, tagline, phone, email, website,
  gst_enabled, state_name, state_code, invoice_prefix, financial_year, next_invoice_seq
)
SELECT
  b.id, 'Shri Ram Clothings', 'Style | Comfort | Confidence', '+91 79846 26447',
  'support@shriramclothings.in', 'www.shriramclothings.in', TRUE, 'Gujarat', '24', 'SRC', '2026-27', 1
FROM src_businesses b
WHERE b.tenant_key = 'shri_ram'
ON CONFLICT (business_id) DO NOTHING;

-- ── 3. Immutable Order Documents Registry ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_order_documents (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  doc_type VARCHAR(40) NOT NULL,
  doc_number VARCHAR(80) NOT NULL,
  version INTEGER DEFAULT 1,
  verification_token VARCHAR(96) UNIQUE NOT NULL,
  barcode_value VARCHAR(120) NOT NULL,
  qr_url TEXT,
  status VARCHAR(24) DEFAULT 'valid' CHECK (status IN ('valid','cancelled','superseded')),
  subtotal NUMERIC(12,2) DEFAULT 0,
  discount_amount NUMERIC(12,2) DEFAULT 0,
  shipping_charge NUMERIC(12,2) DEFAULT 0,
  taxable_amount NUMERIC(12,2) DEFAULT 0,
  tax_amount NUMERIC(12,2) DEFAULT 0,
  grand_total NUMERIC(12,2) DEFAULT 0,
  gst_enabled BOOLEAN DEFAULT FALSE,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  generated_at TIMESTAMP DEFAULT NOW(),
  cancelled_at TIMESTAMP,
  cancelled_reason TEXT,
  UNIQUE (business_id, doc_type, doc_number)
);
CREATE INDEX IF NOT EXISTS idx_order_docs_biz_order ON src_order_documents(business_id, order_id);
CREATE INDEX IF NOT EXISTS idx_order_docs_number ON src_order_documents(business_id, doc_number);
CREATE INDEX IF NOT EXISTS idx_order_docs_barcode ON src_order_documents(barcode_value);
CREATE INDEX IF NOT EXISTS idx_order_docs_token ON src_order_documents(verification_token);

-- ── 4. Order Fulfilment Stage History ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_order_stage_history (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  from_stage VARCHAR(40),
  to_stage VARCHAR(40) NOT NULL,
  note TEXT,
  actor_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_stage_hist_order ON src_order_stage_history(order_id, created_at DESC);

-- ── 5. Returns, Inspections & Refund Requests ─────────────────────────────────
CREATE TABLE IF NOT EXISTS src_order_returns (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES src_orders(id) ON DELETE CASCADE,
  return_number VARCHAR(64) NOT NULL,
  request_type VARCHAR(24) DEFAULT 'return' CHECK (request_type IN ('return','refund','replacement','exchange')),
  reason TEXT NOT NULL,
  inspection_notes TEXT,
  status VARCHAR(30) DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','received','inspected','refund_processed','replacement_created','closed')),
  refund_amount NUMERIC(12,2) DEFAULT 0,
  is_partial BOOLEAN DEFAULT FALSE,
  refund_reference VARCHAR(120),
  credit_note_doc_id INTEGER REFERENCES src_order_documents(id) ON DELETE SET NULL,
  handled_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (business_id, return_number)
);
CREATE INDEX IF NOT EXISTS idx_order_returns_biz ON src_order_returns(business_id, status);

-- ── 6. Document & Fulfilment Audit Logs ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_doc_audit_logs (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  order_id INTEGER REFERENCES src_orders(id) ON DELETE SET NULL,
  document_id INTEGER REFERENCES src_order_documents(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  actor_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  details TEXT,
  ip_address VARCHAR(80),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_audit_biz ON src_doc_audit_logs(business_id, created_at DESC);

COMMIT;

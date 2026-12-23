-- =============================================================================
-- EMPLOYEE PRIVILEGE PROGRAM (FLAT 20% CENTRALIZED EMPLOYEE DISCOUNT)
-- Reuses centralized src_users, src_id_cards, src_orders, src_erp_sales
-- =============================================================================

-- 1. Extend central src_users with individual employee benefit controls
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS employee_privilege_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS employee_privilege_suspended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS employee_privilege_discount_override NUMERIC(5,2);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS employee_privilege_notes TEXT;

-- 2. Centralized Admin Control Settings (singleton id=1)
CREATE TABLE IF NOT EXISTS src_employee_privilege_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  allow_stacking_with_coupons BOOLEAN NOT NULL DEFAULT FALSE,
  allow_stacking_with_sale_items BOOLEAN NOT NULL DEFAULT TRUE,
  eligible_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  excluded_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  excluded_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  eligible_platforms JSONB NOT NULL DEFAULT '["website","website_pos"]'::jsonb,
  max_monthly_discount_amount NUMERIC(12,2),
  max_orders_per_day INTEGER NOT NULL DEFAULT 5,
  require_cashier_identity_confirmation BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_employee_privilege_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 3. Order & POS Sale discount attribution columns
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS employee_benefit_user_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS employee_benefit_card_id INTEGER REFERENCES src_id_cards(id) ON DELETE SET NULL;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS employee_benefit_code VARCHAR(40);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS employee_discount_percent NUMERIC(5,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS employee_discount_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS discount_type VARCHAR(40);

ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS employee_benefit_user_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS employee_benefit_card_id INTEGER REFERENCES src_id_cards(id) ON DELETE SET NULL;
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS employee_benefit_code VARCHAR(40);
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS employee_discount_percent NUMERIC(5,2) DEFAULT 0;
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS employee_discount_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS discount_type VARCHAR(40);

-- 4. Centralized Employee Discount Transactions History
CREATE TABLE IF NOT EXISTS src_employee_benefit_transactions (
  id SERIAL PRIMARY KEY,
  transaction_ref VARCHAR(48) UNIQUE NOT NULL,
  employee_id INTEGER REFERENCES src_users(id) ON DELETE CASCADE NOT NULL,
  employee_code VARCHAR(40),
  employee_name VARCHAR(150),
  card_id INTEGER REFERENCES src_id_cards(id) ON DELETE SET NULL,
  card_number VARCHAR(40),
  order_id INTEGER REFERENCES src_orders(id) ON DELETE SET NULL,
  pos_sale_id INTEGER REFERENCES src_erp_sales(id) ON DELETE SET NULL,
  order_ref VARCHAR(80),
  purchase_channel VARCHAR(30) NOT NULL CHECK (purchase_channel IN ('website', 'website_pos')),
  product_subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  eligible_subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  final_payable_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  verification_method VARCHAR(30) NOT NULL DEFAULT 'account_login' CHECK (verification_method IN ('account_login', 'qr', 'barcode', 'manual')),
  verified_by_cashier_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  verified_by_cashier_name VARCHAR(120),
  payment_status VARCHAR(30) NOT NULL DEFAULT 'pending',
  status VARCHAR(30) NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'cancelled', 'refunded', 'partially_refunded')),
  refunded_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  refunded_discount_reversed NUMERIC(12,2) NOT NULL DEFAULT 0,
  ip_address VARCHAR(64),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_benefit_order
  ON src_employee_benefit_transactions(order_id)
  WHERE order_id IS NOT NULL AND status <> 'cancelled';

CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_benefit_pos_sale
  ON src_employee_benefit_transactions(pos_sale_id)
  WHERE pos_sale_id IS NOT NULL AND status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_emp_benefit_tx_emp ON src_employee_benefit_transactions(employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emp_benefit_tx_channel ON src_employee_benefit_transactions(purchase_channel, created_at DESC);

-- 5. Fraud, Security & Compliance Audit Trail
CREATE TABLE IF NOT EXISTS src_employee_benefit_audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120),
  employee_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'security_alert')),
  channel VARCHAR(30),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_benefit_audit_time ON src_employee_benefit_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emp_benefit_audit_sev ON src_employee_benefit_audit_logs(severity);

-- 6. Granular Permissions
INSERT INTO src_permissions (name, description)
VALUES
  ('employee_benefits.manage', 'Manage employee privilege program settings, exclusions and overrides'),
  ('employee_benefits.verify_pos', 'Verify employee IDs and apply employee discounts at Website Billing POS'),
  ('employee_benefits.view_reports', 'View employee discount transaction history and savings analytics')
ON CONFLICT (name) DO NOTHING;

INSERT INTO src_role_permissions (role, permission_id)
SELECT r.role, p.id
FROM (VALUES
  ('business_owner', 'employee_benefits.manage'),
  ('business_owner', 'employee_benefits.verify_pos'),
  ('business_owner', 'employee_benefits.view_reports'),
  ('store_admin', 'employee_benefits.manage'),
  ('store_admin', 'employee_benefits.verify_pos'),
  ('store_admin', 'employee_benefits.view_reports'),
  ('store_manager', 'employee_benefits.verify_pos'),
  ('store_manager', 'employee_benefits.view_reports'),
  ('cashier', 'employee_benefits.verify_pos'),
  ('accountant', 'employee_benefits.view_reports')
) AS r(role, perm_name)
JOIN src_permissions p ON p.name = r.perm_name
ON CONFLICT DO NOTHING;

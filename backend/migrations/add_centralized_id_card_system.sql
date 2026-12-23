-- =============================================================================
-- CENTRALIZED ID CARD MANAGEMENT & VERIFICATION SYSTEM MIGRATION
-- Extends existing src_users employee store (zero duplicate employee records)
-- =============================================================================

-- 1. Extend existing src_users with HR & ID Card fields
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS gender VARCHAR(20);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS blood_group VARCHAR(10);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS residential_address TEXT;
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS company_name VARCHAR(200) DEFAULT 'SHRI RAM CLOTHINGS';
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS department VARCHAR(120);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS designation VARCHAR(120);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS branch_name VARCHAR(150);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS joining_date DATE;
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS employee_category VARCHAR(80);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS reporting_manager_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL;
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS employment_status VARCHAR(30) DEFAULT 'active';
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(100);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS id_photo_url TEXT;

CREATE INDEX IF NOT EXISTS idx_src_users_employee_code ON src_users(UPPER(employee_code)) WHERE employee_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_src_users_phone ON src_users(phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_src_users_employment_status ON src_users(employment_status);

-- 2. Configuration & Mandatory Field Settings
CREATE TABLE IF NOT EXISTS src_id_card_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE,
  mandatory_fields JSONB NOT NULL DEFAULT '["name","employee_code","phone","email","department","designation"]'::jsonb,
  card_number_prefix VARCHAR(20) NOT NULL DEFAULT 'SRCL',
  employee_code_prefix VARCHAR(20) NOT NULL DEFAULT 'EMP',
  default_validity_months INTEGER NOT NULL DEFAULT 24,
  default_company_name VARCHAR(200) NOT NULL DEFAULT 'SHRI RAM CLOTHINGS',
  default_website_url VARCHAR(200) NOT NULL DEFAULT 'www.shriramclothings.in',
  default_tagline VARCHAR(200) NOT NULL DEFAULT 'Fashion • Style • Trust',
  default_back_policy TEXT NOT NULL DEFAULT E'This card is valid only for Shri Ram Clothings.\nMisuse of this card is punishable under company policy.\nPlease return this card if found.',
  default_signature_url TEXT,
  default_logo_url TEXT NOT NULL DEFAULT '/logo-dark.png',
  require_approval BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_id_card_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 3. ID Card Categories (System + Custom)
CREATE TABLE IF NOT EXISTS src_id_card_categories (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  code_prefix VARCHAR(20) NOT NULL DEFAULT 'SRCL',
  badge_color VARCHAR(20) NOT NULL DEFAULT '#112239',
  accent_color VARCHAR(20) NOT NULL DEFAULT '#E6D5BE',
  description TEXT,
  default_validity_months INTEGER NOT NULL DEFAULT 24,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_id_card_categories (slug, name, code_prefix, badge_color, accent_color, description, default_validity_months, is_system)
VALUES
  ('employee-id', 'Employee ID', 'SRCL', '#112239', '#E6D5BE', 'Standard permanent or full-time staff identification card.', 24, TRUE),
  ('manager-id', 'Manager ID', 'MGR', '#1E3A5F', '#C9A96E', 'Store, floor, and department manager identification.', 24, TRUE),
  ('administrator-id', 'Administrator ID', 'ADM', '#0F172A', '#D4AF37', 'Executive & system administrator identification.', 36, TRUE),
  ('store-staff-id', 'Store Staff ID', 'STR', '#112239', '#E6D5BE', 'Retail showroom, billing cashier, and customer executive staff.', 24, TRUE),
  ('warehouse-staff-id', 'Warehouse Staff ID', 'WHS', '#1E293B', '#F59E0B', 'Logistics, picking, packing, and dispatch warehouse personnel.', 24, TRUE),
  ('security-id', 'Security ID', 'SEC', '#7F1D1D', '#FDE68A', 'Premises security & gate verification officer.', 12, TRUE),
  ('visitor-id', 'Visitor ID', 'VIS', '#374151', '#D1D5DB', 'Temporary authorized facility or office visitor pass.', 1, TRUE),
  ('contractor-id', 'Contractor ID', 'CNT', '#4C1D95', '#DDD6FE', 'Third-party vendor, tailoring contractor, or service partner.', 6, TRUE)
ON CONFLICT (slug) DO NOTHING;

-- 4. CR80 Dual-Side Drag & Drop Templates
CREATE TABLE IF NOT EXISTS src_id_card_templates (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  category_id INTEGER REFERENCES src_id_card_categories(id) ON DELETE SET NULL,
  orientation VARCHAR(20) NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait', 'landscape')),
  width_mm NUMERIC(6,2) NOT NULL DEFAULT 53.98,
  height_mm NUMERIC(6,2) NOT NULL DEFAULT 85.60,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  logo_url TEXT DEFAULT '/logo-dark.png',
  signature_url TEXT,
  front_background_url TEXT,
  back_background_url TEXT,
  design_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Seed flagship Portrait CR80 template (53.98 x 85.60 mm) + Landscape CR80 template (85.60 x 53.98 mm)
INSERT INTO src_id_card_templates (name, orientation, width_mm, height_mm, is_default, logo_url, design_json)
SELECT
  'Shri Ram Clothings — Executive Portrait (CR80)',
  'portrait',
  53.98,
  85.60,
  TRUE,
  '/logo-dark.png',
  '{
    "theme": {
      "primary": "#112239",
      "secondary": "#1D3557",
      "cream": "#E6D5BE",
      "gold": "#C9A96E",
      "surface": "#FCFBF8",
      "textDark": "#111827",
      "textMuted": "#475569"
    },
    "typography": {
      "fontFamily": "Helvetica",
      "nameSize": 13,
      "designationSize": 8.5,
      "metaSize": 7
    },
    "front": {
      "showLogo": true,
      "brandTitle": "Shri Ram Clothings",
      "tagline": "Fashion • Style • Trust",
      "websiteFooter": "www.shriramclothings.in",
      "signatureLabel": "Authorized Signatory",
      "showQr": true,
      "showSignature": true,
      "elements": {
        "logo": { "x": 7, "y": 5, "w": 22, "h": 11, "visible": true },
        "brandHeader": { "x": 31, "y": 5.5, "w": 63, "h": 11, "visible": true },
        "photo": { "x": 29, "y": 19, "w": 42, "h": 27, "visible": true },
        "fullName": { "x": 6, "y": 48, "w": 88, "h": 6, "visible": true },
        "designation": { "x": 6, "y": 54, "w": 88, "h": 4.5, "visible": true },
        "detailsBlock": { "x": 7, "y": 61, "w": 55, "h": 20, "visible": true },
        "datesBlock": { "x": 7, "y": 82, "w": 52, "h": 8, "visible": true },
        "qrCode": { "x": 66, "y": 60, "w": 27, "h": 18, "visible": true },
        "signature": { "x": 64, "y": 80, "w": 30, "h": 10, "visible": true }
      }
    },
    "back": {
      "headerTitle": "EMPLOYEE ID CARD",
      "aboutBadge": "About Me",
      "aboutHeadline": "Building a better tomorrow together.",
      "policyBullets": [
        "This card is valid only for Shri Ram Clothings.",
        "Misuse of this card is punishable under company policy.",
        "Please return this card if found."
      ],
      "showBarcode": true,
      "showWatermarkLogo": true,
      "footerSlogan": "Together We Grow",
      "showEmergencyContact": false,
      "showBloodGroup": false,
      "elements": {
        "headerTitle": { "x": 8, "y": 5, "w": 75, "h": 8, "visible": true },
        "aboutBadge": { "x": 8, "y": 29, "w": 34, "h": 5.5, "visible": true },
        "aboutHeadline": { "x": 8, "y": 36.5, "w": 84, "h": 5, "visible": true },
        "policyBullets": { "x": 8, "y": 44, "w": 84, "h": 20, "visible": true },
        "barcode": { "x": 10, "y": 68, "w": 80, "h": 15, "visible": true },
        "footerSlogan": { "x": 15, "y": 89, "w": 70, "h": 6, "visible": true }
      }
    }
  }'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM src_id_card_templates WHERE orientation = 'portrait');

INSERT INTO src_id_card_templates (name, orientation, width_mm, height_mm, is_default, logo_url, design_json)
SELECT
  'Shri Ram Clothings — Corporate Landscape (CR80)',
  'landscape',
  85.60,
  53.98,
  FALSE,
  '/logo-dark.png',
  '{
    "theme": {
      "primary": "#112239",
      "secondary": "#1D3557",
      "cream": "#E6D5BE",
      "gold": "#C9A96E",
      "surface": "#FCFBF8",
      "textDark": "#111827",
      "textMuted": "#475569"
    },
    "typography": {
      "fontFamily": "Helvetica",
      "nameSize": 13,
      "designationSize": 8.5,
      "metaSize": 7
    },
    "front": {
      "showLogo": true,
      "brandTitle": "Shri Ram Clothings",
      "tagline": "Fashion • Style • Trust",
      "websiteFooter": "www.shriramclothings.in",
      "signatureLabel": "Authorized Signatory",
      "showQr": true,
      "showSignature": true,
      "elements": {
        "logo": { "x": 4, "y": 5, "w": 14, "h": 18, "visible": true },
        "brandHeader": { "x": 20, "y": 5, "w": 55, "h": 18, "visible": true },
        "photo": { "x": 4, "y": 27, "w": 24, "h": 44, "visible": true },
        "fullName": { "x": 31, "y": 27, "w": 42, "h": 10, "visible": true },
        "designation": { "x": 31, "y": 37, "w": 42, "h": 7, "visible": true },
        "detailsBlock": { "x": 31, "y": 46, "w": 42, "h": 34, "visible": true },
        "datesBlock": { "x": 31, "y": 81, "w": 42, "h": 10, "visible": true },
        "qrCode": { "x": 75, "y": 27, "w": 21, "h": 34, "visible": true },
        "signature": { "x": 74, "y": 66, "w": 22, "h": 18, "visible": true }
      }
    },
    "back": {
      "headerTitle": "EMPLOYEE ID CARD",
      "aboutBadge": "Notice & Policy",
      "aboutHeadline": "Authorized Personnel Identification",
      "policyBullets": [
        "This card is valid only for Shri Ram Clothings.",
        "Misuse of this card is punishable under company policy.",
        "Please return this card if found."
      ],
      "showBarcode": true,
      "showWatermarkLogo": true,
      "footerSlogan": "Together We Grow",
      "showEmergencyContact": true,
      "showBloodGroup": true,
      "elements": {
        "headerTitle": { "x": 5, "y": 6, "w": 60, "h": 12, "visible": true },
        "aboutBadge": { "x": 5, "y": 24, "w": 26, "h": 8, "visible": true },
        "aboutHeadline": { "x": 5, "y": 34, "w": 55, "h": 7, "visible": true },
        "policyBullets": { "x": 5, "y": 44, "w": 55, "h": 30, "visible": true },
        "barcode": { "x": 63, "y": 44, "w": 32, "h": 28, "visible": true },
        "footerSlogan": { "x": 30, "y": 86, "w": 40, "h": 8, "visible": true }
      }
    }
  }'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM src_id_card_templates WHERE orientation = 'landscape');

-- 5. Centralized ID Cards Table
CREATE TABLE IF NOT EXISTS src_id_cards (
  id SERIAL PRIMARY KEY,
  card_number VARCHAR(40) UNIQUE NOT NULL,
  employee_id INTEGER REFERENCES src_users(id) ON DELETE CASCADE NOT NULL,
  category_id INTEGER REFERENCES src_id_card_categories(id) ON DELETE SET NULL,
  template_id INTEGER REFERENCES src_id_card_templates(id) ON DELETE SET NULL,
  business_id INTEGER REFERENCES src_businesses(id) ON DELETE SET NULL,
  store_id INTEGER REFERENCES src_stores(id) ON DELETE SET NULL,
  warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
  qr_token VARCHAR(96) UNIQUE NOT NULL,
  qr_url TEXT NOT NULL,
  barcode_value VARCHAR(60) UNIQUE NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (
    status IN ('draft', 'pending_approval', 'active', 'suspended', 'expired', 'revoked', 'replaced')
  ),
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  source_channel VARCHAR(30) NOT NULL DEFAULT 'website_admin',
  replaces_card_id INTEGER REFERENCES src_id_cards(id) ON DELETE SET NULL,
  replaced_by_card_id INTEGER REFERENCES src_id_cards(id) ON DELETE SET NULL,
  status_reason TEXT,
  approved_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMP,
  revoked_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMP,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  print_count INTEGER NOT NULL DEFAULT 0,
  last_printed_at TIMESTAMP,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_src_id_cards_employee_id ON src_id_cards(employee_id);
CREATE INDEX IF NOT EXISTS idx_src_id_cards_status ON src_id_cards(status);
CREATE INDEX IF NOT EXISTS idx_src_id_cards_qr_token ON src_id_cards(qr_token);
CREATE INDEX IF NOT EXISTS idx_src_id_cards_barcode ON src_id_cards(UPPER(barcode_value));
CREATE INDEX IF NOT EXISTS idx_src_id_cards_card_num ON src_id_cards(UPPER(card_number));

-- 6. ID Card Verification Logs (synced across Android, Web POS, Public/Admin Website)
CREATE TABLE IF NOT EXISTS src_id_card_verification_logs (
  id SERIAL PRIMARY KEY,
  verification_ref VARCHAR(40) UNIQUE NOT NULL,
  card_id INTEGER REFERENCES src_id_cards(id) ON DELETE SET NULL,
  employee_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  scanned_code VARCHAR(255) NOT NULL,
  scan_method VARCHAR(30) NOT NULL DEFAULT 'qr' CHECK (scan_method IN ('qr', 'barcode', 'manual', 'web_link')),
  source_platform VARCHAR(30) NOT NULL DEFAULT 'android_app',
  verification_result VARCHAR(30) NOT NULL,
  indicator_color VARCHAR(16) NOT NULL DEFAULT 'RED' CHECK (indicator_color IN ('GREEN', 'ORANGE', 'RED')),
  verified_by_user_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  verified_by_name VARCHAR(120),
  ip_address VARCHAR(64),
  user_agent TEXT,
  device_info TEXT,
  verified_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_src_id_verify_logs_card ON src_id_card_verification_logs(card_id);
CREATE INDEX IF NOT EXISTS idx_src_id_verify_logs_time ON src_id_card_verification_logs(verified_at DESC);
CREATE INDEX IF NOT EXISTS idx_src_id_verify_logs_result ON src_id_card_verification_logs(verification_result);

-- 7. ID Card Management Audit Logs
CREATE TABLE IF NOT EXISTS src_id_card_audit_logs (
  id SERIAL PRIMARY KEY,
  entity_type VARCHAR(40) NOT NULL,
  entity_id INTEGER,
  action VARCHAR(80) NOT NULL,
  actor_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120),
  source_platform VARCHAR(30) NOT NULL DEFAULT 'website_admin',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_src_id_audit_time ON src_id_card_audit_logs(created_at DESC);

-- 8. Granular Permissions Seed (safe ON CONFLICT)
INSERT INTO src_permissions (name, description)
VALUES
  ('id_cards.view', 'View employees & ID cards across Website Admin, POS and Android'),
  ('id_cards.manage_employees', 'Register and edit employees with duplicate prevention'),
  ('id_cards.generate', 'Generate, renew, preview, download and print ID cards'),
  ('id_cards.design_templates', 'Create and edit CR80 ID card designer templates and categories'),
  ('id_cards.approve_revoke', 'Approve, suspend, revoke and replace employee ID cards'),
  ('id_cards.verify', 'Scan and verify ID cards via QR code or barcode'),
  ('id_cards.view_sensitive', 'View restricted personal employee fields (DOB, address, blood group, emergency)'),
  ('id_cards.view_reports', 'View ID card analytics and export PDF/Excel verification reports'),
  ('id_cards.view_audit', 'View immutable ID card lifecycle audit trail')
ON CONFLICT (name) DO NOTHING;

-- Assign default ID card permissions to management & staff roles
INSERT INTO src_role_permissions (role, permission_id)
SELECT r.role, p.id
FROM (VALUES
  ('business_owner', 'id_cards.view'),
  ('business_owner', 'id_cards.manage_employees'),
  ('business_owner', 'id_cards.generate'),
  ('business_owner', 'id_cards.design_templates'),
  ('business_owner', 'id_cards.approve_revoke'),
  ('business_owner', 'id_cards.verify'),
  ('business_owner', 'id_cards.view_sensitive'),
  ('business_owner', 'id_cards.view_reports'),
  ('business_owner', 'id_cards.view_audit'),
  ('store_admin', 'id_cards.view'),
  ('store_admin', 'id_cards.manage_employees'),
  ('store_admin', 'id_cards.generate'),
  ('store_admin', 'id_cards.approve_revoke'),
  ('store_admin', 'id_cards.verify'),
  ('store_admin', 'id_cards.view_sensitive'),
  ('store_admin', 'id_cards.view_reports'),
  ('store_manager', 'id_cards.view'),
  ('store_manager', 'id_cards.manage_employees'),
  ('store_manager', 'id_cards.generate'),
  ('store_manager', 'id_cards.verify'),
  ('store_manager', 'id_cards.view_reports'),
  ('cashier', 'id_cards.view'),
  ('cashier', 'id_cards.manage_employees'),
  ('cashier', 'id_cards.generate'),
  ('cashier', 'id_cards.verify'),
  ('warehouse_manager', 'id_cards.view'),
  ('warehouse_manager', 'id_cards.verify'),
  ('accountant', 'id_cards.view'),
  ('accountant', 'id_cards.view_reports'),
  ('employee', 'id_cards.verify')
) AS r(role, perm_name)
JOIN src_permissions p ON p.name = r.perm_name
ON CONFLICT DO NOTHING;

-- =============================================================================
-- ensure_fashion_tables_all_dbs.sql
-- Idempotent: safe to run multiple times on any database.
-- Ensures all new-feature tables exist regardless of which DB is active.
-- =============================================================================

-- ── 1. Product Fashion & Colour Attributes ────────────────────────────────────
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS primary_colour VARCHAR(60);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS secondary_colour VARCHAR(60);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS colour_family VARCHAR(60);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS hex_colour VARCHAR(20);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS rgb_value JSONB;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS hsl_value JSONB;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS colour_temperature VARCHAR(20);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS pattern VARCHAR(60);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS fabric VARCHAR(80);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS style VARCHAR(60);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS occasion VARCHAR(60);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS available_colours JSONB DEFAULT '[]'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS gender VARCHAR(20);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS fit_type VARCHAR(50);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS size_system VARCHAR(50) DEFAULT 'standard';
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS size_guide JSONB;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS effective_price NUMERIC(10,2);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS weight_grams INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_colour_family ON src_products(colour_family);
CREATE INDEX IF NOT EXISTS idx_products_style_occasion ON src_products(style, occasion);
CREATE INDEX IF NOT EXISTS idx_products_gender ON src_products(gender);
CREATE INDEX IF NOT EXISTS idx_products_updated_at ON src_products(updated_at DESC);

-- ── 2. Homepage Visual Builder ─────────────────────────────────────────────────
ALTER TABLE src_homepage_sections ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'published';
ALTER TABLE src_homepage_sections ADD COLUMN IF NOT EXISTS draft_payload JSONB;
ALTER TABLE src_homepage_sections ADD COLUMN IF NOT EXISTS is_draft_deleted BOOLEAN DEFAULT FALSE;
ALTER TABLE src_homepage_sections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

ALTER TABLE src_banners ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE src_banners ADD COLUMN IF NOT EXISTS aspect_ratio VARCHAR(24) DEFAULT '16:6.5';
ALTER TABLE src_banners ADD COLUMN IF NOT EXISTS focal_point VARCHAR(40) DEFAULT '50% 50%';
ALTER TABLE src_banners ADD COLUMN IF NOT EXISTS style_config JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_banners ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'published';

CREATE TABLE IF NOT EXISTS src_homepage_draft_state (
  id SERIAL PRIMARY KEY,
  business_id INTEGER DEFAULT 1 UNIQUE,
  sections_draft JSONB DEFAULT '[]'::jsonb,
  banners_draft  JSONB DEFAULT '[]'::jsonb,
  has_unpublished_changes BOOLEAN DEFAULT FALSE,
  updated_by INTEGER,
  updated_at TIMESTAMP DEFAULT NOW(),
  published_at TIMESTAMP
);

-- ── 3. Recommendation Config ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_recommendation_config (
  id SERIAL PRIMARY KEY,
  business_id INTEGER DEFAULT 1 UNIQUE,
  weight_colour NUMERIC(5,2) DEFAULT 35,
  weight_category NUMERIC(5,2) DEFAULT 25,
  weight_style NUMERIC(5,2) DEFAULT 15,
  weight_occasion NUMERIC(5,2) DEFAULT 10,
  weight_pattern NUMERIC(5,2) DEFAULT 5,
  weight_preference NUMERIC(5,2) DEFAULT 10,
  max_sections_pdp INTEGER DEFAULT 7,
  items_per_section INTEGER DEFAULT 8,
  enable_complete_look BOOLEAN DEFAULT TRUE,
  enable_fbt BOOLEAN DEFAULT TRUE,
  enable_similar BOOLEAN DEFAULT TRUE,
  enable_recommended BOOLEAN DEFAULT TRUE,
  enable_other_categories BOOLEAN DEFAULT TRUE,
  enable_trending BOOLEAN DEFAULT TRUE,
  enable_recently_viewed BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_recommendation_config (business_id)
VALUES (1)
ON CONFLICT (business_id) DO NOTHING;

-- ── 4. Manual Product Relationships ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_product_relationships (
  id SERIAL PRIMARY KEY,
  source_product_id INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  target_product_id INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  relationship_type VARCHAR(40) NOT NULL DEFAULT 'complementary',
  priority INTEGER DEFAULT 100,
  notes TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_by INTEGER,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(source_product_id, target_product_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS idx_prod_rel_source ON src_product_relationships(source_product_id, relationship_type);

-- ── 5. Outfit Combos & Discount Rules ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_outfit_combos (
  id SERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(160),
  occasion VARCHAR(60) DEFAULT 'Casual',
  style VARCHAR(60) DEFAULT 'Smart Casual',
  primary_product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
  description TEXT,
  discount_type VARCHAR(20) DEFAULT 'percent',
  discount_value NUMERIC(10,2) DEFAULT 10,
  is_auto_generated BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  priority INTEGER DEFAULT 10,
  created_by INTEGER,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_outfit_combo_items (
  id SERIAL PRIMARY KEY,
  combo_id INTEGER NOT NULL REFERENCES src_outfit_combos(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  role_label VARCHAR(40) DEFAULT 'Piece',
  sort_order INTEGER DEFAULT 0,
  is_required BOOLEAN DEFAULT FALSE,
  UNIQUE(combo_id, product_id)
);

CREATE TABLE IF NOT EXISTS src_combo_discounts (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  min_items INTEGER NOT NULL DEFAULT 2,
  discount_type VARCHAR(20) NOT NULL DEFAULT 'percent',
  discount_value NUMERIC(10,2) NOT NULL DEFAULT 5,
  applicable_occasions JSONB DEFAULT '[]'::jsonb,
  is_active BOOLEAN DEFAULT TRUE,
  priority INTEGER DEFAULT 10,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_combo_discounts (name, min_items, discount_type, discount_value, applicable_occasions, priority)
SELECT 'Duo Style Savings (2+ Items)', 2, 'percent', 5, '[]'::jsonb, 10
WHERE NOT EXISTS (SELECT 1 FROM src_combo_discounts WHERE min_items = 2);

INSERT INTO src_combo_discounts (name, min_items, discount_type, discount_value, applicable_occasions, priority)
SELECT 'Complete Look Savings (3+ Items)', 3, 'percent', 10, '[]'::jsonb, 20
WHERE NOT EXISTS (SELECT 1 FROM src_combo_discounts WHERE min_items = 3);

-- ── 6. Customer Activity History ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_customer_activity (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES src_users(id) ON DELETE CASCADE,
  session_id VARCHAR(120),
  event_type VARCHAR(40) NOT NULL,
  product_id INTEGER REFERENCES src_products(id) ON DELETE CASCADE,
  category_id INTEGER,
  colour_family VARCHAR(60),
  price NUMERIC(10,2),
  search_query VARCHAR(200),
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cust_act_user    ON src_customer_activity(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cust_act_session ON src_customer_activity(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cust_act_product ON src_customer_activity(product_id);

-- ── 7. Recommendation Analytics Events ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_recommendation_events (
  id SERIAL PRIMARY KEY,
  event_type VARCHAR(50) NOT NULL,
  source_product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
  target_product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
  combo_id INTEGER REFERENCES src_outfit_combos(id) ON DELETE SET NULL,
  section_key VARCHAR(60),
  colour_pair VARCHAR(120),
  user_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  session_id VARCHAR(120),
  revenue_amount NUMERIC(12,2) DEFAULT 0,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rec_events_type    ON src_recommendation_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rec_events_section ON src_recommendation_events(section_key, event_type);
CREATE INDEX IF NOT EXISTS idx_rec_events_colour  ON src_recommendation_events(colour_pair);

-- ── 8. Cart & Order Combo Integration ─────────────────────────────────────────
ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS selected_colour VARCHAR(60);
ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS combo_group_id VARCHAR(80);
ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS combo_discount_percent NUMERIC(5,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS combo_discount_amount NUMERIC(10,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS combo_group_ids JSONB DEFAULT '[]'::jsonb;

-- ── 9. Size Management ────────────────────────────────────────────────────────
ALTER TABLE src_product_variants DROP CONSTRAINT IF EXISTS src_product_variants_size_check;
ALTER TABLE src_product_variants ALTER COLUMN size TYPE VARCHAR(40);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS sku VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS barcode VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS weight_grams INTEGER DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'src_product_variants'
      AND constraint_name = 'src_product_variants_size_nonempty'
  ) THEN
    ALTER TABLE src_product_variants
      ADD CONSTRAINT src_product_variants_size_nonempty CHECK (char_length(trim(size)) > 0);
  END IF;
END$$;

-- ── 10. Payment status constraint fix ─────────────────────────────────────────
-- Covers all known payment statuses used across the codebase
ALTER TABLE src_orders DROP CONSTRAINT IF EXISTS src_orders_payment_status_check;
ALTER TABLE src_orders ADD CONSTRAINT src_orders_payment_status_check
  CHECK (payment_status IN ('pending','paid','unpaid','failed','refunded','cod_pending','cod_confirmed'));

-- ── 11. Order additional fields ────────────────────────────────────────────────
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS is_cod BOOLEAN DEFAULT FALSE;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS is_ai_assisted BOOLEAN DEFAULT FALSE;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS tracking_token VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_orders_tracking_token ON src_orders(tracking_token) WHERE tracking_token IS NOT NULL;

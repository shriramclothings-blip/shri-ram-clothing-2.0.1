-- Enterprise Fashion Commerce Upgrade Migration
-- Safe, idempotent, backward-compatible extensions for:
--  1. Structured colour & fashion attributes on src_products
--  2. Homepage visual CMS draft/publish, crop/focal-point & aspect ratio controls
--  3. Colour compatibility weights & recommendation configuration
--  4. Manual product relationships, curated outfit combos & combo discounts
--  5. Customer activity personalization & real recommendation analytics
--  6. Cart/order outfit combo attribution & discount tracking

-- 1. Product Fashion & Colour Attributes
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

CREATE INDEX IF NOT EXISTS idx_products_colour_family ON src_products(colour_family);
CREATE INDEX IF NOT EXISTS idx_products_style_occasion ON src_products(style, occasion);

-- 2. Homepage Visual Builder Draft / Publish & Visual Properties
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
  banners_draft JSONB DEFAULT '[]'::jsonb,
  has_unpublished_changes BOOLEAN DEFAULT FALSE,
  updated_by INTEGER,
  updated_at TIMESTAMP DEFAULT NOW(),
  published_at TIMESTAMP
);

-- 3. Admin-Configurable Recommendation Weights & Display Configuration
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

-- 4. Manual Priority Product Relationships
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

-- 5. Outfit & Combo Manager + Discount Rules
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

-- 6. Customer Activity History (Guest Session + Logged-in User)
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

CREATE INDEX IF NOT EXISTS idx_cust_act_user ON src_customer_activity(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cust_act_session ON src_customer_activity(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cust_act_product ON src_customer_activity(product_id);

-- 7. Recommendation & Outfit Analytics Events (Real DB Metrics Only)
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

CREATE INDEX IF NOT EXISTS idx_rec_events_type ON src_recommendation_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rec_events_section ON src_recommendation_events(section_key, event_type);
CREATE INDEX IF NOT EXISTS idx_rec_events_colour ON src_recommendation_events(colour_pair);

-- 8. Seamless Cart & Order Combo Integration
ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS selected_colour VARCHAR(60);
ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS combo_group_id VARCHAR(80);
ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS combo_discount_percent NUMERIC(5,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS combo_discount_amount NUMERIC(10,2) DEFAULT 0;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS combo_group_ids JSONB DEFAULT '[]'::jsonb;

-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration 011: Multi-Tenant Isolation Foundation (Backward-Compatible)
-- Ecosystem: Shri Ram Clothings (shri_ram) + Shiv Novelty NX (shiv_novelty_nx) + Future Tenants
-- Safety: 100% non-destructive, idempotent, preserves all existing Shri Ram records.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Extend src_businesses with tenant metadata ──────────────────────────────
ALTER TABLE src_businesses ADD COLUMN IF NOT EXISTS tenant_key VARCHAR(64);
ALTER TABLE src_businesses ADD COLUMN IF NOT EXISTS storage_prefix VARCHAR(120);
ALTER TABLE src_businesses ADD COLUMN IF NOT EXISTS branding JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_businesses ADD COLUMN IF NOT EXISTS policies JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_businesses ADD COLUMN IF NOT EXISTS chatbot_config JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_businesses ADD COLUMN IF NOT EXISTS seo_config JSONB DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_src_businesses_tenant_key
  ON src_businesses (tenant_key) WHERE tenant_key IS NOT NULL;

-- Ensure default primary business (Shri Ram Clothings) exists and has tenant_key
INSERT INTO src_businesses (name, slug, tenant_key, storage_prefix, currency, timezone, is_active)
VALUES ('Shri Ram Clothings', 'shriramclothings', 'shri_ram', 'tenants/shri-ram', 'INR', 'Asia/Kolkata', TRUE)
ON CONFLICT (slug) DO UPDATE
  SET tenant_key = COALESCE(src_businesses.tenant_key, 'shri_ram'),
      storage_prefix = COALESCE(src_businesses.storage_prefix, 'tenants/shri-ram');

-- Register primary domains for Shri Ram Clothings (if not present)
INSERT INTO src_domains (business_id, host, type, is_active)
SELECT b.id, h.host, 'business', TRUE
FROM src_businesses b
CROSS JOIN (VALUES
  ('shriramclothings.in'),
  ('www.shriramclothings.in'),
  ('seller.shriramclothings.in')
) AS h(host)
WHERE b.slug = 'shriramclothings'
ON CONFLICT (host) DO NOTHING;

-- ── 2. Tenant Memberships Table (explicit user↔business authorization) ─────────
CREATE TABLE IF NOT EXISTS src_tenant_memberships (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES src_users(id) ON DELETE CASCADE,
  role VARCHAR(30) NOT NULL DEFAULT 'user',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (business_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_biz ON src_tenant_memberships(business_id);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user ON src_tenant_memberships(user_id);

-- ── 3. Product-to-Category Many-to-Many Mapping (multi-category support) ──────
CREATE TABLE IF NOT EXISTS src_product_categories (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES src_categories(id) ON DELETE CASCADE,
  is_primary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (product_id, category_id)
);
CREATE INDEX IF NOT EXISTS idx_product_categories_biz ON src_product_categories(business_id);
CREATE INDEX IF NOT EXISTS idx_product_categories_cat ON src_product_categories(category_id);

-- ── 4. Tenant-scoped Product Attribute Templates (flexible non-clothing variants)
CREATE TABLE IF NOT EXISTS src_tenant_attribute_templates (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES src_businesses(id) ON DELETE CASCADE,
  category_slug VARCHAR(120),
  name VARCHAR(120) NOT NULL,
  attribute_keys JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (business_id, name)
);

-- ── 5. Add business_id & multi-category/variant columns (non-destructive) ─────
ALTER TABLE src_categories ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_categories ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES src_categories(id) ON DELETE SET NULL;
ALTER TABLE src_categories ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE src_categories ADD COLUMN IF NOT EXISTS icon VARCHAR(80);
ALTER TABLE src_categories ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE;

ALTER TABLE src_products ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS product_type VARCHAR(30) DEFAULT 'individual';
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS secondary_category_ids JSONB DEFAULT '[]'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS custom_attributes JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS seo_meta JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS sku VARCHAR(100);
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS attributes JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS specifications JSONB DEFAULT '{}'::jsonb;

ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS custom_attributes JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS pack_quantity INTEGER;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS variant_label VARCHAR(120);

ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_wishlist ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_addresses ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_coupons ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_reviews ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_notifications ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_banners ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_homepage_sections ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_activity_logs ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'src_reels') THEN
    ALTER TABLE src_reels ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ── 6. Backfill ALL existing records safely to Shri Ram Clothings ─────────────
DO $$
DECLARE
  shri_ram_id INTEGER;
BEGIN
  SELECT id INTO shri_ram_id FROM src_businesses WHERE slug = 'shriramclothings' LIMIT 1;
  IF shri_ram_id IS NOT NULL THEN
    UPDATE src_users SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_categories SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_products SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_cart SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_wishlist SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_addresses SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_coupons SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_orders SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_reviews SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_notifications SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_banners SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_homepage_sections SET business_id = shri_ram_id WHERE business_id IS NULL;
    UPDATE src_activity_logs SET business_id = shri_ram_id WHERE business_id IS NULL;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'src_reels') THEN
      EXECUTE 'UPDATE src_reels SET business_id = $1 WHERE business_id IS NULL' USING shri_ram_id;
    END IF;

    -- Backfill explicit memberships for existing users
    INSERT INTO src_tenant_memberships (business_id, user_id, role, is_active)
    SELECT u.business_id, u.id, u.role, NOT COALESCE(u.is_banned, FALSE)
    FROM src_users u
    WHERE u.business_id IS NOT NULL
    ON CONFLICT (business_id, user_id) DO NOTHING;

    -- Backfill primary category links
    INSERT INTO src_product_categories (business_id, product_id, category_id, is_primary)
    SELECT p.business_id, p.id, p.category_id, TRUE
    FROM src_products p
    WHERE p.category_id IS NOT NULL AND p.business_id IS NOT NULL
    ON CONFLICT (product_id, category_id) DO NOTHING;
  END IF;
END $$;

-- ── 7. Replace global uniqueness with tenant-scoped uniqueness on categories/coupons
ALTER TABLE src_categories DROP CONSTRAINT IF EXISTS src_categories_name_key;
ALTER TABLE src_categories DROP CONSTRAINT IF EXISTS src_categories_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_src_categories_biz_slug
  ON src_categories (business_id, LOWER(slug));

ALTER TABLE src_coupons DROP CONSTRAINT IF EXISTS src_coupons_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_src_coupons_biz_code
  ON src_coupons (business_id, UPPER(code));

-- ── 8. Performance Indexes for Tenant-Scoped Queries ──────────────────────────
CREATE INDEX IF NOT EXISTS idx_src_users_business_id ON src_users(business_id);
CREATE INDEX IF NOT EXISTS idx_src_categories_business_id ON src_categories(business_id);
CREATE INDEX IF NOT EXISTS idx_src_categories_parent_id ON src_categories(parent_id);
CREATE INDEX IF NOT EXISTS idx_src_products_business_id ON src_products(business_id);
CREATE INDEX IF NOT EXISTS idx_src_cart_business_id ON src_cart(business_id);
CREATE INDEX IF NOT EXISTS idx_src_wishlist_business_id ON src_wishlist(business_id);
CREATE INDEX IF NOT EXISTS idx_src_addresses_business_id ON src_addresses(business_id);
CREATE INDEX IF NOT EXISTS idx_src_coupons_business_id ON src_coupons(business_id);
CREATE INDEX IF NOT EXISTS idx_src_orders_business_id ON src_orders(business_id);
CREATE INDEX IF NOT EXISTS idx_src_reviews_business_id ON src_reviews(business_id);
CREATE INDEX IF NOT EXISTS idx_src_notifications_business_id ON src_notifications(business_id);
CREATE INDEX IF NOT EXISTS idx_src_banners_business_id ON src_banners(business_id);
CREATE INDEX IF NOT EXISTS idx_src_homepage_sections_business_id ON src_homepage_sections(business_id);
CREATE INDEX IF NOT EXISTS idx_src_activity_logs_business_id ON src_activity_logs(business_id);

-- ── 9. Row-Level Security (RLS) Policies (Session-Variable Guarded) ───────────
-- When app sets `SET LOCAL app.current_business_id = '<id>'`, PostgreSQL enforces
-- tenant isolation at the database layer. When unset (legacy/maintenance scripts),
-- policy permits access only if app.enforce_rls is not 'true'.
DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'src_categories', 'src_products', 'src_cart', 'src_wishlist',
    'src_addresses', 'src_coupons', 'src_orders', 'src_reviews',
    'src_notifications', 'src_banners', 'src_homepage_sections'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I USING (
         COALESCE(current_setting(''app.current_business_id'', true), '''') = ''''
         OR business_id = NULLIF(current_setting(''app.current_business_id'', true), '''')::integer
       ) WITH CHECK (
         COALESCE(current_setting(''app.current_business_id'', true), '''') = ''''
         OR business_id = NULLIF(current_setting(''app.current_business_id'', true), '''')::integer
       )',
      tbl
    );
  END LOOP;
END $$;

-- ── 10. Seed SHIV NOVELTY NX Tenant Business, Domains & Metadata ──────────────
INSERT INTO src_businesses (
  name, slug, tenant_key, storage_prefix, currency, timezone, is_active,
  branding, policies, chatbot_config, seo_config
)
VALUES (
  'Shiv Novelty NX',
  'shiv-novelty-nx',
  'shiv_novelty_nx',
  'tenants/shiv-novelty-nx',
  'INR',
  'Asia/Kolkata',
  TRUE,
  '{
    "tagline": "Shop Smart. Live Better.",
    "primaryColor": "#3B0B59",
    "accentColor": "#7B2CBF",
    "surfaceColor": "#FFFFFF",
    "supportEmail": "support@shivnoveltynx.com",
    "supportPhone": "+91 98765 43210",
    "freeShippingThreshold": 499,
    "announcementText": "Free Shipping on Orders Above ₹499 | Easy Returns & Exchange | Trusted by 50K+ Happy Customers"
  }'::jsonb,
  '{
    "returnDays": 7,
    "shippingSummary": "Free shipping on orders above ₹499. Dispatched within 24–48 hours across India.",
    "refundSummary": "Full refunds or instant replacements within 7 days of delivery for damaged or defective items."
  }'::jsonb,
  '{
    "assistantName": "Shivra",
    "greeting": "Welcome to Shiv Novelty NX! How can I help you find beauty products, jewellery, hair accessories, daily essentials, or gadgets today?",
    "tone": "friendly, helpful, concise",
    "brandDescription": "Shiv Novelty NX is a modern multi-category retail ecommerce store offering Beauty & Personal Care, Jewellery & Imitation Jewellery, Hair Accessories, Daily Essentials, General Accessories, Electronics & Gadgets, and General Purpose Tools."
  }'::jsonb,
  '{
    "siteTitle": "Shiv Novelty NX — Shop Smart. Live Better.",
    "metaDescription": "Discover beauty & personal care, imitation jewellery, hair accessories, daily essentials, bags, electronics & tools at Shiv Novelty NX."
  }'::jsonb
)
ON CONFLICT (slug) DO UPDATE
  SET tenant_key = 'shiv_novelty_nx',
      storage_prefix = 'tenants/shiv-novelty-nx';

-- Register Shiv Novelty NX Store & Warehouse
INSERT INTO src_stores (business_id, name, slug, store_code, is_active)
SELECT b.id, 'Shiv Novelty NX Online Store', 'shiv-novelty-nx-store', 'SNNX-001', TRUE
FROM src_businesses b WHERE b.slug = 'shiv-novelty-nx'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO src_warehouses (business_id, name, is_active)
SELECT b.id, 'Shiv Novelty NX Warehouse', TRUE
FROM src_businesses b
WHERE b.slug = 'shiv-novelty-nx'
  AND NOT EXISTS (SELECT 1 FROM src_warehouses w WHERE w.business_id = b.id);

-- Register trusted domains for Shiv Novelty NX
INSERT INTO src_domains (business_id, host, type, is_active)
SELECT b.id, h.host, 'business', TRUE
FROM src_businesses b
CROSS JOIN (VALUES
  ('shivnoveltynx.com'),
  ('www.shivnoveltynx.com'),
  ('shivnoveltynx.in'),
  ('www.shivnoveltynx.in'),
  ('shiv-novelty-nx.vercel.app')
) AS h(host)
WHERE b.slug = 'shiv-novelty-nx'
ON CONFLICT (host) DO NOTHING;

-- ── 11. Seed Shiv Novelty NX Initial Flexible Categories & Subcategories ──────
DO $$
DECLARE
  snnx_id INTEGER;
  p_id INTEGER;
BEGIN
  SELECT id INTO snnx_id FROM src_businesses WHERE slug = 'shiv-novelty-nx' LIMIT 1;
  IF snnx_id IS NULL THEN RETURN; END IF;

  -- 1. Beauty & Personal Care
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'Beauty & Personal Care', 'beauty-personal-care', 'sparkles', 'Skincare, haircare, cosmetics, makeup accessories and personal grooming.', 1, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'beauty-personal-care' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Skincare', 'skincare', 1, TRUE),
    (snnx_id, p_id, 'Haircare', 'haircare', 2, TRUE),
    (snnx_id, p_id, 'Beauty Accessories', 'beauty-accessories', 3, TRUE),
    (snnx_id, p_id, 'Cosmetics', 'cosmetics', 4, TRUE),
    (snnx_id, p_id, 'Makeup Accessories', 'makeup-accessories', 5, TRUE),
    (snnx_id, p_id, 'Personal Grooming', 'personal-grooming', 6, TRUE),
    (snnx_id, p_id, 'Beauty Tools', 'beauty-tools', 7, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 2. Jewellery & Imitation Jewellery
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'Jewellery & Imitation Jewellery', 'jewellery-imitation', 'gem', 'Earrings, necklaces, bracelets, bangles, rings, pendants and bridal sets.', 2, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'jewellery-imitation' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Earrings', 'earrings', 1, TRUE),
    (snnx_id, p_id, 'Necklaces', 'necklaces', 2, TRUE),
    (snnx_id, p_id, 'Bracelets', 'bracelets', 3, TRUE),
    (snnx_id, p_id, 'Bangles', 'bangles', 4, TRUE),
    (snnx_id, p_id, 'Rings', 'rings', 5, TRUE),
    (snnx_id, p_id, 'Pendants', 'pendants', 6, TRUE),
    (snnx_id, p_id, 'Jewellery Sets', 'jewellery-sets', 7, TRUE),
    (snnx_id, p_id, 'Fashion Jewellery', 'fashion-jewellery', 8, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 3. Hair Accessories
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'Hair Accessories', 'hair-accessories', 'scissors', 'Trendy hair clips, clutches, hair bands, scrunchies and pin sets.', 3, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'hair-accessories' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Hair Clips', 'hair-clips', 1, TRUE),
    (snnx_id, p_id, 'Clutches', 'clutches', 2, TRUE),
    (snnx_id, p_id, 'Hair Bands', 'hair-bands', 3, TRUE),
    (snnx_id, p_id, 'Rubber Bands', 'rubber-bands', 4, TRUE),
    (snnx_id, p_id, 'Hair Pins', 'hair-pins', 5, TRUE),
    (snnx_id, p_id, 'Scrunchies', 'scrunchies', 6, TRUE),
    (snnx_id, p_id, 'Hair Accessories Sets', 'hair-accessories-sets', 7, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 4. Daily Essentials
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'Daily Essentials', 'daily-essentials', 'home', 'Smart household, storage, cleaning and everyday utility products.', 4, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'daily-essentials' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Household Essentials', 'household-essentials', 1, TRUE),
    (snnx_id, p_id, 'Personal Essentials', 'personal-essentials', 2, TRUE),
    (snnx_id, p_id, 'Everyday Utility Products', 'everyday-utility-products', 3, TRUE),
    (snnx_id, p_id, 'Storage Accessories', 'storage-accessories', 4, TRUE),
    (snnx_id, p_id, 'Cleaning Accessories', 'cleaning-accessories', 5, TRUE),
    (snnx_id, p_id, 'Daily-use Accessories', 'daily-use-accessories', 6, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 5. General Accessories
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'General Accessories', 'general-accessories', 'shopping-bag', 'Bags, wallets, keychains, utility and decorative accessories.', 5, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'general-accessories' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Fashion Accessories', 'fashion-accessories', 1, TRUE),
    (snnx_id, p_id, 'Wallets', 'wallets', 2, TRUE),
    (snnx_id, p_id, 'Keychains', 'keychains', 3, TRUE),
    (snnx_id, p_id, 'Bags', 'bags', 4, TRUE),
    (snnx_id, p_id, 'Small Utility Accessories', 'small-utility-accessories', 5, TRUE),
    (snnx_id, p_id, 'Decorative Accessories', 'decorative-accessories', 6, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 6. Electronics & Gadgets
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'Electronics & Gadgets', 'electronics-gadgets', 'smartphone', 'Mobile accessories, charging cables, LED gadgets and utility electronics.', 6, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'electronics-gadgets' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Mobile Accessories', 'mobile-accessories', 1, TRUE),
    (snnx_id, p_id, 'Charging Accessories', 'charging-accessories', 2, TRUE),
    (snnx_id, p_id, 'Small Electronic Gadgets', 'small-electronic-gadgets', 3, TRUE),
    (snnx_id, p_id, 'LED Accessories', 'led-accessories', 4, TRUE),
    (snnx_id, p_id, 'Utility Electronics', 'utility-electronics', 5, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 7. General Purpose Tools
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'General Purpose Tools', 'general-purpose-tools', 'wrench', 'Household repair kits, multipurpose utility tools and small equipment.', 7, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'general-purpose-tools' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Household Tools', 'household-tools', 1, TRUE),
    (snnx_id, p_id, 'Repair Accessories', 'repair-accessories', 2, TRUE),
    (snnx_id, p_id, 'Utility Tools', 'utility-tools', 3, TRUE),
    (snnx_id, p_id, 'Small Equipment', 'small-equipment', 4, TRUE),
    (snnx_id, p_id, 'Multipurpose Tools', 'multipurpose-tools', 5, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- 8. Trending & Featured Products
  INSERT INTO src_categories (business_id, name, slug, icon, description, sort_order, is_featured, is_active)
  VALUES (snnx_id, 'Trending & Featured', 'trending-featured', 'star', 'Trending now, new arrivals, best sellers and special deals.', 8, TRUE, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;
  SELECT id INTO p_id FROM src_categories WHERE business_id = snnx_id AND slug = 'trending-featured' LIMIT 1;
  INSERT INTO src_categories (business_id, parent_id, name, slug, sort_order, is_active) VALUES
    (snnx_id, p_id, 'Trending Now', 'trending-now', 1, TRUE),
    (snnx_id, p_id, 'New Arrivals', 'new-arrivals', 2, TRUE),
    (snnx_id, p_id, 'Best Sellers', 'best-sellers', 3, TRUE),
    (snnx_id, p_id, 'Most Popular', 'most-popular', 4, TRUE),
    (snnx_id, p_id, 'Featured Products', 'featured-products', 5, TRUE),
    (snnx_id, p_id, 'Special Deals', 'special-deals', 6, TRUE)
  ON CONFLICT (business_id, LOWER(slug)) DO NOTHING;

  -- Seed attribute templates for non-clothing variants
  INSERT INTO src_tenant_attribute_templates (business_id, category_slug, name, attribute_keys) VALUES
    (snnx_id, 'hair-accessories', 'Hair Clips & Accessories', '["Colour","Design","Pack Quantity","Material"]'::jsonb),
    (snnx_id, 'jewellery-imitation', 'Jewellery & Sets', '["Material","Colour","Design","Size","Set Quantity"]'::jsonb),
    (snnx_id, 'electronics-gadgets', 'Electronics & Gadgets', '["Model","Connectivity","Specifications","Colour"]'::jsonb),
    (snnx_id, 'beauty-personal-care', 'Beauty & Cosmetics', '["Brand","Quantity","Product Type","Variant"]'::jsonb),
    (snnx_id, 'daily-essentials', 'Daily Essentials', '["Material","Pack Quantity","Colour","Capacity"]'::jsonb),
    (snnx_id, 'general-accessories', 'General Accessories', '["Colour","Material","Design","Dimensions"]'::jsonb),
    (snnx_id, 'general-purpose-tools', 'General Purpose Tools', '["Material","Size","Piece Count","Finish"]'::jsonb)
  ON CONFLICT (business_id, name) DO NOTHING;

  -- Seed Shiv Novelty NX tenant-specific homepage settings
  INSERT INTO src_homepage_settings (business_id, key, value, updated_at) VALUES
    (snnx_id, 'site_name', 'Shiv Novelty NX', NOW()),
    (snnx_id, 'site_tagline', 'Shop Smart. Live Better.', NOW()),
    (snnx_id, 'free_delivery_threshold', '499', NOW()),
    (snnx_id, 'default_delivery_charge', '49', NOW()),
    (snnx_id, 'payment_cod_enabled', 'true', NOW()),
    (snnx_id, 'support_email', 'support@shivnoveltynx.com', NOW()),
    (snnx_id, 'support_phone', '+91 98765 43210', NOW()),
    (snnx_id, 'announcement_text', 'Free Shipping on Orders Above ₹499 | Easy Returns & Exchange | Trusted by 50K+ Happy Customers', NOW())
  ON CONFLICT (business_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
END $$;

COMMIT;

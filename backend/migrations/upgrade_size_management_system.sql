-- Enterprise Category-Aware Product Size Management & Inventory Integration Migration
-- Safe, idempotent, backward-compatible: preserves all existing products and variants.

-- 1. Product-level size configuration fields
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS size_system VARCHAR(40) DEFAULT 'letter';
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS size_template_id INTEGER;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS size_guide_id INTEGER;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS fit_type VARCHAR(40) DEFAULT 'Regular Fit';
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS custom_size_guide JSONB;

-- 2. Variant-level SKU, Barcode, Weight, Availability & Actual Measurements
ALTER TABLE src_product_variants DROP CONSTRAINT IF EXISTS src_product_variants_size_check;
ALTER TABLE src_product_variants ALTER COLUMN size TYPE VARCHAR(40);
ALTER TABLE src_product_variants ADD CONSTRAINT src_product_variants_size_check CHECK (char_length(trim(size)) > 0);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS sku VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS barcode VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS weight_grams NUMERIC(10,2);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT TRUE;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS measurements JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_variants_product_size ON src_product_variants(product_id, size);
CREATE INDEX IF NOT EXISTS idx_variants_sku ON src_product_variants(sku);
CREATE INDEX IF NOT EXISTS idx_variants_barcode ON src_product_variants(barcode);

-- 3. ERP Inventory linkage to specific ecommerce variant
ALTER TABLE src_erp_inventory_items ADD COLUMN IF NOT EXISTS variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_erp_inv_variant ON src_erp_inventory_items(variant_id);

-- 4. Size Types Reference Table
CREATE TABLE IF NOT EXISTS src_size_types (
  id SERIAL PRIMARY KEY,
  code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(80) NOT NULL,
  label_prompt VARCHAR(80) DEFAULT 'Select Size',
  description TEXT,
  default_sizes JSONB DEFAULT '[]'::jsonb,
  measurement_columns JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_size_types (code, name, label_prompt, description, default_sizes, measurement_columns)
VALUES
  (
    'letter',
    'Letter Sizes (XS - XXXXL)',
    'Select Size',
    'Standard letter sizing for T-Shirts, Shirts, Polos, Hoodies, Sweatshirts & Kurtas.',
    '["XS","S","M","L","XL","XXL","XXXL","XXXXL"]'::jsonb,
    '[{"key":"chest","label":"Chest"},{"key":"shoulder","label":"Shoulder"},{"key":"length","label":"Body Length"},{"key":"sleeve","label":"Sleeve Length"}]'::jsonb
  ),
  (
    'numerical_waist',
    'Numerical Waist Sizes (26 - 46)',
    'Select Waist Size',
    'Numerical waist sizing for Jeans, Formal Trousers, Chinos, Cargo Pants & Shorts.',
    '["26","28","30","32","34","36","38","40","42","44","46"]'::jsonb,
    '[{"key":"waist","label":"Waist"},{"key":"hip","label":"Hip"},{"key":"inseam","label":"Inseam"},{"key":"outseam","label":"Outseam"},{"key":"thigh","label":"Thigh"},{"key":"leg_opening","label":"Leg Opening"}]'::jsonb
  ),
  (
    'custom',
    'Custom / Free Size',
    'Select Size Option',
    'Flexible sizing for Free Size, One Size, Custom Waist/Length, or accessories.',
    '["Free Size","One Size"]'::jsonb,
    '[{"key":"waist","label":"Waist / Width"},{"key":"length","label":"Length"}]'::jsonb
  )
ON CONFLICT (code) DO NOTHING;

-- 5. Reusable Size Guides Table (in inches, converted dynamically to cm on UI)
CREATE TABLE IF NOT EXISTS src_size_guides (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) UNIQUE NOT NULL,
  category_slug VARCHAR(80),
  garment_group VARCHAR(40) NOT NULL DEFAULT 'upperwear',
  size_system VARCHAR(40) NOT NULL DEFAULT 'letter',
  columns JSONB NOT NULL DEFAULT '[]'::jsonb,
  rows JSONB NOT NULL DEFAULT '[]'::jsonb,
  fit_note TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_size_guides (name, category_slug, garment_group, size_system, columns, rows, fit_note)
VALUES
  (
    'Men Upperwear (T-Shirts & Casuals)',
    't-shirts',
    'upperwear',
    'letter',
    '[{"key":"chest","label":"Chest"},{"key":"shoulder","label":"Shoulder"},{"key":"length","label":"Body Length"},{"key":"sleeve","label":"Sleeve Length"}]'::jsonb,
    '[
      {"size":"XS","chest":36,"shoulder":16.5,"length":26.5,"sleeve":8.0},
      {"size":"S","chest":38,"shoulder":17.0,"length":27.5,"sleeve":8.5},
      {"size":"M","chest":40,"shoulder":17.8,"length":28.5,"sleeve":9.0},
      {"size":"L","chest":42,"shoulder":18.5,"length":29.5,"sleeve":9.5},
      {"size":"XL","chest":44,"shoulder":19.3,"length":30.5,"sleeve":10.0},
      {"size":"XXL","chest":46,"shoulder":20.0,"length":31.5,"sleeve":10.5},
      {"size":"XXXL","chest":48,"shoulder":20.8,"length":32.0,"sleeve":11.0}
    ]'::jsonb,
    'Measurements indicate actual finished garment dimensions in inches (toggle cm above). If between sizes, choose the larger size for a relaxed drape.'
  ),
  (
    'Men Tailored Shirts & Formals',
    'shirts',
    'upperwear',
    'letter',
    '[{"key":"chest","label":"Chest"},{"key":"shoulder","label":"Shoulder"},{"key":"length","label":"Body Length"},{"key":"sleeve","label":"Sleeve Length"}]'::jsonb,
    '[
      {"size":"S","chest":39,"shoulder":17.2,"length":28.5,"sleeve":24.5},
      {"size":"M","chest":41,"shoulder":18.0,"length":29.5,"sleeve":25.0},
      {"size":"L","chest":43,"shoulder":18.8,"length":30.5,"sleeve":25.5},
      {"size":"XL","chest":45,"shoulder":19.5,"length":31.5,"sleeve":26.0},
      {"size":"XXL","chest":47,"shoulder":20.2,"length":32.0,"sleeve":26.5},
      {"size":"XXXL","chest":49,"shoulder":21.0,"length":32.5,"sleeve":27.0}
    ]'::jsonb,
    'Tailored shirt garment measurements in inches. Allow 2–3 inches over body chest measurement for comfortable buttoning.'
  ),
  (
    'Men Jeans & Denim Bottomwear',
    'jeans',
    'bottomwear',
    'numerical_waist',
    '[{"key":"waist","label":"Waist"},{"key":"hip","label":"Hip"},{"key":"inseam","label":"Inseam"},{"key":"outseam","label":"Outseam"},{"key":"thigh","label":"Thigh"},{"key":"leg_opening","label":"Leg Opening"}]'::jsonb,
    '[
      {"size":"28","waist":28.5,"hip":36.0,"inseam":30.5,"outseam":40.0,"thigh":21.5,"leg_opening":13.5},
      {"size":"30","waist":30.5,"hip":38.0,"inseam":31.0,"outseam":40.5,"thigh":22.5,"leg_opening":14.0},
      {"size":"32","waist":32.5,"hip":40.0,"inseam":31.5,"outseam":41.0,"thigh":23.5,"leg_opening":14.5},
      {"size":"34","waist":34.5,"hip":42.0,"inseam":31.5,"outseam":41.5,"thigh":24.5,"leg_opening":15.0},
      {"size":"36","waist":36.5,"hip":44.0,"inseam":32.0,"outseam":42.0,"thigh":25.5,"leg_opening":15.5},
      {"size":"38","waist":38.5,"hip":46.0,"inseam":32.0,"outseam":42.5,"thigh":26.5,"leg_opening":16.0},
      {"size":"40","waist":40.5,"hip":48.0,"inseam":32.0,"outseam":43.0,"thigh":27.5,"leg_opening":16.5},
      {"size":"42","waist":42.5,"hip":50.0,"inseam":32.5,"outseam":43.5,"thigh":28.5,"leg_opening":17.0}
    ]'::jsonb,
    'Numerical waist sizes indicate actual garment waist & hip dimensions in inches. Toggle CM for metric sizing.'
  ),
  (
    'Men Trousers, Chinos & Cargo Bottomwear',
    'trousers',
    'bottomwear',
    'numerical_waist',
    '[{"key":"waist","label":"Waist"},{"key":"hip","label":"Hip"},{"key":"inseam","label":"Inseam"},{"key":"outseam","label":"Outseam"},{"key":"thigh","label":"Thigh"},{"key":"leg_opening","label":"Leg Opening"}]'::jsonb,
    '[
      {"size":"28","waist":28.5,"hip":37.0,"inseam":30.0,"outseam":40.0,"thigh":22.0,"leg_opening":14.0},
      {"size":"30","waist":30.5,"hip":39.0,"inseam":30.5,"outseam":40.5,"thigh":23.0,"leg_opening":14.5},
      {"size":"32","waist":32.5,"hip":41.0,"inseam":31.0,"outseam":41.0,"thigh":24.0,"leg_opening":15.0},
      {"size":"34","waist":34.5,"hip":43.0,"inseam":31.0,"outseam":41.5,"thigh":25.0,"leg_opening":15.5},
      {"size":"36","waist":36.5,"hip":45.0,"inseam":31.5,"outseam":42.0,"thigh":26.0,"leg_opening":16.0},
      {"size":"38","waist":38.5,"hip":47.0,"inseam":31.5,"outseam":42.5,"thigh":27.0,"leg_opening":16.5},
      {"size":"40","waist":40.5,"hip":49.0,"inseam":32.0,"outseam":43.0,"thigh":28.0,"leg_opening":17.0}
    ]'::jsonb,
    'Trouser & chino measurements represent finished garment specs in inches.'
  ),
  (
    'Traditional Kurta & Ethnic Wear',
    'men-kurta-sets',
    'upperwear',
    'letter',
    '[{"key":"chest","label":"Chest"},{"key":"shoulder","label":"Shoulder"},{"key":"length","label":"Kurta Length"},{"key":"sleeve","label":"Sleeve Length"}]'::jsonb,
    '[
      {"size":"S","chest":40,"shoulder":17.5,"length":40.0,"sleeve":24.0},
      {"size":"M","chest":42,"shoulder":18.2,"length":41.5,"sleeve":24.5},
      {"size":"L","chest":44,"shoulder":19.0,"length":43.0,"sleeve":25.0},
      {"size":"XL","chest":46,"shoulder":19.8,"length":44.0,"sleeve":25.5},
      {"size":"XXL","chest":48,"shoulder":20.5,"length":45.0,"sleeve":26.0}
    ]'::jsonb,
    'Traditional kurtas feature ease for comfort. Check chest & kurta length carefully before ordering.'
  )
ON CONFLICT (name) DO NOTHING;

-- 6. Reusable Admin Size Templates Table
CREATE TABLE IF NOT EXISTS src_size_templates (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) UNIQUE NOT NULL,
  size_system VARCHAR(40) NOT NULL DEFAULT 'letter',
  category_slug VARCHAR(80),
  gender VARCHAR(30) DEFAULT 'all',
  sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_stock INTEGER DEFAULT 10,
  size_guide_id INTEGER REFERENCES src_size_guides(id) ON DELETE SET NULL,
  is_active BOOLEAN DEFAULT TRUE,
  sort_order INTEGER DEFAULT 10,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_size_templates (name, size_system, category_slug, gender, sizes, default_stock, sort_order)
VALUES
  ('Men''s T-Shirt Sizes', 'letter', 't-shirts', 'men', '["XS","S","M","L","XL","XXL","XXXL"]'::jsonb, 10, 1),
  ('Men''s Shirt Sizes', 'letter', 'shirts', 'men', '["S","M","L","XL","XXL","XXXL"]'::jsonb, 10, 2),
  ('Men''s Jeans Sizes', 'numerical_waist', 'jeans', 'men', '["28","30","32","34","36","38","40","42"]'::jsonb, 8, 3),
  ('Men''s Trouser Sizes', 'numerical_waist', 'trousers', 'men', '["28","30","32","34","36","38","40","42"]'::jsonb, 8, 4),
  ('Women''s Bottomwear Sizes', 'numerical_waist', 'women-jeans', 'women', '["26","28","30","32","34","36","38","40"]'::jsonb, 8, 5),
  ('Traditional Wear Sizes', 'letter', 'men-kurta-sets', 'all', '["S","M","L","XL","XXL","Free Size"]'::jsonb, 8, 6),
  ('Free Size / One Size', 'custom', NULL, 'all', '["Free Size"]'::jsonb, 15, 7)
ON CONFLICT (name) DO NOTHING;

-- 7. Variant-Level Inventory History Log
CREATE TABLE IF NOT EXISTS src_variant_inventory_history (
  id SERIAL PRIMARY KEY,
  variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES src_products(id) ON DELETE CASCADE,
  size VARCHAR(40),
  sku VARCHAR(80),
  change_qty INTEGER NOT NULL,
  stock_before INTEGER NOT NULL DEFAULT 0,
  stock_after INTEGER NOT NULL DEFAULT 0,
  reason VARCHAR(80) DEFAULT 'adjustment',
  reference_type VARCHAR(50),
  reference_id VARCHAR(80),
  created_by INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_var_inv_hist_var ON src_variant_inventory_history(variant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_var_inv_hist_prod ON src_variant_inventory_history(product_id, created_at DESC);

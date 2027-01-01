-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration 013: Universal Category-Aware Size Matrix & Variant Architecture
-- Safety: 100% non-destructive, idempotent, preserves ALL Shri Ram Clothings data
--         and legacy clothing size matrix intact.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Tenant-scoping for size templates & size guides (non-destructive) ───────
ALTER TABLE src_size_templates ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;
ALTER TABLE src_size_guides ADD COLUMN IF NOT EXISTS business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE;

-- Backfill ALL existing clothing templates & guides strictly to Shri Ram Clothings
DO $$
DECLARE
  sr_id INTEGER;
BEGIN
  SELECT id INTO sr_id FROM src_businesses WHERE tenant_key = 'shri_ram' OR slug = 'shriramclothings' ORDER BY id ASC LIMIT 1;
  IF sr_id IS NOT NULL THEN
    UPDATE src_size_templates SET business_id = sr_id WHERE business_id IS NULL;
    UPDATE src_size_guides SET business_id = sr_id WHERE business_id IS NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_src_size_templates_biz ON src_size_templates(business_id);
CREATE INDEX IF NOT EXISTS idx_src_size_guides_biz ON src_size_guides(business_id);

-- Replace global name uniqueness with tenant-scoped uniqueness
ALTER TABLE src_size_templates DROP CONSTRAINT IF EXISTS src_size_templates_name_key;
ALTER TABLE src_size_guides DROP CONSTRAINT IF EXISTS src_size_guides_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_src_size_templates_biz_name
  ON src_size_templates (business_id, LOWER(name));
CREATE UNIQUE INDEX IF NOT EXISTS idx_src_size_guides_biz_name
  ON src_size_guides (business_id, LOWER(name));

-- ── 2. Universal size_mode & flexible attribute definitions on products ────────
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS size_mode VARCHAR(30) DEFAULT 'multiple_sizes';
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS variant_attributes JSONB DEFAULT '[]'::jsonb;
ALTER TABLE src_products ADD COLUMN IF NOT EXISTS weight_grams INTEGER;

-- ── 3. Per-variant flexible attribute_values & variant-specific image URL ──────
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS attribute_values JSONB DEFAULT '{}'::jsonb;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Extend variant uniqueness index to include variant_label so retail attribute variants
-- (e.g. Skincare 30ml vs 50ml vs 100ml, Hair Clips Pack of 2 vs 4) can coexist on NO SIZE.
DROP INDEX IF EXISTS ux_variants_product_colour_size;
ALTER TABLE src_product_variants DROP CONSTRAINT IF EXISTS ux_variants_product_colour_size;
CREATE UNIQUE INDEX IF NOT EXISTS ux_variants_product_colour_size_label
  ON src_product_variants (
    product_id,
    LOWER(TRIM(BOTH FROM COALESCE(color, ''))),
    UPPER(TRIM(BOTH FROM size)),
    LOWER(TRIM(BOTH FROM COALESCE(variant_label, '')))
  );

-- ── 4. Tenant-level size matrix config registry (scalable for future tenants) ──
CREATE TABLE IF NOT EXISTS src_tenant_size_configs (
  business_id INTEGER PRIMARY KEY REFERENCES src_businesses(id) ON DELETE CASCADE,
  matrix_type VARCHAR(30) NOT NULL DEFAULT 'retail_universal',
  is_clothing BOOLEAN DEFAULT FALSE,
  default_size_mode VARCHAR(30) DEFAULT 'no_size',
  enabled_size_systems JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO src_tenant_size_configs (business_id, matrix_type, is_clothing, default_size_mode, enabled_size_systems)
SELECT b.id, 'clothing_legacy', TRUE, 'multiple_sizes', '["letter","numerical_waist","footwear","custom"]'::jsonb
FROM src_businesses b WHERE b.tenant_key = 'shri_ram'
ON CONFLICT (business_id) DO NOTHING;

INSERT INTO src_tenant_size_configs (business_id, matrix_type, is_clothing, default_size_mode, enabled_size_systems)
SELECT b.id, 'retail_universal', FALSE, 'no_size',
  '["no_size","free_size","standard_size","bangle_size","ring_size","bracelet_size","necklace_length","belt_size","watch_size","custom"]'::jsonb
FROM src_businesses b WHERE b.tenant_key = 'shiv_novelty_nx'
ON CONFLICT (business_id) DO NOTHING;

-- ── 5. Register universal retail size types (non-destructive) ──────────────────
INSERT INTO src_size_types (code, name, label_prompt, description, default_sizes, measurement_columns)
VALUES
  ('no_size', 'No Size', '', 'Direct purchase without size selector', '[]'::jsonb, '[]'::jsonb),
  ('free_size', 'Free Size', 'Size', 'Adjustable / one-size-fits-most', '["FREE SIZE"]'::jsonb, '[]'::jsonb),
  ('standard_size', 'Standard Size', 'Size', 'Single predefined standard size', '["STANDARD SIZE"]'::jsonb, '[]'::jsonb),
  ('bangle_size', 'Bangle Size', 'Bangle Size', 'Indian bangle sizes (inches)', '["2.2","2.4","2.6","2.8","2.10","2.12"]'::jsonb, '[{"key":"diameter_in","label":"Inner Diameter (in)"},{"key":"diameter_mm","label":"Inner Diameter (mm)"}]'::jsonb),
  ('ring_size', 'Ring Size', 'Ring Size', 'Indian ring sizes', '["6","8","10","12","14","16","18","20","22"]'::jsonb, '[{"key":"diameter_mm","label":"Inner Diameter (mm)"},{"key":"circumference_mm","label":"Circumference (mm)"}]'::jsonb),
  ('bracelet_size', 'Bracelet Size', 'Bracelet Size', 'Bracelet circumference', '["6.0\"","6.5\"","7.0\"","7.5\"","Adjustable"]'::jsonb, '[]'::jsonb),
  ('necklace_length', 'Necklace Length', 'Necklace Length', 'Necklace chain lengths', '["16\" (Choker)","18\" (Princess)","20\" (Matinee)","Adjustable"]'::jsonb, '[]'::jsonb),
  ('belt_size', 'Belt Length', 'Belt Length', 'Belt sizes in inches', '["28\"","30\"","32\"","34\"","36\"","38\"","40\"","42\"","44\""]'::jsonb, '[{"key":"waist_in","label":"Waist (in)"},{"key":"waist_cm","label":"Waist (cm)"}]'::jsonb),
  ('watch_size', 'Watch Case Size', 'Case Diameter', 'Watch dial diameter in mm', '["28mm","32mm","36mm","40mm","42mm","44mm"]'::jsonb, '[{"key":"case_mm","label":"Case Diameter"},{"key":"strap_mm","label":"Strap Width"}]'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- ── 6. Fix any existing non-clothing products' default size_mode safely ────────
DO $$
DECLARE
  snnx_id INTEGER;
BEGIN
  SELECT id INTO snnx_id FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx' LIMIT 1;
  IF snnx_id IS NOT NULL THEN
    UPDATE src_products
    SET size_mode = CASE
      WHEN size_system IN ('no_size') THEN 'no_size'
      WHEN size_system IN ('free_size') THEN 'free_size'
      WHEN size_system IN ('standard_size') THEN 'standard_size'
      WHEN size_system IN ('bangle_size','ring_size','belt_size','watch_size','bracelet_size','necklace_length') THEN 'multiple_sizes'
      ELSE 'no_size'
    END
    WHERE business_id = snnx_id AND (size_mode IS NULL OR size_mode = 'multiple_sizes');
  END IF;
END $$;

COMMIT;

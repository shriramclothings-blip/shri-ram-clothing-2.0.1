-- Enterprise Multi-Colour & Size Variant Architecture Migration
-- Safe, idempotent, backward-compatible across DB1, DB2, DB3.
-- Preserves all existing product IDs, variant IDs, SKUs, barcodes, images, and order history.

-- 1. Normalized product colours table per parent product
CREATE TABLE IF NOT EXISTS src_product_colours (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES src_products(id) ON DELETE CASCADE,
  color_name VARCHAR(80) NOT NULL,
  color_hex VARCHAR(20) NOT NULL DEFAULT '#18181B',
  colour_family VARCHAR(60),
  sort_order INTEGER DEFAULT 0,
  is_available BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_colours_unique_name
  ON src_product_colours(product_id, LOWER(TRIM(color_name)));
CREATE INDEX IF NOT EXISTS idx_product_colours_product
  ON src_product_colours(product_id, sort_order);

-- 2. Extend child product variants for colour-size combinations & variant-level pricing
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS color_id INTEGER REFERENCES src_product_colours(id) ON DELETE SET NULL;
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS color VARCHAR(80);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS color_hex VARCHAR(20);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS mrp NUMERIC(10,2);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS selling_price NUMERIC(10,2);
ALTER TABLE src_product_variants ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2);

CREATE INDEX IF NOT EXISTS idx_variants_product_color_size
  ON src_product_variants(product_id, LOWER(COALESCE(color, '')), UPPER(size));
CREATE INDEX IF NOT EXISTS idx_variants_color_id
  ON src_product_variants(color_id);

-- 3. Colour-specific product gallery images
ALTER TABLE src_product_images ADD COLUMN IF NOT EXISTS color_id INTEGER REFERENCES src_product_colours(id) ON DELETE SET NULL;
ALTER TABLE src_product_images ADD COLUMN IF NOT EXISTS color_name VARCHAR(80);

CREATE INDEX IF NOT EXISTS idx_product_images_color
  ON src_product_images(product_id, color_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_product_images_color_name
  ON src_product_images(product_id, LOWER(COALESCE(color_name, '')));

-- 4. Order, cart, and inventory movement colour/SKU persistence
ALTER TABLE src_order_items ADD COLUMN IF NOT EXISTS color VARCHAR(80);
ALTER TABLE src_order_items ADD COLUMN IF NOT EXISTS color_hex VARCHAR(20);
ALTER TABLE src_order_items ADD COLUMN IF NOT EXISTS sku VARCHAR(80);
ALTER TABLE src_order_items ADD COLUMN IF NOT EXISTS barcode VARCHAR(80);
ALTER TABLE src_order_items ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) DEFAULT 0;

ALTER TABLE src_cart ADD COLUMN IF NOT EXISTS color_hex VARCHAR(20);
ALTER TABLE src_variant_inventory_history ADD COLUMN IF NOT EXISTS color VARCHAR(80);

-- 5. Safe backfill: link any variants that already carry a colour to src_product_colours
INSERT INTO src_product_colours (product_id, color_name, color_hex, colour_family, sort_order)
SELECT DISTINCT ON (v.product_id, LOWER(TRIM(v.color)))
  v.product_id,
  TRIM(v.color) AS color_name,
  COALESCE(NULLIF(TRIM(v.color_hex), ''), NULLIF(TRIM(p.hex_colour), ''), '#18181B') AS color_hex,
  p.colour_family,
  0
FROM src_product_variants v
JOIN src_products p ON p.id = v.product_id
WHERE v.color IS NOT NULL AND TRIM(v.color) != ''
ON CONFLICT DO NOTHING;

UPDATE src_product_variants v
SET color_id = pc.id,
    color_hex = COALESCE(NULLIF(TRIM(v.color_hex), ''), pc.color_hex)
FROM src_product_colours pc
WHERE pc.product_id = v.product_id
  AND v.color IS NOT NULL AND TRIM(v.color) != ''
  AND LOWER(TRIM(pc.color_name)) = LOWER(TRIM(v.color))
  AND (v.color_id IS DISTINCT FROM pc.id OR v.color_hex IS NULL);

-- Safe backfill of historical order items from linked variants without altering existing prices
UPDATE src_order_items oi
SET color = COALESCE(NULLIF(TRIM(oi.color), ''), NULLIF(TRIM(v.color), ''), NULLIF(TRIM(p.primary_colour), '')),
    color_hex = COALESCE(NULLIF(TRIM(oi.color_hex), ''), NULLIF(TRIM(v.color_hex), ''), NULLIF(TRIM(p.hex_colour), '')),
    sku = COALESCE(NULLIF(TRIM(oi.sku), ''), NULLIF(TRIM(v.sku), ''), p.product_code),
    barcode = COALESCE(NULLIF(TRIM(oi.barcode), ''), NULLIF(TRIM(v.barcode), ''), p.barcode)
FROM src_product_variants v
JOIN src_products p ON p.id = v.product_id
WHERE oi.variant_id = v.id
  AND (oi.color IS NULL OR oi.sku IS NULL);

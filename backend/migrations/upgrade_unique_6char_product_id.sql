-- Upgrade to non-sequential 6-character alphanumeric Unique Product IDs
-- Supports both Storefront Catalog (`src_products`) and ERP Inventory (`src_erp_inventory_items`)

ALTER TABLE src_products ADD COLUMN IF NOT EXISTS product_code VARCHAR(20);
CREATE UNIQUE INDEX IF NOT EXISTS idx_src_products_product_code_unique ON src_products (UPPER(product_code)) WHERE product_code IS NOT NULL;

ALTER TABLE src_erp_inventory_items ADD COLUMN IF NOT EXISTS product_code VARCHAR(20);
CREATE INDEX IF NOT EXISTS idx_src_erp_inventory_product_code ON src_erp_inventory_items (UPPER(product_code));

-- Backfill any missing or legacy sequential codes (e.g. PRD-000001) with non-continuous 6-char alphanumeric IDs
DO $$
DECLARE
  letters CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ';
  digits  CONSTANT TEXT := '23456789';
  alphanum CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  rec RECORD;
  candidate TEXT;
  tries INT;
  exists_cnt INT;
  pos INT;
BEGIN
  FOR rec IN
    SELECT id FROM src_products
    WHERE product_code IS NULL
       OR product_code !~ '^[A-Z0-9]{6}$'
       OR product_code !~ '[A-Z]'
       OR product_code !~ '[0-9]'
    ORDER BY id ASC
  LOOP
    tries := 0;
    LOOP
      tries := tries + 1;
      -- Pick guaranteed mix of letters and digits, interleaved non-sequentially
      candidate :=
        substr(letters,  1 + floor(random() * length(letters))::int, 1) ||
        substr(digits,   1 + floor(random() * length(digits))::int, 1) ||
        substr(alphanum, 1 + floor(random() * length(alphanum))::int, 1) ||
        substr(letters,  1 + floor(random() * length(letters))::int, 1) ||
        substr(digits,   1 + floor(random() * length(digits))::int, 1) ||
        substr(alphanum, 1 + floor(random() * length(alphanum))::int, 1);

      SELECT COUNT(*) INTO exists_cnt FROM src_products WHERE UPPER(product_code) = candidate;
      EXIT WHEN exists_cnt = 0 OR tries > 50;
    END LOOP;

    UPDATE src_products SET product_code = candidate WHERE id = rec.id;
  END LOOP;

  -- Sync linked ERP inventory items to matching product_code where linked, else assign unique 6-char code
  UPDATE src_erp_inventory_items inv
  SET product_code = p.product_code
  FROM src_products p
  WHERE inv.internal_product_id = p.id::text
    AND (inv.product_code IS DISTINCT FROM p.product_code);

  FOR rec IN
    SELECT id FROM src_erp_inventory_items
    WHERE product_code IS NULL
       OR product_code !~ '^[A-Z0-9]{6}$'
       OR product_code !~ '[A-Z]'
       OR product_code !~ '[0-9]'
    ORDER BY id ASC
  LOOP
    tries := 0;
    LOOP
      tries := tries + 1;
      candidate :=
        substr(letters,  1 + floor(random() * length(letters))::int, 1) ||
        substr(digits,   1 + floor(random() * length(digits))::int, 1) ||
        substr(alphanum, 1 + floor(random() * length(alphanum))::int, 1) ||
        substr(letters,  1 + floor(random() * length(letters))::int, 1) ||
        substr(digits,   1 + floor(random() * length(digits))::int, 1) ||
        substr(alphanum, 1 + floor(random() * length(alphanum))::int, 1);

      SELECT COUNT(*) INTO exists_cnt
      FROM (
        SELECT product_code FROM src_products WHERE UPPER(product_code) = candidate
        UNION ALL
        SELECT product_code FROM src_erp_inventory_items WHERE UPPER(product_code) = candidate
      ) t;
      EXIT WHEN exists_cnt = 0 OR tries > 50;
    END LOOP;

    UPDATE src_erp_inventory_items SET product_code = candidate WHERE id = rec.id;
  END LOOP;
END $$;

-- Industrial-grade Colour × Size Variant Uniqueness & Data Normalization Migration
-- 1. Safely drop any legacy unique constraint/index on (product_id, size) ONLY, which blocks multi-colour sizes
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint c
    WHERE c.conrelid = 'src_product_variants'::regclass
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 2
  LOOP
    -- Check if constraint is strictly on (product_id, size) without color
    IF (
      SELECT string_agg(a.attname, ',' ORDER BY k.pos)
      FROM unnest(
        (SELECT conkey FROM pg_constraint WHERE conrelid = 'src_product_variants'::regclass AND conname = r.conname)
      ) WITH ORDINALITY AS k(attnum, pos)
      JOIN pg_attribute a ON a.attrelid = 'src_product_variants'::regclass AND a.attnum = k.attnum
    ) = 'product_id,size' THEN
      EXECUTE format('ALTER TABLE src_product_variants DROP CONSTRAINT IF EXISTS %I', r.conname);
    END IF;
  END LOOP;
END $$;

DROP INDEX IF EXISTS src_product_variants_product_id_size_key;
DROP INDEX IF EXISTS idx_variants_product_size_unique;
DROP INDEX IF EXISTS ux_product_variants_product_size;

-- 2. Add default colour flag for reliable deterministic primary colour selection
ALTER TABLE src_product_colours ADD COLUMN IF NOT EXISTS is_default BOOLEAN DEFAULT FALSE;

-- 3. Trim leading/trailing whitespace on colour names and sizes so matching never drifts
UPDATE src_product_colours
SET color_name = TRIM(color_name)
WHERE color_name IS NOT NULL AND color_name != TRIM(color_name);

UPDATE src_product_variants
SET color = NULLIF(TRIM(color), ''),
    size = TRIM(size)
WHERE (color IS NOT NULL AND color != COALESCE(NULLIF(TRIM(color), ''), ''))
   OR (size IS NOT NULL AND size != TRIM(size));

UPDATE src_product_images
SET color_name = NULLIF(TRIM(color_name), '')
WHERE color_name IS NOT NULL AND color_name != COALESCE(NULLIF(TRIM(color_name), ''), '');

-- 4. Link unlinked variants cleanly by trimmed colour name where missing
UPDATE src_product_variants v
SET color_id = pc.id,
    color_hex = COALESCE(NULLIF(TRIM(v.color_hex), ''), pc.color_hex)
FROM src_product_colours pc
WHERE pc.product_id = v.product_id
  AND v.color IS NOT NULL AND TRIM(v.color) != ''
  AND LOWER(TRIM(pc.color_name)) = LOWER(TRIM(v.color))
  AND (v.color_id IS DISTINCT FROM pc.id OR v.color_hex IS NULL);

-- 5. Safely clean up duplicate (product_id, LOWER(color), UPPER(size)) rows if any exist before enforcing unique index
DO $$
DECLARE
  grp RECORD;
  keep_id INTEGER;
  dup RECORD;
  has_ref BOOLEAN;
BEGIN
  FOR grp IN
    SELECT product_id, LOWER(TRIM(COALESCE(color, ''))) AS ck, UPPER(TRIM(size)) AS sk
    FROM src_product_variants
    WHERE product_id IS NOT NULL
    GROUP BY 1, 2, 3
    HAVING COUNT(*) > 1
  LOOP
    SELECT id INTO keep_id
    FROM src_product_variants
    WHERE product_id = grp.product_id
      AND LOWER(TRIM(COALESCE(color, ''))) = grp.ck
      AND UPPER(TRIM(size)) = grp.sk
    ORDER BY COALESCE(stock, 0) DESC, id ASC
    LIMIT 1;

    FOR dup IN
      SELECT id, stock
      FROM src_product_variants
      WHERE product_id = grp.product_id
        AND LOWER(TRIM(COALESCE(color, ''))) = grp.ck
        AND UPPER(TRIM(size)) = grp.sk
        AND id != keep_id
    LOOP
      SELECT EXISTS(
        SELECT 1 FROM src_order_items WHERE variant_id = dup.id
        UNION ALL
        SELECT 1 FROM src_erp_sale_items WHERE variant_id = dup.id
      ) INTO has_ref;

      IF NOT has_ref THEN
        UPDATE src_product_variants SET stock = COALESCE(stock, 0) + COALESCE(dup.stock, 0) WHERE id = keep_id;
        DELETE FROM src_erp_inventory_items WHERE variant_id = dup.id;
        DELETE FROM src_product_variants WHERE id = dup.id;
      ELSE
        -- Re-tag size slightly if historically referenced in an order so unique index succeeds cleanly without losing order audit
        UPDATE src_product_variants
        SET size = LEFT(size || '-DUP' || dup.id::text, 40),
            is_available = FALSE,
            stock = 0
        WHERE id = dup.id;
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- 6. Enforce true uniqueness on (product_id, trimmed colour, trimmed size)
CREATE UNIQUE INDEX IF NOT EXISTS ux_variants_product_colour_size
  ON src_product_variants(product_id, LOWER(TRIM(COALESCE(color, ''))), UPPER(TRIM(size)))
  WHERE product_id IS NOT NULL;

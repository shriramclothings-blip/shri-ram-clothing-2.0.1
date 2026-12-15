-- Allow numerical waist sizes (26-46), extended letter sizes (XXXL, XXXXL), and custom sizes (Free Size)
ALTER TABLE src_product_variants DROP CONSTRAINT IF EXISTS src_product_variants_size_check;
ALTER TABLE src_product_variants ALTER COLUMN size TYPE VARCHAR(40);
ALTER TABLE src_product_variants ADD CONSTRAINT src_product_variants_size_check CHECK (char_length(trim(size)) > 0);

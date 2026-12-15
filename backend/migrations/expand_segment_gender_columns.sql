-- Expand gender / segment column lengths so custom segments (e.g. kids-wear, accessories, festive-wear)
-- never truncate or fail on insert/update.
ALTER TABLE src_products ALTER COLUMN gender TYPE VARCHAR(64);
ALTER TABLE src_categories ALTER COLUMN gender TYPE VARCHAR(64);

-- Ensure core Men's categories are active and scoped cleanly to Men
UPDATE src_categories
SET gender = 'men', is_active = TRUE
WHERE slug IN ('t-shirts', 'shirts', 'jeans', 'jackets');

-- Seed expanded Men's fashion categories for full catalog parity with Women
INSERT INTO src_categories (name, slug, gender, sort_order, is_active) VALUES
  ('Casual Shirts',          'casual-shirts',     'men', 17, TRUE),
  ('Formal Shirts',          'formal-shirts',     'men', 18, TRUE),
  ('Linen Shirts',           'linen-shirts',      'men', 19, TRUE),
  ('Printed Shirts',         'printed-shirts',    'men', 20, TRUE),
  ('Oversized T-Shirts',     'oversized-t-shirts','men', 21, TRUE),
  ('Full Sleeve T-Shirts',   'full-sleeve-tees',  'men', 22, TRUE),
  ('Henley & Graphic Tees',  'henley-tees',       'men', 23, TRUE),
  ('Chinos',                 'chinos',            'men', 24, TRUE),
  ('Cargo Pants',            'cargo',             'men', 25, TRUE),
  ('Formal Trousers',        'formal-trousers',   'men', 26, TRUE),
  ('Joggers',                'joggers',           'men', 27, TRUE),
  ('Sweaters & Cardigans',   'sweaters',          'men', 28, TRUE),
  ('Denim & Bomber Jackets', 'bomber-jackets',    'men', 29, TRUE),
  ('Suits & Tuxedos',        'suits-tuxedos',     'men', 30, TRUE),
  ('Nehru Jackets',          'nehru-jackets',     'men', 31, TRUE),
  ('Sherwani & Indo-Western','sherwani',          'men', 32, TRUE),
  ('Pathani Suits',          'pathani-suits',     'men', 33, TRUE),
  ('Ethnic Wear',            'men-ethnic-wear',   'men', 34, TRUE),
  ('Men Footwear',           'men-footwear',      'men', 35, TRUE),
  ('Watches & Belts',        'men-belts-watches', 'men', 36, TRUE)
ON CONFLICT (slug) DO UPDATE SET
  gender = COALESCE(src_categories.gender, EXCLUDED.gender),
  is_active = TRUE;

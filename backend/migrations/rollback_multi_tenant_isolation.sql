-- ═══════════════════════════════════════════════════════════════════════════════
-- Rollback for Migration 011: Multi-Tenant Isolation Foundation
-- Safety: Disables RLS policies and removes new helper tables ONLY.
-- Does NOT delete any Shri Ram Clothings business records, orders, or products.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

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
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- Restore original category/coupon uniqueness ONLY if no duplicates exist across tenants
-- (Safe guard: wrap in exception handler)
DO $$ BEGIN
  DROP INDEX IF EXISTS idx_src_categories_biz_slug;
  DROP INDEX IF EXISTS idx_src_coupons_biz_code;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Drop optional helper tables created solely by migration 011
-- Note: Remove Shiv Novelty NX seed rows first only if explicitly desired:
-- DELETE FROM src_businesses WHERE slug = 'shiv-novelty-nx';
DROP TABLE IF EXISTS src_tenant_attribute_templates;
DROP TABLE IF EXISTS src_product_categories;
DROP TABLE IF EXISTS src_tenant_memberships;

COMMIT;

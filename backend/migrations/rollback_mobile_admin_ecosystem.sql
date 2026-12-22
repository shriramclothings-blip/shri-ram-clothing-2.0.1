-- ============================================================================
-- Rollback: Mobile Admin App Ecosystem
-- Cleanly reverses add_mobile_admin_ecosystem.sql without affecting website/POS data
-- ============================================================================

DROP TABLE IF EXISTS src_mobile_refresh_tokens;
DROP TABLE IF EXISTS src_fcm_devices;
DROP TABLE IF EXISTS src_business_events;

DROP INDEX IF EXISTS idx_invoice_downloads_sale;
ALTER TABLE src_invoice_downloads DROP COLUMN IF EXISTS channel;
ALTER TABLE src_invoice_downloads DROP COLUMN IF EXISTS customer_phone;
ALTER TABLE src_invoice_downloads DROP COLUMN IF EXISTS customer_name;
ALTER TABLE src_invoice_downloads DROP COLUMN IF EXISTS sale_id;

DELETE FROM src_role_permissions
WHERE permission_id IN (
  SELECT id FROM src_permissions WHERE name IN ('mobile.access', 'mobile.scan', 'mobile.view_stats')
);
DELETE FROM src_permissions WHERE name IN ('mobile.access', 'mobile.scan', 'mobile.view_stats');

DELETE FROM src_migrations WHERE name = 'add_mobile_admin_ecosystem.sql';

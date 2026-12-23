-- =============================================================================
-- ROLLBACK: CENTRALIZED ID CARD MANAGEMENT & VERIFICATION SYSTEM
-- Cleanly removes ID card tables & seeded permissions without touching core users
-- =============================================================================

DROP TABLE IF EXISTS src_id_card_audit_logs CASCADE;
DROP TABLE IF EXISTS src_id_card_verification_logs CASCADE;
DROP TABLE IF EXISTS src_id_cards CASCADE;
DROP TABLE IF EXISTS src_id_card_templates CASCADE;
DROP TABLE IF EXISTS src_id_card_categories CASCADE;
DROP TABLE IF EXISTS src_id_card_settings CASCADE;

DELETE FROM src_role_permissions
WHERE permission_id IN (
  SELECT id FROM src_permissions WHERE name LIKE 'id_cards.%'
);

DELETE FROM src_permissions WHERE name LIKE 'id_cards.%';

DELETE FROM src_migrations WHERE name = 'add_centralized_id_card_system.sql';

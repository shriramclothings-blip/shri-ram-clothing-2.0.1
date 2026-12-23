-- =============================================================================
-- ROLLBACK: EMPLOYEE PRIVILEGE PROGRAM
-- =============================================================================

DROP TABLE IF EXISTS src_employee_benefit_audit_logs CASCADE;
DROP TABLE IF EXISTS src_employee_benefit_transactions CASCADE;
DROP TABLE IF EXISTS src_employee_privilege_settings CASCADE;

DELETE FROM src_role_permissions
WHERE permission_id IN (SELECT id FROM src_permissions WHERE name LIKE 'employee_benefits.%');

DELETE FROM src_permissions WHERE name LIKE 'employee_benefits.%';

DELETE FROM src_migrations WHERE name = 'add_employee_privilege_program.sql';

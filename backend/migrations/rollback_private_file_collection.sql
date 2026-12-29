-- Rollback migration for Private File Collection & Customer Document Transfer
-- Safe: only drops tables introduced by add_private_file_collection.sql.

DROP TABLE IF EXISTS private_file_upload_chunks CASCADE;
DROP TABLE IF EXISTS private_file_activity_logs CASCADE;
DROP TABLE IF EXISTS private_file_uploads CASCADE;
DROP TABLE IF EXISTS private_file_submissions CASCADE;
DROP TABLE IF EXISTS private_file_requirements CASCADE;
DROP TABLE IF EXISTS private_file_requests CASCADE;
DROP TABLE IF EXISTS private_file_templates CASCADE;
DROP TABLE IF EXISTS private_file_settings CASCADE;

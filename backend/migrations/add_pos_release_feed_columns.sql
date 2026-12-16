-- Add CI/CD release tracking, unique release_number, and electron-updater latest.yml feed metadata
ALTER TABLE src_app_releases ADD COLUMN IF NOT EXISTS release_number VARCHAR(64);
ALTER TABLE src_app_releases ADD COLUMN IF NOT EXISTS yml_url TEXT;
ALTER TABLE src_app_releases ADD COLUMN IF NOT EXISTS github_tag VARCHAR(100);
ALTER TABLE src_app_releases ADD COLUMN IF NOT EXISTS commit_sha VARCHAR(64);

-- Backfill unique release_number on existing releases
UPDATE src_app_releases
SET release_number = 'SRC-REL-' || LPAD(id::text, 4, '0')
WHERE release_number IS NULL;

-- Remove broken orphan test row without any binary attached if v1.0.0 exists
DELETE FROM src_app_releases
WHERE version = '1.1.2'
  AND installer_url IS NULL
  AND portable_url IS NULL;

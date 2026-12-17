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

-- Ensure POS v1.0.2 Luxury UI release is registered with verified SHA-512 & byte size
INSERT INTO src_app_releases
  (business_id, version, release_number, platform, channel, sha512_checksum, file_size_bytes,
   release_notes, rollout_percentage, rollout_stage, is_active, created_at, updated_at)
VALUES
  (1, '1.0.2', 'SRC-REL-0002', 'win32', 'stable',
   'hz08bIka5IjpGylQ1HB5pcVOzioTT1aT4mCHisWqEnrN+dauUG3l25MzhjNRRa+CIudCwzJ1zGhLO9HM6F0paA==',
   85039604,
   'v1.0.2 Luxury Obsidian & Warm Gold UI Redesign, inline cart size selector, fullscreen toggle, and synchronized OTA updater',
   100, 'all', TRUE, NOW(), NOW())
ON CONFLICT (version) DO UPDATE SET
  release_number = COALESCE(src_app_releases.release_number, EXCLUDED.release_number),
  sha512_checksum = COALESCE(EXCLUDED.sha512_checksum, src_app_releases.sha512_checksum),
  file_size_bytes = CASE WHEN EXCLUDED.file_size_bytes > 0 THEN EXCLUDED.file_size_bytes ELSE src_app_releases.file_size_bytes END,
  release_notes = COALESCE(NULLIF(EXCLUDED.release_notes, ''), src_app_releases.release_notes),
  is_active = TRUE,
  updated_at = NOW();

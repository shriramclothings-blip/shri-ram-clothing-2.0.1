-- ============================================================================
-- Migration: Mobile App Self-Update Releases & Product Price Helper Indexes
-- Reversible: See rollback_mobile_releases_and_pricing.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS src_mobile_app_releases (
  id              SERIAL PRIMARY KEY,
  version_name    VARCHAR(40) NOT NULL,
  version_code    INTEGER NOT NULL,
  release_number  VARCHAR(40) UNIQUE NOT NULL,
  github_tag      VARCHAR(80),
  commit_sha      VARCHAR(80),
  apk_url         TEXT NOT NULL,
  sha256_checksum VARCHAR(128),
  file_size_bytes BIGINT DEFAULT 0,
  release_notes   TEXT,
  is_mandatory    BOOLEAN NOT NULL DEFAULT FALSE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mobile_releases_code ON src_mobile_app_releases(version_code DESC);
CREATE INDEX IF NOT EXISTS idx_mobile_releases_active ON src_mobile_app_releases(is_active, id DESC);

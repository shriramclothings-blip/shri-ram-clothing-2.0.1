-- ═══════════════════════════════════════════════════════════════════════════════
-- Shri Ram Clothings — Private File Collection & Customer Document Transfer
-- Migration: add_private_file_collection.sql
-- Independent tables only. Does NOT alter any existing production tables.
-- ═══════════════════════════════════════════════════════════════════════════════

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 1. Collection Requests
CREATE TABLE IF NOT EXISTS private_file_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code VARCHAR(32) UNIQUE NOT NULL,
  token_hash VARCHAR(64) UNIQUE NOT NULL,
  token_encrypted TEXT,
  token_prefix VARCHAR(12),
  customer_name VARCHAR(200) NOT NULL,
  customer_mobile VARCHAR(30) NOT NULL,
  customer_email VARCHAR(180),
  customer_ref_id VARCHAR(100),
  order_ref_id VARCHAR(100),
  title VARCHAR(250) NOT NULL,
  instructions TEXT,
  internal_notes TEXT,
  status VARCHAR(40) NOT NULL DEFAULT 'link_generated'
    CHECK (status IN (
      'draft',
      'link_generated',
      'link_opened',
      'uploading',
      'partially_submitted',
      'submitted',
      'under_review',
      'additional_documents_required',
      'approved',
      'rejected',
      'completed',
      'expired',
      'revoked'
    )),
  max_files INTEGER NOT NULL DEFAULT 10 CHECK (max_files >= 1 AND max_files <= 200),
  max_file_size_mb NUMERIC(8,2) NOT NULL DEFAULT 25 CHECK (max_file_size_mb > 0 AND max_file_size_mb <= 500),
  allowed_extensions JSONB NOT NULL DEFAULT '["pdf","doc","docx","xls","xlsx","csv","txt","jpg","jpeg","png","webp","heic","zip","rar","mp4","mov"]'::jsonb,
  password_hash VARCHAR(255),
  password_protected BOOLEAN NOT NULL DEFAULT FALSE,
  link_disabled BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  revoke_reason TEXT,
  first_opened_at TIMESTAMPTZ,
  last_opened_at TIMESTAMPTZ,
  open_count INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  expiry_warning_sent_at TIMESTAMPTZ,
  last_emailed_at TIMESTAMPTZ,
  email_sent_count INTEGER NOT NULL DEFAULT 0,
  last_notified_at TIMESTAMPTZ,
  current_batch_number INTEGER NOT NULL DEFAULT 1,
  total_files_count INTEGER NOT NULL DEFAULT 0,
  total_storage_bytes BIGINT NOT NULL DEFAULT 0,
  business_id INTEGER REFERENCES src_businesses(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  template_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pfc_requests_status ON private_file_requests(status);
CREATE INDEX IF NOT EXISTS idx_pfc_requests_expires_at ON private_file_requests(expires_at);
CREATE INDEX IF NOT EXISTS idx_pfc_requests_created_at ON private_file_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pfc_requests_customer_mobile ON private_file_requests(customer_mobile);
CREATE INDEX IF NOT EXISTS idx_pfc_requests_order_ref_id ON private_file_requests(order_ref_id);
CREATE INDEX IF NOT EXISTS idx_pfc_requests_request_code ON private_file_requests(request_code);
CREATE INDEX IF NOT EXISTS idx_pfc_requests_submitted_at ON private_file_requests(submitted_at DESC);

-- 2. Required Documents per Request
CREATE TABLE IF NOT EXISTS private_file_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES private_file_requests(id) ON DELETE CASCADE,
  label VARCHAR(200) NOT NULL,
  description TEXT,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  is_additional BOOLEAN NOT NULL DEFAULT FALSE,
  round_number INTEGER NOT NULL DEFAULT 1,
  replacement_for_file_id UUID,
  allowed_extensions JSONB,
  status VARCHAR(30) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'uploaded', 'verified', 'rejected', 'replacement_requested')),
  admin_reason TEXT,
  due_at TIMESTAMPTZ,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pfc_requirements_request_id ON private_file_requirements(request_id);
CREATE INDEX IF NOT EXISTS idx_pfc_requirements_status ON private_file_requirements(status);

-- 3. Submission Batches
CREATE TABLE IF NOT EXISTS private_file_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES private_file_requests(id) ON DELETE CASCADE,
  batch_number INTEGER NOT NULL DEFAULT 1,
  submission_type VARCHAR(30) NOT NULL DEFAULT 'initial'
    CHECK (submission_type IN ('initial', 'additional', 'replacement')),
  status VARCHAR(30) NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'submitted', 'under_review', 'approved', 'rejected')),
  customer_note TEXT,
  files_count INTEGER NOT NULL DEFAULT 0,
  total_bytes BIGINT NOT NULL DEFAULT 0,
  client_ip VARCHAR(64),
  user_agent TEXT,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pfc_submissions_request_id ON private_file_submissions(request_id, batch_number DESC);

-- 4. Uploaded Files (metadata + private storage references only — NO binary blobs)
CREATE TABLE IF NOT EXISTS private_file_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES private_file_requests(id) ON DELETE CASCADE,
  requirement_id UUID REFERENCES private_file_requirements(id) ON DELETE SET NULL,
  submission_id UUID REFERENCES private_file_submissions(id) ON DELETE SET NULL,
  batch_number INTEGER NOT NULL DEFAULT 1,
  original_filename VARCHAR(300) NOT NULL,
  stored_filename VARCHAR(300) NOT NULL,
  file_extension VARCHAR(20) NOT NULL,
  declared_mime_type VARCHAR(150),
  detected_mime_type VARCHAR(150),
  file_category VARCHAR(30) NOT NULL DEFAULT 'other'
    CHECK (file_category IN ('document', 'image', 'archive', 'video', 'other')),
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes >= 0),
  sha256_checksum VARCHAR(64) NOT NULL,
  storage_provider VARCHAR(30) NOT NULL
    CHECK (storage_provider IN ('cloudinary_private', 'local_private')),
  storage_key TEXT NOT NULL,
  storage_resource_type VARCHAR(30) DEFAULT 'raw',
  storage_format VARCHAR(30),
  storage_version VARCHAR(30),
  scan_status VARCHAR(30) NOT NULL DEFAULT 'passed'
    CHECK (scan_status IN ('passed', 'pending', 'quarantined', 'flagged', 'skipped')),
  scan_detail TEXT,
  verification_status VARCHAR(30) NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected', 'replacement_requested')),
  rejection_reason TEXT,
  internal_note TEXT,
  is_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  deleted_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  reviewed_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  uploaded_ip VARCHAR(64),
  uploaded_user_agent TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pfc_uploads_request_id ON private_file_uploads(request_id);
CREATE INDEX IF NOT EXISTS idx_pfc_uploads_requirement_id ON private_file_uploads(requirement_id);
CREATE INDEX IF NOT EXISTS idx_pfc_uploads_submission_id ON private_file_uploads(submission_id);
CREATE INDEX IF NOT EXISTS idx_pfc_uploads_uploaded_at ON private_file_uploads(uploaded_at DESC);
CREATE INDEX IF NOT EXISTS idx_pfc_uploads_verification ON private_file_uploads(verification_status);
CREATE INDEX IF NOT EXISTS idx_pfc_uploads_not_deleted ON private_file_uploads(is_deleted) WHERE is_deleted = FALSE;

-- 5. Activity / Audit Logs
CREATE TABLE IF NOT EXISTS private_file_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES private_file_requests(id) ON DELETE CASCADE,
  file_id UUID REFERENCES private_file_uploads(id) ON DELETE SET NULL,
  actor_type VARCHAR(20) NOT NULL CHECK (actor_type IN ('admin', 'customer', 'system')),
  actor_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  event_type VARCHAR(60) NOT NULL,
  description TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pfc_activity_request_id ON private_file_activity_logs(request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pfc_activity_event_type ON private_file_activity_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_pfc_activity_created_at ON private_file_activity_logs(created_at DESC);

-- 6. Request Templates
CREATE TABLE IF NOT EXISTS private_file_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(160) UNIQUE NOT NULL,
  title VARCHAR(250) NOT NULL,
  description TEXT,
  instructions TEXT,
  requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_files INTEGER NOT NULL DEFAULT 10,
  max_file_size_mb NUMERIC(8,2) NOT NULL DEFAULT 25,
  default_expiry_hours INTEGER NOT NULL DEFAULT 72,
  allowed_extensions JSONB NOT NULL DEFAULT '["pdf","doc","docx","xls","xlsx","csv","txt","jpg","jpeg","png","webp","heic","zip","rar","mp4","mov"]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. System Settings (Singleton)
CREATE TABLE IF NOT EXISTS private_file_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  default_max_files INTEGER NOT NULL DEFAULT 10,
  default_max_file_size_mb NUMERIC(8,2) NOT NULL DEFAULT 25,
  default_expiry_hours INTEGER NOT NULL DEFAULT 72,
  max_total_storage_mb NUMERIC(12,2) NOT NULL DEFAULT 10240,
  retention_days INTEGER NOT NULL DEFAULT 90,
  signed_url_ttl_seconds INTEGER NOT NULL DEFAULT 300,
  allowed_extensions JSONB NOT NULL DEFAULT '["pdf","doc","docx","xls","xlsx","csv","txt","jpg","jpeg","png","webp","heic","zip","rar","mp4","mov"]'::jsonb,
  storage_preference VARCHAR(30) NOT NULL DEFAULT 'auto'
    CHECK (storage_preference IN ('auto', 'cloudinary_private', 'local_private')),
  enable_malware_scan BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_open BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_upload_start BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_file_upload BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_submit BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_additional_submit BOOLEAN NOT NULL DEFAULT TRUE,
  notify_before_expiry BOOLEAN NOT NULL DEFAULT TRUE,
  expiry_warning_hours INTEGER NOT NULL DEFAULT 12,
  auto_email_on_create BOOLEAN NOT NULL DEFAULT TRUE,
  auto_notify_customer_user BOOLEAN NOT NULL DEFAULT TRUE,
  admin_notification_emails TEXT DEFAULT '',
  whatsapp_share_template TEXT DEFAULT 'Hello {{customer_name}}, please upload the requested documents for "{{title}}" securely using this private link: {{link}} (Valid until: {{expires_at}}). — Shri Ram Clothings',
  email_share_subject_template TEXT DEFAULT 'Document Submission Request — {{title}} | Shri Ram Clothings',
  email_share_body_template TEXT DEFAULT 'Dear {{customer_name}},

Please securely submit the required documents for "{{title}}" using the private upload link below:

{{link}}

This link is private, requires no login, and expires on {{expires_at}}.

Regards,
Shri Ram Clothings',
  updated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO private_file_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 8. Chunked / Resumable Upload Sessions
CREATE TABLE IF NOT EXISTS private_file_upload_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES private_file_requests(id) ON DELETE CASCADE,
  requirement_id UUID REFERENCES private_file_requirements(id) ON DELETE SET NULL,
  original_filename VARCHAR(300) NOT NULL,
  file_extension VARCHAR(20) NOT NULL,
  declared_mime_type VARCHAR(150),
  expected_size_bytes BIGINT NOT NULL,
  total_chunks INTEGER NOT NULL CHECK (total_chunks >= 1 AND total_chunks <= 500),
  received_chunks JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'uploading'
    CHECK (status IN ('uploading', 'completed', 'aborted')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pfc_chunks_request_id ON private_file_upload_chunks(request_id);
CREATE INDEX IF NOT EXISTS idx_pfc_chunks_expires_at ON private_file_upload_chunks(expires_at);

-- Seed Default Request Templates (idempotent)
INSERT INTO private_file_templates (name, title, description, instructions, requirements, max_files, max_file_size_mb, default_expiry_hours, is_system)
VALUES
  (
    'Payment Verification',
    'Payment Verification',
    'Verify UPI, NEFT/IMPS, or card payment proofs for an order.',
    'Please upload clear screenshots or PDF receipts showing the transaction ID, amount, date, and payee details.',
    '[{"label":"Payment screenshot","description":"Full screenshot showing transaction ID and status","is_required":true},{"label":"Transaction receipt","description":"Official bank or UPI receipt","is_required":true},{"label":"Bank statement","description":"Optional excerpt showing the debit entry","is_required":false}]'::jsonb,
    6, 20, 48, TRUE
  ),
  (
    'Order Verification',
    'Order Verification',
    'Confirm customer identity or address proof for high-value orders.',
    'Please upload the requested verification documents clearly without cropping important details.',
    '[{"label":"Order confirmation / bill copy","description":"Copy of order receipt or bill","is_required":true},{"label":"Identity proof (masked)","description":"Government ID with sensitive digits masked","is_required":true}]'::jsonb,
    5, 15, 48, TRUE
  ),
  (
    'Product Exchange',
    'Product Exchange Verification',
    'Collect photos and invoice to approve size or product exchange.',
    'Please capture well-lit photographs showing the unused item, intact price tags, packaging, and original invoice.',
    '[{"label":"Product photographs","description":"Front, back, and tag photographs","is_required":true},{"label":"Original invoice","description":"Clear photo or PDF of invoice","is_required":true},{"label":"Package photographs","description":"Condition of outer and inner packaging","is_required":true}]'::jsonb,
    10, 25, 72, TRUE
  ),
  (
    'Return Verification',
    'Return Verification',
    'Verify returned product condition and shipping evidence.',
    'Please upload clear photographs/video of the item, tags, packaging, and courier handover receipt if available.',
    '[{"label":"Item condition photos/video","description":"Clear photos or short unboxing/condition video","is_required":true},{"label":"Original invoice","description":"Invoice copy matching the order ID","is_required":true},{"label":"Packaging & label photo","description":"Shipping label and box condition","is_required":false}]'::jsonb,
    12, 50, 72, TRUE
  ),
  (
    'Customer Complaint Evidence',
    'Customer Complaint Evidence',
    'Collect supporting evidence for damaged, missing, or defective item complaints.',
    'Please upload unboxing video or clear close-up photographs showing the issue along with the outer shipping label.',
    '[{"label":"Issue close-up photographs","description":"Close-up shots of defect or damage","is_required":true},{"label":"Unboxing video","description":"Short MP4/MOV video showing package opening","is_required":false},{"label":"Shipping label photo","description":"Clear photo of parcel label","is_required":true}]'::jsonb,
    12, 75, 72, TRUE
  )
ON CONFLICT (name) DO NOTHING;

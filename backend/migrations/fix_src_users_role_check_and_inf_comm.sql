-- Ensure src_users_role_check always allows 'influencer' and every ERP / warehouse / shipment / support role
ALTER TABLE src_users DROP CONSTRAINT IF EXISTS src_users_role_check;
ALTER TABLE src_users ADD CONSTRAINT src_users_role_check
  CHECK (role IN (
    'user','seller','admin','super_admin',
    'business_owner','store_admin','store_manager',
    'cashier','warehouse_manager','accountant','employee',
    'influencer','warehouse_staff','shipment_manager',
    'support_staff','returns_staff','staff','manager','auditor'
  ));

-- Ensure soft-delete & extended influencer columns exist across all replicas
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS upi_qr_url TEXT;
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS personal_ref_code VARCHAR(32);
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS promo_code VARCHAR(40);
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS tier VARCHAR(30) DEFAULT 'standard';
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS daily_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS last_daily_digest_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inf_profiles_personal_ref ON src_inf_profiles(personal_ref_code) WHERE personal_ref_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_inf_profiles_promo_code ON src_inf_profiles(UPPER(promo_code)) WHERE promo_code IS NOT NULL;

-- Influencer dual-channel (WhatsApp + Email) audit & communication log
CREATE TABLE IF NOT EXISTS src_inf_comm_logs (
  id              SERIAL PRIMARY KEY,
  influencer_id   INTEGER REFERENCES src_inf_profiles(id) ON DELETE CASCADE,
  event_type      VARCHAR(80) NOT NULL,
  channel         VARCHAR(20) NOT NULL CHECK (channel IN ('email','whatsapp','system')),
  recipient       VARCHAR(220),
  subject         VARCHAR(250),
  message_preview TEXT,
  status          VARCHAR(20) NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','skipped','failed')),
  error_message   TEXT,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by      INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inf_comm_logs_inf ON src_inf_comm_logs(influencer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inf_comm_logs_evt ON src_inf_comm_logs(event_type, created_at DESC);

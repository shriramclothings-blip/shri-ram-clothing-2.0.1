-- Add upi_qr_url to src_inf_profiles (stores Cloudinary URL of uploaded QR image)
ALTER TABLE src_inf_profiles ADD COLUMN IF NOT EXISTS upi_qr_url TEXT;

-- Influencer withdrawal requests table
CREATE TABLE IF NOT EXISTS src_inf_withdrawal_requests (
  id               SERIAL PRIMARY KEY,
  influencer_id    INTEGER NOT NULL REFERENCES src_inf_profiles(id) ON DELETE CASCADE,
  amount           NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method   VARCHAR(50),
  payment_details  JSONB    NOT NULL DEFAULT '{}',
  notes            TEXT     NOT NULL DEFAULT '',
  status           VARCHAR(30) NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','approved','processing','paid','rejected','cancelled')),
  admin_note       TEXT     NOT NULL DEFAULT '',
  transaction_ref  VARCHAR(200) NOT NULL DEFAULT '',
  processed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add processed_at column if table already exists (for existing installations)
ALTER TABLE src_inf_withdrawal_requests ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_inf_wr_influencer ON src_inf_withdrawal_requests(influencer_id);
CREATE INDEX IF NOT EXISTS idx_inf_wr_status     ON src_inf_withdrawal_requests(status);
CREATE INDEX IF NOT EXISTS idx_inf_wr_created    ON src_inf_withdrawal_requests(created_at DESC);

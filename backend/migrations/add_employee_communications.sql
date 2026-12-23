-- Enterprise Employee Dual-Channel Communications, Notice Board & Preferences
CREATE TABLE IF NOT EXISTS src_employee_comm_logs (
  id              SERIAL PRIMARY KEY,
  employee_id     INT REFERENCES src_users(id) ON DELETE SET NULL,
  employee_name   VARCHAR(180),
  employee_code   VARCHAR(60),
  event_type      VARCHAR(80) NOT NULL,
  channel         VARCHAR(20) NOT NULL, -- 'email' | 'whatsapp'
  recipient       VARCHAR(255),
  subject         VARCHAR(255),
  message_preview TEXT,
  status          VARCHAR(30) NOT NULL DEFAULT 'sent', -- 'sent' | 'failed' | 'skipped' | 'queued'
  error_message   TEXT,
  has_attachment  BOOLEAN NOT NULL DEFAULT FALSE,
  attachment_name VARCHAR(180),
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by      INT REFERENCES src_users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_comm_emp ON src_employee_comm_logs (employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emp_comm_event ON src_employee_comm_logs (event_type, channel, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emp_comm_status ON src_employee_comm_logs (status, created_at DESC);

CREATE TABLE IF NOT EXISTS src_employee_notices (
  id                  SERIAL PRIMARY KEY,
  notice_ref          VARCHAR(40) UNIQUE NOT NULL,
  title               VARCHAR(240) NOT NULL,
  category            VARCHAR(40) NOT NULL DEFAULT 'announcement',
  priority            VARCHAR(20) NOT NULL DEFAULT 'normal', -- 'normal' | 'important' | 'urgent'
  body                TEXT NOT NULL,
  target_scope        VARCHAR(30) NOT NULL DEFAULT 'all', -- 'all' | 'department' | 'branch' | 'role' | 'selected'
  target_value        VARCHAR(120),
  target_employee_ids INT[] NOT NULL DEFAULT '{}',
  send_email          BOOLEAN NOT NULL DEFAULT TRUE,
  send_whatsapp       BOOLEAN NOT NULL DEFAULT TRUE,
  email_sent_count    INT NOT NULL DEFAULT 0,
  wa_sent_count       INT NOT NULL DEFAULT 0,
  failed_count        INT NOT NULL DEFAULT 0,
  created_by          INT REFERENCES src_users(id) ON DELETE SET NULL,
  created_by_name     VARCHAR(180),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS src_employee_notice_reads (
  notice_id       INT NOT NULL REFERENCES src_employee_notices(id) ON DELETE CASCADE,
  employee_id     INT NOT NULL REFERENCES src_users(id) ON DELETE CASCADE,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notice_id, employee_id)
);

ALTER TABLE src_users
  ADD COLUMN IF NOT EXISTS emp_email_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS emp_whatsapp_opt_in BOOLEAN NOT NULL DEFAULT TRUE;

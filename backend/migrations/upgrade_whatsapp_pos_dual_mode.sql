-- Enterprise Dual-Mode WhatsApp (System Server + Per-Device POS QR Pairing)
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS instance_type VARCHAR(30) DEFAULT 'system';
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS device_code VARCHAR(64);
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS store_id INTEGER;
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS counter_id INTEGER;
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS owner_name VARCHAR(150);
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS last_error TEXT;
ALTER TABLE wa_instances ADD COLUMN IF NOT EXISTS session_restored_at TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_wa_instances_device_code ON wa_instances(device_code);

ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS wa_mode VARCHAR(30) DEFAULT 'auto_fallback';
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS wa_instance_name VARCHAR(100);
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS wa_auto_send_invoice BOOLEAN DEFAULT FALSE;
ALTER TABLE src_pos_devices ADD COLUMN IF NOT EXISTS wa_custom_footer TEXT;

-- Ensure default system instance exists
INSERT INTO wa_instances (instance_name, status, is_active, is_default, instance_type)
VALUES ('default', 'disconnected', TRUE, TRUE, 'system')
ON CONFLICT (instance_name) DO UPDATE SET
  is_default = CASE
    WHEN EXISTS (SELECT 1 FROM wa_instances WHERE is_default = TRUE AND instance_name != 'default') THEN wa_instances.is_default
    ELSE TRUE
  END;

-- Ensure business identity is strictly Shri Ram Clothings in WhatsApp settings
UPDATE wa_settings
SET setting_value = 'Shri Ram Clothings', updated_at = CURRENT_TIMESTAMP
WHERE setting_key = 'wa_business_name'
  AND (setting_value IS NULL OR setting_value ILIKE '%noren%');

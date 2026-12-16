-- Backward-compatible migration: Per-Store and Per-POS-Counter Billing Addresses + Order/Invoice Snapshots

ALTER TABLE src_stores ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE src_stores ADD COLUMN IF NOT EXISTS state VARCHAR(100);
ALTER TABLE src_stores ADD COLUMN IF NOT EXISTS pincode VARCHAR(20);
ALTER TABLE src_stores ADD COLUMN IF NOT EXISTS phone VARCHAR(30);
ALTER TABLE src_stores ADD COLUMN IF NOT EXISTS email VARCHAR(150);

ALTER TABLE src_pos_counters ADD COLUMN IF NOT EXISTS billing_address TEXT;
ALTER TABLE src_pos_counters ADD COLUMN IF NOT EXISTS city VARCHAR(120);
ALTER TABLE src_pos_counters ADD COLUMN IF NOT EXISTS state VARCHAR(120);
ALTER TABLE src_pos_counters ADD COLUMN IF NOT EXISTS pincode VARCHAR(20);
ALTER TABLE src_pos_counters ADD COLUMN IF NOT EXISTS phone VARCHAR(30);

ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS store_name VARCHAR(200);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS counter_name VARCHAR(150);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS billing_counter_address TEXT;

ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS counter_name VARCHAR(150);
ALTER TABLE src_erp_sales ADD COLUMN IF NOT EXISTS billing_counter_address TEXT;

-- Ensure default primary store has verified Shri Ram Clothings Bharuch headquarters if address is empty
UPDATE src_stores
SET address = 'Silver Square Link, Near Sravan Choukdi',
    city = COALESCE(NULLIF(city, ''), 'Bharuch'),
    state = COALESCE(NULLIF(state, ''), 'Gujarat'),
    pincode = COALESCE(NULLIF(pincode, ''), '392001'),
    phone = COALESCE(NULLIF(phone, ''), '+91 79846 26447'),
    email = COALESCE(NULLIF(email, ''), 'support@shriramclothings.in'),
    updated_at = NOW()
WHERE (address IS NULL OR TRIM(address) = '');

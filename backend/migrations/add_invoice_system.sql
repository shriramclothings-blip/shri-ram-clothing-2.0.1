-- Invoice System Migration
-- Adds comprehensive invoice tracking with unique IDs, QR codes, and admin features

-- ══════════════════════════════════════════════════════════════════════════════
-- 1. Add invoice tracking columns to orders table
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='src_orders' AND column_name='invoice_number') THEN
    ALTER TABLE src_orders ADD COLUMN invoice_number VARCHAR(20) UNIQUE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='src_orders' AND column_name='invoice_generated_at') THEN
    ALTER TABLE src_orders ADD COLUMN invoice_generated_at TIMESTAMP;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='src_orders' AND column_name='invoice_token') THEN
    ALTER TABLE src_orders ADD COLUMN invoice_token VARCHAR(255) UNIQUE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='src_orders' AND column_name='invoice_qr_data') THEN
    ALTER TABLE src_orders ADD COLUMN invoice_qr_data TEXT;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 2. Create invoice downloads tracking table
-- ══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS src_invoice_downloads (
  id SERIAL PRIMARY KEY,
  order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
  invoice_number VARCHAR(20) NOT NULL,
  downloaded_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  download_type VARCHAR(20) NOT NULL CHECK (download_type IN ('pdf', 'email', 'whatsapp', 'admin')),
  ip_address VARCHAR(60),
  user_agent TEXT,
  downloaded_at TIMESTAMP DEFAULT NOW(),
  CONSTRAINT fk_order FOREIGN KEY (order_id) REFERENCES src_orders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invoice_downloads_order ON src_invoice_downloads(order_id);
CREATE INDEX IF NOT EXISTS idx_invoice_downloads_invoice_num ON src_invoice_downloads(invoice_number);
CREATE INDEX IF NOT EXISTS idx_invoice_downloads_date ON src_invoice_downloads(downloaded_at);

-- ══════════════════════════════════════════════════════════════════════════════
-- 3. Create invoice admin actions log
-- ══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS src_invoice_admin_logs (
  id SERIAL PRIMARY KEY,
  admin_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
  invoice_number VARCHAR(20) NOT NULL,
  order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
  action VARCHAR(50) NOT NULL,
  details JSONB,
  ip_address VARCHAR(60),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_admin_logs_invoice ON src_invoice_admin_logs(invoice_number);
CREATE INDEX IF NOT EXISTS idx_invoice_admin_logs_admin ON src_invoice_admin_logs(admin_id);
CREATE INDEX IF NOT EXISTS idx_invoice_admin_logs_date ON src_invoice_admin_logs(created_at);

-- ══════════════════════════════════════════════════════════════════════════════
-- 4. Create company/brand settings table for invoice branding
-- ══════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS src_company_settings (
  id SERIAL PRIMARY KEY,
  company_name VARCHAR(255) DEFAULT 'NOREN Fashion',
  company_tagline VARCHAR(255) DEFAULT 'Premium Fashion & Lifestyle',
  logo_url TEXT,
  signature_url TEXT,
  address TEXT DEFAULT 'SURAT, GUJARAT - 395001, INDIA',
  phone VARCHAR(20) DEFAULT '+91 798 462 6447',
  email VARCHAR(100) DEFAULT 'supportnoren1@gmail.com',
  website VARCHAR(255) DEFAULT 'www.norenfastion.shop',
  gstin VARCHAR(20),
  pan VARCHAR(20),
  bank_name VARCHAR(100),
  bank_account VARCHAR(50),
  bank_ifsc VARCHAR(20),
  terms_conditions TEXT,
  invoice_footer TEXT DEFAULT 'Thank you for shopping with us!',
  invoice_prefix VARCHAR(10) DEFAULT 'INV',
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Insert default company settings if not exists
INSERT INTO src_company_settings (company_name, company_tagline, address, phone, email, website)
SELECT 'NOREN Fashion', 'Premium Fashion & Lifestyle', 'SURAT, GUJARAT - 395001, INDIA', 
       '+91 798 462 6447', 'supportnoren1@gmail.com', 'www.norenfastion.shop'
WHERE NOT EXISTS (SELECT 1 FROM src_company_settings);

-- ══════════════════════════════════════════════════════════════════════════════
-- 5. Create function to generate unique invoice numbers
-- ══════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS VARCHAR(20) AS $$
DECLARE
  prefix VARCHAR(10);
  timestamp_part VARCHAR(10);
  random_part VARCHAR(5);
  new_invoice_number VARCHAR(20);
  max_attempts INTEGER := 10;
  attempt INTEGER := 0;
BEGIN
  -- Get prefix from company settings
  SELECT invoice_prefix INTO prefix FROM src_company_settings LIMIT 1;
  IF prefix IS NULL THEN
    prefix := 'INV';
  END IF;
  
  -- Generate unique invoice number with retry logic
  LOOP
    -- Format: INV-YYMMDDXXXX (10 chars: INV-2401150001)
    timestamp_part := TO_CHAR(NOW(), 'YYMMDDHH24');
    random_part := LPAD(FLOOR(RANDOM() * 10000)::TEXT, 4, '0');
    new_invoice_number := prefix || '-' || timestamp_part || random_part;
    
    -- Check if exists
    IF NOT EXISTS (SELECT 1 FROM src_orders WHERE invoice_number = new_invoice_number) THEN
      RETURN new_invoice_number;
    END IF;
    
    attempt := attempt + 1;
    IF attempt >= max_attempts THEN
      RAISE EXCEPTION 'Failed to generate unique invoice number after % attempts', max_attempts;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- ══════════════════════════════════════════════════════════════════════════════
-- 6. Update existing orders to have invoice numbers (retroactive)
-- ══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  order_record RECORD;
  new_invoice_num VARCHAR(20);
BEGIN
  FOR order_record IN 
    SELECT id FROM src_orders 
    WHERE invoice_number IS NULL 
    AND payment_status = 'paid'
    ORDER BY created_at
  LOOP
    new_invoice_num := generate_invoice_number();
    UPDATE src_orders 
    SET invoice_number = new_invoice_num,
        invoice_generated_at = created_at
    WHERE id = order_record.id;
  END LOOP;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 7. Create trigger to auto-generate invoice numbers for new paid orders
-- ══════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION auto_generate_invoice()
RETURNS TRIGGER AS $$
BEGIN
  -- Generate invoice number when payment status changes to 'paid' and invoice doesn't exist
  IF NEW.payment_status = 'paid' AND NEW.invoice_number IS NULL THEN
    NEW.invoice_number := generate_invoice_number();
    NEW.invoice_generated_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_auto_generate_invoice ON src_orders;
CREATE TRIGGER trigger_auto_generate_invoice
  BEFORE INSERT OR UPDATE ON src_orders
  FOR EACH ROW
  EXECUTE FUNCTION auto_generate_invoice();

-- ══════════════════════════════════════════════════════════════════════════════
-- 8. Create indexes for performance
-- ══════════════════════════════════════════════════════════════════════════════
CREATE INDEX IF NOT EXISTS idx_orders_invoice_number ON src_orders(invoice_number);
CREATE INDEX IF NOT EXISTS idx_orders_invoice_token ON src_orders(invoice_token);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON src_orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_user_payment_status ON src_orders(user_id, payment_status);

-- ══════════════════════════════════════════════════════════════════════════════
-- Migration Complete
-- ══════════════════════════════════════════════════════════════════════════════

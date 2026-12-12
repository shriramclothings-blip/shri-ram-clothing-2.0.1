-- Add missing sequences for shipment portal
-- Run this if sequences are missing

-- Manifest ID sequence (if not exists)
DO $$ BEGIN
  CREATE SEQUENCE IF NOT EXISTS manifest_id_seq START WITH 1 INCREMENT BY 1;
  EXCEPTION WHEN duplicate_table THEN NULL;
END $$;

-- Return shipment ID sequence (if not exists)
DO $$ BEGIN
  CREATE SEQUENCE IF NOT EXISTS return_shipment_id_seq START WITH 1 INCREMENT BY 1;
  EXCEPTION WHEN duplicate_table THEN NULL;
END $$;

-- RTO shipment ID sequence (if not exists)
DO $$ BEGIN
  CREATE SEQUENCE IF NOT EXISTS rto_shipment_id_seq START WITH 1 INCREMENT BY 1;
  EXCEPTION WHEN duplicate_table THEN NULL;
END $$;

SELECT 'Sequences created successfully' as status;

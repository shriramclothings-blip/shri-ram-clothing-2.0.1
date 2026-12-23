-- Migration: Allow 'qr_only' template_type and seed official "Print Only QR Code (Full Details)" system template

ALTER TABLE src_shipping_label_templates
  DROP CONSTRAINT IF EXISTS src_shipping_label_templates_template_type_check;

ALTER TABLE src_shipping_label_templates
  ADD CONSTRAINT src_shipping_label_templates_template_type_check
  CHECK (template_type IN ('large', 'mini', 'qr_only'));

INSERT INTO src_shipping_label_templates
  (template_key, name, description, template_type, preset_code, width_mm, height_mm, orientation, margin_mm, is_default, is_active, is_system, config)
VALUES
  (
    'qr_only',
    'Template F — Print Only QR Code (Full Data · All Sizes)',
    'Prints ONLY a high-contrast scannable QR code carrying complete shipping, consignee customer, delivery address, payment/COD, courier/AWB, package & item details across any label size.',
    'qr_only',
    'qr_square_75x75',
    75,
    75,
    'portrait',
    2.5,
    FALSE,
    TRUE,
    TRUE,
    '{"qrOnly":true,"embedFullData":true,"accentStyle":"monochrome"}'::jsonb
  )
ON CONFLICT (template_key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  template_type = 'qr_only',
  config = EXCLUDED.config,
  is_active = TRUE,
  updated_at = NOW();

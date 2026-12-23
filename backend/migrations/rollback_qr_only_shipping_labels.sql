-- Rollback for add_qr_only_shipping_labels.sql
DELETE FROM src_shipping_label_templates WHERE template_key = 'qr_only';

ALTER TABLE src_shipping_label_templates
  DROP CONSTRAINT IF EXISTS src_shipping_label_templates_template_type_check;

ALTER TABLE src_shipping_label_templates
  ADD CONSTRAINT src_shipping_label_templates_template_type_check
  CHECK (template_type IN ('large', 'mini'));

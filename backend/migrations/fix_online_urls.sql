-- Normalize any stored ID card verification QR URLs that captured localhost or comma-separated origins
UPDATE src_id_cards
SET qr_url = 'https://shriramclothings.in/verify/' || qr_token,
    updated_at = NOW()
WHERE qr_token IS NOT NULL
  AND qr_token <> ''
  AND (
    qr_url IS NULL
    OR qr_url LIKE '%localhost%'
    OR qr_url LIKE '%127.0.0.1%'
    OR qr_url LIKE '%,%'
    OR qr_url LIKE 'http://%'
  );

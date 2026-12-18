'use strict';

const crypto = require('crypto');

// Unambiguous uppercase alphanumeric characters (excludes I, L, O, 0, 1 for human readability on tags/bills)
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const ALPHANUM = LETTERS + DIGITS;

function randomChar(charset) {
  return charset[crypto.randomInt(0, charset.length)];
}

/**
 * Generates a shuffled 6-character alphanumeric candidate guaranteed to
 * contain at least 2 letters and 2 digits (non-sequential, unpredictable).
 */
function buildCandidateCode6() {
  const chars = [
    randomChar(LETTERS),
    randomChar(LETTERS),
    randomChar(DIGITS),
    randomChar(DIGITS),
    randomChar(ALPHANUM),
    randomChar(ALPHANUM),
  ];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Checks whether a value is already a valid 6-char mixed alphanumeric Product ID.
 */
function isValidProductCode6(code) {
  const normalized = String(code || '').trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(normalized) && /[A-Z]/.test(normalized) && /[0-9]/.test(normalized);
}

/**
 * Generates a globally unique 6-character alphanumeric Product ID verified
 * against both `src_products` and `src_erp_inventory_items`.
 */
async function generateUniqueProductCode(dbOrClient, maxAttempts = 40) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = buildCandidateCode6();
    if (!dbOrClient || typeof dbOrClient.query !== 'function') {
      return candidate;
    }
    try {
      const check = await dbOrClient.query(
        `SELECT 1 FROM (
           SELECT UPPER(product_code) AS code FROM src_products WHERE product_code IS NOT NULL
           UNION ALL
           SELECT UPPER(product_code) AS code FROM src_erp_inventory_items WHERE product_code IS NOT NULL
         ) t
         WHERE t.code = $1
         LIMIT 1`,
        [candidate]
      );
      if (check.rows.length === 0) {
        return candidate;
      }
    } catch (_) {
      // Fallback if one table doesn't exist yet during early boot
      const pCheck = await dbOrClient.query(
        `SELECT 1 FROM src_products WHERE UPPER(product_code) = $1 LIMIT 1`,
        [candidate]
      ).catch(() => ({ rows: [] }));
      if (pCheck.rows.length === 0) return candidate;
    }
  }
  throw new Error('Failed to generate unique 6-character product code after max attempts');
}

module.exports = {
  buildCandidateCode6,
  isValidProductCode6,
  generateUniqueProductCode,
};

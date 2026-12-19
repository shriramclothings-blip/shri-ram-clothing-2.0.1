/**
 * Barcode & QR generation engine for Shri Ram Clothings POS label printing.
 * Uses bwip-js (same library the central backend uses for invoice barcodes)
 * so every label printed from POS matches the codes generated server-side.
 *
 * bwip-js is loaded lazily via dynamic import: it is a ~2MB encoder and must
 * never sit on the app's startup path.
 */
let bwipPromise = null;

async function loadBwip() {
  if (!bwipPromise) {
    bwipPromise = import('bwip-js')
      .then((mod) => (mod && mod.default ? mod.default : mod))
      .catch((err) => {
        bwipPromise = null;
        throw err;
      });
  }
  return bwipPromise;
}

/**
 * Decide which barcode symbology to render for a given value.
 * EAN-13 is used for genuine 12/13 digit retail codes, Code128 for everything
 * else (internal codes, SKU-like alphanumeric values, master product codes).
 */
export function pickBarcodeSymbology(value, preferred = 'auto') {
  const v = String(value || '').trim();
  if (preferred === 'code128') return 'code128';
  if (preferred === 'ean13') return 'ean13';
  if (/^\d{13}$/.test(v) || /^\d{12}$/.test(v)) return 'ean13';
  if (/^\d{8}$/.test(v)) return 'ean8';
  return 'code128';
}

/**
 * Render a 1D barcode as a standalone SVG string (viewBox only, no fixed
 * width/height so print CSS can scale it precisely to the label area).
 */
export async function generateBarcodeSvg(value, { symbology = 'auto', height = 10 } = {}) {
  const text = String(value || '').trim();
  if (!text) return null;
  const bcid = pickBarcodeSymbology(text, symbology);
  try {
    const bwipjs = await loadBwip();
    const svg = bwipjs.toSVG({
      bcid,
      text,
      includetext: false,
      scaleX: 3,
      scaleY: 3,
      height,
    });
    return typeof svg === 'string' ? svg : svg?.svg || null;
  } catch (err) {
    // Unsupported characters for the chosen symbology — fall back to Code128.
    if (bcid !== 'code128') {
      try {
        const bwipjs = await loadBwip();
        return bwipjs.toSVG({ bcid: 'code128', text, includetext: false, scaleX: 3, scaleY: 3, height });
      } catch (_) {}
    }
    return null;
  }
}

/**
 * Render a QR code as a standalone SVG string encoding the given payload
 * (product page URL or the scannable SKU/barcode value).
 */
export async function generateQrSvg(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  try {
    const bwipjs = await loadBwip();
    const svg = bwipjs.toSVG({ bcid: 'qrcode', text, scaleX: 4, scaleY: 4 });
    return typeof svg === 'string' ? svg : svg?.svg || null;
  } catch (_) {
    return null;
  }
}

/**
 * Internal numeric code128 value for variants that have no barcode yet.
 * Structure: 8 + product id (6 digits) + variant index (3 digits) = 10 digits,
 * unique across the catalogue and stable for the lifetime of the variant.
 */
export function buildInternalVariantBarcode(productId, variantIndex = 0) {
  const pid = String(Number(productId) || 0).replace(/\D/g, '').slice(0, 6).padStart(6, '0');
  const idx = String(Number(variantIndex) || 0).replace(/\D/g, '').slice(0, 3).padStart(3, '0');
  return `8${pid}${idx}`;
}

/** Internal numeric master-level code when neither barcode nor variant rows exist. */
export function buildInternalProductBarcode(productId) {
  const pid = String(Number(productId) || 0).replace(/\D/g, '').slice(0, 6).padStart(6, '0');
  return `8${pid}000`;
}

/** SKU suggestion for a variant missing its SKU. */
export function buildVariantSku(productCode, size, color) {
  const base = String(productCode || '').trim().toUpperCase();
  const sizePart = String(size || '').trim().toUpperCase().replace(/\s+/g, '');
  const colorPart = String(color || '').trim().toUpperCase().replace(/\s+/g, '');
  return [base, sizePart, colorPart].filter(Boolean).join('-');
}

/**
 * Barcode / QR label sheet builder for Shri Ram Clothings POS.
 *
 * Produces HTML in two strictly separated contexts:
 *  - PRINT DOCUMENT: a standalone HTML document (loaded inside the hidden
 *    Electron print window or a popup) which owns page-level CSS
 *    (@page, html/body sizing, page breaks, A4 grid).
 *  - IN-APP PREVIEW: a single label's markup injected into the live React UI.
 *    Everything here is scoped under `.src-preview-stage` — it must never
 *    touch html/body/@page selectors, otherwise the whole POS UI breaks.
 */
import {
  generateBarcodeSvg,
  generateQrSvg,
} from './barcodeEngine.js';

export const LABEL_PRESETS = [
  { id: '50x25', label: '50 × 25 mm (standard clothing sticker)', w: 50, h: 25 },
  { id: '50x30', label: '50 × 30 mm (tall sticker)', w: 50, h: 30 },
  { id: '40x25', label: '40 × 25 mm (compact sticker)', w: 40, h: 25 },
  { id: '38x25', label: '38 × 25 mm (38mm roll sticker)', w: 38, h: 25 },
  { id: '60x30', label: '60 × 30 mm (wide sticker)', w: 60, h: 30 },
  { id: 'custom', label: 'Custom size (mm)', w: 50, h: 25 },
];

const LOGO_URL = './logo-dark.png';
let logoDataUrlCache = null;

async function getLabelLogoDataUrl() {
  if (logoDataUrlCache) return logoDataUrlCache;
  try {
    const res = await fetch(LOGO_URL);
    if (res.ok) {
      const blob = await res.blob();
      logoDataUrlCache = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => resolve('');
        fr.readAsDataURL(blob);
      });
    }
  } catch (_) {}
  logoDataUrlCache = logoDataUrlCache || '';
  return logoDataUrlCache;
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clip(text, max) {
  const s = String(text || '').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Class-level label styling rules shared by print documents and the preview.
 * `prefix` is '' for the standalone print document and '.src-preview-stage '
 * for the in-app preview so the rules can never leak into the POS UI.
 */
const LABEL_RULES = [
  ['.src-lbl *', 'box-sizing:border-box;'],
  ['.src-lbl-logo', 'height:100%;max-height:5.5mm;width:auto;object-fit:contain;'],
  ['.src-lbl-brandmark', 'font-size:3.2mm;font-weight:800;letter-spacing:0.2mm;'],
  ['.src-lbl-brandname', 'font-size:2.6mm;font-weight:800;letter-spacing:0.15mm;line-height:1.1;'],
  ['.src-lbl-head', 'display:flex;align-items:center;justify-content:space-between;gap:1.2mm;min-height:5.5mm;'],
  ['.src-lbl-brand', 'display:flex;align-items:center;gap:1mm;max-width:46%;'],
  ['.src-lbl-mid', 'flex:1;min-width:0;'],
  ['.src-lbl-title', 'font-size:2.5mm;font-weight:700;line-height:1.15;'],
  ['.src-lbl-sub', 'font-size:2.1mm;line-height:1.15;'],
  ['.src-lbl-price', 'font-size:3.4mm;font-weight:800;white-space:nowrap;'],
  ['.src-lbl-barsvg', 'display:flex;align-items:center;justify-content:center;width:100%;'],
  ['.src-lbl-barsvg svg', 'width:100%;height:100%;display:block;'],
  ['.src-lbl-code', 'font-size:2mm;letter-spacing:0.05mm;text-align:center;font-family:Consolas,monospace;'],
  ['.src-lbl-qrbody', 'display:flex;align-items:center;gap:1.4mm;flex:1;min-height:0;'],
  ['.src-lbl-qrsvg', 'flex:0 0 auto;'],
  ['.src-lbl-qrsvg svg', 'width:100%;height:100%;display:block;'],
  ['.src-lbl-qrmeta', 'display:flex;flex-direction:column;gap:0.5mm;min-width:0;'],
];

function buildLabelCss(prefix = '') {
  return `<style>${LABEL_RULES.map(([sel, dec]) => `${prefix}${sel}{${dec}}`).join('')}</style>`;
}

/** Shared sizing/layout rules for one label box, optionally scoped. */
function buildLabelBoxCss(prefix = '', guides = false) {
  const guidesCss = guides ? 'border:0.2mm dashed #bbb;' : '';
  return `<style>
${prefix}.src-lbl{display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;background:#fff;color:#000;font-family:'Segoe UI',Arial,sans-serif;${guidesCss}}
</style>`;
}

/**
 * Inner markup of a single label. Shared by the print sheet and the on-screen
 * live preview so what the cashier previews is exactly what prints.
 */
function buildSingleLabelHtml({ svg, template, brand, item }, cfg) {
  const { w, h } = cfg;
  const logoTag = cfg.logoDataUrl
    ? `<img src="${cfg.logoDataUrl}" alt="" class="src-lbl-logo" />`
    : `<div class="src-lbl-brandmark">${esc(brand.brandShort || 'SRC')}</div>`;
  const priceTag = `<div class="src-lbl-price">${esc(item.priceText || '')}</div>`;

  if (template === 'qr') {
    const qrSide = Math.max(h * 0.62, 8);
    return `
<div class="src-lbl src-lbl-qr" style="width:${w}mm;height:${h}mm;padding:1mm 1.6mm;">
  <div class="src-lbl-head">
    <div class="src-lbl-brand">
      ${logoTag}
      <div class="src-lbl-brandname">${esc(brand.brandName || 'SHRI RAM CLOTHINGS')}</div>
    </div>
    ${priceTag}
  </div>
  <div class="src-lbl-qrbody">
    <div class="src-lbl-qrsvg" style="width:${qrSide}mm;height:${qrSide}mm;">${svg || ''}</div>
    <div class="src-lbl-qrmeta">
      <div class="src-lbl-title">${esc(clip(item.title, 42))}</div>
      <div class="src-lbl-sub">${esc(item.subtitle || '')}</div>
      <div class="src-lbl-code">${esc(clip(item.codeText || item.code || '', 30))}</div>
    </div>
  </div>
</div>`;
  }

  const headH = h * 0.30;
  const codeH = h * 0.14;
  const barH = Math.max(h - headH - codeH - 2.6, 6);
  return `
<div class="src-lbl src-lbl-bc" style="width:${w}mm;height:${h}mm;padding:1mm 1.6mm;">
  <div class="src-lbl-head">
    <div class="src-lbl-brand">
      ${logoTag}
      <div class="src-lbl-brandname">${esc(brand.brandName || 'SHRI RAM CLOTHINGS')}</div>
    </div>
    <div class="src-lbl-mid">
      <div class="src-lbl-title">${esc(clip(item.title, 40))}</div>
      <div class="src-lbl-sub">${esc(item.subtitle || '')}</div>
    </div>
    ${priceTag}
  </div>
  <div class="src-lbl-barsvg" style="height:${barH}mm;">${svg || ''}</div>
  <div class="src-lbl-code">${esc(item.codeText || item.code || '')}</div>
</div>`;
}

/** Page-level CSS — ONLY valid inside the standalone print document. */
function buildPrintPageCss({ w, h, mode, guides, gapMm }) {
  const guidesCss = guides ? 'border:0.2mm dashed #bbb;' : '';
  if (mode === 'roll') {
    return `<style>
@page { margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
body { width: ${w}mm; }
.src-lbl { box-sizing: border-box; padding: 1mm 1.6mm; page-break-after: always; break-after: page; ${guidesCss} }
.src-lbl:last-child { page-break-after: auto; break-after: auto; }
</style>`;
  }
  const cols = Math.max(1, Math.floor(210 / (w + gapMm)));
  return `<style>
@page { size: A4; margin: 6mm; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: 'Segoe UI', Arial, sans-serif; color: #000; }
.src-sheet { display: grid; grid-template-columns: repeat(${cols}, ${w}mm); gap: ${gapMm}mm; }
.src-lbl { box-sizing: border-box; padding: 1mm 1.6mm; page-break-inside: avoid; break-inside: avoid; ${guidesCss} }
</style>`;
}

/**
 * Build the full printable HTML document for a set of labels.
 * items: [{ title, subtitle, codeText, code (encoded value), priceText }]
 * cfg: { template: 'barcode'|'qr', mode: 'roll'|'sheet', w, h, guides, gapMm,
 *        symbology, brand: { brandName, brandShort } }
 */
export async function buildLabelSheetHtml(items, cfg) {
  const logoDataUrl = await getLabelLogoDataUrl();
  const conf = { ...cfg, logoDataUrl };
  const svgCache = new Map();

  const resolveSvg = async (item) => {
    const key = `${cfg.template}|${cfg.symbology}|${item.code}`;
    if (!svgCache.has(key)) {
      const svg =
        cfg.template === 'qr'
          ? await generateQrSvg(item.code)
          : await generateBarcodeSvg(item.code, { symbology: cfg.symbology, height: 12 });
      svgCache.set(key, svg);
    }
    return svgCache.get(key);
  };

  const labelsHtml = (
    await Promise.all(
      (items || []).map(async (item) =>
        buildSingleLabelHtml(
          {
            svg: await resolveSvg(item),
            template: cfg.template,
            brand: cfg.brand,
            item,
          },
          conf
        )
      )
    )
  ).join('\n');

  const body =
    cfg.mode === 'roll'
      ? labelsHtml
      : `<div class="src-sheet">${labelsHtml}</div>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
${buildPrintPageCss(conf)}
${buildLabelCss('')}
${buildLabelBoxCss('', Boolean(conf.guides))}
</head>
<body>
${body}
</body>
</html>`;
}

/**
 * Build one label's markup for the in-app live preview card.
 * All CSS is scoped under `.src-preview-stage`; page-level rules are never
 * emitted here, so injecting this markup cannot affect the POS UI.
 */
export async function buildSingleLabelPreviewHtml(item, cfg) {
  const logoDataUrl = await getLabelLogoDataUrl();
  const conf = { ...cfg, logoDataUrl };
  const svg =
    cfg.template === 'qr'
      ? await generateQrSvg(item.code)
      : await generateBarcodeSvg(item.code, { symbology: cfg.symbology, height: 12 });
  const label = buildSingleLabelHtml(
    { svg, template: cfg.template, brand: cfg.brand, item },
    conf
  );
  return `<div class="src-preview-stage" style="width:${cfg.w}mm;height:${cfg.h}mm;background:#fff;border-radius:1mm;overflow:hidden;">
${buildLabelCss('.src-preview-stage ')}
${buildLabelBoxCss('.src-preview-stage ', Boolean(cfg.guides))}
${label}
</div>`;
}

export function resolveLabelSize(presetId, customW, customH) {
  const preset = LABEL_PRESETS.find((p) => p.id === presetId) || LABEL_PRESETS[0];
  if (preset.id === 'custom') {
    return {
      w: Math.min(120, Math.max(20, Number(customW) || 50)),
      h: Math.min(80, Math.max(12, Number(customH) || 25)),
    };
  }
  return { w: preset.w, h: preset.h };
}

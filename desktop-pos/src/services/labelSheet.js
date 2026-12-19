/**
 * Barcode / QR label sheet builder — Shri Ram Clothings POS
 *
 * Label layout (barcode template, e.g. 50 × 25 mm):
 * ┌─────────────────────────────────────┐  ← label top
 * │  [LOGO]  SHRI RAM CLOTHINGS  ₹500  │  ROW A: brand row  (~30% h, min 7 mm)
 * │  Product Name · Size L / Navy       │  ROW B: title row  (~20% h, min 5 mm)
 * │  ▐▌▐▌▌▐▌▌▐▐▌▌▐▌▌▐▐▌▌▐▌▐▌▌▐▌▌▐▐▌▌  │  ROW C: barcode    (remaining h)
 * │           88Q5MZ-L                  │  ROW D: code text  (~18% h, min 4 mm)
 * └─────────────────────────────────────┘  ← label bottom
 *
 * Every row has an explicit fixed height set via inline style (in mm) so they
 * always sum to exactly h mm with zero chance of overflow / overlap.
 *
 * QR template replaces rows C+D with a side-by-side QR + meta block.
 *
 * CSS separation:
 *  – PRINT DOCUMENT  → page-level rules (@page, html/body) live only here.
 *  – IN-APP PREVIEW  → all rules are scoped under `.lbl-preview-root` so they
 *                       can NEVER leak into the POS UI chrome.
 */
import { generateBarcodeSvg, generateQrSvg } from './barcodeEngine.js';

// ─── presets ─────────────────────────────────────────────────────────────────

export const LABEL_PRESETS = [
  { id: '50x25',  label: '50 × 25 mm  (standard clothing sticker)', w: 50, h: 25 },
  { id: '50x30',  label: '50 × 30 mm  (tall sticker)',               w: 50, h: 30 },
  { id: '40x25',  label: '40 × 25 mm  (compact sticker)',            w: 40, h: 25 },
  { id: '38x25',  label: '38 × 25 mm  (38 mm roll sticker)',         w: 38, h: 25 },
  { id: '60x30',  label: '60 × 30 mm  (wide sticker)',               w: 60, h: 30 },
  { id: 'custom', label: 'Custom size (mm)',                          w: 50, h: 25 },
];

export function resolveLabelSize(presetId, customW, customH) {
  const preset = LABEL_PRESETS.find((p) => p.id === presetId) || LABEL_PRESETS[0];
  if (preset.id === 'custom') {
    return {
      w: Math.min(120, Math.max(20, Number(customW) || 50)),
      h: Math.min(80,  Math.max(12, Number(customH) || 25)),
    };
  }
  return { w: preset.w, h: preset.h };
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function esc(v) {
  return String(v || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function clip(v, n) {
  const s = String(v || '').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

// ─── logo loader ─────────────────────────────────────────────────────────────

let _logoCache = null;
async function fetchLogo() {
  if (_logoCache !== null) return _logoCache;
  try {
    const r = await fetch('./logo-dark.png');
    if (r.ok) {
      const blob = await r.blob();
      _logoCache = await new Promise((res) => {
        const fr = new FileReader();
        fr.onload  = () => res(String(fr.result || ''));
        fr.onerror = () => res('');
        fr.readAsDataURL(blob);
      });
    }
  } catch (_) {}
  _logoCache = _logoCache || '';
  return _logoCache;
}

// ─── row-height budget (all mm, always sums to h) ────────────────────────────

function budget(h) {
  const brandH = Math.max(7,   Math.round(h * 0.30 * 10) / 10); // brand+price row
  const titleH = Math.max(5,   Math.round(h * 0.20 * 10) / 10); // name+sub row
  const codeH  = Math.max(4,   Math.round(h * 0.18 * 10) / 10); // code text row
  const barH   = Math.max(5,   parseFloat((h - brandH - titleH - codeH).toFixed(1)));
  return { brandH, titleH, barH, codeH };
}

// ─── label markup ─────────────────────────────────────────────────────────────

/**
 * Returns the inner HTML of ONE label (no wrapping <div>, no page rules).
 * Both the print document and the preview iframe use the same function.
 */
function labelHtml(item, svg, template, brand, w, h, logoSrc) {
  const b    = budget(h);
  const pad  = 1.5; // mm horizontal padding

  /* font sizes scale with label height */
  const fBrand = Math.max(2.0, h * 0.085);  // brand name
  const fPrice = Math.max(2.6, h * 0.108);  // price (slightly larger)
  const fTitle = Math.max(2.0, h * 0.082);  // product name
  const fSub   = Math.max(1.8, h * 0.072);  // size/colour subtitle
  const fCode  = Math.max(1.8, h * 0.075);  // barcode value text
  const logoH  = Math.max(3.5, b.brandH * 0.56);

  const logoTag = logoSrc
    ? `<img src="${logoSrc}" alt="SRC"
            style="height:${logoH}mm;max-width:${w * 0.26}mm;
                   object-fit:contain;flex-shrink:0;display:block;" />`
    : `<b style="font-size:${fBrand}mm;white-space:nowrap;">SRC</b>`;

  if (template === 'qr') {
    /* QR layout: brand row on top, then QR-left + meta-right fills rest */
    const qrSize = Math.min(h - b.brandH - 2, w * 0.42);
    return `
<div style="width:${w}mm;height:${h}mm;
            display:flex;flex-direction:column;
            overflow:hidden;background:#fff;color:#111;
            font-family:'Segoe UI',Tahoma,Arial,sans-serif;
            box-sizing:border-box;">

  <!-- ROW A: brand + price -->
  <div style="height:${b.brandH}mm;flex-shrink:0;
              display:flex;align-items:center;
              justify-content:space-between;
              padding:0 ${pad}mm;
              border-bottom:0.25mm solid #d1d5db;
              box-sizing:border-box;overflow:hidden;">
    <div style="display:flex;align-items:center;gap:0.8mm;overflow:hidden;min-width:0;">
      ${logoTag}
      <span style="font-size:${fBrand}mm;font-weight:800;
                   white-space:nowrap;overflow:hidden;
                   text-overflow:ellipsis;line-height:1.1;
                   max-width:${w * 0.44}mm;">
        ${esc(clip(brand.brandName || 'SHRI RAM CLOTHINGS', 20))}
      </span>
    </div>
    <span style="font-size:${fPrice}mm;font-weight:800;
                 white-space:nowrap;flex-shrink:0;
                 padding-left:1mm;color:#0f2143;">
      ${esc(item.priceText || '')}
    </span>
  </div>

  <!-- ROW B+C: QR left, meta right -->
  <div style="flex:1;display:flex;align-items:center;
              gap:1.5mm;padding:1mm ${pad}mm;
              box-sizing:border-box;overflow:hidden;min-height:0;">
    <div style="width:${qrSize}mm;height:${qrSize}mm;
                flex-shrink:0;overflow:hidden;">
      ${svg || ''}
    </div>
    <div style="display:flex;flex-direction:column;justify-content:center;
                gap:0.5mm;overflow:hidden;min-width:0;flex:1;">
      <div style="font-size:${fTitle}mm;font-weight:700;
                  line-height:1.2;overflow:hidden;
                  display:-webkit-box;-webkit-line-clamp:2;
                  -webkit-box-orient:vertical;">
        ${esc(clip(item.title, 50))}
      </div>
      <div style="font-size:${fSub}mm;color:#555;
                  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${esc(clip(item.subtitle || '', 36))}
      </div>
      <div style="font-size:${fCode * 0.9}mm;
                  font-family:Consolas,'Courier New',monospace;
                  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
                  color:#333;letter-spacing:0.03mm;">
        ${esc(clip(item.codeText || item.code || '', 28))}
      </div>
    </div>
  </div>
</div>`;
  }

  /* ── BARCODE template ── */

  /* Strip bwip-js fixed width/height attrs so the SVG fills its container */
  const scaledSvg = (svg || '').replace(
    /<svg([^>]*)>/i,
    (_, attrs) =>
      `<svg${attrs
        .replace(/\s+width="[^"]*"/g, '')
        .replace(/\s+height="[^"]*"/g, '')} preserveAspectRatio="none">`,
  );

  return `
<div style="width:${w}mm;height:${h}mm;
            display:flex;flex-direction:column;
            overflow:hidden;background:#fff;color:#111;
            font-family:'Segoe UI',Tahoma,Arial,sans-serif;
            box-sizing:border-box;">

  <!-- ROW A: brand + price  (height: ${b.brandH}mm) -->
  <div style="height:${b.brandH}mm;flex-shrink:0;
              display:flex;align-items:center;
              justify-content:space-between;
              padding:0 ${pad}mm;
              border-bottom:0.25mm solid #d1d5db;
              box-sizing:border-box;overflow:hidden;">
    <div style="display:flex;align-items:center;gap:0.8mm;overflow:hidden;min-width:0;">
      ${logoTag}
      <span style="font-size:${fBrand}mm;font-weight:800;
                   white-space:nowrap;overflow:hidden;
                   text-overflow:ellipsis;line-height:1.1;
                   max-width:${w * 0.44}mm;">
        ${esc(clip(brand.brandName || 'SHRI RAM CLOTHINGS', 20))}
      </span>
    </div>
    <span style="font-size:${fPrice}mm;font-weight:800;
                 white-space:nowrap;flex-shrink:0;
                 padding-left:1mm;color:#0f2143;">
      ${esc(item.priceText || '')}
    </span>
  </div>

  <!-- ROW B: product name + subtitle  (height: ${b.titleH}mm) -->
  <div style="height:${b.titleH}mm;flex-shrink:0;
              display:flex;flex-direction:column;
              justify-content:center;
              padding:0 ${pad}mm;
              box-sizing:border-box;overflow:hidden;">
    <div style="font-size:${fTitle}mm;font-weight:700;
                line-height:1.2;white-space:nowrap;
                overflow:hidden;text-overflow:ellipsis;">
      ${esc(clip(item.title, 48))}
    </div>
    <div style="font-size:${fSub}mm;color:#555;
                white-space:nowrap;overflow:hidden;
                text-overflow:ellipsis;line-height:1.15;">
      ${esc(clip(item.subtitle || '', 42))}
    </div>
  </div>

  <!-- ROW C: barcode SVG  (height: ${b.barH}mm) -->
  <div style="height:${b.barH}mm;flex-shrink:0;
              display:flex;align-items:center;justify-content:center;
              padding:0.5mm ${pad}mm 0;
              box-sizing:border-box;overflow:hidden;">
    <div style="width:100%;height:100%;display:flex;
                align-items:center;justify-content:center;">
      ${scaledSvg
        ? `<div style="width:100%;height:100%;">${scaledSvg}</div>`
        : `<div style="font-size:${fCode}mm;color:#bbb;text-align:center;">No barcode</div>`}
    </div>
  </div>

  <!-- ROW D: code text  (height: ${b.codeH}mm) -->
  <div style="height:${b.codeH}mm;flex-shrink:0;
              display:flex;align-items:center;justify-content:center;
              border-top:0.25mm solid #d1d5db;
              padding:0 ${pad}mm;
              box-sizing:border-box;overflow:hidden;">
    <span style="font-size:${fCode}mm;
                 font-family:Consolas,'Courier New',monospace;
                 white-space:nowrap;overflow:hidden;
                 text-overflow:ellipsis;letter-spacing:0.04mm;color:#111;">
      ${esc(clip(item.codeText || item.code || '', 36))}
    </span>
  </div>

</div>`;
}

// ─── print-document page-level CSS (standalone HTML ONLY) ────────────────────

function printPageCss(w, h, mode, guides, gapMm) {
  const outline = guides ? 'outline:0.3mm dashed #aaa;' : '';
  if (mode === 'roll') {
    return `<style>
@page{size:${w}mm ${h}mm;margin:0}
html,body{margin:0;padding:0;background:#fff;width:${w}mm}
.lbl-page-wrap>.lbl-item{page-break-after:always;break-after:page;${outline}}
.lbl-page-wrap>.lbl-item:last-child{page-break-after:auto;break-after:auto}
</style>`;
  }
  const gap  = Math.max(0, Number(gapMm) || 0);
  const cols = Math.max(1, Math.floor((210 - 12) / (w + gap)));
  return `<style>
@page{size:A4;margin:6mm}
html,body{margin:0;padding:0;background:#fff}
.lbl-sheet{display:grid;grid-template-columns:repeat(${cols},${w}mm);gap:${gap}mm;align-items:start}
.lbl-item{page-break-inside:avoid;break-inside:avoid;${outline}}
</style>`;
}

// ─── public API ───────────────────────────────────────────────────────────────

export async function buildLabelSheetHtml(items, cfg) {
  const logoSrc  = await fetchLogo();
  const svgCache = new Map();

  async function getSvg(code) {
    const k = `${cfg.template}|${cfg.symbology}|${code}`;
    if (!svgCache.has(k)) {
      const svg = cfg.template === 'qr'
        ? await generateQrSvg(code)
        : await generateBarcodeSvg(code, { symbology: cfg.symbology, height: 10 });
      svgCache.set(k, svg || '');
    }
    return svgCache.get(k);
  }

  const labels = await Promise.all(
    (items || []).map(async (item) => {
      const svg  = await getSvg(item.code);
      const html = labelHtml(item, svg, cfg.template, cfg.brand, cfg.w, cfg.h, logoSrc);
      return `<div class="lbl-item">${html}</div>`;
    })
  );

  const wrap = cfg.mode === 'roll'
    ? `<div class="lbl-page-wrap">${labels.join('\n')}</div>`
    : `<div class="lbl-sheet">${labels.join('\n')}</div>`;

  return `<!doctype html>
<html><head><meta charset="utf-8"/>
${printPageCss(cfg.w, cfg.h, cfg.mode, cfg.guides, cfg.gapMm)}
<style>*{box-sizing:border-box}svg{display:block}</style>
</head><body>${wrap}</body></html>`;
}

/**
 * Returns a complete standalone HTML document for the preview iframe.
 * Uses a fixed viewport so the label renders at exactly 3× real size.
 */
export async function buildSingleLabelPreviewHtml(item, cfg) {
  const logoSrc = await fetchLogo();
  const svg = cfg.template === 'qr'
    ? await generateQrSvg(item.code)
    : await generateBarcodeSvg(item.code, { symbology: cfg.symbology, height: 10 });
  const inner = labelHtml(item, svg || '', cfg.template, cfg.brand, cfg.w, cfg.h, logoSrc);

  /* Render at exactly 3× scale inside a fixed viewport */
  const scale  = 3;
  const vpW    = Math.round(cfg.w * scale * 3.7795); // mm → px at 96dpi
  const vpH    = Math.round(cfg.h * scale * 3.7795);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=${vpW}"/>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{background:#1e293b;width:${vpW}px;height:${vpH}px;
            display:flex;align-items:center;justify-content:center;overflow:hidden}
  .lbl-scale{transform:scale(${scale});transform-origin:top left;}
  svg{display:block}
</style>
</head>
<body>
<div class="lbl-scale">${inner}</div>
</body>
</html>`;
}

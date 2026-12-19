/* Headless verification for the barcode/QR label sheet builders (dev tool).
 * Guards the regression that caused a white blank UI: preview markup must be
 * fully CSS-scoped and must never carry page-level rules into the live app. */
import { buildLabelSheetHtml, buildSingleLabelPreviewHtml } from '../src/services/labelSheet.js';
import { buildInternalVariantBarcode, buildVariantSku, pickBarcodeSymbology } from '../src/services/barcodeEngine.js';

const items = [
  { title: "Men's Linen Slim Fit Shirt", subtitle: 'Navy · Size L', code: buildInternalVariantBarcode(42, 1), codeText: buildVariantSku('SRC1A2B3', 'L', 'Navy'), priceText: '₹1,499' },
  { title: 'Cotton Kurta Set', subtitle: 'Size XL', code: '8901234567890', codeText: 'SRC1C4D5-XL', priceText: '₹2,199' },
  { title: 'Formal Trousers', subtitle: 'Size 32', code: 'SRC-TR-32', codeText: 'SRC7E8F9-32', priceText: '₹999' },
];

const assert = (cond, msg) => {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
  console.log('ok  -', msg);
};

assert(pickBarcodeSymbology('8901234567890') === 'ean13', '13-digit value auto-selects EAN-13');
assert(pickBarcodeSymbology(buildInternalVariantBarcode(42, 1)) === 'code128', 'internal code auto-selects Code128');

for (const template of ['barcode', 'qr']) {
  for (const mode of ['roll', 'sheet']) {
    const html = await buildLabelSheetHtml(items, {
      template, mode, w: 50, h: 25, guides: mode === 'sheet', gapMm: 2, symbology: 'auto',
      brand: { brandName: 'SHRI RAM CLOTHINGS', brandShort: 'SRC' },
    });
    assert(html.includes('<svg'), `${template}/${mode}: print document embeds generated SVG`);
    assert(/width:\s*50mm/.test(html) && /height:\s*25mm/.test(html), `${template}/${mode}: labels use exact mm dimensions`);
    assert(html.includes('<!doctype html>') && html.includes('<body>'), `${template}/${mode}: standalone print document produced`);
    if (mode === 'roll') assert(html.includes('page-break-after: always'), `${template}/${mode}: roll mode paginates one label per page`);
    if (mode === 'sheet') assert(html.includes('src-sheet'), `${template}/${mode}: sheet mode renders A4 grid`);
    const labelCount = (html.match(/class="src-lbl /g) || []).length;
    assert(labelCount === items.length, `${template}/${mode}: exactly ${items.length} label blocks present (found ${labelCount})`);
  }
}

const preview = await buildSingleLabelPreviewHtml(items[0], {
  template: 'barcode', mode: 'roll', w: 50, h: 25, guides: false, gapMm: 0, symbology: 'auto',
  brand: { brandName: 'SHRI RAM CLOTHINGS', brandShort: 'SRC' },
});
assert(preview.includes('<svg') && preview.includes('src-preview-stage'), 'single-label preview markup generated');
assert(!/(^|[.\s;}])body\s*\{/.test(preview), 'preview CSS never styles the app <body>');
assert(!preview.includes('@page') && !/(^|[.\s;}])html\s*,/.test(preview), 'preview CSS carries no page-level rules');
assert(!preview.includes('page-break'), 'preview markup carries no page-break rules');
assert((preview.match(/<style>/g) || []).every(() => preview.includes('.src-preview-stage ')), 'every preview stylesheet is scoped to the preview stage');

console.log('ALL LABEL SHEET CHECKS PASSED');

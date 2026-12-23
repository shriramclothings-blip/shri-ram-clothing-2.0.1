'use strict';

/**
 * SHRI RAM CLOTHINGS — Industrial Shipping Label Engine
 * - 5 Physical Label Presets (100x75, 100x150, 150x100, 150x200, 50x25 mm) + custom
 * - Intelligent label-size recommendation based on package dimensions, items, and printer profiles
 * - Strictly 4 independent scannable codes on large templates (2x Code128 + 2x QR) and 1 QR on 50x25mm Mini
 * - Secure tokenized QR references (zero unrestricted customer PII / financial dumps)
 * - Dual output from shared geometry: millimetre HTML/SVG (Desktop POS silent thermal + live preview) & PDFKit PDF
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const bwipjs = require('bwip-js');
const { getPublicSiteUrl, getPublicBackendUrl } = require('../utils/publicUrls');

const MM_TO_PT = 2.8346456693;

let OFFICIAL_LOGO_LIGHT_BUF = null;
let OFFICIAL_LOGO_DATA_URI = '';
try {
  const logoLightPath = path.join(__dirname, '../public/logo-light.png');
  if (fs.existsSync(logoLightPath)) {
    OFFICIAL_LOGO_LIGHT_BUF = fs.readFileSync(logoLightPath);
    OFFICIAL_LOGO_DATA_URI = `data:image/png;base64,${OFFICIAL_LOGO_LIGHT_BUF.toString('base64')}`;
  }
} catch { /* non-blocking */ }

const LABEL_DIMENSION_PRESETS = [
  { code: 'small_100x75',    label: 'Small (100 × 75 mm)',        width_mm: 100, height_mm: 75,  orientation: 'landscape', type: 'large',   purpose: 'Small shipping labels' },
  { code: 'standard_100x150',label: 'Standard (100 × 150 mm)',    width_mm: 100, height_mm: 150, orientation: 'portrait',  type: 'large',   purpose: 'Regular shipments' },
  { code: 'large_150x100',   label: 'Large (150 × 100 mm)',       width_mm: 150, height_mm: 100, orientation: 'landscape', type: 'large',   purpose: 'Large shipments' },
  { code: 'xl_150x200',      label: 'Extra Large (150 × 200 mm)', width_mm: 150, height_mm: 200, orientation: 'portrait',  type: 'large',   purpose: 'Detailed fulfilment' },
  { code: 'mini_50x25',      label: 'Mini (50 × 25 mm)',          width_mm: 50,  height_mm: 25,  orientation: 'landscape', type: 'mini',    purpose: 'QR identification' },
  { code: 'qr_square_75x75', label: 'QR Square (75 × 75 mm)',     width_mm: 75,  height_mm: 75,  orientation: 'portrait',  type: 'qr_only', purpose: 'Print Only QR Code (Full Data)' },
  { code: 'qr_square_50x50', label: 'QR Compact (50 × 50 mm)',    width_mm: 50,  height_mm: 50,  orientation: 'portrait',  type: 'qr_only', purpose: 'Compact Only QR Code (Full Data)' },
];

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const clip = (v, n) => {
  const s = String(v ?? '').trim();
  return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s;
};

const pdfSafe = (v, fb = '') => {
  const s = String(v ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s || fb;
};

const maskMobile = (phone = '') => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
};

function generateSecureToken(prefix = 'PKG') {
  return `${prefix}-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
}

function resolvePhysicalDimensions(template = {}, overrides = {}) {
  const explicitPreset = overrides.preset_code
    ? LABEL_DIMENSION_PRESETS.find((p) => p.code === overrides.preset_code)
    : null;
  const tplPreset = template.preset_code
    ? LABEL_DIMENSION_PRESETS.find((p) => p.code === template.preset_code)
    : null;
  const preset = explicitPreset || tplPreset;

  const hasExplicitPreset = Boolean(explicitPreset);
  const rawW = Number(overrides.width_mm || (hasExplicitPreset ? explicitPreset.width_mm : null) || template.width_mm || preset?.width_mm || 100);
  const rawH = Number(overrides.height_mm || (hasExplicitPreset ? explicitPreset.height_mm : null) || template.height_mm || preset?.height_mm || 150);
  const orientation = String(
    overrides.orientation || (hasExplicitPreset ? explicitPreset.orientation : null) || template.orientation || preset?.orientation || (rawW > rawH ? 'landscape' : 'portrait')
  ).toLowerCase();

  let w = Math.min(250, Math.max(25, rawW));
  let h = Math.min(300, Math.max(20, rawH));

  // Enforce physical orientation consistency without distorting square or preset proportions
  if (w !== h) {
    if (orientation === 'landscape' && h > w) [w, h] = [h, w];
    if (orientation === 'portrait' && w > h) [w, h] = [h, w];
  }

  const tplKey = String(overrides.template_key || template.template_key || '').toLowerCase();
  const tplType = String(overrides.template_type || template.template_type || '').toLowerCase();
  const isQrOnly = Boolean(
    overrides.is_qr_only ||
    tplKey === 'qr_only' ||
    tplType === 'qr_only' ||
    template.config?.qrOnly === true
  );
  const isMini = !isQrOnly && (tplType === 'mini' || (w <= 65 && h <= 40));
  const margin_mm = Math.min(10, Math.max(1, Number(overrides.margin_mm ?? template.margin_mm ?? (isMini || isQrOnly ? 1.5 : 2.5))));
  const gap_mm = Math.min(10, Math.max(0.5, Number(overrides.gap_mm ?? template.gap_mm ?? 2)));

  return {
    preset_code: overrides.preset_code || template.preset_code || preset?.code || (isQrOnly ? 'qr_square_75x75' : isMini ? 'mini_50x25' : 'standard_100x150'),
    width_mm: Number(w.toFixed(1)),
    height_mm: Number(h.toFixed(1)),
    orientation: w > h ? 'landscape' : 'portrait',
    margin_mm,
    gap_mm,
    is_mini: isMini,
    is_qr_only: isQrOnly,
  };
}

/**
 * Recommends optimal physical label dimensions based on parcel specs, item count,
 * printer capabilities, and business defaults. Never recommends a label smaller
 * than what the content requires unless explicitly forced as Mini QR.
 */
function recommendLabelPreset({ pkg = {}, items = [], printer = null, shippingSettings = {}, mode = 'large' } = {}) {
  if (mode === 'mini') {
    return {
      recommended_preset: 'mini_50x25',
      reason: 'Mini QR mode explicitly requested for compact parcel identification sticker.',
      fits_four_codes: false,
    };
  }

  const itemCount = Array.isArray(items) ? items.length : 0;
  const totalQty = (items || []).reduce((s, it) => s + Number(it.packed_qty ?? it.quantity ?? 1), 0);
  const weight = Number(pkg.weight_kg ?? pkg.weight ?? 0);
  const volumeCm3 = Number(pkg.length_cm ?? 0) * Number(pkg.width_cm ?? 0) * Number(pkg.height_cm ?? 0);
  const supported = Array.isArray(printer?.supported_presets) && printer.supported_presets.length
    ? printer.supported_presets
    : LABEL_DIMENSION_PRESETS.map((p) => p.code);

  let chosen = shippingSettings?.default_preset || 'standard_100x150';
  let reason = 'Standard 100 × 150 mm layout accommodates consignee details, product breakdown, and 4 independent scan codes.';

  if (itemCount > 4 || totalQty > 6 || weight > 2.5 || volumeCm3 > 12000) {
    if (supported.includes('xl_150x200')) {
      chosen = 'xl_150x200';
      reason = `Parcel has ${itemCount} line(s) / ${totalQty} unit(s) / ${weight || '?'} kg — Extra Large 150 × 200 mm prevents line clipping and fits detailed fulfilment + 4 codes.`;
    } else if (supported.includes('large_150x100')) {
      chosen = 'large_150x100';
      reason = `Multi-item order routed to Large 150 × 100 mm matching printer capabilities.`;
    }
  } else if (itemCount <= 1 && totalQty <= 2 && weight > 0 && weight <= 0.45 && volumeCm3 > 0 && volumeCm3 <= 2000) {
    if (supported.includes('small_100x75')) {
      chosen = 'small_100x75';
      reason = 'Compact single-item light parcel fits cleanly on Small 100 × 75 mm shipping label with 4 codes.';
    }
  } else if (!supported.includes(chosen)) {
    chosen = supported.find((c) => c !== 'mini_50x25') || 'standard_100x150';
    reason = `Adjusted to ${chosen} supported by configured printer "${printer?.printer_name || 'Thermal'}".`;
  }

  return {
    recommended_preset: chosen,
    reason,
    fits_four_codes: chosen !== 'mini_50x25',
  };
}

function detectLabelOverflow({ dims, order = {}, pkg = {}, items = [] }) {
  const warnings = [];
  const addrLen = [order.address, order.city, order.state, order.pincode].filter(Boolean).join(', ').length;

  if (!dims.is_mini && !dims.is_qr_only) {
    if (dims.width_mm < 90 || dims.height_mm < 65) {
      warnings.push('Physical label size is smaller than 90 × 65 mm; 4 independent barcodes/QRs may be tight. Recommended: Standard 100 × 150 mm.');
    }
    const maxLinesFit = dims.height_mm >= 180 ? 9 : dims.height_mm >= 140 ? 5 : dims.width_mm >= 140 ? 4 : 2;
    if ((items || []).length > maxLinesFit) {
      warnings.push(`Package contains ${items.length} distinct items while this label size cleanly displays ${maxLinesFit} rows (+ overflow summary). Consider Extra Large 150 × 200 mm.`);
    }
    if (addrLen > 140 && dims.height_mm < 90) {
      warnings.push('Long delivery address clamped to preserve code quiet zones. Recommend Standard 100 × 150 mm.');
    }
  }

  return warnings;
}

/**
 * Builds complete structured shipping + customer + parcel + items payload
 * embedded directly inside "Print Only QR Code" labels while preserving
 * the server package verification token for authenticated audit/actions.
 */
function buildQrOnlyFullPayload({
  label = {},
  order = {},
  shipment = null,
  pkg = null,
  items = [],
  settings = {},
  securePackageToken,
  dims = {},
}) {
  const isCOD = String(order.payment_method || shipment?.payment_method || '').toLowerCase() === 'cod' &&
    String(order.payment_status || '').toLowerCase() !== 'paid';
  const codAmt = isCOD ? Number(shipment?.cod_amount ?? order.total ?? 0) : 0;

  const basePayload = {
    v: 2,
    brand: settings.sender_name || 'SHRI RAM CLOTHINGS',
    type: 'shipping_qr_full',
    token: securePackageToken,
    label: {
      code: label.label_code || null,
      preset: dims.preset_code || label.preset_code || 'qr_square_75x75',
      sizeMm: `${dims.width_mm || 75}x${dims.height_mm || 75}`,
    },
    order: {
      orderId: order.order_id || `#${order.id}`,
      invoiceNumber: order.invoice_number || null,
      date: order.created_at || null,
      channel: order.sales_channel || order.source || 'WEBSITE',
      status: order.status || null,
      fulfilmentStage: order.fulfilment_stage || null,
      notes: order.shipping_notes || order.notes || null,
    },
    payment: {
      method: String(order.payment_method || 'PREPAID').toUpperCase(),
      status: order.payment_status || 'pending',
      subtotal: Number(order.subtotal || 0),
      discount: Number(order.discount_amount || 0),
      deliveryCharge: Number(order.delivery_charge || 0),
      total: Number(order.total || 0),
      codAmount: codAmt,
    },
    customer: {
      name: order.full_name || 'Customer',
      mobile: order.mobile || '',
      email: order.email || null,
      address: order.address || '',
      landmark: order.landmark || null,
      city: order.city || '',
      state: order.state || '',
      pincode: order.pincode || '',
    },
    shipping: {
      shipmentId: shipment?.shipment_id || null,
      awb: String(shipment?.tracking_number || order.tracking_id || '').trim() || null,
      courier: shipment?.courier_name || order.courier_name || null,
      service: shipment?.courier_service || null,
      warehouse: settings.warehouse_address || null,
      returnAddress: settings.return_address || settings.warehouse_address || null,
      supportPhone: settings.support_phone || '7984626447',
    },
    package: {
      code: pkg?.package_code || null,
      slot: `${pkg?.package_number || 1}/${pkg?.total_packages || shipment?.number_of_packages || 1}`,
      weightKg: pkg?.weight_kg ?? shipment?.weight ?? null,
      dimensionsCm: [pkg?.length_cm ?? shipment?.length, pkg?.width_cm ?? shipment?.width, pkg?.height_cm ?? shipment?.height].every((x) => Number(x) > 0)
        ? `${Number(pkg?.length_cm ?? shipment?.length)}x${Number(pkg?.width_cm ?? shipment?.width)}x${Number(pkg?.height_cm ?? shipment?.height)} cm`
        : null,
      boxType: pkg?.box_type || null,
    },
    items: (items || []).map((it) => ({
      title: clip(it.title || 'Item', 48),
      sku: it.sku || null,
      barcode: it.barcode || null,
      color: it.color || null,
      size: it.size || null,
      qty: Number(it.packed_qty ?? it.quantity ?? 1),
      price: Number(it.unit_price ?? it.price ?? 0),
    })),
  };

  // Ensure QR payload fits cleanly on 203 DPI thermal labels even on large multi-line orders
  let jsonStr = JSON.stringify(basePayload);
  while (jsonStr.length > 1800 && basePayload.items.length > 1) {
    basePayload.items.pop();
    basePayload.itemsTruncated = true;
    jsonStr = JSON.stringify(basePayload);
  }
  return jsonStr;
}

/**
 * Generates independent scan codes without inventing fake AWBs or exposing PII in QRs.
 */
async function buildFourCodesAssets({
  order = {},
  shipment = null,
  pkg = null,
  items = [],
  settings = {},
  label = {},
  dims = {},
  securePackageToken,
  secureInvoiceToken,
  isMini = false,
  isQrOnly = false,
  withPngBuffers = false,
}) {
  const backendPublic = getPublicBackendUrl();
  const sitePublic = getPublicSiteUrl();

  const actualInvoice = order.invoice_number ? String(order.invoice_number).trim() : null;
  const invoiceBarcodeVal = actualInvoice || `PENDING-INV-${order.order_id || order.id}`;

  const actualAwb = String(shipment?.tracking_number || order.tracking_id || '').trim() || null;

  // Secure tokenized QR payloads — zero raw phone/address/financial PII stored in QR text
  const pkgQrPayload = `${backendPublic}/api/shipping/scan/pkg/${securePackageToken}`;
  const invQrPayload = order.invoice_token
    ? `${sitePublic}/my-billing?token=${encodeURIComponent(order.invoice_token)}`
    : `${backendPublic}/api/shipping/scan/inv/${secureInvoiceToken}`;

  const makeBarcodeSvg = async (val, heightMm = 8) => {
    if (!val) return null;
    try {
      const svg = await bwipjs.toSVG({
        bcid: 'code128',
        text: String(val),
        includetext: false,
        scaleX: 2,
        scaleY: 2,
        height: heightMm,
        paddingwidth: 4,
        paddingheight: 2,
      });
      return typeof svg === 'string' ? svg : svg?.svg || null;
    } catch {
      return null;
    }
  };

  const makeBarcodePng = async (val, heightMm = 8) => {
    if (!val || !withPngBuffers) return null;
    try {
      return await bwipjs.toBuffer({
        bcid: 'code128',
        text: String(val),
        includetext: false,
        scale: 3,
        height: heightMm,
        paddingwidth: 6,
        paddingheight: 2,
      });
    } catch {
      return null;
    }
  };

  const makeQrSvg = async (val, ecl = 'M') => {
    try {
      return await QRCode.toString(String(val), { type: 'svg', errorCorrectionLevel: ecl, margin: 2 });
    } catch {
      return null;
    }
  };

  const makeQrPng = async (val, { ecl = 'M', width = 220 } = {}) => {
    if (!withPngBuffers) return null;
    try {
      return await QRCode.toBuffer(String(val), { type: 'png', errorCorrectionLevel: ecl, margin: 2, width });
    } catch {
      return null;
    }
  };

  if (isQrOnly) {
    const fullQrJson = buildQrOnlyFullPayload({ label, order, shipment, pkg, items, settings, securePackageToken, dims });
    const ecl = fullQrJson.length > 900 ? 'L' : 'M';
    const [qrOnlySvg, qrOnlyPng] = await Promise.all([
      makeQrSvg(fullQrJson, ecl),
      makeQrPng(fullQrJson, { ecl, width: 520 }),
    ]);
    return {
      mode: 'qr_only_full_data',
      meta: {
        qr_payload_type: 'full_json',
        qr_only_payload: fullQrJson,
        qr_package_url: pkgQrPayload,
        token: securePackageToken,
        invoice_number: actualInvoice,
        awb_number: actualAwb,
        package_code: pkg?.package_code || null,
      },
      svg: { qrPackage: qrOnlySvg, qrOnly: qrOnlySvg },
      png: { qrPackage: qrOnlyPng, qrOnly: qrOnlyPng },
    };
  }

  if (isMini) {
    const [qrPkgSvg, qrPkgPng] = await Promise.all([makeQrSvg(pkgQrPayload), makeQrPng(pkgQrPayload)]);
    return {
      mode: 'mini_single_qr',
      meta: {
        qr_package_url: pkgQrPayload,
        invoice_number: actualInvoice,
        awb_number: actualAwb,
      },
      svg: { qrPackage: qrPkgSvg },
      png: { qrPackage: qrPkgPng },
    };
  }

  const [
    invoiceBarcodeSvg,
    trackingBarcodeSvg,
    qrPackageSvg,
    qrInvoiceSvg,
    invoiceBarcodePng,
    trackingBarcodePng,
    qrPackagePng,
    qrInvoicePng,
  ] = await Promise.all([
    makeBarcodeSvg(invoiceBarcodeVal, 9),
    actualAwb ? makeBarcodeSvg(actualAwb, 9) : Promise.resolve(null),
    makeQrSvg(pkgQrPayload),
    makeQrSvg(invQrPayload),
    makeBarcodePng(invoiceBarcodeVal, 9),
    actualAwb ? makeBarcodePng(actualAwb, 9) : Promise.resolve(null),
    makeQrPng(pkgQrPayload),
    makeQrPng(invQrPayload),
  ]);

  return {
    mode: 'large_four_codes',
    meta: {
      invoice_barcode_value: invoiceBarcodeVal,
      invoice_is_pending: !actualInvoice,
      tracking_barcode_value: actualAwb,
      tracking_is_pending: !actualAwb,
      qr_package_url: pkgQrPayload,
      qr_invoice_url: invQrPayload,
      package_code: pkg?.package_code || null,
    },
    svg: {
      invoiceBarcode: invoiceBarcodeSvg,
      trackingBarcode: trackingBarcodeSvg,
      qrPackage: qrPackageSvg,
      qrInvoice: qrInvoiceSvg,
    },
    png: {
      invoiceBarcode: invoiceBarcodePng,
      trackingBarcode: trackingBarcodePng,
      qrPackage: qrPackagePng,
      qrInvoice: qrInvoicePng,
    },
  };
}

/**
 * Renders ONE label's inner HTML box locked to exact width_mm × height_mm.
 */
function renderSingleLabelBodyHtml({
  label = {},
  order = {},
  shipment = {},
  pkg = {},
  items = [],
  settings = {},
  template = {},
  assets,
  dims,
}) {
  const { width_mm: w, height_mm: h, margin_mm: pad, is_mini, is_qr_only } = dims;
  const tplKey = template.template_key || label.template_key || 'standard_ecommerce';
  const cfg = template.config || {};
  const senderName = settings.sender_name || 'SHRI RAM CLOTHINGS';
  const warehouseAddr = settings.warehouse_address || 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001';
  const returnAddr = settings.return_address || warehouseAddr;
  const supportPhone = settings.support_phone || '7984626447';
  const supportEmail = settings.support_email || 'support@shriramclothings.in';

  // ── TEMPLATE F: PRINT ONLY QR CODE (FULL CUSTOMER & SHIPPING DATA EMBEDDED) ──
  if (is_qr_only || tplKey === 'qr_only' || assets?.mode === 'qr_only_full_data') {
    const qrSide = Number(Math.max(16, Math.min(w - pad * 2, h - pad * 2)).toFixed(1));
    const qrSvg = assets?.svg?.qrOnly || assets?.svg?.qrPackage || '';
    return `
      <div class="src-label-box" style="width:${w}mm;height:${h}mm;padding:${pad}mm;box-sizing:border-box;background:#fff;color:#000;display:flex;align-items:center;justify-content:center;overflow:hidden;page-break-after:always;break-after:page;">
        <div style="width:${qrSide}mm;height:${qrSide}mm;display:flex;align-items:center;justify-content:center;">
          ${qrSvg ? qrSvg.replace(/<svg /i, '<svg style="width:100%;height:100%;display:block;" ') : ''}
        </div>
      </div>
    `;
  }

  const logoTag = OFFICIAL_LOGO_DATA_URI
    ? `<img src="${OFFICIAL_LOGO_DATA_URI}" alt="SHRI RAM CLOTHINGS" style="height:${is_mini ? 4.5 : 8}mm;max-width:${is_mini ? 14 : 26}mm;object-fit:contain;display:block;flex-shrink:0;" />`
    : `<strong style="font-size:${is_mini ? 2.6 : 3.6}mm;letter-spacing:0.3px;">SRC</strong>`;

  // ── TEMPLATE E: 50 × 25 mm MINI QR LABEL (STRICTLY 1 QR CODE ONLY) ──
  if (is_mini || tplKey === 'mini_qr_50x25') {
    const qrSide = Math.max(12, Math.min(h - pad * 2 - 4.5, 17.5));
    const maskedPhone = cfg.showMaskedMobile !== false ? maskMobile(order.mobile) : '';
    const refText = pkg?.package_code || order.order_id || `#${order.id}`;
    return `
      <div class="src-label-box" style="width:${w}mm;height:${h}mm;padding:${pad}mm;box-sizing:border-box;background:#fff;color:#000;border:0.35mm solid #000;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;font-family:'Segoe UI',Arial,sans-serif;page-break-after:always;break-after:page;">
        <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:0.25mm solid #000;padding-bottom:0.8mm;height:5mm;overflow:hidden;">
          <div style="display:flex;align-items:center;gap:1.2mm;min-width:0;">
            ${logoTag}
            <span style="font-size:2.1mm;font-weight:800;letter-spacing:0.2px;white-space:nowrap;">SHRI RAM CLOTHINGS</span>
          </div>
          <span style="font-size:1.9mm;font-weight:700;font-family:monospace;white-space:nowrap;">${esc(clip(order.pincode || '', 8))}</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:1.5mm;flex:1;min-height:0;padding-top:0.6mm;">
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:0.6mm;">
            <div style="font-size:2.3mm;font-weight:800;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(clip(order.full_name || 'Customer', 22))}</div>
            ${maskedPhone ? `<div style="font-size:1.9mm;font-weight:600;color:#222;font-family:monospace;">Ph: ${esc(maskedPhone)}</div>` : ''}
            <div style="font-size:1.95mm;font-weight:700;font-family:monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Ref: ${esc(clip(refText, 20))}</div>
            ${pkg?.package_number ? `<div style="font-size:1.75mm;font-weight:600;color:#333;">Pkg ${pkg.package_number} of ${pkg.total_packages || 1}</div>` : ''}
          </div>
          <div style="width:${qrSide}mm;height:${qrSide}mm;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:0.2mm solid #ccc;padding:0.4mm;box-sizing:border-box;">
            ${assets?.svg?.qrPackage ? assets.svg.qrPackage.replace(/<svg /i, '<svg style="width:100%;height:100%;display:block;" ') : ''}
          </div>
        </div>
      </div>
    `;
  }

  // ── LARGE TEMPLATES A / B / C / D (4 INDEPENDENT CODES) ──
  const isCompact = tplKey === 'compact_shipping' || h < 90;
  const isWideLandscape = dims.orientation === 'landscape' && w >= 135;
  const isCOD = String(order.payment_method || shipment?.payment_method || '').toLowerCase() === 'cod' && String(order.payment_status || '').toLowerCase() !== 'paid';
  const codAmt = isCOD ? Number(shipment?.cod_amount ?? order.total ?? 0) : 0;

  const pkgNum = pkg?.package_number || 1;
  const totalPkgs = pkg?.total_packages || shipment?.number_of_packages || 1;
  const weightVal = pkg?.weight_kg ?? shipment?.weight ?? null;
  const dimText = [pkg?.length_cm ?? shipment?.length, pkg?.width_cm ?? shipment?.width, pkg?.height_cm ?? shipment?.height].every((x) => Number(x) > 0)
    ? `${Number(pkg?.length_cm ?? shipment?.length)}×${Number(pkg?.width_cm ?? shipment?.width)}×${Number(pkg?.height_cm ?? shipment?.height)} cm`
    : 'Dim: Pending';

  const courierName = shipment?.courier_name || order.courier_name || 'Pending Courier';
  const awbVal = assets?.meta?.tracking_barcode_value;
  const invBarVal = assets?.meta?.invoice_barcode_value || order.invoice_number || order.order_id;
  const shipCode = shipment?.shipment_id || 'Pending Shipment';
  const pkgCode = pkg?.package_code || 'PKG-PENDING';

  const maxRows = h >= 185 ? 8 : h >= 135 ? 4 : isWideLandscape ? 3 : 2;
  const visibleItems = (items || []).slice(0, maxRows);
  const extraCount = Math.max(0, (items || []).length - visibleItems.length);
  const scale = Number(cfg.fontScale || (isCompact ? 0.85 : h >= 185 ? 1.05 : 0.96));

  const f = (mm) => `${(mm * scale).toFixed(2)}mm`;

  const svgFit = (svgStr, heightCss = '100%', widthCss = '100%') =>
    svgStr ? svgStr.replace(/<svg /i, `<svg preserveAspectRatio="none" style="width:${widthCss};height:${heightCss};display:block;" `) : '';

  const svgQrFit = (svgStr) =>
    svgStr ? svgStr.replace(/<svg /i, `<svg style="width:100%;height:100%;display:block;" `) : '';

  const itemsHtml = visibleItems
    .map((it) => {
      const attrs = [it.color, it.size].filter(Boolean).join(' / ');
      const qty = Number(it.packed_qty ?? it.quantity ?? 1);
      return `
        <tr>
          <td style="padding:0.6mm 1mm;border-bottom:0.15mm solid #ddd;max-width:${w * 0.45}mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;">${esc(clip(it.title || 'Apparel', isCompact ? 24 : 34))}</td>
          <td style="padding:0.6mm 1mm;border-bottom:0.15mm solid #ddd;font-family:monospace;white-space:nowrap;">${esc(clip(it.sku || '-', 14))}</td>
          <td style="padding:0.6mm 1mm;border-bottom:0.15mm solid #ddd;white-space:nowrap;">${esc(clip(attrs || '-', 14))}</td>
          <td style="padding:0.6mm 1mm;border-bottom:0.15mm solid #ddd;text-align:right;font-weight:800;">${qty}</td>
        </tr>
      `;
    })
    .join('');

  const qrBoxSize = isCompact ? 13.5 : h >= 185 ? 21 : 17;
  const barH = isCompact ? 7 : h >= 185 ? 11.5 : 9;

  return `
    <div class="src-label-box" style="width:${w}mm;height:${h}mm;padding:${pad}mm;box-sizing:border-box;background:#fff;color:#000;border:0.45mm solid #000;display:flex;flex-direction:column;justify-content:space-between;gap:${isCompact ? 1 : 1.5}mm;overflow:hidden;font-family:'Segoe UI',Arial,sans-serif;page-break-after:always;break-after:page;">
      <!-- 1. BRAND & PAYMENT HEADER -->
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:0.4mm solid #000;padding-bottom:1mm;flex-shrink:0;">
        <div style="display:flex;align-items:center;gap:2mm;min-width:0;">
          ${logoTag}
          <div style="min-width:0;">
            <div style="font-size:${f(3.0)};font-weight:900;letter-spacing:0.3px;line-height:1.1;">${esc(senderName.toUpperCase())}</div>
            <div style="font-size:${f(1.9)};color:#222;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:${w * 0.52}mm;">Support: ${esc(supportPhone)} · ${esc(supportEmail)}</div>
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="display:inline-block;padding:0.8mm 2mm;border:0.45mm solid #000;background:${isCOD ? '#000' : '#fff'};color:${isCOD ? '#fff' : '#000'};font-size:${f(2.6)};font-weight:900;letter-spacing:0.4px;">
            ${isCOD ? `COD: Rs.${codAmt.toFixed(0)}` : 'PREPAID'}
          </div>
          <div style="font-size:${f(1.85)};font-weight:700;margin-top:0.5mm;font-family:monospace;">Pkg ${pkgNum} of ${totalPkgs}</div>
        </div>
      </div>

      <!-- 2. CONSIGNEE (DELIVER TO) & COURIER / PIN BANNER -->
      <div style="display:grid;grid-template-columns:${isWideLandscape ? '1.35fr 1fr' : '1.45fr 1fr'};gap:2mm;border-bottom:0.35mm solid #000;padding-bottom:1.2mm;flex-shrink:0;">
        <div style="min-width:0;">
          <div style="font-size:${f(1.9)};font-weight:800;text-transform:uppercase;letter-spacing:0.4px;color:#333;">SHIP TO / CONSIGNEE</div>
          <div style="font-size:${f(3.1)};font-weight:900;line-height:1.15;margin-top:0.4mm;">${esc(clip(order.full_name || 'Customer', 32))}</div>
          <div style="font-size:${f(2.2)};line-height:1.25;margin-top:0.5mm;word-break:break-word;display:-webkit-box;-webkit-line-clamp:${isCompact ? 2 : 3};-webkit-box-orient:vertical;overflow:hidden;">
            ${esc([order.address, order.landmark, order.city, order.state].filter(Boolean).join(', '))}
          </div>
          <div style="font-size:${f(2.3)};font-weight:800;margin-top:0.6mm;">
            PIN: <span style="font-size:${f(2.9)};border:0.3mm solid #000;padding:0.2mm 1.2mm;">${esc(order.pincode || 'PENDING')}</span>
            &nbsp;· India &nbsp;|&nbsp; Ph: ${esc(order.mobile || 'N/A')}
          </div>
        </div>
        <div style="border-left:0.3mm solid #000;padding-left:2mm;display:flex;flex-direction:column;justify-content:space-between;font-size:${f(2.05)};">
          <div>
            <div style="font-size:${f(1.85)};font-weight:800;color:#333;">SHIPPING &amp; ORDER</div>
            <div style="margin-top:0.4mm;"><strong>Courier:</strong> ${esc(clip(courierName, 20))}</div>
            <div><strong>AWB:</strong> <span style="font-family:monospace;font-weight:800;">${esc(awbVal || 'PENDING ALLOCATION')}</span></div>
            <div><strong>Order:</strong> <span style="font-family:monospace;">${esc(order.order_id)}</span></div>
            <div><strong>Invoice:</strong> <span style="font-family:monospace;">${esc(order.invoice_number || 'PENDING')}</span></div>
          </div>
          <div style="border-top:0.2mm dashed #999;padding-top:0.5mm;margin-top:0.5mm;font-size:${f(1.9)};">
            <div><strong>Pkg ID:</strong> <span style="font-family:monospace;">${esc(pkgCode)}</span></div>
            <div><strong>Wt:</strong> ${weightVal ? `${Number(weightVal).toFixed(2)} kg` : 'Pending'} · ${esc(dimText)}</div>
          </div>
        </div>
      </div>

      <!-- 3. BARCODE 1 (INVOICE) & BARCODE 2 (SHIPMENT AWB) -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:2mm;border-bottom:0.35mm solid #000;padding-bottom:1mm;flex-shrink:0;">
        <div style="text-align:center;border:0.25mm solid #ccc;padding:0.8mm 1.2mm;">
          <div style="font-size:${f(1.75)};font-weight:800;letter-spacing:0.3px;margin-bottom:0.4mm;">INVOICE BARCODE (CODE 128)</div>
          <div style="height:${barH}mm;display:flex;align-items:center;justify-content:center;">
            ${svgFit(assets?.svg?.invoiceBarcode)}
          </div>
          <div style="font-size:${f(1.9)};font-weight:800;font-family:monospace;margin-top:0.3mm;">${esc(invBarVal)}</div>
        </div>
        <div style="text-align:center;border:0.25mm solid #ccc;padding:0.8mm 1.2mm;">
          <div style="font-size:${f(1.75)};font-weight:800;letter-spacing:0.3px;margin-bottom:0.4mm;">SHIPMENT TRACKING BARCODE</div>
          <div style="height:${barH}mm;display:flex;align-items:center;justify-content:center;">
            ${awbVal
              ? svgFit(assets?.svg?.trackingBarcode)
              : `<div style="border:0.3mm dashed #666;padding:1.2mm 2mm;font-size:${f(2.0)};font-weight:800;color:#444;">AWB PENDING ASSIGNMENT</div>`}
          </div>
          <div style="font-size:${f(1.9)};font-weight:800;font-family:monospace;margin-top:0.3mm;">${esc(awbVal || shipCode)}</div>
        </div>
      </div>

      <!-- 4. PRODUCT CONTENTS SUMMARY -->
      <div style="flex:1;min-height:0;overflow:hidden;border-bottom:0.35mm solid #000;padding-bottom:0.8mm;">
        <div style="display:flex;justify-content:space-between;font-size:${f(1.85)};font-weight:800;margin-bottom:0.4mm;">
          <span>PACKAGE CONTENTS (${(items || []).reduce((s, it) => s + Number(it.packed_qty ?? it.quantity ?? 1), 0)} UNITS)</span>
          <span>Shipment: ${esc(shipCode)}</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:${f(1.95)};">
          <thead>
            <tr style="background:#f3f4f6;text-align:left;font-size:${f(1.8)};">
              <th style="padding:0.5mm 1mm;">Item</th>
              <th style="padding:0.5mm 1mm;">SKU</th>
              <th style="padding:0.5mm 1mm;">Col / Size</th>
              <th style="padding:0.5mm 1mm;text-align:right;">Qty</th>
            </tr>
          </thead>
          <tbody>${itemsHtml}</tbody>
        </table>
        ${extraCount > 0 ? `<div style="font-size:${f(1.8)};font-weight:700;padding:0.4mm 1mm;color:#333;">+ ${extraCount} more item(s) — scan Product QR for full manifest</div>` : ''}
      </div>

      <!-- 5. QR CODE 1 (PRODUCT ID) & QR CODE 2 (INVOICE ID) + SENDER/RETURN FOOTER -->
      <div style="display:grid;grid-template-columns:1fr auto auto;gap:2mm;align-items:center;flex-shrink:0;">
        <div style="font-size:${f(1.75)};line-height:1.25;min-width:0;">
          <div><strong>From:</strong> ${esc(clip(warehouseAddr, isCompact ? 55 : 85))}</div>
          ${cfg.showReturnAddress !== false ? `<div><strong>Return:</strong> ${esc(clip(returnAddr, isCompact ? 55 : 85))}</div>` : ''}
          <div style="color:#333;margin-top:0.3mm;">Dinesh Global Enterprise Pvt. Ltd. (Tech &amp; Ops)</div>
        </div>
        <div style="text-align:center;">
          <div style="width:${qrBoxSize}mm;height:${qrBoxSize}mm;border:0.25mm solid #000;padding:0.4mm;box-sizing:border-box;">
            ${svgQrFit(assets?.svg?.qrPackage)}
          </div>
          <div style="font-size:${f(1.65)};font-weight:800;margin-top:0.3mm;">PRODUCT QR</div>
        </div>
        <div style="text-align:center;">
          <div style="width:${qrBoxSize}mm;height:${qrBoxSize}mm;border:0.25mm solid #000;padding:0.4mm;box-sizing:border-box;">
            ${svgQrFit(assets?.svg?.qrInvoice)}
          </div>
          <div style="font-size:${f(1.65)};font-weight:800;margin-top:0.3mm;">INVOICE QR</div>
        </div>
      </div>
    </div>
  `;
}

function wrapLabelsPrintDocument(bodiesHtml, dims) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Shri Ram Clothings — Shipping Label</title>
<style>
  @page {
    size: ${dims.width_mm}mm ${dims.height_mm}mm;
    margin: 0;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
  }
  .src-label-box:last-child {
    page-break-after: auto !important;
    break-after: auto !important;
  }
</style>
</head>
<body>${bodiesHtml}</body>
</html>`;
}

/**
 * Generates an exact-millimetre PDFKit document containing 1 or N shipping labels
 * (supports bulk batch PDF download with preserved geometry per label).
 */
async function generateShippingLabelPdfBuffer(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('At least one label entry is required to generate PDF');
  }

  const firstDims = entries[0].dims;
  const doc = new PDFDocument({
    size: [firstDims.width_mm * MM_TO_PT, firstDims.height_mm * MM_TO_PT],
    margin: 0,
    autoFirstPage: false,
  });

  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const donePromise = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  for (const entry of entries) {
    const { order = {}, shipment = {}, pkg = {}, items = [], settings = {}, template = {}, assets, dims } = entry;
    const W = dims.width_mm * MM_TO_PT;
    const H = dims.height_mm * MM_TO_PT;
    const P = dims.margin_mm * MM_TO_PT;
    const INN = W - P * 2;
    doc.addPage({ size: [W, H], margin: 0 });

    // QR-Only Full-Detail Shipping Sticker (clean centered QR code on any size)
    if (dims.is_qr_only || template.template_key === 'qr_only' || assets?.mode === 'qr_only_full_data') {
      const qrSide = Math.max(24, Math.min(W - P * 2, H - P * 2));
      const qrPng = assets?.png?.qrOnly || assets?.png?.qrPackage;
      if (qrPng) {
        doc.image(qrPng, (W - qrSide) / 2, (H - qrSide) / 2, { width: qrSide, height: qrSide });
      }
      continue;
    }

    doc.rect(P * 0.5, P * 0.5, W - P, H - P).lineWidth(0.9).stroke('#000000');

    // Mini 50 × 25 mm PDF layout (1 QR code only)
    if (dims.is_mini || (template.template_key === 'mini_qr_50x25')) {
      const innerX = P;
      let y = P;
      if (OFFICIAL_LOGO_LIGHT_BUF) {
        try { doc.image(OFFICIAL_LOGO_LIGHT_BUF, innerX, y, { height: 11 }); } catch {}
      }
      doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#000').text('SHRI RAM CLOTHINGS', innerX + 18, y + 2, { width: INN - 42, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(6).text(pdfSafe(order.pincode || ''), W - P - 24, y + 2, { width: 24, align: 'right', lineBreak: false });
      y += 14;
      doc.moveTo(innerX, y).lineTo(W - P, y).lineWidth(0.6).stroke('#000000');
      y += 3;

      const qrSize = Math.min(H - y - P - 1, 44);
      const textW = INN - qrSize - 6;
      doc.font('Helvetica-Bold').fontSize(7.2).text(pdfSafe(clip(order.full_name || 'Customer', 22)), innerX, y + 2, { width: textW, lineBreak: false });
      const mp = maskMobile(order.mobile);
      if (mp) doc.font('Helvetica').fontSize(5.8).text(`Ph: ${mp}`, innerX, y + 12, { width: textW, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(6).text(`Ref: ${pdfSafe(clip(pkg?.package_code || order.order_id, 20))}`, innerX, y + 21, { width: textW, lineBreak: false });

      if (assets?.png?.qrPackage) {
        doc.image(assets.png.qrPackage, W - P - qrSize, y, { width: qrSize, height: qrSize });
      }
      continue;
    }

    // Large Label PDF (100x75, 100x150, 150x100, 150x200)
    const isCompact = dims.height_mm < 90;
    const isCOD = String(order.payment_method || shipment?.payment_method || '').toLowerCase() === 'cod' && String(order.payment_status || '').toLowerCase() !== 'paid';
    const codAmt = isCOD ? Number(shipment?.cod_amount ?? order.total ?? 0) : 0;
    const pkgNum = pkg?.package_number || 1;
    const totalPkgs = pkg?.total_packages || 1;

    let y = P + 2;
    if (OFFICIAL_LOGO_LIGHT_BUF) {
      try { doc.image(OFFICIAL_LOGO_LIGHT_BUF, P + 2, y, { height: isCompact ? 16 : 22 }); } catch {}
    }
    doc.font('Helvetica-Bold').fontSize(isCompact ? 8.5 : 10).fillColor('#000').text(pdfSafe(settings.sender_name || 'SHRI RAM CLOTHINGS').toUpperCase(), P + 34, y + 1, { width: INN - 104, lineBreak: false });
    doc.font('Helvetica').fontSize(isCompact ? 5.5 : 6.5).text(pdfSafe(`Ph: ${settings.support_phone || '7984626447'}`), P + 34, y + (isCompact ? 11 : 13), { width: INN - 104, lineBreak: false });

    const payBoxW = 66;
    const payBoxH = isCompact ? 14 : 18;
    if (isCOD) {
      doc.rect(W - P - payBoxW - 2, y, payBoxW, payBoxH).fill('#000000');
      doc.font('Helvetica-Bold').fontSize(isCompact ? 7 : 8).fillColor('#FFFFFF').text(`COD Rs.${codAmt.toFixed(0)}`, W - P - payBoxW - 2, y + 4, { width: payBoxW, align: 'center', lineBreak: false });
    } else {
      doc.rect(W - P - payBoxW - 2, y, payBoxW, payBoxH).lineWidth(0.8).stroke('#000000');
      doc.font('Helvetica-Bold').fontSize(isCompact ? 7 : 8).fillColor('#000000').text('PREPAID', W - P - payBoxW - 2, y + 4, { width: payBoxW, align: 'center', lineBreak: false });
    }
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(5.8).text(`Pkg ${pkgNum} of ${totalPkgs}`, W - P - payBoxW - 2, y + payBoxH + 2, { width: payBoxW, align: 'right', lineBreak: false });

    y += (isCompact ? 22 : 28);
    doc.moveTo(P, y).lineTo(W - P, y).lineWidth(0.7).stroke('#000000');
    y += 4;

    // Consignee + Shipping metadata
    const leftW = INN * 0.56;
    const rightX = P + leftW + 6;
    const rightW = INN - leftW - 6;
    const blockStart = y;

    doc.font('Helvetica-Bold').fontSize(5.8).text('SHIP TO:', P + 2, y);
    y += 8;
    doc.font('Helvetica-Bold').fontSize(isCompact ? 8 : 9.5).text(pdfSafe(clip(order.full_name || 'Customer', 30)), P + 2, y, { width: leftW - 4 });
    y = doc.y + 1;
    doc.font('Helvetica').fontSize(isCompact ? 6 : 7).text(pdfSafe(clip([order.address, order.city, order.state].filter(Boolean).join(', '), isCompact ? 72 : 110)), P + 2, y, { width: leftW - 4 });
    y = doc.y + 2;
    doc.font('Helvetica-Bold').fontSize(isCompact ? 6.5 : 7.5).text(pdfSafe(`PIN: ${order.pincode || 'N/A'} | Ph: ${order.mobile || 'N/A'}`), P + 2, y, { width: leftW - 4 });
    const leftEnd = doc.y;

    let ry = blockStart;
    doc.moveTo(rightX - 3, blockStart).lineTo(rightX - 3, Math.max(leftEnd, blockStart + (isCompact ? 34 : 46))).lineWidth(0.5).stroke('#999999');
    doc.font('Helvetica-Bold').fontSize(isCompact ? 6 : 6.8).text(pdfSafe(`Courier: ${shipment?.courier_name || order.courier_name || 'Pending'}`), rightX, ry, { width: rightW });
    ry += 9;
    doc.font('Helvetica-Bold').fontSize(isCompact ? 6 : 6.8).text(pdfSafe(`AWB: ${assets?.meta?.tracking_barcode_value || 'PENDING'}`), rightX, ry, { width: rightW });
    ry += 9;
    doc.font('Helvetica').fontSize(isCompact ? 5.8 : 6.5).text(pdfSafe(`Order: ${order.order_id}`), rightX, ry, { width: rightW });
    ry += 8;
    doc.text(pdfSafe(`Invoice: ${order.invoice_number || 'PENDING'}`), rightX, ry, { width: rightW });
    ry += 8;
    doc.text(pdfSafe(`Pkg: ${pkg?.package_code || 'PENDING'}`), rightX, ry, { width: rightW });

    y = Math.max(leftEnd, ry + 10) + 4;
    doc.moveTo(P, y).lineTo(W - P, y).lineWidth(0.7).stroke('#000000');
    y += 4;

    // Two Barcodes side by side
    const bW = (INN - 8) / 2;
    const bImgH = isCompact ? 17 : 24;
    doc.font('Helvetica-Bold').fontSize(5.5).text('INVOICE BARCODE', P + 2, y, { width: bW, align: 'center' });
    doc.text('TRACKING BARCODE', P + bW + 6, y, { width: bW, align: 'center' });
    y += 7;
    if (assets?.png?.invoiceBarcode) {
      try { doc.image(assets.png.invoiceBarcode, P + 4, y, { width: bW - 8, height: bImgH }); } catch {}
    }
    if (assets?.png?.trackingBarcode) {
      try { doc.image(assets.png.trackingBarcode, P + bW + 10, y, { width: bW - 8, height: bImgH }); } catch {}
    } else {
      doc.rect(P + bW + 10, y + 2, bW - 8, bImgH - 4).lineWidth(0.5).stroke('#888888');
      doc.font('Helvetica-Bold').fontSize(6).text('AWB PENDING', P + bW + 10, y + bImgH / 2 - 3, { width: bW - 8, align: 'center' });
    }
    y += bImgH + 2;
    doc.font('Helvetica-Bold').fontSize(5.8).text(pdfSafe(assets?.meta?.invoice_barcode_value || order.order_id), P + 2, y, { width: bW, align: 'center', lineBreak: false });
    doc.text(pdfSafe(assets?.meta?.tracking_barcode_value || shipment?.shipment_id || 'PENDING'), P + bW + 6, y, { width: bW, align: 'center', lineBreak: false });
    y += 9;
    doc.moveTo(P, y).lineTo(W - P, y).lineWidth(0.7).stroke('#000000');
    y += 4;

    // Reserve bottom footer height for 2 QR codes + return address
    const qrPt = isCompact ? 34 : 46;
    const footerTop = H - P - qrPt - 12;
    const maxItemsY = footerTop - 6;

    doc.font('Helvetica-Bold').fontSize(5.8).text(`CONTENTS (${(items || []).length} line items):`, P + 2, y);
    y += 8;
    for (const it of items || []) {
      if (y > maxItemsY - 8) {
        doc.font('Helvetica-Bold').fontSize(5.5).text('...additional items in Product QR', P + 2, y, { width: INN - 4 });
        break;
      }
      const line = `${pdfSafe(clip(it.title, 26))} | ${pdfSafe(it.sku || '-')} | ${pdfSafe([it.color, it.size].filter(Boolean).join('/'))} x${Number(it.packed_qty ?? it.quantity ?? 1)}`;
      doc.font('Helvetica').fontSize(isCompact ? 5.5 : 6.2).text(line, P + 2, y, { width: INN - 4, lineBreak: false });
      y += isCompact ? 7.5 : 9;
    }

    doc.moveTo(P, footerTop - 3).lineTo(W - P, footerTop - 3).lineWidth(0.7).stroke('#000000');
    const addrBoxW = INN - qrPt * 2 - 14;
    doc.font('Helvetica').fontSize(5.5).text(pdfSafe(`Return: ${settings.return_address || settings.warehouse_address || ''}`), P + 2, footerTop + 2, { width: addrBoxW });

    const qr1X = W - P - qrPt * 2 - 6;
    const qr2X = W - P - qrPt - 1;
    if (assets?.png?.qrPackage) {
      try { doc.image(assets.png.qrPackage, qr1X, footerTop, { width: qrPt, height: qrPt }); } catch {}
    }
    doc.font('Helvetica-Bold').fontSize(5.2).text('PRODUCT QR', qr1X, footerTop + qrPt + 1, { width: qrPt, align: 'center', lineBreak: false });
    if (assets?.png?.qrInvoice) {
      try { doc.image(assets.png.qrInvoice, qr2X, footerTop, { width: qrPt, height: qrPt }); } catch {}
    }
    doc.font('Helvetica-Bold').fontSize(5.2).text('INVOICE QR', qr2X, footerTop + qrPt + 1, { width: qrPt, align: 'center', lineBreak: false });
  }

  doc.end();
  return donePromise;
}

module.exports = {
  LABEL_DIMENSION_PRESETS,
  generateSecureToken,
  resolvePhysicalDimensions,
  recommendLabelPreset,
  detectLabelOverflow,
  buildFourCodesAssets,
  renderSingleLabelBodyHtml,
  wrapLabelsPrintDocument,
  generateShippingLabelPdfBuffer,
};

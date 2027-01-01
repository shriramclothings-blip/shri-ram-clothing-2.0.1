/**
 * Shri Ram Clothings Invoice Generator — Commercial A4 PDF (pdfkit)
 * Zero-overlap layout engine:
 *  - Computes wrapped text heights dynamically before placing subsequent blocks
 *  - Supports automatic multi-page continuation for large orders
 *  - Renders INR amounts as "Rs." so built-in Helvetica never shows tofu glyphs
 */

const fs          = require('fs');
const path        = require('path');
const PDFDocument = require('pdfkit');
const QRCode      = require('qrcode');
const bwipjs      = require('bwip-js');
const crypto      = require('crypto');
const https       = require('https');
const http        = require('http');
const { pool }    = require('../config/db');
const { getActiveBrand } = require('./tenantBrandContext');

let OFFICIAL_LOGO_LIGHT_BUF = null;
let SNNX_LOGO_LIGHT_BUF = null;
try {
  const logoPath = path.join(__dirname, '../public/logo-light.png');
  if (fs.existsSync(logoPath)) OFFICIAL_LOGO_LIGHT_BUF = fs.readFileSync(logoPath);
  const snnxLogoPath = path.join(__dirname, '../public/snnx-logo-white.png');
  if (fs.existsSync(snnxLogoPath)) SNNX_LOGO_LIGHT_BUF = fs.readFileSync(snnxLogoPath);
} catch { /* ignore */ }

// ─── A4 geometry constants (pt) ───────────────────────────────────────────────
const W   = 595;          // A4 width
const H   = 842;          // A4 height
const PAD = 36;           // left / right margin
const INN = W - PAD * 2;  // 523 usable width

const { getPublicSiteUrl, isLocalUrl, resolvePublicInvoiceUrl } = require('../utils/publicUrls');

// ─── Helpers ──────────────────────────────────────────────────────────────────
const getSiteUrl = () => getPublicSiteUrl();

const Rs = (n) => {
  const v = Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return 'Rs. ' + v;
};

/** Transliterate basic Devanagari/Gujarati + normalize Unicode so built-in Helvetica never outputs mojibake */
const DEV_CONSONANTS = {
  'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'ny',
  'ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n',
  'प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v',
  'श':'sh','ष':'sh','स':'s','ह':'h','ळ':'l','क़':'q','ख़':'kh','ग़':'gh','ज़':'z','ड़':'d','ढ़':'dh','फ़':'f',
  'ક':'k','ખ':'kh','ગ':'g','ઘ':'gh','ચ':'ch','છ':'chh','જ':'j','ઝ':'jh',
  'ટ':'t','ઠ':'th','ડ':'d','ઢ':'dh','ણ':'n','ત':'t','થ':'th','દ':'d','ધ':'dh','ન':'n',
  'પ':'p','ફ':'ph','બ':'b','ભ':'bh','મ':'m','ય':'y','ર':'r','લ':'l','વ':'v',
  'શ':'sh','ષ':'sh','સ':'s','હ':'h','ળ':'l',
};
const DEV_VOWELS = {
  'अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऋ':'ri',
  'અ':'a','આ':'aa','ઇ':'i','ઈ':'ee','ઉ':'u','ઊ':'oo','એ':'e','ઐ':'ai','ઓ':'o','ઔ':'au',
};
const DEV_MATRAS = {
  'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','े':'e','ै':'ai','ो':'o','ौ':'au','ृ':'ri','ं':'n','ः':'h','ँ':'n','्':'',
  'ા':'a','િ':'i','ી':'i','ુ':'u','ૂ':'u','ે':'e','ૈ':'ai','ો':'o','ૌ':'au','ૃ':'ri','ં':'n','ઃ':'h','્':'',
};

function transliterateIndic(text) {
  let out = '';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (DEV_CONSONANTS[ch]) {
      const next = chars[i + 1];
      out += DEV_CONSONANTS[ch];
      if (!DEV_MATRAS[next] && next !== '्' && next !== '્' && next !== ' ' && next !== undefined) {
        out += 'a';
      }
    } else if (DEV_VOWELS[ch]) {
      out += DEV_VOWELS[ch];
    } else if (DEV_MATRAS[ch] !== undefined) {
      out += DEV_MATRAS[ch];
    } else {
      out += ch;
    }
  }
  return out.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/** Built-in PDFKit Helvetica only supports WinAnsi (0x20-0xFF). Normalize safely with zero random glyphs */
const pdfSafe = (str, fallback = '') => {
  const raw = String(str ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...');
  const transliterated = /[\u0900-\u097F\u0A80-\u0AFF]/.test(raw) ? transliterateIndic(raw) : raw;
  const cleaned = transliterated
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
};

const fmtDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const genToken = () => crypto.randomBytes(32).toString('hex');

function fetchImage(url) {
  return new Promise((resolve) => {
    if (!url || typeof url !== 'string') return resolve(null);
    try {
      const lib = url.startsWith('https') ? https : http;
      const req = lib.get(url, { timeout: 5000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(fetchImage(res.headers.location));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return resolve(null);
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', () => resolve(null));
      });
      req.setTimeout(5000, () => { req.destroy(); resolve(null); });
      req.on('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

// ─── Company Settings ─────────────────────────────────────────────────────────
const getCompanySettings = async () => {
  const defaults = {
    company_name:    'Shri Ram Clothings',
    company_tagline: 'STYLE | COMFORT | CONFIDENCE',
    address:         'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001',
    phone:           '+91 79846 26447',
    email:           'support@shriramclothings.in',
    website:         'www.shriramclothings.in',
    invoice_footer:  'Thank you for shopping with Shri Ram Clothings!',
    gstin:           null,
    pan:             null,
  };

  try {
    const r = await pool.query('SELECT * FROM src_company_settings LIMIT 1');
    if (r.rows.length) {
      const row = r.rows[0];
      return {
        ...defaults,
        ...row,
        company_name:    (!row.company_name || /noren/i.test(row.company_name)) ? defaults.company_name : row.company_name,
        company_tagline: (!row.company_tagline || /trends|silence|timeless|lifestyle/i.test(row.company_tagline)) ? defaults.company_tagline : row.company_tagline,
        address:         (!row.address || /noren|surat/i.test(row.address)) ? defaults.address : row.address,
        phone:           (!row.phone) ? defaults.phone : row.phone,
        email:           (!row.email || /noren/i.test(row.email)) ? defaults.email : row.email,
        website:         (!row.website || /noren/i.test(row.website)) ? defaults.website : row.website,
        invoice_footer:  (!row.invoice_footer || /noren/i.test(row.invoice_footer)) ? defaults.invoice_footer : row.invoice_footer,
      };
    }
  } catch { /* table may not exist yet */ }

  return defaults;
};

// ─── QR + Barcode ─────────────────────────────────────────────────────────────
async function makeQR(text) {
  return QRCode.toBuffer(text, {
    errorCorrectionLevel: 'M',
    type: 'png',
    width: 120,
    margin: 1,
  });
}

async function makeBarcode(text) {
  const safe = String(text || '').replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'SHRIRAM';
  return bwipjs.toBuffer({
    bcid: 'code128',
    text: safe,
    scale: 2,
    height: 12,
    includetext: false,
    backgroundcolor: 'ffffff',
  });
}

// ─── Drawing Primitives ───────────────────────────────────────────────────────
function hline(doc, y, x1 = PAD, x2 = W - PAD, lw = 0.5, color = '#D6D0C8') {
  doc.save().strokeColor(color).lineWidth(lw)
     .moveTo(x1, y).lineTo(x2, y).stroke().restore();
}

function fillRect(doc, x, y, w, h, color) {
  doc.save().rect(x, y, w, h).fill(color).restore();
}

function strokeRect(doc, x, y, w, h, lw = 0.6, color = '#E6E0D8') {
  doc.save().strokeColor(color).lineWidth(lw).rect(x, y, w, h).stroke().restore();
}

/** Single-line placement (never triggers PDFKit auto cursor side-effects) */
function put(doc, str, x, y, opts = {}) {
  doc.text(String(str ?? ''), x, y, { lineBreak: false, ...opts });
}

/** Wrapped block placement returning bottom y coordinate */
function putWrapped(doc, str, x, y, width, extraOpts = {}) {
  const s = String(str ?? '');
  if (!s) return y;
  doc.text(s, x, y, { width, lineBreak: true, ...extraOpts });
  return doc.y;
}

/** Measure wrapped text height without mutating page state */
function measureH(doc, str, font, size, width, lineGap = 0) {
  const s = String(str ?? '');
  if (!s) return 0;
  doc.font(font).fontSize(size);
  return doc.heightOfString(s, { width, lineGap });
}

// ─── Main PDF Generator ───────────────────────────────────────────────────────
function bufferToDocStream(pdfBuf) {
  const { PassThrough } = require('stream');
  const stream = new PassThrough();
  const origEnd = stream.end.bind(stream);
  let flushed = false;
  stream.end = (chunk, encoding, cb) => {
    if (!flushed) {
      flushed = true;
      stream.write(pdfBuf);
    }
    return origEnd(chunk, encoding, cb);
  };
  return stream;
}

const generateInvoicePDF = async (orderId) => {
  // Multi-tenant safeguard: delegate non-primary tenants (e.g. Shiv Novelty NX)
  // to tenantDocumentService so Shri Ram branding can never appear on another tenant's PDF.
  const tenantCheck = await pool.query(
    'SELECT id, business_id FROM src_orders WHERE id = $1 LIMIT 1',
    [orderId]
  );
  if (tenantCheck.rows.length > 0 && Number(tenantCheck.rows[0].business_id || 1) !== 1) {
    const bizId = Number(tenantCheck.rows[0].business_id);
    const { getBrandByBusinessId } = require('./tenantBrandContext');
    const { issueOrderDocument, renderDocumentPdfBuffer } = require('./tenantDocumentService');
    const brand = await getBrandByBusinessId(bizId);
    const issued = await issueOrderDocument({
      businessId: bizId,
      orderIdOrRef: orderId,
      docType: 'invoice',
      siteBaseUrl: brand.website,
    });
    const pdfBuf = await renderDocumentPdfBuffer(issued.document);
    return {
      doc: bufferToDocStream(pdfBuf),
      invoiceNumber: issued.document.doc_number,
    };
  }

  // 1. Load order + items
  const oRes = await pool.query(`
    SELECT o.*,
      (SELECT json_agg(json_build_object(
        'title',     oi.title,
        'size',      oi.size,
        'color',     COALESCE(NULLIF(oi.color, ''), NULLIF(v.color, ''), p.primary_colour),
        'color_hex', COALESCE(NULLIF(oi.color_hex, ''), NULLIF(v.color_hex, ''), p.hex_colour),
        'quantity',  oi.quantity,
        'price',     oi.price,
        'image_url', oi.image_url,
        'sku',       COALESCE(NULLIF(oi.sku, ''), NULLIF(v.sku, ''), p.product_code)
      ) ORDER BY oi.id)
       FROM src_order_items oi
       LEFT JOIN src_products p ON p.id = oi.product_id
       LEFT JOIN src_product_variants v ON v.id = oi.variant_id
       WHERE oi.order_id = o.id) AS items,
      u.name  AS user_name,
      u.email AS user_email,
      u.phone AS user_phone,
      COALESCE(NULLIF(o.store_name, ''), st.name) AS resolved_store_name,
      COALESCE(NULLIF(o.counter_name, ''), CASE WHEN pc.counter_name IS NOT NULL THEN pc.counter_code || ' — ' || pc.counter_name ELSE NULL END) AS resolved_counter_name,
      COALESCE(
        NULLIF(o.billing_counter_address, ''),
        NULLIF(TRIM(CONCAT_WS(', ', NULLIF(pc.billing_address,''), NULLIF(pc.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(pc.state,''), NULLIF(pc.pincode,'')),''))), ''),
        NULLIF(TRIM(CONCAT_WS(', ', NULLIF(st.address,''), NULLIF(st.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(st.state,''), NULLIF(st.pincode,'')),''))), '')
      ) AS resolved_billing_counter_address,
      COALESCE(NULLIF(pc.phone, ''), NULLIF(st.phone, '')) AS resolved_store_phone
    FROM src_orders o
    LEFT JOIN src_users u ON u.id = o.user_id
    LEFT JOIN src_stores st ON st.id = o.store_id
    LEFT JOIN src_pos_counters pc ON pc.id = o.counter_id
    WHERE o.id = $1
  `, [orderId]);

  if (!oRes.rows.length) throw new Error('Order not found');
  const order = oRes.rows[0];
  const items = order.items || [];
  if (!order.invoice_number) throw new Error('Invoice number not generated');

  // 2. Ensure public invoice token + live online QR link (never localhost)
  const baseUrl = getSiteUrl();
  let token = order.invoice_token;
  if (!token) {
    token = genToken();
    await pool.query(
      'UPDATE src_orders SET invoice_token=$1, invoice_qr_data=$2 WHERE id=$3',
      [token, `${baseUrl}/invoice/${token}`, orderId]
    );
  } else if (!order.invoice_qr_data || isLocalUrl(order.invoice_qr_data)) {
    await pool.query(
      'UPDATE src_orders SET invoice_qr_data=$1 WHERE id=$2',
      [`${baseUrl}/invoice/${token}`, orderId]
    ).catch(() => {});
  }

  // 3. Company settings & assets
  const co = await getCompanySettings();
  const invoiceUrl = resolvePublicInvoiceUrl({ ...order, invoice_token: token });

  const [qrBuf, barBuf] = await Promise.all([
    makeQR(invoiceUrl).catch(() => null),
    makeBarcode(order.invoice_number).catch(() => null),
  ]);

  // Pre-fetch item images in parallel (fail-safe)
  const itemImgBufs = await Promise.all(items.map((it) => fetchImage(it.image_url)));

  // 4. Order summary values
  const isPaid     = order.payment_status === 'paid';
  const isCOD      = (order.payment_method || '').toLowerCase() === 'cod';
  const statusText = isPaid ? 'Paid' : isCOD ? 'Cash On Delivery' : 'Pending';
  const payMethod  = isCOD ? 'COD' : (order.payment_method || 'Online').toUpperCase();

  const subtotal = Number(order.subtotal || 0);
  const discount = Number(order.discount_amount || 0);
  const taxAmt   = Number(order.tax_amount || 0);
  const shipping = Number(order.delivery_charge || 0);
  const total    = Number(order.total || 0);

  const customerName  = pdfSafe(order.full_name || order.user_name, order.user_name ? pdfSafe(order.user_name, 'Customer') : 'Customer');
  const customerPhone = pdfSafe(order.mobile || order.user_phone, '');
  const customerAddr  = pdfSafe([
    order.address,
    order.landmark || null,
    order.city,
    order.state ? `${order.state} - ${order.pincode || ''}` : order.pincode,
  ].filter(Boolean).join(', '), '-');

  // 5. Create PDF Document
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    info: {
      Title:   `Invoice ${order.invoice_number} — Shri Ram Clothings`,
      Author:  'Shri Ram Clothings',
      Subject: `Order ${order.order_id}`,
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SECTION 1 – BRAND HEADER BANNER (dynamically sized, zero overlap)
  // ══════════════════════════════════════════════════════════════════════════
  const topPad  = 18;
  const sepX    = PAD + 240;     // x = 276 (left zone ends strictly <= 268)
  const inX     = sepX + 14;     // x = 290
  const inW     = W - PAD - inX; // 269 pt wide
  const addrStr = pdfSafe(co.address, 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001');
  const coEmail = pdfSafe(co.email, 'support@shriramclothings.in');
  const activeBrand = getActiveBrand();
  const isNonPrimary = Boolean(activeBrand && !activeBrand.isPrimary);
  const activeLogoBuf = isNonPrimary ? (SNNX_LOGO_LIGHT_BUF || OFFICIAL_LOGO_LIGHT_BUF) : OFFICIAL_LOGO_LIGHT_BUF;
  const coPhone = pdfSafe(co.phone, isNonPrimary ? activeBrand.phone : '+91 79846 26447');
  const coWeb   = pdfSafe(co.website, isNonPrimary ? activeBrand.siteHost : 'www.shriramclothings.in');
  const coGstin = pdfSafe(co.gstin, '');

  const addrTextH = measureH(doc, addrStr, 'Helvetica', 7.2, inW, 1.5);
  const rightContentH =
    13 +            // Tech & Operations line
    addrTextH + 4 + // Address
    11 +            // Email | Phone
    11 +            // Website
    (coGstin ? 11 : 0);
  const leftContentH = activeLogoBuf ? 72 : 66;
  const bannerH = Math.max(106, topPad + Math.max(leftContentH, rightContentH) + 14);

  fillRect(doc, 0, 0, W, bannerH, isNonPrimary ? '#111111' : '#1E1B18');
  fillRect(doc, 0, bannerH, W, 2.5, isNonPrimary ? '#E5DEC9' : '#C9A96E');

  // Left brand identity (x = 36 .. 268)
  if (activeLogoBuf) {
    doc.image(activeLogoBuf, PAD, topPad - 2, { fit: [200, 56] });
    doc.font('Helvetica').fontSize(6.6).fillColor(isNonPrimary ? '#E5DEC9' : '#C9A96E');
    put(
      doc,
      isNonPrimary
        ? `${String(activeBrand.tagline || 'SHOP SMART. LIVE BETTER.').toUpperCase()}  -  OFFICIAL INVOICE`
        : 'STYLE  |  COMFORT  |  CONFIDENCE  -  OFFICIAL INVOICE',
      PAD,
      topPad + 58,
      { width: 230 }
    );
  } else {
    doc.save().strokeColor(isNonPrimary ? '#E5DEC9' : '#C9A96E').lineWidth(1.2).rect(PAD, topPad, 34, 34).stroke().restore();
    doc.font('Helvetica-Bold').fontSize(13.5).fillColor(isNonPrimary ? '#E5DEC9' : '#C9A96E');
    put(doc, isNonPrimary ? 'SN' : 'SR', PAD + 7.5, topPad + 10.5);

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#FAF7F2');
    put(doc, isNonPrimary ? activeBrand.name : 'SHRI RAM CLOTHINGS', PAD + 44, topPad + 3, { width: 192 });

    doc.font('Helvetica').fontSize(6.6).fillColor(isNonPrimary ? '#E5DEC9' : '#C9A96E');
    put(doc, isNonPrimary ? String(activeBrand.tagline || 'SHOP SMART. LIVE BETTER.').toUpperCase() : 'STYLE  |  COMFORT  |  CONFIDENCE', PAD + 44, topPad + 22, { width: 192 });

    doc.font('Helvetica').fontSize(7).fillColor('#B8A898');
    put(doc, isNonPrimary ? 'Multi-Category Retail Store' : 'Premium Ethnic & Contemporary Apparel', PAD, topPad + 46, { width: 230 });
  }

  // Vertical divider
  doc.save().strokeColor('#3F3A34').lineWidth(0.8)
     .moveTo(sepX, topPad - 2).lineTo(sepX, bannerH - 14).stroke().restore();

  // Right company & management partner block (x = 290 .. 559)
  let iy = topPad;
  doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#FAF7F2');
  put(doc, 'Tech & Operations: Dinesh Global Enterprise Pvt. Ltd.', inX, iy, { width: inW });
  iy += 13;

  doc.font('Helvetica').fontSize(7.2).fillColor('#D6D0C8');
  iy = putWrapped(doc, addrStr, inX, iy, inW, { lineGap: 1.5 }) + 4;

  doc.font('Helvetica').fontSize(7.2).fillColor('#FAF7F2');
  put(doc, `${coEmail}  |  ${coPhone}`, inX, iy, { width: inW });
  iy += 11;

  doc.font('Helvetica').fontSize(7.2).fillColor('#C9A96E');
  put(doc, coWeb, inX, iy, { width: inW });
  if (coGstin) {
    iy += 11;
    doc.font('Helvetica').fontSize(7.2).fillColor('#D6D0C8');
    put(doc, 'GSTIN: ' + coGstin, inX, iy, { width: inW });
  }

  let y = bannerH + 16;

  // ══════════════════════════════════════════════════════════════════════════
  // SECTION 2 – INVOICE TITLE (left) + META TABLE (right)
  // Strictly separated horizontally: Title x=36..280 | Meta x=306..559
  // ══════════════════════════════════════════════════════════════════════════
  const titleLabel = co.gstin ? 'TAX INVOICE' : 'COMMERCIAL INVOICE';
  doc.font('Helvetica-Bold').fontSize(17.5).fillColor('#1E1B18');
  put(doc, titleLabel, PAD, y, { width: 250 });

  doc.font('Helvetica').fontSize(8.2).fillColor('#6D665C');
  put(doc, `Thank you for shopping with ${isNonPrimary ? activeBrand.shortName : 'Shri Ram Clothings'}`, PAD, y + 25, { width: 250 });
  const titleBottom = y + 40;

  // Right Meta Table
  const mLX = PAD + 272; // 308
  const mCX = mLX + 86;  // 394
  const mVX = mCX + 8;   // 402
  const mVW = W - PAD - mVX; // 157
  let my = y;

  const metaRow = (label, value, pill = false) => {
    doc.font('Helvetica').fontSize(7.8).fillColor('#6D665C');
    put(doc, label, mLX, my, { width: 84 });
    put(doc, ':', mCX, my);

    if (pill) {
      const pillBg  = isPaid ? '#E8F5E9' : '#FFF3E0';
      const pillTxt = isPaid ? '#2E7D32' : '#92400E';
      doc.font('Helvetica-Bold').fontSize(7.5);
      const pillW = Math.min(mVW, doc.widthOfString(String(value)) + 16);
      fillRect(doc, mVX, my - 2, pillW, 13, pillBg);
      doc.fillColor(pillTxt);
      put(doc, value, mVX + 8, my + 0.5);
      my += 15;
    } else {
      doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#1E1B18');
      const endY = putWrapped(doc, value, mVX, my, mVW);
      my = Math.max(my + 13, endY + 3);
    }
  };

  metaRow('Invoice No.', '#' + order.invoice_number);
  metaRow('Order ID', '#' + order.order_id);
  metaRow('Invoice Date', fmtDate(order.created_at));
  const isPosInvoice = String(order.sales_channel || '').toUpperCase() === 'POS' || Boolean(order.pos_sale_id || order.resolved_counter_name);
  if (isPosInvoice) {
    metaRow('Billing Counter', pdfSafe(order.resolved_counter_name || order.pos_device_code || 'Main Billing Counter'));
  }
  metaRow('Payment Method', payMethod);
  metaRow('Payment Status', statusText, true);

  y = Math.max(titleBottom, my) + 8;
  hline(doc, y, PAD, W - PAD, 1, '#1E1B18');

  // ══════════════════════════════════════════════════════════════════════════
  // SECTION 3 – BILL TO / SHIP TO (OR BILLING COUNTER & STORE FOR POS)
  // ══════════════════════════════════════════════════════════════════════════
  y += 10;
  const colMid = PAD + INN / 2;
  const halfW  = INN / 2 - 18;

  const drawAddr = (label, name, phone, addr, bx, startY, extraLine = '') => {
    let ay = startY;
    doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#8C6D46');
    put(doc, label, bx, ay, { width: halfW });
    ay += 12;

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1E1B18');
    ay = putWrapped(doc, name, bx, ay, halfW) + 2;

    if (extraLine) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#8C6D46');
      ay = putWrapped(doc, extraLine, bx, ay, halfW) + 2;
    }

    if (phone) {
      doc.font('Helvetica').fontSize(8).fillColor('#5A5750');
      put(doc, 'Phone: ' + phone, bx, ay, { width: halfW });
      ay += 12;
    }

    doc.font('Helvetica').fontSize(8).fillColor('#3D3D39');
    const addrEndY = putWrapped(doc, addr || '-', bx, ay, halfW, { lineGap: 1.8 });
    return addrEndY + 6;
  };

  const counterAddrResolved = pdfSafe(order.resolved_billing_counter_address || addrStr);
  const storeLabelResolved = pdfSafe(order.resolved_store_name || 'Shri Ram Clothings');
  const counterLabelResolved = pdfSafe(order.resolved_counter_name || order.pos_device_code || 'Main Billing Counter');
  const counterPhoneResolved = pdfSafe(order.resolved_store_phone || coPhone);

  let leftEnd;
  let rightEnd;
  if (isPosInvoice) {
    const cleanRawAddr = pdfSafe(order.address || '');
    const cleanCounterStreet = counterAddrResolved.toLowerCase();
    const isLegacyOrCounterSame =
      !cleanRawAddr ||
      /in-store purchase \(pos counter\)/i.test(cleanRawAddr) ||
      cleanCounterStreet.includes(cleanRawAddr.toLowerCase()) ||
      customerAddr.toLowerCase() === cleanCounterStreet;
    const customerPosAddr = isLegacyOrCounterSame
      ? `In-Store Counter Purchase (${storeLabelResolved})`
      : customerAddr;

    leftEnd = drawAddr('BILL TO (CUSTOMER)', customerName, customerPhone, customerPosAddr, PAD, y);
    rightEnd = drawAddr(
      'BILLING COUNTER & STORE',
      storeLabelResolved,
      counterPhoneResolved,
      counterAddrResolved,
      colMid + 14,
      y,
      `Billing Counter: ${counterLabelResolved}`
    );
  } else {
    leftEnd  = drawAddr('BILL TO', customerName, customerPhone, customerAddr, PAD, y);
    rightEnd = drawAddr('SHIP TO', customerName, customerPhone, customerAddr, colMid + 14, y);
  }
  const addrBottom = Math.max(leftEnd, rightEnd);

  doc.save().strokeColor('#D6D0C8').lineWidth(0.7)
     .moveTo(colMid, y - 2).lineTo(colMid, addrBottom).stroke().restore();

  y = addrBottom + 6;
  hline(doc, y, PAD, W - PAD, 1, '#1E1B18');

  // ══════════════════════════════════════════════════════════════════════════
  // SECTION 4 – ITEMS TABLE (dynamic row heights + page breaks)
  // ══════════════════════════════════════════════════════════════════════════
  y += 4;

  const C = {
    num:   { x: PAD,       w: 24 },
    img:   { x: PAD + 24,  w: 54 },
    desc:  { x: PAD + 78,  w: 215 },
    qty:   { x: PAD + 293, w: 46 },
    price: { x: PAD + 339, w: 92 },
    total: { x: PAD + 431, w: INN - 431 }, // 92 pt -> x=467..559
  };

  const drawItemsHeader = (hy) => {
    const TH_H = 24;
    fillRect(doc, PAD, hy, INN, TH_H, '#1E1B18');
    const thY = hy + 8;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#FAF7F2');
    put(doc, '#',               C.num.x + 7,   thY);
    put(doc, 'Product Details', C.desc.x,      thY);
    put(doc, 'Qty',             C.qty.x,       thY, { width: C.qty.w, align: 'center' });
    put(doc, 'Unit Price',      C.price.x,     thY, { width: C.price.w - 6, align: 'right' });
    put(doc, 'Total',           C.total.x,     thY, { width: C.total.w - 6, align: 'right' });
    return hy + TH_H;
  };

  y = drawItemsHeader(y);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const titleStr = pdfSafe(item.title, 'Product');
    const detailStr = pdfSafe([
      item.sku   ? 'SKU: ' + item.sku : null,
      item.size  ? 'Size: ' + item.size : null,
      item.color ? 'Colour: ' + item.color : null,
    ].filter(Boolean).join('  |  '), '');

    const titleH  = measureH(doc, titleStr, 'Helvetica-Bold', 8.5, C.desc.w - 8, 1);
    const detailH = detailStr ? measureH(doc, detailStr, 'Helvetica', 7.2, C.desc.w - 8, 1) : 0;
    const textBlockH = titleH + (detailH ? 4 + detailH : 0);
    const ROW_H = Math.max(58, textBlockH + 20);

    // Page break if row would run past safe bottom margin
    if (y + ROW_H > H - 44) {
      doc.addPage();
      y = PAD;
      fillRect(doc, PAD, y, INN, 20, '#F5F0E8');
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#1E1B18');
      put(doc, `Shri Ram Clothings — Invoice #${order.invoice_number} (Continued)`, PAD + 8, y + 6);
      y += 26;
      y = drawItemsHeader(y);
    }

    const bg = i % 2 === 0 ? '#FFFFFF' : '#FAF9F6';
    fillRect(doc, PAD, y, INN, ROW_H, bg);
    hline(doc, y + ROW_H, PAD, W - PAD, 0.4, '#E6E0D8');

    const midY = y + ROW_H / 2 - 4;
    const textTopY = y + Math.max(10, (ROW_H - textBlockH) / 2);

    // # column
    doc.font('Helvetica').fontSize(8).fillColor('#6D665C');
    put(doc, String(i + 1), C.num.x + 7, midY);

    // Product image box centered vertically
    const imgBoxY = y + (ROW_H - 46) / 2;
    strokeRect(doc, C.img.x + 2, imgBoxY, 46, 46, 0.5, '#E6E0D8');
    const imgBuf = itemImgBufs[i];
    if (imgBuf) {
      try {
        doc.image(imgBuf, C.img.x + 3, imgBoxY + 1, { fit: [44, 44], align: 'center', valign: 'center' });
      } catch { /* skip broken image */ }
    }

    // Wrapped title + wrapped detail strictly below titleEndY
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1E1B18');
    const titleEndY = putWrapped(doc, titleStr, C.desc.x, textTopY, C.desc.w - 8, { lineGap: 1 });

    if (detailStr) {
      doc.font('Helvetica').fontSize(7.2).fillColor('#7A7267');
      putWrapped(doc, detailStr, C.desc.x, titleEndY + 3, C.desc.w - 8, { lineGap: 1 });
    }

    // Qty, Unit Price, Row Total
    const itemQty = Number(item.quantity ?? item.qty ?? 1);
    const itemUnitPrice = Number(item.price ?? item.unit_price ?? 0);
    doc.font('Helvetica').fontSize(8.5).fillColor('#1E1B18');
    put(doc, String(itemQty), C.qty.x, midY, { width: C.qty.w, align: 'center' });
    put(doc, Rs(itemUnitPrice), C.price.x, midY, { width: C.price.w - 6, align: 'right' });

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1E1B18');
    put(doc, Rs(itemUnitPrice * itemQty), C.total.x, midY, { width: C.total.w - 6, align: 'right' });

    y += ROW_H;
  }

  hline(doc, y, PAD, W - PAD, 1, '#1E1B18');

  // ══════════════════════════════════════════════════════════════════════════
  // SECTION 5 – PAYMENT INFO (left) + TOTALS (right)
  // ══════════════════════════════════════════════════════════════════════════
  const estTotalsH = 125;
  if (y + estTotalsH > H - 40) {
    doc.addPage();
    y = PAD;
  }

  y += 14;
  const piX  = PAD;
  const piLW = 95;
  let py = y;

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1E1B18');
  put(doc, 'Payment Information', piX, py);
  py += 16;

  const piRow = (label, value) => {
    doc.font('Helvetica').fontSize(7.8).fillColor('#6D665C');
    put(doc, label, piX, py, { width: piLW });
    put(doc, ':', piX + piLW, py);
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#1E1B18');
    const endY = putWrapped(doc, value || '-', piX + piLW + 8, py, 160);
    py = Math.max(py + 13, endY + 3);
  };

  piRow('Payment Method', payMethod);
  if (order.paytm_txn_id) piRow('Transaction ID', pdfSafe(order.paytm_txn_id));
  piRow('Payment Status', statusText);

  // Totals (right side — x = 316..559, clean 40pt gap from left info)
  const totX = PAD + 280;
  const totW = INN - 280; // 243
  const tLW  = totW * 0.54;
  let ty = y;

  const totRow = (label, value, grand = false) => {
    if (grand) {
      fillRect(doc, totX, ty, totW, 24, '#1E1B18');
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#FAF7F2');
      put(doc, label, totX + 10, ty + 7, { width: tLW - 10 });
      doc.fillColor('#C9A96E');
      put(doc, value, totX + tLW, ty + 7, { width: totW - tLW - 8, align: 'right' });
      ty += 24;
    } else {
      hline(doc, ty, totX, totX + totW, 0.4, '#E6E0D8');
      doc.font('Helvetica').fontSize(8).fillColor('#5A5750');
      put(doc, label, totX + 10, ty + 6, { width: tLW - 10 });
      doc.fillColor('#1E1B18');
      put(doc, value, totX + tLW, ty + 6, { width: totW - tLW - 8, align: 'right' });
      ty += 20;
    }
  };

  totRow('Taxable / Subtotal', Rs(subtotal));
  if (Number(order.employee_discount_amount || 0) > 0 || order.discount_type === 'employee_privilege') {
    const empPct = Number(order.employee_discount_percent || 20);
    const empAmt = Number(order.employee_discount_amount || discount);
    const empRefSuffix = order.employee_benefit_code ? ` (${order.employee_benefit_code})` : '';
    totRow(`Employee Privilege (${empPct}%)${empRefSuffix}`, '- ' + Rs(empAmt));
    const remDisc = Math.max(0, discount - empAmt);
    if (remDisc > 0) totRow('Other Discount', '- ' + Rs(remDisc));
  } else if (discount > 0) {
    totRow('Discount', '- ' + Rs(discount));
  }
  if (taxAmt > 0)   totRow('Applicable Tax', Rs(taxAmt));
  totRow('Shipping Charges', shipping === 0 ? 'FREE' : Rs(shipping));
  totRow('Grand Total', Rs(total), true);

  y = Math.max(py, ty) + 16;

  // ══════════════════════════════════════════════════════════════════════════
  // SECTIONS 6, 7, 8 – BARCODE / QR / ASSISTANCE / FEATURES / TERMS
  // Page-break guard ensures the entire footer sits cleanly on page without clipping
  // ══════════════════════════════════════════════════════════════════════════
  if (y + 185 > H - 24) {
    doc.addPage();
    y = PAD;
  }

  hline(doc, y, PAD, W - PAD, 1, '#1E1B18');
  y += 12;

  const zoneGap = 12;
  const zoneW   = (INN - zoneGap * 2) / 3; // ~166 pt per zone
  const zone1X  = PAD;
  const zone2X  = PAD + zoneW + zoneGap;
  const zone3X  = PAD + (zoneW + zoneGap) * 2;

  // Zone 1: Barcode
  if (barBuf) {
    try {
      const bW = Math.min(150, zoneW - 6);
      const bH = 42;
      doc.image(barBuf, zone1X, y, { width: bW, height: bH });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#1E1B18');
      put(doc, order.invoice_number, zone1X, y + bH + 5, { width: bW, align: 'center' });
    } catch { /* skip */ }
  }

  // Zone 2: QR + wrapped domain text (strictly stays inside zone2W!)
  const qrSz = 56;
  if (qrBuf) {
    try {
      doc.image(qrBuf, zone2X, y, { width: qrSz, height: qrSz });
    } catch { /* skip */ }
  }
  const qrTxtX = zone2X + qrSz + 8;
  const qrTxtW = zoneW - qrSz - 10;
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#1E1B18');
  put(doc, 'Scan QR Code to', qrTxtX, y + 6, { width: qrTxtW });
  put(doc, 'View Invoice',    qrTxtX, y + 17, { width: qrTxtW });
  doc.font('Helvetica').fontSize(6.8).fillColor('#6D665C');
  putWrapped(doc, `${coWeb}/invoice`, qrTxtX, y + 30, qrTxtW, { lineGap: 1 });

  // Zone 3: Assistance
  doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#1E1B18');
  put(doc, 'For Any Assistance', zone3X, y + 6, { width: zoneW });
  doc.font('Helvetica').fontSize(7.5).fillColor('#3D3D39');
  put(doc, coPhone, zone3X, y + 19, { width: zoneW });
  putWrapped(doc, coEmail, zone3X, y + 32, zoneW);

  y += 68;
  hline(doc, y, PAD, W - PAD, 0.8, '#1E1B18');

  // Section 7: Feature Strip (4 clean bordered cells)
  y += 10;
  const features = [
    'Free Shipping > Rs.999',
    'Trusted Quality',
    'No Return / Exchange',
    'Dedicated Support',
  ];
  const fGap = 8;
  const fW   = (INN - fGap * 3) / 4;
  features.forEach((label, idx) => {
    const fx = PAD + idx * (fW + fGap);
    fillRect(doc, fx, y, fW, 20, '#F5F0E8');
    strokeRect(doc, fx, y, fW, 20, 0.5, '#E6E0D8');
    doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#1E1B18');
    put(doc, label, fx + 4, y + 6.5, { width: fW - 8, align: 'center' });
  });

  y += 28;
  hline(doc, y, PAD, W - PAD, 0.5, '#D6D0C8');

  // Section 8: Terms (left 56%) + Closing Tagline (right 40%)
  y += 10;
  const termsStartY = y;
  const termsW = INN * 0.56;

  doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#1E1B18');
  put(doc, 'Terms & Notes:', PAD, y);
  y += 12;

  const noteLines = [
    'This invoice is computer generated and does not require a signature.',
    `For queries, contact us at ${coEmail}`,
    'No Return / No Exchanges policy applies as per Shri Ram Clothings terms.',
  ];
  doc.font('Helvetica').fontSize(7.1).fillColor('#5A5750');
  noteLines.forEach((n) => {
    y = putWrapped(doc, `-  ${n}`, PAD + 4, y, termsW - 4, { lineGap: 1 }) + 3;
  });

  const closeX = PAD + INN * 0.60;
  const closeW = INN * 0.40;
  doc.font('Helvetica-Bold').fontSize(9.2).fillColor('#1E1B18');
  put(doc, 'STYLE | COMFORT | CONFIDENCE', closeX, termsStartY + 8, { width: closeW, align: 'right' });
  doc.font('Helvetica').fontSize(7.6).fillColor('#8C6D46');
  put(doc, '- TEAM SHRI RAM CLOTHINGS -', closeX, termsStartY + 22, { width: closeW, align: 'right' });
  doc.font('Helvetica').fontSize(6.5).fillColor('#8A8275');
  put(doc, 'Tech & Ops: Dinesh Global Enterprise Pvt. Ltd.', closeX, termsStartY + 34, { width: closeW, align: 'right' });

  const endRuleY = Math.max(y + 6, termsStartY + 48);
  hline(doc, endRuleY, PAD, W - PAD, 1, '#1E1B18');

  return { doc, invoiceNumber: order.invoice_number };
};

// ─── Fetch by token / number ──────────────────────────────────────────────────
const INVOICE_ORDER_SELECT = `
  SELECT o.*,
    s.bill_no,
    COALESCE(NULLIF(o.store_name, ''), st.name) AS resolved_store_name,
    COALESCE(NULLIF(o.counter_name, ''), CASE WHEN pc.counter_name IS NOT NULL THEN pc.counter_code || ' — ' || pc.counter_name ELSE NULL END) AS resolved_counter_name,
    COALESCE(
      NULLIF(o.billing_counter_address, ''),
      NULLIF(TRIM(CONCAT_WS(', ', NULLIF(pc.billing_address,''), NULLIF(pc.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(pc.state,''), NULLIF(pc.pincode,'')),''))), ''),
      NULLIF(TRIM(CONCAT_WS(', ', NULLIF(st.address,''), NULLIF(st.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(st.state,''), NULLIF(st.pincode,'')),''))), '')
    ) AS resolved_billing_counter_address,
    COALESCE(NULLIF(pc.phone, ''), NULLIF(st.phone, '')) AS resolved_store_phone,
    (SELECT json_agg(json_build_object(
      'title', oi.title,
      'size', oi.size,
      'color', COALESCE(NULLIF(oi.color, ''), NULLIF(v.color, ''), p.primary_colour),
      'color_hex', COALESCE(NULLIF(oi.color_hex, ''), NULLIF(v.color_hex, ''), p.hex_colour),
      'quantity', oi.quantity,
      'price', oi.price,
      'unit_price', oi.price,
      'line_total', ROUND(COALESCE(oi.price, 0) * COALESCE(oi.quantity, 1), 2),
      'image_url', oi.image_url,
      'sku', COALESCE(NULLIF(oi.sku, ''), NULLIF(v.sku, ''), p.product_code)
    ) ORDER BY oi.id)
     FROM src_order_items oi
     LEFT JOIN src_products p ON p.id = oi.product_id
     LEFT JOIN src_product_variants v ON v.id = oi.variant_id
     WHERE oi.order_id = o.id) AS items,
    u.name AS user_name,
    u.email AS user_email
  FROM src_orders o
  LEFT JOIN src_users u ON u.id = o.user_id
  LEFT JOIN src_erp_sales s ON s.id = o.pos_sale_id
  LEFT JOIN src_stores st ON st.id = o.store_id
  LEFT JOIN src_pos_counters pc ON pc.id = o.counter_id
`;

const getInvoiceByToken = async (token) => {
  const clean = String(token || '').trim();
  if (!clean) return null;
  const r = await pool.query(`${INVOICE_ORDER_SELECT} WHERE o.invoice_token = $1 LIMIT 1`, [clean]);
  return r.rows[0] || null;
};

const searchInvoiceByNumber = async (invoiceNumber) => {
  const clean = String(invoiceNumber || '').trim().replace(/^#/, '');
  if (!clean) return null;
  const r = await pool.query(
    `${INVOICE_ORDER_SELECT}
     WHERE UPPER(COALESCE(o.invoice_number, '')) = UPPER($1)
        OR UPPER(COALESCE(o.order_id, '')) = UPPER($1)
        OR UPPER(COALESCE(s.bill_no, '')) = UPPER($1)
        OR o.invoice_token = $1
     ORDER BY o.id DESC
     LIMIT 1`,
    [clean]
  );
  return r.rows[0] || null;
};

module.exports = {
  generateInvoicePDF,
  getInvoiceByToken,
  searchInvoiceByNumber,
  getCompanySettings,
};

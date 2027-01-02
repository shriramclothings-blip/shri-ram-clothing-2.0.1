'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const PDFDocument = require('pdfkit');
const bwipjs = require('bwip-js');
const QRCode = require('qrcode');
const { pool } = require('../config/db');

// ── Valid Fulfilment Lifecycle & Allowed Transitions ──────────────────────────
const FULFILLMENT_STAGES = [
  'new_order',
  'confirmed',
  'payment_verified',
  'invoice_generated',
  'processing',
  'picking',
  'packing',
  'packing_verified',
  'label_generated',
  'ready_for_dispatch',
  'dispatched',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'return_requested',
  'returned',
  'refunded',
];

const STAGE_ORDER = {
  new_order: 0,
  confirmed: 1,
  payment_verified: 2,
  invoice_generated: 3,
  processing: 4,
  picking: 5,
  packing: 6,
  packing_verified: 7,
  label_generated: 8,
  ready_for_dispatch: 9,
  dispatched: 10,
  in_transit: 11,
  out_for_delivery: 12,
  delivered: 13,
};

function isValidTransition(fromStage, toStage) {
  const from = String(fromStage || 'new_order').toLowerCase();
  const to = String(toStage || '').toLowerCase();
  if (!FULFILLMENT_STAGES.includes(to)) return false;
  if (from === to) return true;
  if (to === 'cancelled') return (STAGE_ORDER[from] ?? 0) < STAGE_ORDER.dispatched;
  if (['return_requested', 'returned', 'refunded'].includes(to)) {
    return ['delivered', 'return_requested', 'returned', 'cancelled'].includes(from);
  }
  const fIdx = STAGE_ORDER[from];
  const tIdx = STAGE_ORDER[to];
  if (fIdx === undefined || tIdx === undefined) return false;
  // Prevent jumping directly to delivered before dispatched
  if (to === 'delivered' && fIdx < STAGE_ORDER.dispatched) return false;
  // Prevent jumping backward past dispatch once dispatched
  if (fIdx >= STAGE_ORDER.dispatched && tIdx < fIdx) return false;
  // Allow forward progress (including skipping optional warehouse sub-steps)
  return tIdx >= fIdx;
}

// ── Indian Numbering System: Amount in Words ──────────────────────────────────
function numberToWordsINR(amount) {
  const num = Math.max(0, Number(amount || 0));
  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n) => {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  };
  const threeDigits = (n) => {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return (h ? ones[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? twoDigits(r) : '');
  };

  const toWords = (n) => {
    if (n === 0) return 'Zero';
    let out = '';
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rem = n % 1000;
    if (crore) out += twoDigits(crore) + ' Crore ';
    if (lakh) out += twoDigits(lakh) + ' Lakh ';
    if (thousand) out += twoDigits(thousand) + ' Thousand ';
    if (rem) out += threeDigits(rem);
    return out.trim();
  };

  const rText = `${toWords(rupees)} Rupee${rupees === 1 ? '' : 's'}`;
  if (paise > 0) return `${rText} and ${twoDigits(paise)} Paise Only`;
  return `${rText} Only`;
}

// ── Barcode (Code 128) & QR Code PNG Buffers ──────────────────────────────────
async function generateBarcodePng(value) {
  return bwipjs.toBuffer({
    bcid: 'code128',
    text: String(value || 'DOC'),
    scale: 3,
    height: 14,
    includetext: false,
    paddingheight: 2,
    paddingwidth: 2,
  });
}

async function generateQrPng(url) {
  return QRCode.toBuffer(String(url || ''), {
    type: 'png',
    width: 180,
    margin: 1,
    color: { dark: '#111111', light: '#FFFFFF' },
  });
}

// ── Fetch or initialize tenant invoice settings ───────────────────────────────
async function getTenantInvoiceSettings(businessId, client = pool) {
  const res = await client.query(
    `SELECT * FROM src_tenant_invoice_settings WHERE business_id = $1 LIMIT 1`,
    [businessId]
  );
  if (res.rows.length) return res.rows[0];

  const bizRes = await client.query(
    `SELECT id, name, slug, tenant_key, phone, email, address, gst_number FROM src_businesses WHERE id = $1 LIMIT 1`,
    [businessId]
  );
  const b = bizRes.rows[0] || { name: 'Store', slug: 'store' };
  const prefix = String(b.slug || 'INV').replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || 'INV';

  const ins = await client.query(
    `INSERT INTO src_tenant_invoice_settings
       (business_id, business_name, phone, email, registered_address, gst_enabled, gstin, invoice_prefix, credit_note_prefix, financial_year)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'2026-27')
     ON CONFLICT (business_id) DO UPDATE SET business_id = EXCLUDED.business_id
     RETURNING *`,
    [businessId, b.name, b.phone || null, b.email || null, b.address || 'India', Boolean(b.gst_number), b.gst_number || null, prefix, `${prefix}-CN`]
  );
  return ins.rows[0];
}

// ── Compute Authoritative Financial & Tax Snapshot for an Order ───────────────
function computeFinancialSnapshot(order, items, settings, docType = 'invoice') {
  const gstEnabled = Boolean(settings.gst_enabled);
  const storeState = String(settings.state_name || '').trim().toLowerCase();
  const shipState = String(order.state || '').trim().toLowerCase();
  const isIntraState = !storeState || !shipState || storeState === shipState;

  let grossSubtotal = 0;
  let itemDiscountTotal = 0;
  let totalTaxable = 0;
  let totalTax = 0;
  const gstBreakupMap = new Map();

  const lineItems = items.map((it, idx) => {
    const qty = Math.max(1, Number(it.quantity || 1));
    const unitPrice = Number(it.price || 0);
    const lineGross = unitPrice * qty;
    const lineDiscount = Number(it.discount_amount || 0);
    const lineNet = Math.max(0, lineGross - lineDiscount);
    const gstRate = gstEnabled ? Number(it.gst_rate ?? 0) : 0;

    let taxable = lineNet;
    let taxAmt = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (gstEnabled && gstRate > 0) {
      // Treat listed selling price as tax-inclusive (Indian B2C retail standard)
      taxable = Number((lineNet / (1 + gstRate / 100)).toFixed(2));
      taxAmt = Number((lineNet - taxable).toFixed(2));
      if (isIntraState) {
        cgst = Number((taxAmt / 2).toFixed(2));
        sgst = Number((taxAmt - cgst).toFixed(2));
      } else {
        igst = taxAmt;
      }
      const prev = gstBreakupMap.get(gstRate) || { rate: gstRate, taxable: 0, cgst: 0, sgst: 0, igst: 0, total_tax: 0 };
      prev.taxable = Number((prev.taxable + taxable).toFixed(2));
      prev.cgst = Number((prev.cgst + cgst).toFixed(2));
      prev.sgst = Number((prev.sgst + sgst).toFixed(2));
      prev.igst = Number((prev.igst + igst).toFixed(2));
      prev.total_tax = Number((prev.total_tax + taxAmt).toFixed(2));
      gstBreakupMap.set(gstRate, prev);
    }

    grossSubtotal += lineGross;
    itemDiscountTotal += lineDiscount;
    totalTaxable += taxable;
    totalTax += taxAmt;

    return {
      sr: idx + 1,
      title: it.title || 'Product',
      sku: it.sku || it.product_code || '—',
      hsn_code: it.hsn_code || '—',
      variant: [it.color, it.size].filter(Boolean).join(' · ') || 'Standard',
      qty,
      unit_price: Number(unitPrice.toFixed(2)),
      discount: Number(lineDiscount.toFixed(2)),
      taxable_value: Number(taxable.toFixed(2)),
      gst_rate: gstRate,
      cgst,
      sgst,
      igst,
      tax_amount: Number(taxAmt.toFixed(2)),
      total: Number(lineNet.toFixed(2)),
      image_url: it.image_url || null,
    };
  });

  const orderDiscount = Math.max(Number(order.discount_amount || 0), itemDiscountTotal);
  const shippingCharge = Number(order.delivery_charge || 0);
  const grandTotal = Number(order.total || Math.max(0, grossSubtotal - orderDiscount + shippingCharge));

  return {
    doc_kind: docType,
    gst_enabled: gstEnabled,
    is_intra_state: isIntraState,
    business: {
      name: settings.business_name,
      tagline: settings.tagline,
      address: settings.registered_address,
      phone: settings.phone,
      email: String(settings.email || '').replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in'),
      website: String(settings.website || '').replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in'),
      gstin: gstEnabled ? settings.gstin : null,
      state_name: settings.state_name,
      state_code: settings.state_code,
      logo_url: settings.logo_url,
      signatory_label: settings.signatory_label,
      footer_note: settings.footer_note,
      terms: Array.isArray(settings.terms_json) ? settings.terms_json : [],
      accent_color: settings.accent_color || '#111111',
    },
    order: {
      id: order.id,
      order_id: order.order_id,
      created_at: order.created_at,
      status: order.status,
      fulfillment_stage: order.fulfillment_stage || 'new_order',
      payment_method: order.payment_method || 'COD',
      payment_status: order.payment_status || 'pending',
      transaction_ref: order.paytm_txn_id || order.razorpay_payment_id || null,
      courier_name: order.courier_name || null,
      tracking_number: order.tracking_number || null,
      notes: order.notes || null,
    },
    customer: {
      name: order.full_name,
      address: order.address,
      city: order.city,
      state: order.state,
      pincode: order.pincode,
      landmark: order.landmark || null,
      phone: order.mobile,
      email: order.email,
    },
    items: lineItems,
    gst_breakup: Array.from(gstBreakupMap.values()).sort((a, b) => b.rate - a.rate),
    totals: {
      subtotal: Number(grossSubtotal.toFixed(2)),
      discount: Number(orderDiscount.toFixed(2)),
      shipping: Number(shippingCharge.toFixed(2)),
      taxable: Number(totalTaxable.toFixed(2)),
      total_tax: Number(totalTax.toFixed(2)),
      grand_total: Number(grandTotal.toFixed(2)),
      amount_paid: order.payment_status === 'paid' ? Number(grandTotal.toFixed(2)) : Number(order.cod_collected_amount || 0),
      outstanding: order.payment_status === 'paid' ? 0 : Math.max(0, Number((grandTotal - Number(order.cod_collected_amount || 0)).toFixed(2))),
      amount_in_words: numberToWordsINR(grandTotal),
    },
  };
}

// ── Audit Logger ──────────────────────────────────────────────────────────────
async function logDocAudit(client, { businessId, orderId = null, documentId = null, action, actor = null, details = '', ip = null }) {
  await client.query(
    `INSERT INTO src_doc_audit_logs (business_id, order_id, document_id, action, actor_id, actor_name, details, ip_address)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [businessId, orderId, documentId, action, actor?.id || null, actor?.name || actor?.email || 'System', details, ip]
  ).catch(() => {});
}

// ── Transactional Document Issuance (atomic sequential numbers!) ──────────────
async function issueOrderDocument({ businessId, orderIdOrRef, docType = 'invoice', actor = null, forceRegenerate = false, refundAmount = null, reason = null, siteBaseUrl = null }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock tenant settings row to guarantee zero duplicate sequential invoice numbers
    let settingsRes = await client.query(
      `SELECT * FROM src_tenant_invoice_settings WHERE business_id = $1 FOR UPDATE`,
      [businessId]
    );
    if (!settingsRes.rows.length) {
      await getTenantInvoiceSettings(businessId, client);
      settingsRes = await client.query(
        `SELECT * FROM src_tenant_invoice_settings WHERE business_id = $1 FOR UPDATE`,
        [businessId]
      );
    }
    const settings = settingsRes.rows[0];

    const orderRes = await client.query(
      `SELECT * FROM src_orders
       WHERE business_id = $1
         AND (CASE WHEN $2 ~ '^[0-9]+$' THEN id = $2::int ELSE order_id = $2 END)
       LIMIT 1 FOR UPDATE`,
      [businessId, String(orderIdOrRef)]
    );
    if (!orderRes.rows.length) {
      throw Object.assign(new Error('Order not found for this business'), { status: 404 });
    }
    const order = orderRes.rows[0];

    const resolvedType = docType === 'invoice'
      ? (settings.gst_enabled ? 'tax_invoice' : 'retail_invoice')
      : docType;

    // Return existing valid document if not force-regenerating (prevents duplicates!)
    const existingRes = await client.query(
      `SELECT * FROM src_order_documents
       WHERE business_id = $1 AND order_id = $2 AND doc_type = $3 AND status = 'valid'
       ORDER BY version DESC LIMIT 1`,
      [businessId, order.id, resolvedType]
    );
    if (existingRes.rows.length && !forceRegenerate && resolvedType !== 'credit_note') {
      await client.query('COMMIT');
      return { document: existingRes.rows[0], created: false };
    }

    // Mark previous version as superseded when regenerating (never silently overwrite!)
    let nextVersion = 1;
    if (existingRes.rows.length && forceRegenerate) {
      nextVersion = Number(existingRes.rows[0].version || 1) + 1;
      await client.query(
        `UPDATE src_order_documents SET status = 'superseded' WHERE id = $1`,
        [existingRes.rows[0].id]
      );
    }

    const itemsRes = await client.query(
      `SELECT oi.*, p.hsn_code, p.gst_rate, p.product_code,
              COALESCE(
                NULLIF(oi.image_url, ''),
                (SELECT img.image_url FROM src_product_images img WHERE img.product_id = oi.product_id ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1)
              ) AS resolved_image_url
       FROM src_order_items oi
       LEFT JOIN src_products p ON p.id = oi.product_id
       WHERE oi.order_id = $1
       ORDER BY oi.id ASC`,
      [order.id]
    );
    const enrichedItems = itemsRes.rows.map((it) => ({
      ...it,
      image_url: it.resolved_image_url || it.image_url || null,
    }));

    // Allocate unique sequential document number
    const fy = settings.financial_year || '2026-27';
    let docNumber;
    if (resolvedType === 'tax_invoice' || resolvedType === 'retail_invoice') {
      const seq = Number(settings.next_invoice_seq || 1);
      docNumber = `${settings.invoice_prefix || 'SNX'}/${fy}/${String(seq).padStart(6, '0')}`;
      await client.query(
        `UPDATE src_tenant_invoice_settings SET next_invoice_seq = $1, updated_at = NOW() WHERE business_id = $2`,
        [seq + 1, businessId]
      );
    } else if (resolvedType === 'credit_note') {
      const seq = Number(settings.next_credit_seq || 1);
      docNumber = `${settings.credit_note_prefix || 'SNX-CN'}/${fy}/${String(seq).padStart(5, '0')}`;
      await client.query(
        `UPDATE src_tenant_invoice_settings SET next_credit_seq = $1, updated_at = NOW() WHERE business_id = $2`,
        [seq + 1, businessId]
      );
    } else if (resolvedType === 'debit_note') {
      const seq = Number(settings.next_debit_seq || 1);
      docNumber = `${settings.debit_note_prefix || 'SNX-DN'}/${fy}/${String(seq).padStart(5, '0')}`;
      await client.query(
        `UPDATE src_tenant_invoice_settings SET next_debit_seq = $1, updated_at = NOW() WHERE business_id = $2`,
        [seq + 1, businessId]
      );
    } else {
      const tag = resolvedType.slice(0, 3).toUpperCase();
      docNumber = `${settings.invoice_prefix || 'SNX'}-${tag}-${order.order_id}-V${nextVersion}`;
    }

    const token = crypto.randomBytes(24).toString('hex');
    const barcodeValue = String(order.order_id || docNumber).replace(/[^A-Za-z0-9\-/]/g, '').slice(0, 32);
    const origin = (siteBaseUrl || (settings.website ? `https://${settings.website.replace(/^https?:\/\//i, '')}` : 'https://www.shivnoveltynx.in')).replace(/\/$/, '');
    const qrUrl = `${origin}/verify-invoice/${token}`;

    const snapshot = computeFinancialSnapshot(order, enrichedItems, settings, resolvedType);
    if (resolvedType === 'credit_note' && refundAmount !== null) {
      snapshot.totals.grand_total = Number(refundAmount);
      snapshot.totals.amount_in_words = numberToWordsINR(refundAmount);
      snapshot.reason = reason || 'Return / Refund Adjustment';
    }
    snapshot.doc_number = docNumber;
    snapshot.issued_at = new Date().toISOString();
    snapshot.barcode_value = barcodeValue;
    snapshot.qr_url = qrUrl;

    const ins = await client.query(
      `INSERT INTO src_order_documents
         (business_id, order_id, doc_type, doc_number, version, verification_token, barcode_value, qr_url,
          status, subtotal, discount_amount, shipping_charge, taxable_amount, tax_amount, grand_total,
          gst_enabled, snapshot_json, generated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'valid',$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17)
       RETURNING *`,
      [
        businessId, order.id, resolvedType, docNumber, nextVersion, token, barcodeValue, qrUrl,
        snapshot.totals.subtotal, snapshot.totals.discount, snapshot.totals.shipping,
        snapshot.totals.taxable, snapshot.totals.total_tax, snapshot.totals.grand_total,
        snapshot.gst_enabled, JSON.stringify(snapshot), actor?.id || null,
      ]
    );
    const doc = ins.rows[0];

    // Sync order reference fields
    if (resolvedType === 'tax_invoice' || resolvedType === 'retail_invoice') {
      await client.query(
        `UPDATE src_orders
         SET invoice_number = $1, invoice_token = $2, invoice_qr_data = $3,
             invoice_generated_at = NOW(),
             fulfillment_stage = CASE WHEN fulfillment_stage IN ('new_order','confirmed','payment_verified') THEN 'invoice_generated' ELSE fulfillment_stage END,
             updated_at = NOW()
         WHERE id = $4`,
        [docNumber, token, qrUrl, order.id]
      );
      await client.query(
        `INSERT INTO src_order_stage_history (business_id, order_id, from_stage, to_stage, note, actor_id, actor_name)
         VALUES ($1,$2,$3,'invoice_generated',$4,$5,$6)`,
        [businessId, order.id, order.fulfillment_stage || 'new_order', `Issued ${docNumber}`, actor?.id || null, actor?.name || 'System']
      );
    } else if (resolvedType === 'credit_note') {
      await client.query(`UPDATE src_orders SET credit_note_number = $1, updated_at = NOW() WHERE id = $2`, [docNumber, order.id]);
    }

    await logDocAudit(client, {
      businessId,
      orderId: order.id,
      documentId: doc.id,
      action: forceRegenerate ? `regenerate_${resolvedType}` : `generate_${resolvedType}`,
      actor,
      details: `${docNumber} (v${nextVersion})`,
    });

    await client.query('COMMIT');
    return { document: doc, created: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ── Format INR for PDFKit (Helvetica-safe ASCII "Rs.") ────────────────────────
const pdfMoney = (v) => `Rs. ${Number(v || 0).toFixed(2)}`;

// Convert Cloudinary .webp/.avif URLs to PNG so PDFKit embeds them reliably
function normalizePdfImageUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let u = rawUrl.trim();
  if (!u) return null;
  if (u.startsWith('data:image/')) return u;
  if (u.includes('res.cloudinary.com') && u.includes('/upload/')) {
    u = u.replace(/\.(webp|avif)(\?.*)?$/i, '.png$2');
    if (!/\/upload\/[^/]*f_(?:png|jpg|jpeg)/i.test(u)) {
      u = u.replace('/upload/', '/upload/f_png,w_120,h_120,c_fill,q_80/');
    }
  }
  return u;
}

// Fetch a remote/local image buffer safely (never throws, 5s timeout)
function fetchImageBuffer(rawUrl, redirectsLeft = 3) {
  return new Promise((resolve) => {
    const u = normalizePdfImageUrl(rawUrl);
    if (!u) return resolve(null);

    // Inline data URI (base64 png/jpeg)
    if (u.startsWith('data:image/')) {
      try {
        const m = u.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
        if (m) return resolve(Buffer.from(m[2], 'base64'));
      } catch {}
      return resolve(null);
    }

    // Local relative path (/uploads/...)
    if (u.startsWith('/') && !u.startsWith('//')) {
      try {
        const rel = u.replace(/^\/+/, '');
        const candidates = [
          path.join(__dirname, '..', rel),
          path.join(__dirname, '../public', rel),
        ];
        for (const p of candidates) {
          if (fs.existsSync(p)) return resolve(fs.readFileSync(p));
        }
      } catch {}
      return resolve(null);
    }

    if (!/^https?:\/\//i.test(u)) return resolve(null);
    const mod = u.startsWith('https://') ? https : http;
    let settled = false;
    const finish = (val) => {
      if (!settled) { settled = true; resolve(val); }
    };

    try {
      const req = mod.get(u, { timeout: 5000, headers: { 'User-Agent': 'SNNX-InvoicePDF/1.0' } }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const next = new URL(res.headers.location, u).toString();
          return fetchImageBuffer(next, redirectsLeft - 1).then(finish);
        }
        if (res.statusCode !== 200) { res.resume(); return finish(null); }
        const ct = String(res.headers['content-type'] || '').toLowerCase();
        if (ct && !ct.includes('png') && !ct.includes('jpeg') && !ct.includes('jpg') && !ct.includes('octet-stream')) {
          res.resume();
          return finish(null);
        }
        const chunks = [];
        let totalBytes = 0;
        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > 2 * 1024 * 1024) { req.destroy(); return finish(null); }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          // Validate PNG / JPEG magic bytes so PDFKit never throws on corrupt bytes
          const isPng = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
          const isJpg = buf.length > 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
          finish(isPng || isJpg ? buf : null);
        });
        res.on('error', () => finish(null));
      });
      req.on('timeout', () => { req.destroy(); finish(null); });
      req.on('error', () => finish(null));
    } catch {
      finish(null);
    }
  });
}

// Compute font size that fits text cleanly inside maxWidth on one line
function fitFontSize(doc, text, font, startSize, minSize, maxWidth) {
  let sz = startSize;
  const s = String(text || '');
  while (sz > minSize) {
    doc.font(font).fontSize(sz);
    if (doc.widthOfString(s) <= maxWidth) return sz;
    sz -= 0.5;
  }
  return minSize;
}

// Draw a rounded product photo thumbnail (or clean initial placeholder)
function drawProductThumb(doc, imgBuf, title, x, y, size, accent) {
  doc.save();
  doc.roundedRect(x, y, size, size, 4).fillAndStroke('#F1F5F9', '#CBD5E1');
  if (imgBuf) {
    try {
      doc.roundedRect(x + 1, y + 1, size - 2, size - 2, 3).clip();
      doc.image(imgBuf, x + 1, y + 1, { cover: [size - 2, size - 2], align: 'center', valign: 'center' });
      doc.restore();
      return;
    } catch {}
  }
  doc.restore();
  const initial = String(title || 'P').trim().charAt(0).toUpperCase() || 'P';
  doc.fillColor(accent || '#0F2142').font('Helvetica-Bold').fontSize(11)
    .text(initial, x, y + (size / 2) - 5, { width: size, align: 'center', lineBreak: false });
}

// ── Render Zero-Overlap Premium A4 PDF with Product Photo Thumbnails ──────────
async function renderDocumentPdfBuffer(docRow, options = {}) {
  const snap = docRow.snapshot_json || {};
  const qrSafeUrl = docRow.qr_url ? String(docRow.qr_url).replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in') : docRow.qr_url;
  const biz = snap.business ? {
    ...snap.business,
    email: snap.business.email ? String(snap.business.email).replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in') : snap.business.email,
    website: snap.business.website ? String(snap.business.website).replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in') : snap.business.website,
  } : {};
  const cust = snap.customer || {};
  const ord = snap.order || {};
  const totals = snap.totals || {};
  const items = Array.isArray(snap.items) ? snap.items : [];
  const docType = docRow.doc_type;
  const accent = biz.accent_color || '#111111';
  const labelSize = String(options.size || 'a4').toLowerCase();

  const localSnnxLogoPath = path.join(__dirname, '..', 'public', 'snnx-logo.png');
  const [barcodeBuf, qrBuf, itemImgBufs, logoBuf] = await Promise.all([
    generateBarcodePng(docRow.barcode_value || ord.order_id || docRow.doc_number).catch(() => null),
    generateQrPng(qrSafeUrl || docRow.doc_number).catch(() => null),
    Promise.all(items.map((it) => fetchImageBuffer(it.image_url).catch(() => null))),
    (async () => {
      if (biz.logo_url) {
        const remote = await fetchImageBuffer(biz.logo_url).catch(() => null);
        if (remote) return remote;
      }
      if (fs.existsSync(localSnnxLogoPath)) {
        try { return fs.readFileSync(localSnnxLogoPath); } catch (_) {}
      }
      return null;
    })(),
  ]);

  // Thermal 4x6 Shipping Label
  if (docType === 'shipping_label' && labelSize === 'thermal') {
    return buildThermalLabelPdf(docRow, snap, barcodeBuf, qrBuf);
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 }, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;   // 595.28
    const H = doc.page.height;  // 841.89
    const M = 36;
    const CW = W - M * 2;       // 523.28
    const FOOTER_H = 44;
    const SAFE_BOTTOM = H - FOOTER_H - 14;

    const showGst = Boolean(snap.gst_enabled) && docType !== 'packing_slip';
    const isPacking = docType === 'packing_slip';
    const bizName = String(biz.name || 'SHIV NOVELTY NX').toUpperCase();
    const docTitle =
      docType === 'tax_invoice' ? 'TAX INVOICE' :
      docType === 'packing_slip' ? 'PACKING SLIP' :
      docType === 'shipping_label' ? 'SHIPPING LABEL' :
      docType === 'credit_note' ? 'CREDIT NOTE' :
      docType === 'debit_note' ? 'DEBIT NOTE' :
      docType === 'payment_receipt' ? 'PAYMENT RECEIPT' :
      'INVOICE';

    // ── 1. HEADER BAND (strictly non-overlapping left & right zones) ──────────
    const HDR_H = 82;
    const RIGHT_PANEL_LEFT_TOP = W - 204;   // 391pt
    const RIGHT_PANEL_LEFT_BOT = W - 224;   // 371pt

    doc.save();
    doc.rect(0, 0, W, HDR_H).fill('#FFFFFF');
    // Subtle decorative slash well clear of text
    doc.polygon([RIGHT_PANEL_LEFT_TOP - 16, 0], [RIGHT_PANEL_LEFT_TOP, 0], [RIGHT_PANEL_LEFT_BOT, HDR_H], [RIGHT_PANEL_LEFT_BOT - 16, HDR_H]).fill('#E2E8F0');
    doc.polygon([RIGHT_PANEL_LEFT_TOP, 0], [W, 0], [W, HDR_H], [RIGHT_PANEL_LEFT_BOT, HDR_H]).fill(accent);
    doc.restore();

    // Official Brand Logo (or monogram fallback)
    let brandTextX = M + 54;
    if (logoBuf) {
      try {
        doc.image(logoBuf, M, 17, { fit: [64, 48], valign: 'center' });
        brandTextX = M + 72;
      } catch (_) {
        doc.roundedRect(M, 20, 42, 42, 8).fill(accent);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20)
          .text(bizName.charAt(0) || 'S', M, 31, { width: 42, align: 'center', lineBreak: false });
      }
    } else {
      doc.roundedRect(M, 20, 42, 42, 8).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20)
        .text(bizName.charAt(0) || 'S', M, 31, { width: 42, align: 'center', lineBreak: false });
    }

    // Brand name & tagline strictly bounded before x = RIGHT_PANEL_LEFT_BOT - 24
    const brandMaxW = RIGHT_PANEL_LEFT_BOT - 24 - brandTextX;
    const nameSize = fitFontSize(doc, bizName, 'Helvetica-Bold', 17.5, 11, brandMaxW);
    doc.fillColor(accent).font('Helvetica-Bold').fontSize(nameSize)
      .text(bizName, brandTextX, 24, { width: brandMaxW, lineBreak: false });
    doc.fillColor('#475569').font('Helvetica').fontSize(8)
      .text(String(biz.tagline || 'SHOP SMART. LIVE BETTER.').toUpperCase(), brandTextX, 46, { width: brandMaxW, lineBreak: false, characterSpacing: 0.9 });
    if (showGst && biz.gstin) {
      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(7.5)
        .text(`GSTIN: ${biz.gstin}`, brandTextX, 59, { width: brandMaxW, lineBreak: false });
    }

    // Right navy panel text strictly inside x: RIGHT_PANEL_LEFT_TOP+8 .. W-28
    const rTextX = RIGHT_PANEL_LEFT_TOP + 8;
    const rTextW = W - 28 - rTextX; // ~168pt
    const titleSize = fitFontSize(doc, docTitle, 'Helvetica-Bold', 17, 12, rTextW);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(titleSize)
      .text(docTitle, rTextX, 22, { width: rTextW, align: 'right', lineBreak: false });
    const numStr = `#${docRow.doc_number}`;
    const numSize = fitFontSize(doc, numStr, 'Helvetica-Bold', 9, 6.8, rTextW);
    doc.fillColor('#DCE6F7').font('Helvetica-Bold').fontSize(numSize)
      .text(numStr, rTextX, 47, { width: rTextW, align: 'right', lineBreak: false });
    if (docRow.version > 1) {
      doc.fillColor('#FCD34D').font('Helvetica-Bold').fontSize(7)
        .text(`Revised v${docRow.version}`, rTextX, 61, { width: rTextW, align: 'right', lineBreak: false });
    }

    // ── 2. CONTACT STRIP ──────────────────────────────────────────────────────
    const contactLine = [
      biz.phone ? `Tel: ${biz.phone}` : '',
      biz.email || '',
      biz.website || '',
    ].filter(Boolean).join('    |    ') || 'Thank you for shopping with us';
    doc.font('Helvetica').fontSize(8);
    const contactH = Math.max(22, doc.heightOfString(contactLine, { width: CW }) + 10);
    doc.rect(0, HDR_H, W, contactH).fill('#F1F5F9');
    doc.moveTo(0, HDR_H + contactH).lineTo(W, HDR_H + contactH).strokeColor('#CBD5E1').lineWidth(0.5).stroke();
    doc.fillColor('#1E293B').text(contactLine, M, HDR_H + (contactH - 8) / 2, { width: CW, align: 'center' });

    // ── 3. BILL TO | SHIP TO | ORDER META (dynamic measured heights!) ─────────
    let y = HDR_H + contactH + 16;
    const gap = 14;
    const colW = (CW - gap * 2) / 3; // ~165pt each
    const col1X = M;
    const col2X = M + colW + gap;
    const col3X = M + (colW + gap) * 2;

    const buildAddrBlock = () => {
      const lines = [];
      if (cust.address) lines.push(String(cust.address));
      const cityState = [cust.city, cust.state].filter(Boolean).join(', ');
      const pinLine = [cityState, cust.pincode ? `- ${cust.pincode}` : ''].filter(Boolean).join(' ');
      if (pinLine) lines.push(pinLine);
      if (cust.phone) lines.push(`Phone: ${cust.phone}`);
      if (cust.email) lines.push(cust.email);
      return lines.join('\n');
    };
    const addrText = buildAddrBlock();

    const drawAddrCol = (x, label) => {
      let cy = y;
      doc.fillColor(accent).font('Helvetica-Bold').fontSize(7.8).text(label, x, cy, { width: colW });
      cy += 12;
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9.5);
      const nameStr = String(cust.name || 'Customer');
      doc.text(nameStr, x, cy, { width: colW });
      cy += doc.heightOfString(nameStr, { width: colW }) + 3;
      doc.fillColor('#334155').font('Helvetica').fontSize(8);
      if (addrText) {
        doc.text(addrText, x, cy, { width: colW, lineGap: 2 });
        cy += doc.heightOfString(addrText, { width: colW, lineGap: 2 });
      }
      return cy;
    };

    const billBottom = drawAddrCol(col1X, 'BILL TO');
    const shipBottom = drawAddrCol(col2X, 'SHIP TO');

    // Order Meta Column (dynamic key/value rows — never collide!)
    const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
    const metaRows = [
      ['Order ID', `#${ord.order_id || '—'}`],
      ['Doc Date', fmtDate(docRow.generated_at)],
      ['Order Date', fmtDate(ord.created_at)],
      ...(isPacking ? [
        ['Courier', ord.courier_name || 'Standard'],
        ['Tracking', ord.tracking_number || 'Pending'],
      ] : [
        ['Payment', String(ord.payment_method === 'youpi_upi' ? 'DIRECT UPI' : (ord.payment_method || 'ONLINE')).toUpperCase()],
        ['Status', String(ord.payment_status || 'pending').replace(/_/g, ' ').toUpperCase(), true],
      ]),
    ];

    let my = y;
    doc.fillColor(accent).font('Helvetica-Bold').fontSize(7.8).text('ORDER DETAILS', col3X, my, { width: colW });
    my += 12;
    const mkW = 54;
    const mvX = col3X + mkW + 4;
    const mvW = colW - mkW - 4;
    for (const [k, v, isStatus] of metaRows) {
      doc.fillColor('#64748B').font('Helvetica').fontSize(7.6).text(k, col3X, my + 1, { width: mkW, lineBreak: false });
      if (isStatus) {
        const up = String(v).toUpperCase();
        const isPaid = up === 'PAID';
        const isPend = up.includes('PENDING');
        const pillBg = isPaid ? '#DCFCE7' : isPend ? '#FEF3C7' : '#FEE2E2';
        const pillFg = isPaid ? '#166534' : isPend ? '#92400E' : '#991B1B';
        doc.font('Helvetica-Bold').fontSize(6.8);
        const tw = Math.min(mvW - 6, doc.widthOfString(up) + 12);
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.6).text(':', mvX, my + 1, { width: 6, lineBreak: false });
        doc.roundedRect(mvX + 6, my, tw, 12, 3).fill(pillBg);
        doc.font('Helvetica-Bold').fontSize(6.8).fillColor(pillFg).text(up, mvX + 6, my + 3, { width: tw, align: 'center', lineBreak: false });
        my += 16;
      } else {
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.6);
        const valStr = `: ${v}`;
        doc.text(valStr, mvX, my + 1, { width: mvW, lineGap: 1 });
        my += Math.max(13, doc.heightOfString(valStr, { width: mvW, lineGap: 1 }) + 3);
      }
    }

    const sectionBottom = Math.max(billBottom, shipBottom, my);
    // Crisp vertical dividers between the 3 columns
    doc.strokeColor('#E2E8F0').lineWidth(0.7);
    doc.moveTo(col2X - gap / 2, y).lineTo(col2X - gap / 2, sectionBottom).stroke();
    doc.moveTo(col3X - gap / 2, y).lineTo(col3X - gap / 2, sectionBottom).stroke();

    y = sectionBottom + 16;

    // ── 4. ITEMS TABLE (exact non-overlapping column definitions + PHOTOS!) ───
    const cols = isPacking
      ? [
          { key: 'sr', label: '#', x: M, w: 24, align: 'center' },
          { key: 'product', label: 'Product Details', x: M + 24, w: 287, align: 'left' },
          { key: 'sku', label: 'SKU', x: M + 311, w: 92, align: 'center' },
          { key: 'variant', label: 'Variant', x: M + 403, w: 76, align: 'center' },
          { key: 'qty', label: 'Qty', x: M + 479, w: 44, align: 'right' },
        ]
      : showGst
        ? [
            { key: 'sr', label: '#', x: M, w: 20, align: 'center' },
            { key: 'product', label: 'Product Details', x: M + 20, w: 158, align: 'left' },
            { key: 'hsn', label: 'HSN', x: M + 178, w: 40, align: 'center' },
            { key: 'qty', label: 'Qty', x: M + 218, w: 24, align: 'center' },
            { key: 'price', label: 'Price', x: M + 242, w: 48, align: 'right' },
            { key: 'disc', label: 'Disc.', x: M + 290, w: 40, align: 'right' },
            { key: 'taxable', label: 'Taxable', x: M + 330, w: 49, align: 'right' },
            { key: 'gstr', label: 'GST%', x: M + 379, w: 38, align: 'center' },
            { key: 'gsta', label: 'GST', x: M + 417, w: 46, align: 'right' },
            { key: 'total', label: 'Total', x: M + 463, w: 60, align: 'right' },
          ]
        : [
            { key: 'sr', label: '#', x: M, w: 24, align: 'center' },
            { key: 'product', label: 'Product Details', x: M + 24, w: 247, align: 'left' },
            { key: 'sku', label: 'SKU / HSN', x: M + 271, w: 78, align: 'center' },
            { key: 'qty', label: 'Qty', x: M + 349, w: 34, align: 'center' },
            { key: 'price', label: 'Unit Price', x: M + 383, w: 66, align: 'right' },
            { key: 'total', label: 'Total', x: M + 449, w: 74, align: 'right' },
          ];

    const colMap = Object.fromEntries(cols.map((c) => [c.key, c]));
    const padX = 5;
    const drawTableHeader = () => {
      doc.rect(M, y, CW, 24).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(showGst ? 6.9 : 7.8);
      for (const c of cols) {
        doc.text(c.label, c.x + padX, y + 8, { width: c.w - padX * 2, align: c.align, lineBreak: false });
      }
      y += 24;
    };

    drawTableHeader();

    const THUMB = 34;
    items.forEach((it, idx) => {
      const pCol = colMap.product;
      const textX = pCol.x + padX + THUMB + 7;
      const textW = pCol.w - padX * 2 - THUMB - 7;
      const titleStr = String(it.title || 'Product');
      const variantStr = it.variant && it.variant !== 'Standard' ? String(it.variant) : '';

      doc.font('Helvetica-Bold').fontSize(showGst ? 7.2 : 8.1);
      const titleH = doc.heightOfString(titleStr, { width: textW, lineGap: 1 });
      doc.font('Helvetica').fontSize(6.8);
      const varH = variantStr ? doc.heightOfString(variantStr, { width: textW, lineGap: 1 }) + 2 : 0;
      const rowH = Math.max(THUMB + 12, titleH + varH + 14);

      // Clean page break with repeated table header
      if (y + rowH > SAFE_BOTTOM - 20) {
        doc.addPage();
        y = 36;
        drawTableHeader();
      }

      if (idx % 2 === 1) doc.rect(M, y, CW, rowH).fill('#F8FAFC');
      doc.rect(M, y, CW, rowH).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

      const midY = y + (rowH - 8) / 2;

      // Sr #
      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.6)
        .text(String(idx + 1), colMap.sr.x + padX, midY, { width: colMap.sr.w - padX * 2, align: 'center', lineBreak: false });

      // Product Photo Thumbnail + Title + Variant
      const thumbY = y + (rowH - THUMB) / 2;
      drawProductThumb(doc, itemImgBufs[idx], titleStr, pCol.x + padX, thumbY, THUMB, accent);

      const textStartY = y + Math.max(6, (rowH - (titleH + varH)) / 2);
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(showGst ? 7.2 : 8.1)
        .text(titleStr, textX, textStartY, { width: textW, lineGap: 1 });
      if (variantStr) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(6.8)
          .text(variantStr, textX, textStartY + titleH + 2, { width: textW, lineGap: 1 });
      }

      // Remaining columns
      const numFont = showGst ? 7.1 : 7.8;
      if (isPacking) {
        doc.fillColor('#334155').font('Helvetica').fontSize(7.5)
          .text(String(it.sku || '—'), colMap.sku.x + padX, midY, { width: colMap.sku.w - padX * 2, align: 'center' });
        doc.text(String(it.variant || 'Std'), colMap.variant.x + padX, midY, { width: colMap.variant.w - padX * 2, align: 'center' });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.2)
          .text(String(it.qty), colMap.qty.x + padX, midY, { width: colMap.qty.w - padX * 2, align: 'right', lineBreak: false });
      } else if (showGst) {
        doc.fillColor('#334155').font('Helvetica').fontSize(numFont);
        doc.text(String(it.hsn_code || '—'), colMap.hsn.x + 2, midY, { width: colMap.hsn.w - 4, align: 'center', lineBreak: false });
        doc.text(String(it.qty), colMap.qty.x + 2, midY, { width: colMap.qty.w - 4, align: 'center', lineBreak: false });
        doc.text(Number(it.unit_price || 0).toFixed(2), colMap.price.x + 2, midY, { width: colMap.price.w - 4, align: 'right', lineBreak: false });
        doc.text(Number(it.discount || 0).toFixed(2), colMap.disc.x + 2, midY, { width: colMap.disc.w - 4, align: 'right', lineBreak: false });
        doc.text(Number(it.taxable_value || 0).toFixed(2), colMap.taxable.x + 2, midY, { width: colMap.taxable.w - 4, align: 'right', lineBreak: false });
        doc.text(`${it.gst_rate || 0}%`, colMap.gstr.x + 2, midY, { width: colMap.gstr.w - 4, align: 'center', lineBreak: false });
        doc.text(Number(it.tax_amount || 0).toFixed(2), colMap.gsta.x + 2, midY, { width: colMap.gsta.w - 4, align: 'right', lineBreak: false });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(numFont)
          .text(Number(it.total || 0).toFixed(2), colMap.total.x + 2, midY, { width: colMap.total.w - 6, align: 'right', lineBreak: false });
      } else {
        const refVal = it.sku && it.sku !== '—' ? it.sku : (it.hsn_code || '—');
        doc.fillColor('#334155').font('Helvetica').fontSize(numFont)
          .text(String(refVal), colMap.sku.x + 3, midY, { width: colMap.sku.w - 6, align: 'center' });
        doc.text(String(it.qty), colMap.qty.x + 2, midY, { width: colMap.qty.w - 4, align: 'center', lineBreak: false });
        doc.text(Number(it.unit_price || 0).toFixed(2), colMap.price.x + 2, midY, { width: colMap.price.w - 6, align: 'right', lineBreak: false });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(numFont)
          .text(Number(it.total || 0).toFixed(2), colMap.total.x + 2, midY, { width: colMap.total.w - 6, align: 'right', lineBreak: false });
      }

      y += rowH;
    });

    y += 18;

    // ── 5. PAYMENT SUMMARY + OPTIONAL GST BREAKUP ─────────────────────────────
    if (!isPacking) {
      const hasGstBreakup = showGst && Array.isArray(snap.gst_breakup) && snap.gst_breakup.length > 0;
      const boxW = hasGstBreakup ? 228 : 265;
      const sumRows = [
        ['Subtotal (Before Discount)', pdfMoney(totals.subtotal)],
        ['Total Discount', Number(totals.discount || 0) > 0 ? `- ${pdfMoney(totals.discount)}` : pdfMoney(0)],
        ['Shipping Charges', Number(totals.shipping || 0) > 0 ? pdfMoney(totals.shipping) : 'FREE'],
        ...(showGst ? [
          ['Taxable Amount', pdfMoney(totals.taxable)],
          ['Total GST', pdfMoney(totals.total_tax)],
        ] : []),
      ];
      const estLeftH = 22 + sumRows.length * 19 + 26 + 34;
      const estRightH = hasGstBreakup ? (22 + 17 + snap.gst_breakup.length * 17) : 0;
      const estSumBlockH = Math.max(estLeftH, estRightH);

      if (y + estSumBlockH > SAFE_BOTTOM) {
        doc.addPage();
        y = 36;
      }

      // Left: Payment Summary Box
      doc.rect(M, y, boxW, 21).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5).text('Payment Summary', M + 10, y + 6, { width: boxW - 20 });
      let sy = y + 21;
      for (const [k, v] of sumRows) {
        doc.rect(M, sy, boxW, 19).fillAndStroke('#F8FAFC', '#E2E8F0');
        doc.fillColor('#334155').font('Helvetica').fontSize(7.8)
          .text(k, M + 10, sy + 5.5, { width: boxW - 102, lineBreak: false });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.8)
          .text(v, M + boxW - 92, sy + 5.5, { width: 82, align: 'right', lineBreak: false });
        sy += 19;
      }
      doc.rect(M, sy, boxW, 25).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9.5).text('Grand Total', M + 10, sy + 7, { width: 100, lineBreak: false });
      doc.text(pdfMoney(totals.grand_total), M + 110, sy + 7, { width: boxW - 120, align: 'right', lineBreak: false });
      sy += 32;

      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.6).text('Amount in Words:', M, sy, { width: boxW });
      sy += 11;
      const wordsStr = String(totals.amount_in_words || '');
      doc.font('Helvetica').fillColor('#475569').fontSize(7.6).text(wordsStr, M, sy, { width: boxW, lineGap: 1.5 });
      const leftBottom = sy + doc.heightOfString(wordsStr, { width: boxW, lineGap: 1.5 });

      // Right: GST Breakup (only when GST enabled!) OR Adjustment Reason (credit note)
      let rightBottom = y;
      const gx = M + boxW + 16;
      const gw = CW - boxW - 16;
      if (hasGstBreakup) {
        doc.rect(gx, y, gw, 21).fill('#E2E8F0');
        doc.fillColor(accent).font('Helvetica-Bold').fontSize(8.5).text('GST Breakup', gx + 10, y + 6, { width: gw - 20 });
        let gy = y + 21;
        doc.rect(gx, gy, gw, 17).fill(accent);
        const gc = [
          { x: gx, w: 42, a: 'left', l: 'Rate' },
          { x: gx + 42, w: 62, a: 'right', l: 'Taxable' },
          { x: gx + 104, w: 60, a: 'right', l: snap.is_intra_state ? 'CGST' : 'IGST' },
          { x: gx + 164, w: 55, a: 'right', l: snap.is_intra_state ? 'SGST' : '—' },
          { x: gx + 219, w: gw - 219, a: 'right', l: 'Total Tax' },
        ];
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(6.9);
        for (const c of gc) doc.text(c.l, c.x + 4, gy + 5, { width: c.w - 8, align: c.a, lineBreak: false });
        gy += 17;
        for (const r of snap.gst_breakup) {
          doc.rect(gx, gy, gw, 17).fillAndStroke('#F8FAFC', '#E2E8F0');
          doc.fillColor('#0F172A').font('Helvetica').fontSize(7.2);
          doc.text(`${r.rate}%`, gc[0].x + 4, gy + 5, { width: gc[0].w - 8, align: 'left', lineBreak: false });
          doc.text(Number(r.taxable || 0).toFixed(2), gc[1].x + 4, gy + 5, { width: gc[1].w - 8, align: 'right', lineBreak: false });
          doc.text(Number(snap.is_intra_state ? r.cgst : r.igst).toFixed(2), gc[2].x + 4, gy + 5, { width: gc[2].w - 8, align: 'right', lineBreak: false });
          doc.text(snap.is_intra_state ? Number(r.sgst || 0).toFixed(2) : '0.00', gc[3].x + 4, gy + 5, { width: gc[3].w - 8, align: 'right', lineBreak: false });
          doc.font('Helvetica-Bold').text(Number(r.total_tax || 0).toFixed(2), gc[4].x + 4, gy + 5, { width: gc[4].w - 8, align: 'right', lineBreak: false });
          gy += 17;
        }
        rightBottom = gy;
      } else if (snap.reason) {
        doc.roundedRect(gx, y, gw, 56, 6).fillAndStroke('#FFFBEB', '#FCD34D');
        doc.fillColor('#92400E').font('Helvetica-Bold').fontSize(8).text('Adjustment Reason', gx + 10, y + 9, { width: gw - 20 });
        doc.fillColor('#78350F').font('Helvetica').fontSize(7.6).text(String(snap.reason), gx + 10, y + 23, { width: gw - 20, lineGap: 1.5 });
        rightBottom = y + 56;
      }

      y = Math.max(leftBottom, rightBottom) + 18;
    }

    // ── 6. BOTTOM VERIFICATION ROW: Barcode | QR | Terms | Signatory ──────────
    const terms = (Array.isArray(biz.terms) && biz.terms.length ? biz.terms : [
      'All products are carefully quality-checked before dispatch.',
      'Please verify your order details at the time of delivery.',
      'For any order assistance, please reach out to our support team.',
      'Thank you for shopping with us!',
    ]).slice(0, 4);

    const termsW = 166;
    doc.font('Helvetica').fontSize(6.9);
    const termsTextH = terms.reduce((sum, t, i) => sum + doc.heightOfString(`${i + 1}. ${t}`, { width: termsW, lineGap: 1.2 }) + 2.5, 14);
    const verBlockH = Math.max(82, termsTextH + 8);

    if (y + verBlockH > SAFE_BOTTOM) {
      doc.addPage();
      y = 36;
    }

    doc.moveTo(M, y).lineTo(W - M, y).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
    y += 12;

    // Barcode slot (x: M .. M+140) — crisp vector caption rendered separately so bars never overlap text
    const barcodeVal = String(docRow.barcode_value || ord.order_id || docRow.doc_number || '');
    if (barcodeBuf) {
      try {
        doc.image(barcodeBuf, M, y + 6, { fit: [138, 48], align: 'center', valign: 'center' });
      } catch {}
    }
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.2)
      .text(barcodeVal, M, y + 58, { width: 138, align: 'center', lineBreak: false, characterSpacing: 0.4 });

    // QR Code slot (x: M+150 .. M+220)
    const qx = M + 150;
    doc.roundedRect(qx, y, 66, 66, 4).fillAndStroke('#FFFFFF', '#CBD5E1');
    if (qrBuf) {
      try { doc.image(qrBuf, qx + 3, y + 3, { fit: [60, 60], align: 'center', valign: 'center' }); } catch {}
    }
    doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(6.2).text('Scan to Verify', qx, y + 69, { width: 66, align: 'center', lineBreak: false });

    // Terms & Conditions slot (x: M+228 .. M+394) — dynamic Y per term!
    const tx = M + 228;
    doc.strokeColor('#E2E8F0').lineWidth(0.6);
    doc.moveTo(tx - 6, y).lineTo(tx - 6, y + verBlockH - 12).stroke();
    doc.fillColor(accent).font('Helvetica-Bold').fontSize(7.6).text('Terms & Conditions:', tx, y, { width: termsW });
    let ty = y + 12;
    doc.fillColor('#475569').font('Helvetica').fontSize(6.9);
    terms.forEach((t, i) => {
      const line = `${i + 1}. ${t}`;
      doc.text(line, tx, ty, { width: termsW, lineGap: 1.2 });
      ty += doc.heightOfString(line, { width: termsW, lineGap: 1.2 }) + 2.5;
    });

    // Authorised Signatory slot (x: W-M-112 .. W-M)
    const sigW = 112;
    const sigX = W - M - sigW;
    doc.moveTo(sigX - 8, y).lineTo(sigX - 8, y + verBlockH - 12).stroke();
    const sigLineY = y + Math.max(46, verBlockH - 36);
    doc.moveTo(sigX, sigLineY).lineTo(sigX + sigW, sigLineY).strokeColor('#0F172A').lineWidth(0.8).stroke();
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.6).text('Authorised Signatory', sigX, sigLineY + 5, { width: sigW, align: 'center', lineBreak: false });
    doc.fillColor('#64748B').font('Helvetica').fontSize(6.8).text(String(biz.signatory_label || `For ${bizName}`), sigX, sigLineY + 16, { width: sigW, align: 'center' });

    // ── 7. FOOTER TRUST BAND (drawn cleanly at bottom of EVERY page) ──────────
    const pageRange = doc.bufferedPageRange();
    for (let p = pageRange.start; p < pageRange.start + pageRange.count; p++) {
      doc.switchToPage(p);
      const fy = H - FOOTER_H;
      doc.rect(0, fy, W, FOOTER_H).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5).text(
        `100% Secure Payments   |   Fast & Reliable Delivery   |   Dedicated Support   |   ${biz.footer_note || 'Thank You for Shopping with us!'}`,
        M, fy + 11, { width: CW, align: 'center', lineBreak: false }
      );
      doc.fillColor('#CBD5E1').font('Helvetica').fontSize(6.6).text(
        `Technology Partner, Operations & Platform Managed by Dinesh Global Enterprises Pvt. Ltd.${pageRange.count > 1 ? `   ·   Page ${p + 1} of ${pageRange.count}` : ''}`,
        M, fy + 25, { width: CW, align: 'center', lineBreak: false }
      );
    }

    doc.end();
  });
}

function buildThermalLabelPdf(docRow, snap, barcodeBuf, qrBuf) {
  return new Promise((resolve, reject) => {
    // 4 x 6 inches = 288 x 432 pt
    const doc = new PDFDocument({ size: [288, 432], margin: 16 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const biz = snap.business ? {
      ...snap.business,
      email: snap.business.email ? String(snap.business.email).replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in') : snap.business.email,
      website: snap.business.website ? String(snap.business.website).replace(/shivnoveltynx\.com/gi, 'shivnoveltynx.in') : snap.business.website,
    } : {};
    const cust = snap.customer || {};
    const ord = snap.order || {};
    doc.rect(10, 10, 268, 412).stroke('#000000');
    doc.font('Helvetica-Bold').fontSize(14).text((biz.name || 'SHIV NOVELTY NX').toUpperCase(), 20, 22);
    doc.font('Helvetica').fontSize(8).text(`Order: #${ord.order_id}  |  ${String(ord.payment_method || 'COD').toUpperCase()}`, 20, 42);
    doc.moveTo(10, 58).lineTo(278, 58).stroke();
    doc.font('Helvetica-Bold').fontSize(9).text('DELIVER TO:', 20, 68);
    doc.font('Helvetica-Bold').fontSize(11).text(cust.name || '', 20, 82);
    doc.font('Helvetica').fontSize(9).text(`${cust.address || ''}\n${cust.city || ''}, ${cust.state || ''} - ${cust.pincode || ''}\nPhone: ${cust.phone || ''}`, 20, 98, { width: 248, lineGap: 2 });
    doc.moveTo(10, 178).lineTo(278, 178).stroke();
    doc.font('Helvetica-Bold').fontSize(9).text(`Courier: ${ord.courier_name || 'Standard'}`, 20, 188);
    doc.font('Helvetica').fontSize(8.5).text(`AWB / Tracking: ${ord.tracking_number || 'Pending'}`, 20, 202);
    if (barcodeBuf) doc.image(barcodeBuf, 34, 224, { width: 220 });
    if (qrBuf) doc.image(qrBuf, 104, 300, { width: 80, height: 80 });
    doc.font('Helvetica').fontSize(7).text(`FROM: ${biz.name} | ${biz.phone || ''}`, 20, 396, { width: 248, align: 'center' });
    doc.end();
  });
}

module.exports = {
  FULFILLMENT_STAGES,
  isValidTransition,
  numberToWordsINR,
  generateBarcodePng,
  generateQrPng,
  getTenantInvoiceSettings,
  computeFinancialSnapshot,
  issueOrderDocument,
  renderDocumentPdfBuffer,
  logDocAudit,
};

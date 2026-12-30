'use strict';

const crypto = require('crypto');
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
    scale: 2,
    height: 12,
    includetext: true,
    textxalign: 'center',
    textsize: 9,
  });
}

async function generateQrPng(url) {
  return QRCode.toBuffer(String(url || ''), {
    type: 'png',
    width: 180,
    margin: 1,
    color: { dark: '#0F2142', light: '#FFFFFF' },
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
      email: settings.email,
      website: settings.website,
      gstin: gstEnabled ? settings.gstin : null,
      state_name: settings.state_name,
      state_code: settings.state_code,
      logo_url: settings.logo_url,
      signatory_label: settings.signatory_label,
      footer_note: settings.footer_note,
      terms: Array.isArray(settings.terms_json) ? settings.terms_json : [],
      accent_color: settings.accent_color || '#0F2142',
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
      `SELECT oi.*, p.hsn_code, p.gst_rate, p.product_code
       FROM src_order_items oi
       LEFT JOIN src_products p ON p.id = oi.product_id
       WHERE oi.order_id = $1
       ORDER BY oi.id ASC`,
      [order.id]
    );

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
    const origin = (siteBaseUrl || (settings.website ? `https://${settings.website.replace(/^https?:\/\//i, '')}` : 'https://shivnoveltynx.com')).replace(/\/$/, '');
    const qrUrl = `${origin}/verify-invoice/${token}`;

    const snapshot = computeFinancialSnapshot(order, itemsRes.rows, settings, resolvedType);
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

// ── Render Premium A4 Invoice PDF (matches uploaded SHIV NOVELTY NX mockup!) ─
async function renderDocumentPdfBuffer(docRow, options = {}) {
  const snap = docRow.snapshot_json || {};
  const biz = snap.business || {};
  const cust = snap.customer || {};
  const ord = snap.order || {};
  const totals = snap.totals || {};
  const items = Array.isArray(snap.items) ? snap.items : [];
  const docType = docRow.doc_type;
  const accent = biz.accent_color || '#0F2142';
  const labelSize = String(options.size || 'a4').toLowerCase();

  const [barcodeBuf, qrBuf] = await Promise.all([
    generateBarcodePng(docRow.barcode_value || ord.order_id || docRow.doc_number).catch(() => null),
    generateQrPng(docRow.qr_url || docRow.doc_number).catch(() => null),
  ]);

  // Thermal 4x6 Shipping Label
  if (docType === 'shipping_label' && labelSize === 'thermal') {
    return buildThermalLabelPdf(docRow, snap, barcodeBuf, qrBuf);
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; // 595.28
    const M = 36;
    const CW = W - M * 2;

    // ── Header Band ───────────────────────────────────────────────────────────
    doc.save();
    doc.rect(0, 0, W, 86).fill('#FFFFFF');
    doc.polygon([W - 225, 0], [W, 0], [W, 86], [W - 185, 86]).fill(accent);
    doc.restore();

    // Shopping Bag Emblem
    doc.roundedRect(M, 20, 44, 44, 7).fill(accent);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text((biz.name || 'S').charAt(0), M, 31, { width: 44, align: 'center' });

    doc.fillColor(accent).font('Helvetica-Bold').fontSize(19).text((biz.name || 'SHIV NOVELTY NX').toUpperCase(), M + 56, 24);
    doc.fillColor('#555E70').font('Helvetica').fontSize(8.5).text(biz.tagline || 'SHOP SMART. LIVE BETTER.', M + 56, 48, { characterSpacing: 1.4 });

    const docTitle =
      docType === 'tax_invoice' ? 'TAX INVOICE' :
      docType === 'packing_slip' ? 'PACKING SLIP' :
      docType === 'shipping_label' ? 'SHIPPING LABEL' :
      docType === 'credit_note' ? 'CREDIT NOTE' :
      docType === 'payment_receipt' ? 'PAYMENT RECEIPT' :
      'INVOICE';

    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(18).text(docTitle, W - 205, 22, { width: 175, align: 'right' });
    doc.fillColor('#D8E2F3').font('Helvetica').fontSize(9.5).text(`#${docRow.doc_number}`, W - 210, 48, { width: 180, align: 'right' });

    // Contact Strip
    doc.rect(0, 86, W, 24).fill('#F2F4F8');
    doc.fillColor('#2C3545').font('Helvetica').fontSize(8.2);
    const contactLine = [biz.phone, biz.email, biz.website].filter(Boolean).join('   |   ');
    doc.text(contactLine || 'Thank you for shopping with us', M, 94, { width: CW, align: 'center' });

    // ── Bill To / Ship To / Meta ──────────────────────────────────────────────
    let y = 128;
    const colW = (CW - 20) / 3;

    doc.fillColor(accent).font('Helvetica-Bold').fontSize(8).text('BILL TO', M, y);
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(10).text(cust.name || 'Customer', M, y + 13, { width: colW });
    doc.fillColor('#374151').font('Helvetica').fontSize(8.2).text(
      [cust.address, `${cust.city || ''}, ${cust.state || ''} - ${cust.pincode || ''}`, cust.phone ? `Ph: ${cust.phone}` : ''].filter(Boolean).join('\n'),
      M, y + 27, { width: colW, lineGap: 2 }
    );

    const sx = M + colW + 10;
    doc.fillColor(accent).font('Helvetica-Bold').fontSize(8).text('SHIP TO', sx, y);
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(10).text(cust.name || 'Customer', sx, y + 13, { width: colW });
    doc.fillColor('#374151').font('Helvetica').fontSize(8.2).text(
      [cust.address, `${cust.city || ''}, ${cust.state || ''} - ${cust.pincode || ''}`, cust.phone ? `Ph: ${cust.phone}` : ''].filter(Boolean).join('\n'),
      sx, y + 27, { width: colW, lineGap: 2 }
    );

    const mx = M + (colW + 10) * 2;
    const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    const metaRows = [
      ['Order ID', `#${ord.order_id || ''}`],
      ['Doc Date', fmtDate(docRow.generated_at)],
      ['Order Date', fmtDate(ord.created_at)],
      ...(docType !== 'packing_slip' ? [
        ['Payment', String(ord.payment_method || 'COD').toUpperCase()],
        ['Status', String(ord.payment_status || 'pending').toUpperCase()],
      ] : [
        ['Courier', ord.courier_name || 'Standard'],
        ['Tracking', ord.tracking_number || 'Pending'],
      ]),
    ];
    let my = y;
    for (const [k, v] of metaRows) {
      doc.fillColor('#6B7280').font('Helvetica').fontSize(8).text(k, mx, my, { width: 65 });
      doc.fillColor('#111827').font('Helvetica-Bold').fontSize(8.2).text(`: ${v}`, mx + 64, my, { width: colW - 64 });
      my += 13;
    }

    y += 90;

    // ── Items Table ───────────────────────────────────────────────────────────
    const showGst = Boolean(snap.gst_enabled) && docType !== 'packing_slip';
    const isPacking = docType === 'packing_slip';

    // Table Header
    doc.rect(M, y, CW, 24).fill(accent);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.8);
    if (isPacking) {
      doc.text('#', M + 8, y + 8, { width: 20 });
      doc.text('Product Details', M + 32, y + 8, { width: 260 });
      doc.text('SKU', M + 300, y + 8, { width: 90 });
      doc.text('Variant', M + 395, y + 8, { width: 70 });
      doc.text('Qty', M + 470, y + 8, { width: 45, align: 'right' });
    } else if (showGst) {
      doc.text('#', M + 5, y + 8, { width: 16 });
      doc.text('Product', M + 22, y + 8, { width: 165 });
      doc.text('HSN', M + 190, y + 8, { width: 45 });
      doc.text('Qty', M + 236, y + 8, { width: 26, align: 'right' });
      doc.text('Price', M + 265, y + 8, { width: 48, align: 'right' });
      doc.text('Disc', M + 315, y + 8, { width: 40, align: 'right' });
      doc.text('Taxable', M + 358, y + 8, { width: 52, align: 'right' });
      doc.text('GST%', M + 412, y + 8, { width: 32, align: 'right' });
      doc.text('Total', M + 448, y + 8, { width: 68, align: 'right' });
    } else {
      doc.text('#', M + 8, y + 8, { width: 22 });
      doc.text('Product Details', M + 32, y + 8, { width: 225 });
      doc.text('SKU / HSN', M + 260, y + 8, { width: 70 });
      doc.text('Qty', M + 332, y + 8, { width: 34, align: 'right' });
      doc.text('Unit Price', M + 370, y + 8, { width: 68, align: 'right' });
      doc.text('Total', M + 445, y + 8, { width: 70, align: 'right' });
    }

    y += 24;
    items.forEach((it, idx) => {
      if (y > 660) {
        doc.addPage();
        y = 40;
      }
      if (idx % 2 === 1) doc.rect(M, y, CW, 30).fill('#F9FAFC');
      doc.fillColor('#111827').font('Helvetica').fontSize(8);

      if (isPacking) {
        doc.text(String(idx + 1), M + 8, y + 9, { width: 20 });
        doc.font('Helvetica-Bold').text(it.title, M + 32, y + 7, { width: 260, lineBreak: false });
        doc.font('Helvetica').fillColor('#6B7280').text(it.sku || '—', M + 300, y + 9, { width: 90 });
        doc.text(it.variant || 'Std', M + 395, y + 9, { width: 70 });
        doc.fillColor('#111827').font('Helvetica-Bold').text(String(it.qty), M + 470, y + 9, { width: 45, align: 'right' });
      } else if (showGst) {
        doc.text(String(idx + 1), M + 5, y + 9, { width: 16 });
        doc.font('Helvetica-Bold').text(it.title.slice(0, 32), M + 22, y + 6, { width: 165, lineBreak: false });
        doc.font('Helvetica').fillColor('#6B7280').fontSize(7).text(it.variant || '', M + 22, y + 17, { width: 165 });
        doc.fillColor('#374151').fontSize(8);
        doc.text(it.hsn_code || '—', M + 190, y + 9, { width: 45 });
        doc.text(String(it.qty), M + 236, y + 9, { width: 26, align: 'right' });
        doc.text(it.unit_price.toFixed(2), M + 265, y + 9, { width: 48, align: 'right' });
        doc.text(it.discount.toFixed(2), M + 315, y + 9, { width: 40, align: 'right' });
        doc.text(it.taxable_value.toFixed(2), M + 358, y + 9, { width: 52, align: 'right' });
        doc.text(`${it.gst_rate}%`, M + 412, y + 9, { width: 32, align: 'right' });
        doc.font('Helvetica-Bold').fillColor('#111827').text(it.total.toFixed(2), M + 448, y + 9, { width: 68, align: 'right' });
      } else {
        doc.text(String(idx + 1), M + 8, y + 9, { width: 22 });
        doc.font('Helvetica-Bold').text(it.title.slice(0, 42), M + 32, y + 6, { width: 225, lineBreak: false });
        doc.font('Helvetica').fillColor('#6B7280').fontSize(7).text(it.variant || '', M + 32, y + 17, { width: 225 });
        doc.fillColor('#374151').fontSize(8).text(it.sku !== '—' ? it.sku : (it.hsn_code || '—'), M + 260, y + 9, { width: 70 });
        doc.text(String(it.qty), M + 332, y + 9, { width: 34, align: 'right' });
        doc.text(it.unit_price.toFixed(2), M + 370, y + 9, { width: 68, align: 'right' });
        doc.font('Helvetica-Bold').fillColor('#111827').text(it.total.toFixed(2), M + 445, y + 9, { width: 70, align: 'right' });
      }
      doc.moveTo(M, y + 30).lineTo(W - M, y + 30).strokeColor('#E5E7EB').lineWidth(0.5).stroke();
      y += 30;
    });

    y += 18;

    // ── Payment Summary + GST Breakup (hidden for Packing Slip) ───────────────
    if (!isPacking) {
      const boxW = 228;
      doc.rect(M, y, boxW, 20).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5).text('Payment Summary', M + 10, y + 6);
      let sy = y + 20;
      const sumRows = [
        ['Subtotal (Before Discount)', pdfMoney(totals.subtotal)],
        ['Total Discount', `- ${pdfMoney(totals.discount)}`],
        ['Shipping Charges', totals.shipping > 0 ? pdfMoney(totals.shipping) : 'FREE'],
        ...(showGst ? [['Taxable Amount', pdfMoney(totals.taxable)], ['Total GST', pdfMoney(totals.total_tax)]] : []),
      ];
      for (const [k, v] of sumRows) {
        doc.rect(M, sy, boxW, 18).fill('#F9FAFC');
        doc.fillColor('#374151').font('Helvetica').fontSize(8).text(k, M + 10, sy + 5, { width: 130 });
        doc.fillColor('#111827').font('Helvetica-Bold').text(v, M + 132, sy + 5, { width: 86, align: 'right' });
        sy += 18;
      }
      doc.rect(M, sy, boxW, 24).fill(accent);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9.5).text('Grand Total', M + 10, sy + 7);
      doc.text(pdfMoney(totals.grand_total), M + 110, sy + 7, { width: 108, align: 'right' });
      sy += 32;

      doc.fillColor('#111827').font('Helvetica-Bold').fontSize(7.8).text('Amount in Words:', M, sy);
      doc.font('Helvetica').fillColor('#374151').fontSize(7.8).text(totals.amount_in_words || '', M, sy + 11, { width: CW });

      // Right side: GST Breakup table (only when GST enabled!)
      if (showGst && snap.gst_breakup?.length) {
        const gx = M + boxW + 18;
        const gw = CW - boxW - 18;
        doc.rect(gx, y, gw, 20).fill('#E5E9F0');
        doc.fillColor(accent).font('Helvetica-Bold').fontSize(8.5).text('GST Breakup', gx + 10, y + 6);
        let gy = y + 20;
        doc.rect(gx, gy, gw, 16).fill(accent);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7);
        doc.text('Rate', gx + 6, gy + 5, { width: 32 });
        doc.text('Taxable', gx + 38, gy + 5, { width: 58, align: 'right' });
        doc.text(snap.is_intra_state ? 'CGST' : 'IGST', gx + 100, gy + 5, { width: 54, align: 'right' });
        doc.text(snap.is_intra_state ? 'SGST' : '—', gx + 156, gy + 5, { width: 50, align: 'right' });
        doc.text('Tax', gx + 210, gy + 5, { width: 54, align: 'right' });
        gy += 16;
        for (const r of snap.gst_breakup) {
          doc.rect(gx, gy, gw, 16).fill('#F9FAFC');
          doc.fillColor('#111827').font('Helvetica').fontSize(7.5);
          doc.text(`${r.rate}%`, gx + 6, gy + 4, { width: 32 });
          doc.text(r.taxable.toFixed(2), gx + 38, gy + 4, { width: 58, align: 'right' });
          doc.text((snap.is_intra_state ? r.cgst : r.igst).toFixed(2), gx + 100, gy + 4, { width: 54, align: 'right' });
          doc.text(snap.is_intra_state ? r.sgst.toFixed(2) : '0.00', gx + 156, gy + 4, { width: 50, align: 'right' });
          doc.text(r.total_tax.toFixed(2), gx + 210, gy + 4, { width: 54, align: 'right' });
          gy += 16;
        }
      }

      y = Math.max(sy + 34, y + 125);
    }

    // ── Bottom Verification Row: Barcode + QR + Terms + Signature ─────────────
    if (y > 670) { doc.addPage(); y = 40; }
    doc.moveTo(M, y).lineTo(W - M, y).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
    y += 14;

    if (barcodeBuf) doc.image(barcodeBuf, M, y + 6, { width: 145 });
    if (qrBuf) doc.image(qrBuf, M + 158, y, { width: 66, height: 66 });

    doc.fillColor(accent).font('Helvetica-Bold').fontSize(8).text('Terms & Conditions:', M + 236, y);
    const terms = (biz.terms || []).slice(0, 4);
    doc.fillColor('#4B5563').font('Helvetica').fontSize(7.2);
    terms.forEach((t, i) => doc.text(`${i + 1}. ${t}`, M + 236, y + 12 + i * 11, { width: 165 }));

    doc.moveTo(W - M - 110, y + 48).lineTo(W - M, y + 48).strokeColor('#111827').lineWidth(0.8).stroke();
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(8).text('Authorised Signatory', W - M - 110, y + 53, { width: 110, align: 'center' });
    doc.fillColor('#6B7280').font('Helvetica').fontSize(7).text(biz.signatory_label || `For ${biz.name}`, W - M - 110, y + 64, { width: 110, align: 'center' });

    // Footer Trust Band
    const fy = doc.page.height - 42;
    doc.rect(0, fy, W, 42).fill(accent);
    doc.fillColor('#FFFFFF').font('Helvetica').fontSize(7.5).text(
      `100% Secure Payments   |   Fast & Reliable Delivery   |   Dedicated Support   |   ${biz.footer_note || 'Thank You for Shopping with us!'}`,
      M, fy + 16, { width: CW, align: 'center' }
    );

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

    const biz = snap.business || {};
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

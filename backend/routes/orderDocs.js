'use strict';

const express = require('express');
const XLSX = require('xlsx');
const { pool } = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');
const { getEffectiveBusinessId } = require('../middleware/tenant');
const { sendMail } = require('../services/mailService');
const { clearBrandCache } = require('../services/tenantBrandContext');
const { buildZipBuffer } = require('../utils/zipBuilder');
const {
  FULFILLMENT_STAGES,
  isValidTransition,
  generateBarcodePng,
  generateQrPng,
  getTenantInvoiceSettings,
  issueOrderDocument,
  renderDocumentPdfBuffer,
  logDocAudit,
} = require('../services/tenantDocumentService');

const router = express.Router();

const DOC_ROLES = ['admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager'];
const requireDocAdmin = [auth, requireRole(...DOC_ROLES)];

const safeClientIp = (req) =>
  req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || null;

const getRequestOrigin = (req) => {
  const origin = req.headers.origin;
  if (origin && /^https?:\/\//i.test(origin)) return origin.replace(/\/$/, '');
  return null;
};

// Maps human-friendly status labels / filters
const DOC_TYPE_LABELS = {
  tax_invoice: 'Tax Invoice',
  retail_invoice: 'Invoice',
  packing_slip: 'Packing Slip',
  shipping_label: 'Shipping Label',
  credit_note: 'Credit Note',
  debit_note: 'Debit Note',
  payment_receipt: 'Payment Receipt',
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. PUBLIC QR VERIFICATION (NO CUSTOMER PII EXPOSED)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/verify/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      return res.status(404).json({ valid: false, message: 'Invalid verification token' });
    }
    const r = await pool.query(
      `SELECT d.doc_type, d.doc_number, d.version, d.status, d.grand_total, d.gst_enabled,
              d.generated_at, d.cancelled_at, d.cancelled_reason,
              d.snapshot_json->'business'->>'name' AS business_name,
              d.snapshot_json->'business'->>'tagline' AS business_tagline,
              d.snapshot_json->'business'->>'website' AS business_website,
              d.snapshot_json->'business'->>'accent_color' AS accent_color,
              o.order_id AS order_ref
       FROM src_order_documents d
       JOIN src_orders o ON o.id = d.order_id
       WHERE d.verification_token = $1
       LIMIT 1`,
      [token]
    );
    if (!r.rows.length) {
      return res.status(404).json({ valid: false, message: 'Document not found or token invalid' });
    }
    const row = r.rows[0];
    return res.json({
      valid: row.status === 'valid',
      status: row.status,
      doc_type: row.doc_type,
      doc_label: DOC_TYPE_LABELS[row.doc_type] || 'Document',
      doc_number: row.doc_number,
      version: row.version,
      order_ref: row.order_ref,
      business_name: row.business_name || 'Store',
      business_tagline: row.business_tagline || '',
      business_website: row.business_website || '',
      accent_color: row.accent_color || '#0F2142',
      grand_total: Number(row.grand_total || 0),
      gst_enabled: Boolean(row.gst_enabled),
      issued_at: row.generated_at,
      cancelled_at: row.cancelled_at,
      cancelled_reason: row.cancelled_reason || null,
    });
  } catch (err) {
    console.error('[order-docs] verify error:', err.message);
    return res.status(500).json({ valid: false, message: 'Verification failed' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. DASHBOARD — 15 CLICKABLE KPIs (tenant-isolated)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/dashboard', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { from, to } = req.query;
    const params = [businessId];
    let dateFilter = '';
    if (from) {
      params.push(from);
      dateFilter += ` AND o.created_at >= $${params.length}::date`;
    }
    if (to) {
      params.push(to);
      dateFilter += ` AND o.created_at < ($${params.length}::date + INTERVAL '1 day')`;
    }

    const q = await pool.query(
      `SELECT
         COUNT(*)::int AS total_orders,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, 'new_order') = 'new_order')::int AS new_orders,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, 'new_order') = 'new_order' AND o.status IN ('pending','processing'))::int AS pending_confirmation,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') IN ('confirmed','payment_verified'))::int AS confirmed_orders,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') IN ('invoice_generated','processing','picking'))::int AS processing_orders,
         COUNT(*) FILTER (WHERE o.invoice_number IS NULL AND o.status <> 'cancelled' AND COALESCE(o.fulfillment_stage, '') <> 'cancelled')::int AS pending_invoices,
         COUNT(*) FILTER (WHERE o.invoice_number IS NOT NULL)::int AS invoices_generated,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') IN ('processing','picking','packing'))::int AS pending_packing,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') IN ('packing_verified','label_generated','ready_for_dispatch'))::int AS ready_for_dispatch,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') = 'dispatched')::int AS dispatched_orders,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') IN ('in_transit','out_for_delivery'))::int AS in_transit_orders,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') = 'delivered' OR o.status = 'delivered')::int AS delivered_orders,
         COUNT(*) FILTER (WHERE COALESCE(o.fulfillment_stage, '') = 'cancelled' OR o.status = 'cancelled')::int AS cancelled_orders,
         COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'cancelled' AND COALESCE(o.fulfillment_stage,'') <> 'cancelled'), 0)::numeric(12,2) AS gross_sales
       FROM src_orders o
       WHERE o.business_id = $1 ${dateFilter}`,
      params
    );

    const retQ = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE request_type IN ('return','replacement','exchange') AND status IN ('requested','approved','received','inspected'))::int AS return_requests,
         COUNT(*) FILTER (WHERE request_type = 'refund' OR status = 'refund_processed')::int AS refund_requests
       FROM src_order_returns
       WHERE business_id = $1`,
      [businessId]
    );

    const kpis = {
      ...q.rows[0],
      gross_sales: Number(q.rows[0]?.gross_sales || 0),
      return_requests: retQ.rows[0]?.return_requests || 0,
      refund_requests: retQ.rows[0]?.refund_requests || 0,
    };

    const settings = await getTenantInvoiceSettings(businessId);
    return res.json({ kpis, stages: FULFILLMENT_STAGES, gst_enabled: Boolean(settings.gst_enabled) });
  } catch (err) {
    console.error('[order-docs] dashboard error:', err.message);
    return res.status(500).json({ message: 'Failed to load dashboard' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. UNIVERSAL ORDER SEARCH & FILTER LIST
// ─────────────────────────────────────────────────────────────────────────────
router.get('/orders', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const {
      search = '',
      stage = '',
      payment_status = '',
      invoice_status = '',
      from = '',
      to = '',
      page = 1,
      limit = 25,
    } = req.query;

    const params = [businessId];
    const where = ['o.business_id = $1'];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      const p = `$${params.length}`;
      where.push(`(
        o.order_id ILIKE ${p}
        OR COALESCE(o.invoice_number, '') ILIKE ${p}
        OR COALESCE(o.full_name, '') ILIKE ${p}
        OR COALESCE(o.mobile, '') ILIKE ${p}
        OR COALESCE(o.email, '') ILIKE ${p}
        OR COALESCE(o.tracking_number, '') ILIKE ${p}
        OR EXISTS (
          SELECT 1 FROM src_order_items oi
          LEFT JOIN src_products pr ON pr.id = oi.product_id
          WHERE oi.order_id = o.id AND (oi.title ILIKE ${p} OR COALESCE(oi.sku,'') ILIKE ${p} OR COALESCE(pr.product_code,'') ILIKE ${p})
        )
      )`);
    }

    // Support KPI shortcut keys as well as exact stage keys
    const stageKey = String(stage || '').trim().toLowerCase();
    if (stageKey) {
      if (stageKey === 'pending_confirmation') {
        where.push(`COALESCE(o.fulfillment_stage, 'new_order') = 'new_order' AND o.status IN ('pending','processing')`);
      } else if (stageKey === 'confirmed_group') {
        where.push(`COALESCE(o.fulfillment_stage, '') IN ('confirmed','payment_verified')`);
      } else if (stageKey === 'processing_group') {
        where.push(`COALESCE(o.fulfillment_stage, '') IN ('invoice_generated','processing','picking')`);
      } else if (stageKey === 'pending_packing') {
        where.push(`COALESCE(o.fulfillment_stage, '') IN ('processing','picking','packing')`);
      } else if (stageKey === 'ready_group') {
        where.push(`COALESCE(o.fulfillment_stage, '') IN ('packing_verified','label_generated','ready_for_dispatch')`);
      } else if (stageKey === 'in_transit_group') {
        where.push(`COALESCE(o.fulfillment_stage, '') IN ('in_transit','out_for_delivery')`);
      } else if (stageKey === 'delivered') {
        where.push(`(COALESCE(o.fulfillment_stage, '') = 'delivered' OR o.status = 'delivered')`);
      } else if (stageKey === 'cancelled') {
        where.push(`(COALESCE(o.fulfillment_stage, '') = 'cancelled' OR o.status = 'cancelled')`);
      } else {
        params.push(stageKey);
        where.push(`COALESCE(o.fulfillment_stage, 'new_order') = $${params.length}`);
      }
    }

    if (payment_status) {
      params.push(String(payment_status).toLowerCase());
      where.push(`LOWER(COALESCE(o.payment_status, 'pending')) = $${params.length}`);
    }
    if (invoice_status === 'generated') {
      where.push(`o.invoice_number IS NOT NULL`);
    } else if (invoice_status === 'pending') {
      where.push(`o.invoice_number IS NULL AND o.status <> 'cancelled' AND COALESCE(o.fulfillment_stage, '') <> 'cancelled'`);
    }
    if (from) {
      params.push(from);
      where.push(`o.created_at >= $${params.length}::date`);
    }
    if (to) {
      params.push(to);
      where.push(`o.created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const lim = Math.min(100, Math.max(1, Number(limit) || 25));
    const offset = (pageNum - 1) * lim;
    const whereSql = where.join(' AND ');

    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM src_orders o WHERE ${whereSql}`, params);
    const total = countRes.rows[0]?.total || 0;

    params.push(lim, offset);
    const rowsRes = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.mobile, o.email, o.city, o.state, o.pincode,
              o.total, o.discount_amount, o.delivery_charge, o.payment_method, o.payment_status,
              o.status, COALESCE(o.fulfillment_stage, 'new_order') AS fulfillment_stage,
              o.invoice_number, o.invoice_generated_at, o.credit_note_number,
              o.courier_name, o.tracking_number, o.cod_collected_amount, o.created_at,
              (SELECT COUNT(*)::int FROM src_order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT COUNT(*)::int FROM src_order_documents d WHERE d.order_id = o.id AND d.business_id = o.business_id AND d.status = 'valid') AS doc_count,
              (SELECT d.id FROM src_order_documents d WHERE d.order_id = o.id AND d.business_id = o.business_id AND d.doc_type IN ('tax_invoice','retail_invoice') AND d.status = 'valid' ORDER BY d.version DESC LIMIT 1) AS invoice_doc_id
       FROM src_orders o
       WHERE ${whereSql}
       ORDER BY o.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.json({
      orders: rowsRes.rows,
      total,
      page: pageNum,
      limit: lim,
      pages: Math.ceil(total / lim),
    });
  } catch (err) {
    console.error('[order-docs] orders list error:', err.message);
    return res.status(500).json({ message: 'Failed to load orders' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. SINGLE ORDER FULL DOCUMENTATION DETAIL
// ─────────────────────────────────────────────────────────────────────────────
router.get('/orders/:id', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const idParam = String(req.params.id || '').trim();
    const orderRes = await pool.query(
      `SELECT * FROM src_orders
       WHERE business_id = $1
         AND (CASE WHEN $2 ~ '^[0-9]+$' THEN id = $2::int ELSE order_id = $2 END)
       LIMIT 1`,
      [businessId, idParam]
    );
    if (!orderRes.rows.length) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const order = orderRes.rows[0];

    const [itemsRes, docsRes, histRes, retRes, auditRes, settings] = await Promise.all([
      pool.query(
        `SELECT oi.*, p.hsn_code, p.gst_rate, p.product_code
         FROM src_order_items oi
         LEFT JOIN src_products p ON p.id = oi.product_id
         WHERE oi.order_id = $1
         ORDER BY oi.id ASC`,
        [order.id]
      ),
      pool.query(
        `SELECT id, doc_type, doc_number, version, verification_token, barcode_value, qr_url,
                status, subtotal, discount_amount, shipping_charge, taxable_amount, tax_amount,
                grand_total, gst_enabled, snapshot_json, generated_at, cancelled_at, cancelled_reason
         FROM src_order_documents
         WHERE business_id = $1 AND order_id = $2
         ORDER BY generated_at DESC, id DESC`,
        [businessId, order.id]
      ),
      pool.query(
        `SELECT * FROM src_order_stage_history
         WHERE business_id = $1 AND order_id = $2
         ORDER BY created_at DESC, id DESC`,
        [businessId, order.id]
      ),
      pool.query(
        `SELECT * FROM src_order_returns
         WHERE business_id = $1 AND order_id = $2
         ORDER BY created_at DESC`,
        [businessId, order.id]
      ),
      pool.query(
        `SELECT * FROM src_doc_audit_logs
         WHERE business_id = $1 AND order_id = $2
         ORDER BY created_at DESC LIMIT 50`,
        [businessId, order.id]
      ),
      getTenantInvoiceSettings(businessId),
    ]);

    return res.json({
      order,
      items: itemsRes.rows,
      documents: docsRes.rows,
      stage_history: histRes.rows,
      returns: retRes.rows,
      audit_logs: auditRes.rows,
      settings,
    });
  } catch (err) {
    console.error('[order-docs] order detail error:', err.message);
    return res.status(500).json({ message: 'Failed to load order documentation' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. ISSUE / REGENERATE DOCUMENT FOR AN ORDER
// ─────────────────────────────────────────────────────────────────────────────
router.post('/orders/:id/generate', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { doc_type = 'invoice', force_regenerate = false, refund_amount = null, reason = null } = req.body || {};
    const allowed = ['invoice', 'tax_invoice', 'retail_invoice', 'packing_slip', 'shipping_label', 'credit_note', 'debit_note', 'payment_receipt'];
    if (!allowed.includes(doc_type)) {
      return res.status(400).json({ message: `Unsupported document type: ${doc_type}` });
    }

    const result = await issueOrderDocument({
      businessId,
      orderIdOrRef: req.params.id,
      docType: doc_type,
      actor: req.user,
      forceRegenerate: Boolean(force_regenerate),
      refundAmount: refund_amount !== null && refund_amount !== '' ? Number(refund_amount) : null,
      reason,
      siteBaseUrl: getRequestOrigin(req),
    });

    return res.json({
      message: result.created
        ? `${DOC_TYPE_LABELS[result.document.doc_type] || 'Document'} ${result.document.doc_number} issued`
        : `Existing valid document ${result.document.doc_number} returned`,
      created: result.created,
      document: result.document,
    });
  } catch (err) {
    const code = err.status || 500;
    console.error('[order-docs] generate error:', err.message);
    return res.status(code).json({ message: err.message || 'Failed to generate document' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. CANCEL DOCUMENT (IMMUTABLE AUDIT — NEVER DELETE FINANCIAL RECORDS)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/documents/:docId/cancel', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const reason = String(req.body?.reason || '').trim() || 'Cancelled by administrator';
    const upd = await pool.query(
      `UPDATE src_order_documents
       SET status = 'cancelled', cancelled_at = NOW(), cancelled_reason = $1
       WHERE id = $2 AND business_id = $3 AND status = 'valid'
       RETURNING *`,
      [reason, Number(req.params.docId), businessId]
    );
    if (!upd.rows.length) {
      return res.status(404).json({ message: 'Valid document not found' });
    }
    const doc = upd.rows[0];
    await logDocAudit(pool, {
      businessId,
      orderId: doc.order_id,
      documentId: doc.id,
      action: `cancel_${doc.doc_type}`,
      actor: req.user,
      details: `${doc.doc_number}: ${reason}`,
      ip: safeClientIp(req),
    });
    return res.json({ message: `Document ${doc.doc_number} cancelled`, document: doc });
  } catch (err) {
    console.error('[order-docs] cancel error:', err.message);
    return res.status(500).json({ message: 'Failed to cancel document' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. DOWNLOAD PDF / BARCODE PNG / QR PNG
// ─────────────────────────────────────────────────────────────────────────────
router.get('/documents/:docId/pdf', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const r = await pool.query(
      `SELECT * FROM src_order_documents WHERE id = $1 AND business_id = $2 LIMIT 1`,
      [Number(req.params.docId), businessId]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Document not found' });
    const doc = r.rows[0];
    const size = String(req.query.size || 'a4').toLowerCase();
    const pdfBuf = await renderDocumentPdfBuffer(doc, { size });

    await logDocAudit(pool, {
      businessId,
      orderId: doc.order_id,
      documentId: doc.id,
      action: `download_${doc.doc_type}`,
      actor: req.user,
      details: `${doc.doc_number} (${size.toUpperCase()})`,
      ip: safeClientIp(req),
    });

    const fname = `${doc.doc_number.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
    return res.send(pdfBuf);
  } catch (err) {
    console.error('[order-docs] pdf error:', err.message);
    return res.status(500).json({ message: 'Failed to render PDF' });
  }
});

router.get('/documents/:docId/barcode', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const r = await pool.query(
      `SELECT barcode_value, doc_number FROM src_order_documents WHERE id = $1 AND business_id = $2 LIMIT 1`,
      [Number(req.params.docId), businessId]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Document not found' });
    const buf = await generateBarcodePng(r.rows[0].barcode_value || r.rows[0].doc_number);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({ message: 'Barcode generation failed' });
  }
});

router.get('/documents/:docId/qr', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const r = await pool.query(
      `SELECT qr_url, doc_number FROM src_order_documents WHERE id = $1 AND business_id = $2 LIMIT 1`,
      [Number(req.params.docId), businessId]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Document not found' });
    const buf = await generateQrPng(r.rows[0].qr_url || r.rows[0].doc_number);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({ message: 'QR generation failed' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. BARCODE / USB SCANNER LOOKUP
// ─────────────────────────────────────────────────────────────────────────────
router.get('/scan/:code', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const code = String(req.params.code || '').trim();
    if (!code) return res.status(400).json({ message: 'Scan code required' });

    const r = await pool.query(
      `SELECT o.id, o.order_id, o.full_name, o.total, o.payment_status, o.fulfillment_stage, o.invoice_number
       FROM src_orders o
       LEFT JOIN src_order_documents d ON d.order_id = o.id AND d.business_id = o.business_id
       WHERE o.business_id = $1
         AND (
           LOWER(o.order_id) = LOWER($2)
           OR LOWER(COALESCE(o.invoice_number,'')) = LOWER($2)
           OR LOWER(COALESCE(o.tracking_number,'')) = LOWER($2)
           OR LOWER(COALESCE(d.barcode_value,'')) = LOWER($2)
           OR LOWER(COALESCE(d.doc_number,'')) = LOWER($2)
         )
       LIMIT 1`,
      [businessId, code]
    );
    if (!r.rows.length) {
      return res.status(404).json({ message: `No order or document matched "${code}"` });
    }
    return res.json({ match: r.rows[0] });
  } catch (err) {
    return res.status(500).json({ message: 'Scan lookup failed' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. FULFILMENT STAGE TRANSITION (STRICT VALIDATION + COURIER/COD TRACKING)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/orders/:id/stage', ...requireDocAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const businessId = getEffectiveBusinessId(req);
    const {
      to_stage,
      note = '',
      courier_name,
      tracking_number,
      cod_collected_amount,
      payment_status,
    } = req.body || {};

    const target = String(to_stage || '').trim().toLowerCase();
    if (!target || !FULFILLMENT_STAGES.includes(target)) {
      return res.status(400).json({ message: `Invalid fulfilment stage: ${to_stage}` });
    }

    await client.query('BEGIN');
    const orderRes = await client.query(
      `SELECT * FROM src_orders
       WHERE business_id = $1
         AND (CASE WHEN $2 ~ '^[0-9]+$' THEN id = $2::int ELSE order_id = $2 END)
       LIMIT 1 FOR UPDATE`,
      [businessId, String(req.params.id)]
    );
    if (!orderRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Order not found' });
    }
    const order = orderRes.rows[0];
    const fromStage = order.fulfillment_stage || 'new_order';

    if (!isValidTransition(fromStage, target)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        message: `Invalid transition from "${fromStage.replace(/_/g, ' ')}" to "${target.replace(/_/g, ' ')}". Follow the fulfilment workflow sequence.`,
      });
    }

    // Sync legacy status column smoothly
    const legacyStatus =
      target === 'cancelled' ? 'cancelled' :
      target === 'delivered' ? 'delivered' :
      ['dispatched', 'in_transit', 'out_for_delivery'].includes(target) ? 'shipped' :
      target === 'new_order' ? 'pending' :
      'processing';

    const sets = ['fulfillment_stage = $1', 'status = $2', 'updated_at = NOW()'];
    const vals = [target, legacyStatus];

    if (courier_name !== undefined) {
      vals.push(String(courier_name).trim() || null);
      sets.push(`courier_name = $${vals.length}`);
    }
    if (tracking_number !== undefined) {
      vals.push(String(tracking_number).trim() || null);
      sets.push(`tracking_number = $${vals.length}`);
    }
    if (payment_status && ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'].includes(payment_status)) {
      vals.push(payment_status);
      sets.push(`payment_status = $${vals.length}`);
    }
    if (cod_collected_amount !== undefined && cod_collected_amount !== '') {
      vals.push(Number(cod_collected_amount));
      sets.push(`cod_collected_amount = $${vals.length}`, 'cod_collected_at = NOW()');
    }
    if (['packing_verified', 'ready_for_dispatch'].includes(target) && !order.packed_at) {
      sets.push('packed_at = NOW()');
    }
    if (target === 'dispatched' && !order.dispatched_at) {
      sets.push('dispatched_at = NOW()');
    }
    if (target === 'delivered' && !order.delivered_at) {
      sets.push('delivered_at = NOW()');
    }

    vals.push(order.id);
    const upd = await client.query(
      `UPDATE src_orders SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING *`,
      vals
    );

    await client.query(
      `INSERT INTO src_order_stage_history (business_id, order_id, from_stage, to_stage, note, actor_id, actor_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [businessId, order.id, fromStage, target, note || `Updated to ${target}`, req.user?.id || null, req.user?.name || req.user?.email || 'Admin']
    );

    await logDocAudit(client, {
      businessId,
      orderId: order.id,
      action: 'stage_update',
      actor: req.user,
      details: `${fromStage} -> ${target}${tracking_number ? ` | AWB: ${tracking_number}` : ''}`,
      ip: safeClientIp(req),
    });

    await client.query('COMMIT');

    // Auto-issue invoice when order hits configured auto_generate_stage
    let autoInvoice = null;
    try {
      const settings = await getTenantInvoiceSettings(businessId);
      if (settings.auto_generate_stage === target && !order.invoice_number) {
        const resInv = await issueOrderDocument({
          businessId,
          orderIdOrRef: order.id,
          docType: 'invoice',
          actor: req.user,
          siteBaseUrl: getRequestOrigin(req),
        });
        autoInvoice = resInv.document;
      }
    } catch (invErr) {
      console.warn('[order-docs] auto-invoice warning:', invErr.message);
    }

    return res.json({
      message: `Order updated to ${target.replace(/_/g, ' ')}`,
      order: upd.rows[0],
      auto_invoice: autoInvoice,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[order-docs] stage error:', err.message);
    return res.status(500).json({ message: 'Failed to update stage' });
  } finally {
    client.release();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. EMAIL INVOICE TO CUSTOMER (TENANT-BRANDED, PDF ATTACHED)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/orders/:id/notify', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const inv = await issueOrderDocument({
      businessId,
      orderIdOrRef: req.params.id,
      docType: 'invoice',
      actor: req.user,
      siteBaseUrl: getRequestOrigin(req),
    });
    const doc = inv.document;
    const snap = doc.snapshot_json || {};
    const custEmail = snap.customer?.email;
    if (!custEmail) {
      return res.status(400).json({ message: 'Customer email address is missing on this order' });
    }

    const bizName = snap.business?.name || 'Our Store';
    const { getBrandByBusinessId } = require('../services/tenantBrandContext');
    const brand = await getBrandByBusinessId(businessId);
    const pdfBuf = await renderDocumentPdfBuffer(doc);
    const accentBg = snap.business?.accent_color || (brand.isPrimary ? '#0F2142' : '#111111');
    const emailLogo = brand.logoUrl
      ? `<img src="${brand.logoUrl}" alt="${bizName}" style="height:44px;width:auto;max-width:180px;display:block;margin-bottom:8px;background:#FBF8F1;padding:4px 8px;border-radius:6px;" />`
      : '';
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
        <div style="background:${accentBg};color:#ffffff;padding:20px 24px;">
          ${emailLogo}
          <h2 style="margin:0;font-size:20px;">${bizName}</h2>
          <p style="margin:4px 0 0;font-size:12px;opacity:0.85;">${snap.business?.tagline || brand.tagline || ''}</p>
        </div>
        <div style="padding:24px;color:#1f2937;font-size:14px;line-height:1.6;">
          <p>Hi <strong>${snap.customer?.name || 'Customer'}</strong>,</p>
          <p>Thank you for shopping with <strong>${bizName}</strong>. Please find your invoice attached for Order <strong>#${snap.order?.order_id}</strong>.</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
            <tr><td style="padding:6px 0;color:#6b7280;">Invoice No.</td><td style="text-align:right;font-weight:bold;">${doc.doc_number}</td></tr>
            <tr><td style="padding:6px 0;color:#6b7280;">Amount</td><td style="text-align:right;font-weight:bold;">₹${Number(doc.grand_total).toFixed(2)}</td></tr>
            <tr><td style="padding:6px 0;color:#6b7280;">Verify Document</td><td style="text-align:right;"><a href="${doc.qr_url}">Verify Online</a></td></tr>
          </table>
          <p style="font-size:12px;color:#6b7280;margin-top:20px;">Support: ${snap.business?.email || brand.email} ${(snap.business?.phone || brand.phone) ? `· ${snap.business?.phone || brand.phone}` : ''}</p>
        </div>
      </div>`;

    const sent = await sendMail(custEmail, `Your Invoice ${doc.doc_number} — ${bizName}`, html, [
      { filename: `${doc.doc_number.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`, content: pdfBuf, contentType: 'application/pdf' },
    ], { brand });

    await logDocAudit(pool, {
      businessId,
      orderId: doc.order_id,
      documentId: doc.id,
      action: sent ? 'email_invoice_sent' : 'email_invoice_skipped',
      actor: req.user,
      details: `To: ${custEmail} (${doc.doc_number})`,
      ip: safeClientIp(req),
    });

    return res.json({
      sent,
      message: sent
        ? `Invoice ${doc.doc_number} emailed to ${custEmail}`
        : `Email provider not configured in environment — invoice ${doc.doc_number} is ready to download/share manually.`,
    });
  } catch (err) {
    console.error('[order-docs] notify error:', err.message);
    return res.status(500).json({ message: 'Failed to send invoice notification' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 11. BULK OPERATIONS (TENANT-ISOLATED)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/bulk/generate', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { order_ids = [], doc_type = 'invoice' } = req.body || {};
    if (!Array.isArray(order_ids) || !order_ids.length) {
      return res.status(400).json({ message: 'Select at least one order' });
    }
    const results = [];
    for (const oid of order_ids.slice(0, 50)) {
      try {
        const r = await issueOrderDocument({
          businessId,
          orderIdOrRef: oid,
          docType: doc_type,
          actor: req.user,
          siteBaseUrl: getRequestOrigin(req),
        });
        results.push({ order_id: oid, ok: true, doc_number: r.document.doc_number, created: r.created });
      } catch (e) {
        results.push({ order_id: oid, ok: false, error: e.message });
      }
    }
    return res.json({ processed: results.length, results });
  } catch (err) {
    return res.status(500).json({ message: 'Bulk generation failed' });
  }
});

router.post('/bulk/stage', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { order_ids = [], to_stage } = req.body || {};
    if (!Array.isArray(order_ids) || !order_ids.length || !to_stage) {
      return res.status(400).json({ message: 'order_ids and to_stage required' });
    }
    const updated = [];
    const rejected = [];
    for (const oid of order_ids.slice(0, 50)) {
      const ord = await pool.query(
        `SELECT id, order_id, fulfillment_stage FROM src_orders WHERE business_id = $1 AND id = $2 LIMIT 1`,
        [businessId, Number(oid)]
      );
      if (!ord.rows.length) {
        rejected.push({ id: oid, reason: 'Not found' });
        continue;
      }
      const fromStage = ord.rows[0].fulfillment_stage || 'new_order';
      if (!isValidTransition(fromStage, to_stage)) {
        rejected.push({ id: oid, order_id: ord.rows[0].order_id, reason: `Cannot jump ${fromStage} -> ${to_stage}` });
        continue;
      }
      await pool.query(
        `UPDATE src_orders SET fulfillment_stage = $1, updated_at = NOW() WHERE id = $2 AND business_id = $3`,
        [to_stage, ord.rows[0].id, businessId]
      );
      await pool.query(
        `INSERT INTO src_order_stage_history (business_id, order_id, from_stage, to_stage, note, actor_id, actor_name)
         VALUES ($1,$2,$3,$4,'Bulk update',$5,$6)`,
        [businessId, ord.rows[0].id, fromStage, to_stage, req.user?.id || null, req.user?.name || 'Admin']
      );
      updated.push(ord.rows[0].order_id);
    }
    return res.json({ updated, rejected });
  } catch (err) {
    return res.status(500).json({ message: 'Bulk stage update failed' });
  }
});

router.post('/bulk/zip', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { order_ids = [], doc_type = 'invoice' } = req.body || {};
    if (!Array.isArray(order_ids) || !order_ids.length) {
      return res.status(400).json({ message: 'Select at least one order' });
    }
    const entries = [];
    for (const oid of order_ids.slice(0, 30)) {
      try {
        const issued = await issueOrderDocument({
          businessId,
          orderIdOrRef: oid,
          docType: doc_type,
          actor: req.user,
          siteBaseUrl: getRequestOrigin(req),
        });
        const buf = await renderDocumentPdfBuffer(issued.document);
        const fname = `${issued.document.doc_number.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
        entries.push({ name: fname, data: buf });
      } catch (e) {
        // skip invalid orders safely
      }
    }
    if (!entries.length) {
      return res.status(404).json({ message: 'No documents could be generated for the selected orders' });
    }
    const zipBuf = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="documents_${doc_type}_${Date.now()}.zip"`);
    return res.send(zipBuf);
  } catch (err) {
    console.error('[order-docs] bulk zip error:', err.message);
    return res.status(500).json({ message: 'ZIP archive generation failed' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 12. RETURNS, INSPECTIONS, REFUNDS & AUTOMATIC CREDIT NOTE
// ─────────────────────────────────────────────────────────────────────────────
router.get('/returns', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const rows = await pool.query(
      `SELECT r.*, o.order_id AS order_ref, o.full_name, o.total AS order_total, o.invoice_number,
              d.doc_number AS credit_note_number
       FROM src_order_returns r
       JOIN src_orders o ON o.id = r.order_id
       LEFT JOIN src_order_documents d ON d.id = r.credit_note_doc_id
       WHERE r.business_id = $1
       ORDER BY r.created_at DESC`,
      [businessId]
    );
    return res.json({ returns: rows.rows });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load returns' });
  }
});

router.post('/orders/:id/returns', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { request_type = 'return', reason = '', refund_amount = 0, is_partial = false } = req.body || {};
    if (!reason.trim()) return res.status(400).json({ message: 'Reason is required' });

    const ordRes = await pool.query(
      `SELECT id, order_id, total FROM src_orders
       WHERE business_id = $1 AND (CASE WHEN $2 ~ '^[0-9]+$' THEN id = $2::int ELSE order_id = $2 END)
       LIMIT 1`,
      [businessId, String(req.params.id)]
    );
    if (!ordRes.rows.length) return res.status(404).json({ message: 'Order not found' });
    const order = ordRes.rows[0];
    const retNum = `RET-${order.order_id}-${Math.floor(1000 + Math.random() * 9000)}`;

    const ins = await pool.query(
      `INSERT INTO src_order_returns (business_id, order_id, return_number, request_type, reason, refund_amount, is_partial, handled_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [businessId, order.id, retNum, request_type, reason.trim(), Number(refund_amount || order.total || 0), Boolean(is_partial), req.user?.id || null]
    );
    await logDocAudit(pool, {
      businessId, orderId: order.id, action: 'return_created', actor: req.user,
      details: `${retNum} (${request_type}): ${reason}`, ip: safeClientIp(req),
    });
    return res.status(201).json({ return_request: ins.rows[0] });
  } catch (err) {
    console.error('[order-docs] create return error:', err.message);
    return res.status(500).json({ message: 'Failed to create return request' });
  }
});

router.patch('/returns/:returnId', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { status, inspection_notes, refund_amount, refund_reference } = req.body || {};
    const validStatuses = ['requested', 'approved', 'rejected', 'received', 'inspected', 'refund_processed', 'replacement_created', 'closed'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid return status' });
    }

    const existing = await pool.query(
      `SELECT * FROM src_order_returns WHERE id = $1 AND business_id = $2 LIMIT 1`,
      [Number(req.params.returnId), businessId]
    );
    if (!existing.rows.length) return res.status(404).json({ message: 'Return request not found' });
    const ret = existing.rows[0];

    let creditDocId = ret.credit_note_doc_id;
    let issuedCreditNote = null;
    const finalRefund = refund_amount !== undefined && refund_amount !== '' ? Number(refund_amount) : Number(ret.refund_amount || 0);

    // Auto-issue Credit Note when refund is processed!
    if (status === 'refund_processed' && !creditDocId) {
      const cn = await issueOrderDocument({
        businessId,
        orderIdOrRef: ret.order_id,
        docType: 'credit_note',
        actor: req.user,
        refundAmount: finalRefund,
        reason: ret.reason,
        siteBaseUrl: getRequestOrigin(req),
      });
      creditDocId = cn.document.id;
      issuedCreditNote = cn.document;
    }

    const upd = await pool.query(
      `UPDATE src_order_returns
       SET status = COALESCE($1, status),
           inspection_notes = COALESCE($2, inspection_notes),
           refund_amount = $3,
           refund_reference = COALESCE($4, refund_reference),
           credit_note_doc_id = $5,
           handled_by = $6,
           updated_at = NOW()
       WHERE id = $7 AND business_id = $8
       RETURNING *`,
      [status || null, inspection_notes ?? null, finalRefund, refund_reference ?? null, creditDocId, req.user?.id || null, ret.id, businessId]
    );

    if (status === 'refund_processed') {
      await pool.query(
        `UPDATE src_orders SET payment_status = 'refunded', fulfillment_stage = 'refunded', updated_at = NOW() WHERE id = $1 AND business_id = $2`,
        [ret.order_id, businessId]
      );
    }

    await logDocAudit(pool, {
      businessId, orderId: ret.order_id, documentId: creditDocId || null,
      action: `return_${status || 'updated'}`, actor: req.user,
      details: `${ret.return_number}${finalRefund ? ` · ₹${finalRefund}` : ''}`, ip: safeClientIp(req),
    });

    return res.json({ return_request: upd.rows[0], credit_note: issuedCreditNote });
  } catch (err) {
    console.error('[order-docs] update return error:', err.message);
    return res.status(500).json({ message: 'Failed to update return request' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 13. INVOICE SETTINGS (PER-TENANT — GST TOGGLE, PREFIX, SEQ, TERMS, NOTIFY)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/settings', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const settings = await getTenantInvoiceSettings(businessId);
    return res.json({ settings });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load invoice settings' });
  }
});

router.put('/settings', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await getTenantInvoiceSettings(businessId);
    const b = req.body || {};

    const upd = await pool.query(
      `UPDATE src_tenant_invoice_settings SET
         business_name = COALESCE($1, business_name),
         tagline = COALESCE($2, tagline),
         logo_url = COALESCE($3, logo_url),
         registered_address = COALESCE($4, registered_address),
         phone = COALESCE($5, phone),
         email = COALESCE($6, email),
         website = COALESCE($7, website),
         gst_enabled = COALESCE($8, gst_enabled),
         gstin = COALESCE($9, gstin),
         state_name = COALESCE($10, state_name),
         state_code = COALESCE($11, state_code),
         invoice_prefix = COALESCE($12, invoice_prefix),
         credit_note_prefix = COALESCE($13, credit_note_prefix),
         financial_year = COALESCE($14, financial_year),
         auto_generate_stage = COALESCE($15, auto_generate_stage),
         signatory_label = COALESCE($16, signatory_label),
         terms_json = COALESCE($17::jsonb, terms_json),
         footer_note = COALESCE($18, footer_note),
         accent_color = COALESCE($19, accent_color),
         notify_settings = COALESCE($20::jsonb, notify_settings),
         updated_at = NOW()
       WHERE business_id = $21
       RETURNING *`,
      [
        b.business_name ?? null, b.tagline ?? null, b.logo_url ?? null, b.registered_address ?? null,
        b.phone ?? null, b.email ?? null, b.website ?? null,
        typeof b.gst_enabled === 'boolean' ? b.gst_enabled : null,
        b.gstin ?? null, b.state_name ?? null, b.state_code ?? null,
        b.invoice_prefix ? String(b.invoice_prefix).toUpperCase().slice(0, 16) : null,
        b.credit_note_prefix ? String(b.credit_note_prefix).toUpperCase().slice(0, 20) : null,
        b.financial_year ?? null, b.auto_generate_stage ?? null, b.signatory_label ?? null,
        Array.isArray(b.terms_json) ? JSON.stringify(b.terms_json) : null,
        b.footer_note ?? null, b.accent_color ?? null,
        b.notify_settings && typeof b.notify_settings === 'object' ? JSON.stringify(b.notify_settings) : null,
        businessId,
      ]
    );

    await logDocAudit(pool, {
      businessId, action: 'update_invoice_settings', actor: req.user,
      details: `GST=${upd.rows[0].gst_enabled ? 'ON' : 'OFF'}, Prefix=${upd.rows[0].invoice_prefix}`,
      ip: safeClientIp(req),
    });

    clearBrandCache(businessId);
    return res.json({ message: 'Invoice settings saved', settings: upd.rows[0] });
  } catch (err) {
    console.error('[order-docs] save settings error:', err.message);
    return res.status(500).json({ message: 'Failed to save invoice settings' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 14. REPORTS & EXPORTS (JSON / CSV / XLSX)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/reports', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { type = 'sales', format = 'json', from = '', to = '' } = req.query;
    const params = [businessId];
    let df = '';
    if (from) { params.push(from); df += ` AND o.created_at >= $${params.length}::date`; }
    if (to) { params.push(to); df += ` AND o.created_at < ($${params.length}::date + INTERVAL '1 day')`; }

    let rows = [];
    if (type === 'sales' || type === 'gst') {
      const r = await pool.query(
        `SELECT o.order_id, o.invoice_number, o.full_name AS customer, o.state, o.payment_method,
                o.payment_status, o.fulfillment_stage, o.total AS grand_total, o.discount_amount,
                o.delivery_charge, COALESCE(d.taxable_amount, o.total) AS taxable_amount,
                COALESCE(d.tax_amount, 0) AS tax_amount, COALESCE(d.gst_enabled, FALSE) AS gst_enabled,
                o.created_at
         FROM src_orders o
         LEFT JOIN LATERAL (
           SELECT taxable_amount, tax_amount, gst_enabled FROM src_order_documents
           WHERE order_id = o.id AND doc_type IN ('tax_invoice','retail_invoice') AND status = 'valid'
           ORDER BY version DESC LIMIT 1
         ) d ON TRUE
         WHERE o.business_id = $1 ${df}
         ORDER BY o.created_at DESC`,
        params
      );
      rows = r.rows;
    } else if (type === 'cod') {
      const r = await pool.query(
        `SELECT o.order_id, o.invoice_number, o.full_name AS customer, o.mobile,
                o.total AS expected_amount, COALESCE(o.cod_collected_amount, 0) AS collected_amount,
                (o.total - COALESCE(o.cod_collected_amount, 0)) AS pending_amount,
                o.payment_status, o.fulfillment_stage, o.courier_name, o.tracking_number, o.created_at
         FROM src_orders o
         WHERE o.business_id = $1 AND LOWER(COALESCE(o.payment_method,'')) = 'cod' ${df}
         ORDER BY o.created_at DESC`,
        params
      );
      rows = r.rows;
    } else if (type === 'returns') {
      const r = await pool.query(
        `SELECT r.return_number, o.order_id, o.full_name AS customer, r.request_type,
                r.status, r.refund_amount, r.is_partial, r.refund_reference, r.reason, r.created_at
         FROM src_order_returns r
         JOIN src_orders o ON o.id = r.order_id
         WHERE r.business_id = $1
         ORDER BY r.created_at DESC`,
        [businessId]
      );
      rows = r.rows;
    } else {
      const r = await pool.query(
        `SELECT o.order_id, o.full_name AS customer, o.city, o.state, o.fulfillment_stage,
                o.invoice_number, o.courier_name, o.tracking_number, o.packed_at, o.dispatched_at, o.delivered_at, o.created_at
         FROM src_orders o
         WHERE o.business_id = $1 ${df}
         ORDER BY o.created_at DESC`,
        params
      );
      rows = r.rows;
    }

    if (format === 'xlsx' || format === 'csv') {
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ note: 'No records for selected filters' }]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, String(type).toUpperCase().slice(0, 31));
      if (format === 'csv') {
        const csv = XLSX.utils.sheet_to_csv(ws);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="report_${type}_${Date.now()}.csv"`);
        return res.send(csv);
      }
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="report_${type}_${Date.now()}.xlsx"`);
      return res.send(buf);
    }

    return res.json({ type, count: rows.length, rows });
  } catch (err) {
    console.error('[order-docs] reports error:', err.message);
    return res.status(500).json({ message: 'Failed to generate report' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 15. AUDIT LOGS (TENANT-ISOLATED)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/audit-logs', ...requireDocAdmin, async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const r = await pool.query(
      `SELECT l.*, o.order_id AS order_ref, d.doc_number
       FROM src_doc_audit_logs l
       LEFT JOIN src_orders o ON o.id = l.order_id
       LEFT JOIN src_order_documents d ON d.id = l.document_id
       WHERE l.business_id = $1
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT $2`,
      [businessId, limit]
    );
    return res.json({ logs: r.rows });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load audit logs' });
  }
});

module.exports = router;

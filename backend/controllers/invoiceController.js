/**
 * Invoice Controller
 * Handles invoice generation, download, email, WhatsApp delivery, and admin management
 */

const { pool } = require('../config/db');
const { generateInvoicePDF, getInvoiceByToken, searchInvoiceByNumber, getCompanySettings } = require('../services/invoiceGenerator');
const { sendMail } = require('../services/mailService');
const { orderInvoiceEmail } = require('../services/emailTemplates');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs').promises;

const { getPublicSiteUrl, isLocalUrl, resolvePublicInvoiceUrl } = require('../utils/publicUrls');

const getSiteUrl = () => getPublicSiteUrl();

const generateFallbackInvoiceNumber = async () => {
  const d = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const ts = `${String(d.getFullYear()).slice(-2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}`;
  for (let i = 0; i < 12; i++) {
    const rand = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    const candidate = `INV-${ts}${rand}`;
    const exists = await pool.query('SELECT 1 FROM src_orders WHERE invoice_number = $1 LIMIT 1', [candidate]);
    if (exists.rows.length === 0) return candidate;
  }
  return `INV-${ts}${String(Date.now()).slice(-4)}`;
};

const ensureOrderInvoiceReady = async (orderId) => {
  const res = await pool.query(
    'SELECT id, invoice_number, invoice_token, invoice_qr_data FROM src_orders WHERE id = $1',
    [orderId]
  );
  if (res.rows.length === 0) return null;

  const row = res.rows[0];
  let invoiceNumber = row.invoice_number;
  let invoiceToken = row.invoice_token;
  let invoiceQrData = row.invoice_qr_data;

  if (!invoiceNumber) {
    invoiceNumber = await generateFallbackInvoiceNumber();
  }
  if (!invoiceToken) {
    invoiceToken = crypto.randomBytes(32).toString('hex');
  }
  const baseUrl = getSiteUrl();
  if (!invoiceQrData || !row.invoice_token || isLocalUrl(invoiceQrData)) {
    invoiceQrData = `${baseUrl}/invoice/${invoiceToken}`;
  }

  if (!row.invoice_number || !row.invoice_token || !row.invoice_qr_data || isLocalUrl(row.invoice_qr_data)) {
    const upd = await pool.query(
      `UPDATE src_orders
       SET invoice_number = COALESCE(invoice_number, $1),
           invoice_generated_at = COALESCE(invoice_generated_at, NOW()),
           invoice_token = COALESCE(invoice_token, $2),
           invoice_qr_data = $3
       WHERE id = $4
       RETURNING id, invoice_number, invoice_token, invoice_qr_data`,
      [invoiceNumber, invoiceToken, invoiceQrData, orderId]
    );
    const { recordBusinessEvent } = require('../services/businessEventService');
    recordBusinessEvent({
      idempotencyKey: `invoice.created:${orderId}:${upd.rows[0]?.invoice_number || invoiceNumber}`,
      eventType: 'invoice.created',
      source: 'website',
      title: `Invoice Ready — ${upd.rows[0]?.invoice_number || invoiceNumber}`,
      message: `Invoice generated for order #${orderId}`,
      entityType: 'invoice',
      entityId: String(upd.rows[0]?.invoice_number || invoiceNumber),
      metadata: { orderId },
    }).catch(() => {});
    return upd.rows[0];
  }

  return row;
};

// ══════════════════════════════════════════════════════════════════════════════
// Helper: Track Invoice Download
// ══════════════════════════════════════════════════════════════════════════════
const trackDownload = async (orderId, invoiceNumber, userId, downloadType, req, extra = {}) => {
  try {
    const ip = req.headers['cf-connecting-ip'] || 
               req.headers['x-forwarded-for']?.split(',')[0].trim() ||
               req.socket?.remoteAddress || '';
    const userAgent = req.headers['user-agent'] || '';
    const customerName = extra.customerName || req.user?.name || 'Customer';
    const customerPhone = extra.customerPhone || req.user?.phone || null;
    const channel = extra.channel || (downloadType === 'admin' ? 'admin' : 'website');
    const saleId = extra.saleId || null;

    const dlRes = await pool.query(
      `INSERT INTO src_invoice_downloads
         (order_id, sale_id, invoice_number, downloaded_by, download_type, ip_address, user_agent, customer_name, customer_phone, channel)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, downloaded_at`,
      [orderId || null, saleId, invoiceNumber, userId || null, downloadType, ip.slice(0, 60), userAgent.slice(0, 500), String(customerName).slice(0, 180), customerPhone ? String(customerPhone).slice(0, 30) : null, channel]
    );
    const dlRow = dlRes.rows[0];
    if (dlRow && downloadType !== 'admin') {
      const { recordBusinessEvent } = require('../services/businessEventService');
      recordBusinessEvent({
        idempotencyKey: `invoice.downloaded:${dlRow.id}`,
        eventType: 'invoice.downloaded',
        source: channel === 'pos' ? 'pos' : 'website',
        title: `Invoice Downloaded — ${invoiceNumber}`,
        message: `${customerName} downloaded invoice (${downloadType.toUpperCase()})`,
        entityType: 'invoice',
        entityId: String(invoiceNumber),
        actorUserId: userId || null,
        metadata: {
          orderId: orderId || null,
          saleId,
          customerName,
          downloadType,
          downloadedAt: dlRow.downloaded_at,
        },
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('Invoice download tracking skipped:', err.message);
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// Helper: Log Admin Action
// ══════════════════════════════════════════════════════════════════════════════
const logAdminAction = async (adminId, invoiceNumber, orderId, action, details, req) => {
  const ip = req.headers['cf-connecting-ip'] || 
             req.headers['x-forwarded-for']?.split(',')[0].trim() ||
             req.socket?.remoteAddress || '';

  await pool.query(
    `INSERT INTO src_invoice_admin_logs (admin_id, invoice_number, order_id, action, details, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [adminId, invoiceNumber, orderId, action, details || {}, ip.slice(0, 60)]
  );
};

// ══════════════════════════════════════════════════════════════════════════════
// 1. Download Invoice PDF (User)
// ══════════════════════════════════════════════════════════════════════════════
const downloadInvoice = async (req, res) => {
  try {
    const { orderId } = req.params;

    // Verify order belongs to user
    const orderCheck = await pool.query(
      'SELECT id, invoice_number, order_id FROM src_orders WHERE id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );

    if (orderCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found or access denied' });
    }

    const order = orderCheck.rows[0];

    if (!order.invoice_number) {
      const ready = await ensureOrderInvoiceReady(orderId);
      if (!ready?.invoice_number) {
        return res.status(400).json({ message: 'Invoice not generated for this order yet' });
      }
      order.invoice_number = ready.invoice_number;
    }

    // Generate PDF
    const { doc, invoiceNumber } = await generateInvoicePDF(orderId);

    // Track download
    await trackDownload(orderId, invoiceNumber, req.user.id, 'pdf', req);

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice_${invoiceNumber}.pdf"`);

    // Pipe PDF to response
    doc.pipe(res);
    doc.end();

  } catch (error) {
    console.error('Download invoice error:', error);
    res.status(500).json({ message: 'Failed to generate invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 2. Email Invoice (User)
// ══════════════════════════════════════════════════════════════════════════════
const emailInvoice = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { email } = req.body; // Optional: send to different email

    // Verify order belongs to user
    const orderCheck = await pool.query(
      `SELECT o.id, o.invoice_number, o.order_id, o.full_name, o.email as order_email, u.email as user_email
       FROM src_orders o
       LEFT JOIN src_users u ON u.id = o.user_id
       WHERE o.id = $1 AND o.user_id = $2`,
      [orderId, req.user.id]
    );

    if (orderCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found or access denied' });
    }

    const order = orderCheck.rows[0];
    const targetEmail = email || order.order_email || order.user_email;

    if (!targetEmail) {
      return res.status(400).json({ message: 'No email address available' });
    }

    // Ensure invoice number + token exist even for legacy orders
    const ready = await ensureOrderInvoiceReady(orderId);
    if (ready) {
      order.invoice_number = ready.invoice_number;
      order.invoice_token = ready.invoice_token;
    }

    // Generate PDF
    const { doc, invoiceNumber } = await generateInvoicePDF(orderId);

    // Convert stream to buffer
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    
    await new Promise((resolve, reject) => {
      doc.on('end', resolve);
      doc.on('error', reject);
      doc.end();
    });

    const pdfBuffer = Buffer.concat(chunks);

    // Get full order details + company settings for branded email
    const fullOrderRes = await pool.query(
      `SELECT o.*,
         COALESCE(NULLIF(o.store_name, ''), st.name) AS resolved_store_name,
         COALESCE(NULLIF(o.counter_name, ''), CASE WHEN pc.counter_name IS NOT NULL THEN pc.counter_code || ' — ' || pc.counter_name ELSE NULL END) AS resolved_counter_name,
         COALESCE(
           NULLIF(o.billing_counter_address, ''),
           NULLIF(TRIM(CONCAT_WS(', ', NULLIF(pc.billing_address,''), NULLIF(pc.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(pc.state,''), NULLIF(pc.pincode,'')),''))), ''),
           NULLIF(TRIM(CONCAT_WS(', ', NULLIF(st.address,''), NULLIF(st.city,''), NULLIF(CONCAT_WS(' - ', NULLIF(st.state,''), NULLIF(st.pincode,'')),''))), '')
         ) AS resolved_billing_counter_address,
         (SELECT json_agg(json_build_object(
           'title', oi.title, 'size', oi.size, 'color', oi.color, 'sku', oi.sku, 'quantity', oi.quantity, 'price', oi.price, 'image_url', oi.image_url
         ) ORDER BY oi.id) FROM src_order_items oi WHERE oi.order_id = o.id) AS items,
         u.name AS user_name
       FROM src_orders o
       LEFT JOIN src_users u ON u.id = o.user_id
       LEFT JOIN src_stores st ON st.id = o.store_id
       LEFT JOIN src_pos_counters pc ON pc.id = o.counter_id
       WHERE o.id = $1`,
      [orderId]
    );
    const fullOrder = fullOrderRes.rows[0] || { ...order, invoice_number: invoiceNumber };
    const orderBizId = Number(fullOrder.business_id || 1);
    const { getBrandByBusinessId } = require('../services/tenantBrandContext');
    const brand = await getBrandByBusinessId(orderBizId);
    const company = brand.isPrimary
      ? await getCompanySettings()
      : { company_name: brand.name, phone: brand.phone, email: brand.email, website: brand.siteHost };
    const baseUrl = brand.isPrimary ? getSiteUrl() : brand.website;
    let emailHtml;
    if (brand.isPrimary) {
      emailHtml = orderInvoiceEmail(fullOrder, company, baseUrl);
    } else {
      const { buildTenantInvoiceEmailHtml } = require('../services/automaticInvoiceDelivery');
      emailHtml = buildTenantInvoiceEmailHtml({
        brand,
        order: fullOrder,
        invoiceNumber,
        verifyUrl: fullOrder.invoice_token ? `${brand.website}/verify-invoice/${fullOrder.invoice_token}` : brand.website,
      });
    }

    // Send email with PDF attachment
    const safeFileNo = String(invoiceNumber).replace(/[^A-Za-z0-9_-]/g, '_');
    const sentOk = await sendMail(
      targetEmail,
      `Invoice ${invoiceNumber} - Your ${company.company_name} Order #${order.order_id}`,
      emailHtml,
      [{
        filename: `Invoice_${safeFileNo}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf'
      }],
      { brand }
    );

    if (!sentOk) {
      return res.status(502).json({ message: 'Failed to send invoice email via Resend' });
    }

    // Track download
    await trackDownload(orderId, invoiceNumber, req.user.id, 'email', req);

    res.json({ success: true, message: 'Invoice sent to your email successfully' });

  } catch (error) {
    console.error('Email invoice error:', error);
    res.status(500).json({ message: 'Failed to email invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 3. Send Invoice via WhatsApp (User)
// ══════════════════════════════════════════════════════════════════════════════
const whatsappInvoice = async (req, res) => {
  try {
    const { orderId } = req.params;

    // Verify order belongs to user
    const orderCheck = await pool.query(
      `SELECT o.*, u.name as user_name
       FROM src_orders o
       LEFT JOIN src_users u ON u.id = o.user_id
       WHERE o.id = $1 AND o.user_id = $2`,
      [orderId, req.user.id]
    );

    if (orderCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found or access denied' });
    }

    const order = orderCheck.rows[0];

    if (!order.invoice_number || !order.invoice_token) {
      const ready = await ensureOrderInvoiceReady(orderId);
      if (!ready?.invoice_number || !ready?.invoice_token) {
        return res.status(400).json({ message: 'Invoice not ready yet' });
      }
      order.invoice_number = ready.invoice_number;
      order.invoice_token = ready.invoice_token;
    }

    // Get WhatsApp service
    const { sendWhatsAppMessage } = require('../utils/whatsappNotifications');
    const { getBrandByBusinessId } = require('../services/tenantBrandContext');
    const brand = await getBrandByBusinessId(order.business_id || 1);
    const company = brand.isPrimary
      ? await getCompanySettings()
      : { company_name: brand.name, phone: brand.phone, email: brand.email, website: brand.siteHost };

    const invoiceUrl = brand.isPrimary
      ? resolvePublicInvoiceUrl(order)
      : (order.invoice_token ? `${brand.website}/verify-invoice/${order.invoice_token}` : brand.website);

    const message = `🧾 *Invoice ${order.invoice_number}*

Dear ${order.full_name},

Your invoice is ready! 

📦 Order ID: ${order.order_id}
💰 Total Amount: ₹${Number(order.total).toLocaleString('en-IN')}
📅 Date: ${new Date(order.created_at).toLocaleDateString('en-IN')}

View/Download Invoice: ${invoiceUrl}

Thank you for shopping with ${company.company_name}!

For support: ${company.phone}`;

    // Send WhatsApp message
    await sendWhatsAppMessage(order.mobile, message, { brand });

    // Track download
    await trackDownload(orderId, order.invoice_number, req.user.id, 'whatsapp', req);

    res.json({ success: true, message: 'Invoice sent to WhatsApp successfully' });

  } catch (error) {
    console.error('WhatsApp invoice error:', error);
    res.status(500).json({ message: 'Failed to send invoice via WhatsApp', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 4. Unified Public Billing Lookup, View & Download (Online Orders + POS Bills)
// ══════════════════════════════════════════════════════════════════════════════
function formatUnifiedPublicInvoice(invoice, company = {}) {
  const isPos = String(invoice.sales_channel || '').toUpperCase() === 'POS' || Boolean(invoice.pos_sale_id || invoice.bill_no || invoice.resolved_counter_name || invoice.counter_name);
  const rawItems = Array.isArray(invoice.items) ? invoice.items : [];
  const items = rawItems.map((it) => {
    const qty = Number(it.quantity ?? it.qty ?? 1);
    const unitPrice = Number(it.unit_price ?? it.price ?? 0);
    const disc = Number(it.discount_amount ?? 0);
    const lineTotal = it.line_total != null ? Number(it.line_total) : Math.max(0, unitPrice * qty - disc);
    return {
      title: it.title || it.name || 'Product',
      size: it.size || null,
      sku: it.sku || null,
      image_url: it.image_url || null,
      quantity: qty,
      price: unitPrice,
      unit_price: unitPrice,
      discount_amount: disc,
      line_total: lineTotal,
    };
  });

  const storeName = invoice.resolved_store_name || invoice.store_name || company.company_name || 'Shri Ram Clothings';
  const counterName = invoice.resolved_counter_name || invoice.counter_name || (isPos ? 'Main Billing Counter' : null);
  const billingCounterAddr = invoice.resolved_billing_counter_address || invoice.billing_counter_address || invoice.store_address || company.address;

  return {
    id: invoice.id,
    invoice_number: invoice.invoice_number || invoice.bill_no,
    bill_no: invoice.bill_no || invoice.invoice_number,
    invoice_token: invoice.invoice_token || invoice.invoice_number || invoice.bill_no || invoice.order_id,
    order_id: invoice.order_id || invoice.bill_no,
    sales_channel: isPos ? 'POS' : 'WEBSITE',
    status: invoice.status || 'completed',
    date: invoice.invoice_generated_at || invoice.created_at,
    created_at: invoice.created_at,
    customer_name: invoice.full_name || invoice.customer_name || invoice.user_name || 'Customer',
    customer_email: invoice.email || invoice.customer_email || null,
    customer_phone: invoice.mobile || invoice.customer_phone || null,
    address: {
      line1: invoice.address || '',
      landmark: invoice.landmark || '',
      city: invoice.city || '',
      state: invoice.state || '',
      pincode: invoice.pincode || '',
    },
    business_name: company.company_name || invoice.business_name || 'Shri Ram Clothings',
    business_address: company.address || invoice.business_address || 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001',
    business_phone: company.phone || invoice.business_phone || '+91 79846 26447',
    business_email: company.email || 'support@shriramclothings.in',
    store_name: storeName,
    counter_name: counterName,
    store_address: billingCounterAddr,
    billing_counter_address: billingCounterAddr,
    store_phone: invoice.resolved_store_phone || invoice.store_phone || company.phone || '+91 79846 26447',
    items,
    subtotal: Number(invoice.subtotal ?? invoice.total ?? 0),
    discount: Number(invoice.discount_amount ?? 0),
    discount_amount: Number(invoice.discount_amount ?? 0),
    tax_amount: Number(invoice.tax_amount ?? 0),
    round_off: Number(invoice.round_off ?? 0),
    coupon_code: invoice.coupon_code || null,
    delivery_charge: Number(invoice.delivery_charge ?? 0),
    free_delivery: Boolean(invoice.free_delivery_applied),
    total: Number(invoice.total ?? 0),
    payment_method: invoice.payment_method || 'cash',
    payment_status: invoice.payment_status || 'paid',
    payment_reference: invoice.payment_reference || null,
    split_payment: invoice.split_payment || null,
    paytm_txn_id: invoice.paytm_txn_id || null,
    notes: invoice.notes || null,
  };
}

async function resolvePublicInvoiceRecord(tokenOrQuery) {
  const clean = String(tokenOrQuery || '').trim().replace(/^#/, '');
  if (!clean) return null;

  // 1. Primary path: src_orders by invoice_token, invoice_number, order_id, or linked bill_no
  let order = await getInvoiceByToken(clean);
  if (!order) order = await searchInvoiceByNumber(clean);
  if (order) {
    if (!order.invoice_number || !order.invoice_token) {
      const ready = await ensureOrderInvoiceReady(order.id).catch(() => null);
      if (ready) {
        order.invoice_number = ready.invoice_number;
        order.invoice_token = ready.invoice_token;
        order.invoice_qr_data = ready.invoice_qr_data;
      }
    }
    return { source: 'order', row: order };
  }

  // 2. Fallback: standalone src_pos_invoice_tokens (sha256) or src_erp_sales bill_no
  const tokHash = crypto.createHash('sha256').update(clean).digest('hex');
  const erpRes = await pool.query(
    `SELECT s.*,
            s.bill_no AS order_id,
            COALESCE(NULLIF(s.invoice_number, ''), s.bill_no) AS invoice_number,
            'POS' AS sales_channel,
            b.name AS business_name, b.address AS business_address, b.phone AS business_phone,
            st.name AS resolved_store_name, st.address AS store_address, st.phone AS resolved_store_phone,
            COALESCE(NULLIF(s.counter_name, ''), CASE WHEN pc.counter_name IS NOT NULL THEN pc.counter_code || ' — ' || pc.counter_name ELSE NULL END) AS resolved_counter_name,
            COALESCE(NULLIF(s.billing_counter_address, ''), NULLIF(pc.billing_address, ''), st.address) AS resolved_billing_counter_address,
            c.name AS full_name, c.phone AS mobile, c.email,
            (SELECT json_agg(json_build_object(
              'title', i.title, 'sku', i.sku, 'size', i.size,
              'quantity', i.quantity, 'price', i.unit_price, 'unit_price', i.unit_price,
              'discount_amount', i.discount_amount, 'line_total', i.line_total
            ) ORDER BY i.id) FROM src_erp_sale_items i WHERE i.sale_id = s.id) AS items
     FROM src_erp_sales s
     LEFT JOIN src_businesses b ON b.id = s.business_id
     LEFT JOIN src_stores st ON st.id = s.store_id
     LEFT JOIN src_pos_counters pc ON pc.id = s.counter_id
     LEFT JOIN src_erp_customers c ON c.id = s.customer_id
     LEFT JOIN src_pos_invoice_tokens t ON t.sale_id = s.id AND t.revoked = FALSE
     WHERE t.token_hash = $1
        OR UPPER(COALESCE(s.bill_no, '')) = UPPER($2)
        OR UPPER(COALESCE(s.invoice_number, '')) = UPPER($2)
     ORDER BY s.id DESC LIMIT 1`,
    [tokHash, clean]
  );
  if (!erpRes.rows.length) return null;
  const erpRow = erpRes.rows[0];
  if (erpRow.order_id && typeof erpRow.order_id === 'number') {
    const linked = await searchInvoiceByNumber(erpRow.invoice_number || erpRow.bill_no);
    if (linked) return { source: 'order', row: linked };
  }
  return { source: 'erp_sale', row: erpRow };
}

const getInvoicePublic = async (req, res) => {
  try {
    const { token } = req.params;
    const found = await resolvePublicInvoiceRecord(token);
    if (!found) {
      return res.status(404).json({ message: 'Invoice not found. Please check your QR code, invoice number, or bill number.' });
    }
    const company = await getCompanySettings();
    res.json({
      success: true,
      invoice: formatUnifiedPublicInvoice(found.row, company),
    });
  } catch (error) {
    console.error('Get invoice public error:', error);
    res.status(500).json({ message: 'Failed to fetch invoice', error: error.message });
  }
};

const lookupInvoicePublic = async (req, res) => {
  try {
    const q = String(req.query.q || req.params.query || '').trim();
    if (!q) {
      return res.status(400).json({ message: 'Please enter an Invoice Number, Bill Number, or Order ID.' });
    }
    const found = await resolvePublicInvoiceRecord(q);
    if (!found) {
      return res.status(404).json({ message: `No invoice or bill found matching "${q}".` });
    }
    const company = await getCompanySettings();
    res.json({
      success: true,
      invoice: formatUnifiedPublicInvoice(found.row, company),
    });
  } catch (error) {
    console.error('Public invoice lookup error:', error);
    res.status(500).json({ message: 'Failed to lookup invoice', error: error.message });
  }
};

const verifyInvoicePublic = async (req, res) => {
  try {
    const key = String(req.body?.token || req.body?.query || '').trim();
    if (!key) {
      return res.status(400).json({ valid: false, message: 'Invoice token or bill number is required' });
    }
    const found = await resolvePublicInvoiceRecord(key);
    if (!found) {
      return res.status(404).json({ valid: false, message: 'Invoice record not found in Shri Ram Clothings ledger' });
    }
    const inv = found.row;
    const isPos = String(inv.sales_channel || '').toUpperCase() === 'POS' || Boolean(inv.pos_sale_id || inv.bill_no);
    res.json({
      valid: true,
      verified_at: new Date().toISOString(),
      invoice_number: inv.invoice_number || inv.bill_no,
      bill_no: inv.bill_no || inv.invoice_number,
      order_id: inv.order_id || inv.bill_no,
      sales_channel: isPos ? 'POS' : 'WEBSITE',
      payment_status: inv.payment_status,
      total: Number(inv.total || 0),
      store_name: inv.resolved_store_name || inv.store_name || 'Shri Ram Clothings',
      counter_name: inv.resolved_counter_name || inv.counter_name || null,
    });
  } catch (error) {
    console.error('Verify invoice error:', error);
    res.status(500).json({ valid: false, message: 'Verification failed' });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 5. Download Invoice by Token or Bill/Invoice Number (Public PDF download)
// ══════════════════════════════════════════════════════════════════════════════
const downloadInvoiceByToken = async (req, res) => {
  try {
    const { token } = req.params;
    const found = await resolvePublicInvoiceRecord(token);

    if (!found) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (found.source === 'order') {
      const { doc, invoiceNumber } = await generateInvoicePDF(found.row.id);
      await trackDownload(found.row.id, invoiceNumber, req.user?.id || found.row.user_id || null, 'pdf', req, {
        customerName: found.row.full_name || found.row.user_name || 'Public QR Visitor',
        customerPhone: found.row.mobile || null,
        channel: String(found.row.sales_channel || '').toUpperCase() === 'POS' ? 'pos' : 'website',
      }).catch(() => {});
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Invoice_${invoiceNumber}.pdf"`);
      doc.pipe(res);
      doc.end();
      return;
    }

    // Standalone ERP sale fallback PDF
    const PDFDocument = require('pdfkit');
    const sale = found.row;
    const invNo = sale.invoice_number || sale.bill_no || 'POS-BILL';
    await trackDownload(null, invNo, req.user?.id || null, 'pdf', req, {
      saleId: sale.id,
      customerName: sale.full_name || 'Walk-in Customer',
      customerPhone: sale.mobile || null,
      channel: 'pos',
    }).catch(() => {});
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice_${invNo}.pdf"`);
    doc.pipe(res);
    doc.fontSize(18).font('Helvetica-Bold').text('SHRI RAM CLOTHINGS', { align: 'center' });
    doc.fontSize(10).font('Helvetica').text(`Invoice / Bill No: ${invNo}`, { align: 'center' });
    doc.moveDown();
    doc.text(`Store: ${sale.resolved_store_name || 'Shri Ram Clothings'}`);
    if (sale.resolved_counter_name) doc.text(`Billing Counter: ${sale.resolved_counter_name}`);
    if (sale.resolved_billing_counter_address) doc.text(`Billing Address: ${sale.resolved_billing_counter_address}`);
    doc.text(`Customer: ${sale.full_name || 'Walk-in Customer'}`);
    doc.text(`Date: ${new Date(sale.created_at).toLocaleString('en-IN')}`);
    doc.moveDown();
    (sale.items || []).forEach((it, idx) => {
      doc.text(`${idx + 1}. ${it.title} (Qty: ${it.quantity}) - Rs. ${Number(it.line_total || 0).toFixed(2)}`);
    });
    doc.moveDown();
    doc.font('Helvetica-Bold').text(`Grand Total: Rs. ${Number(sale.total || 0).toFixed(2)}`, { align: 'right' });
    doc.end();
  } catch (error) {
    console.error('Download invoice by token error:', error);
    res.status(500).json({ message: 'Failed to generate invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN FEATURES
// ══════════════════════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════════════════════
// 6. Admin: Search Invoice by Number
// ══════════════════════════════════════════════════════════════════════════════
const adminSearchInvoice = async (req, res) => {
  try {
    const { invoiceNumber } = req.params;

    const invoice = await searchInvoiceByNumber(invoiceNumber);

    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    // Log admin action
    await logAdminAction(req.user.id, invoiceNumber, invoice.id, 'search', { query: invoiceNumber }, req);

    res.json({
      success: true,
      invoice: {
        id: invoice.id,
        invoice_number: invoice.invoice_number,
        invoice_token: invoice.invoice_token,
        order_id: invoice.order_id,
        date: invoice.invoice_generated_at || invoice.created_at,
        customer_name: invoice.full_name,
        customer_email: invoice.email,
        customer_phone: invoice.mobile,
        address: {
          line1: invoice.address,
          landmark: invoice.landmark,
          city: invoice.city,
          state: invoice.state,
          pincode: invoice.pincode
        },
        items: invoice.items || [],
        subtotal: invoice.subtotal,
        discount: invoice.discount_amount,
        coupon_code: invoice.coupon_code,
        delivery_charge: invoice.delivery_charge,
        total: invoice.total,
        payment_method: invoice.payment_method,
        payment_status: invoice.payment_status,
        order_status: invoice.status
      }
    });

  } catch (error) {
    console.error('Admin search invoice error:', error);
    res.status(500).json({ message: 'Failed to search invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 7. Admin: Get All Invoices with Filters
// ══════════════════════════════════════════════════════════════════════════════
const adminGetAllInvoices = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, payment_status, search, from_date, to_date } = req.query;
    const offset = (page - 1) * limit;

    let query = `
      SELECT o.id, o.invoice_number, o.order_id, o.full_name, o.email, o.mobile,
             o.total, o.payment_status, o.payment_method, o.status,
             o.invoice_generated_at, o.created_at,
             COUNT(*) OVER() as total_count
      FROM src_orders o
      WHERE o.invoice_number IS NOT NULL
    `;

    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND o.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (payment_status) {
      query += ` AND o.payment_status = $${paramIndex}`;
      params.push(payment_status);
      paramIndex++;
    }

    if (search) {
      query += ` AND (o.invoice_number ILIKE $${paramIndex} OR o.order_id ILIKE $${paramIndex} OR o.full_name ILIKE $${paramIndex} OR o.email ILIKE $${paramIndex} OR o.mobile ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (from_date) {
      query += ` AND o.invoice_generated_at >= $${paramIndex}`;
      params.push(from_date);
      paramIndex++;
    }

    if (to_date) {
      query += ` AND o.invoice_generated_at <= $${paramIndex}`;
      params.push(to_date);
      paramIndex++;
    }

    query += ` ORDER BY o.invoice_generated_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);

    const totalCount = result.rows.length > 0 ? parseInt(result.rows[0].total_count) : 0;
    const totalPages = Math.ceil(totalCount / limit);

    res.json({
      success: true,
      invoices: result.rows.map(row => {
        const { total_count, ...invoice } = row;
        return invoice;
      }),
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: totalCount,
        totalPages
      }
    });

  } catch (error) {
    console.error('Admin get all invoices error:', error);
    res.status(500).json({ message: 'Failed to fetch invoices', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 8. Admin: Download Invoice
// ══════════════════════════════════════════════════════════════════════════════
const adminDownloadInvoice = async (req, res) => {
  try {
    const { orderId } = req.params;

    const orderCheck = await pool.query(
      'SELECT id, invoice_number FROM src_orders WHERE id = $1',
      [orderId]
    );

    if (orderCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const order = orderCheck.rows[0];

    if (!order.invoice_number) {
      const ready = await ensureOrderInvoiceReady(orderId);
      if (!ready?.invoice_number) {
        return res.status(400).json({ message: 'Invoice not generated for this order' });
      }
      order.invoice_number = ready.invoice_number;
    }

    // Log admin action
    await logAdminAction(req.user.id, order.invoice_number, orderId, 'download', null, req);

    // Track download
    await trackDownload(orderId, order.invoice_number, req.user.id, 'admin', req);

    // Generate PDF
    const { doc, invoiceNumber } = await generateInvoicePDF(orderId);

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice_${invoiceNumber}.pdf"`);

    // Pipe PDF to response
    doc.pipe(res);
    doc.end();

  } catch (error) {
    console.error('Admin download invoice error:', error);
    res.status(500).json({ message: 'Failed to generate invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 9. Admin: Send Invoice to Customer (Email/WhatsApp)
// ══════════════════════════════════════════════════════════════════════════════
const adminSendInvoice = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { method, email, phone } = req.body; // method: 'email' or 'whatsapp'

    const orderCheck = await pool.query(
      `SELECT o.*,
         (SELECT json_agg(json_build_object(
           'title', oi.title, 'size', oi.size, 'color', oi.color, 'sku', oi.sku, 'quantity', oi.quantity, 'price', oi.price, 'image_url', oi.image_url
         ) ORDER BY oi.id) FROM src_order_items oi WHERE oi.order_id = o.id) AS items,
         u.name as user_name, u.email as user_email
       FROM src_orders o
       LEFT JOIN src_users u ON u.id = o.user_id
       WHERE o.id = $1`,
      [orderId]
    );

    if (orderCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const order = orderCheck.rows[0];

    if (!order.invoice_number || !order.invoice_token) {
      const ready = await ensureOrderInvoiceReady(orderId);
      if (!ready?.invoice_number) {
        return res.status(400).json({ message: 'Invoice not generated for this order' });
      }
      order.invoice_number = ready.invoice_number;
      order.invoice_token = ready.invoice_token;
    }

    if (method === 'email') {
      const targetEmail = email || order.email || order.user_email;
      if (!targetEmail) {
        return res.status(400).json({ message: 'Email address required' });
      }

      // Generate PDF
      const { doc, invoiceNumber } = await generateInvoicePDF(orderId);

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      
      await new Promise((resolve, reject) => {
        doc.on('end', resolve);
        doc.on('error', reject);
        doc.end();
      });

      const pdfBuffer = Buffer.concat(chunks);
      const orderBizId = Number(order.business_id || 1);
      const { getBrandByBusinessId } = require('../services/tenantBrandContext');
      const brand = await getBrandByBusinessId(orderBizId);
      const company = brand.isPrimary
        ? await getCompanySettings()
        : { company_name: brand.name, phone: brand.phone, email: brand.email, website: brand.siteHost };
      const baseUrl = brand.isPrimary ? getSiteUrl() : brand.website;
      let emailHtml;
      if (brand.isPrimary) {
        emailHtml = orderInvoiceEmail(order, company, baseUrl);
      } else {
        const { buildTenantInvoiceEmailHtml } = require('../services/automaticInvoiceDelivery');
        emailHtml = buildTenantInvoiceEmailHtml({
          brand,
          order,
          invoiceNumber,
          verifyUrl: order.invoice_token ? `${brand.website}/verify-invoice/${order.invoice_token}` : brand.website,
        });
      }
      const safeFileNo = String(invoiceNumber).replace(/[^A-Za-z0-9_-]/g, '_');

      const sentOk = await sendMail(
        targetEmail,
        `Invoice ${invoiceNumber} - Your ${company.company_name} Order #${order.order_id}`,
        emailHtml,
        [{
          filename: `Invoice_${safeFileNo}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf'
        }],
        { brand }
      );

      if (!sentOk) {
        return res.status(502).json({ message: 'Failed to send invoice email via Resend' });
      }

      await logAdminAction(req.user.id, order.invoice_number, orderId, 'send_email', { email: targetEmail }, req);

      res.json({ success: true, message: 'Invoice sent via email successfully' });

    } else if (method === 'whatsapp') {
      const targetPhone = phone || order.mobile;
      if (!targetPhone) {
        return res.status(400).json({ message: 'Phone number required' });
      }

      // Send PDF directly via WhatsAppService (resolves active default/connected instance & logs cleanly)
      const whatsappService = require('../services/whatsappService');
      const { getBrandByBusinessId } = require('../services/tenantBrandContext');
      const brand = await getBrandByBusinessId(order.business_id || 1);
      const company = brand.isPrimary
        ? await getCompanySettings()
        : { company_name: brand.name, phone: brand.phone, email: brand.email, website: brand.siteHost };
      const invoiceUrl = brand.isPrimary
        ? resolvePublicInvoiceUrl(order)
        : (order.invoice_token ? `${brand.website}/verify-invoice/${order.invoice_token}` : brand.website);

      const { doc, invoiceNumber } = await generateInvoicePDF(orderId);
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      await new Promise((resolve, reject) => {
        doc.on('end', resolve);
        doc.on('error', reject);
        doc.end();
      });
      const pdfBuffer = Buffer.concat(chunks);
      const safeFileNo = String(invoiceNumber).replace(/[^A-Za-z0-9_-]/g, '_');

      const message = `🧾 *Invoice ${order.invoice_number}*

Dear ${order.full_name},

Your invoice is ready!

📦 Order ID: ${order.order_id}
💰 Total: ₹${Number(order.total).toLocaleString('en-IN')}

View Online: ${invoiceUrl}

${company.company_name}
${company.phone}`;

      const waRes = await whatsappService.sendDocument(
        targetPhone,
        pdfBuffer,
        `Invoice_${safeFileNo}.pdf`,
        message,
        {
          mode: req.body.whatsapp_mode || 'auto_fallback',
          instanceName: req.body.instance_name || null,
          recipientName: order.full_name || '',
          metadata: { order_id: order.order_id, invoice_number: invoiceNumber, source: 'admin_invoice' },
          brand,
        }
      );

      await logAdminAction(req.user.id, order.invoice_number, orderId, 'send_whatsapp', { phone: targetPhone, instanceName: waRes.instanceName }, req);

      res.json({
        success: true,
        message: `Invoice PDF sent via WhatsApp (${waRes.senderPhone ? '+' + waRes.senderPhone : waRes.instanceName})`,
        data: waRes,
      });

    } else {
      return res.status(400).json({ message: 'Invalid method. Use "email" or "whatsapp"' });
    }

  } catch (error) {
    console.error('Admin send invoice error:', error);
    res.status(500).json({ message: 'Failed to send invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 10. Admin: Get Invoice Statistics
// ══════════════════════════════════════════════════════════════════════════════
const adminGetInvoiceStats = async (req, res) => {
  try {
    const stats = await pool.query(`
      SELECT 
        COUNT(*) as total_invoices,
        COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid_invoices,
        COUNT(CASE WHEN payment_status = 'pending' THEN 1 END) as pending_invoices,
        SUM(CASE WHEN payment_status = 'paid' THEN total ELSE 0 END) as total_revenue,
        COUNT(CASE WHEN DATE(invoice_generated_at) = CURRENT_DATE THEN 1 END) as today_invoices,
        COUNT(CASE WHEN DATE(invoice_generated_at) >= CURRENT_DATE - INTERVAL '7 days' THEN 1 END) as week_invoices,
        COUNT(CASE WHEN DATE(invoice_generated_at) >= CURRENT_DATE - INTERVAL '30 days' THEN 1 END) as month_invoices
      FROM src_orders
      WHERE invoice_number IS NOT NULL
    `);

    const downloadStats = await pool.query(`
      SELECT 
        download_type,
        COUNT(*) as count
      FROM src_invoice_downloads
      GROUP BY download_type
    `);

    res.json({
      success: true,
      stats: stats.rows[0],
      downloadStats: downloadStats.rows
    });

  } catch (error) {
    console.error('Admin get invoice stats error:', error);
    res.status(500).json({ message: 'Failed to fetch statistics', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 11. Admin: Update Company Settings
// ══════════════════════════════════════════════════════════════════════════════
const adminUpdateCompanySettings = async (req, res) => {
  try {
    const {
      company_name,
      company_tagline,
      address,
      phone,
      email,
      website,
      gstin,
      pan,
      invoice_footer,
      invoice_prefix,
      logo_url,
      signature_url,
      terms_conditions
    } = req.body;

    // Check if settings exist
    const existing = await pool.query('SELECT id FROM src_company_settings LIMIT 1');

    let result;
    if (existing.rows.length === 0) {
      // Insert new
      result = await pool.query(
        `INSERT INTO src_company_settings 
         (company_name, company_tagline, address, phone, email, website, gstin, pan, 
          invoice_footer, invoice_prefix, logo_url, signature_url, terms_conditions)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [company_name, company_tagline, address, phone, email, website, gstin, pan,
         invoice_footer, invoice_prefix, logo_url, signature_url, terms_conditions]
      );
    } else {
      // Update existing
      result = await pool.query(
        `UPDATE src_company_settings 
         SET company_name = COALESCE($1, company_name),
             company_tagline = COALESCE($2, company_tagline),
             address = COALESCE($3, address),
             phone = COALESCE($4, phone),
             email = COALESCE($5, email),
             website = COALESCE($6, website),
             gstin = COALESCE($7, gstin),
             pan = COALESCE($8, pan),
             invoice_footer = COALESCE($9, invoice_footer),
             invoice_prefix = COALESCE($10, invoice_prefix),
             logo_url = COALESCE($11, logo_url),
             signature_url = COALESCE($12, signature_url),
             terms_conditions = COALESCE($13, terms_conditions),
             updated_at = NOW()
         WHERE id = $14
         RETURNING *`,
        [company_name, company_tagline, address, phone, email, website, gstin, pan,
         invoice_footer, invoice_prefix, logo_url, signature_url, terms_conditions, existing.rows[0].id]
      );
    }

    await logAdminAction(req.user.id, null, null, 'update_settings', { fields: Object.keys(req.body) }, req);

    res.json({ success: true, settings: result.rows[0] });

  } catch (error) {
    console.error('Admin update company settings error:', error);
    res.status(500).json({ message: 'Failed to update settings', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 12. Admin: Get Company Settings
// ══════════════════════════════════════════════════════════════════════════════
const adminGetCompanySettings = async (req, res) => {
  try {
    const settings = await getCompanySettings();
    res.json({ success: true, settings });
  } catch (error) {
    console.error('Admin get company settings error:', error);
    res.status(500).json({ message: 'Failed to fetch settings', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 13. Generate and Save Invoice (Internal Helper)
// Used by automatic delivery system to generate invoice PDF and save token
// ══════════════════════════════════════════════════════════════════════════════
const generateAndSaveInvoice = async (orderId) => {
  try {
    const ready = await ensureOrderInvoiceReady(orderId);
    if (!ready) {
      return { success: false, error: 'Order not found' };
    }

    const invoiceToken = ready.invoice_token;

    // Generate PDF to validate everything works cleanly
    const { doc, invoiceNumber } = await generateInvoicePDF(orderId);
    await new Promise((resolve, reject) => {
      doc.on('data', () => {});
      doc.on('end', resolve);
      doc.on('error', reject);
      doc.end();
    });

    return {
      success: true,
      invoiceNumber,
      invoiceToken,
      orderId
    };

  } catch (error) {
    console.error('Generate and save invoice error:', error);
    return { success: false, error: error.message };
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 14. Admin: Update Payment Status (Mark COD as Paid/Unpaid)
// When COD payment status changes, invoice is regenerated and can be resent
// ══════════════════════════════════════════════════════════════════════════════
const adminUpdatePaymentStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { payment_status, send_invoice } = req.body;

    // Validate payment_status
    if (!['paid', 'unpaid', 'failed'].includes(payment_status)) {
      return res.status(400).json({ message: 'Invalid payment status. Must be: paid, unpaid, or failed' });
    }

    // Get order details
    const orderResult = await pool.query(
      `SELECT o.*, u.email, u.name as user_name
       FROM src_orders o
       LEFT JOIN src_users u ON u.id = o.user_id
       WHERE o.id = $1`,
      [orderId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const order = orderResult.rows[0];

    // Update payment status
    const updateResult = await pool.query(
      `UPDATE src_orders 
       SET payment_status = $1, 
           invoice_generated_at = NOW(),
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [payment_status, orderId]
    );

    const updatedOrder = updateResult.rows[0];

    // Log admin action
    await logAdminAction(
      req.user.id,
      order.invoice_number,
      orderId,
      'update_payment_status',
      { 
        old_status: order.payment_status,
        new_status: payment_status,
        send_invoice: !!send_invoice
      },
      req
    );

    // If requested, send updated invoice via email and WhatsApp
    if (send_invoice) {
      const { sendInvoiceAutomatically } = require('../services/automaticInvoiceDelivery');
      
      setTimeout(async () => {
        try {
          // Regenerate invoice
          const invoiceGenerated = await generateAndSaveInvoice(orderId);
          
          if (invoiceGenerated.success) {
            // Send invoice
            const deliveryResult = await sendInvoiceAutomatically(orderId, order.user_id);
            console.log(`✅ Updated invoice sent for order ${order.order_id}:`, deliveryResult);
          }
        } catch (err) {
          console.error(`❌ Failed to send updated invoice:`, err.message);
        }
      }, 2000);
    }

    res.json({
      success: true,
      message: `Payment status updated to ${payment_status}${send_invoice ? ' and invoice sent' : ''}`,
      order: updatedOrder
    });

  } catch (error) {
    console.error('Admin update payment status error:', error);
    res.status(500).json({ message: 'Failed to update payment status', error: error.message });
  }
};

module.exports = {
  // User endpoints
  downloadInvoice,
  emailInvoice,
  whatsappInvoice,
  
  // Public endpoints
  getInvoicePublic,
  lookupInvoicePublic,
  verifyInvoicePublic,
  downloadInvoiceByToken,
  
  // Admin endpoints
  adminSearchInvoice,
  adminGetAllInvoices,
  adminDownloadInvoice,
  adminSendInvoice,
  adminGetInvoiceStats,
  adminUpdateCompanySettings,
  adminGetCompanySettings,
  adminUpdatePaymentStatus,
  
  // Internal helpers
  generateAndSaveInvoice,
  ensureOrderInvoiceReady
};

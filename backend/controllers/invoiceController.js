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

const getSiteUrl = () => {
  const fallback = process.env.NODE_ENV === 'production' ? 'https://www.shriramclothings.in' : 'http://localhost:5173';
  return (process.env.SITE_URL || process.env.FRONTEND_URL || fallback)
    .split(',')[0]
    .trim()
    .replace(/\/$/, '');
};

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
  if (!invoiceQrData || !row.invoice_token) {
    invoiceQrData = `${baseUrl}/invoice/${invoiceToken}`;
  }

  if (!row.invoice_number || !row.invoice_token || !row.invoice_qr_data) {
    const upd = await pool.query(
      `UPDATE src_orders
       SET invoice_number = COALESCE(invoice_number, $1),
           invoice_generated_at = COALESCE(invoice_generated_at, NOW()),
           invoice_token = COALESCE(invoice_token, $2),
           invoice_qr_data = COALESCE(invoice_qr_data, $3)
       WHERE id = $4
       RETURNING id, invoice_number, invoice_token, invoice_qr_data`,
      [invoiceNumber, invoiceToken, invoiceQrData, orderId]
    );
    return upd.rows[0];
  }

  return row;
};

// ══════════════════════════════════════════════════════════════════════════════
// Helper: Track Invoice Download
// ══════════════════════════════════════════════════════════════════════════════
const trackDownload = async (orderId, invoiceNumber, userId, downloadType, req) => {
  try {
    const ip = req.headers['cf-connecting-ip'] || 
               req.headers['x-forwarded-for']?.split(',')[0].trim() ||
               req.socket?.remoteAddress || '';
    const userAgent = req.headers['user-agent'] || '';

    await pool.query(
      `INSERT INTO src_invoice_downloads (order_id, invoice_number, downloaded_by, download_type, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orderId, invoiceNumber, userId, downloadType, ip.slice(0, 60), userAgent.slice(0, 500)]
    );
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
           'title', oi.title, 'size', oi.size, 'quantity', oi.quantity, 'price', oi.price, 'image_url', oi.image_url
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
    const company = await getCompanySettings();
    const baseUrl = getSiteUrl();
    const emailHtml = orderInvoiceEmail(fullOrder, company, baseUrl);

    // Send email with PDF attachment
    const sentOk = await sendMail(
      targetEmail,
      `Invoice ${invoiceNumber} - Your ${company.company_name} Order #${order.order_id}`,
      emailHtml,
      [{
        filename: `Invoice_${invoiceNumber}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf'
      }]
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
    const company = await getCompanySettings();

    const baseUrl = getSiteUrl();
    const invoiceUrl = `${baseUrl}/invoice/${order.invoice_token}`;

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
    await sendWhatsAppMessage(order.mobile, message);

    // Track download
    await trackDownload(orderId, order.invoice_number, req.user.id, 'whatsapp', req);

    res.json({ success: true, message: 'Invoice sent to WhatsApp successfully' });

  } catch (error) {
    console.error('WhatsApp invoice error:', error);
    res.status(500).json({ message: 'Failed to send invoice via WhatsApp', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 4. Get Invoice by Token (Public - for QR code access)
// ══════════════════════════════════════════════════════════════════════════════
const getInvoicePublic = async (req, res) => {
  try {
    const { token } = req.params;

    const invoice = await getInvoiceByToken(token);

    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    res.json({
      success: true,
      invoice: {
        invoice_number: invoice.invoice_number,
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
        tax_amount: invoice.tax_amount,
        coupon_code: invoice.coupon_code,
        delivery_charge: invoice.delivery_charge,
        free_delivery: invoice.free_delivery_applied,
        total: invoice.total,
        payment_method: invoice.payment_method,
        payment_status: invoice.payment_status,
        paytm_txn_id: invoice.paytm_txn_id,
        notes: invoice.notes
      }
    });

  } catch (error) {
    console.error('Get invoice public error:', error);
    res.status(500).json({ message: 'Failed to fetch invoice', error: error.message });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 5. Download Invoice by Token (Public PDF download)
// ══════════════════════════════════════════════════════════════════════════════
const downloadInvoiceByToken = async (req, res) => {
  try {
    const { token } = req.params;

    const invoice = await getInvoiceByToken(token);

    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    // Generate PDF
    const { doc, invoiceNumber } = await generateInvoicePDF(invoice.id);

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice_${invoiceNumber}.pdf"`);

    // Pipe PDF to response
    doc.pipe(res);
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
           'title', oi.title, 'size', oi.size, 'quantity', oi.quantity, 'price', oi.price, 'image_url', oi.image_url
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
      const company = await getCompanySettings();
      const baseUrl = getSiteUrl();
      const emailHtml = orderInvoiceEmail(order, company, baseUrl);

      const sentOk = await sendMail(
        targetEmail,
        `Invoice ${invoiceNumber} - Your ${company.company_name} Order #${order.order_id}`,
        emailHtml,
        [{
          filename: `Invoice_${invoiceNumber}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf'
        }]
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

      const whatsappService = require('../services/whatsappService');
      const company = await getCompanySettings();

      const baseUrl = getSiteUrl();
      const invoiceUrl = `${baseUrl}/invoice/${order.invoice_token}`;

      // Generate PDF first
      const { doc, invoiceNumber } = await generateInvoicePDF(orderId);

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      
      await new Promise((resolve, reject) => {
        doc.on('end', resolve);
        doc.on('error', reject);
        doc.end();
      });

      const pdfBuffer = Buffer.concat(chunks);

      // Send PDF directly via WhatsApp
      const instanceName = 'default'; // Use your default WhatsApp instance
      const instance = whatsappService.instances?.get(instanceName);
      
      if (!instance || instance.state !== 'connected') {
        return res.status(503).json({ 
          message: 'WhatsApp is not connected. Please contact administrator.' 
        });
      }

      const formattedPhone = whatsappService.formatPhoneNumber(targetPhone);
      const jid = `${formattedPhone}@s.whatsapp.net`;

      // Send message with PDF attachment
      const message = `🧾 *Invoice ${order.invoice_number}*

Dear ${order.full_name},

Your invoice is ready!

📦 Order ID: ${order.order_id}
💰 Total: ₹${Number(order.total).toLocaleString('en-IN')}

View Online: ${invoiceUrl}

${company.company_name}
${company.phone}`;

      await instance.socket.sendMessage(jid, {
        document: pdfBuffer,
        mimetype: 'application/pdf',
        fileName: `Invoice_${invoiceNumber}.pdf`,
        caption: message
      });

      await logAdminAction(req.user.id, order.invoice_number, orderId, 'send_whatsapp', { phone: targetPhone }, req);

      res.json({ success: true, message: 'Invoice PDF sent via WhatsApp successfully' });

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

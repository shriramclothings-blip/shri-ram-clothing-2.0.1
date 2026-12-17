/**
 * Automatic Invoice Delivery Service
 * Generates invoice PDF and sends it automatically via Email (with PDF attachment)
 * and WhatsApp (PDF document + invoice link) when an order is placed or paid.
 */

const { pool } = require('../config/db');
const { generateInvoicePDF, getCompanySettings } = require('./invoiceGenerator');
const { sendMail } = require('./mailService');
const { orderInvoiceEmail } = require('./emailTemplates');
const whatsappService = require('../services/whatsappService');

const getBaseUrl = () => {
  const fallback = process.env.NODE_ENV === 'production' ? 'https://www.shriramclothings.in' : 'http://localhost:5173';
  return (process.env.SITE_URL || process.env.FRONTEND_URL || fallback)
    .split(',')[0]
    .trim()
    .replace(/\/$/, '');
};

async function buildInvoicePdfBuffer(orderId) {
  const { doc, invoiceNumber } = await generateInvoicePDF(orderId);
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));

  await new Promise((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
    doc.end();
  });

  return { pdfBuffer: Buffer.concat(chunks), invoiceNumber };
}

/**
 * Send invoice automatically to customer via Email and WhatsApp
 * Called after successful order placement / payment
 */
async function sendInvoiceAutomatically(orderId, userId) {
  try {
    console.log(`📧 Auto-sending invoice for order ID: ${orderId}`);

    // Ensure invoice_number and invoice_token exist even if DB trigger didn't run yet
    const { ensureOrderInvoiceReady } = require('../controllers/invoiceController');
    const ready = await ensureOrderInvoiceReady(orderId);
    if (!ready || !ready.invoice_number) {
      return { success: false, error: 'Order not found or invoice number unavailable' };
    }

    // Load full order + items + user details
    const orderResult = await pool.query(`
      SELECT o.*,
        (SELECT json_agg(json_build_object(
          'title', oi.title,
          'size', oi.size,
          'quantity', oi.quantity,
          'price', oi.price,
          'image_url', oi.image_url
        ) ORDER BY oi.id) FROM src_order_items oi WHERE oi.order_id = o.id) AS items,
        u.name  AS user_name,
        u.email AS user_email
      FROM src_orders o
      LEFT JOIN src_users u ON u.id = o.user_id
      WHERE o.id = $1
    `, [orderId]);

    if (orderResult.rows.length === 0) {
      console.error(`Order ${orderId} not found for automatic invoice delivery`);
      return { success: false, error: 'Order not found' };
    }

    const order = orderResult.rows[0];
    const company = await getCompanySettings();
    const baseUrl = getBaseUrl();

    const results = {
      orderId,
      invoiceNumber: order.invoice_number,
      email:    { sent: false, error: null },
      whatsapp: { sent: false, queued: false, error: null },
    };

    // Generate PDF buffer once for both Email & WhatsApp
    let pdfBuffer = null;
    try {
      const generated = await buildInvoicePdfBuffer(orderId);
      pdfBuffer = generated.pdfBuffer;
    } catch (pdfErr) {
      console.error('Invoice PDF generation error:', pdfErr.message);
      return { success: false, error: `PDF generation failed: ${pdfErr.message}` };
    }

    // ══════════════════════════════════════════════════════════════════════
    // 1. Send via Email with PDF Attachment
    // ══════════════════════════════════════════════════════════════════════
    try {
      const targetEmail = order.email || order.user_email;

      if (targetEmail) {
        console.log(`📧 Sending invoice via email to: ${targetEmail}`);
        const emailSubject = `Invoice ${order.invoice_number} - Your ${company.company_name || 'Shri Ram Clothings'} Order #${order.order_id}`;
        const emailBody = orderInvoiceEmail(order, company, baseUrl);

        const mailOk = await sendMail(
          targetEmail,
          emailSubject,
          emailBody,
          [{
            filename: `Invoice_${order.invoice_number}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          }]
        );

        if (mailOk) {
          results.email.sent = true;
          console.log(`✅ Invoice email sent successfully to ${targetEmail}`);
          await pool.query(
            `INSERT INTO src_invoice_downloads (order_id, invoice_number, downloaded_by, download_type, ip_address)
             VALUES ($1, $2, $3, $4, $5)`,
            [orderId, order.invoice_number, userId || null, 'email', 'auto-delivery']
          ).catch(() => {});
        } else {
          results.email.error = 'Email provider rejected or skipped delivery';
          console.warn(`⚠️ Invoice email failed for ${targetEmail}`);
        }
      } else {
        console.log(`No email address found for order ${orderId}`);
        results.email.error = 'No email address';
      }
    } catch (emailError) {
      console.error('Email delivery error:', emailError);
      results.email.error = emailError.message;
    }

    // ══════════════════════════════════════════════════════════════════════
    // 2. Send via WhatsApp (PDF document + invoice link)
    // ══════════════════════════════════════════════════════════════════════
    try {
      if (order.mobile) {
        console.log(`📱 Sending invoice via WhatsApp to: ${order.mobile}`);
        const invoiceUrl = `${baseUrl}/invoice/${order.invoice_token}`;
        const payLabel = (order.payment_method || 'Online').toUpperCase();
        const whatsappMessage = `*Order Confirmed!*

Hi ${order.full_name || order.user_name || 'Customer'},

Thank you for your order at *${company.company_name || 'Shri Ram Clothings'}*!

*Order Details:*
Invoice: *${order.invoice_number}*
Order ID: ${order.order_id}
Date: ${new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
Amount: *Rs. ${Number(order.total || 0).toLocaleString('en-IN')}*
Payment: ${payLabel}

*Delivery Address:*
${[order.address, order.landmark, order.city, order.state ? `${order.state} - ${order.pincode || ''}` : order.pincode].filter(Boolean).join(', ')}

*View Your Invoice:*
${invoiceUrl}

*Need Help?*
Contact us: ${company.phone || '+91 79846 26447'}
Email: ${company.email || 'support@shriramclothings.in'}

_${company.company_name || 'Shri Ram Clothings'}_
${company.website || 'www.shriramclothings.in'}`;

        const activeInstanceName = whatsappService.getDefaultInstance() || process.env.WA_DEFAULT_INSTANCE || 'default';
        const instance = whatsappService.instances?.get(activeInstanceName);
        const docOptions = {
          document: pdfBuffer,
          mimetype: 'application/pdf',
          fileName: `Invoice_${order.invoice_number}.pdf`,
          caption: whatsappMessage,
        };

        if (instance && instance.state === 'connected') {
          await whatsappService.sendDocument(
            order.mobile,
            pdfBuffer,
            `Invoice_${order.invoice_number}.pdf`,
            whatsappMessage,
            {
              instanceName: activeInstanceName,
              mode: 'auto_fallback',
              recipientName: order.full_name || order.user_name || '',
              metadata: { orderId, invoiceNumber: order.invoice_number, source: 'auto_invoice_delivery' },
            }
          );
          results.whatsapp.sent = true;
          console.log(`✅ Invoice PDF + message sent via WhatsApp (${activeInstanceName}) to ${order.mobile}`);
          await pool.query(
            `INSERT INTO src_invoice_downloads (order_id, invoice_number, downloaded_by, download_type, ip_address)
             VALUES ($1, $2, $3, $4, $5)`,
            [orderId, order.invoice_number, userId || null, 'whatsapp', 'auto-delivery']
          ).catch(() => {});
        } else {
          whatsappService.queueDirectMessage(order.mobile, whatsappMessage, docOptions, activeInstanceName, {
            orderId,
            invoiceNumber: order.invoice_number,
          });
          results.whatsapp.queued = true;
          results.whatsapp.error = 'WhatsApp connecting — queued for automatic PDF delivery';
          console.log(`⏳ WhatsApp not connected yet — queued invoice PDF for ${order.mobile}`);
        }
      } else {
        console.log(`No mobile number found for order ${orderId}`);
        results.whatsapp.error = 'No mobile number';
      }
    } catch (whatsappError) {
      console.error('WhatsApp delivery error:', whatsappError);
      results.whatsapp.error = whatsappError.message;
    }

    console.log(`✅ Automatic invoice delivery completed for order ${orderId}:`, results);
    return { success: true, results };
  } catch (error) {
    console.error('Automatic invoice delivery error:', error);
    return { success: false, error: error.message };
  }
}

module.exports = {
  sendInvoiceAutomatically,
};

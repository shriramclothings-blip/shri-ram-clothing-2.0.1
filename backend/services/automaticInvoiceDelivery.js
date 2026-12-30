/**
 * Automatic Invoice Delivery Service
 * Generates invoice PDF and sends it automatically via Email (with PDF attachment)
 * and WhatsApp (PDF document + invoice link) when an order is placed or paid.
 *
 * Multi-tenant aware:
 *  - Shri Ram Clothings (business_id = 1) keeps its existing template & PDF layout unchanged.
 *  - Every other tenant (e.g. Shiv Novelty NX, business_id = 3) uses tenantDocumentService
 *    + its own brand name, tagline, phone, email, website, colors, and verification URL.
 */

const { pool } = require('../config/db');
const { generateInvoicePDF, getCompanySettings } = require('./invoiceGenerator');
const { sendMail } = require('./mailService');
const { orderInvoiceEmail } = require('./emailTemplates');
const whatsappService = require('../services/whatsappService');
const { getPublicSiteUrl, resolvePublicInvoiceUrl } = require('../utils/publicUrls');
const { getBrandByBusinessId, runWithTenantBrand } = require('./tenantBrandContext');
const { issueOrderDocument, renderDocumentPdfBuffer } = require('./tenantDocumentService');

const getBaseUrl = () => getPublicSiteUrl();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildTenantInvoiceEmailHtml({ brand, order, invoiceNumber, verifyUrl }) {
  const accent = brand.primaryColor || '#0F2142';
  const secondary = brand.accentColor || '#9D174D';
  const customerName = escapeHtml(order.full_name || order.user_name || 'Customer');
  const payMethod = escapeHtml((order.payment_method || 'Online').toUpperCase());
  const orderDate = new Date(order.created_at || Date.now()).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const addrLine = escapeHtml(
    [order.address, order.landmark, order.city, order.state ? `${order.state} - ${order.pincode || ''}` : order.pincode]
      .filter(Boolean)
      .join(', ')
  );
  const logoHtml = brand.logoUrl
    ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.shortName)}" style="height:44px;width:auto;max-width:200px;display:block;margin-bottom:8px;" />`
    : `<div style="font-size:20px;font-weight:800;letter-spacing:0.08em;color:#ffffff;">${escapeHtml(brand.name)}</div>`;

  const itemsRows = (Array.isArray(order.items) ? order.items : [])
    .map((it) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">
          ${escapeHtml(it.title || 'Product')}
          ${[it.color, it.size].filter(Boolean).length ? `<div style="font-size:11px;color:#64748b;">${escapeHtml([it.color, it.size].filter(Boolean).join(' · '))}</div>` : ''}
        </td>
        <td style="padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#475569;text-align:center;">${Number(it.quantity || 1)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;text-align:right;font-weight:600;">₹${(Number(it.price || 0) * Number(it.quantity || 1)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>`)
    .join('');

  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f8fafc;padding:24px 12px;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        <div style="background:${escapeHtml(accent)};padding:24px 28px;border-bottom:4px solid ${escapeHtml(secondary)};">
          ${logoHtml}
          <div style="font-size:12px;color:#cbd5e1;margin-top:4px;letter-spacing:0.04em;">${escapeHtml(brand.tagline)}</div>
        </div>
        <div style="padding:28px;color:#1e293b;">
          <p style="margin:0 0 12px;font-size:15px;">Hi <strong>${customerName}</strong>,</p>
          <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.6;">
            Thank you for shopping with <strong>${escapeHtml(brand.name)}</strong>! Your order has been confirmed and your invoice PDF is attached to this email.
          </p>
          <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:20px;">
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#64748b;">Invoice Number</td>
              <td style="padding:10px 14px;font-size:13px;color:#0f172a;text-align:right;font-weight:700;">${escapeHtml(invoiceNumber)}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Order ID</td>
              <td style="padding:10px 14px;font-size:13px;color:#0f172a;text-align:right;font-weight:600;border-top:1px solid #e2e8f0;">#${escapeHtml(order.order_id)}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Order Date</td>
              <td style="padding:10px 14px;font-size:13px;color:#0f172a;text-align:right;border-top:1px solid #e2e8f0;">${escapeHtml(orderDate)}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Payment Method</td>
              <td style="padding:10px 14px;font-size:13px;color:#0f172a;text-align:right;border-top:1px solid #e2e8f0;">${payMethod}</td>
            </tr>
            <tr>
              <td style="padding:12px 14px;font-size:13px;color:#0f172a;font-weight:700;border-top:1px solid #cbd5e1;">Grand Total</td>
              <td style="padding:12px 14px;font-size:15px;color:${escapeHtml(accent)};text-align:right;font-weight:800;border-top:1px solid #cbd5e1;">₹${Number(order.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          </table>
          ${itemsRows ? `
            <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
              <thead>
                <tr>
                  <th style="text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;padding-bottom:6px;border-bottom:2px solid #e2e8f0;">Item</th>
                  <th style="text-align:center;font-size:11px;text-transform:uppercase;color:#64748b;padding-bottom:6px;border-bottom:2px solid #e2e8f0;">Qty</th>
                  <th style="text-align:right;font-size:11px;text-transform:uppercase;color:#64748b;padding-bottom:6px;border-bottom:2px solid #e2e8f0;">Amount</th>
                </tr>
              </thead>
              <tbody>${itemsRows}</tbody>
            </table>` : ''}
          ${addrLine ? `<p style="margin:0 0 18px;font-size:12px;color:#475569;"><strong>Delivery Address:</strong> ${addrLine}</p>` : ''}
          ${verifyUrl ? `
            <div style="text-align:center;margin:24px 0;">
              <a href="${escapeHtml(verifyUrl)}" style="display:inline-block;background:${escapeHtml(accent)};color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:6px;">View / Verify Invoice</a>
            </div>` : ''}
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px;" />
          <p style="margin:0;font-size:12px;color:#64748b;line-height:1.6;">
            Need help? Call <strong>${escapeHtml(brand.phone)}</strong> or email <a href="mailto:${escapeHtml(brand.email)}" style="color:${escapeHtml(accent)};text-decoration:none;">${escapeHtml(brand.email)}</a><br />
            Website: <a href="${escapeHtml(brand.website)}" style="color:${escapeHtml(accent)};text-decoration:none;">${escapeHtml(brand.siteHost)}</a>
          </p>
          <p style="margin:10px 0 0;font-size:10px;color:#94a3b8;">
            &copy; ${new Date().getFullYear()} ${escapeHtml(brand.name)}. All Rights Reserved.<br />
            Technology Partner, Operations &amp; Platform Managed by Dinesh Global Enterprises Pvt. Ltd.
          </p>
        </div>
      </div>
    </div>`;
}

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

    // Load full order + items + user details first so we know its tenant
    const orderResult = await pool.query(`
      SELECT o.*,
        (SELECT json_agg(json_build_object(
          'title', oi.title,
          'size', oi.size,
          'color', oi.color,
          'sku', oi.sku,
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
    const bizId = Number(order.business_id || 1);
    const brand = await getBrandByBusinessId(bizId);

    let invoiceNumber = order.invoice_number;
    let invoiceUrl = null;
    let pdfBuffer = null;
    let emailSubject = '';
    let emailBody = '';
    let company = null;

    if (!brand.isPrimary) {
      // Non-primary tenant (e.g. Shiv Novelty NX) — strictly tenant-isolated invoice & branding
      try {
        const issued = await issueOrderDocument({
          businessId: bizId,
          orderIdOrRef: order.id,
          docType: 'invoice',
          siteBaseUrl: brand.website,
        });
        const doc = issued.document;
        invoiceNumber = doc.doc_number;
        invoiceUrl = doc.qr_url || `${brand.website}/verify-invoice/${doc.verify_token || ''}`;
        pdfBuffer = await renderDocumentPdfBuffer(doc);
      } catch (pdfErr) {
        console.error('[auto-invoice] Tenant PDF generation error:', pdfErr.message);
        return { success: false, error: `PDF generation failed: ${pdfErr.message}` };
      }

      company = {
        company_name: brand.name,
        phone: brand.phone,
        email: brand.email,
        website: brand.siteHost,
      };
      emailSubject = `Invoice ${invoiceNumber} - Your ${brand.name} Order #${order.order_id}`;
      emailBody = buildTenantInvoiceEmailHtml({ brand, order, invoiceNumber, verifyUrl: invoiceUrl });
    } else {
      // Primary tenant (Shri Ram Clothings) — exact existing pipeline unchanged
      const { ensureOrderInvoiceReady } = require('../controllers/invoiceController');
      const ready = await ensureOrderInvoiceReady(orderId);
      if (!ready || !ready.invoice_number) {
        return { success: false, error: 'Order not found or invoice number unavailable' };
      }
      order.invoice_number = ready.invoice_number;
      order.invoice_token = ready.invoice_token || order.invoice_token;
      invoiceNumber = order.invoice_number;

      company = await getCompanySettings();
      const baseUrl = getBaseUrl();
      invoiceUrl = resolvePublicInvoiceUrl(order);

      try {
        const generated = await buildInvoicePdfBuffer(orderId);
        pdfBuffer = generated.pdfBuffer;
      } catch (pdfErr) {
        console.error('Invoice PDF generation error:', pdfErr.message);
        return { success: false, error: `PDF generation failed: ${pdfErr.message}` };
      }

      emailSubject = `Invoice ${invoiceNumber} - Your ${company.company_name || 'Shri Ram Clothings'} Order #${order.order_id}`;
      emailBody = orderInvoiceEmail(order, company, baseUrl);
    }

    const safeFileNo = String(invoiceNumber || order.order_id).replace(/[^A-Za-z0-9_-]/g, '_');
    const results = {
      orderId,
      invoiceNumber,
      email:    { sent: false, error: null },
      whatsapp: { sent: false, queued: false, error: null },
    };

    // ══════════════════════════════════════════════════════════════════════
    // 1. Send via Email with PDF Attachment
    // ══════════════════════════════════════════════════════════════════════
    try {
      const targetEmail = order.email || order.user_email;

      if (targetEmail) {
        console.log(`📧 Sending invoice via email to: ${targetEmail} (${brand.name})`);
        const mailOk = await sendMail(
          targetEmail,
          emailSubject,
          emailBody,
          [{
            filename: `Invoice_${safeFileNo}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          }],
          { brand }
        );

        if (mailOk) {
          results.email.sent = true;
          console.log(`✅ Invoice email sent successfully to ${targetEmail}`);
          await pool.query(
            `INSERT INTO src_invoice_downloads (order_id, invoice_number, downloaded_by, download_type, ip_address)
             VALUES ($1, $2, $3, $4, $5)`,
            [orderId, invoiceNumber, userId || null, 'email', 'auto-delivery']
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
        console.log(`📱 Sending invoice via WhatsApp to: ${order.mobile} (${brand.name})`);
        const payLabel = (order.payment_method || 'Online').toUpperCase();
        const whatsappMessage = `*Order Confirmed!*

Hi ${order.full_name || order.user_name || 'Customer'},

Thank you for your order at *${company.company_name || brand.name}*!

*Order Details:*
Invoice: *${invoiceNumber}*
Order ID: ${order.order_id}
Date: ${new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
Amount: *Rs. ${Number(order.total || 0).toLocaleString('en-IN')}*
Payment: ${payLabel}

*Delivery Address:*
${[order.address, order.landmark, order.city, order.state ? `${order.state} - ${order.pincode || ''}` : order.pincode].filter(Boolean).join(', ')}

*View Your Invoice:*
${invoiceUrl}

*Need Help?*
Contact us: ${company.phone || brand.phone}
Email: ${company.email || brand.email}

_${company.company_name || brand.name}_
${company.website || brand.siteHost}`;

        const activeInstanceName = whatsappService.getDefaultInstance() || process.env.WA_DEFAULT_INSTANCE || 'default';
        const instance = whatsappService.instances?.get(activeInstanceName);
        const docOptions = {
          document: pdfBuffer,
          mimetype: 'application/pdf',
          fileName: `Invoice_${safeFileNo}.pdf`,
          caption: whatsappMessage,
          brand,
        };

        if (instance && instance.state === 'connected') {
          await runWithTenantBrand(brand, () =>
            whatsappService.sendDocument(
              order.mobile,
              pdfBuffer,
              `Invoice_${safeFileNo}.pdf`,
              whatsappMessage,
              {
                instanceName: activeInstanceName,
                mode: 'auto_fallback',
                recipientName: order.full_name || order.user_name || '',
                metadata: { orderId, invoiceNumber, businessId: bizId, source: 'auto_invoice_delivery' },
                brand,
              }
            )
          );
          results.whatsapp.sent = true;
          console.log(`✅ Invoice PDF + message sent via WhatsApp (${activeInstanceName}) to ${order.mobile}`);
          await pool.query(
            `INSERT INTO src_invoice_downloads (order_id, invoice_number, downloaded_by, download_type, ip_address)
             VALUES ($1, $2, $3, $4, $5)`,
            [orderId, invoiceNumber, userId || null, 'whatsapp', 'auto-delivery']
          ).catch(() => {});
        } else {
          whatsappService.queueDirectMessage(order.mobile, whatsappMessage, docOptions, activeInstanceName, {
            orderId,
            invoiceNumber,
            businessId: bizId,
            brand,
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
  buildTenantInvoiceEmailHtml,
};

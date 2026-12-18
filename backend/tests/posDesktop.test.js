/**
 * End-to-End Integration Test Suite: Shri Ram Clothings Unified Desktop POS API
 * Tests against running central backend & PostgreSQL database cleanly,
 * then rolls back/cleans synthetic test records while leaving real business data intact.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const BASE = `http://localhost:${process.env.PORT || 5000}/api`;

async function req(method, path, { token, body, expectJson = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!expectJson) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer: buf, headers: res.headers };
  }
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

(async () => {
  const createdOrderIds = [];
  const createdCustomerIds = [];
  let token = null;
  let adminUser = null;
  let targetProduct = null;
  let targetVariant = null;
  let siblingVariant = null;
  let originalStock = 0;

  try {
    console.log('1. Fetching active super_admin user for test token...');
    const uRes = await pool.query(
      `SELECT id, name, email, role, business_id FROM src_users WHERE role IN ('super_admin','admin') AND is_banned=FALSE LIMIT 1`
    );
    assert(uRes.rows.length > 0, 'No admin user found in src_users');
    adminUser = uRes.rows[0];
    token = jwt.sign({ id: adminUser.id, role: adminUser.role }, process.env.JWT_SECRET, { expiresIn: '2h' });
    console.log(`   Authenticated as ${adminUser.email} (${adminUser.role})`);

    console.log('2. Testing GET /api/pos/dashboard & /api/pos/catalog...');
    const dash = await req('GET', '/pos/dashboard?range=today', { token });
    assert.strictEqual(dash.status, 200, `Dashboard failed: ${JSON.stringify(dash.data)}`);
    assert(dash.data.sales_overview && dash.data.payment_overview && dash.data.inventory_overview);

    const cat = await req('GET', '/pos/catalog', { token });
    assert.strictEqual(cat.status, 200);
    assert(Array.isArray(cat.data.products) && cat.data.products.length > 0, 'Catalog must contain real central products');

    targetProduct = cat.data.products.find(
      (p) => Array.isArray(p.variants) && p.variants.filter((v) => Number(v.stock) >= 3).length >= 1
    );
    assert(targetProduct, 'Need a product with at least 3 stock on one variant for safe billing & oversell tests');
    targetVariant = targetProduct.variants.find((v) => Number(v.stock) >= 3);
    siblingVariant = targetProduct.variants.find((v) => v.id !== targetVariant.id);
    originalStock = Number(targetVariant.stock);
    console.log(`   Using product "${targetProduct.title}" variant #${targetVariant.id} (Size ${targetVariant.size}, Stock=${originalStock})`);

    if (targetVariant.sku || targetProduct.sku) {
      const code = targetVariant.sku || targetProduct.sku;
      console.log(`3. Testing barcode/SKU lookup GET /api/pos/lookup/${code}...`);
      const lkp = await req('GET', `/pos/lookup/${encodeURIComponent(code)}`, { token });
      assert.strictEqual(lkp.status, 200);
      assert(lkp.data.product, 'Lookup must return product');
      assert(Number(lkp.data.variant?.variant_price) > 0, 'Lookup variant must return non-zero variant_price');
      assert(Number(lkp.data.product?.selling_price) > 0 && Number(lkp.data.product?.price) > 0, 'Lookup product must return selling_price and price');
    }

    console.log('4. Testing UPI unconfirmed guard (must reject without UTR/confirmation)...');
    const badUpi = await req('POST', '/pos/checkout', {
      token,
      body: {
        items: [{ product_id: targetProduct.id, variant_id: targetVariant.id, qty: 1 }],
        payment_method: 'upi',
        upi_confirmed: false,
      },
    });
    assert.strictEqual(badUpi.status, 400, 'Unconfirmed UPI must be rejected with 400');

    console.log('5. Testing oversell guard (must reject qty > stock)...');
    const oversell = await req('POST', '/pos/checkout', {
      token,
      body: {
        items: [{ product_id: targetProduct.id, variant_id: targetVariant.id, qty: originalStock + 50 }],
        payment_method: 'cash',
      },
    });
    assert(oversell.status >= 400 && oversell.status < 500, 'Oversell must be rejected cleanly');

    console.log('6. Testing POS customer creation visible across central DB...');
    const custPhone = `9899${Math.floor(100000 + Math.random() * 899999)}`;
    const custRes = await req('POST', '/pos/customers', {
      token,
      body: { name: 'POS Integration Test Customer', phone: custPhone, email: 'pos-test@shriramclothings.in' },
    });
    assert(custRes.status === 200 || custRes.status === 201, `Create customer failed: ${custRes.status}`);
    const cust = custRes.data.customer;
    createdCustomerIds.push(cust.id);

    console.log('7. Testing POST /api/pos/checkout (split Cash + UPI confirmed, exact variant deduction, idempotency)...');
    const idemKey = `test-idem-${Date.now()}`;
    const unitPrice = Number(targetVariant.variant_price || targetProduct.discount_price || targetProduct.price);
    const salePayload = {
      idempotency_key: idemKey,
      items: [{ product_id: targetProduct.id, variant_id: targetVariant.id, qty: 1, unit_price: unitPrice }],
      customer: { id: cust.id, name: cust.name, phone: cust.phone, email: cust.email },
      payment_method: 'split',
      tax_rate: 18, // Must be ignored by non-GST backend (tax_amount always 0)
      upi_confirmed: true,
      split_payments: [
        { method: 'cash', amount: Math.floor(unitPrice / 2), reference: 'CASH' },
        { method: 'upi', amount: Number((unitPrice - Math.floor(unitPrice / 2)).toFixed(2)), reference: 'UTR999888777' },
      ],
      expected_total: unitPrice,
      send_email: false,
      send_whatsapp: false,
    };

    const saleRes = await req('POST', '/pos/checkout', { token, body: salePayload });
    assert.strictEqual(saleRes.status, 201, `Checkout failed: ${JSON.stringify(saleRes.data)}`);
    const orderId = saleRes.data.order.order_id;
    createdOrderIds.push({ orderId, orderDbId: saleRes.data.order.id, saleId: saleRes.data.sale.id });
    assert.strictEqual(saleRes.data.order.sales_channel, 'POS');
    assert.strictEqual(Number(saleRes.data.sale.tax_amount), 0, 'POS sale tax_amount must always be strictly 0');
    assert.strictEqual(Number(saleRes.data.order.tax_amount), 0, 'POS order tax_amount must always be strictly 0');
    assert(Number(saleRes.data.items?.[0]?.price) > 0, 'Checkout items must include non-zero price');
    assert(Number(saleRes.data.items?.[0]?.unit_price) > 0, 'Checkout items must include non-zero unit_price');
    assert(Number(saleRes.data.items?.[0]?.line_total) > 0, 'Checkout items must include non-zero line_total');

    const { orderInvoiceEmail } = require('../services/emailTemplates');
    const renderedEmailHtml = orderInvoiceEmail({ ...saleRes.data.order, items: saleRes.data.items }, { company_name: 'Shri Ram Clothings' });
    const formattedUnit = Number(saleRes.data.items[0].unit_price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    assert(renderedEmailHtml.includes(`Rs. ${formattedUnit}`), `Email HTML must display item unit price Rs. ${formattedUnit}, not Rs. 0.00`);
    assert(!renderedEmailHtml.includes('>Rs. 0.00<'), 'Email HTML must never show Rs. 0.00 for priced line items');
    assert(saleRes.data.order.counter_name && saleRes.data.order.billing_counter_address, 'POS order must preserve store/counter name and billing address');
    assert(renderedEmailHtml.includes('Billing Counter') && renderedEmailHtml.includes(saleRes.data.order.billing_counter_address), 'Customer email must show Billing Counter and Counter Billing Address');
    assert(!renderedEmailHtml.includes('In-Store Purchase (POS Counter), Surat'), 'Customer email must never fall back to legacy Surat placeholder address');

    // Verify exact variant stock decreased by 1, sibling unchanged
    const postVarRes = await pool.query('SELECT stock FROM src_product_variants WHERE id=$1', [targetVariant.id]);
    assert.strictEqual(Number(postVarRes.rows[0].stock), originalStock - 1, 'Sold variant stock must decrease by 1');
    if (siblingVariant) {
      const sibRes = await pool.query('SELECT stock FROM src_product_variants WHERE id=$1', [siblingVariant.id]);
      assert.strictEqual(Number(sibRes.rows[0].stock), Number(siblingVariant.stock), 'Sibling size stock must remain unchanged');
    }

    // Verify idempotency replay does not double-deduct stock
    const replayRes = await req('POST', '/pos/checkout', { token, body: salePayload });
    assert.strictEqual(replayRes.data.duplicate, true, 'Duplicate idempotency_key must return duplicate=true');
    const afterReplayRes = await pool.query('SELECT stock FROM src_product_variants WHERE id=$1', [targetVariant.id]);
    assert.strictEqual(Number(afterReplayRes.rows[0].stock), originalStock - 1, 'Duplicate replay must not deduct stock twice');

    console.log('8. Verifying POS order appears in Admin Orders filter & PDF invoice streams cleanly...');
    const adminOrders = await req('GET', `/admin/orders?channel=POS&search=${encodeURIComponent(orderId)}`, { token });
    assert.strictEqual(adminOrders.status, 200);
    assert(adminOrders.data.orders.some((o) => o.order_id === orderId && o.sales_channel === 'POS'), 'POS order must appear in Admin Orders');

    const pdfRes = await req('GET', `/pos/invoices/${encodeURIComponent(orderId)}/pdf`, { token, expectJson: false });
    assert.strictEqual(pdfRes.status, 200);
    assert.strictEqual(pdfRes.buffer.slice(0, 4).toString(), '%PDF', 'Invoice endpoint must stream valid PDF bytes');

    console.log('8b. Testing /my-billing public lookup, verify, and PDF download sync for POS order...');
    const lookupOrder = await req('GET', `/invoices/public/lookup?q=${encodeURIComponent(orderId)}`);
    assert.strictEqual(lookupOrder.status, 200, `Public lookup by orderId failed: ${JSON.stringify(lookupOrder.data)}`);
    const pubInv = lookupOrder.data.invoice || lookupOrder.data;
    assert(pubInv && Array.isArray(pubInv.items) && pubInv.items.length > 0, 'Public invoice lookup must include line items');
    assert(!Number.isNaN(Number(pubInv.items[0].unit_price ?? pubInv.items[0].price)), 'Line item price must be numeric');

    const resolvedBillNo = saleRes.data.sale?.bill_no || pubInv.bill_no;
    if (resolvedBillNo) {
      const lookupBill = await req('GET', `/invoices/public/lookup?q=${encodeURIComponent(resolvedBillNo)}`);
      assert.strictEqual(lookupBill.status, 200, `Public lookup by bill_no (${resolvedBillNo}) failed`);
    }

    const resolvedInvoiceNo = pubInv.invoice_number || orderId;
    if (pubInv.invoice_number) {
      const lookupInv = await req('GET', `/invoices/public/lookup?q=${encodeURIComponent(pubInv.invoice_number)}`);
      assert.strictEqual(lookupInv.status, 200, `Public lookup by invoice_number (${pubInv.invoice_number}) failed`);
    }

    const verifyRes = await req('POST', '/invoices/verify', {
      body: { token: pubInv.verification_token || resolvedInvoiceNo, query: orderId },
    });
    assert.strictEqual(verifyRes.status, 200, `Public invoice verify failed: ${JSON.stringify(verifyRes.data)}`);

    const pubPdfRes = await req('GET', `/invoices/public/${encodeURIComponent(pubInv.verification_token || resolvedInvoiceNo)}/download`, { expectJson: false });
    assert.strictEqual(pubPdfRes.status, 200, 'Public invoice PDF download must return 200');
    assert.strictEqual(pubPdfRes.buffer.slice(0, 4).toString(), '%PDF', 'Public invoice PDF endpoint must stream valid PDF bytes');

    console.log('8c. Testing Dual-Mode POS WhatsApp status, preferences, diagnostic & PDF endpoint...');
    const waNotif = require('../utils/whatsappNotifications');
    assert.strictEqual(typeof waNotif.sendWhatsAppMessage, 'function', 'whatsappNotifications.sendWhatsAppMessage must exist');
    assert.strictEqual(typeof waNotif.sendWhatsAppDocument, 'function', 'whatsappNotifications.sendWhatsAppDocument must exist');

    const diagRes = await req('GET', '/diagnostic/whatsapp-status');
    assert.strictEqual(diagRes.status, 200, 'WhatsApp diagnostic endpoint failed');
    assert.strictEqual(diagRes.data?.checks?.baileysInstalled?.status, 'OK');
    assert.strictEqual(diagRes.data?.checks?.nodeCrypto?.status, 'OK');
    assert.strictEqual(diagRes.data?.checks?.whatsappService?.loaded, true, 'whatsappService must be loaded');
    assert.strictEqual(diagRes.data?.checks?.whatsappService?.sendDocumentAvailable, true, 'whatsappService.sendDocument must exist');

    const posWaStatus = await req('GET', '/pos/whatsapp/status', { token });
    assert.strictEqual(posWaStatus.status, 200, `GET /pos/whatsapp/status failed: ${JSON.stringify(posWaStatus.data)}`);
    assert(posWaStatus.data.device_whatsapp && posWaStatus.data.system_whatsapp, 'Dual-mode POS WhatsApp status must expose device & system');

    const prefRes = await req('PUT', '/pos/whatsapp/preferences', {
      token,
      body: { wa_mode: 'auto_fallback', wa_auto_send_invoice: false },
    });
    assert.strictEqual(prefRes.status, 200, 'PUT /pos/whatsapp/preferences failed');
    assert.strictEqual(prefRes.data.preferences.wa_mode, 'auto_fallback');

    const waSendRes = await req('POST', `/pos/invoices/${encodeURIComponent(orderId)}/whatsapp`, {
      token,
      body: { phone: '9876543210', whatsapp_mode: 'auto_fallback' },
    });
    assert(
      waSendRes.status === 200 || waSendRes.status === 400 || waSendRes.status === 503,
      `Expected 200, 400, or 503 (never 500 TypeError), got ${waSendRes.status}: ${JSON.stringify(waSendRes.data)}`
    );
    assert(waSendRes.data.wa_me_url && waSendRes.data.wa_me_url.startsWith('https://wa.me/'), 'WhatsApp invoice response must include wa_me_url fallback');

    const waPayloadRes = await req('GET', `/pos/invoices/${encodeURIComponent(orderId)}/whatsapp-payload?phone=9876543210`, { token });
    assert.strictEqual(waPayloadRes.status, 200, 'GET /pos/invoices/:orderId/whatsapp-payload failed');
    assert(waPayloadRes.data.pdf_base64 && waPayloadRes.data.pdf_base64.length > 100, 'Local POS WA payload must include PDF base64');
    assert(waPayloadRes.data.wa_me_url && waPayloadRes.data.wa_me_url.startsWith('https://wa.me/'), 'Local POS WA payload must include wa_me_url');
    assert(!/localhost|127\.0\.0\.1/i.test(waPayloadRes.data.caption || ''), `Invoice WhatsApp caption must never contain localhost: ${waPayloadRes.data.caption}`);
    assert(waPayloadRes.data.caption.includes('https://shriramclothings.in/'), 'Invoice WhatsApp link must point to live online domain');

    const waLogRecRes = await req('POST', '/pos/whatsapp/logs/record', {
      token,
      body: {
        message_type: 'pos_connectivity_test',
        recipient_phone: '919876543210',
        message_content: 'Smoke test log record',
        status: 'sent',
      },
    });
    assert.strictEqual(waLogRecRes.status, 200, 'POST /pos/whatsapp/logs/record failed');

    console.log('8d. Testing Unique 6-char Alphanumeric Product ID & Product Photo Link Previews...');
    assert(
      targetProduct.product_code &&
        /^[A-Z0-9]{6}$/.test(targetProduct.product_code) &&
        /[A-Z]/.test(targetProduct.product_code) &&
        /[0-9]/.test(targetProduct.product_code),
      `Product must have unique 6-char alphanumeric product_code (got "${targetProduct.product_code}")`
    );
    for (const prod of cat.data.products) {
      assert(
        prod.product_code && /^[A-Z0-9]{6}$/.test(prod.product_code),
        `Catalog product #${prod.id} (${prod.title}) missing valid 6-char product_code (got "${prod.product_code}")`
      );
    }

    const byCodeRes = await req('GET', `/products/${encodeURIComponent(targetProduct.product_code)}`);
    assert.strictEqual(byCodeRes.status, 200, `GET /api/products/${targetProduct.product_code} failed`);
    assert.strictEqual(Number(byCodeRes.data.id), Number(targetProduct.id), '6-char product_code must resolve to matching product id');
    assert.strictEqual(byCodeRes.data.product_code, targetProduct.product_code);

    const posCodeLookup = await req('GET', `/pos/lookup/${encodeURIComponent(targetProduct.product_code)}`, { token });
    assert.strictEqual(posCodeLookup.status, 200, 'POS lookup by 6-char product_code must succeed');
    assert.strictEqual(Number(posCodeLookup.data.product?.id), Number(targetProduct.id));

    const serverOrigin = `http://localhost:${process.env.PORT || 5000}`;
    const ogHtmlRes = await fetch(`${serverOrigin}/og/product/${encodeURIComponent(targetProduct.product_code)}`);
    assert.strictEqual(ogHtmlRes.status, 200, `GET /og/product/${targetProduct.product_code} failed`);
    const ogCt = ogHtmlRes.headers.get('content-type') || '';
    assert(ogCt.includes('text/html'), `OG endpoint must return text/html for crawlers (got ${ogCt})`);
    const ogHtml = await ogHtmlRes.text();
    assert(ogHtml.includes('<meta property="og:image"'), 'OG preview HTML must include og:image meta tag');
    assert(ogHtml.includes('<meta property="og:image:secure_url"'), 'OG preview HTML must include og:image:secure_url');
    assert(ogHtml.includes('"@type":"Product"'), 'OG preview HTML must include JSON-LD Product structured data');
    if (targetProduct.primary_image || (Array.isArray(targetProduct.images) && targetProduct.images[0])) {
      assert(!ogHtml.includes('/og-image.jpg'), 'Product share OG preview must attach actual product image instead of website logo');
    }

    const ogJsonRes = await fetch(`${serverOrigin}/og/product/${encodeURIComponent(targetProduct.id)}?format=json`);
    assert.strictEqual(ogJsonRes.status, 200, 'GET /og/product/:id?format=json failed');
    const ogJson = await ogJsonRes.json();
    assert.strictEqual(ogJson.product_code, targetProduct.product_code, 'OG JSON metadata must include 6-char product_code');

    const erpInvRes = await req('GET', '/erp/inventory/items', { token });
    assert.strictEqual(erpInvRes.status, 200, 'GET /api/erp/inventory/items failed');
    const invItems = Array.isArray(erpInvRes.data?.items) ? erpInvRes.data.items : Array.isArray(erpInvRes.data) ? erpInvRes.data : [];
    for (const item of invItems) {
      if (item.product_id) {
        assert(
          item.product_code && /^[A-Z0-9]{6}$/.test(item.product_code),
          `Inventory item #${item.id} linked to product #${item.product_id} must expose 6-char product_code (got "${item.product_code}")`
        );
      }
    }

    console.log('9. Testing controlled Return & automatic Saleable Variant Restock...');
    const lookupRet = await req('GET', `/pos/returns/lookup?q=${encodeURIComponent(orderId)}`, { token });
    assert.strictEqual(lookupRet.status, 200);
    const retItem = lookupRet.data.items[0];
    const retRes = await req('POST', '/pos/returns', {
      token,
      body: {
        order_id: orderId,
        items: [{
          order_item_id: retItem.id,
          product_id: retItem.product_id,
          variant_id: retItem.variant_id,
          title: retItem.title,
          size: retItem.size,
          qty: 1,
          unit_price: Number(retItem.price),
          condition: 'saleable',
        }],
        reason: 'Automated size exchange test',
        refund_method: 'cash',
      },
    });
    assert.strictEqual(retRes.status, 200);
    const afterReturnRes = await pool.query('SELECT stock FROM src_product_variants WHERE id=$1', [targetVariant.id]);
    assert.strictEqual(Number(afterReturnRes.rows[0].stock), originalStock, 'Saleable return must restock exact variant');

    console.log('10. Testing Offline Batch Sync + Conflict Detection...');
    const conflictBatch = await req('POST', '/pos/sync/batch', {
      token,
      body: {
        transactions: [
          {
            idempotency_key: idemKey,
            items: [{ product_id: targetProduct.id, variant_id: targetVariant.id, qty: 1 }],
            payment_method: 'cash',
          },
          {
            idempotency_key: `conflict-${Date.now()}`,
            items: [{ product_id: targetProduct.id, variant_id: targetVariant.id, qty: originalStock + 99 }],
            payment_method: 'cash',
          },
        ],
      },
    });
    assert.strictEqual(conflictBatch.status, 200);
    assert.strictEqual(conflictBatch.data.results[0].status, 'duplicate');
    assert.strictEqual(conflictBatch.data.results[1].status, 'conflict');

    console.log('11. Testing Unified Reports & CSV Export...');
    const rep = await req('GET', '/pos/reports?range=30d', { token });
    assert.strictEqual(rep.status, 200);
    assert(rep.data.summary && Array.isArray(rep.data.by_category));

    const csv = await req('GET', '/pos/reports/export?range=30d&format=csv', { token, expectJson: false });
    assert.strictEqual(csv.status, 200);
    assert(csv.buffer.toString().includes('Order ID,Invoice Number,Sales Channel'));

    console.log('\n✅ ALL 11 POS DESKTOP + CENTRAL INTEGRATION TESTS PASSED!');
  } finally {
    // Cleanup synthetic test records safely
    try {
      for (const o of createdOrderIds) {
        await pool.query('DELETE FROM src_erp_return_items WHERE return_id IN (SELECT id FROM src_erp_returns WHERE order_id=$1 OR sale_id=$2)', [o.orderId, o.saleId]).catch(() => {});
        await pool.query('DELETE FROM src_erp_returns WHERE order_id=$1 OR sale_id=$2', [o.orderId, o.saleId]).catch(() => {});
        await pool.query('DELETE FROM src_pos_cash_movements WHERE sale_id=$1', [o.saleId]).catch(() => {});
        await pool.query('DELETE FROM src_pos_sync_queue WHERE order_id=$1', [o.orderId]).catch(() => {});
        await pool.query('DELETE FROM src_erp_sale_items WHERE sale_id=$1', [o.saleId]).catch(() => {});
        await pool.query('DELETE FROM src_order_items WHERE order_id=$1', [o.orderDbId]).catch(() => {});
        await pool.query('DELETE FROM src_orders WHERE id=$1', [o.orderDbId]).catch(() => {});
        await pool.query('DELETE FROM src_erp_sales WHERE id=$1', [o.saleId]).catch(() => {});
      }
      for (const cid of createdCustomerIds) {
        await pool.query('DELETE FROM src_erp_customers WHERE id=$1', [cid]).catch(() => {});
      }
      if (targetVariant) {
        await pool.query('UPDATE src_product_variants SET stock=$1 WHERE id=$2', [originalStock, targetVariant.id]).catch(() => {});
      }
    } catch (_) {}
    if (typeof pool.end === 'function') await pool.end().catch(() => {});
  }
  process.exit(0);
})();

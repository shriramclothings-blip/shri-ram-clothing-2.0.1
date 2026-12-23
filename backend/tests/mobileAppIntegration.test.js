'use strict';

/**
 * Integration Test Suite — Shri Ram Clothing's Mobile Admin & Event Ecosystem
 * Runs end-to-end against an ephemeral local Express instance backed by PostgreSQL (DB1),
 * cleaning up all synthetic records in `finally`.
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const http = require('http');
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { recordBusinessEvent } = require('../services/businessEventService');

async function req(baseUrl, method, path, { token, body, headers = {}, expectJson = true } = {}) {
  const mergedHeaders = { 'Content-Type': 'application/json', ...headers };
  if (token) mergedHeaders.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: mergedHeaders,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!expectJson) {
    const buffer = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer, headers: res.headers };
  }
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/mobile', require('../routes/mobileApp'));
  app.use('/api/shipping', require('../routes/shipping'));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/mobile`;
  const shipBaseUrl = `http://127.0.0.1:${port}/api/shipping`;

  const createdUserIds = [];
  const createdProductIds = [];
  const createdOrderIds = [];
  const createdEventKeys = [];
  const createdAuditUserIds = [];
  const tempPassword = 'TestStaff!98765';
  const passHash = await bcrypt.hash(tempPassword, 10);

  let ownerAccess = '';
  let ownerRefresh = '';
  let ownerId = null;

  try {
    console.log('1. Seeding ephemeral test accounts (owner, restricted staff, customer)...');
    const ts = Date.now();
    const ownerRes = await pool.query(
      `INSERT INTO src_users (name, email, password, role, phone, is_banned)
       VALUES ($1, $2, $3, 'super_admin', '+919900000001', FALSE)
       RETURNING id, email`,
      ['Mobile Test Owner', `mobile_owner_${ts}@test.local`, passHash]
    );
    ownerId = ownerRes.rows[0].id;
    createdUserIds.push(ownerId);
    createdAuditUserIds.push(ownerId);

    const staffRes = await pool.query(
      `INSERT INTO src_users (name, email, password, role, phone, is_banned)
       VALUES ($1, $2, $3, 'employee', '+919900000002', FALSE)
       RETURNING id, email`,
      ['Mobile Limited Staff', `mobile_staff_${ts}@test.local`, passHash]
    );
    createdUserIds.push(staffRes.rows[0].id);
    createdAuditUserIds.push(staffRes.rows[0].id);

    const custRes = await pool.query(
      `INSERT INTO src_users (name, email, password, role, phone, is_banned)
       VALUES ($1, $2, $3, 'user', '+919900000003', FALSE)
       RETURNING id, email`,
      ['Mobile Test Customer', `mobile_cust_${ts}@test.local`, passHash]
    );
    createdUserIds.push(custRes.rows[0].id);

    console.log('2. Testing authentication, wrong password, customer rejection, and refresh rotation...');
    const badPass = await req(baseUrl, 'POST', '/auth/login', {
      body: { email: ownerRes.rows[0].email, password: 'WrongPassword123' },
    });
    assert.strictEqual(badPass.status, 401, 'Wrong password must return 401');

    const custLogin = await req(baseUrl, 'POST', '/auth/login', {
      body: { email: custRes.rows[0].email, password: tempPassword },
    });
    assert.strictEqual(custLogin.status, 403, 'Customer account must be rejected from mobile admin app');

    const ownerLogin = await req(baseUrl, 'POST', '/auth/login', {
      body: { email: ownerRes.rows[0].email, password: tempPassword, deviceId: `test-dev-${ts}` },
    });
    assert.strictEqual(ownerLogin.status, 200, `Owner login failed: ${JSON.stringify(ownerLogin.data)}`);
    assert(ownerLogin.data.accessToken && ownerLogin.data.refreshToken);
    assert.strictEqual(ownerLogin.data.user.isOwner, true);
    assert.strictEqual(ownerLogin.data.user.password, undefined, 'Password must never be returned');
    ownerAccess = ownerLogin.data.accessToken;
    ownerRefresh = ownerLogin.data.refreshToken;

    const refreshed = await req(baseUrl, 'POST', '/auth/refresh', {
      body: { refreshToken: ownerRefresh },
    });
    assert.strictEqual(refreshed.status, 200, 'Refresh rotation must succeed');
    assert.notStrictEqual(refreshed.data.refreshToken, ownerRefresh, 'Refresh token must rotate');

    const reusedOldRefresh = await req(baseUrl, 'POST', '/auth/refresh', {
      body: { refreshToken: ownerRefresh },
    });
    assert.strictEqual(reusedOldRefresh.status, 401, 'Reused rotated refresh token must fail');
    ownerAccess = refreshed.data.accessToken;
    ownerRefresh = refreshed.data.refreshToken;

    const staffLogin = await req(baseUrl, 'POST', '/auth/login', {
      body: { email: staffRes.rows[0].email, password: tempPassword },
    });
    assert.strictEqual(staffLogin.status, 200);
    const staffAccess = staffLogin.data.accessToken;

    const staffAuditDeny = await req(baseUrl, 'GET', '/audit-logs', { token: staffAccess });
    assert.strictEqual(staffAuditDeny.status, 403, 'Limited staff must receive 403 on audit logs');

    const staffCreateDeny = await req(baseUrl, 'POST', '/products', {
      token: staffAccess,
      body: { title: 'Unauthorized Product', price: 500, stock: 1 },
    });
    assert.strictEqual(staffCreateDeny.status, 403, 'Limited staff must receive 403 on product create');

    console.log('3. Testing idempotent shared event system & incremental polling...');
    const idemKey = `test.idemp:${ts}`;
    createdEventKeys.push(idemKey);
    const ev1 = await recordBusinessEvent({
      idempotencyKey: idemKey,
      eventType: 'order.created',
      source: 'website',
      title: `Test Order Event ${ts}`,
      message: 'Idempotent check',
      entityType: 'order',
      entityId: `ORD-TEST-${ts}`,
      skipPush: true,
    });
    const ev2 = await recordBusinessEvent({
      idempotencyKey: idemKey,
      eventType: 'order.created',
      source: 'website',
      title: `Test Order Event ${ts}`,
      message: 'Idempotent retry check',
      entityType: 'order',
      entityId: `ORD-TEST-${ts}`,
      skipPush: true,
    });
    assert.strictEqual(ev1.inserted, true);
    assert.strictEqual(ev2.inserted, false, 'Retried event must not duplicate');

    const poll1 = await req(baseUrl, 'GET', `/events?after=${ev1.event.id - 1}&limit=10`, { token: ownerAccess });
    assert.strictEqual(poll1.status, 200);
    const matched = poll1.data.events.filter((e) => e.id === Number(ev1.event.id));
    assert.strictEqual(matched.length, 1, 'Polled stream must contain event once');

    console.log('4. Testing real-data stats, charts, orders, customers, products, and image validation...');
    const stats = await req(baseUrl, 'GET', '/stats?days=30', { token: ownerAccess });
    assert.strictEqual(stats.status, 200);
    assert(typeof stats.data.totalOrders === 'number');
    assert(Array.isArray(stats.data.series) && stats.data.series.length === 30, 'Sales chart series should have 30 days');

    const prodCreate = await req(baseUrl, 'POST', '/products', {
      token: ownerAccess,
      body: { title: `Test Kurta ${ts}`, price: 1299, stock: 3, code: `TST${String(ts).slice(-6)}` },
    });
    assert.strictEqual(prodCreate.status, 201);
    createdProductIds.push(prodCreate.data.id);
    assert(prodCreate.data.productCode && prodCreate.data.productCode.length === 6);

    const prodUpdate = await req(baseUrl, 'PUT', `/products/${prodCreate.data.id}`, {
      token: ownerAccess,
      body: { title: `Updated Kurta ${ts}`, price: 1399, stock: 2 },
    });
    assert.strictEqual(prodUpdate.status, 200);
    assert.strictEqual(prodUpdate.data.price, 1399);

    // Invalid upload (no file)
    const badImg = await req(baseUrl, 'POST', `/products/${prodCreate.data.id}/image`, {
      token: ownerAccess,
      body: {},
    });
    assert.strictEqual(badImg.status, 400, 'Empty image upload must be rejected with 400');

    const custList = await req(baseUrl, 'GET', '/customers?page=1&limit=5', { token: ownerAccess });
    assert.strictEqual(custList.status, 200);
    assert(Array.isArray(custList.data.customers));
    if (custList.data.customers.length > 0) {
      const c = custList.data.customers[0];
      assert.strictEqual(c.password, undefined, 'Customer payload must never leak passwords');
      assert.strictEqual(c.google_id, undefined);
    }

    console.log('5. Testing orders, invoices PDF streaming, and QR/barcode /scan verification...');
    const tokGenuine = `TESTTOKGEN${ts}`;
    const tokCancel = `TESTTOKCAN${ts}`;
    const tokRefund = `TESTTOKREF${ts}`;
    const ordGen = await pool.query(
      `INSERT INTO src_orders (order_id, user_id, subtotal, discount_amount, total, status, payment_status, payment_method, full_name, mobile, email, address, city, state, pincode, invoice_number, invoice_token, invoice_generated_at, sales_channel)
       VALUES ($1,$2,1299,0,1299,'confirmed','paid','paytm','Test Buyer','9800000001',$3,'Addr','Surat','Gujarat','395003',$4,$5,NOW(),'WEBSITE')
       RETURNING id, order_id, invoice_number, invoice_token`,
      [`SRT-GEN-${ts}`, custRes.rows[0].id, custRes.rows[0].email, `INV-G-${String(ts).slice(-8)}`, tokGenuine]
    );
    createdOrderIds.push(ordGen.rows[0].id);

    const ordCan = await pool.query(
      `INSERT INTO src_orders (order_id, user_id, subtotal, discount_amount, total, status, payment_status, payment_method, full_name, mobile, email, address, city, state, pincode, invoice_number, invoice_token, invoice_generated_at, sales_channel)
       VALUES ($1,$2,999,0,999,'cancelled','pending','cod','Cancel Buyer','9800000002',$3,'Addr','Surat','Gujarat','395003',$4,$5,NOW(),'WEBSITE')
       RETURNING id`,
      [`SRT-CAN-${ts}`, custRes.rows[0].id, custRes.rows[0].email, `INV-C-${String(ts).slice(-8)}`, tokCancel]
    );
    createdOrderIds.push(ordCan.rows[0].id);

    const ordRef = await pool.query(
      `INSERT INTO src_orders (order_id, user_id, subtotal, discount_amount, total, status, payment_status, payment_method, full_name, mobile, email, address, city, state, pincode, invoice_number, invoice_token, invoice_generated_at, sales_channel)
       VALUES ($1,$2,1499,0,1499,'refunded','refunded','paytm','Refund Buyer','9800000003',$3,'Addr','Surat','Gujarat','395003',$4,$5,NOW(),'WEBSITE')
       RETURNING id`,
      [`SRT-REF-${ts}`, custRes.rows[0].id, custRes.rows[0].email, `INV-R-${String(ts).slice(-8)}`, tokRefund]
    );
    createdOrderIds.push(ordRef.rows[0].id);

    const scanGenuineUrl = await req(
      baseUrl,
      'GET',
      `/scan?code=${encodeURIComponent(`https://www.shriramclothings.in/invoice/${tokGenuine}`)}`,
      { token: ownerAccess }
    );
    assert.strictEqual(scanGenuineUrl.status, 200);
    assert.strictEqual(scanGenuineUrl.data.valid, true);
    assert.strictEqual(scanGenuineUrl.data.verificationStatus, 'genuine');
    assert.strictEqual(scanGenuineUrl.data.type, 'invoice');

    const scanCancel = await req(baseUrl, 'GET', `/scan?code=${encodeURIComponent(tokCancel)}`, { token: ownerAccess });
    assert.strictEqual(scanCancel.data.valid, false);
    assert.strictEqual(scanCancel.data.verificationStatus, 'cancelled');

    const scanRefund = await req(baseUrl, 'GET', `/scan?code=${encodeURIComponent(tokRefund)}`, { token: ownerAccess });
    assert.strictEqual(scanRefund.data.valid, false);
    assert.strictEqual(scanRefund.data.verificationStatus, 'refunded');

    const scanFake = await req(baseUrl, 'GET', `/scan?code=FAKE_DOES_NOT_EXIST_${ts}`, { token: ownerAccess });
    assert.strictEqual(scanFake.data.valid, false);
    assert.strictEqual(scanFake.data.verificationStatus, 'not_found');

    const scanProd = await req(baseUrl, 'GET', `/scan?code=${encodeURIComponent(prodCreate.data.productCode)}`, { token: ownerAccess });
    assert.strictEqual(scanProd.data.valid, true);
    assert.strictEqual(scanProd.data.type, 'product');

    // Invalid status 'packed' must be rejected; 'processing' must succeed
    const badStatus = await req(baseUrl, 'PATCH', `/orders/${ordGen.rows[0].id}`, {
      token: ownerAccess,
      body: { status: 'packed' },
    });
    assert.strictEqual(badStatus.status, 400, 'Invalid order status packed must be rejected');

    const okStatus = await req(baseUrl, 'PATCH', `/orders/${ordGen.rows[0].id}`, {
      token: ownerAccess,
      body: { status: 'processing' },
    });
    assert.strictEqual(okStatus.status, 200);
    assert.strictEqual(okStatus.data.order.status, 'processing');

    // PDF download test
    const pdfRes = await req(baseUrl, 'GET', `/invoices/${ordGen.rows[0].invoice_number}/pdf`, {
      token: ownerAccess,
      expectJson: false,
    });
    assert.strictEqual(pdfRes.status, 200);
    assert(pdfRes.buffer.slice(0, 4).toString('utf8') === '%PDF', 'Response must be real PDF bytes');

    await req(baseUrl, 'GET', '/scan?code=RLCHECK0', {
      token: ownerAccess,
      headers: { 'x-forwarded-for': `203.0.113.${(ts % 200) + 1}` },
    });

    console.log('5b. Testing discounted pricing, shipping label QR scanning, POS custom price override & portals...');
    const discProdRes = await pool.query(
      `INSERT INTO src_products (title, price, mrp, discount_percent, effective_price, seller_id, status, website_visible, product_code)
       VALUES ($1, 1000, 1000, 50, 500, $2, 'approved', TRUE, $3) RETURNING id, product_code`,
      [`Disc Shirt ${ts}`, ownerId, `D${String(ts).slice(-5)}`]
    );
    const discProdId = discProdRes.rows[0].id;
    createdProductIds.push(discProdId);
    const discVarRes = await pool.query(
      `INSERT INTO src_product_variants (product_id, size, stock, sku, barcode, mrp, selling_price, is_available)
       VALUES ($1, 'M', 5, $2, $3, 1000, 1000, TRUE) RETURNING id, barcode`,
      [discProdId, `DSK-${ts}-M`, `DBAR${String(ts).slice(-6)}`]
    );
    const discVarId = discVarRes.rows[0].id;

    const prodScanDisc = await req(baseUrl, 'GET', `/scan?code=${encodeURIComponent(discVarRes.rows[0].barcode)}`, { token: ownerAccess });
    assert.strictEqual(prodScanDisc.status, 200);
    assert.strictEqual(prodScanDisc.data.type, 'product');
    assert.strictEqual(Number(prodScanDisc.data.data.sellingPrice), 500, 'Stale variant selling_price=1000 must resolve to discounted ₹500');
    assert.strictEqual(Number(prodScanDisc.data.data.mrp), 1000);

    // Seed package & shipping label for QR URL verification
    const pkgRes = await pool.query(
      `INSERT INTO src_shipment_packages (order_id, package_code, package_number, total_packages, weight_kg, status)
       VALUES ($1, $2, 1, 1, 0.5, 'packed') RETURNING id`,
      [ordGen.rows[0].id, `PKG-TST-${String(ts).slice(-6)}`]
    );
    const pkgTok = `PKGTST_${ts}`;
    await pool.query(
      `INSERT INTO src_shipping_labels (label_code, order_id, package_id, preset_code, width_mm, height_mm, status, secure_package_token, courier_name, awb_number)
       VALUES ($1, $2, $3, 'standard_100x150', 100, 150, 'generated', $4, 'Delhivery', $5)`,
      [`SL-TST-${String(ts).slice(-6)}`, ordGen.rows[0].id, pkgRes.rows[0].id, pkgTok, `AWB${String(ts).slice(-8)}`]
    );
    const scanShipUrl = await req(
      baseUrl,
      'GET',
      `/scan?code=${encodeURIComponent(`https://shri-ram-clothing-2-0-1.onrender.com/api/shipping/scan/pkg/${pkgTok}`)}`,
      { token: ownerAccess }
    );
    assert.strictEqual(scanShipUrl.status, 200);
    assert.strictEqual(scanShipUrl.data.type, 'shipping_label');
    assert.strictEqual(scanShipUrl.data.verificationStatus, 'genuine');
    assert.strictEqual(scanShipUrl.data.data.awbNumber, `AWB${String(ts).slice(-8)}`);

    // POS checkout with custom price override higher than catalog sellingPrice (₹500 -> ₹750)
    const posSaleRes = await req(baseUrl, 'POST', '/pos/checkout', {
      token: ownerAccess,
      body: {
        customer_name: 'Walk-in Override Test',
        payment_method: 'cash',
        items: [{ product_id: discProdId, variant_id: discVarId, title: `Disc Shirt ${ts}`, quantity: 1, custom_unit_price: 750 }],
        idempotency_key: `mobtest_pos_${ts}`,
      },
    });
    assert.strictEqual(posSaleRes.status, 201, `POS checkout failed: ${JSON.stringify(posSaleRes.data)}`);
    createdOrderIds.push(posSaleRes.data.order.id);
    assert.strictEqual(Number(posSaleRes.data.order.total), 750, 'Overridden unit price ₹750 must reflect on final bill');
    assert.strictEqual(Number(posSaleRes.data.order.tax_amount), 0, 'POS GST must remain ₹0');
    assert.strictEqual(Number(posSaleRes.data.order.discount_amount), 0, 'Price increase must not show discount');

    const [notifStat, portalsSum, relLatest] = await Promise.all([
      req(baseUrl, 'GET', '/notifications/status', { token: ownerAccess }),
      req(baseUrl, 'GET', '/portals/summary', { token: ownerAccess }),
      req(baseUrl, 'GET', '/releases/latest?currentCode=1', { token: ownerAccess }),
    ]);
    assert.strictEqual(notifStat.status, 200);
    assert.strictEqual(notifStat.data.channelId, 'srk_alerts');
    assert.strictEqual(portalsSum.status, 200);
    assert(portalsSum.data.shipments && portalsSum.data.email && portalsSum.data.support);
    assert.strictEqual(relLatest.status, 200);

    console.log('5c. Testing QR-Only shipping labels across all sizes, remote POS print queue & full JSON QR scan...');
    const [preRes, tplRes, detRes] = await Promise.all([
      req(shipBaseUrl, 'GET', '/presets', { token: ownerAccess }),
      req(shipBaseUrl, 'GET', '/templates', { token: ownerAccess }),
      req(shipBaseUrl, 'GET', `/orders/${ordGen.rows[0].id}`, { token: ownerAccess }),
    ]);
    assert.strictEqual(preRes.status, 200);
    assert(preRes.data.presets.some((p) => p.code === 'qr_square_75x75'));
    assert(preRes.data.presets.some((p) => p.code === 'qr_square_50x50'));
    assert(preRes.data.presets.some((p) => p.code === 'standard_100x150'));
    assert(tplRes.data.templates.some((t) => t.template_key === 'qr_only'));
    assert.strictEqual(detRes.status, 200);
    assert.strictEqual(detRes.data.data.order.id, ordGen.rows[0].id);

    const qrGenStd = await req(shipBaseUrl, 'POST', '/labels/generate', {
      token: ownerAccess,
      body: {
        order_id: ordGen.rows[0].id,
        package_id: pkgRes.rows[0].id,
        template_key: 'qr_only',
        preset_code: 'standard_100x150',
        enqueue_print: true,
        print_mode: 'manual',
      },
    });
    assert.strictEqual(qrGenStd.status, 201, `QR-Only label generation failed: ${JSON.stringify(qrGenStd.data)}`);
    assert.strictEqual(Number(qrGenStd.data.label.width_mm), 100, 'QR-Only must honor chosen standard_100x150 width');
    assert.strictEqual(Number(qrGenStd.data.label.height_mm), 150, 'QR-Only must honor chosen standard_100x150 height');
    assert.strictEqual(qrGenStd.data.label.four_codes_meta.qr_payload_type, 'full_json');
    assert(qrGenStd.data.print_job && qrGenStd.data.print_job.job_code, 'Remote POS print job must enqueue cleanly');

    const qrPayloadObj = JSON.parse(qrGenStd.data.label.four_codes_meta.qr_only_payload);
    assert.strictEqual(qrPayloadObj.type, 'shipping_qr_full');
    assert.strictEqual(qrPayloadObj.customer.name, 'Test Buyer');
    assert.strictEqual(qrPayloadObj.order.orderId, `SRT-GEN-${ts}`);

    const [qrRender, qrPdf, scanQrFull] = await Promise.all([
      req(shipBaseUrl, 'GET', `/labels/${qrGenStd.data.label.id}/render`, { token: ownerAccess }),
      req(shipBaseUrl, 'GET', `/labels/${qrGenStd.data.label.id}/pdf`, { token: ownerAccess, expectJson: false }),
      req(baseUrl, 'GET', `/scan?code=${encodeURIComponent(qrGenStd.data.label.four_codes_meta.qr_only_payload)}`, { token: ownerAccess }),
    ]);
    assert.strictEqual(qrRender.status, 200);
    assert.strictEqual(qrRender.data.dims.is_qr_only, true);
    assert(qrRender.data.html.includes('width:100mm;height:150mm'), 'Rendered QR-Only HTML must preserve chosen dimensions');
    assert.strictEqual(qrPdf.status, 200);
    assert.strictEqual(qrPdf.buffer.slice(0, 4).toString('utf8'), '%PDF', 'QR-Only label PDF must be valid PDF bytes');
    assert.strictEqual(scanQrFull.status, 200);
    assert.strictEqual(scanQrFull.data.type, 'shipping_label');
    assert.strictEqual(scanQrFull.data.verificationStatus, 'genuine');
    assert.strictEqual(scanQrFull.data.data.customer, 'Test Buyer');

    console.log('6. Testing FCM token registration, logout revocation, and scan rate limit...');
    const devReg = await req(baseUrl, 'POST', '/devices', {
      token: ownerAccess,
      body: { token: `fcm_test_token_${ts}_1234567890abcdef`, deviceId: `dev_${ts}`, appVersion: '1.0.0+2' },
    });
    assert.strictEqual(devReg.status, 200);
    assert.strictEqual(devReg.data.registered, true);

    const outRes = await req(baseUrl, 'POST', '/auth/logout', {
      token: ownerAccess,
      body: { refreshToken: ownerRefresh, fcmToken: `fcm_test_token_${ts}_1234567890abcdef` },
    });
    assert.strictEqual(outRes.status, 200);

    // Rate limit check on /scan (max=30 per 60s window; send 32 burst requests concurrently so window doesn't expire over network RTT)
    const burst = await Promise.all(
      Array.from({ length: 32 }, (_, i) =>
        req(baseUrl, 'GET', `/scan?code=RLCHECK${i}`, {
          token: ownerAccess,
          headers: { 'x-forwarded-for': `203.0.113.${(ts % 200) + 1}` },
        })
      )
    );
    const hit429 = burst.some((r) => r.status === 429);
    assert(hit429, 'Scan endpoint must enforce 429 rate limiting');

    console.log('✅ ALL MOBILE ADMIN & EVENT INTEGRATION TESTS PASSED!');
  } finally {
    console.log('Cleaning up synthetic test records...');
    if (createdOrderIds.length) {
      await pool.query('DELETE FROM src_erp_sales WHERE order_id = ANY($1::int[])', [createdOrderIds]).catch(() => {});
      await pool.query('DELETE FROM src_orders WHERE id = ANY($1::int[])', [createdOrderIds]).catch(() => {});
    }
    if (createdProductIds.length) {
      await pool.query('DELETE FROM src_products WHERE id = ANY($1::int[])', [createdProductIds]).catch(() => {});
    }
    if (createdEventKeys.length) {
      await pool.query('DELETE FROM src_business_events WHERE idempotency_key = ANY($1::text[])', [createdEventKeys]).catch(() => {});
    }
    await pool.query("DELETE FROM src_business_events WHERE entity_type = 'product' AND entity_id = ANY($1::text[])", [createdProductIds.map(String)]).catch(() => {});
    if (createdAuditUserIds.length) {
      await pool.query('DELETE FROM src_activity_logs WHERE admin_id = ANY($1::int[])', [createdAuditUserIds]).catch(() => {});
    }
    if (createdUserIds.length) {
      await pool.query('DELETE FROM src_users WHERE id = ANY($1::int[])', [createdUserIds]).catch(() => {});
    }
    await new Promise((resolve) => server.close(resolve));
  }
})().then(() => process.exit(0)).catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});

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

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/mobile`;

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

    // Rate limit check on /scan (using distinct forwarded IP header so normal localhost isn't polluted)
    let hit429 = false;
    for (let i = 0; i < 28; i++) {
      const r = await req(baseUrl, 'GET', `/scan?code=RLCHECK${i}`, {
        token: ownerAccess,
        headers: { 'x-forwarded-for': `203.0.113.${(ts % 200) + 1}` },
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert(hit429, 'Scan endpoint must enforce 429 rate limiting');

    console.log('✅ ALL MOBILE ADMIN & EVENT INTEGRATION TESTS PASSED!');
  } finally {
    console.log('Cleaning up synthetic test records...');
    if (createdOrderIds.length) {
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

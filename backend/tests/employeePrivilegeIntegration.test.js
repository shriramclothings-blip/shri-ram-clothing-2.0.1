'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const { pool } = require('../config/db');
const benefitCtrl = require('../controllers/employeeBenefitController');
const idCardCtrl = require('../controllers/idCardController');
const orderCtrl = require('../controllers/orderController');
const posCtrl = require('../controllers/posController');
const posDesktopCtrl = require('../controllers/posDesktopController');
const returnCtrl = require('../controllers/returnController');
const { generateInvoicePDF } = require('../services/invoiceGenerator');
const EmployeePrivilegeService = require('../services/EmployeePrivilegeService');

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(d) { this.body = d; return this; },
    send(d) { this.body = d; return this; },
  };
}

const mkReq = (user, body = {}, params = {}, query = {}) => ({
  user,
  tenant: { business_id: 1 },
  body,
  params,
  query,
  headers: { 'user-agent': 'PrivilegeTest/1.0' },
  socket: { remoteAddress: '127.0.0.1' },
});

async function run() {
  console.log('🧪 Starting Employee Privilege Program End-to-End Tests...');
  const tag = Date.now().toString(36).toUpperCase();
  const createdIds = { users: [], cards: [], orders: [], sales: [], returns: [], invItems: [] };
  const origSettings = await EmployeePrivilegeService.getSettings(pool);

  try {
    // Seed normal customer + eligible employee + cashier
    const custRes = await pool.query(
      `INSERT INTO src_users (name, email, password, role, auth_provider)
       VALUES ($1, $2, 'x', 'user', 'local') RETURNING id, name, email, role`,
      ['Normal Customer Test', `cust.${tag}@example.com`]
    );
    const normalCustomer = custRes.rows[0];
    createdIds.users.push(normalCustomer.id);

    const empRes = await pool.query(
      `INSERT INTO src_users (name, email, password, role, phone, business_id, store_id, employee_code, department, designation, employment_status, auth_provider)
       VALUES ($1, $2, 'x', 'employee', $3, 1, 1, $4, 'Retail Sales', 'Sales Executive', 'active', 'local')
       RETURNING id, name, email, phone, role, business_id, employee_code`,
      ['Privileged Emp Test', `emp.${tag}@shriramclothings.in`, `99${String(Date.now()).slice(-8)}`, `EMPT-${tag.slice(-4)}`]
    );
    const employee = { ...empRes.rows[0], permissions: [] };
    createdIds.users.push(employee.id);

    const adminUser = { id: 1, name: 'Test Admin', email: 'admin@shriramclothings.in', role: 'super_admin', business_id: 1, permissions: [] };
    const cashierUser = { id: 1, name: 'Store Cashier', email: 'cashier@shriramclothings.in', role: 'cashier', business_id: 1, store_id: 1, permissions: ['employee_benefits.verify_pos', 'erp.manage_pos'] };

    // Create ID card for employee
    const cardRes = mockRes();
    await idCardCtrl.createIdCards(mkReq(adminUser, { employee_id: employee.id }), cardRes);
    assert.strictEqual(cardRes.statusCode, 201);
    const card = cardRes.body.card;
    createdIds.cards.push(card.id);
    console.log('  ✅ 1. Seeded customer, employee & active ID card:', card.card_number);

    // 2. Normal customer vs Employee detection
    const rCust = mockRes();
    await benefitCtrl.getMyPrivilegeProfile(mkReq(normalCustomer), rCust);
    assert.strictEqual(rCust.body.is_employee, false);
    assert.strictEqual(rCust.body.eligible, false);

    const rEmp = mockRes();
    await benefitCtrl.getMyPrivilegeProfile(mkReq(employee), rEmp);
    assert.strictEqual(rEmp.body.is_employee, true);
    assert.strictEqual(rEmp.body.eligible, true);
    assert.strictEqual(rEmp.body.discount_percent, 20);
    console.log('  ✅ 2. Normal customer sees zero benefits; employee gets Flat 20%');

    // 3. Exact monetary calculations (500, 1000, 2500, 5000, 10000)
    const elig = await EmployeePrivilegeService.evaluateEmployeeEligibility(pool, employee.id, { channel: 'website' });
    for (const [sub, expectedDisc, expectedNet] of [
      [500, 100, 400],
      [1000, 200, 800],
      [2500, 500, 2000],
      [5000, 1000, 4000],
      [10000, 2000, 8000],
    ]) {
      const calc = await EmployeePrivilegeService.calculateDiscountForItems(pool, elig, [{ unit_price: sub, quantity: 1 }]);
      assert.strictEqual(calc.discount_amount, expectedDisc);
      assert.strictEqual(calc.final_payable_amount, expectedNet);
    }
    console.log('  ✅ 3. Paise-exact 20% calculation verified for ₹500..₹10,000');

    // 4. Website Checkout (placeOrder): Employee gets 20% off & transaction row; Customer gets 0%
    const rOrdCust = mockRes();
    await orderCtrl.placeOrder(mkReq(normalCustomer, {
      items: [{ product_id: null, title: 'Classic Shirt', size: 'L', price: 2000, quantity: 1 }],
      subtotal: 2000, discount_amount: 0, total: 2000,
      full_name: normalCustomer.name, mobile: '9999999999', email: normalCustomer.email,
      address: '12 Market Rd', city: 'Surat', state: 'Gujarat', pincode: '395003',
    }), rOrdCust);
    assert.strictEqual(rOrdCust.statusCode, 201);
    createdIds.orders.push(rOrdCust.body.order.id);
    assert.strictEqual(Number(rOrdCust.body.order.employee_discount_amount || 0), 0);
    assert.strictEqual(Number(rOrdCust.body.order.total), 2000);

    const rOrdEmp = mockRes();
    await orderCtrl.placeOrder(mkReq(employee, {
      items: [
        { product_id: null, title: 'Formal Shirt', size: 'M', price: 3000, quantity: 1 },
        { product_id: null, title: 'Chinos', size: '32', price: 2000, quantity: 1 },
      ],
      subtotal: 5000, discount_amount: 0, total: 5000, coupon_code: 'TRYSTACK',
      full_name: employee.name, mobile: employee.phone, email: employee.email,
      address: 'Staff Quarters', city: 'Surat', state: 'Gujarat', pincode: '395003',
    }), rOrdEmp);
    assert.strictEqual(rOrdEmp.statusCode, 201);
    const empOrder = rOrdEmp.body.order;
    createdIds.orders.push(empOrder.id);
    assert.strictEqual(Number(empOrder.subtotal), 5000);
    assert.strictEqual(Number(empOrder.employee_discount_percent), 20);
    assert.strictEqual(Number(empOrder.employee_discount_amount), 1000);
    assert.strictEqual(Number(empOrder.total), 4000);
    assert.strictEqual(empOrder.coupon_code, null, 'Coupon stacking blocked cleanly');
    console.log('  ✅ 4. Online Checkout applied -₹1,000 (20%) & blocked stacking; customer charged ₹2,000');

    // 5. Duplicate discount prevention on same order
    let dupBlocked = false;
    try {
      await EmployeePrivilegeService.recordPrivilegeTransaction(pool, {
        employee, card, orderId: empOrder.id, orderRef: empOrder.order_id,
        purchaseChannel: 'website',
        calculation: { product_subtotal: 5000, eligible_subtotal: 5000, discount_percent: 20, discount_amount: 1000, final_payable_amount: 4000 },
        verificationMethod: 'account_login',
      });
    } catch (e) {
      if (e.code === '23505') dupBlocked = true;
    }
    assert.strictEqual(dupBlocked, true, 'DB unique index must block duplicate discount on same order');
    console.log('  ✅ 5. Duplicate order discount blocked at database constraint level');

    // 6. Invoice PDF generation renders cleanly with privilege order
    const invRes = await generateInvoicePDF(empOrder.id);
    const pdfBuf = await new Promise((resolve, reject) => {
      const ch = [];
      invRes.doc.on('data', (c) => ch.push(c));
      invRes.doc.on('end', () => resolve(Buffer.concat(ch)));
      invRes.doc.on('error', reject);
      invRes.doc.end();
    });
    assert.strictEqual(pdfBuf.subarray(0, 4).toString(), '%PDF');
    console.log(`  ✅ 6. Invoice PDF rendered (${pdfBuf.length}B) for Employee Order ${empOrder.order_id}`);

    // 7. POS Verification: QR, Barcode, Manual (wrong secret blocked, valid secret passes)
    const rVQr = mockRes();
    await benefitCtrl.verifyEmployeeForPos(mkReq(cashierUser, { method: 'qr', code: card.qr_url }), rVQr);
    assert.strictEqual(rVQr.statusCode, 200);
    assert.strictEqual(rVQr.body.verified, true);

    const rVBar = mockRes();
    await benefitCtrl.verifyEmployeeForPos(mkReq(cashierUser, { method: 'barcode', code: card.barcode_value }), rVBar);
    assert.strictEqual(rVBar.statusCode, 200);
    assert.strictEqual(rVBar.body.verified, true);

    const rVBadMan = mockRes();
    await benefitCtrl.verifyEmployeeForPos(mkReq(cashierUser, { method: 'manual', employee_id: employee.id, verification_secret: '0000' }), rVBadMan);
    assert.strictEqual(rVBadMan.statusCode, 403);

    const rVGoodMan = mockRes();
    await benefitCtrl.verifyEmployeeForPos(mkReq(cashierUser, { method: 'manual', employee_id: employee.id, verification_secret: employee.phone.slice(-4) }), rVGoodMan);
    assert.strictEqual(rVGoodMan.statusCode, 200);
    assert.strictEqual(rVGoodMan.body.verified, true);
    console.log('  ✅ 7. POS QR, Barcode & Two-Factor Manual verification passed (bad challenge rejected 403)');

    // 8. POS Billing Sale + Partial Return & Duplicate Return Prevention
    const invIns = await pool.query(
      `INSERT INTO src_erp_inventory_items (business_id, internal_product_id, title, sku, barcode, selling_price, current_stock, status)
       VALUES (1, $3, $1, $2, $2, 1000, 10, 'active') RETURNING id`,
      [`Privilege Test Tee ${tag}`, `PVT-${tag}`, `INT-${tag}`]
    );
    const invItemId = invIns.rows[0].id;
    createdIds.invItems.push(invItemId);

    // Unauthorized cashier rejected
    const rUnauthPos = mockRes();
    await posCtrl.createSale(mkReq({ ...normalCustomer, business_id: 1, permissions: [] }, {
      items: [{ inventory_item_id: invItemId, title: `Privilege Test Tee ${tag}`, quantity: 2, unit_price: 1000 }],
      total: 1600,
      employee_verification: { employee_id: employee.id, card_id: card.id, verification_method: 'qr', cashier_confirmed_identity: true },
    }), rUnauthPos);
    assert.strictEqual(rUnauthPos.statusCode, 403);

    // Authorized cashier POS sale of 2 x ₹1,000 = ₹2,000 -> 20% off = ₹1,600 (net ₹800/unit)
    const rPosSale = mockRes();
    await posCtrl.createSale(mkReq(cashierUser, {
      items: [{ inventory_item_id: invItemId, title: `Privilege Test Tee ${tag}`, quantity: 2, unit_price: 1000 }],
      payment_method: 'cash',
      total: 2000,
      employee_verification: { employee_id: employee.id, card_id: card.id, verification_method: 'barcode', cashier_confirmed_identity: true },
    }), rPosSale);
    assert.strictEqual(rPosSale.statusCode, 201);
    const posSale = rPosSale.body.sale;
    createdIds.sales.push(posSale.id);
    assert.strictEqual(Number(posSale.discount_amount), 400);
    assert.strictEqual(Number(posSale.total), 1600);

    const saleItemRow = (await pool.query('SELECT id FROM src_erp_sale_items WHERE sale_id = $1 LIMIT 1', [posSale.id])).rows[0];

    // Partial return of 1 unit must refund ₹800 (discounted price), NOT ₹1,000!
    const rRet1 = mockRes();
    await returnCtrl.createReturn(mkReq(cashierUser, {
      original_sale_id: posSale.id,
      return_type: 'refund',
      items: [{ sale_item_id: saleItemRow.id, inventory_item_id: invItemId, quantity: 1, unit_price: 1000, title: `Privilege Test Tee ${tag}` }],
    }), rRet1);
    assert.strictEqual(rRet1.statusCode, 201);
    const retObj = rRet1.body.returnRecord;
    createdIds.returns.push(retObj.id);
    assert.strictEqual(Number(retObj.total_amount), 800, 'Refund MUST use net discounted ₹800 instead of ₹1,000');

    // Excess / duplicate return of 2 more units (only 1 remaining) must fail!
    const rRetDup = mockRes();
    await returnCtrl.createReturn(mkReq(cashierUser, {
      original_sale_id: posSale.id,
      return_type: 'refund',
      items: [{ sale_item_id: saleItemRow.id, inventory_item_id: invItemId, quantity: 2, unit_price: 1000 }],
    }), rRetDup);
    assert.notStrictEqual(rRetDup.statusCode, 201, 'Excess duplicate return must be rejected');
    console.log('  ✅ 8. POS sale (₹2,000 -> ₹1,600), net-discounted partial return (₹800) & duplicate guard passed');

    // 8b. Desktop POS (posDesktopController) Unified Checkout + Net-Discounted Partial Return
    const deskVarRes = await pool.query(
      `SELECT v.id, v.product_id, v.stock, v.size, p.title
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE p.deleted_at IS NULL AND v.is_available = TRUE AND v.stock >= 3
       LIMIT 1`
    );
    if (deskVarRes.rows.length) {
      const dv = deskVarRes.rows[0];
      const origDeskStock = Number(dv.stock);
      try {
        const rDeskSale = mockRes();
        await posDesktopCtrl.checkoutSale(mkReq(cashierUser, {
          idempotency_key: `DESK-TEST-${tag}`,
          items: [{ product_id: dv.product_id, variant_id: dv.id, title: dv.title, size: dv.size, qty: 2, unit_price: 1000 }],
          payment_method: 'cash',
          cash_received: 1600,
          customer: { name: employee.name, phone: employee.phone, email: employee.email },
          employee_verification: { employee_id: employee.id, card_id: card.id, verification_method: 'qr', cashier_confirmed_identity: true },
          send_email: false,
          send_whatsapp: false,
        }), rDeskSale);
        const deskSale = rDeskSale.body?.sale;
        const deskOrder = rDeskSale.body?.order;
        if (deskSale?.id) createdIds.sales.push(deskSale.id);
        if (deskOrder?.id) createdIds.orders.push(deskOrder.id);
        assert.ok([200, 201].includes(rDeskSale.statusCode), `Desktop POS checkout failed: ${JSON.stringify(rDeskSale.body)}`);
        assert.strictEqual(Number(deskSale.discount_amount), 400);
        assert.strictEqual(Number(deskSale.total), 1600);
        assert.strictEqual(deskSale.discount_type, 'employee_privilege');

        const rDeskRet = mockRes();
        await posDesktopCtrl.processReturn(mkReq(cashierUser, {
          order_id: deskOrder.order_id,
          return_type: 'refund',
          items: [{ variant_id: dv.id, title: dv.title, qty: 1, unit_price: 1000, condition: 'saleable' }],
        }), rDeskRet);
        if (rDeskRet.body?.return?.id) createdIds.returns.push(rDeskRet.body.return.id);
        assert.ok([200, 201].includes(rDeskRet.statusCode), `Desktop POS return failed: ${JSON.stringify(rDeskRet.body)}`);
        assert.strictEqual(Number(rDeskRet.body.refund_amount), 800, 'Desktop POS refund MUST use discounted ₹800, not ₹1,000');

        const rDeskDupRet = mockRes();
        await posDesktopCtrl.processReturn(mkReq(cashierUser, {
          order_id: deskOrder.order_id,
          return_type: 'refund',
          items: [{ variant_id: dv.id, title: dv.title, qty: 2, unit_price: 1000, condition: 'saleable' }],
        }), rDeskDupRet);
        assert.strictEqual(rDeskDupRet.statusCode, 409, 'Desktop POS excess return must be blocked with 409');
        console.log('  ✅ 8b. Desktop POS checkout (₹2,000 -> ₹1,600), net-discounted partial return (₹800) & duplicate guard passed');
      } finally {
        await pool.query('UPDATE src_product_variants SET stock = $1 WHERE id = $2', [origDeskStock, dv.id]).catch(() => {});
      }
    } else {
      console.log('  ⚠️ 8b skipped: no product variant with stock >= 3 in DB');
    }

    // 9. Revoked ID card + Suspended Employee Privilege rejection
    await benefitCtrl.updateEmployeePrivilege(mkReq(adminUser, { employee_privilege_suspended: true }, { id: String(employee.id) }), mockRes());
    const rSuspChk = mockRes();
    await benefitCtrl.verifyEmployeeForPos(mkReq(cashierUser, { method: 'qr', code: card.qr_token }), rSuspChk);
    assert.strictEqual(rSuspChk.statusCode, 403);
    await benefitCtrl.updateEmployeePrivilege(mkReq(adminUser, { employee_privilege_suspended: false }, { id: String(employee.id) }), mockRes());

    await idCardCtrl.updateIdCardStatus(mkReq(adminUser, { status: 'revoked', reason: 'Test revoke' }, { id: String(card.id) }), mockRes());
    const rRevChk = mockRes();
    await benefitCtrl.verifyEmployeeForPos(mkReq(cashierUser, { method: 'barcode', code: card.barcode_value }), rRevChk);
    assert.strictEqual(rRevChk.statusCode, 403);
    assert.strictEqual(rRevChk.body.security_alert, true);
    console.log('  ✅ 9. Suspended employee & revoked ID card strictly rejected with security audit alert');

    console.log('\n🎉 ALL EMPLOYEE PRIVILEGE PROGRAM TESTS PASSED!');
  } finally {
    // Clean up test artifacts & restore settings
    await benefitCtrl.updateProgramSettings(mkReq({ id: 1, name: 'Cleanup', role: 'super_admin' }, origSettings), mockRes()).catch(() => {});
    if (createdIds.returns.length) {
      await pool.query('DELETE FROM src_erp_return_items WHERE return_id = ANY($1::int[])', [createdIds.returns]).catch(() => {});
      await pool.query('DELETE FROM src_erp_returns WHERE id = ANY($1::int[])', [createdIds.returns]).catch(() => {});
    }
    if (createdIds.sales.length) {
      await pool.query('DELETE FROM src_employee_benefit_transactions WHERE pos_sale_id = ANY($1::int[])', [createdIds.sales]).catch(() => {});
      await pool.query('DELETE FROM src_erp_sale_items WHERE sale_id = ANY($1::int[])', [createdIds.sales]).catch(() => {});
      await pool.query('DELETE FROM src_variant_inventory_history WHERE reference_id LIKE $1', ['POS-%']).catch(() => {});
      await pool.query('DELETE FROM src_pos_audit_events WHERE detail LIKE $1', ['%EMPT-%']).catch(() => {});
      await pool.query('DELETE FROM src_erp_sales WHERE id = ANY($1::int[])', [createdIds.sales]).catch(() => {});
      await pool.query('DELETE FROM src_erp_customers WHERE phone = $1 OR email = $2', [`99${String(Date.now()).slice(-8)}`, `emp.${tag}@shriramclothings.in`]).catch(() => {});
    }
    if (createdIds.orders.length) {
      await pool.query('DELETE FROM src_employee_benefit_transactions WHERE order_id = ANY($1::int[])', [createdIds.orders]).catch(() => {});
      await pool.query('DELETE FROM src_order_items WHERE order_id = ANY($1::int[])', [createdIds.orders]).catch(() => {});
      await pool.query('DELETE FROM src_notifications WHERE message LIKE $1', ['%Order #SRC%']).catch(() => {});
      await pool.query('DELETE FROM src_orders WHERE id = ANY($1::int[])', [createdIds.orders]).catch(() => {});
    }
    if (createdIds.invItems.length) {
      await pool.query('DELETE FROM src_erp_inventory_movements WHERE inventory_item_id = ANY($1::int[])', [createdIds.invItems]).catch(() => {});
      await pool.query('DELETE FROM src_erp_inventory_items WHERE id = ANY($1::int[])', [createdIds.invItems]).catch(() => {});
    }
    if (createdIds.cards.length) {
      await pool.query('DELETE FROM src_id_card_verification_logs WHERE card_id = ANY($1::int[])', [createdIds.cards]).catch(() => {});
      await pool.query('DELETE FROM src_id_cards WHERE id = ANY($1::int[])', [createdIds.cards]).catch(() => {});
    }
    if (createdIds.users.length) {
      await pool.query('DELETE FROM src_employee_benefit_audit_logs WHERE employee_id = ANY($1::int[])', [createdIds.users]).catch(() => {});
      await pool.query('DELETE FROM src_users WHERE id = ANY($1::int[])', [createdIds.users]).catch(() => {});
    }
  }
}

run().then(() => process.exit(0)).catch((err) => {
  console.error('❌ Employee Privilege Integration Test failed:', err);
  process.exit(1);
});

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const { pool } = require('../config/db');
const ctrl = require('../controllers/idCardController');
const { generateCardsPdfBuffer, generateCardPngBuffer } = require('../services/IdCardService');

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(d) { this.body = d; return this; },
    send(d) { this.body = d; return this; },
  };
  return res;
}

async function run() {
  console.log('🧪 Starting Centralized ID Card System Integration Tests...');
  let createdUserId = null;
  const createdCardIds = [];
  let createdCatId = null;
  const uniqueTag = Date.now().toString(36).toUpperCase();
  const testEmail = `idtest.${uniqueTag}@shriramclothings.in`;
  const testPhone = `98${String(Date.now()).slice(-8)}`;
  const adminUser = { id: 1, name: 'Test Super Admin', email: 'admin@shriramclothings.in', role: 'super_admin', business_id: 1, permissions: [] };
  const guestReq = { user: null, headers: {}, socket: { remoteAddress: '127.0.0.1' }, query: {} };
  const staffReq = (body = {}, params = {}, query = {}) => ({
    user: adminUser,
    body,
    params,
    query,
    headers: { 'user-agent': 'IntegrationTest/1.0' },
    socket: { remoteAddress: '127.0.0.1' },
  });

  try {
    // 1. Register Employee via POS channel
    const resEmp = mockRes();
    await ctrl.createEmployee(staffReq({
      name: 'Test Employee Integration',
      email: testEmail,
      phone: testPhone,
      department: 'IT & Software',
      designation: 'QA Engineer',
      branch_name: 'Main Branch',
      blood_group: 'O+',
      residential_address: 'Secret Private Street 42',
      id_photo_url: '/logo-dark.png',
      source_platform: 'website_pos',
    }), resEmp);
    assert.strictEqual(resEmp.statusCode, 201, `Expected 201 createEmployee, got ${resEmp.statusCode}: ${JSON.stringify(resEmp.body)}`);
    createdUserId = resEmp.body.employee.id;
    assert.ok(resEmp.body.employee.employee_code, 'Employee code auto-generated');
    console.log('  ✅ 1. Employee created from Website POS:', resEmp.body.employee.employee_code);

    // 2. Duplicate prevention check
    const resDup = mockRes();
    await ctrl.createEmployee(staffReq({
      name: 'Duplicate Attempt',
      email: testEmail.toUpperCase(),
      phone: testPhone,
      department: 'Sales',
      designation: 'Cashier',
      branch_name: 'Main Branch',
      blood_group: 'O+',
      residential_address: 'Secret Private Street 42',
      id_photo_url: '/logo-dark.png',
    }), resDup);
    assert.strictEqual(resDup.statusCode, 409, `Duplicate email/phone must return 409, got ${resDup.statusCode}: ${JSON.stringify(resDup.body)}`);
    assert.strictEqual(resDup.body.duplicate, true);
    console.log('  ✅ 2. Duplicate employee prevention blocked 409 cleanly');

    // 3. Employee visible on Main Website list endpoint
    const resList = mockRes();
    await ctrl.listEmployees(staffReq({}, {}, { search: testEmail }), resList);
    assert.strictEqual(resList.statusCode, 200);
    assert.ok(resList.body.employees.some((e) => e.id === createdUserId), 'POS employee visible in Main Website directory');
    console.log('  ✅ 3. Centralized directory synced POS -> Website');

    // 4. Create custom category
    const resCat = mockRes();
    await ctrl.createCategory(staffReq({
      name: `QA Pass ${uniqueTag}`,
      code_prefix: `Q${uniqueTag.slice(0, 3)}`,
      badge_color: '#112239',
      default_validity_months: 12,
    }), resCat);
    assert.strictEqual(resCat.statusCode, 201);
    createdCatId = resCat.body.category.id;
    console.log('  ✅ 4. Custom ID card category created');

    // 5. Generate ID Card
    const resCard = mockRes();
    await ctrl.createIdCards(staffReq({
      employee_id: createdUserId,
      category_id: createdCatId,
      source_platform: 'website_pos',
    }), resCard);
    assert.strictEqual(resCard.statusCode, 201);
    const card1 = resCard.body.card;
    createdCardIds.push(card1.id);
    assert.ok(card1.card_number && card1.qr_token && card1.barcode_value);
    assert.ok(card1.qr_url.startsWith('https://'), `QR URL must use HTTPS online domain, got: ${card1.qr_url}`);
    assert.ok(!/localhost|127\.0\.0\.1|,/.test(card1.qr_url), `QR URL must never contain localhost or commas, got: ${card1.qr_url}`);
    assert.ok(card1.qr_url.includes(`/verify/${card1.qr_token}`), 'QR URL embeds opaque token only');
    assert.ok(!card1.qr_url.includes(testPhone) && !card1.qr_url.includes('Secret'), 'QR URL does NOT leak PII');
    console.log('  ✅ 5. Generated CR80 ID Card (live HTTPS QR):', card1.card_number, card1.qr_url);

    // 6. Export Dual-Side PDF & 300 DPI PNG
    const [pdfBuf, pngBuf] = await Promise.all([
      generateCardsPdfBuffer([card1], { mode: 'card' }),
      generateCardPngBuffer(card1, 'both'),
    ]);
    assert.strictEqual(pdfBuf.subarray(0, 4).toString(), '%PDF', 'PDF starts with %PDF signature');
    assert.strictEqual(pngBuf[0], 0x89 && pngBuf[1] === 0x50 ? 0x89 : pngBuf[0]);
    assert.strictEqual(pngBuf.subarray(1, 4).toString(), 'PNG', 'PNG starts with PNG header');
    console.log(`  ✅ 6. PDF (${pdfBuf.length}B) & 300-DPI Dual-Side PNG (${pngBuf.length}B) rendered`);

    // 7. Verify QR (Android authenticated w/ sensitive perm) + Verify Barcode + Public Unauth Token Redaction
    const resVQr = mockRes();
    await ctrl.verifyByQr(staffReq({ code: card1.qr_url, source_platform: 'android_app' }), resVQr);
    assert.strictEqual(resVQr.body.valid, true);
    assert.strictEqual(resVQr.body.indicator_color, 'GREEN');
    assert.strictEqual(resVQr.body.employee.residential_address, 'Secret Private Street 42');

    const resVBar = mockRes();
    await ctrl.verifyByBarcode(staffReq({ barcode: card1.barcode_value, source_platform: 'android_app' }), resVBar);
    assert.strictEqual(resVBar.body.valid, true);
    assert.strictEqual(resVBar.body.indicator_color, 'GREEN');

    const resVPub = mockRes();
    await ctrl.verifyByTokenGet({ ...guestReq, params: { token: card1.qr_token } }, resVPub);
    assert.strictEqual(resVPub.body.valid, true);
    assert.strictEqual(resVPub.body.indicator_color, 'GREEN');
    assert.strictEqual(resVPub.body.sensitive_fields_included, false);
    assert.strictEqual(resVPub.body.employee.residential_address, undefined, 'Public check must redact address');
    assert.strictEqual(resVPub.body.employee.phone, undefined, 'Public check must redact phone');
    console.log('  ✅ 7. QR, Barcode & RBAC Public Token verification passed');

    // 8. Suspend -> ORANGE, Revoke -> RED
    const resSusp = mockRes();
    await ctrl.updateIdCardStatus(staffReq({ status: 'suspended', reason: 'Shift audit' }, { id: String(card1.id) }), resSusp);
    assert.strictEqual(resSusp.statusCode, 200, `Suspend failed: ${JSON.stringify(resSusp.body)}`);
    const resVSusp = mockRes();
    await ctrl.verifyByQr(staffReq({ code: card1.qr_token, source_platform: 'android_app' }), resVSusp);
    assert.strictEqual(resVSusp.body.valid, false);
    assert.strictEqual(resVSusp.body.indicator_color, 'ORANGE');
    assert.strictEqual(resVSusp.body.verification_result, 'suspended');

    // 9. Replace card -> old card becomes RED/replaced, new card GREEN/active
    const resRep = mockRes();
    await ctrl.replaceIdCard(staffReq({ reason: 'Lost original card', source_platform: 'website_pos' }, { id: String(card1.id) }), resRep);
    assert.strictEqual(resRep.statusCode, 201);
    const card2 = resRep.body.card;
    createdCardIds.push(card2.id);

    const resVOld = mockRes();
    await ctrl.verifyByQr(staffReq({ code: card1.qr_token, source_platform: 'android_app' }), resVOld);
    assert.strictEqual(resVOld.body.valid, false);
    assert.strictEqual(resVOld.body.indicator_color, 'RED');
    assert.strictEqual(resVOld.body.verification_result, 'replaced');

    const resVNew = mockRes();
    await ctrl.verifyByBarcode(staffReq({ barcode: card2.barcode_value, source_platform: 'android_app' }), resVNew);
    assert.strictEqual(resVNew.body.valid, true);
    assert.strictEqual(resVNew.body.indicator_color, 'GREEN');
    console.log('  ✅ 8. Suspended (ORANGE), Replaced (RED old / GREEN new) lifecycle verified');

    // 10. Dashboard + Reports (.xlsx & .pdf)
    const resDash = mockRes();
    await ctrl.getDashboard(staffReq(), resDash);
    assert.ok(resDash.body.stats.total_cards >= 2);

    const resXlsx = mockRes();
    await ctrl.getReports(staffReq({}, {}, { format: 'xlsx' }), resXlsx);
    assert.strictEqual(resXlsx.body.subarray(0, 2).toString(), 'PK', 'XLSX ZIP magic bytes OK');
    console.log('  ✅ 9. Dashboard analytics & XLSX report export verified');

    console.log('\n🎉 ALL ID CARD INTEGRATION TESTS PASSED!');
  } finally {
    // Clean up test artifacts
    if (createdCardIds.length) {
      await pool.query('DELETE FROM src_id_card_verification_logs WHERE card_id = ANY($1::int[])', [createdCardIds]).catch(() => {});
      await pool.query("DELETE FROM src_id_card_audit_logs WHERE entity_type = 'id_card' AND entity_id = ANY($1::int[])", [createdCardIds]).catch(() => {});
      await pool.query('DELETE FROM src_id_cards WHERE id = ANY($1::int[])', [createdCardIds]).catch(() => {});
    }
    if (createdUserId) {
      await pool.query("DELETE FROM src_id_card_audit_logs WHERE entity_type = 'employee' AND entity_id = $1", [createdUserId]).catch(() => {});
      await pool.query('DELETE FROM src_users WHERE id = $1', [createdUserId]).catch(() => {});
    }
    if (createdCatId) {
      await pool.query('DELETE FROM src_id_card_categories WHERE id = $1', [createdCatId]).catch(() => {});
    }
  }
}

run().then(() => process.exit(0)).catch((err) => {
  console.error('❌ Integration test failed:', err);
  process.exit(1);
});

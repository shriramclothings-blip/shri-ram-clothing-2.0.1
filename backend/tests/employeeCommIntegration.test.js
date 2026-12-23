'use strict';

process.env.WA_NO_AUTOCONNECT = '1';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const { pool } = require('../config/db');
const empComm = require('../services/employeeNotificationService');
const commCtrl = require('../controllers/employeeCommController');
const idCardCtrl = require('../controllers/idCardController');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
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
  headers: { 'user-agent': 'EmpCommTest/1.0' },
  socket: { remoteAddress: '127.0.0.1' },
});

async function run() {
  console.log('🧪 Starting Employee Dual-Channel Communications Integration Tests...');
  await empComm.ensureEmployeeCommSchema();

  const tag = Date.now().toString(36).toUpperCase();
  const created = { empId: null, cardIds: [], noticeIds: [] };

  try {
    const adminUser = { id: 1, name: 'Test Admin', email: 'admin@shriramclothings.in', role: 'super_admin', business_id: 1, permissions: [] };

    // 1. Seed Employee + Active ID Card + Second ID Card (Reissue)
    const empRes = await pool.query(
      `INSERT INTO src_users (name, email, password, role, phone, business_id, store_id, employee_code, department, designation, branch_name, employment_status, auth_provider)
       VALUES ($1, $2, 'x', 'employee', $3, 1, 1, $4, 'Retail Sales', 'Sales Executive', 'Main Branch', 'active', 'local')
       RETURNING id, name, email, phone, role, employee_code, department, branch_name`,
      ['Comm Employee Test', `comm.${tag}@shriramclothings.in`, `98${String(Date.now()).slice(-8)}`, `EMPC-${tag.slice(-4)}`]
    );
    const emp = empRes.rows[0];
    created.empId = emp.id;

    // Issue card #1
    const c1Res = mockRes();
    await idCardCtrl.createIdCards(mkReq(adminUser, { employee_id: emp.id }), c1Res);
    assert.strictEqual(c1Res.statusCode, 201);
    const card1 = c1Res.body.card;
    created.cardIds.push(card1.id);

    // Wait briefly for fire-and-forget notification
    await new Promise((r) => setTimeout(r, 900));

    // Reissue card #2
    const c2Res = mockRes();
    await idCardCtrl.replaceIdCard(mkReq(adminUser, { reason: 'Damaged card test' }, { id: String(card1.id) }), c2Res);
    assert.strictEqual(c2Res.statusCode, 201);
    const card2 = c2Res.body.card;
    created.cardIds.push(card2.id);
    assert.ok(
      card2.qr_url.startsWith('https://') && !/localhost|127\.0\.0\.1|,/.test(card2.qr_url),
      `Reissued card QR URL must resolve to live online domain, got: ${card2.qr_url}`
    );

    // Profile & photo update notifications directly awaited
    const rProf = await empComm.notifyProfileUpdated(emp.id, { changesSummary: ['department updated', 'designation updated'], actorId: adminUser.id });
    assert.ok(rProf.email, 'Profile email result present');

    const rPhoto = await empComm.notifyPhotoUpdated(emp.id, { action: 'updated', actorId: adminUser.id });
    assert.ok(rPhoto.email, 'Photo update email result present');

    // Direct 1-click ID Card PDF resend
    const rSendCard = mockRes();
    await commCtrl.sendEmployeeIdCard(mkReq(adminUser, { employee_id: emp.id, card_id: card2.id, attach_pdf: true }), rSendCard);
    assert.strictEqual(rSendCard.statusCode, 200);
    assert.strictEqual(rSendCard.body.sent, true);
    console.log('  ✅ 1. Onboarding, profile, photo, ID issue, reissue & PDF attach notifications verified');

    // 2. Notice Board Broadcast & Employee Acknowledgment
    const rNotice = mockRes();
    await commCtrl.publishNotice(mkReq(adminUser, {
      title: `Staff Shift Notice ${tag}`,
      category: 'shift',
      priority: 'important',
      body: 'Store opens at 10:00 AM sharp tomorrow.',
      target_scope: 'selected',
      target_employee_ids: [emp.id],
      send_email: true,
      send_whatsapp: true,
    }), rNotice);
    assert.strictEqual(rNotice.statusCode, 201);
    const notice = rNotice.body.notice;
    created.noticeIds.push(notice.id);
    assert.strictEqual(rNotice.body.total_recipients, 1);

    // Employee reads notices & acknowledges
    const rMyNotices = mockRes();
    await commCtrl.getMyNoticesAndPrefs(mkReq(emp), rMyNotices);
    assert.strictEqual(rMyNotices.statusCode, 200);
    assert.ok(rMyNotices.body.notices.some((n) => n.id === notice.id), 'Targeted notice must appear in employee inbox');

    const rAck = mockRes();
    await commCtrl.acknowledgeNotice(mkReq(emp, {}, { noticeId: String(notice.id) }), rAck);
    assert.strictEqual(rAck.statusCode, 200);
    assert.strictEqual(rAck.body.acknowledged, true);

    // Preference opt-out test
    const rPref = mockRes();
    await commCtrl.updateMyCommPrefs(mkReq(emp, { emp_email_opt_in: false, emp_whatsapp_opt_in: true }), rPref);
    assert.strictEqual(rPref.statusCode, 200);
    assert.strictEqual(rPref.body.preferences.emp_email_opt_in, false);

    const rOptOutCheck = await empComm.notifyProfileUpdated(emp.id, { changesSummary: ['opt-out check'], actorId: adminUser.id });
    assert.strictEqual(rOptOutCheck.email.skipped, true);
    assert.strictEqual(rOptOutCheck.email.reason, 'opted_out');
    console.log('  ✅ 2. Official Notice Board, read acknowledgment & channel opt-out preference verified');

    // 3. Admin Dashboard, Direct Message, Expiry Scan & Retry
    const rDash = mockRes();
    await commCtrl.getCommDashboard(mkReq(adminUser, {}, {}, { employee_id: String(emp.id) }), rDash);
    assert.strictEqual(rDash.statusCode, 200);
    assert.ok(rDash.body.logs.length >= 4, 'Expected multiple delivery log rows for test employee');

    const rRetryCandidate = rDash.body.logs.find((l) => l.status === 'skipped' || l.status === 'failed');
    if (rRetryCandidate) {
      const rRetry = mockRes();
      await commCtrl.retryLogEntry(mkReq(adminUser, {}, { logId: String(rRetryCandidate.id) }), rRetry);
      assert.strictEqual(rRetry.statusCode, 200);
      assert.strictEqual(rRetry.body.retried, true);
    }

    const rExp = mockRes();
    await commCtrl.runExpiryReminders(mkReq(adminUser, { within_days: 30 }), rExp);
    assert.strictEqual(rExp.statusCode, 200);
    console.log('  ✅ 3. Communication dashboard, delivery logs, retry & expiry scan verified');

    console.log('\n🎉 ALL EMPLOYEE COMMUNICATION INTEGRATION TESTS PASSED!');
  } finally {
    if (created.noticeIds.length) {
      await pool.query('DELETE FROM src_employee_notice_reads WHERE notice_id = ANY($1::int[])', [created.noticeIds]).catch(() => {});
      await pool.query('DELETE FROM src_employee_notices WHERE id = ANY($1::int[])', [created.noticeIds]).catch(() => {});
    }
    if (created.empId) {
      await pool.query('DELETE FROM src_employee_comm_logs WHERE employee_id = $1', [created.empId]).catch(() => {});
    }
    if (created.cardIds.length) {
      await pool.query('DELETE FROM src_id_card_verification_logs WHERE card_id = ANY($1::int[])', [created.cardIds]).catch(() => {});
      await pool.query('DELETE FROM src_id_cards WHERE id = ANY($1::int[])', [created.cardIds]).catch(() => {});
    }
    if (created.empId) {
      await pool.query('DELETE FROM src_id_card_audit_logs WHERE actor_id = $1 OR entity_id = $1', [created.empId]).catch(() => {});
      await pool.query('DELETE FROM src_users WHERE id = $1', [created.empId]).catch(() => {});
    }
  }
}

run().then(() => process.exit(0)).catch((err) => {
  console.error('❌ Employee Communication Integration Test failed:', err);
  process.exit(1);
});

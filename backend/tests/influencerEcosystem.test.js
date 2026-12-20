'use strict';
require('dotenv').config();
const assert = require('assert');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const BASE = 'http://localhost:5000';
const API = `${BASE}/api`;

async function req(method, path, { token, body, redirect = 'manual' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, headers: res.headers, data };
}

(async () => {
  let adminToken = '';
  let infToken = '';
  let createdInfId = null;
  let createdUserId = null;
  let createdCampaignId = null;
  let createdProductId = null;
  let createdOrderId = null;
  const suffix = Date.now();
  const infEmail = `test.inf.${suffix}@shriramclothings.test`;

  try {
    console.log('1. Authenticating active super_admin...');
    const admRes = await pool.query(
      `SELECT id, role FROM src_users WHERE role IN ('super_admin','admin') AND is_banned = FALSE ORDER BY (role='super_admin') DESC LIMIT 1`
    );
    assert(admRes.rows.length > 0, 'Active super_admin/admin required');
    adminToken = jwt.sign({ id: admRes.rows[0].id, role: admRes.rows[0].role }, process.env.JWT_SECRET, { expiresIn: '2h' });

    console.log('2. Creating influencer (verifies src_users_role_check allows influencer + JSON string social_profiles + auto personal link + Welcome WA & Email logs)...');
    const createRes = await req('POST', '/influencer/admin/influencers', {
      token: adminToken,
      body: {
        name: `Test Creator ${suffix}`,
        display_name: `Creator ${suffix}`,
        email: infEmail,
        phone: '919876500112',
        username: `creator_${suffix}`,
        password: 'TestInfPass@123',
        commission_type: 'percentage',
        commission_rate: 10,
        promo_code: `RAM${String(suffix).slice(-5)}`,
        social_profiles: JSON.stringify([{ platform: 'instagram', handle: `@creator_${suffix}`, url: 'https://instagram.com/test' }]),
      },
    });
    assert.strictEqual(createRes.status, 201, `createInfluencer failed (${createRes.status}): ${JSON.stringify(createRes.data)}`);
    createdInfId = createRes.data.profile.id;
    createdUserId = createRes.data.user.id;
    assert.strictEqual(createRes.data.user.role, 'influencer');
    assert(createRes.data.personal_link && createRes.data.personal_link.includes('/inf/r/'), 'Auto personal referral link must be generated');
    assert(!createRes.data.personal_link.includes('onrender.com') && !createRes.data.personal_link.includes('localhost'), `Personal link must use public frontend URL, got: ${createRes.data.personal_link}`);
    infToken = jwt.sign({ id: createdUserId, role: 'influencer' }, process.env.JWT_SECRET, { expiresIn: '2h' });

    console.log('3. Testing Personal Referral Link Redirect (?inf_ref + ?inf_sess) & Dual Send Link...');
    const linksRes = await req('GET', `/influencer/admin/links?influencer_id=${createdInfId}`, { token: adminToken });
    assert.strictEqual(linksRes.status, 200);
    assert((linksRes.data.links || []).length >= 1);
    const link = linksRes.data.links[0];
    assert(link.short_url && link.short_url.includes('/inf/r/') && !link.short_url.includes('onrender.com'), `Backend listLinks short_url must use frontend URL, got: ${link.short_url}`);

    const myLinksRes = await req('GET', '/influencer/me/links', { token: infToken });
    assert.strictEqual(myLinksRes.status, 200);
    assert(myLinksRes.data.links[0]?.short_url && !myLinksRes.data.links[0].short_url.includes('onrender.com'));

    const redirRes = await req('GET', `${BASE}/inf/r/${link.ref_code}`, { redirect: 'manual' });
    assert.strictEqual(redirRes.status, 302);
    const location = redirRes.headers.get('location') || '';
    assert(location.includes(`inf_ref=${link.ref_code}`), `Redirect missing inf_ref: ${location}`);
    assert(location.includes('inf_sess=sess_'), `Redirect missing inf_sess: ${location}`);
    const sessToken = new URL(location).searchParams.get('inf_sess');

    const sendLinkRes = await req('POST', `/influencer/admin/influencers/${createdInfId}/send-referral-link`, {
      token: adminToken,
      body: { link_id: link.id, custom_note: 'Share on Instagram Reels!' },
    });
    assert.strictEqual(sendLinkRes.status, 200);

    const selfSendRes = await req('POST', '/influencer/me/send-my-link', {
      token: infToken,
      body: { link_id: link.id },
    });
    assert.strictEqual(selfSendRes.status, 200);

    console.log('4. Testing Campaign Creation, Influencer Assignment & Dual Notification...');
    const campRes = await req('POST', '/influencer/admin/campaigns', {
      token: adminToken,
      body: { name: `Test Festive ${suffix}`, status: 'active', commission_type: 'percentage', commission_rate: 12 },
    });
    assert.strictEqual(campRes.status, 201);
    createdCampaignId = campRes.data.campaign.id;

    const assignRes = await req('POST', `/influencer/admin/campaigns/${createdCampaignId}/assign`, {
      token: adminToken,
      body: { influencer_ids: [createdInfId] },
    });
    assert.strictEqual(assignRes.status, 200);
    assert.strictEqual(assignRes.data.assigned, 1);

    console.log('5. Testing Attributed Commission -> Approval -> Withdrawal Race Guard -> Withdrawal Update...');
    // Wait briefly for async click/session insert from redirect
    await new Promise((r) => setTimeout(r, 400));
    const oRes = await pool.query(
      `INSERT INTO src_orders (user_id, order_id, total, subtotal, status, payment_method, payment_status, full_name, mobile, email, address, city, state, pincode, inf_session_token, inf_influencer_id, inf_link_id)
       VALUES ($1, $2, 1000, 1000, 'confirmed', 'cod', 'pending', 'Buyer', '9999999999', 'buyer@test.local', 'Addr', 'City', 'GJ', '395003', $3, $4, $5) RETURNING id`,
      [admRes.rows[0].id, `ORDINF${suffix}`, sessToken, createdInfId, link.id]
    );
    createdOrderId = oRes.rows[0].id;

    const { attributeConversion, aggregateDailyStats, cancelOrderCommissions } = require('../controllers/influencerController');
    const conv = await attributeConversion(createdOrderId, 1000, sessToken, '127.0.0.1');
    assert(conv && conv.id, 'Conversion must be attributed');

    const approveConv = await req('PATCH', `/influencer/admin/conversions/${conv.id}`, {
      token: adminToken,
      body: { status: 'approved', reason: 'Verified test conversion' },
    });
    assert.strictEqual(approveConv.status, 200);

    // Withdrawal 1: partial ₹60 (valid out of ₹100 approved commission)
    const wd1 = await req('POST', '/influencer/me/withdrawal-request', {
      token: infToken,
      body: { amount: 60, payment_method: 'upi', payment_details: { upi_id: 'creator@upi' } },
    });
    assert.strictEqual(wd1.status, 201);
    const wdId = wd1.data.request.id;

    // Move to 'processing' — must verify $1::text SQL cast works cleanly
    const wdProc = await req('PATCH', `/influencer/admin/withdrawal-requests/${wdId}`, {
      token: adminToken,
      body: { status: 'processing', admin_note: 'Batch queued' },
    });
    assert.strictEqual(wdProc.status, 200);

    // Try double-withdrawing ₹60 while ₹60 is 'processing' -> MUST fail with 400 (only ₹40 left!)
    const wdOver = await req('POST', '/influencer/me/withdrawal-request', {
      token: infToken,
      body: { amount: 60, payment_method: 'upi' },
    });
    assert.strictEqual(wdOver.status, 400, 'Over-withdrawal during processing must be rejected');

    // Mark paid with UTR
    const wdPaid = await req('PATCH', `/influencer/admin/withdrawal-requests/${wdId}`, {
      token: adminToken,
      body: { status: 'paid', transaction_ref: `UTR${suffix}`, admin_note: 'Paid' },
    });
    assert.strictEqual(wdPaid.status, 200);

    console.log('6. Testing Daily Digest Dispatch, Comm Audit Logs, Aggregate Stats & Cancellation Reversal...');
    const dailyRes = await req('POST', '/influencer/admin/send-daily-updates', {
      token: adminToken,
      body: { influencer_id: createdInfId, force: true },
    });
    assert.strictEqual(dailyRes.status, 200);
    assert.strictEqual(dailyRes.data.summary.total, 1);

    const commLogsRes = await req('GET', `/influencer/admin/influencers/${createdInfId}/communications`, { token: adminToken });
    assert.strictEqual(commLogsRes.status, 200);
    const evts = new Set((commLogsRes.data.logs || []).map((l) => l.event_type));
    assert(evts.has('welcome'), 'Welcome event logged');
    assert(evts.has('referral_link_sent'), 'Referral link event logged');
    assert(evts.has('commission_earned'), 'Commission earned event logged');
    assert(evts.has('withdrawal_paid'), 'Withdrawal paid event logged');
    assert(evts.has('daily_digest'), 'Daily digest event logged');

    // Create second conversion on new order and verify cancelOrderCommissions cancels it cleanly
    const oRes2 = await pool.query(
      `INSERT INTO src_orders (user_id, order_id, total, subtotal, status, payment_method, payment_status, full_name, mobile, email, address, city, state, pincode)
       VALUES ($1, $2, 500, 500, 'confirmed', 'cod', 'pending', 'Buyer2', '9999999999', 'buyer2@test.local', 'Addr', 'City', 'GJ', '395003') RETURNING id`,
      [admRes.rows[0].id, `ORDCANC${suffix}`]
    );
    const ord2Id = oRes2.rows[0].id;
    const conv2Res = await pool.query(
      `INSERT INTO src_inf_conversions (conversion_uid, order_id, influencer_id, link_id, order_total, eligible_total, commission_type, commission_rate, commission_amount, idempotency_key, status)
       VALUES ($1,$2,$3,$4,500,500,'percentage',10,50,$5,'pending') RETURNING id`,
      [`conv_c_${suffix}`, ord2Id, createdInfId, link.id, `cancel_key_${suffix}`]
    );
    const cancelHook = await cancelOrderCommissions(ord2Id, 'Test order cancelled', admRes.rows[0].id);
    assert.strictEqual(cancelHook.updated, 1);
    const c2Status = await pool.query('SELECT status FROM src_inf_conversions WHERE id=$1', [conv2Res.rows[0].id]);
    assert.strictEqual(c2Status.rows[0].status, 'cancelled');

    await pool.query('DELETE FROM src_inf_conversions WHERE id=$1', [conv2Res.rows[0].id]);
    await pool.query('DELETE FROM src_orders WHERE id=$1', [ord2Id]);
    await aggregateDailyStats();

    console.log('\n✅ ALL INFLUENCER ROLE CHECK, REFERRAL LINKS, DUAL WHATSAPP+EMAIL & PAYOUT TESTS PASSED!');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    try {
      if (createdOrderId) {
        await pool.query('DELETE FROM src_inf_conversions WHERE order_id=$1', [createdOrderId]).catch(() => {});
        await pool.query('DELETE FROM src_orders WHERE id=$1', [createdOrderId]).catch(() => {});
      }
      if (createdProductId) await pool.query('DELETE FROM src_products WHERE id=$1', [createdProductId]).catch(() => {});
      if (createdCampaignId) await pool.query('DELETE FROM src_inf_campaigns WHERE id=$1', [createdCampaignId]).catch(() => {});
      if (createdInfId) {
        await req('DELETE', `/influencer/admin/influencers/${createdInfId}/hard`, {
          token: adminToken,
          body: { reason: 'Automated E2E cleanup', confirm_name: `Creator ${suffix}` },
        }).catch(() => {});
      } else if (createdUserId) {
        await pool.query('DELETE FROM src_users WHERE id=$1', [createdUserId]).catch(() => {});
      }
      console.log('   Cleaned up synthetic influencer test records.');
    } finally {
      process.exit(process.exitCode || 0);
    }
  }
})();

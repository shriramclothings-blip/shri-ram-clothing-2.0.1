/**
 * YouPI-PG V2 Express Routes — Shri Ram Clothings
 * Mounted at /api/youpi
 */

'use strict';

const express = require('express');
const crypto = require('crypto');
const axios = require('axios');
const router = express.Router();
const { pool } = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');
const { getEffectiveBusinessId } = require('../middleware/tenant');
const { getBrandByBusinessId } = require('../services/tenantBrandContext');
const core = require('../services/youpiPgCore');
const youpi = require('../services/youpiPgService');
const EmployeePrivilegeService = require('../services/EmployeePrivilegeService');
const { resolveAuthoritativeOrderItems, generateOrderId } = require('../controllers/orderController');
const { getPublicSiteUrl, getPublicBackendUrl } = require('../utils/publicUrls');

const adminGuard = [auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin')];

function getBusinessId(req) {
  return Number(getEffectiveBusinessId(req) || 1) || 1;
}

function getIP(req) {
  const cf = req.headers['cf-connecting-ip'];
  const fwd = req.headers['x-forwarded-for'];
  let ip = cf || (fwd ? fwd.split(',')[0].trim() : null) || req.headers['x-real-ip'] || req.socket?.remoteAddress || '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip.slice(0, 60);
}

function maskSecret(val) {
  if (!val) return '';
  const s = String(val);
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 4)}••••••••${s.slice(-4)}`;
}

// ── 1. PUBLIC CONFIG & HEALTH ────────────────────────────────────────────────

router.get('/public-config', async (req, res) => {
  try {
    const config = await youpi.getPublicConfig(getBusinessId(req));
    res.json(config);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/health', async (req, res) => {
  try {
    const health = await youpi.getObserverHealth(getBusinessId(req));
    res.json({ ok: true, ...health });
  } catch (err) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// ── 2. WHITE-LABEL UNIVERSAL EMBED SCRIPT (sr-pay.js) ────────────────────────
router.get('/sdk/sr-pay.js', async (req, res) => {
  const biz = getBusinessId(req);
  const brand = await getBrandByBusinessId(biz);
  const backendUrl = getPublicBackendUrl() || `${req.protocol}://${req.get('host')}`;
  const siteUrl = brand.isPrimary ? (getPublicSiteUrl() || 'https://shriramclothings.in') : brand.website;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(`/* ${brand.shortName} — Direct UPI Checkout SDK (powered by YouPI-PG V2) */
(function (w) {
  if (w.__SR_PAY_INIT__) return;
  w.__SR_PAY_INIT__ = true;
  var API_BASE = ${JSON.stringify(backendUrl)} + '/api/youpi';
  var SITE_URL = ${JSON.stringify(siteUrl)};
  function openUrl(session, opts) {
    var url = session.externalCheckoutUrl || (SITE_URL + '/checkout');
    if (opts && typeof opts.onSession === 'function') opts.onSession(session);
    w.dispatchEvent(new CustomEvent('youpi:session:created', { detail: session }));
    if (session.externalCheckoutUrl && (!opts || opts.redirect !== false)) {
      w.location.href = session.externalCheckoutUrl;
    }
    return url;
  }
  w.SRPay = {
    version: '2.0.0',
    apiBase: API_BASE,
    getConfig: function () { return fetch(API_BASE + '/public-config').then(function (r) { return r.json(); }); },
    getState: function (sessionId) { return fetch(API_BASE + '/sessions/' + encodeURIComponent(sessionId) + '/state').then(function (r) { return r.json(); }); },
    markPaid: function (sessionId) { return fetch(API_BASE + '/sessions/' + encodeURIComponent(sessionId) + '/payment-done', { method: 'POST' }).then(function (r) { return r.json(); }); },
    submitUtr: function (sessionId, utr) {
      return fetch(API_BASE + '/sessions/' + encodeURIComponent(sessionId) + '/submit-utr', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ utr: utr })
      }).then(function (r) { return r.json(); });
    },
    cancel: function (sessionId, reason) {
      return fetch(API_BASE + '/sessions/' + encodeURIComponent(sessionId) + '/cancel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: reason || 'Cancelled' })
      }).then(function (r) { return r.json(); });
    },
    pay: function (opts) {
      if (opts && opts.checkoutUrl) return openUrl({ externalCheckoutUrl: opts.checkoutUrl }, opts);
      return Promise.resolve(opts);
    }
  };
  w.Youpi = w.SRPay;
})(window);
`);
});

// ── 3. WEBSITE CHECKOUT INITIATE (Server-Authoritative Order + YouPI Session) ─
router.post('/website/initiate', auth, async (req, res) => {
  const {
    items, subtotal, discount_amount = 0, total, coupon_code,
    delivery_charge = 0, free_delivery_applied = false,
    full_name, mobile, email, address, city, state, pincode, landmark, notes,
  } = req.body || {};

  if (!items?.length || !full_name || !mobile || !address) {
    return res.status(400).json({ message: 'Missing required order fields' });
  }

  const businessId = getBusinessId(req);
  const client = await pool.connect();
  let order = null;
  let computedTotal = 0;

  try {
    await client.query('BEGIN');

    // Verify YouPI is enabled & configured before creating order
    const settings = await youpi.getSettings(businessId);
    if (!settings.enabled) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'Direct UPI (YouPI-PG) payment is currently disabled.' });
    }
    if (settings.mode === 'builtin') {
      const activeVpa = youpi.resolveActiveVpa(settings);
      if (!core.isValidVpa(activeVpa.vpa)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'UPI ID is not configured yet. Please contact the store or choose another payment method.' });
      }
    }

    const { resolved: authoritativeItems, serverSubtotal } = await resolveAuthoritativeOrderItems(client, items, businessId);
    const computedSubtotal = serverSubtotal > 0 ? serverSubtotal : Number(subtotal || 0);

    // Server-authoritative Employee Privilege check (exact match to Paytm/COD flow)
    let empElig = null;
    let empCalc = null;
    let effectiveCoupon = coupon_code || null;
    let computedDisc = Math.max(0, Number(discount_amount || 0));
    let empBenefitUserId = null;
    let empBenefitCardId = null;
    let empBenefitCode = null;
    let empDiscountPct = 0;
    let empDiscountAmt = 0;
    let discountType = coupon_code ? 'coupon' : null;

    if (req.user?.id && EmployeePrivilegeService.isVerifiedEmployeeRole(req.user.role)) {
      empElig = await EmployeePrivilegeService.evaluateEmployeeEligibility(client, req.user.id, { channel: 'website' });
      if (empElig.eligible) {
        empCalc = await EmployeePrivilegeService.calculateDiscountForItems(client, empElig, authoritativeItems, { couponCode: coupon_code });
        if (empCalc.applied && empCalc.discount_amount > 0) {
          empBenefitUserId = empElig.employee.id;
          empBenefitCardId = empElig.card?.id || null;
          empBenefitCode = empElig.employee.employee_code || `EMP-${String(empElig.employee.id).padStart(5, '0')}`;
          empDiscountPct = empCalc.discount_percent;
          empDiscountAmt = empCalc.discount_amount;
          discountType = 'employee_privilege';
          if (empCalc.coupon_blocked) {
            effectiveCoupon = null;
            computedDisc = empDiscountAmt;
          } else {
            computedDisc = Math.min(computedSubtotal, empDiscountAmt + (coupon_code ? Number(discount_amount || 0) : 0));
          }
        }
      }
    }

    const computedShip = free_delivery_applied ? 0 : Math.max(0, Number(delivery_charge || 0));
    computedTotal = Math.max(1, computedSubtotal - computedDisc + computedShip);
    const infSessionToken = req.headers['x-inf-session'] || req.body.inf_session_token || null;

    const orderPrefix = businessId === 3 ? 'SNX' : undefined;
    const baseOrderId = generateOrderId(orderPrefix);
    for (let attempt = 0; attempt < 5; attempt++) {
      const tryId = attempt === 0 ? baseOrderId : generateOrderId(orderPrefix);
      try {
        const orderRes = await client.query(
          `INSERT INTO src_orders (
            business_id, order_id, user_id, subtotal, discount_amount, total, coupon_code,
            free_delivery_applied, delivery_charge, payment_method, payment_status,
            full_name, mobile, email, address, city, state, pincode, landmark, notes, status,
            inf_session_token, employee_benefit_user_id, employee_benefit_card_id, employee_benefit_code,
            employee_discount_percent, employee_discount_amount, discount_type
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'youpi_upi','pending',$10,$11,$12,$13,$14,$15,$16,$17,$18,'pending',$19,$20,$21,$22,$23,$24,$25)
          RETURNING *`,
          [
            businessId, tryId, req.user.id, computedSubtotal, computedDisc, computedTotal, effectiveCoupon,
            Boolean(free_delivery_applied), computedShip,
            full_name, mobile, email || req.user.email, address, city, state, pincode,
            landmark || null, notes || null, infSessionToken,
            empBenefitUserId, empBenefitCardId, empBenefitCode, empDiscountPct, empDiscountAmt, discountType,
          ]
        );
        order = orderRes.rows[0];
        break;
      } catch (insertErr) {
        if (insertErr.code === '23505' && attempt < 4) continue;
        throw insertErr;
      }
    }

    if (empBenefitUserId && empCalc?.applied) {
      await EmployeePrivilegeService.recordPrivilegeTransaction(client, {
        employee: empElig.employee,
        card: empElig.card,
        orderId: order.id,
        orderRef: order.order_id,
        purchaseChannel: 'website',
        calculation: { ...empCalc, final_payable_amount: computedTotal },
        verificationMethod: 'account_login',
        paymentStatus: 'pending',
        ipAddress: getIP(req),
      });
    }

    for (const item of authoritativeItems) {
      await client.query(
        `INSERT INTO src_order_items (order_id, product_id, variant_id, title, size, color, color_hex, sku, barcode, price, quantity, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [order.id, item.product_id, item.variant_id, item.title, item.size, item.color, item.color_hex, item.sku, item.barcode, item.price, item.quantity, item.image_url]
      );
    }

    await client.query('DELETE FROM src_cart WHERE user_id = $1', [req.user.id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }

  try {
    const brand = await getBrandByBusinessId(businessId);
    const siteUrl = (brand.isPrimary ? (getPublicSiteUrl() || 'https://shriramclothings.in') : brand.website).replace(/\/+$/, '');
    const session = await youpi.createPaymentSession({
      businessId,
      source: 'website',
      orderId: order.id,
      orderRef: order.order_id,
      userId: req.user.id,
      customerName: full_name,
      customerPhone: mobile,
      customerEmail: email || req.user.email,
      amountRupees: computedTotal,
      method: 'UPI',
      returnUrl: `${siteUrl}/order-success?orderId=${order.id}`,
      metadata: { orderRef: order.order_id, channel: 'website' },
    });
    res.status(201).json({ order, session });
  } catch (err) {
    // Mark order failed if session creation failed (so admin sees clean state)
    await pool.query(
      `UPDATE src_orders SET payment_status='failed', youpi_status='INITIATION_FAILED', updated_at=NOW() WHERE id=$1`,
      [order.id]
    ).catch(() => {});
    res.status(err.status || 500).json({ message: err.message || 'Could not start UPI payment session' });
  }
});

// ── 4. SESSION LIFECYCLE ENDPOINTS ───────────────────────────────────────────

router.get('/sessions/:id/state', async (req, res) => {
  try {
    await youpi.ensureSchema();
    const sRes = await pool.query('SELECT * FROM src_youpi_sessions WHERE id = $1 LIMIT 1', [req.params.id]);
    if (!sRes.rows.length) return res.status(404).json({ message: 'Payment session not found' });
    const session = sRes.rows[0];
    const settings = await youpi.getSettings(session.business_id);
    const serialized = await youpi.serializeSession(session, settings, { includeQrSvg: req.query.qr !== '0' });
    serialized.serverHealth = await youpi.getObserverHealth(session.business_id);
    res.json(serialized);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/qr/:id.svg', async (req, res) => {
  try {
    await youpi.ensureSchema();
    const sRes = await pool.query('SELECT * FROM src_youpi_sessions WHERE id = $1 LIMIT 1', [req.params.id]);
    if (!sRes.rows.length) return res.status(404).send('Not found');
    const session = sRes.rows[0];
    if (!session.upi_uri) return res.status(404).send('QR unavailable');
    const settings = await youpi.getSettings(session.business_id);
    const svg = await core.buildQrSvg(session.upi_uri, {
      dark: settings.primary_color || '#0F2142',
      light: '#ffffff',
      margin: 2,
      width: Number(req.query.size) || 260,
    });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(svg);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

router.post('/sessions/:id/payment-done', async (req, res) => {
  try {
    const session = await youpi.markPaymentDone(req.params.id);
    res.json(session);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/sessions/:id/submit-utr', async (req, res) => {
  try {
    const session = await youpi.submitCustomerUtr(req.params.id, req.body?.utr);
    res.json(session);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/sessions/:id/cancel', async (req, res) => {
  try {
    const session = await youpi.cancelSession(req.params.id, req.body?.reason);
    res.json(session);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// ── 5. POS (WEB POS, DESKTOP POS, WHATSAPP POS) ──────────────────────────────

router.post('/pos/initiate', auth, async (req, res) => {
  try {
    const {
      amount, order_ref, source = 'web_pos', method = 'UPI',
      customer_name = 'Walk-in Customer', customer_phone = null, customer_email = null,
    } = req.body || {};

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ message: 'Valid positive amount is required' });
    }
    const orderRef = order_ref || `POS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const session = await youpi.createPaymentSession({
      businessId: getBusinessId(req),
      source,
      orderRef,
      userId: req.user?.id || null,
      customerName: customer_name,
      customerPhone: customer_phone,
      customerEmail: customer_email,
      amountRupees: amount,
      method,
      bypassQueue: true, // In-store POS counter gets instant QR without blocking behind online queue
      metadata: { cashierId: req.user?.id, cashierName: req.user?.name, channel: source },
    });
    res.status(201).json({ session });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/pos/:id/confirm-counter', auth, async (req, res) => {
  try {
    const { decision = 'verified', utr = null, note = 'Confirmed at POS counter' } = req.body || {};
    const session = await youpi.adminDecideSession(req.params.id, {
      decision,
      utr,
      note,
      actorId: req.user?.id || null,
    });
    res.json({ session });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/pos/stand-qr', auth, async (req, res) => {
  try {
    const html = await youpi.buildBrandedStandHtml(getBusinessId(req), {
      amount: req.query.amount || null,
      mode: req.query.amount ? '04' : '02',
      label: req.query.label || 'Official Counter Payment QR',
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    res.status(err.status || 500).send(err.message);
  }
});

// ── 6. EXTERNAL YouPI-PG WEBHOOK (NO AUTH — RAW BODY HMAC-SHA256 VERIFIED) ───

router.post('/webhook', async (req, res) => {
  try {
    const rawBodyBuffer = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const result = await youpi.handleExternalWebhook({ rawBodyBuffer, headers: req.headers });
    res.status(200).json(result);
  } catch (err) {
    res.status(err.status || 401).json({ error: err.message });
  }
});

// ── 7. TRI-CHANNEL OBSERVERS (ANDROID APK / GOOGLE MESSAGES / GMAIL) ─────────

async function verifyObserverAuth(req) {
  await youpi.ensureSchema();
  const businessId = getBusinessId(req);
  const settings = await youpi.getSettings(businessId);

  // Check HMAC Android Device Signature
  const deviceId = req.headers['x-device-id'];
  const signature = req.headers['x-observer-signature'] || req.headers['x-signature'];
  if (deviceId && signature) {
    const devRes = await pool.query('SELECT * FROM src_youpi_devices WHERE id = $1 AND is_active = TRUE LIMIT 1', [deviceId]);
    if (!devRes.rows.length) return { ok: false, status: 401, message: 'Unknown or inactive observer device' };
    const dev = devRes.rows[0];
    const rawBuf = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const ts = req.headers['x-timestamp'];
    if (ts && Math.abs(Date.now() - Number(ts)) > 120000) {
      return { ok: false, status: 401, message: 'Stale observer timestamp' };
    }
    const ok = core.verifyHmacSignature(rawBuf, dev.device_secret, signature.startsWith('sha256=') ? signature : `sha256=${signature}`);
    if (!ok) return { ok: false, status: 401, message: 'Invalid observer HMAC signature' };
    return { ok: true, businessId: dev.business_id, deviceId: dev.id, source: 'ANDROID_OBSERVER' };
  }

  // Check Bearer observer token
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token && settings.observer_bearer_token && token === settings.observer_bearer_token) {
    return { ok: true, businessId, deviceId: null, source: req.body?.source || 'SMS_GATEWAY' };
  }
  return { ok: false, status: 401, message: 'Observer authentication failed' };
}

router.post('/observers/enroll', async (req, res) => {
  try {
    await youpi.ensureSchema();
    const { enrollmentSecret, deviceName = 'Android Observer', deviceModel = 'Android' } = req.body || {};
    const businessId = getBusinessId(req);
    const settings = await youpi.getSettings(businessId);
    if (!enrollmentSecret || enrollmentSecret !== settings.android_enrollment_secret) {
      return res.status(401).json({ message: 'Invalid enrollment secret' });
    }
    const deviceId = 'dev_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const deviceSecret = crypto.randomBytes(32).toString('hex');
    await pool.query(
      `INSERT INTO src_youpi_devices (id, business_id, device_name, device_model, device_secret, last_heartbeat_at)
       VALUES ($1,$2,$3,$4,$5,NOW())`,
      [deviceId, businessId, String(deviceName).slice(0, 100), String(deviceModel).slice(0, 100), deviceSecret]
    );
    res.status(201).json({ deviceId, deviceSecret, businessId });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/observers/heartbeat', async (req, res) => {
  try {
    const check = await verifyObserverAuth(req);
    if (!check.ok) return res.status(check.status).json({ message: check.message });
    if (check.deviceId) {
      await pool.query('UPDATE src_youpi_devices SET last_heartbeat_at = NOW() WHERE id = $1', [check.deviceId]);
    }
    res.json({ ok: true, timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/observers/sms', async (req, res) => {
  try {
    const check = await verifyObserverAuth(req);
    if (!check.ok) return res.status(check.status).json({ message: check.message });
    const text = req.body?.text || req.body?.message || req.body?.body || '';
    const result = await youpi.ingestObservation({
      businessId: check.businessId,
      source: check.source || 'SMS_GATEWAY',
      text,
      sender: req.body?.sender || null,
      timestamp: req.body?.timestamp || null,
      deviceId: check.deviceId,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/observers/gmail', async (req, res) => {
  try {
    const check = await verifyObserverAuth(req);
    if (!check.ok) return res.status(check.status).json({ message: check.message });
    const text = `${req.body?.subject || ''} ${req.body?.snippet || ''} ${req.body?.text || req.body?.body || ''}`.trim();
    const result = await youpi.ingestObservation({
      businessId: check.businessId,
      source: 'GMAIL',
      text,
      sender: req.body?.from || req.body?.sender || null,
      timestamp: req.body?.timestamp || null,
      deviceId: check.deviceId,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── 8. ADMIN PANEL API ───────────────────────────────────────────────────────

router.get('/admin/config', ...adminGuard, async (req, res) => {
  try {
    const reveal = req.query.reveal === '1';
    const settings = await youpi.getSettings(getBusinessId(req));
    const out = { ...settings };
    if (!reveal) {
      for (const sk of youpi.SECRET_FIELDS) {
        out[`${sk}_set`] = Boolean(out[sk]);
        if (sk === 'external_api_key' || sk === 'external_webhook_secret') {
          out[sk] = maskSecret(out[sk]);
        }
      }
    }
    const backendUrl = getPublicBackendUrl() || `${req.protocol}://${req.get('host')}`;
    out.webhook_url = `${backendUrl}/api/youpi/webhook`;
    out.observer_sms_url = `${backendUrl}/api/youpi/observers/sms`;
    out.observer_gmail_url = `${backendUrl}/api/youpi/observers/gmail`;
    out.observer_enroll_url = `${backendUrl}/api/youpi/observers/enroll`;
    out.embed_script_url = `${backendUrl}/api/youpi/sdk/sr-pay.js`;
    res.json(out);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/admin/config', ...adminGuard, async (req, res) => {
  try {
    const saved = await youpi.updateSettings(getBusinessId(req), req.body || {}, req.user?.id);
    const out = { ...saved };
    for (const sk of ['external_api_key', 'external_webhook_secret']) {
      out[`${sk}_set`] = Boolean(out[sk]);
      out[sk] = maskSecret(out[sk]);
    }
    res.json({ message: 'YouPI-PG settings saved successfully!', config: out });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/admin/test-connection', ...adminGuard, async (req, res) => {
  try {
    const settings = await youpi.getSettings(getBusinessId(req));
    if (settings.mode === 'external') {
      const url = (req.body?.external_api_url || settings.external_api_url || '').replace(/\/+$/, '');
      if (!url) return res.status(400).json({ ok: false, message: 'External YouPI-PG API URL is missing' });
      const r = await axios.get(`${url}/health`, { timeout: 8000 });
      return res.json({ ok: true, mode: 'external', message: `Connected to YouPI-PG server (${r.status})`, data: r.data });
    }
    const vpa = youpi.resolveActiveVpa(settings);
    if (!core.isValidVpa(vpa.vpa)) {
      return res.status(400).json({ ok: false, mode: 'builtin', message: 'Please enter a valid Payee UPI ID (e.g. yourname@okaxis) and save first.' });
    }
    const uri = core.buildUpiUri({
      payeeVpa: vpa.vpa,
      payeeName: vpa.payeeName,
      amountPaise: 100n,
      transactionRef: 'SRTEST01',
      mcc: vpa.mcc,
    });
    const qrSvg = await core.buildQrSvg(uri, { dark: settings.primary_color || '#1a1a18', width: 180 });
    res.json({ ok: true, mode: 'builtin', message: `Built-in engine ready! Verified VPA: ${vpa.vpa}`, testUri: uri, testQrSvg: qrSvg });
  } catch (err) {
    res.status(502).json({ ok: false, message: `Connection failed: ${err.message}` });
  }
});

router.get('/admin/dashboard', ...adminGuard, async (req, res) => {
  try {
    await youpi.ensureSchema();
    const biz = getBusinessId(req);
    const settings = await youpi.getSettings(biz);
    const health = await youpi.getObserverHealth(biz);

    const [statsRes, queueRes, reviewRes, devRes] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today_total,
           COUNT(*) FILTER (WHERE status IN ('RECONCILED','SUCCESS') AND created_at >= CURRENT_DATE)::int AS today_paid,
           COUNT(*) FILTER (WHERE status IN ('MANUAL_REVIEW','OBSERVED_SUCCESS'))::int AS pending_reviews,
           COUNT(*) FILTER (WHERE status IN ('ACTIVE','PROCESSING'))::int AS active_slots,
           COUNT(*) FILTER (WHERE status = 'QUEUED')::int AS queued_count,
           COALESCE(SUM(amount_paise) FILTER (WHERE status IN ('RECONCILED','SUCCESS') AND created_at >= CURRENT_DATE), 0)::bigint AS today_amount_paise
         FROM src_youpi_sessions WHERE business_id = $1`,
        [biz]
      ),
      pool.query(
        `SELECT id, order_ref, source, customer_name, amount_paise, status, queue_position, payee_vpa, expires_at, processing_expires_at, created_at
         FROM src_youpi_sessions
         WHERE business_id = $1 AND status IN ('ACTIVE','PROCESSING','QUEUED')
         ORDER BY CASE status WHEN 'PROCESSING' THEN 0 WHEN 'ACTIVE' THEN 1 ELSE 2 END, queue_position ASC, created_at ASC`,
        [biz]
      ),
      pool.query(
        `SELECT id, order_id, order_ref, source, customer_name, customer_phone, amount_paise, status, customer_utr, observed_utr, verification_tag, verification_sources, created_at
         FROM src_youpi_sessions
         WHERE business_id = $1 AND status IN ('MANUAL_REVIEW','OBSERVED_SUCCESS')
         ORDER BY created_at DESC LIMIT 50`,
        [biz]
      ),
      pool.query(
        `SELECT id, device_name, device_model, is_active, last_heartbeat_at, last_observation_at, created_at
         FROM src_youpi_devices WHERE business_id = $1 ORDER BY created_at DESC`,
        [biz]
      ),
    ]);

    const s = statsRes.rows[0] || {};
    res.json({
      stats: {
        todayTotal: Number(s.today_total || 0),
        todayPaid: Number(s.today_paid || 0),
        todayAmount: core.toRupeesString(s.today_amount_paise || 0),
        pendingReviews: Number(s.pending_reviews || 0),
        activeSlots: Number(s.active_slots || 0),
        queuedCount: Number(s.queued_count || 0),
        dailyWarningLimit: Number(settings.daily_txn_warning_limit || 20),
      },
      health,
      queue: queueRes.rows.map((r) => ({ ...r, amount: core.toRupeesString(r.amount_paise) })),
      pendingReviews: reviewRes.rows.map((r) => ({ ...r, amount: core.toRupeesString(r.amount_paise) })),
      devices: devRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/admin/sessions', ...adminGuard, async (req, res) => {
  try {
    await youpi.ensureSchema();
    const biz = getBusinessId(req);
    const { status, source, q, limit = 100 } = req.query;
    const conds = ['business_id = $1'];
    const params = [biz];
    if (status && status !== 'all') { params.push(status); conds.push(`status = $${params.length}`); }
    if (source && source !== 'all') { params.push(source); conds.push(`source = $${params.length}`); }
    if (q) {
      params.push(`%${String(q).trim()}%`);
      conds.push(`(order_ref ILIKE $${params.length} OR customer_name ILIKE $${params.length} OR customer_utr ILIKE $${params.length} OR observed_utr ILIKE $${params.length})`);
    }
    params.push(Math.min(200, Math.max(10, Number(limit) || 100)));
    const r = await pool.query(
      `SELECT * FROM src_youpi_sessions WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    );
    res.json({ sessions: r.rows.map((row) => ({ ...row, amount: core.toRupeesString(row.amount_paise) })) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/admin/sessions/:id/decision', ...adminGuard, async (req, res) => {
  try {
    const session = await youpi.adminDecideSession(req.params.id, {
      decision: req.body?.decision,
      note: req.body?.note || '',
      utr: req.body?.utr || null,
      actorId: req.user?.id || null,
    });
    res.json({ message: `Session marked ${req.body?.decision}`, session });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/admin/observations', ...adminGuard, async (req, res) => {
  try {
    await youpi.ensureSchema();
    const r = await pool.query(
      `SELECT * FROM src_youpi_observations WHERE business_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [getBusinessId(req)]
    );
    res.json({
      observations: r.rows.map((o) => ({
        ...o,
        parsed_amount: o.parsed_amount_paise ? core.toRupeesString(o.parsed_amount_paise) : null,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/admin/observations/test-sms', ...adminGuard, async (req, res) => {
  try {
    const { text, sender, simulate = true } = req.body || {};
    if (!text) return res.status(400).json({ message: 'SMS text is required' });
    const result = await youpi.ingestObservation({
      businessId: getBusinessId(req),
      source: 'SMS_GATEWAY',
      text,
      sender: sender || 'ADMIN_TEST',
      simulate: Boolean(simulate),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/admin/reconcile-csv', ...adminGuard, async (req, res) => {
  try {
    const { csvText } = req.body || {};
    if (!csvText || !String(csvText).trim()) {
      return res.status(400).json({ message: 'CSV text is required' });
    }
    const results = await youpi.reconcileBankStatementCsv(getBusinessId(req), csvText, req.user?.id || null);
    res.json(results);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/admin/devices/pairing-qr', ...adminGuard, async (req, res) => {
  try {
    const biz = getBusinessId(req);
    const settings = await youpi.getSettings(biz);
    const backendUrl = getPublicBackendUrl() || `${req.protocol}://${req.get('host')}`;
    const payload = JSON.stringify({
      type: 'youpi_observer_enroll',
      brand: settings.app_name || settings.payee_name || 'Online Store',
      enrollUrl: `${backendUrl}/api/youpi/observers/enroll`,
      smsUrl: `${backendUrl}/api/youpi/observers/sms`,
      heartbeatUrl: `${backendUrl}/api/youpi/observers/heartbeat`,
      enrollmentSecret: settings.android_enrollment_secret,
      businessId: biz,
    });
    const qrSvg = await core.buildQrSvg(payload, { dark: settings.primary_color || '#0F2142', width: 220 });
    res.json({ qrSvg, payload });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/admin/devices/:id', ...adminGuard, async (req, res) => {
  try {
    await youpi.ensureSchema();
    await pool.query('DELETE FROM src_youpi_devices WHERE id = $1 AND business_id = $2', [req.params.id, getBusinessId(req)]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/admin/stand-qr', ...adminGuard, async (req, res) => {
  try {
    const html = await youpi.buildBrandedStandHtml(getBusinessId(req), {
      amount: req.query.amount || null,
      mode: req.query.amount ? '04' : '02',
      label: req.query.label || 'Scan & Pay via Any UPI App',
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    res.status(err.status || 500).send(err.message);
  }
});

module.exports = router;

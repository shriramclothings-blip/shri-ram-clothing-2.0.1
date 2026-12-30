const PaytmChecksum = require('paytmchecksum');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { sendOrderEmail } = require('./authController');
const { sendPushToUser, notifyAdminNewOrder, notifyAdminPaymentFailed } = require('./notificationController');
const { attributeConversion } = require('./influencerController');
const { sendMail } = require('../services/mailService');
const { sellerNewOrder } = require('../services/sellerEmailTemplates');
const { sendOrderConfirmation, sendOrderShipped, sendOrderDelivered, sendOrderCancelled } = require('../utils/whatsappNotifications');
const { getOrCreateTrackingLink, getTrackingUrl } = require('../services/orderTrackingService');
const { sendInvoiceAutomatically } = require('../services/automaticInvoiceDelivery');
const { adjustVariantStock, resolveVariantPricing } = require('../services/SizeManagementService');
const EmployeePrivilegeService = require('../services/EmployeePrivilegeService');
const realtime = require('../realtime');
const { getEffectiveBusinessId } = require('../middleware/tenant');
let invalidateCache = null;
try { invalidateCache = require('../services/cacheService').invalidate; } catch {}

async function resolveAuthoritativeOrderItems(client, rawItems = [], businessId = null) {
  const resolved = [];
  let serverSubtotal = 0;

  for (const item of rawItems) {
    const qty = Math.max(1, parseInt(item.quantity ?? item.qty, 10) || 1);
    const variantId = item.variant_id ? parseInt(item.variant_id, 10) : null;
    if (variantId) {
      const bizFilter = businessId ? ' AND p.business_id = $2' : '';
      const vParams = businessId ? [variantId, businessId] : [variantId];
      const vRes = await client.query(
        `SELECT v.*, p.title AS prod_title, p.price AS base_price, p.mrp AS prod_mrp,
                p.discount_percent, p.primary_colour, p.hex_colour, p.product_code, p.business_id,
                COALESCE(
                  (SELECT img.image_url FROM src_product_images img
                   WHERE img.product_id = p.id
                     AND (
                       (v.color_id IS NOT NULL AND img.color_id = v.color_id)
                       OR (NULLIF(v.color,'') IS NOT NULL AND LOWER(COALESCE(img.color_name,'')) = LOWER(v.color))
                     )
                   ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1),
                  (SELECT image_url FROM src_product_images WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1)
                ) AS resolved_image
         FROM src_product_variants v
         JOIN src_products p ON p.id = v.product_id
         WHERE v.id = $1 AND p.deleted_at IS NULL${bizFilter}
         FOR UPDATE OF v`,
        vParams
      );
      if (!vRes.rows.length) {
        throw Object.assign(new Error(`Selected variant for "${item.title || 'item'}" was not found`), { status: 404 });
      }
      const v = vRes.rows[0];
      if (v.is_available === false) {
        throw Object.assign(new Error(`${v.prod_title} (${[v.color, v.size].filter(Boolean).join(' / ')}) is currently unavailable`), { status: 400 });
      }
      if (Number(v.stock || 0) < qty) {
        throw Object.assign(new Error(`Insufficient stock for "${v.prod_title}" (${[v.color, v.size].filter(Boolean).join(' / ')}): available ${v.stock}`), { status: 409 });
      }
      const pricing = resolveVariantPricing({ price: v.base_price, mrp: v.prod_mrp, discount_percent: v.discount_percent }, v);
      serverSubtotal += pricing.selling_price * qty;
      resolved.push({
        product_id: v.product_id,
        variant_id: v.id,
        title: v.prod_title,
        size: v.size,
        color: v.color || item.color || item.selected_colour || v.primary_colour || null,
        color_hex: v.color_hex || v.hex_colour || null,
        sku: v.sku || v.product_code || null,
        barcode: v.barcode || null,
        price: pricing.selling_price,
        quantity: qty,
        image_url: v.resolved_image || item.image_url || null,
      });
    } else {
      const unitPrice = Number(item.price || 0);
      serverSubtotal += unitPrice * qty;
      resolved.push({
        product_id: item.product_id,
        variant_id: null,
        title: item.title,
        size: item.size || 'STD',
        color: item.color || item.selected_colour || null,
        color_hex: item.color_hex || null,
        sku: item.sku || null,
        barcode: item.barcode || null,
        price: unitPrice,
        quantity: qty,
        image_url: item.image_url || null,
      });
    }
  }
  return { resolved, serverSubtotal };
}

// ── Monitor helper ────────────────────────────────────────────────────────────
const emitOrderEvent = (label, detail, level = 'success', meta = {}) => {
  try {
    const mon = require('../monitor');
    const ev = mon.recordActivity({ type: 'order', label, detail, level, meta });
    const rt = require('../realtime');
    const io = rt.get?.();
    if (io) io.of('/monitor').emit('activity', ev);
  } catch (_) {}
};

// ── Notify all sellers who have items in this order ──────────────────────────
const notifySellersOfOrder = async (orderId, orderRef) => {
  try {
    const items = await pool.query(
      `SELECT soi.*, sp.user_id AS seller_user_id, u.email AS seller_email, u.name AS seller_name
       FROM src_seller_order_items soi
       JOIN src_seller_profiles sp ON sp.id = soi.seller_id
       JOIN src_users u ON u.id = sp.user_id
       WHERE soi.order_id = $1`,
      [orderId]
    );
    for (const item of items.rows) {
      sendMail(
        item.seller_email,
        `New Order Received – #${orderRef} | Shri Ram Clothings`,
        sellerNewOrder(item.seller_name, {
          order_id:    orderRef,
          title:       item.title,
          size:        item.size,
          quantity:    item.quantity,
          line_total:  item.line_total,
          seller_payout: item.seller_payout,
          order_date:  new Date(),
        })
      ).catch(() => {});
    }
  } catch {}
};

function getIP(req) {
  const cf = req.headers['cf-connecting-ip'];
  const fwd = req.headers['x-forwarded-for'];
  let ip = cf || (fwd ? fwd.split(',')[0].trim() : null) || req.headers['x-real-ip'] || req.socket?.remoteAddress || '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip.slice(0, 60);
}

// Lazy init so the whole API doesn't crash on boot if env vars are missing.
// If Razorpay keys are not configured, only payment endpoints will return an error.
// Paytm integration handled via server-side checksum generation and verification

// Cryptographically random order ID — no two calls can produce the same value
// Format: SRC + base36(timestamp) + 8 random hex chars → e.g. SRCLxyz0A1B2C3D4
const generateOrderId = (prefix = 'SRC') =>
  String(prefix || 'SRC').toUpperCase() +
  Date.now().toString(36).toUpperCase() +
  crypto.randomBytes(4).toString('hex').toUpperCase();

// Create Paytm payment parameters and an order record (order stays pending until verification)
const createPaytmInitiate = async (req, res) => {
  const {
    items, subtotal, discount_amount = 0, total, coupon_code,
    delivery_charge = 0, free_delivery_applied = false,
    full_name, mobile, email, address, city, state, pincode, landmark, notes,
  } = req.body;

  if (!items?.length || !total || !full_name || !mobile || !address)
    return res.status(400).json({ message: 'Missing required order fields' });

  const businessId = getEffectiveBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { resolved: authoritativeItems, serverSubtotal } = await resolveAuthoritativeOrderItems(client, items, businessId);
    const computedSubtotal = serverSubtotal > 0 ? serverSubtotal : Number(subtotal || 0);

    // Server-authoritative Employee Privilege Check (Website checkout)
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

    const computedShip = !!free_delivery_applied ? 0 : Math.max(0, Number(delivery_charge || 0));
    const computedTotal = Math.max(1, computedSubtotal - computedDisc + computedShip);
    const orderId = generateOrderId();

    // Capture influencer session token from request headers or body
    const infSessionToken = req.headers['x-inf-session'] || req.body.inf_session_token || null;

    // Retry loop guards against the (rare) duplicate order_id collision
    let order;
    for (let attempt = 0; attempt < 5; attempt++) {
      const tryId = attempt === 0 ? orderId : generateOrderId();
      try {
        const orderResult = await client.query(
          `INSERT INTO src_orders (business_id, order_id, user_id, subtotal, discount_amount, total, coupon_code,
            free_delivery_applied, delivery_charge,
            payment_method, payment_status,
            full_name, mobile, email, address, city, state, pincode, landmark, notes, status,
            inf_session_token, employee_benefit_user_id, employee_benefit_card_id, employee_benefit_code,
            employee_discount_percent, employee_discount_amount, discount_type)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)
           RETURNING *`,
          [businessId, tryId, req.user.id, computedSubtotal, computedDisc, computedTotal, effectiveCoupon,
           !!free_delivery_applied, computedShip,
           'paytm', 'pending',
           full_name, mobile, email, address, city, state, pincode, landmark || null, notes || null,
           'pending', infSessionToken, empBenefitUserId, empBenefitCardId, empBenefitCode,
           empDiscountPct, empDiscountAmt, discountType]
        );
        order = orderResult.rows[0];
        break;
      } catch (insertErr) {
        if (insertErr.code === '23505' && attempt < 4) continue; // unique violation → retry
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
    emitOrderEvent('Order Created', `#${orderId} · ₹${computedTotal} · ${full_name}`, 'info', { orderId, total: computedTotal, email });
    for (const item of authoritativeItems) {
      await client.query(
        `INSERT INTO src_order_items (order_id, product_id, variant_id, title, size, color, color_hex, sku, barcode, price, quantity, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [order.id, item.product_id, item.variant_id, item.title, item.size, item.color, item.color_hex, item.sku, item.barcode, item.price, item.quantity, item.image_url]
      );
    }

    // Update coupon usage only after successful payment to avoid false increments

    // Clear cart & record outfit purchase analytics if applicable
    const cartComboRes = await client.query(
      `SELECT DISTINCT product_id, combo_group_id, combo_discount_percent FROM src_cart WHERE user_id=$1 AND combo_group_id IS NOT NULL`,
      [req.user.id]
    ).catch(() => ({ rows: [] }));
    await client.query('DELETE FROM src_cart WHERE user_id=$1', [req.user.id]);

    if (cartComboRes.rows.length > 0) {
      await client.query(
        `INSERT INTO src_recommendation_events (event_type, source_product_id, section_key, user_id, revenue_amount, metadata)
         VALUES ('outfit_purchase', $1, 'complete_look', $2, $3, $4::jsonb)`,
        [cartComboRes.rows[0].product_id, req.user.id, Number(total || 0), JSON.stringify({ order_id: orderId, combos: cartComboRes.rows })]
      ).catch(() => {});
    }

    await client.query('COMMIT');

    // Prepare Paytm params
    const mid = process.env.PAYTM_MID;
    const mkey = process.env.PAYTM_MKEY;
    const website = process.env.PAYTM_WEBSITE;
    const industry = process.env.PAYTM_INDUSTRY_TYPE;
    const channel = process.env.PAYTM_CHANNEL_ID || 'WEB';
    const callbackUrl = process.env.PAYTM_CALLBACK_URL;

    if (!mid || !mkey || !website || !industry || !callbackUrl) {
      return res.status(500).json({ message: 'Paytm is not configured. Set PAYTM_* env vars.' });
    }

    const paytmParams = {
      MID: mid,
      WEBSITE: website,
      CHANNEL_ID: channel,
      INDUSTRY_TYPE_ID: industry,
      ORDER_ID: order.order_id,
      CUST_ID: String(req.user.id),
      TXN_AMOUNT: String(Number(total).toFixed(2)),
      CALLBACK_URL: callbackUrl,
    };

    const checksum = await PaytmChecksum.generateSignature(paytmParams, mkey);
    paytmParams.CHECKSUMHASH = checksum;

    const paytmEnv = (process.env.PAYTM_ENV || 'staging').toLowerCase();
    const paytmUrl = paytmEnv === 'production'
      ? 'https://securegw.paytm.in/theia/processTransaction'
      : 'https://securegw-stage.paytm.in/theia/processTransaction';

    res.json({ paytmUrl, params: paytmParams, order_id: order.id });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// Place order (for non-Paytm flows like COD) — retains original safe behavior
const placeOrder = async (req, res) => {
  const {
    items, subtotal, discount_amount = 0, total, coupon_code,
    delivery_charge = 0, free_delivery_applied = false,
    full_name, mobile, email, address, city, state, pincode, landmark, notes,
    payment_method = 'cod'
  } = req.body;

  if (!items?.length || !total || !full_name || !mobile || !address)
    return res.status(400).json({ message: 'Missing required order fields' });

  // Server-side guard: strictly enforce per-tenant payment method enable/disable settings
  const bizIdForPayGuard = getEffectiveBusinessId(req);
  const methodNorm = String(payment_method || '').toLowerCase();
  try {
    const payCfgRes = await pool.query(
      `SELECT DISTINCT ON (key) key, value
       FROM src_homepage_settings
       WHERE business_id = $1
         AND key IN ('payment_cod_enabled','payment_razorpay_enabled','payment_paytm_enabled','payment_youpi_enabled')
       ORDER BY key, updated_at DESC NULLS LAST`,
      [bizIdForPayGuard]
    );
    const payMap = {};
    payCfgRes.rows.forEach((r) => { payMap[r.key] = String(r.value).toLowerCase(); });

    if (methodNorm === 'cod' && (payMap.payment_cod_enabled === 'false' || bizIdForPayGuard === 3 && payMap.payment_cod_enabled !== 'true')) {
      return res.status(400).json({ message: 'Cash on Delivery (COD) is currently disabled. Only online UPI payments are accepted.' });
    }
    if (methodNorm === 'razorpay' && payMap.payment_razorpay_enabled !== 'true') {
      return res.status(400).json({ message: 'Razorpay payment is currently disabled. Please pay via Direct UPI.' });
    }
    if (methodNorm === 'paytm' && payMap.payment_paytm_enabled !== 'true') {
      return res.status(400).json({ message: 'Paytm payment is currently disabled. Please pay via Direct UPI.' });
    }
  } catch (_) {}

  const businessId = getEffectiveBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { resolved: authoritativeItems, serverSubtotal } = await resolveAuthoritativeOrderItems(client, items, businessId);
    const computedSubtotal = serverSubtotal > 0 ? serverSubtotal : Number(subtotal || 0);

    // Server-authoritative Employee Privilege Check (Website checkout)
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

    const computedShip = !!free_delivery_applied ? 0 : Math.max(0, Number(delivery_charge || 0));
    const computedTotal = Math.max(0, computedSubtotal - computedDisc + computedShip);
    const orderPrefix = businessId === 3 ? 'SNX' : 'SRC';
    const orderId = generateOrderId(orderPrefix);

    // Retry loop guards against the (rare) duplicate order_id collision
    let order;
    for (let attempt = 0; attempt < 5; attempt++) {
      const tryId = attempt === 0 ? orderId : generateOrderId(orderPrefix);
      try {
        const orderResult = await client.query(
          `INSERT INTO src_orders (business_id, order_id, user_id, subtotal, discount_amount, total, coupon_code,
            free_delivery_applied, delivery_charge,
            payment_method, payment_status,
            full_name, mobile, email, address, city, state, pincode, landmark, notes, status,
            employee_benefit_user_id, employee_benefit_card_id, employee_benefit_code,
            employee_discount_percent, employee_discount_amount, discount_type)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)
           RETURNING *`,
          [businessId, tryId, req.user.id, computedSubtotal, computedDisc, computedTotal, effectiveCoupon,
           !!free_delivery_applied, computedShip,
           payment_method, payment_method === 'cod' ? 'pending' : 'pending',
           full_name, mobile, email, address, city, state, pincode, landmark || null, notes || null,
           payment_method === 'cod' ? 'confirmed' : 'pending',
           empBenefitUserId, empBenefitCardId, empBenefitCode, empDiscountPct, empDiscountAmt, discountType]
        );
        order = orderResult.rows[0];
        break;
      } catch (insertErr) {
        if (insertErr.code === '23505' && attempt < 4) continue; // unique violation → retry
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
        paymentStatus: payment_method === 'cod' ? 'cod_pending' : 'pending',
        ipAddress: getIP(req),
      });
    }

    // Insert order items and reduce exact variant stock for COD immediately
    for (const item of authoritativeItems) {
      await client.query(
        `INSERT INTO src_order_items (order_id, product_id, variant_id, title, size, color, color_hex, sku, barcode, price, quantity, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [order.id, item.product_id, item.variant_id, item.title, item.size, item.color, item.color_hex, item.sku, item.barcode, item.price, item.quantity, item.image_url]
      );
      if (item.variant_id) {
        await adjustVariantStock(client, {
          variantId: item.variant_id,
          delta: -Number(item.quantity),
          reason: 'order_placed',
          referenceType: 'order',
          referenceId: order.order_id,
          actorId: req.user?.id || null,
        });
      }
    }

    // Update coupon usage
    if (coupon_code) {
      await client.query('UPDATE src_coupons SET used_count=used_count+1 WHERE code=$1', [coupon_code]);
    }

    // Clear cart & record outfit purchase analytics if applicable
    const cartComboRes = await client.query(
      `SELECT DISTINCT product_id, combo_group_id, combo_discount_percent FROM src_cart WHERE user_id=$1 AND combo_group_id IS NOT NULL`,
      [req.user.id]
    ).catch(() => ({ rows: [] }));
    await client.query('DELETE FROM src_cart WHERE user_id=$1', [req.user.id]);

    if (cartComboRes.rows.length > 0) {
      await client.query(
        `INSERT INTO src_recommendation_events (event_type, source_product_id, section_key, user_id, revenue_amount, metadata)
         VALUES ('outfit_purchase', $1, 'complete_look', $2, $3, $4::jsonb)`,
        [cartComboRes.rows[0].product_id, req.user.id, Number(total || 0), JSON.stringify({ order_id: orderId, combos: cartComboRes.rows })]
      ).catch(() => {});
    }

    // Synchronize order into Centralized Shipping & Auto-Print Pipeline
    try {
      const ShippingOrch = require('../services/ShippingOrchestratorService');
      ShippingOrch.emitShippingEvent('shipping:order_received', { order_id: order.id, order_code: order.order_id, total });
      ShippingOrch.triggerAutoPrintIfEligible('order_received', { orderId: order.id, actorId: req.user?.id || null }).catch(() => {});
    } catch (_) {}

    // Notification (keep existing flow intact)
    await client.query(
      `INSERT INTO src_notifications (user_id, message, type) VALUES ($1,$2,'order') ON CONFLICT DO NOTHING`,
      [req.user.id, `Order #${orderId} placed successfully! Total: ₹${total}`]
    );

    await client.query('COMMIT');
    if (invalidateCache) invalidateCache('products:*').catch(() => {});
    try {
      const io = realtime.get?.();
      if (io) {
        const room = `business:${order.business_id || req.user?.business_id || 1}`;
        io.to(room).emit('stock:updated', {
          source: 'WEBSITE',
          order_id: order.order_id,
          variants: items.map(it => ({ product_id: it.product_id, variant_id: it.variant_id, delta: -Number(it.quantity) })),
          updated_at: new Date().toISOString(),
        });
        io.to(room).emit('order:created', {
          source: 'WEBSITE',
          order_id: order.order_id,
          total,
          status: order.status,
          created_at: new Date().toISOString(),
        });
      }
    } catch (_) {}

    // ── Influencer attribution (non-blocking, safe) ───────────────────────
    const infSession = req.headers['x-inf-session'] || req.body.inf_session_token;
    const ipForAttr  = getIP(req);
    attributeConversion(order.id, total, infSession, ipForAttr).catch(() => {});

    // Send order confirmation email (non-blocking)
    const userRes = await pool.query('SELECT name, email FROM src_users WHERE id=$1', [req.user.id]);
    if (userRes.rows.length) {
      sendOrderEmail(userRes.rows[0].email, userRes.rows[0].name, orderId, total, items).catch(() => {});
    }

    // Notify sellers of new order
    notifySellersOfOrder(order.id, orderId).catch(() => {});

    // Send push to customer
    sendPushToUser(req.user.id, {
      title: 'Order confirmed',
      body: `Order #${orderId} has been placed successfully! Total: ₹${total}`,
      icon: '/logo.png',
      badge: '/logo.png',
      data: { url: '/orders' },
      tag: `order-${orderId}`,
    }).catch(() => {});

    // Notify super_admin immediately — new order alert
    const customerName = userRes.rows[0]?.name || 'Customer';
    notifyAdminNewOrder({
      orderId,
      customerName,
      total,
      paymentMethod: req.body.payment_method || 'cod',
      itemCount: items.length,
    }).catch(() => {});
    require('../services/businessEventService').recordBusinessEvent({
      idempotencyKey: `order.created:${order.id}`,
      eventType: 'order.created',
      source: 'website',
      title: `New Website Order — #${orderId}`,
      message: `${customerName} · ₹${Number(total).toLocaleString('en-IN')} · ${items.length} item(s)`,
      entityType: 'order',
      entityId: String(orderId),
      actorUserId: req.user?.id || null,
      metadata: { dbOrderId: order.id, total, paymentMethod: req.body.payment_method || 'cod' },
    }).catch(() => {});

    // Generate public tracking link then send WhatsApp + email
    getOrCreateTrackingLink(order.id).then(link => {
      const { getPublicBackendUrl, getPublicSiteUrl } = require('../utils/publicUrls');
      const BACKEND = getPublicBackendUrl();
      const SITE    = getPublicSiteUrl();
      // UTM short link (backend /t/:slug) → redirects to frontend page
      const trackingUrl = link.utm_slug
        ? `${BACKEND}/t/${link.utm_slug}`
        : `${SITE}/order-track/${link.token}`;
      sendOrderConfirmation(order.id, req.user.id, trackingUrl).catch(() => {});
    }).catch(() => {
      sendOrderConfirmation(order.id, req.user.id).catch(() => {});
    });

    // ✨ AUTOMATIC INVOICE DELIVERY - Generate and send invoice via email & WhatsApp
    setTimeout(async () => {
      try {
        const { generateAndSaveInvoice } = require('../controllers/invoiceController');
        const { sendInvoiceAutomatically } = require('../services/automaticInvoiceDelivery');
        
        console.log(`📄 Generating invoice for order ${orderId}...`);
        const invoiceGenerated = await generateAndSaveInvoice(order.id);
        
        if (!invoiceGenerated.success) {
          console.error(`❌ Invoice generation failed for order ${orderId}:`, invoiceGenerated.error);
          return;
        }
        
        console.log(`✅ Invoice generated: ${invoiceGenerated.invoiceNumber}`);
        
        console.log(`📧 Sending invoice for order ${orderId}...`);
        const deliveryResult = await sendInvoiceAutomatically(order.id, req.user.id);
        
        if (deliveryResult.success) {
          console.log(`✅ Invoice sent for order ${orderId}:`, deliveryResult.results);
        } else {
          console.log(`⚠️ Invoice send failed for order ${orderId}:`, deliveryResult.error);
        }
      } catch (err) {
        console.error(`❌ Invoice error for order ${orderId}:`, err.message);
      }
    }, 1500);

    res.status(201).json({ order, message: 'Order placed successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// Paytm callback handler — Paytm will POST transaction result here
const paytmCallback = async (req, res) => {
  const body = req.body || req.fields || {};
  const mkey = process.env.PAYTM_MKEY;
  try {
    const checksum = body.CHECKSUMHASH;
    const isValid = await PaytmChecksum.verifySignature(body, mkey, checksum);

    const orderRow = await pool.query('SELECT * FROM src_orders WHERE order_id=$1', [body.ORDERID]);
    if (!orderRow.rows.length) {
      // Unknown order, respond OK to Paytm but log
      return res.status(200).send('OK');
    }
    const order = orderRow.rows[0];

    // Idempotency: if already paid, acknowledge
    if (order.payment_status === 'paid') {
      const redirectUrl = `${process.env.PAYTM_FRONTEND_URL}/order-success?orderId=${order.id}`;
      return res.redirect(302, redirectUrl);
    }

    if (!isValid) {
      // Invalid signature
      await pool.query('UPDATE src_orders SET payment_status=$1 WHERE id=$2', ['failed', order.id]);
      const redirectUrl = `${process.env.PAYTM_FRONTEND_URL}/order-failed?orderId=${order.id}`;
      return res.redirect(302, redirectUrl);
    }

    // Verify amount
    const txnAmount = Number(body.TXNAMOUNT || body.TXN_AMOUNT || 0);
    if (Math.abs(txnAmount - Number(order.total)) > 0.01) {
      await pool.query('UPDATE src_orders SET payment_status=$1 WHERE id=$2', ['failed', order.id]);
      const redirectUrl = `${process.env.PAYTM_FRONTEND_URL}/order-failed?orderId=${order.id}`;
      return res.redirect(302, redirectUrl);
    }

    if ((body.STATUS || body.STATUS) === 'TXN_SUCCESS' || (body.STATUS === 'TXN_SUCCESS')) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE src_orders SET payment_status=$1, paytm_txn_id=$2, paytm_order_id=$3, paytm_signature=$4, status=$5, updated_at=NOW() WHERE id=$6`,
          ['paid', body.TXNID || null, body.ORDERID || null, checksum || null, 'confirmed', order.id]
        );

        // Reduce stock for order items
        const itemsRes = await client.query('SELECT * FROM src_order_items WHERE order_id=$1', [order.id]);
        for (const item of itemsRes.rows) {
          await adjustVariantStock(client, {
            variantId: item.variant_id,
            delta: -Number(item.quantity),
            reason: 'paytm_order_paid',
            referenceType: 'order',
            referenceId: order.order_id,
            actorId: order.user_id || null,
          });
        }

        // Update coupon usage
        if (order.coupon_code) {
          await client.query('UPDATE src_coupons SET used_count=used_count+1 WHERE code=$1', [order.coupon_code]);
        }
        await client.query(
          `UPDATE src_employee_benefit_transactions SET payment_status='paid', updated_at=NOW() WHERE order_id=$1`,
          [order.id]
        ).catch(() => {});

        // Synchronize order into Centralized Shipping & Auto-Print Pipeline
    try {
      const ShippingOrch = require('../services/ShippingOrchestratorService');
      ShippingOrch.emitShippingEvent('shipping:order_received', { order_id: order.id, order_code: order.order_id, total });
      ShippingOrch.triggerAutoPrintIfEligible('order_received', { orderId: order.id, actorId: req.user?.id || null }).catch(() => {});
    } catch (_) {}

    // Notification (keep existing flow intact)
        await client.query(`INSERT INTO src_notifications (user_id, message, type) VALUES ($1,$2,'order') ON CONFLICT DO NOTHING`, [order.user_id, `Order #${order.order_id} placed successfully! Total: ₹${order.total}`]);

        await client.query('COMMIT');
        if (invalidateCache) invalidateCache('products:*').catch(() => {});
        try {
          const io = realtime.get?.();
          if (io) {
            const room = `business:${order.business_id || 1}`;
            io.to(room).emit('stock:updated', {
              source: 'WEBSITE',
              order_id: order.order_id,
              variants: itemsRes.rows.map(it => ({ product_id: it.product_id, variant_id: it.variant_id, delta: -Number(it.quantity) })),
              updated_at: new Date().toISOString(),
            });
            io.to(room).emit('order:created', {
              source: 'WEBSITE',
              order_id: order.order_id,
              total: order.total,
              status: 'confirmed',
              created_at: new Date().toISOString(),
            });
          }
        } catch (_) {}

        // Sync Paytm paid order into Centralized Shipping & Auto-Print Pipeline
        try {
          const ShippingOrch = require('../services/ShippingOrchestratorService');
          ShippingOrch.emitShippingEvent('shipping:order_received', { order_id: order.id, order_code: order.order_id, total: order.total });
          ShippingOrch.triggerAutoPrintIfEligible('order_received', { orderId: order.id, actorId: order.user_id || null }).catch(() => {});
        } catch (_) {}

        // ── Influencer attribution (Paytm success) ─────────────────────
        attributeConversion(order.id, order.total, order.inf_session_token, null).catch(() => {});

        // Send order confirmation email (non-blocking)
        const userRes = await pool.query('SELECT name, email FROM src_users WHERE id=$1', [order.user_id]);
        if (userRes.rows.length) {
          sendOrderEmail(userRes.rows[0].email, userRes.rows[0].name, order.order_id, order.total, itemsRes.rows).catch(() => {});
        }

        // Notify sellers of new Paytm-paid order
        notifySellersOfOrder(order.id, order.order_id).catch(() => {});

        // Send push notification to customer
        sendPushToUser(order.user_id, {
          title: 'Order confirmed',
          body: `Order #${order.order_id} has been placed successfully! Total: ₹${order.total}`,
          icon: '/logo.png',
          badge: '/logo.png',
          data: { url: '/orders' },
          tag: `order-${order.order_id}`,
        }).catch(() => {});

        // Notify super_admin — Paytm-paid order
        notifyAdminNewOrder({
          orderId: order.order_id,
          customerName: userRes.rows[0]?.name || 'Customer',
          total: order.total,
          paymentMethod: 'paytm',
          itemCount: itemsRes.rows.length,
        }).catch(() => {});
        const bizSvc = require('../services/businessEventService');
        const payCust = userRes.rows[0]?.name || 'Customer';
        bizSvc.recordBusinessEvent({
          idempotencyKey: `order.created:${order.id}`,
          eventType: 'order.created',
          source: 'website',
          title: `New Paid Order — #${order.order_id}`,
          message: `${payCust} · ₹${bizSvc.formatCurrency(order.total)} · Paid via Paytm`,
          entityType: 'order',
          entityId: String(order.order_id),
          actorUserId: order.user_id || null,
          metadata: { dbOrderId: order.id, total: order.total, paymentMethod: 'paytm' },
        }).catch(() => {});
        bizSvc.recordBusinessEvent({
          idempotencyKey: `payment.completed:${order.id}:${TXNID || 'paytm'}`,
          eventType: 'payment.completed',
          source: 'website',
          title: `Payment Received — #${order.order_id}`,
          message: `${payCust} · ₹${bizSvc.formatCurrency(order.total)} paid online`,
          entityType: 'payment',
          entityId: String(TXNID || order.order_id),
          actorUserId: order.user_id || null,
          metadata: { dbOrderId: order.id, amount: order.total, method: 'paytm' },
        }).catch(() => {});

        // Generate tracking link and send WhatsApp confirmation
        getOrCreateTrackingLink(order.id).then(link => {
          const { getPublicBackendUrl, getPublicSiteUrl } = require('../utils/publicUrls');
          const BACKEND = getPublicBackendUrl();
          const SITE    = getPublicSiteUrl();
          const trackingUrl = link.utm_slug
            ? `${BACKEND}/t/${link.utm_slug}`
            : `${SITE}/order-track/${link.token}`;
          sendOrderConfirmation(order.id, order.user_id, trackingUrl).catch(() => {});
        }).catch(() => {
          sendOrderConfirmation(order.id, order.user_id).catch(() => {});
        });

        // ✨ AUTOMATIC INVOICE DELIVERY - Generate (if missing) & send invoice via email & WhatsApp
        setTimeout(async () => {
          try {
            const { generateAndSaveInvoice } = require('../controllers/invoiceController');
            const invoiceGenerated = await generateAndSaveInvoice(order.id);
            if (!invoiceGenerated.success) {
              console.error(`❌ Invoice generation failed for Paytm order ${order.order_id}:`, invoiceGenerated.error);
              return;
            }
            const result = await sendInvoiceAutomatically(order.id, order.user_id);
            if (result.success) {
              console.log(`✅ Invoice auto-sent for Paytm order ${order.order_id}:`, result.results);
            } else {
              console.log(`⚠️ Invoice auto-send skipped for Paytm order ${order.order_id}:`, result.error);
            }
          } catch (err) {
            console.error(`❌ Invoice auto-send failed for Paytm order ${order.order_id}:`, err.message);
          }
        }, 1500);

        const redirectUrl = `${process.env.PAYTM_FRONTEND_URL}/order-success?orderId=${order.id}`;
        return res.redirect(302, redirectUrl);
      } catch (err) {
        await client.query('ROLLBACK');
        return res.status(500).send('Internal error');
      } finally {
        client.release();
      }
    }

    // Other statuses
    await pool.query('UPDATE src_orders SET payment_status=$1 WHERE id=$2', ['failed', order.id]);
    await pool.query(
      `UPDATE src_employee_benefit_transactions SET payment_status='failed', status='cancelled', updated_at=NOW() WHERE order_id=$1`,
      [order.id]
    ).catch(() => {});
    require('../services/businessEventService').recordBusinessEvent({
      idempotencyKey: `payment.failed:${order.id}:${req.body?.TXNID || 'paytm'}`,
      eventType: 'payment.failed',
      source: 'website',
      title: `Payment Failed — #${order.order_id}`,
      message: `${order.full_name || 'Customer'} · ₹${Number(order.total || 0).toLocaleString('en-IN')} payment failed`,
      entityType: 'payment',
      entityId: String(order.order_id),
      actorUserId: order.user_id || null,
      metadata: { dbOrderId: order.id, total: order.total },
    }).catch(() => {});
    const redirectUrl = `${process.env.PAYTM_FRONTEND_URL}/order-failed?orderId=${order.id}`;
    return res.redirect(302, redirectUrl);
  } catch (err) {
    return res.status(500).send('Error processing callback');
  }
};

const getMyOrders = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const orders = await pool.query(
      `SELECT o.*, 
        (SELECT json_agg(json_build_object('title',oi.title,'size',oi.size,'color',oi.color,'color_hex',oi.color_hex,'sku',oi.sku,'quantity',oi.quantity,'price',oi.price,'image_url',oi.image_url))
         FROM src_order_items oi WHERE oi.order_id=o.id) as items
       FROM src_orders o WHERE o.user_id=$1 AND o.business_id=$2 ORDER BY o.created_at DESC`,
      [req.user.id, businessId]
    );
    res.json(orders.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getOrderById = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(
      `SELECT o.*,
        (SELECT json_agg(json_build_object('title',oi.title,'size',oi.size,'color',oi.color,'color_hex',oi.color_hex,'sku',oi.sku,'quantity',oi.quantity,'price',oi.price,'image_url',oi.image_url))
         FROM src_order_items oi WHERE oi.order_id=o.id) as items
       FROM src_orders o WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN o.id=$1::int ELSE o.order_id=$1 END) AND o.user_id=$2 AND o.business_id=$3`,
      [req.params.id, req.user.id, businessId]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Order not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const validateCoupon = async (req, res) => {
  const { code, cart_total } = req.body;
  if (!code) return res.status(400).json({ message: 'Coupon code required' });
  try {
    const businessId = getEffectiveBusinessId(req);
    if (req.user?.id && EmployeePrivilegeService.isVerifiedEmployeeRole(req.user.role)) {
      const empElig = await EmployeePrivilegeService.evaluateEmployeeEligibility(pool, req.user.id, { channel: 'website' });
      if (empElig.eligible && !empElig.settings?.allow_stacking_with_coupons) {
        return res.status(400).json({
          message: `Your Flat ${empElig.discountPercent}% Employee Privilege Discount is already applied and cannot be stacked with coupons.`,
        });
      }
    }
    const result = await pool.query(
      `SELECT * FROM src_coupons WHERE UPPER(code)=UPPER($1) AND business_id=$2 AND is_active=TRUE
       AND (expires_at IS NULL OR expires_at > NOW())
       AND (max_uses IS NULL OR used_count < max_uses)`,
      [code, businessId]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Invalid or expired coupon' });
    const coupon = result.rows[0];
    if (cart_total < coupon.min_order_amount)
      return res.status(400).json({ message: `Minimum order amount ₹${coupon.min_order_amount} required` });
    const discount = coupon.discount_percent
      ? Math.round((cart_total * coupon.discount_percent) / 100)
      : coupon.discount_flat;
    res.json({ valid: true, coupon, discount });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = { createPaytmInitiate, paytmCallback, placeOrder, getMyOrders, getOrderById, validateCoupon, resolveAuthoritativeOrderItems, generateOrderId };

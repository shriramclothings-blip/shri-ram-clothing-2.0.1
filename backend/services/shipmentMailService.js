// ═══════════════════════════════════════════════════════════════════════════════
// SHRI RAM CLOTHINGS SHIPMENT EMAIL SERVICE — Responsive Editorial Templates
// ═══════════════════════════════════════════════════════════════════════════════

const { sendMail } = require('./mailService');
const { getBrandByBusinessId, getActiveBrand } = require('./tenantBrandContext');

let pool = null;
try {
  ({ pool } = require('../config/db'));
} catch (_) {
  pool = null;
}

let getTrackingUrlFn = null;
try {
  ({ getTrackingUrl: getTrackingUrlFn } = require('./orderTrackingService'));
} catch (_) {
  getTrackingUrlFn = null;
}

const SITE          = (process.env.SITE_URL || 'https://www.shriramclothings.in').replace(/\/$/, '');
const PHONE         = process.env.SUPPORT_PHONE || '+91 91049 58505';
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@shriramclothings.in';
const TRACK_URL     = `${SITE}/track`;

// ─── Formatting & Escaping Helpers ────────────────────────────────────────────
const esc = (val) => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const currency = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const fmtDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const fmtDateShort = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const titleCase = (str) =>
  String(str || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

// ─── Automatic DB Context Enrichment ──────────────────────────────────────────
// Controllers often pass only `(email, name, shipmentRow)` without the full
// order object or line items. This enriches missing details safely without
// altering any caller contract, and degrades gracefully if DB is unavailable.
const enrichEmailContext = async (email, name, shipment = {}, order = {}) => {
  const s = { ...(shipment || {}) };
  let o = { ...(order || {}) };

  let dbOrder = null;
  let dbItems = [];
  let dbCourierName = null;

  if (pool && (s.id || s.order_id)) {
    try {
      if (s.id) {
        const res = await pool.query(
          `SELECT
             o.id             AS db_order_pk,
             o.business_id    AS order_business_id,
             o.order_id       AS order_number,
             o.user_id        AS order_user_id,
             o.full_name      AS order_full_name,
             o.email          AS order_email,
             o.mobile         AS order_mobile,
             o.address        AS order_address,
             o.city           AS order_city,
             o.state          AS order_state,
             o.pincode        AS order_pincode,
             o.landmark       AS order_landmark,
             o.subtotal       AS order_subtotal,
             o.discount_amount AS order_discount_amount,
             o.total          AS order_total,
             o.payment_method AS order_payment_method,
             o.payment_status AS order_payment_status,
             o.razorpay_payment_id AS order_razorpay_payment_id,
             o.status         AS order_status,
             o.created_at     AS order_created_at,
             o.updated_at     AS order_updated_at,
             cp.name          AS courier_name_joined
           FROM src_shipments s2
           LEFT JOIN src_orders o ON s2.order_id = o.id
           LEFT JOIN src_courier_partners cp ON s2.courier_partner_id = cp.id
           WHERE s2.id = $1
           LIMIT 1`,
          [s.id]
        );
        if (res.rows[0]) {
          dbOrder = res.rows[0];
          dbCourierName = res.rows[0].courier_name_joined || null;
        }
      } else if (s.order_id) {
        const isNumericId = /^\d+$/.test(String(s.order_id));
        const res = await pool.query(
          `SELECT
             id               AS db_order_pk,
             business_id      AS order_business_id,
             order_id         AS order_number,
             user_id          AS order_user_id,
             full_name        AS order_full_name,
             email            AS order_email,
             mobile           AS order_mobile,
             address          AS order_address,
             city             AS order_city,
             state            AS order_state,
             pincode          AS order_pincode,
             landmark         AS order_landmark,
             subtotal         AS order_subtotal,
             discount_amount  AS order_discount_amount,
             total            AS order_total,
             payment_method   AS order_payment_method,
             payment_status   AS order_payment_status,
             razorpay_payment_id AS order_razorpay_payment_id,
             status           AS order_status,
             created_at       AS order_created_at,
             updated_at       AS order_updated_at
           FROM src_orders
           WHERE ${isNumericId ? 'id = $1' : 'order_id = $1'}
           LIMIT 1`,
          [s.order_id]
        );
        if (res.rows[0]) dbOrder = res.rows[0];
      }

      const orderPk = dbOrder?.db_order_pk || (typeof o.id === 'number' ? o.id : null);
      if (!o.items?.length && s.id) {
        const si = await pool.query(
          `SELECT
             si.product_title AS title,
             si.product_sku   AS sku,
             si.variant_name  AS size,
             si.quantity,
             si.unit_price    AS price,
             si.total_price,
             oi.image_url
           FROM src_shipment_items si
           LEFT JOIN src_order_items oi ON si.order_item_id = oi.id
           WHERE si.shipment_id = $1`,
          [s.id]
        );
        dbItems = si.rows || [];
      }
      if (!o.items?.length && !dbItems.length && orderPk) {
        const oi = await pool.query(
          `SELECT title, size, quantity, price, image_url
           FROM src_order_items
           WHERE order_id = $1`,
          [orderPk]
        );
        dbItems = oi.rows || [];
      }
    } catch (_) {
      // Safe fallback if DB is unreachable or schema differs
    }
  }

  // Resolve order number (prevent integer FK s.order_id from masking "#NOR...")
  const rawOrderRef =
    o.order_id ||
    dbOrder?.order_number ||
    s.order_number ||
    (s.order_id && !/^\d+$/.test(String(s.order_id)) ? s.order_id : null);

  const mergedOrder = {
    ...o,
    order_id: rawOrderRef || (s.order_id ? String(s.order_id) : '—'),
    user_id: o.user_id || dbOrder?.order_user_id || s.user_id || null,
    full_name: name || o.full_name || dbOrder?.order_full_name || s.customer_name || 'Valued Customer',
    email: email || o.email || dbOrder?.order_email || s.customer_email || '—',
    mobile: o.mobile || dbOrder?.order_mobile || s.customer_phone || '—',
    address: o.address || dbOrder?.order_address || s.address || '—',
    city: o.city || dbOrder?.order_city || s.city || '',
    state: o.state || dbOrder?.order_state || s.state || '',
    pincode: o.pincode || dbOrder?.order_pincode || s.pincode || '',
    landmark: o.landmark || dbOrder?.order_landmark || s.landmark || '',
    subtotal: o.subtotal ?? dbOrder?.order_subtotal ?? s.order_total ?? o.total ?? dbOrder?.order_total ?? s.cod_amount ?? 0,
    discount_amount: o.discount_amount ?? dbOrder?.order_discount_amount ?? 0,
    shipping_charges: o.shipping_charges ?? s.shipping_charges ?? 0,
    tax_amount: o.tax_amount ?? 0,
    total: o.total ?? dbOrder?.order_total ?? s.order_total ?? s.cod_amount ?? 0,
    payment_method: o.payment_method || dbOrder?.order_payment_method || s.payment_method || 'prepaid',
    payment_status: o.payment_status || dbOrder?.order_payment_status || (s.payment_method === 'cod' ? 'pending' : 'paid'),
    razorpay_payment_id: o.razorpay_payment_id || o.payment_id || dbOrder?.order_razorpay_payment_id || null,
    status: o.status || dbOrder?.order_status || titleCase(s.status || 'Processing'),
    created_at: o.created_at || dbOrder?.order_created_at || s.created_at,
    updated_at: o.updated_at || dbOrder?.order_updated_at || s.updated_at,
    items: (o.items && o.items.length ? o.items : dbItems) || [],
  };

  const mergedShipment = {
    ...s,
    courier_name: s.courier_name || dbCourierName || 'Assigned on dispatch',
    tracking_number: s.tracking_number || s.awb_number || null,
  };

  let trackingUrl = `${TRACK_URL}?id=${encodeURIComponent(mergedShipment.shipment_id || mergedOrder.order_id || '')}`;
  const orderPk = dbOrder?.db_order_pk || (typeof o.id === 'number' ? o.id : null);
  if (getTrackingUrlFn && orderPk) {
    try {
      const publicUrl = await getTrackingUrlFn(orderPk);
      if (publicUrl) trackingUrl = publicUrl;
    } catch (_) {}
  }

  const bizId = Number(dbOrder?.order_business_id || o.business_id || s.business_id || getActiveBrand()?.business_id || 1);
  const brand = await getBrandByBusinessId(bizId).catch(() => getActiveBrand());
  return { order: mergedOrder, shipment: mergedShipment, trackingUrl, brand };
};

// ─── UI Primitives (Table-based for Outlook, Gmail & Mobile compatibility) ────
const statusPill = (label, tone = 'neutral') => {
  const palettes = {
    success: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0', dot: '#10b981' },
    info:    { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe', dot: '#3b82f6' },
    warning: { bg: '#fffbeb', text: '#b45309', border: '#fde68a', dot: '#f59e0b' },
    danger:  { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca', dot: '#ef4444' },
    dark:    { bg: '#18181b', text: '#ffffff', border: '#18181b', dot: '#10b981' },
    neutral: { bg: '#f4f4f5', text: '#27272a', border: '#e4e4e7', dot: '#71717a' },
  };
  const p = palettes[tone] || palettes.neutral;
  return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;line-height:1.4;background:${p.bg};color:${p.text};border:1px solid ${p.border};white-space:nowrap;"><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${p.dot};vertical-align:middle;margin-right:5px;"></span>${esc(label)}</span>`;
};

const kvRow = (label, valueHtml, isLast = false) => `
  <tr>
    <td style="padding:7px 0;font-size:12px;color:#6b7280;width:34%;vertical-align:top;${isLast ? '' : 'border-bottom:1px solid #f3f4f6;'}">${esc(label)}</td>
    <td style="padding:7px 0 7px 8px;font-size:12px;color:#111827;font-weight:600;text-align:right;vertical-align:top;overflow-wrap:anywhere;${isLast ? '' : 'border-bottom:1px solid #f3f4f6;'}">${valueHtml}</td>
  </tr>`;

const cardHeader = (eyebrow, title) => `
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:10px;">
    <tr>
      <td>
        ${eyebrow ? `<div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#9ca3af;margin-bottom:2px;">${esc(eyebrow)}</div>` : ''}
        <div style="font-size:14px;font-weight:700;color:#111827;letter-spacing:-0.01em;">${esc(title)}</div>
      </td>
    </tr>
  </table>`;

// Bulletproof table-based progress stepper (works in Gmail, Apple Mail, Outlook, Mobile)
const progressStepper = (steps) => {
  const cells = [];
  steps.forEach((s, idx) => {
    const isDone   = s.state === 'done';
    const isActive = s.state === 'active';
    const circleBg = isDone ? '#121316' : isActive ? '#18181b' : '#f3f4f6';
    const circleFg = isDone || isActive ? '#ffffff' : '#9ca3af';
    const circleBd = isDone || isActive ? '#121316' : '#e5e7eb';
    const ring     = isActive ? 'box-shadow:0 0 0 3px #e4e4e7;' : '';
    const symbol   = isDone ? '&#10003;' : isActive ? '&#9679;' : String(idx + 1);

    cells.push(`
      <td class="step-cell" align="center" valign="top" width="12%" style="width:12%;padding:0 1px;">
        <table cellpadding="0" cellspacing="0" border="0" align="center">
          <tr>
            <td class="step-circle" align="center" valign="middle" width="28" height="28" style="width:28px;height:28px;border-radius:14px;background:${circleBg};border:1px solid ${circleBd};color:${circleFg};font-size:11px;font-weight:700;line-height:28px;text-align:center;${ring}">${symbol}</td>
          </tr>
        </table>
        <div class="step-label" style="margin-top:6px;font-size:10px;line-height:1.25;font-weight:${isDone || isActive ? '700' : '500'};color:${isDone || isActive ? '#111827' : '#9ca3af'};">${esc(s.label)}</div>
        ${s.time && s.time !== '—' ? `<div class="step-time" style="margin-top:2px;font-size:9px;color:#6b7280;line-height:1.2;">${esc(s.time)}</div>` : ''}
      </td>`);

    if (idx < steps.length - 1) {
      const lineColor = isDone ? '#121316' : '#e5e7eb';
      cells.push(`
        <td class="step-line-cell" valign="top" width="5.6%" style="width:5.6%;padding-top:13px;">
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td height="2" style="height:2px;background:${lineColor};font-size:0;line-height:0;">&nbsp;</td></tr>
          </table>
        </td>`);
    }
  });

  return `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f8f9fb;border:1px solid #e8eaee;border-radius:12px;margin-bottom:20px;">
      <tr>
        <td class="stepper-pad" style="padding:18px 14px;">
          <table class="stepper-table" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;">
            <tr>${cells.join('')}</tr>
          </table>
        </td>
      </tr>
    </table>`;
};

// ─── Master Responsive Email Wrapper ──────────────────────────────────────────
const masterWrap = ({
  preheader,
  statusBadgeLabel,
  statusTone = 'dark',
  headerTitle,
  headerSub,
  headerText,
  ctaLabel,
  ctaUrl,
  heroMeta = [],
  body,
}) => `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${esc(headerTitle)} — Shri Ram Clothings</title>
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #f4f5f7; }
    @media only screen and (max-width: 620px) {
      .outer-pad { padding: 10px 6px !important; }
      .email-container { width: 100% !important; min-width: 0 !important; max-width: 100% !important; border-radius: 12px !important; }
      .mobile-pad { padding-left: 14px !important; padding-right: 14px !important; }
      .hero-pad { padding: 20px 14px !important; }
      .hero-title { font-size: 22px !important; line-height: 1.2 !important; }
      .stack-row { display: block !important; width: 100% !important; }
      .stack-col { display: block !important; width: 100% !important; max-width: 100% !important; padding-right: 0 !important; padding-left: 0 !important; box-sizing: border-box !important; }
      .stack-spacer { display: block !important; width: 100% !important; height: 12px !important; }
      .mobile-left { text-align: left !important; }
      .mobile-center { text-align: center !important; }
      .mobile-mt { margin-top: 14px !important; padding-top: 14px !important; }
      .mobile-wrap { white-space: normal !important; }
      .stepper-pad { padding: 12px 6px !important; }
      .stepper-table { table-layout: fixed !important; width: 100% !important; }
      .step-cell { width: 14% !important; padding: 0 !important; }
      .step-circle { width: 20px !important; height: 20px !important; border-radius: 10px !important; line-height: 20px !important; font-size: 9px !important; }
      .step-line-cell { width: 3.2% !important; padding-top: 9px !important; }
      .step-label { font-size: 8px !important; line-height: 1.15 !important; overflow-wrap: break-word !important; }
      .step-time { display: none !important; }
      .cta-btn { display: block !important; width: 100% !important; text-align: center !important; box-sizing: border-box !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#111827;">
  <!-- Preheader -->
  <div style="display:none;font-size:1px;color:#f4f5f7;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
    ${esc(preheader || headerText)}
  </div>

  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f4f5f7;">
    <tr>
      <td align="center" class="outer-pad" style="padding:28px 16px;">
        <!-- Container -->
        <table class="email-container" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;table-layout:fixed;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">

          <!-- TOP NAVIGATION BAR -->
          <tr>
            <td class="mobile-pad" style="background-color:#ffffff;padding:16px 28px;border-bottom:1px solid #eceef2;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle">
                    <img src="https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-dark-official.png" alt="Shri Ram Clothings" style="height:36px;width:auto;max-width:160px;display:inline-block;vertical-align:middle;" />
                    <span style="display:inline-block;margin-left:10px;padding:2px 8px;border-radius:6px;background:#f5f0e8;color:#6d665c;font-size:10px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;vertical-align:middle;">Logistics</span>
                  </td>
                  <td align="right" valign="middle" style="font-size:11px;color:#6b7280;line-height:1.35;">
                    <span style="color:#9ca3af;">Need Help?</span><br />
                    <a href="tel:${PHONE.replace(/\s+/g, '')}" style="color:#111827;font-weight:700;text-decoration:none;">${esc(PHONE)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- EDITORIAL DARK HERO -->
          <tr>
            <td class="hero-pad" style="background-color:#121316;padding:32px 28px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                <tr class="stack-row">
                  <td class="stack-col" valign="top" style="width:${heroMeta.length ? '60%' : '100%'};padding-right:${heroMeta.length ? '18px' : '0'};">
                    ${statusBadgeLabel ? `<div style="margin-bottom:14px;">${statusPill(statusBadgeLabel, statusTone)}</div>` : ''}
                    <h1 class="hero-title" style="margin:0 0 8px;font-size:28px;line-height:1.18;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">${esc(headerTitle)}</h1>
                    <p style="margin:0 0 6px;font-size:14px;font-weight:600;color:#e4e4e7;">${esc(headerSub)}</p>
                    <p style="margin:0 0 22px;font-size:13px;line-height:1.6;color:#a1a1aa;">${esc(headerText)}</p>
                    ${ctaLabel && ctaUrl ? `
                    <table cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td>
                          <a href="${ctaUrl}" class="cta-btn" style="display:inline-block;background-color:#ffffff;color:#121316;padding:11px 22px;border-radius:10px;font-size:13px;font-weight:700;text-decoration:none;letter-spacing:-0.01em;">${esc(ctaLabel)} &rarr;</a>
                        </td>
                      </tr>
                    </table>` : ''}
                  </td>
                  ${heroMeta.length ? `
                  <td class="stack-col mobile-mt" valign="top" style="width:40%;">
                    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#1b1c20;border:1px solid #282a31;border-radius:12px;">
                      <tr>
                        <td style="padding:14px 16px;">
                          <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;margin-bottom:8px;">Quick Reference</div>
                          <table width="100%" cellpadding="0" cellspacing="0" border="0">
                            ${heroMeta.map(([k, v], i) => `
                            <tr>
                              <td style="padding:4px 0;font-size:11px;color:#a1a1aa;${i < heroMeta.length - 1 ? 'border-bottom:1px solid #25272e;' : ''}">${esc(k)}</td>
                              <td align="right" style="padding:4px 0 4px 8px;font-size:11px;font-weight:700;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;${i < heroMeta.length - 1 ? 'border-bottom:1px solid #25272e;' : ''}">${esc(v)}</td>
                            </tr>`).join('')}
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>` : ''}
                </tr>
              </table>
            </td>
          </tr>

          <!-- MAIN CONTENT BODY -->
          <tr>
            <td class="mobile-pad" style="padding:26px 28px 20px;background-color:#ffffff;">
              ${body}
            </td>
          </tr>

          <!-- FOOTER -->
          <tr>
            <td class="mobile-pad" style="background-color:#f8f9fb;border-top:1px solid #e5e7eb;padding:24px 28px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                <tr class="stack-row">
                  <td class="stack-col" valign="top" style="width:36%;padding-right:16px;">
                    <div style="font-size:16px;font-weight:800;letter-spacing:-0.02em;color:#1e1b18;">SHRI RAM CLOTHINGS</div>
                    <div style="font-size:12px;color:#6b7280;margin-top:3px;font-style:italic;">Style | Comfort | Confidence</div>
                    <div style="font-size:11px;color:#9ca3af;margin-top:10px;line-height:1.5;">
                      Operations Partner: Dinesh Global Enterprise Pvt. Ltd.<br />www.shriramclothings.in
                    </div>
                  </td>
                  <td class="stack-col mobile-mt" valign="top" style="width:32%;padding-right:16px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#111827;margin-bottom:8px;">Quick Links</div>
                    <div style="font-size:12px;line-height:1.85;">
                      <a href="${TRACK_URL}" style="color:#4b5563;text-decoration:none;">Track Shipment</a><br />
                      <a href="${SITE}/shipping-policy" style="color:#4b5563;text-decoration:none;">Shipping Policy</a><br />
                      <a href="${SITE}/return-policy" style="color:#4b5563;text-decoration:none;">Return &amp; Refund Policy</a>
                    </div>
                  </td>
                  <td class="stack-col mobile-mt" valign="top" style="width:32%;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#111827;margin-bottom:8px;">Customer Support</div>
                    <div style="font-size:12px;color:#4b5563;line-height:1.85;">
                      <a href="mailto:${SUPPORT_EMAIL}" style="color:#111827;font-weight:600;text-decoration:none;">${esc(SUPPORT_EMAIL)}</a><br />
                      <a href="tel:${PHONE.replace(/\s+/g, '')}" style="color:#4b5563;text-decoration:none;">${esc(PHONE)}</a><br />
                      <a href="${SITE}/contact" style="color:#4b5563;text-decoration:none;">Help Center &rarr;</a>
                    </div>
                  </td>
                </tr>
              </table>
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;border-top:1px solid #e5e7eb;padding-top:14px;">
                <tr class="stack-row">
                  <td class="stack-col mobile-center" style="font-size:11px;color:#9ca3af;">
                    &copy; ${new Date().getFullYear()} Shri Ram Clothings. All rights reserved.
                  </td>
                  <td class="stack-col mobile-center mobile-mt" align="right" style="font-size:11px;color:#9ca3af;">
                    Automated shipment notification &bull; <a href="${SITE}" style="color:#6b7280;text-decoration:none;">www.shriramclothings.in</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

// ─── Reusable Content Blocks ──────────────────────────────────────────────────
const buildAlertBanner = ({ title, message, tone = 'warning' }) => {
  const styles = {
    warning: { bg: '#fffbeb', border: '#fde68a', accent: '#d97706', title: '#92400e', text: '#78350f' },
    danger:  { bg: '#fef2f2', border: '#fecaca', accent: '#dc2626', title: '#991b1b', text: '#7f1d1d' },
    success: { bg: '#ecfdf5', border: '#a7f3d0', accent: '#059669', title: '#065f46', text: '#064e3b' },
    info:    { bg: '#f8f9fb', border: '#e5e7eb', accent: '#18181b', title: '#111827', text: '#374151' },
  };
  const s = styles[tone] || styles.info;
  return `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${s.bg};border:1px solid ${s.border};border-left:4px solid ${s.accent};border-radius:10px;margin-bottom:20px;">
      <tr>
        <td style="padding:14px 16px;">
          <div style="font-size:13px;font-weight:700;color:${s.title};margin-bottom:4px;">${esc(title)}</div>
          <div style="font-size:12px;line-height:1.6;color:${s.text};">${message}</div>
        </td>
      </tr>
    </table>`;
};

const buildInfoCardsBlock = (order, shipment) => {
  const fullAddress = [order.address, order.city, order.state].filter(Boolean).join(', ');
  const addrWithPin = `${fullAddress || '—'}${order.pincode ? ` — ${order.pincode}` : ''}, India`;
  const customerId = order.user_code || (order.user_id ? `SRC${String(order.user_id).padStart(6, '0')}` : 'Guest');
  const dims =
    shipment.length && shipment.width && shipment.height
      ? `${shipment.length} × ${shipment.width} × ${shipment.height} cm`
      : null;

  return `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-bottom:20px;">
      <tr class="stack-row" valign="top">
        <!-- Customer & Delivery Card -->
        <td class="stack-col" width="49%" valign="top">
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff;border:1px solid #e8eaee;border-radius:12px;">
            <tr>
              <td style="padding:16px;">
                ${cardHeader('Recipient', 'Customer & Delivery Address')}
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                  ${kvRow('Customer', esc(order.full_name || '—'))}
                  ${kvRow('Phone', `<a href="tel:${esc(order.mobile)}" style="color:#111827;text-decoration:none;">${esc(order.mobile || '—')}</a>`)}
                  ${kvRow('Email', `<span style="font-weight:500;">${esc(order.email || '—')}</span>`)}
                  ${kvRow('Customer ID', `<span style="font-family:monospace;">${esc(customerId)}</span>`, true)}
                </table>
                <div style="margin-top:12px;padding:10px 12px;background:#f8f9fb;border-radius:8px;border:1px solid #eceef2;">
                  <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#9ca3af;margin-bottom:4px;">Shipping Address</div>
                  <div style="font-size:12px;color:#1f2937;line-height:1.55;">
                    ${esc(addrWithPin)}
                    ${order.landmark ? `<br /><span style="color:#6b7280;">Landmark: ${esc(order.landmark)}</span>` : ''}
                  </div>
                </div>
              </td>
            </tr>
          </table>
        </td>

        <td class="stack-spacer" width="2%" style="font-size:0;line-height:0;">&nbsp;</td>

        <!-- Shipment & Order Card -->
        <td class="stack-col" width="49%" valign="top">
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff;border:1px solid #e8eaee;border-radius:12px;">
            <tr>
              <td style="padding:16px;">
                ${cardHeader('Logistics', 'Order & Shipment Details')}
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                  ${kvRow('Order ID', `<span style="font-family:monospace;">#${esc(order.order_id || '—')}</span>`)}
                  ${kvRow('Shipment ID', `<span style="font-family:monospace;">${esc(shipment.shipment_id || '—')}</span>`)}
                  ${kvRow('Courier', esc(shipment.courier_name || 'Assigned on dispatch'))}
                  ${kvRow('AWB / Tracking', `<span style="font-family:monospace;">${esc(shipment.tracking_number || 'Pending')}</span>`)}
                  ${kvRow('Service', esc(titleCase(shipment.courier_service || shipment.shipment_method || 'Standard')))}
                  ${shipment.weight ? kvRow('Weight', `${esc(shipment.weight)} kg${shipment.package_count > 1 ? ` (${shipment.package_count} pkgs)` : ''}`) : ''}
                  ${dims ? kvRow('Dimensions', esc(dims)) : ''}
                  ${shipment.estimated_delivery_date ? kvRow('Est. Delivery', esc(fmtDateShort(shipment.estimated_delivery_date))) : ''}
                  ${kvRow('Order Date', esc(fmtDate(order.created_at)), true)}
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;
};

const buildProductsBlock = (items = []) => {
  if (!items || !items.length) return '';

  const rows = items
    .map((item, idx) => {
      const title = item.title || item.product_title || 'Shri Ram Clothings Apparel';
      const sku = item.sku || item.product_sku || '';
      const size = item.size || item.variant_name || '';
      const qty = Number(item.quantity || 1);
      const unitPrice = parseFloat(item.price ?? item.unit_price ?? 0);
      const lineTotal = item.total_price ? parseFloat(item.total_price) : unitPrice * qty;
      const isLast = idx === items.length - 1;

      const metaParts = [];
      if (size) metaParts.push(`Size: ${esc(size)}`);
      if (sku) metaParts.push(`SKU: ${esc(sku)}`);
      metaParts.push(`Qty: ${qty}`);

      return `
        <tr>
          <td style="padding:12px 0;${isLast ? '' : 'border-bottom:1px solid #f3f4f6;'}">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
              <tr>
                <td width="52" valign="top" style="width:52px;">
                  ${
                    item.image_url
                      ? `<img src="${esc(item.image_url)}" width="48" height="48" alt="${esc(title)}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;border:1px solid #e5e7eb;display:block;" />`
                      : `<table width="48" height="48" cellpadding="0" cellspacing="0" border="0" style="width:48px;height:48px;background:#f4f5f7;border:1px solid #e5e7eb;border-radius:8px;"><tr><td align="center" valign="middle" style="font-size:10px;font-weight:700;color:#71717a;">ITEM</td></tr></table>`
                  }
                </td>
                <td valign="middle" style="padding-left:10px;">
                  <div style="font-size:13px;font-weight:700;color:#111827;line-height:1.35;">${esc(title)}</div>
                  <div style="font-size:11px;color:#6b7280;margin-top:3px;">${metaParts.join(' &bull; ')}</div>
                </td>
                <td class="mobile-wrap" align="right" valign="middle" style="padding-left:8px;white-space:nowrap;">
                  ${item.original_price ? `<div style="font-size:11px;color:#9ca3af;text-decoration:line-through;">${currency(item.original_price)}</div>` : ''}
                  <div style="font-size:13px;font-weight:700;color:#111827;">${currency(lineTotal)}</div>
                  ${qty > 1 ? `<div style="font-size:10px;color:#9ca3af;">${currency(unitPrice)} each</div>` : ''}
                </td>
              </tr>
            </table>
          </td>
        </tr>`;
    })
    .join('');

  return `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff;border:1px solid #e8eaee;border-radius:12px;margin-bottom:20px;">
      <tr>
        <td style="padding:16px;">
          ${cardHeader('Items', `Products in Your Shipment (${items.length})`)}
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
            ${rows}
          </table>
        </td>
      </tr>
    </table>`;
};

const buildPaymentBlock = (order, shipment) => {
  const isCod = (order.payment_method || shipment.payment_method || '').toLowerCase() === 'cod';
  const isPaid = (order.payment_status || '').toLowerCase() === 'paid';
  const payableOrPaid = isCod && !isPaid ? (shipment.cod_amount || order.total) : order.total;

  return `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-bottom:20px;">
      <tr class="stack-row" valign="top">
        <!-- Payment Info -->
        <td class="stack-col" width="49%" valign="top">
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff;border:1px solid #e8eaee;border-radius:12px;">
            <tr>
              <td style="padding:16px;">
                ${cardHeader('Billing', 'Payment Information')}
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                  ${kvRow('Method', esc((order.payment_method || 'PREPAID').toUpperCase()))}
                  ${kvRow('Status', statusPill(isPaid ? 'Paid' : isCod ? 'COD Payable' : titleCase(order.payment_status || 'Pending'), isPaid ? 'success' : 'warning'))}
                  ${order.razorpay_payment_id ? kvRow('Transaction ID', `<span style="font-family:monospace;">${esc(order.razorpay_payment_id)}</span>`) : ''}
                  ${kvRow(isCod && !isPaid ? 'Amount Due' : 'Amount Paid', `<strong>${currency(payableOrPaid)}</strong>`, true)}
                </table>
              </td>
            </tr>
          </table>
        </td>

        <td class="stack-spacer" width="2%" style="font-size:0;line-height:0;">&nbsp;</td>

        <!-- Price Breakdown -->
        <td class="stack-col" width="49%" valign="top">
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff;border:1px solid #e8eaee;border-radius:12px;">
            <tr>
              <td style="padding:16px;">
                ${cardHeader('Summary', 'Price Breakdown')}
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                  ${kvRow('Subtotal', currency(order.subtotal || order.total))}
                  ${parseFloat(order.discount_amount) > 0 ? kvRow('Discount', `<span style="color:#059669;">-${currency(order.discount_amount)}</span>`) : ''}
                  ${kvRow('Shipping', parseFloat(order.shipping_charges || 0) > 0 ? currency(order.shipping_charges) : '<span style="color:#059669;">FREE</span>')}
                  ${parseFloat(order.tax_amount || 0) > 0 ? kvRow('GST / Tax', currency(order.tax_amount)) : ''}
                  <tr>
                    <td style="padding:10px 0 0;font-size:13px;font-weight:800;color:#111827;border-top:2px solid #121316;">Grand Total</td>
                    <td align="right" style="padding:10px 0 0;font-size:14px;font-weight:800;color:#111827;border-top:2px solid #121316;">${currency(order.total)}</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;
};

const buildTrackingCallout = (shipment, trackingUrl, currentLabel, tone = 'info') => `
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f8f9fb;border:1px solid #e5e7eb;border-radius:12px;margin-bottom:8px;">
    <tr>
      <td style="padding:16px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
          <tr class="stack-row">
            <td class="stack-col" valign="middle">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#9ca3af;margin-bottom:4px;">Live Tracking</div>
              <div style="font-size:13px;font-weight:700;color:#111827;">
                ${esc(shipment.courier_name || 'Shri Ram Express')}
                ${shipment.tracking_number ? ` &bull; <span style="font-family:monospace;background:#ffffff;border:1px solid #e5e7eb;padding:2px 7px;border-radius:6px;font-size:12px;">${esc(shipment.tracking_number)}</span>` : ''}
              </div>
              <div style="margin-top:6px;">
                ${statusPill(currentLabel, tone)}
                ${shipment.estimated_delivery_date ? `<span style="font-size:11px;color:#6b7280;margin-left:8px;">Est. Delivery: <strong style="color:#111827;">${esc(fmtDateShort(shipment.estimated_delivery_date))}</strong></span>` : ''}
              </div>
            </td>
            <td class="stack-col mobile-left mobile-mt mobile-wrap" align="right" valign="middle" style="white-space:nowrap;">
              <a href="${trackingUrl}" class="cta-btn" style="display:inline-block;background:#121316;color:#ffffff;padding:10px 18px;border-radius:9px;font-size:12px;font-weight:700;text-decoration:none;">Track Package &rarr;</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;

const buildHeroMeta = (order, shipment, extra = []) => {
  const rows = [
    ['Order ID', `#${order.order_id || '—'}`],
    ['Shipment', shipment.shipment_id || '—'],
    ['AWB', shipment.tracking_number || 'Pending'],
    ...extra,
  ];
  return rows.filter(([, v]) => v);
};

// ═══════════════════════════════════════════════════════════════════════════════
// 1. ORDER CONFIRMED / SHIPMENT CREATED
// ═══════════════════════════════════════════════════════════════════════════════
const buildShipmentCreatedHtml = (order, shipment, trackingUrl) => {
  const steps = [
    { label: 'Placed',     state: 'done',   time: fmtDateShort(order.created_at) },
    { label: 'Processing', state: 'active', time: fmtDateShort(new Date()) },
    { label: 'Packed',     state: 'todo' },
    { label: 'Shipped',    state: 'todo' },
    { label: 'Out Today',  state: 'todo' },
    { label: 'Delivered',  state: 'todo' },
  ];

  const body = `
    ${progressStepper(steps)}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}
    ${buildTrackingCallout(shipment, trackingUrl, 'Processing Order', 'info')}`;

  return masterWrap({
    preheader: `Order #${order.order_id} confirmed — shipment ${shipment.shipment_id} is being prepared.`,
    statusBadgeLabel: 'Order Confirmed',
    statusTone: 'success',
    headerTitle: 'Order Confirmed',
    headerSub: `Hi ${order.full_name}, thank you for shopping with Shri Ram Clothings.`,
    headerText: 'Your shipment has been created and our warehouse team is now preparing your items for dispatch.',
    ctaLabel: 'Track Your Order',
    ctaUrl: trackingUrl,
    heroMeta: buildHeroMeta(order, shipment),
    body,
  });
};

const sendShipmentCreated = async (email, name, shipment, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Order Confirmed — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildShipmentCreatedHtml(ctx.order, ctx.shipment, ctx.trackingUrl);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 2. PACKED & READY FOR DISPATCH
// ═══════════════════════════════════════════════════════════════════════════════
const buildShipmentPackedHtml = (order, shipment, trackingUrl) => {
  const steps = [
    { label: 'Placed',     state: 'done',   time: fmtDateShort(order.created_at) },
    { label: 'Processing', state: 'done' },
    { label: 'Packed',     state: 'done',   time: fmtDateShort(shipment.packed_at || new Date()) },
    { label: 'Shipped',    state: 'active' },
    { label: 'Out Today',  state: 'todo' },
    { label: 'Delivered',  state: 'todo' },
  ];

  const body = `
    ${progressStepper(steps)}
    ${buildAlertBanner({
      tone: 'info',
      title: 'Quality Check Passed & Packed',
      message: `Your parcel${shipment.weight ? ` (${esc(shipment.weight)} kg)` : ''} has passed our warehouse quality check and is scheduled for courier handover.`,
    })}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}
    ${buildTrackingCallout(shipment, trackingUrl, 'Ready for Dispatch', 'info')}`;

  return masterWrap({
    preheader: `Order #${order.order_id} is packed and ready for courier pickup.`,
    statusBadgeLabel: 'Packed & Ready',
    statusTone: 'info',
    headerTitle: 'Your Order is Packed!',
    headerSub: `Hi ${order.full_name}, your Shri Ram Clothings order is ready to ship.`,
    headerText: 'Our warehouse has finished packing and quality-checking your order. Courier pickup will happen shortly.',
    ctaLabel: 'Track Your Order',
    ctaUrl: trackingUrl,
    heroMeta: buildHeroMeta(order, shipment),
    body,
  });
};

const sendShipmentPacked = async (email, name, shipment, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Order Packed & Ready to Ship — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildShipmentPackedHtml(ctx.order, ctx.shipment, ctx.trackingUrl);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 3. DISPATCHED / PICKED UP BY COURIER
// ═══════════════════════════════════════════════════════════════════════════════
const buildShipmentDispatchedHtml = (order, shipment, trackingUrl) => {
  const steps = [
    { label: 'Placed',     state: 'done',   time: fmtDateShort(order.created_at) },
    { label: 'Processing', state: 'done' },
    { label: 'Packed',     state: 'done',   time: fmtDateShort(shipment.packed_at) },
    { label: 'Shipped',    state: 'done',   time: fmtDateShort(shipment.shipped_at || shipment.picked_up_at || new Date()) },
    { label: 'In Transit', state: 'active' },
    { label: 'Delivered',  state: 'todo' },
  ];

  const isCod = (order.payment_method || shipment.payment_method || '').toLowerCase() === 'cod';
  const codBanner = isCod
    ? buildAlertBanner({
        tone: 'warning',
        title: 'Cash on Delivery (COD) Reminder',
        message: `Please keep <strong>${currency(shipment.cod_amount || order.total)}</strong> ready at the time of delivery.`,
      })
    : '';

  const body = `
    ${progressStepper(steps)}
    ${codBanner}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}
    ${buildTrackingCallout(shipment, trackingUrl, 'In Transit', 'info')}`;

  return masterWrap({
    preheader: `Order #${order.order_id} has been handed over to ${shipment.courier_name}.`,
    statusBadgeLabel: 'In Transit',
    statusTone: 'info',
    headerTitle: 'Your Order is On Its Way!',
    headerSub: `Hi ${order.full_name}, your parcel has been dispatched.`,
    headerText: `${shipment.courier_name || 'Our courier partner'} has picked up your shipment and it is now moving toward your city.`,
    ctaLabel: 'Track Shipment Live',
    ctaUrl: trackingUrl,
    heroMeta: buildHeroMeta(order, shipment, [['Courier', shipment.courier_name || 'Assigned']]),
    body,
  });
};

const sendShipmentDispatched = async (email, name, shipment, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Your Order is On Its Way — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildShipmentDispatchedHtml(ctx.order, ctx.shipment, ctx.trackingUrl);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 4. OUT FOR DELIVERY
// ═══════════════════════════════════════════════════════════════════════════════
const buildOutForDeliveryHtml = (order, shipment, trackingUrl) => {
  const steps = [
    { label: 'Placed',     state: 'done',   time: fmtDateShort(order.created_at) },
    { label: 'Processing', state: 'done' },
    { label: 'Packed',     state: 'done' },
    { label: 'Shipped',    state: 'done' },
    { label: 'Out Today',  state: 'active', time: fmtDateShort(new Date()) },
    { label: 'Delivered',  state: 'todo' },
  ];

  const isCod = (order.payment_method || shipment.payment_method || '').toLowerCase() === 'cod';
  const codBanner = isCod
    ? buildAlertBanner({
        tone: 'danger',
        title: 'Cash on Delivery Due Today',
        message: `Please keep exact amount <strong>${currency(shipment.cod_amount || order.total)}</strong> ready to hand over to our delivery executive.`,
      })
    : buildAlertBanner({
        tone: 'info',
        title: 'Arriving Today',
        message: 'Please ensure someone is available at the delivery address to receive the parcel. Our delivery executive may call you before arrival.',
      });

  const body = `
    ${progressStepper(steps)}
    ${codBanner}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}
    ${buildTrackingCallout(shipment, trackingUrl, 'Out for Delivery', 'warning')}`;

  return masterWrap({
    preheader: `Great news! Order #${order.order_id} is out for delivery today.`,
    statusBadgeLabel: 'Out for Delivery',
    statusTone: 'warning',
    headerTitle: 'Out for Delivery Today!',
    headerSub: `Hi ${order.full_name}, your parcel arrives today.`,
    headerText: `Your Shri Ram Clothings package is with our ${shipment.courier_name || 'delivery'} executive and will reach your address shortly.`,
    ctaLabel: 'Track Live Delivery',
    ctaUrl: trackingUrl,
    heroMeta: buildHeroMeta(order, shipment),
    body,
  });
};

const sendOutForDelivery = async (email, name, shipment, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Out for Delivery Today — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildOutForDeliveryHtml(ctx.order, ctx.shipment, ctx.trackingUrl);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 5. DELIVERED
// ═══════════════════════════════════════════════════════════════════════════════
const buildShipmentDeliveredHtml = (order, shipment, trackingUrl) => {
  const steps = [
    { label: 'Placed',     state: 'done', time: fmtDateShort(order.created_at) },
    { label: 'Processing', state: 'done' },
    { label: 'Packed',     state: 'done' },
    { label: 'Shipped',    state: 'done' },
    { label: 'Out Today',  state: 'done' },
    { label: 'Delivered',  state: 'done', time: fmtDateShort(shipment.delivered_at || new Date()) },
  ];

  const reviewBanner = `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8f9fb;border:1px solid #e8eaee;border-radius:12px;margin-top:16px;">
      <tr>
        <td align="center" style="padding:20px 18px;">
          <div style="font-size:14px;font-weight:700;color:#111827;margin-bottom:4px;">How was your Shri Ram Clothings experience?</div>
          <div style="font-size:12px;color:#6b7280;margin-bottom:14px;">Share a quick review or reach out to our team if you need any assistance.</div>
          <a href="${SITE}/reviews" style="display:inline-block;background:#121316;color:#ffffff;padding:10px 22px;border-radius:9px;font-size:12px;font-weight:700;text-decoration:none;">Leave a Review &rarr;</a>
        </td>
      </tr>
    </table>`;

  const body = `
    ${progressStepper(steps)}
    ${buildAlertBanner({
      tone: 'success',
      title: 'Package Delivered Successfully',
      message: `Delivered on <strong>${esc(fmtDate(shipment.delivered_at || new Date()))}</strong>${order.city ? ` in ${esc(order.city)}` : ''}. Thank you for choosing Shri Ram Clothings!`,
    })}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}
    ${buildTrackingCallout(shipment, trackingUrl, 'Delivered', 'success')}
    ${reviewBanner}`;

  return masterWrap({
    preheader: `Order #${order.order_id} has been delivered!`,
    statusBadgeLabel: 'Delivered',
    statusTone: 'success',
    headerTitle: 'Order Delivered!',
    headerSub: `Hi ${order.full_name}, your Shri Ram Clothings order has arrived.`,
    headerText: `Your package was delivered on ${fmtDateShort(shipment.delivered_at || new Date())}. We hope you love your new pieces.`,
    ctaLabel: 'Shop New Arrivals',
    ctaUrl: SITE,
    heroMeta: buildHeroMeta(order, shipment),
    body,
  });
};

const sendShipmentDelivered = async (email, name, shipment, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Order Delivered — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildShipmentDeliveredHtml(ctx.order, ctx.shipment, ctx.trackingUrl);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 6. DELIVERY FAILED
// ═══════════════════════════════════════════════════════════════════════════════
const buildDeliveryFailedHtml = (order, shipment, trackingUrl, attempt = 1) => {
  const isFinal = attempt >= 3;
  const body = `
    ${buildAlertBanner({
      tone: 'danger',
      title: `Delivery Attempt ${attempt} Unsuccessful`,
      message: `Our courier partner attempted delivery but could not complete it. ${
        isFinal
          ? 'This was the final attempt — the parcel is being scheduled for Return to Origin (RTO).'
          : 'A reattempt will be scheduled on the next working day. Please keep your phone reachable.'
      }<br /><br />Need to update delivery instructions? Email <a href="mailto:${SUPPORT_EMAIL}" style="color:#b91c1c;font-weight:700;">${esc(SUPPORT_EMAIL)}</a> or call <strong>${esc(PHONE)}</strong>.`,
    })}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildTrackingCallout(shipment, trackingUrl, `Attempt ${attempt} Failed`, 'danger')}`;

  return masterWrap({
    preheader: `Action required: Delivery attempt ${attempt} failed for Order #${order.order_id}.`,
    statusBadgeLabel: `Attempt ${attempt} Failed`,
    statusTone: 'danger',
    headerTitle: `Delivery Attempt ${attempt} Failed`,
    headerSub: `Hi ${order.full_name}, we missed you today.`,
    headerText: 'Please ensure someone is available to accept your parcel on the next attempt or reach out to reschedule.',
    ctaLabel: 'Reschedule / Contact Support',
    ctaUrl: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Reschedule Delivery - #${order.order_id}`)}`,
    heroMeta: buildHeroMeta(order, shipment, [['Attempt', `${attempt} of 3`]]),
    body,
  });
};

const sendDeliveryFailed = async (email, name, shipment, order = {}, attempt = 1) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Delivery Attempt ${attempt} Failed — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildDeliveryFailedHtml(ctx.order, ctx.shipment, ctx.trackingUrl, attempt);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 7. RTO INITIATED (Return to Origin)
// ═══════════════════════════════════════════════════════════════════════════════
const buildRTOInitiatedHtml = (order, shipment, trackingUrl) => {
  const isCod = (order.payment_method || shipment.payment_method || '').toLowerCase() === 'cod';
  const body = `
    ${buildAlertBanner({
      tone: 'warning',
      title: 'Return to Origin (RTO) Initiated',
      message: `
        1. Your parcel is returning to the Shri Ram Clothings warehouse.<br />
        2. Once received, our team will inspect the shipment.<br />
        3. ${isCod ? 'Since this was a Cash on Delivery order, no amount was charged.' : 'For prepaid orders, a full refund will be credited to your original payment method within <strong>3–5 business days</strong>.'}`,
    })}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}
    ${buildTrackingCallout(shipment, trackingUrl, 'RTO Initiated', 'warning')}`;

  return masterWrap({
    preheader: `Shipment ${shipment.shipment_id} for Order #${order.order_id} is returning to our warehouse.`,
    statusBadgeLabel: 'RTO Initiated',
    statusTone: 'warning',
    headerTitle: 'Order Returning to Warehouse',
    headerSub: `Hi ${order.full_name}, your parcel could not be delivered.`,
    headerText: 'We apologise for the inconvenience. If you still want these items, you can reorder anytime or reach out to our team.',
    ctaLabel: 'Contact Support',
    ctaUrl: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`RTO Inquiry - #${order.order_id}`)}`,
    heroMeta: buildHeroMeta(order, shipment),
    body,
  });
};

const sendRTOInitiated = async (email, name, shipment, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Order Returning to Warehouse (RTO) — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildRTOInitiatedHtml(ctx.order, ctx.shipment, ctx.trackingUrl);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8. RETURN INITIATED BY CUSTOMER
// ═══════════════════════════════════════════════════════════════════════════════
const buildReturnInitiatedHtml = (order, shipment, returnId, reason) => {
  const returnCard = `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border:1px solid #e8eaee;border-radius:12px;margin-bottom:20px;">
      <tr>
        <td style="padding:16px;">
          ${cardHeader('Return Request', 'Return Details & Status')}
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            ${kvRow('Return ID', `<span style="font-family:monospace;">${esc(returnId)}</span>`)}
            ${kvRow('Order ID', `<span style="font-family:monospace;">#${esc(order.order_id || '—')}</span>`)}
            ${kvRow('Shipment ID', `<span style="font-family:monospace;">${esc(shipment.shipment_id || '—')}</span>`)}
            ${kvRow('Reason', esc(titleCase(reason || 'Not specified')))}
            ${kvRow('Review Status', statusPill('Under Review', 'warning'), true)}
          </table>
        </td>
      </tr>
    </table>`;

  const body = `
    ${buildAlertBanner({
      tone: 'info',
      title: 'Keep Your Item Ready in Original Packaging',
      message: 'Our returns team is reviewing your request and will confirm pickup approval within <strong>24–48 hours</strong>. Please keep tags and original packaging intact, and do not ship the item before approval.',
    })}
    ${returnCard}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}`;

  return masterWrap({
    preheader: `We received your return request ${returnId} for Order #${order.order_id}.`,
    statusBadgeLabel: 'Under Review',
    statusTone: 'warning',
    headerTitle: 'Return Request Received',
    headerSub: `Hi ${order.full_name}, we have logged your return request.`,
    headerText: 'Our support team will verify your request and email you pickup details within 24–48 hours.',
    ctaLabel: 'View Return Policy',
    ctaUrl: `${SITE}/return-policy`,
    heroMeta: [
      ['Return ID', returnId || '—'],
      ['Order ID', `#${order.order_id || '—'}`],
      ['Shipment', shipment.shipment_id || '—'],
    ],
    body,
  });
};

const sendReturnInitiated = async (email, name, shipment, returnId, reason, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Return Request Received — ${returnId} | Shri Ram Clothings`;
  const html = buildReturnInitiatedHtml(ctx.order, ctx.shipment, returnId, reason);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 9. RETURN APPROVED
// ═══════════════════════════════════════════════════════════════════════════════
const buildReturnApprovedHtml = (order, shipment, returnId) => {
  const returnCard = `
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border:1px solid #e8eaee;border-radius:12px;margin-bottom:20px;">
      <tr>
        <td style="padding:16px;">
          ${cardHeader('Return Approved', 'Pickup & Refund Summary')}
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            ${kvRow('Return ID', `<span style="font-family:monospace;">${esc(returnId)}</span>`)}
            ${kvRow('Order ID', `<span style="font-family:monospace;">#${esc(order.order_id || '—')}</span>`)}
            ${kvRow('Shipment ID', `<span style="font-family:monospace;">${esc(shipment.shipment_id || '—')}</span>`)}
            ${kvRow('Approval Status', statusPill('Approved', 'success'), true)}
          </table>
        </td>
      </tr>
    </table>`;

  const body = `
    ${buildAlertBanner({
      tone: 'success',
      title: 'Next Steps for Reverse Pickup',
      message: `
        1. Pack the item securely in its original Shri Ram Clothings packaging with all tags attached.<br />
        2. Our courier partner will contact you within <strong>24–48 hours</strong> to collect the parcel.<br />
        3. Once received and quality-checked, your refund will be processed within <strong>3–5 business days</strong>.`,
    })}
    ${returnCard}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}`;

  return masterWrap({
    preheader: `Your return request ${returnId} has been approved.`,
    statusBadgeLabel: 'Return Approved',
    statusTone: 'success',
    headerTitle: 'Return Request Approved!',
    headerSub: `Hi ${order.full_name}, your return pickup is being scheduled.`,
    headerText: 'Please keep the package sealed and ready for handover when our courier executive reaches out.',
    ctaLabel: 'Contact Support',
    ctaUrl: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Return ${returnId}`)}`,
    heroMeta: [
      ['Return ID', returnId || '—'],
      ['Order ID', `#${order.order_id || '—'}`],
      ['Shipment', shipment.shipment_id || '—'],
    ],
    body,
  });
};

const sendReturnApproved = async (email, name, shipment, returnId, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Return Approved — ${returnId} | Shri Ram Clothings`;
  const html = buildReturnApprovedHtml(ctx.order, ctx.shipment, returnId);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

// ═══════════════════════════════════════════════════════════════════════════════
// 10. SHIPMENT CANCELLED
// ═══════════════════════════════════════════════════════════════════════════════
const buildShipmentCancelledHtml = (order, shipment, reason) => {
  const isPaid = (order.payment_status || '').toLowerCase() === 'paid';
  const body = `
    ${buildAlertBanner({
      tone: 'danger',
      title: 'Shipment Cancelled',
      message: `<strong>Reason:</strong> ${esc(reason || 'Cancelled as requested')}<br /><br />${
        isPaid
          ? 'Your paid amount will be automatically refunded to your original payment method within <strong>5–7 business days</strong>.'
          : 'No online payment will be deducted for this shipment.'
      }`,
    })}
    ${buildInfoCardsBlock(order, shipment)}
    ${buildProductsBlock(order.items)}
    ${buildPaymentBlock(order, shipment)}`;

  return masterWrap({
    preheader: `Shipment ${shipment.shipment_id} for Order #${order.order_id} has been cancelled.`,
    statusBadgeLabel: 'Cancelled',
    statusTone: 'danger',
    headerTitle: 'Shipment Cancelled',
    headerSub: `Hi ${order.full_name}, this shipment has been cancelled.`,
    headerText: 'We apologise for any inconvenience. Any applicable refund has been initiated automatically.',
    ctaLabel: 'Explore Shri Ram Clothings Store',
    ctaUrl: SITE,
    heroMeta: buildHeroMeta(order, shipment),
    body,
  });
};

const sendShipmentCancelled = async (email, name, shipment, reason, order = {}) => {
  const ctx = await enrichEmailContext(email, name, shipment, order);
  const subject = `Shipment Cancelled — #${ctx.order.order_id} | Shri Ram Clothings`;
  const html = buildShipmentCancelledHtml(ctx.order, ctx.shipment, reason);
  return sendMail(email, subject, html, [], { brand: ctx.brand });
};

module.exports = {
  sendShipmentCreated,
  sendShipmentPacked,
  sendShipmentDispatched,
  sendOutForDelivery,
  sendShipmentDelivered,
  sendDeliveryFailed,
  sendRTOInitiated,
  sendReturnInitiated,
  sendReturnApproved,
  sendShipmentCancelled,
  // Pure HTML builders exported for testing / previews
  buildShipmentCreatedHtml,
  buildShipmentPackedHtml,
  buildShipmentDispatchedHtml,
  buildOutForDeliveryHtml,
  buildShipmentDeliveredHtml,
  buildDeliveryFailedHtml,
  buildRTOInitiatedHtml,
  buildReturnInitiatedHtml,
  buildReturnApprovedHtml,
  buildShipmentCancelledHtml,
};

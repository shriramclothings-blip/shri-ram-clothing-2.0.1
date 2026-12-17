'use strict';

const LIVE_SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://shriramclothings.in').trim().replace(/\/$/, '');
const LIVE_BACKEND_URL = (process.env.PUBLIC_BACKEND_URL || 'https://shri-ram-clothing-2-0-1.onrender.com').trim().replace(/\/$/, '');

const isLocalUrl = (url = '') =>
  /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(String(url || '').trim());

/**
 * Always resolves to the public live website URL (never localhost/127.0.0.1)
 * for customer-facing invoice QR codes, WhatsApp links, and email buttons.
 */
function getPublicSiteUrl() {
  const candidates = [
    process.env.PUBLIC_SITE_URL,
    ...String(process.env.SITE_URL || '').split(','),
    ...String(process.env.FRONTEND_URL || '').split(','),
  ]
    .map((u) => String(u || '').trim().replace(/\/$/, ''))
    .filter(Boolean);

  const nonLocal = candidates.find((u) => /^https?:\/\//i.test(u) && !isLocalUrl(u));
  return nonLocal || LIVE_SITE_URL;
}

/**
 * Always resolves to the public live backend API origin (never localhost/127.0.0.1)
 * for public short/tracking redirect links sent to customers.
 */
function getPublicBackendUrl() {
  const candidates = [
    process.env.PUBLIC_BACKEND_URL,
    process.env.BACKEND_URL,
    process.env.RENDER_EXTERNAL_URL,
  ]
    .map((u) => String(u || '').trim().replace(/\/$/, ''))
    .filter(Boolean);

  const nonLocal = candidates.find((u) => /^https?:\/\//i.test(u) && !isLocalUrl(u));
  return nonLocal || LIVE_BACKEND_URL;
}

/**
 * Resolves the live online invoice link for any order record and rewrites any
 * legacy `http://localhost:...` string stored in `invoice_qr_data`.
 */
function resolvePublicInvoiceUrl(order = {}) {
  const base = getPublicSiteUrl();
  if (order?.invoice_token) {
    return `${base}/invoice/${order.invoice_token}`;
  }
  const raw = String(order?.invoice_qr_data || '').trim();
  if (raw) {
    if (isLocalUrl(raw)) {
      return raw.replace(/^https?:\/\/[^/]+/i, base);
    }
    return raw;
  }
  if (order?.invoice_number || order?.bill_no || order?.order_id) {
    const q = encodeURIComponent(order.invoice_number || order.bill_no || order.order_id);
    return `${base}/my-billing?bill=${q}`;
  }
  return `${base}/my-billing`;
}

module.exports = {
  LIVE_SITE_URL,
  LIVE_BACKEND_URL,
  isLocalUrl,
  getPublicSiteUrl,
  getPublicBackendUrl,
  resolvePublicInvoiceUrl,
};

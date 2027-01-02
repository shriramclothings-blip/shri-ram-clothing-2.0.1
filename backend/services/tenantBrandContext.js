'use strict';

const { AsyncLocalStorage } = require('async_hooks');
const { pool } = require('../config/db');

const als = new AsyncLocalStorage();
const _brandCache = new Map();
const CACHE_TTL_MS = 60 * 1000;

const BACKEND_SENTINEL = '__PROTECTED_RENDER_HOST__';
const APK_SENTINEL = '__PROTECTED_APK_PATH__';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildBrandObject(row = {}) {
  const businessId = Number(row.business_id || row.id || 1);
  const tenantKey = String(row.tenant_key || row.business_slug || 'shri_ram').toLowerCase();
  const isPrimary = businessId === 1 || tenantKey === 'shri_ram';
  const branding = typeof row.branding === 'object' && row.branding ? row.branding : {};
  const name = row.business_name || row.name || (isPrimary ? 'Shri Ram Clothings' : 'SHIV NOVELTY NX');
  const phone = branding.supportPhone || row.phone || (isPrimary ? '+91 87588 69112' : '+91 79846 26447');
  const email = branding.supportEmail || row.email || (isPrimary ? 'support@shriramclothings.in' : 'support@shivnoveltynx.in');
  const rawSite = row.website || branding.website || (isPrimary ? 'https://www.shriramclothings.in' : 'https://www.shivnoveltynx.in');
  const website = /^https?:\/\//i.test(rawSite) ? rawSite.replace(/\/+$/, '') : `https://${rawSite.replace(/\/+$/, '')}`;
  const siteHost = website.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const phoneDigits = String(phone).replace(/\D/g, '').slice(-10) || (isPrimary ? '8758869112' : '7984626447');

  return {
    business_id: businessId,
    tenant_key: tenantKey,
    isPrimary,
    name: String(name).toUpperCase(),
    shortName: String(name),
    tagline: branding.tagline || (isPrimary ? 'Style | Comfort | Confidence' : 'Shop Smart. Live Better.'),
    email,
    phone,
    phoneDigits,
    phoneE164: `91${phoneDigits}`,
    website,
    siteHost,
    address: row.address || (isPrimary ? 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001, India' : `${name} Retail Hub, India`),
    primaryColor: branding.primaryColor || (isPrimary ? '#1a1a18' : '#111111'),
    accentColor: branding.accentColor || (isPrimary ? '#c9a96e' : '#2C2A27'),
    logoUrl: row.logo_url || branding.logoUrl || null,
  };
}

function runWithTenantBrand(tenant, fn) {
  const brand = tenant ? (typeof tenant.isPrimary === 'boolean' ? tenant : buildBrandObject(tenant)) : null;
  return als.run(brand, fn);
}

function getActiveBrand() {
  return als.getStore() || null;
}

async function getBrandByBusinessId(businessId) {
  const id = Number(businessId || 1);
  if (id === 1) return buildBrandObject({ id: 1, tenant_key: 'shri_ram', name: 'Shri Ram Clothings' });

  const now = Date.now();
  const hit = _brandCache.get(id);
  if (hit && (now - hit.at) < CACHE_TTL_MS) return hit.brand;

  try {
    const r = await pool.query(
      `SELECT b.id, b.name, b.slug, b.tenant_key, b.phone, b.email, b.address, b.branding,
              s.business_name, s.tagline, s.phone AS inv_phone, s.email AS inv_email,
              s.website, s.registered_address, s.accent_color, s.logo_url
       FROM src_businesses b
       LEFT JOIN src_tenant_invoice_settings s ON s.business_id = b.id
       WHERE b.id = $1 LIMIT 1`,
      [id]
    );
    if (r.rows.length) {
      const row = r.rows[0];
      const brand = buildBrandObject({
        ...row,
        name: row.business_name || row.name,
        phone: row.inv_phone || row.branding?.supportPhone || row.phone,
        email: row.inv_email || row.branding?.supportEmail || row.email,
        address: row.registered_address || row.address,
        branding: {
          ...(row.branding || {}),
          ...(row.tagline ? { tagline: row.tagline } : {}),
          ...(row.accent_color ? { primaryColor: row.accent_color } : {}),
        },
      });
      _brandCache.set(id, { brand, at: now });
      return brand;
    }
  } catch (err) {
    console.warn('[tenantBrandContext] lookup warning:', err.message);
  }
  return buildBrandObject({ id, tenant_key: 'store', name: 'Store' });
}

/**
 * Dynamically rebrands any legacy email HTML, subject, WhatsApp message, or push text
 * ONLY when active tenant is NOT Shri Ram Clothings (isPrimary === false).
 * Leaves Shri Ram Clothings output byte-for-byte unchanged.
 * Protects backend Render host & APK paths so API links never break.
 */
function applyBrandToText(input, brandOverride = undefined) {
  if (typeof input !== 'string' || !input) return input;
  const brand = brandOverride !== undefined ? brandOverride : getActiveBrand();
  if (!brand || brand.isPrimary) return input;

  const bareHost = brand.siteHost.replace(/^www\./i, '');
  const logoBadgeHtml = brand.logoUrl
    ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.shortName)}" style="height:48px;width:auto;max-width:220px;display:block;margin:0 auto 10px" />`
    : `<div style="display:inline-block;padding:8px 18px;border:1.5px solid ${escapeHtml(brand.accentColor)};border-radius:4px;font-family:Georgia,serif;font-size:17px;font-weight:700;letter-spacing:0.12em;color:${escapeHtml(brand.primaryColor)};background:#ffffff;margin:0 auto 10px;">${escapeHtml(brand.name)}</div>`;

  let out = input
    .split('shri-ram-clothing-2-0-1.onrender.com').join(BACKEND_SENTINEL)
    .split('shriram-youpi-observer.apk').join(APK_SENTINEL);

  // Replace entire hardcoded Shri Ram <img> logo tags first (prevents broken image icon)
  out = out
    .replace(/<img\b[^>]*shriram-clothings\/branding\/logo-(?:light|dark)(?:-official)?\.png[^>]*>/gi, logoBadgeHtml)
    .replace(/<img\b[^>]*\/logo-(?:light|dark)\.png[^>]*>/gi, logoBadgeHtml)
    .replace(/<img\b[^>]*\/logo\.png[^>]*>/gi, logoBadgeHtml);

  // Replace any bare hardcoded Shri Ram logo URLs
  out = out
    .replace(/https?:\/\/[^"'\s>]*shriram-clothings\/branding\/logo-(?:light|dark)(?:-official)?\.png/gi, brand.logoUrl || '')
    .replace(/https?:\/\/[^"'\s>]*\/logo-(?:light|dark)\.png/gi, brand.logoUrl || '')
    .replace(/https?:\/\/[^"'\s>]*\/logo\.png/gi, brand.logoUrl || '');

  // Normalize any legacy shivnoveltynx.com references -> canonical .in domain
  out = out
    .replace(/https?:\/\/(?:www\.)?shivnoveltynx\.com/gi, 'https://www.shivnoveltynx.in')
    .replace(/\bwww\.shivnoveltynx\.com\b/gi, 'www.shivnoveltynx.in')
    .replace(/@shivnoveltynx\.com\b/gi, '@shivnoveltynx.in')
    .replace(/\bshivnoveltynx\.com\b/gi, 'shivnoveltynx.in');

  // Fix legacy shipping-policy route -> /shipping for Shiv Novelty NX
  out = out.replace(/\/shipping-policy\b/gi, '/shipping');

  // Emails & domains
  out = out
    .replace(/support@shriramclothings\.in/gi, brand.email)
    .replace(/noreply@shriramclothings\.in/gi, brand.email)
    .replace(/contact@shriramclothings\.in/gi, brand.email)
    .replace(/https?:\/\/(?:www\.)?shriramclothings\.in/gi, brand.website)
    .replace(/\bwww\.shriramclothings\.in\b/gi, bareHost)
    .replace(/\bshriramclothings\.in\b/gi, bareHost)
    .replace(/\bshriramclothings\b/gi, brand.tenant_key.replace(/_/g, ''));

  // Brand names, apostrophe variants, taglines, addresses, phones
  out = out
    .replace(/SHRI RAM CLOTHINGS/g, brand.name)
    .replace(/Shri Ram Clothing's/gi, brand.shortName)
    .replace(/Shri Ram Clothings/gi, brand.shortName)
    .replace(/Shri Ram Clothing/gi, brand.shortName)
    .replace(/Shri Ram Express/gi, `${brand.shortName} Express`)
    .replace(/Dinesh Global Enterprise Private Limited/gi, 'Dinesh Global Enterprises Pvt. Ltd.')
    .replace(/Dinesh Global Enterprise Pvt\. Ltd\./gi, 'Dinesh Global Enterprises Pvt. Ltd.')
    .replace(/Wear the Elegance/gi, brand.tagline)
    .replace(/Style\s*\|\s*Comfort\s*\|\s*Confidence/gi, brand.tagline)
    .replace(/Silver Square Link,?\s*Near Sravan Choukdi,?\s*Bharuch,?\s*Gujarat\s*-?\s*392001,?\s*India/gi, brand.address)
    .replace(/Silver Square Link,?\s*Near Sravan Choukdi,?\s*Bharuch,?\s*Gujarat\s*-?\s*392001/gi, brand.address)
    .replace(/Silver Square Link,?\s*Near Sravan Choukdi/gi, `${brand.shortName} Retail Hub`)
    .replace(/\+91[\s-]?87588[\s-]?69112/g, brand.phone)
    .replace(/\b918758869112\b/g, brand.phoneE164)
    .replace(/\b87588[\s-]?69112\b/g, brand.phoneDigits)
    .replace(/\+91[\s-]?91049[\s-]?58505/g, brand.phone)
    .replace(/\b919104958505\b/g, brand.phoneE164)
    .replace(/\b91049[\s-]?58505\b/g, brand.phoneDigits);

  return out
    .split(BACKEND_SENTINEL).join('shri-ram-clothing-2-0-1.onrender.com')
    .split(APK_SENTINEL).join('shriram-youpi-observer.apk');
}

function clearBrandCache(businessId = null) {
  if (businessId) _brandCache.delete(Number(businessId));
  else _brandCache.clear();
}

module.exports = {
  buildBrandObject,
  runWithTenantBrand,
  getActiveBrand,
  getBrandByBusinessId,
  applyBrandToText,
  clearBrandCache,
};

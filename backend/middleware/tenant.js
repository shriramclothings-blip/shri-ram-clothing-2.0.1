'use strict';
const { pool } = require('../config/db');
const { runWithTenantBrand } = require('../services/tenantBrandContext');

const normalizeHost = (value = '') => {
  const s = String(value || '').trim().toLowerCase();
  if (!s) return '';
  try {
    if (s.startsWith('http://') || s.startsWith('https://')) {
      return new URL(s).hostname.toLowerCase();
    }
  } catch { /* fall through */ }
  return s.replace(/:\d+$/, '').replace(/^www\./, '');
};

const rawHostNoPort = (value = '') => {
  const s = String(value || '').trim().toLowerCase();
  if (!s) return '';
  try {
    if (s.startsWith('http://') || s.startsWith('https://')) {
      return new URL(s).hostname.toLowerCase();
    }
  } catch { /* fall through */ }
  return s.replace(/:\d+$/, '');
};

// Lightweight in-memory tenant cache (60s TTL) to avoid DB hit on every request
const _cache = {
  byHost: new Map(),
  byKey: new Map(),
  defaultTenant: null,
  loadedAt: 0,
};
const CACHE_TTL_MS = 60 * 1000;

async function refreshTenantCacheIfStale() {
  if (_cache.loadedAt && (Date.now() - _cache.loadedAt) < CACHE_TTL_MS) return;
  try {
    const [domainsRes, bizRes] = await Promise.all([
      pool.query(
        `SELECT d.id AS domain_id, d.host, d.type, d.business_id, d.store_id, d.warehouse_id,
                b.name AS business_name, b.slug AS business_slug, b.tenant_key, b.storage_prefix,
                b.phone, b.email, b.address,
                b.branding, b.policies, b.chatbot_config, b.seo_config, b.currency, b.timezone,
                s.name AS store_name, w.name AS warehouse_name
         FROM src_domains d
         JOIN src_businesses b ON b.id = d.business_id AND b.is_active = TRUE
         LEFT JOIN src_stores s ON s.id = d.store_id
         LEFT JOIN src_warehouses w ON w.id = d.warehouse_id
         WHERE d.is_active = TRUE`
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id AS business_id, name AS business_name, slug AS business_slug,
                tenant_key, storage_prefix, phone, email, address,
                branding, policies, chatbot_config, seo_config,
                currency, timezone
         FROM src_businesses
         WHERE is_active = TRUE
         ORDER BY id ASC`
      ).catch(() => ({ rows: [] })),
    ]);

    _cache.byHost.clear();
    _cache.byKey.clear();
    _cache.defaultTenant = null;

    for (const d of domainsRes.rows) {
      const entry = {
        host: d.host,
        type: d.type || 'business',
        business_id: d.business_id,
        business_name: d.business_name,
        business_slug: d.business_slug,
        tenant_key: d.tenant_key || d.business_slug,
        storage_prefix: d.storage_prefix || `tenants/${d.business_slug}`,
        store_id: d.store_id || null,
        warehouse_id: d.warehouse_id || null,
        store_name: d.store_name || null,
        warehouse_name: d.warehouse_name || null,
        domain_id: d.domain_id,
        phone: d.phone || null,
        email: d.email || null,
        address: d.address || null,
        branding: d.branding || {},
        policies: d.policies || {},
        chatbot_config: d.chatbot_config || {},
        seo_config: d.seo_config || {},
        currency: d.currency || 'INR',
        timezone: d.timezone || 'Asia/Kolkata',
      };
      _cache.byHost.set(rawHostNoPort(d.host), entry);
      _cache.byHost.set(normalizeHost(d.host), entry);
    }

    for (const b of bizRes.rows) {
      const entry = {
        host: null,
        type: 'business',
        business_id: b.business_id,
        business_name: b.business_name,
        business_slug: b.business_slug,
        tenant_key: b.tenant_key || b.business_slug,
        storage_prefix: b.storage_prefix || `tenants/${b.business_slug}`,
        store_id: null,
        warehouse_id: null,
        phone: b.phone || null,
        email: b.email || null,
        address: b.address || null,
        branding: b.branding || {},
        policies: b.policies || {},
        chatbot_config: b.chatbot_config || {},
        seo_config: b.seo_config || {},
        currency: b.currency || 'INR',
        timezone: b.timezone || 'Asia/Kolkata',
      };
      if (b.tenant_key) _cache.byKey.set(String(b.tenant_key).toLowerCase(), entry);
      if (b.business_slug) _cache.byKey.set(String(b.business_slug).toLowerCase(), entry);
      if (!_cache.defaultTenant || b.business_slug === 'shriramclothings') {
        _cache.defaultTenant = entry;
      }
    }

    _cache.loadedAt = Date.now();
  } catch (err) {
    console.warn('Tenant cache refresh warning:', err.message);
  }
}

function invalidateTenantCache() {
  _cache.loadedAt = 0;
}

/**
 * Resolves tenant from trusted Origin/Referer/Host matched against src_domains.
 * A client-supplied X-Tenant-Key / X-Tenant-Slug is ONLY accepted when:
 *   1. It matches a registered active tenant in src_businesses, AND
 *   2. The request does NOT already resolve via a conflicting registered Origin/Host domain.
 * Unverified numeric business_id in body/query is NEVER trusted.
 */
const tenant = async (req, res, next) => {
  try {
    await refreshTenantCacheIfStale();

    const originHost = rawHostNoPort(req.headers.origin || '');
    const refererHost = rawHostNoPort(req.headers.referer || '');
    const reqHost = rawHostNoPort(req.headers.host || req.hostname || '');
    const explicitKey = String(
      req.headers['x-tenant-key'] || req.headers['x-tenant-slug'] || ''
    ).trim().toLowerCase();

    const isLocalHost = (h) => h === 'localhost' || h === '127.0.0.1' || h === '::1';

    let resolved = null;
    let source = 'default';

    // 1. Trusted Origin domain match (highest priority for cross-origin storefronts)
    if (originHost && !isLocalHost(originHost)) {
      resolved = _cache.byHost.get(originHost) || _cache.byHost.get(normalizeHost(originHost)) || null;
      if (resolved) source = 'origin_domain';
    }

    // 2. Trusted Referer domain match
    if (!resolved && refererHost && !isLocalHost(refererHost)) {
      resolved = _cache.byHost.get(refererHost) || _cache.byHost.get(normalizeHost(refererHost)) || null;
      if (resolved) source = 'referer_domain';
    }

    // 3. Request Host domain match (when served from custom domain directly)
    if (!resolved && reqHost && !isLocalHost(reqHost)) {
      resolved = _cache.byHost.get(reqHost) || _cache.byHost.get(normalizeHost(reqHost)) || null;
      if (resolved) source = 'host_domain';
    }

    // 4. Verified tenant key header (for dev/localhost or cross-origin Vite/Vercel previews
    //    whose preview domain isn't yet in src_domains, provided it didn't conflict with step 1-3)
    if (!resolved && explicitKey && _cache.byKey.has(explicitKey)) {
      resolved = _cache.byKey.get(explicitKey);
      source = 'tenant_key';
    }

    // 5. Strict conflict guard: if a registered domain resolved to Business A,
    //    reject a mismatched X-Tenant-Key trying to spoof Business B (non-admin spoofing attempt).
    if (resolved && explicitKey && source.endsWith('_domain')) {
      const requested = _cache.byKey.get(explicitKey);
      if (requested && requested.business_id !== resolved.business_id) {
        req.tenantMismatch = {
          domainBusinessId: resolved.business_id,
          headerBusinessId: requested.business_id,
          headerKey: explicitKey,
        };
      }
    }

    // 6. Safe backward-compatible default for legacy Shri Ram Clothings requests
    if (!resolved && _cache.defaultTenant) {
      resolved = _cache.defaultTenant;
      source = 'default_primary';
    }

    if (resolved) {
      req.tenant = {
        ...resolved,
        host: originHost || reqHost || resolved.host || null,
        resolved_by: source,
        is_explicit_tenant: source !== 'default_primary',
      };
      req.businessId = resolved.business_id;
    } else {
      // Fallback safe shape if DB has no rows yet during bootstrap
      req.tenant = {
        host: originHost || reqHost || null,
        type: 'public',
        business_id: null,
        business_slug: 'shriramclothings',
        tenant_key: 'shri_ram',
        storage_prefix: 'tenants/shri-ram',
        store_id: null,
        warehouse_id: null,
        resolved_by: 'fallback',
        is_explicit_tenant: false,
      };
      req.businessId = null;
    }

    return runWithTenantBrand(req.tenant, () => next());
  } catch (err) {
    console.error('Tenant middleware error:', err.message);
    req.tenant = {
      host: null,
      type: 'public',
      business_id: null,
      tenant_key: 'shri_ram',
      storage_prefix: 'tenants/shri-ram',
      store_id: null,
      warehouse_id: null,
      resolved_by: 'error_fallback',
      is_explicit_tenant: false,
    };
    next();
  }
};

function getEffectiveBusinessId(req) {
  // SECURITY: For authenticated non-super_admin users, ALWAYS enforce their verified
  // business_id from DB so omitting X-Tenant-Key can NEVER leak another tenant's data.
  if (req.user && req.user.id && req.user.role !== 'super_admin' && req.user.business_id) {
    return Number(req.user.business_id);
  }
  return Number(req.tenant?.business_id || req.user?.business_id || 1);
}

function getTenantStoragePrefix(req) {
  const raw = req.tenant?.storage_prefix || (req.tenant?.business_slug ? `tenants/${req.tenant.business_slug}` : 'tenants/shri-ram');
  return String(raw).replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '');
}

function getTenantCacheKey(req, key) {
  const scope = req.tenant?.business_id || req.user?.business_id || 'default';
  return `t:${scope}:${key}`;
}

/**
 * Ensures an authenticated user can only act on their own business tenant.
 * super_admin may operate across tenants when explicitly authorised.
 */
function assertTenantAccess(req, targetBusinessId) {
  if (!targetBusinessId) return true;
  if (req.user?.role === 'super_admin') return true;
  const userBizId = req.user?.business_id ? Number(req.user.business_id) : null;
  if (userBizId && Number(targetBusinessId) !== userBizId) {
    const err = new Error('Forbidden: cross-tenant access denied');
    err.status = 403;
    throw err;
  }
  return true;
}

const requireTenant = (req, res, next) => {
  if (!req.tenant?.business_id) {
    return res.status(400).json({ message: 'Unable to resolve business tenant' });
  }
  next();
};

const enforceNoTenantSpoof = (req, res, next) => {
  if (req.tenantMismatch && req.user?.role !== 'super_admin') {
    return res.status(403).json({ message: 'Forbidden: tenant header does not match registered domain' });
  }
  next();
};

module.exports = {
  tenant,
  requireTenant,
  enforceNoTenantSpoof,
  getEffectiveBusinessId,
  getTenantStoragePrefix,
  getTenantCacheKey,
  assertTenantAccess,
  invalidateTenantCache,
  refreshTenantCacheIfStale,
  getRegisteredHosts: () => Array.from(_cache.byHost.keys()),
};

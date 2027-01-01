'use strict';
const router = require('express').Router();
const { pool } = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');
const { getEffectiveBusinessId, invalidateTenantCache } = require('../middleware/tenant');
const { clearBrandCache } = require('../services/tenantBrandContext');

/**
 * GET /api/tenant/config
 * Public endpoint returning ONLY safe storefront configuration for the resolved tenant.
 * Never exposes credentials, secrets, or other tenants' data.
 */
router.get('/config', async (req, res) => {
  try {
    const bizId = getEffectiveBusinessId(req);
    const bizRes = await pool.query(
      `SELECT id, name, slug, tenant_key, storage_prefix, currency, timezone,
              phone, email, address, gst_number, branding, policies, chatbot_config, seo_config, settings
       FROM src_businesses
       WHERE id = $1 AND is_active = TRUE
       LIMIT 1`,
      [bizId]
    );
    if (!bizRes.rows.length) {
      return res.status(404).json({ message: 'Tenant business not found' });
    }
    const b = bizRes.rows[0];
    res.json({
      id: b.id,
      name: b.name,
      slug: b.slug,
      tenant_key: b.tenant_key || b.slug,
      currency: b.currency || 'INR',
      timezone: b.timezone || 'Asia/Kolkata',
      phone: b.phone || b.branding?.supportPhone || null,
      email: b.email || b.branding?.supportEmail || null,
      address: b.address || null,
      gst_number: b.gst_number || null,
      branding: b.branding || {},
      policies: b.policies || {},
      chatbot_config: b.chatbot_config || {},
      seo_config: b.seo_config || {},
      settings: {
        freeShippingThreshold: b.branding?.freeShippingThreshold ?? 1599,
        announcementText: b.branding?.announcementText || '',
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/**
 * PUT /api/tenant/config
 * Tenant admin updates ONLY their own business branding, policies, chatbot & SEO settings.
 */
router.put('/config', auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin'), async (req, res) => {
  try {
    const bizId = req.user.role === 'super_admin' && req.body.business_id
      ? Number(req.body.business_id)
      : getEffectiveBusinessId(req);

    const { name, phone, email, address, gst_number, branding, policies, chatbot_config, seo_config } = req.body || {};
    const fields = [];
    const values = [];
    let idx = 1;

    if (name !== undefined)           { fields.push(`name=$${idx++}`); values.push(String(name).trim()); }
    if (phone !== undefined)          { fields.push(`phone=$${idx++}`); values.push(phone); }
    if (email !== undefined)          { fields.push(`email=$${idx++}`); values.push(email); }
    if (address !== undefined)        { fields.push(`address=$${idx++}`); values.push(address); }
    if (gst_number !== undefined)     { fields.push(`gst_number=$${idx++}`); values.push(gst_number); }
    if (branding !== undefined)       { fields.push(`branding=$${idx++}::jsonb`); values.push(JSON.stringify(branding)); }
    if (policies !== undefined)       { fields.push(`policies=$${idx++}::jsonb`); values.push(JSON.stringify(policies)); }
    if (chatbot_config !== undefined) { fields.push(`chatbot_config=$${idx++}::jsonb`); values.push(JSON.stringify(chatbot_config)); }
    if (seo_config !== undefined)     { fields.push(`seo_config=$${idx++}::jsonb`); values.push(JSON.stringify(seo_config)); }

    if (!fields.length) return res.status(400).json({ message: 'Nothing to update' });
    fields.push('updated_at=NOW()');
    values.push(bizId);

    const result = await pool.query(
      `UPDATE src_businesses SET ${fields.join(', ')} WHERE id=$${idx}
       RETURNING id, name, slug, tenant_key, phone, email, address, gst_number, branding, policies, chatbot_config, seo_config`,
      values
    );
    invalidateTenantCache();
    clearBrandCache(bizId);
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/**
 * GET /api/tenant/attribute-templates
 * Returns configurable product attribute templates for the resolved tenant.
 */
router.get('/attribute-templates', async (req, res) => {
  try {
    const bizId = getEffectiveBusinessId(req);
    const result = await pool.query(
      `SELECT id, category_slug, name, attribute_keys
       FROM src_tenant_attribute_templates
       WHERE business_id = $1
       ORDER BY name ASC`,
      [bizId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/**
 * GET /api/tenant/list (super_admin ONLY — platform-level administration)
 */
router.get('/list', auth, requireRole('super_admin'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT b.id, b.name, b.slug, b.tenant_key, b.storage_prefix, b.is_active, b.created_at,
              (SELECT json_agg(d.host) FROM src_domains d WHERE d.business_id = b.id AND d.is_active = TRUE) AS domains,
              (SELECT COUNT(*)::int FROM src_products p WHERE p.business_id = b.id AND p.deleted_at IS NULL) AS product_count,
              (SELECT COUNT(*)::int FROM src_orders o WHERE o.business_id = b.id) AS order_count
       FROM src_businesses b
       ORDER BY b.id ASC`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;

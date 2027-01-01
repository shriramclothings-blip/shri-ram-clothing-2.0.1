'use strict';

const { pool } = require('../config/db');
const { invalidate } = require('../services/cacheService');
const { getEffectiveBusinessId } = require('../middleware/tenant');
const {
  isClothingTenant,
  detectRetailSizeConfig,
  getTenantSizeMatrixPayload,
} = require('../config/tenantSizeMatrices');
const {
  COLOUR_PALETTE,
  sortVariants,
  detectSizeConfiguration,
  resolveProductSizeSystem,
  inferGarmentGroup,
  getEffectiveSizeGuide,
  recommendSize,
  syncProductVariants,
  checkVariantCodeConflicts,
  generateUniqueVariantBarcode,
} = require('../services/SizeManagementService');

// ── Public: Tenant-Specific Size Matrix & Attribute Library ──────────────────
const getTenantMatrix = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const tenantKey = req.tenant?.tenant_key || '';
    const [tplRes, guideRes, attrRes] = await Promise.all([
      pool.query(
        `SELECT t.*, t.size_guide_id AS default_guide_id, g.name AS guide_name
         FROM src_size_templates t
         LEFT JOIN src_size_guides g ON g.id = t.size_guide_id
         WHERE t.is_active = TRUE AND (t.business_id = $1 OR ($2 = TRUE AND t.business_id IS NULL))
         ORDER BY t.sort_order ASC, t.id ASC`,
        [businessId, isClothingTenant(tenantKey)]
      ),
      pool.query(
        `SELECT * FROM src_size_guides
         WHERE is_active = TRUE AND (business_id = $1 OR ($2 = TRUE AND business_id IS NULL))
         ORDER BY id ASC`,
        [businessId, isClothingTenant(tenantKey)]
      ),
      pool.query(
        `SELECT * FROM src_tenant_attribute_templates WHERE business_id = $1 ORDER BY id ASC`,
        [businessId]
      ).catch(() => ({ rows: [] })),
    ]);

    res.json({
      ...getTenantSizeMatrixPayload(tenantKey),
      templates: tplRes.rows,
      guides: guideRes.rows,
      attribute_templates: attrRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Public: Auto-detect suggested size system & template for category/title ──
const detectForCategory = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const tenantKey = req.tenant?.tenant_key || '';
    const clothing = isClothingTenant(tenantKey);
    const { category_id, category_slug, category_name, title } = req.query;
    let slug = category_slug || '';
    let name = category_name || '';

    if (category_id && !slug) {
      const catRes = await pool.query(
        'SELECT id, name, slug FROM src_categories WHERE id = $1 AND business_id = $2 LIMIT 1',
        [category_id, businessId]
      );
      if (catRes.rows.length) {
        slug = catRes.rows[0].slug || '';
        name = catRes.rows[0].name || '';
      }
    }

    const detected = clothing
      ? detectSizeConfiguration({ categorySlug: slug, categoryName: name, title: title || '' })
      : detectRetailSizeConfig({ categorySlug: slug, categoryName: name, title: title || '' });

    const [templatesRes, guidesRes] = await Promise.all([
      pool.query(
        `SELECT t.*, t.size_guide_id AS default_guide_id, g.name AS guide_name,
                COALESCE(g.garment_group, t.category_slug, 'general') AS garment_group
         FROM src_size_templates t
         LEFT JOIN src_size_guides g ON g.id = t.size_guide_id
         WHERE t.is_active = TRUE AND (t.business_id = $3 OR ($4 = TRUE AND t.business_id IS NULL))
         ORDER BY (t.size_system = $1) DESC, (t.category_slug = $2) DESC, t.sort_order ASC, t.id ASC`,
        [detected.size_system, detected.suggested_guide_category || slug || '', businessId, clothing]
      ),
      pool.query(
        `SELECT id, name, category_slug, garment_group, size_system, fit_note, columns, rows
         FROM src_size_guides
         WHERE is_active = TRUE AND (business_id = $3 OR ($4 = TRUE AND business_id IS NULL))
         ORDER BY (category_slug = $1) DESC, (size_system = $2) DESC, id ASC`,
        [detected.suggested_guide_category || '', detected.size_system, businessId, clothing]
      ),
    ]);

    res.json({
      is_clothing: clothing,
      detected,
      suggested_template: templatesRes.rows[0] || null,
      suggested_guide: guidesRes.rows.find(g => g.category_slug === detected.suggested_guide_category || g.size_system === detected.size_system) || null,
      templates: templatesRes.rows,
      guides: guidesRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Public: Full size configuration + dynamic size guide for a product ───────
const getProductSizing = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const pRes = await pool.query(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.id = $1 AND p.business_id = $2 AND p.deleted_at IS NULL LIMIT 1`,
      [req.params.productId, businessId]
    );
    if (!pRes.rows.length) return res.status(404).json({ message: 'Product not found' });
    const product = pRes.rows[0];
    const clothing = isClothingTenant(req.tenant?.tenant_key);

    const vRes = await pool.query(`SELECT * FROM src_product_variants WHERE product_id = $1`, [product.id]);
    const variants = sortVariants(vRes.rows);
    const size_system = resolveProductSizeSystem(product, variants);
    const size_mode = product.size_mode || (clothing ? 'multiple_sizes' : (
      ['no_size', 'free_size', 'standard_size'].includes(size_system) ? size_system : 'no_size'
    ));
    const garment_group = clothing ? inferGarmentGroup(product.category_slug, product.category_name, product.title) : (product.category_slug || 'general');
    const size_guide = await getEffectiveSizeGuide(product, variants);
    const retailMeta = clothing ? null : detectRetailSizeConfig({ categorySlug: product.category_slug, categoryName: product.category_name, title: product.title });

    res.json({
      product_id: product.id,
      is_clothing: clothing,
      size_mode,
      size_system,
      garment_group,
      fit_type: clothing ? (product.fit_type || 'Regular Fit') : null,
      size_label: clothing
        ? (size_system === 'numerical_waist' ? 'Select Waist Size' : 'Select Size')
        : (retailMeta?.label_prompt || 'Select Option'),
      variants,
      size_guide,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Public: Find Your Size recommendation calculator ─────────────────────────
const recommendProductSize = async (req, res) => {
  try {
    const { product_id, height_cm, weight_kg, chest, waist, hip, unit = 'in', fit_preference = 'Regular Fit' } = req.body;
    if (!product_id) return res.status(400).json({ message: 'product_id is required' });

    const pRes = await pool.query(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.id = $1 AND p.deleted_at IS NULL LIMIT 1`,
      [product_id]
    );
    if (!pRes.rows.length) return res.status(404).json({ message: 'Product not found' });
    const product = pRes.rows[0];

    const vRes = await pool.query(`SELECT * FROM src_product_variants WHERE product_id = $1`, [product.id]);
    const variants = sortVariants(vRes.rows);
    const size_guide = await getEffectiveSizeGuide(product, variants);

    const recommendation = recommendSize({
      product,
      variants,
      sizeGuide: size_guide,
      input: { height_cm, weight_kg, chest, waist, hip, unit, fit_preference },
    });

    res.json(recommendation);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Public/Admin: List registered size systems ───────────────────────────────
const listSizeTypes = async (_req, res) => {
  try {
    const r = await pool.query('SELECT * FROM src_size_types ORDER BY id ASC');
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Admin: Size Templates CRUD & Duplicate (Tenant-Scoped) ───────────────────
const listTemplates = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const r = await pool.query(
      `SELECT t.*, t.size_guide_id AS default_guide_id, g.name AS guide_name,
              COALESCE(g.garment_group, t.category_slug, 'general') AS garment_group
       FROM src_size_templates t
       LEFT JOIN src_size_guides g ON g.id = t.size_guide_id
       WHERE t.business_id = $1
       ORDER BY t.sort_order ASC, t.size_system ASC, t.id ASC`,
      [businessId]
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createTemplate = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const {
      name,
      size_system = 'no_size',
      category_slug = null,
      gender = 'all',
      sizes = [],
      default_stock = 10,
      size_guide_id = null,
      default_guide_id = null,
      is_active = true,
      sort_order = 10,
    } = req.body;

    if (!name || !String(name).trim()) return res.status(400).json({ message: 'Template name is required' });
    const cleanSizes = Array.isArray(sizes)
      ? sizes.map(s => String(s).trim()).filter(Boolean)
      : String(sizes || '').split(',').map(s => s.trim()).filter(Boolean);

    const guideId = size_guide_id || default_guide_id || null;
    const r = await pool.query(
      `INSERT INTO src_size_templates
         (business_id, name, size_system, category_slug, gender, sizes, default_stock, size_guide_id, is_active, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) RETURNING *, size_guide_id AS default_guide_id`,
      [businessId, name.trim(), size_system, category_slug || null, gender, JSON.stringify(cleanSizes), Number(default_stock || 10), guideId, !!is_active, Number(sort_order || 10)]
    );
    res.status(201).json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateTemplate = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const { name, size_system, category_slug, gender, sizes, default_stock, size_guide_id, default_guide_id, is_active, sort_order } = req.body;
    const cur = await pool.query('SELECT * FROM src_size_templates WHERE id = $1 AND business_id = $2 LIMIT 1', [req.params.id, businessId]);
    if (!cur.rows.length) return res.status(404).json({ message: 'Template not found' });
    const prev = cur.rows[0];

    const cleanSizes = sizes !== undefined
      ? (Array.isArray(sizes)
          ? sizes.map(s => String(s).trim()).filter(Boolean)
          : String(sizes || '').split(',').map(s => s.trim()).filter(Boolean))
      : prev.sizes;

    const incomingGuide = size_guide_id !== undefined ? size_guide_id : default_guide_id;
    const resolvedGuide = incomingGuide !== undefined ? (incomingGuide || null) : prev.size_guide_id;

    const r = await pool.query(
      `UPDATE src_size_templates
       SET name = $1, size_system = $2, category_slug = $3, gender = $4,
           sizes = $5::jsonb, default_stock = $6, size_guide_id = $7, is_active = $8, sort_order = $9, updated_at = NOW()
       WHERE id = $10 AND business_id = $11 RETURNING *, size_guide_id AS default_guide_id`,
      [
        name !== undefined ? String(name).trim() : prev.name,
        size_system !== undefined ? size_system : prev.size_system,
        category_slug !== undefined ? (category_slug || null) : prev.category_slug,
        gender !== undefined ? gender : prev.gender,
        JSON.stringify(cleanSizes),
        default_stock !== undefined ? Number(default_stock || 0) : prev.default_stock,
        resolvedGuide,
        is_active !== undefined ? !!is_active : prev.is_active,
        sort_order !== undefined ? Number(sort_order) : prev.sort_order,
        req.params.id,
        businessId,
      ]
    );
    res.json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const duplicateTemplate = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const cur = await pool.query('SELECT * FROM src_size_templates WHERE id = $1 AND business_id = $2 LIMIT 1', [req.params.id, businessId]);
    if (!cur.rows.length) return res.status(404).json({ message: 'Template not found' });
    const src = cur.rows[0];
    const r = await pool.query(
      `INSERT INTO src_size_templates
         (business_id, name, size_system, category_slug, gender, sizes, default_stock, size_guide_id, is_active, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,TRUE,$9) RETURNING *, size_guide_id AS default_guide_id`,
      [businessId, `${src.name} (Copy)`, src.size_system, src.category_slug, src.gender || 'all', JSON.stringify(src.sizes || []), src.default_stock ?? 10, src.size_guide_id, (src.sort_order ?? 10) + 1]
    );
    res.status(201).json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const deleteTemplate = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await pool.query('DELETE FROM src_size_templates WHERE id = $1 AND business_id = $2', [req.params.id, businessId]);
    res.json({ message: 'Template deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Admin: Size Guides CRUD & Duplicate (Tenant-Scoped) ──────────────────────
const listGuides = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const r = await pool.query(
      'SELECT * FROM src_size_guides WHERE business_id = $1 ORDER BY garment_group ASC, size_system ASC, id ASC',
      [businessId]
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createGuide = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const {
      name,
      category_slug = null,
      garment_group = 'general',
      size_system = 'bangle_size',
      columns = [],
      rows = [],
      fit_note = null,
      is_active = true,
    } = req.body;

    if (!name || !String(name).trim()) return res.status(400).json({ message: 'Size guide name is required' });

    const r = await pool.query(
      `INSERT INTO src_size_guides
         (business_id, name, category_slug, garment_group, size_system, columns, rows, fit_note, is_active)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9) RETURNING *`,
      [businessId, name.trim(), category_slug || null, garment_group, size_system, JSON.stringify(columns), JSON.stringify(rows), fit_note, !!is_active]
    );
    res.status(201).json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateGuide = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const cur = await pool.query('SELECT * FROM src_size_guides WHERE id = $1 AND business_id = $2 LIMIT 1', [req.params.id, businessId]);
    if (!cur.rows.length) return res.status(404).json({ message: 'Size guide not found' });
    const prev = cur.rows[0];
    const { name, category_slug, garment_group, size_system, columns, rows, fit_note, is_active } = req.body;

    const r = await pool.query(
      `UPDATE src_size_guides
       SET name = $1, category_slug = $2, garment_group = $3, size_system = $4,
           columns = $5::jsonb, rows = $6::jsonb, fit_note = $7, is_active = $8, updated_at = NOW()
       WHERE id = $9 AND business_id = $10 RETURNING *`,
      [
        name !== undefined ? String(name).trim() : prev.name,
        category_slug !== undefined ? (category_slug || null) : prev.category_slug,
        garment_group !== undefined ? garment_group : prev.garment_group,
        size_system !== undefined ? size_system : prev.size_system,
        JSON.stringify(columns !== undefined ? columns : prev.columns),
        JSON.stringify(rows !== undefined ? rows : prev.rows),
        fit_note !== undefined ? fit_note : prev.fit_note,
        is_active !== undefined ? !!is_active : prev.is_active,
        req.params.id,
        businessId,
      ]
    );
    await invalidate(`t:${businessId}:products:*`);
    await invalidate('products:*');
    res.json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const duplicateGuide = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const cur = await pool.query('SELECT * FROM src_size_guides WHERE id = $1 AND business_id = $2 LIMIT 1', [req.params.id, businessId]);
    if (!cur.rows.length) return res.status(404).json({ message: 'Size guide not found' });
    const src = cur.rows[0];
    const r = await pool.query(
      `INSERT INTO src_size_guides
         (business_id, name, category_slug, garment_group, size_system, columns, rows, fit_note, is_active)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,TRUE) RETURNING *`,
      [businessId, `${src.name} (Copy)`, src.category_slug, src.garment_group, src.size_system, JSON.stringify(src.columns || []), JSON.stringify(src.rows || []), src.fit_note]
    );
    res.status(201).json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const deleteGuide = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await pool.query('DELETE FROM src_size_guides WHERE id = $1 AND business_id = $2', [req.params.id, businessId]);
    res.json({ message: 'Size guide deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Admin: Variant & Product Inventory History ────────────────────────────────
const getVariantHistory = async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT h.*, u.name AS actor_name
       FROM src_variant_inventory_history h
       LEFT JOIN src_users u ON u.id = h.created_by
       WHERE h.variant_id = $1
       ORDER BY h.created_at DESC, h.id DESC
       LIMIT 50`,
      [req.params.variantId]
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getProductInventoryHistory = async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT h.*, u.name AS actor_name
       FROM src_variant_inventory_history h
       LEFT JOIN src_users u ON u.id = h.created_by
       WHERE h.product_id = $1
       ORDER BY h.created_at DESC, h.id DESC
       LIMIT 100`,
      [req.params.productId]
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Admin: Apply a Size Template directly to an existing Product ──────────────
const applyTemplateToProduct = async (req, res) => {
  const { template_id, default_stock } = req.body;
  if (!template_id) return res.status(400).json({ message: 'template_id is required' });

  const businessId = getEffectiveBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const [pRes, tRes] = await Promise.all([
      client.query('SELECT * FROM src_products WHERE id = $1 AND business_id = $2 LIMIT 1', [req.params.productId, businessId]),
      client.query('SELECT * FROM src_size_templates WHERE id = $1 AND business_id = $2 LIMIT 1', [template_id, businessId]),
    ]);
    if (!pRes.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'Product not found' }); }
    if (!tRes.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'Template not found' }); }

    const product = pRes.rows[0];
    const tpl = tRes.rows[0];
    await client.query(
      `UPDATE src_products SET size_system = $1, size_template_id = $2, size_guide_id = COALESCE($3, size_guide_id) WHERE id = $4`,
      [tpl.size_system, tpl.id, tpl.size_guide_id || null, product.id]
    );

    const existingVars = await client.query('SELECT * FROM src_product_variants WHERE product_id = $1', [product.id]);
    const existingBySize = new Map(existingVars.rows.map(v => [String(v.size).trim().toUpperCase(), v]));
    const sizesList = Array.isArray(tpl.sizes) ? tpl.sizes : [];

    const fallbackStock = default_stock !== undefined ? Number(default_stock) : Number(tpl.default_stock ?? 10);
    const desired = sizesList.map(sz => {
      const prev = existingBySize.get(String(sz).trim().toUpperCase());
      return {
        id: prev?.id,
        size: sz,
        stock: prev ? prev.stock : fallbackStock,
        extra_price: prev ? prev.extra_price : 0,
        sku: prev?.sku,
        barcode: prev?.barcode,
        weight_grams: prev?.weight_grams,
        is_available: prev ? prev.is_available !== false : true,
        measurements: prev?.measurements || {},
      };
    });

    const variants = await syncProductVariants(client, product, desired, {
      actorId: req.user?.id || null,
      reason: 'template_applied',
      businessId: req.user?.business_id || null,
    });

    await client.query('COMMIT');
    await invalidate('products:*');
    await invalidate('rec:catalog:*');
    res.json({ message: 'Template applied', size_system: tpl.size_system, variants });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// ── Public: Predefined Fashion Colour Palette ─────────────────────────────────
const listColourPalette = (_req, res) => {
  res.json(COLOUR_PALETTE.map(c => ({ name: c.name, hex: c.hex, family: c.family, temp: c.temp })));
};

// ── Admin: Check & Resolve Barcode / SKU Conflicts Without Overwriting ────────
const checkBarcodeConflicts = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [req.body];
    const results = [];
    for (const item of items) {
      const conflicts = await checkVariantCodeConflicts(pool, {
        barcode: item?.barcode || null,
        sku: item?.sku || null,
        excludeVariantId: item?.variant_id || item?.id || null,
      });
      if (conflicts.length) {
        results.push({ ...item, conflicts });
      }
    }
    res.json({ has_conflicts: results.length > 0, conflicts: results });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const resolveBarcodeConflict = async (req, res) => {
  const { variant_id, action = 'generate_new', new_barcode = null } = req.body;
  if (!variant_id) return res.status(400).json({ message: 'variant_id is required' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const vRes = await client.query('SELECT * FROM src_product_variants WHERE id = $1 FOR UPDATE', [variant_id]);
    if (!vRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Variant not found' });
    }
    const v = vRes.rows[0];
    let targetBarcode = new_barcode ? String(new_barcode).trim() : null;
    if (action === 'generate_new' || !targetBarcode) {
      targetBarcode = await generateUniqueVariantBarcode(client, v.product_id, v.id);
    } else {
      const conflicts = await checkVariantCodeConflicts(client, { barcode: targetBarcode, excludeVariantId: v.id });
      if (conflicts.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: `Barcode "${targetBarcode}" is still assigned to another variant`, conflicts });
      }
    }
    const upd = await client.query(
      `UPDATE src_product_variants SET barcode = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [targetBarcode, v.id]
    );
    await client.query(`UPDATE src_erp_inventory_items SET barcode = $1, updated_at = NOW() WHERE variant_id = $2`, [targetBarcode, v.id]).catch(() => {});
    await client.query('COMMIT');
    await invalidate('products:*');
    res.json({ variant: upd.rows[0], message: `Assigned unique barcode ${targetBarcode}` });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

module.exports = {
  getTenantMatrix,
  detectForCategory,
  getProductSizing,
  recommendProductSize,
  listSizeTypes,
  listColourPalette,
  checkBarcodeConflicts,
  resolveBarcodeConflict,
  listTemplates,
  createTemplate,
  updateTemplate,
  duplicateTemplate,
  deleteTemplate,
  listGuides,
  createGuide,
  updateGuide,
  duplicateGuide,
  deleteGuide,
  getVariantHistory,
  getProductInventoryHistory,
  applyTemplateToProduct,
};

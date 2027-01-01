﻿const { pool } = require('../config/db');
const { cached, invalidate, CACHE } = require('../services/cacheService');
const { getResolvedCategorySettings } = require('./homepageController');
const { inferProductAttributes } = require('../services/ColourCompatibilityService');
const { generateUniqueProductCode } = require('../utils/productCodeGenerator');
let realtime = null;
try { realtime = require('../realtime'); } catch {}
const {
  COLOUR_PALETTE,
  sortVariants,
  resolveProductSizeSystem,
  detectSizeConfiguration,
  inferGarmentGroup,
  getEffectiveSizeGuide,
  syncProductColours,
  syncProductVariants,
  syncColourImages,
  buildProductVariantBundle,
} = require('../services/SizeManagementService');

async function getDisabledGendersList(req) {
  if (req.query.include_disabled === 'true') return [];
  const cs = await getResolvedCategorySettings(req.tenant?.business_id || null);
  // Multi-category retail tenants (non-clothing) never filter products by clothing gender
  if (cs.is_multi_category) return [];
  const disabled = new Set();
  if (!cs.men_enabled) disabled.add('men');
  if (!cs.women_enabled) disabled.add('women');
  for (const seg of cs.segments || []) {
    if (seg && seg.enabled === false && seg.slug) disabled.add(String(seg.slug).toLowerCase());
  }
  return [...disabled];
}

const { getEffectiveBusinessId, assertTenantAccess } = require('../middleware/tenant');
const { isClothingTenant, getFiltersForCategory } = require('../config/tenantSizeMatrices');

const getProducts = async (req, res) => {
  const {
    search, category, page = 1, limit = 12, featured, trending, sort = 'newest', seller, gender,
    color, colour, size, brand, min_price, max_price, in_stock, product_type,
    material, design, volume, weight, pack_quantity, buckle_type, strap_material, dial_type, case_diameter, connectivity,
  } = req.query;
  const businessId = getEffectiveBusinessId(req);
  const disabledGenders = await getDisabledGendersList(req);
  const normalizedGender = gender ? String(gender).trim().toLowerCase() : '';
  if (normalizedGender && disabledGenders.includes(normalizedGender)) {
    return res.json({ products: [], total: 0, page: Number(page), limit: Number(limit), segment_disabled: true });
  }

  const offset = (page - 1) * limit;
  const conditions = [
    `p.status = 'approved'`,
    `p.deleted_at IS NULL`,
    `COALESCE(p.website_visible, TRUE) = TRUE`,
    `p.business_id = $1`,
  ];
  const values = [businessId];
  let idx = 2;

  if (search) {
    conditions.push(`(
      p.title ILIKE $${idx} OR p.description ILIKE $${idx}
      OR COALESCE(p.product_code,'') ILIKE $${idx} OR COALESCE(p.barcode,'') ILIKE $${idx}
      OR EXISTS (
        SELECT 1 FROM src_product_variants vx
        WHERE vx.product_id = p.id AND (vx.sku ILIKE $${idx} OR vx.barcode ILIKE $${idx} OR COALESCE(vx.color,'') ILIKE $${idx})
      )
    )`);
    values.push(`%${search}%`);
    idx++;
  }
  if (category) {
    conditions.push(`(
      c.slug = $${idx}
      OR EXISTS (
        SELECT 1 FROM src_categories parent_c
        WHERE parent_c.id = c.parent_id AND parent_c.slug = $${idx} AND parent_c.business_id = $1
      )
      OR EXISTS (
        SELECT 1 FROM src_product_categories pc_map
        JOIN src_categories cm ON cm.id = pc_map.category_id
        LEFT JOIN src_categories cm_parent ON cm_parent.id = cm.parent_id
        WHERE pc_map.product_id = p.id AND pc_map.business_id = $1
          AND (cm.slug = $${idx} OR cm_parent.slug = $${idx})
      )
    )`);
    values.push(category);
    idx++;
  }
  if (product_type) { conditions.push(`p.product_type = $${idx}`); values.push(String(product_type).trim().toLowerCase()); idx++; }
  if (featured === 'true') { conditions.push(`p.is_featured = TRUE`); }
  if (trending === 'true') { conditions.push(`p.is_trending = TRUE`); }
  if (seller) { conditions.push(`p.seller_id = $${idx}`); values.push(seller); idx++; }
  if (normalizedGender) { conditions.push(`LOWER(p.gender) = $${idx}`); values.push(normalizedGender); idx++; }
  const filterColor = String(color || colour || '').trim();
  const filterSize = size && String(size).trim() ? String(size).trim() : '';
  if (filterColor && filterSize) {
    conditions.push(`EXISTS (
      SELECT 1 FROM src_product_variants vcs
      WHERE vcs.product_id = p.id
        AND UPPER(vcs.size) = UPPER($${idx})
        AND COALESCE(vcs.is_available,TRUE) = TRUE
        AND COALESCE(vcs.stock,0) > 0
        AND (
          LOWER(COALESCE(vcs.color,'')) = LOWER($${idx + 1})
          OR (
            COALESCE(TRIM(vcs.color),'') = ''
            AND (LOWER(COALESCE(p.primary_colour,'')) = LOWER($${idx + 1}) OR LOWER(COALESCE(p.colour_family,'')) = LOWER($${idx + 1}))
          )
        )
    )`);
    values.push(filterSize, filterColor);
    idx += 2;
  } else {
    if (filterColor) {
      conditions.push(`(
        LOWER(COALESCE(p.primary_colour,'')) = LOWER($${idx})
        OR LOWER(COALESCE(p.colour_family,'')) = LOWER($${idx})
        OR EXISTS (SELECT 1 FROM src_product_colours pc WHERE pc.product_id = p.id AND LOWER(pc.color_name) = LOWER($${idx}))
        OR EXISTS (SELECT 1 FROM src_product_variants vc WHERE vc.product_id = p.id AND LOWER(COALESCE(vc.color,'')) = LOWER($${idx}) AND COALESCE(vc.is_available,TRUE)=TRUE)
      )`);
      values.push(filterColor);
      idx++;
    }
    if (filterSize) {
      conditions.push(`EXISTS (SELECT 1 FROM src_product_variants vs WHERE vs.product_id = p.id AND UPPER(vs.size) = UPPER($${idx}) AND COALESCE(vs.is_available,TRUE)=TRUE AND COALESCE(vs.stock,0) > 0)`);
      values.push(filterSize);
      idx++;
    }
  }
  if (brand && String(brand).trim()) {
    conditions.push(`(p.brand_id::text = $${idx} OR EXISTS (SELECT 1 FROM src_erp_brands eb WHERE eb.id = p.brand_id AND LOWER(eb.name) = LOWER($${idx})))`);
    values.push(String(brand).trim());
    idx++;
  }
  if (min_price !== undefined && min_price !== '' && !Number.isNaN(Number(min_price))) {
    conditions.push(`(CASE WHEN COALESCE(p.discount_percent,0) > 0 THEN ROUND(p.price * (1 - p.discount_percent/100)) ELSE p.price END) >= $${idx}`);
    values.push(Number(min_price));
    idx++;
  }
  if (max_price !== undefined && max_price !== '' && !Number.isNaN(Number(max_price))) {
    conditions.push(`(CASE WHEN COALESCE(p.discount_percent,0) > 0 THEN ROUND(p.price * (1 - p.discount_percent/100)) ELSE p.price END) <= $${idx}`);
    values.push(Number(max_price));
    idx++;
  }
  if (in_stock === 'true') {
    conditions.push(`EXISTS (SELECT 1 FROM src_product_variants vst WHERE vst.product_id = p.id AND COALESCE(vst.is_available,TRUE)=TRUE AND COALESCE(vst.stock,0) > 0)`);
  }
  // Dynamic retail attribute filters (checks product.attributes, product.custom_attributes, and variant.attribute_values)
  const attrFilters = { material, design, volume, weight, pack_quantity, buckle_type, strap_material, dial_type, case_diameter, connectivity };
  for (const [k, rawVal] of Object.entries(attrFilters)) {
    const val = rawVal ? String(rawVal).trim() : '';
    if (!val) continue;
    conditions.push(`(
      LOWER(COALESCE(p.attributes->>'${k}', '')) = LOWER($${idx})
      OR LOWER(COALESCE(p.custom_attributes->>'${k}', '')) = LOWER($${idx})
      OR EXISTS (
        SELECT 1 FROM src_product_variants va
        WHERE va.product_id = p.id AND (
          LOWER(COALESCE(va.attribute_values->>'${k}', '')) = LOWER($${idx})
          ${k === 'material' ? `OR LOWER(COALESCE(va.material,'')) = LOWER($${idx})` : ''}
        )
      )
    )`);
    values.push(val);
    idx++;
  }
  if (disabledGenders.length > 0) {
    conditions.push(`(p.gender IS NULL OR LOWER(p.gender) != ALL($${idx}))`);
    values.push(disabledGenders);
    idx++;
    conditions.push(`(c.gender IS NULL OR LOWER(c.gender) != ALL($${idx}))`);
    values.push(disabledGenders);
    idx++;
  }

  const orderMap = { newest: 'p.created_at DESC', oldest: 'p.created_at ASC', price_asc: 'p.price ASC', price_desc: 'p.price DESC', popular: 'p.views DESC' };
  const orderBy = orderMap[sort] || 'p.created_at DESC';

  const where = conditions.join(' AND ');
  const attrSig = Object.entries(attrFilters).filter(([,v]) => v).map(([k,v]) => `${k}=${v}`).join('|');
  const _cacheKey = `t:${businessId}:products:list:${category||''}:${product_type||''}:${search||''}:${featured||''}:${trending||''}:${seller||''}:${normalizedGender||''}:${filterColor}:${size||''}:${brand||''}:${min_price||''}:${max_price||''}:${in_stock||''}:${attrSig}:${disabledGenders.join(',')}:${sort}:${page}:${limit}`;
  try {
    const data = await cached(_cacheKey, CACHE.SHORT, async () => {
      const countRes = await pool.query(
        `SELECT COUNT(*) FROM src_products p LEFT JOIN src_categories c ON p.category_id = c.id WHERE ${where}`,
        values
      );
      const total = parseInt(countRes.rows[0].count);
      values.push(limit, offset);
      const result = await pool.query(
        `SELECT p.*, c.name as category_name, c.slug as category_slug,
          COALESCE(
            (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE ORDER BY sort_order ASC LIMIT 1),
            (SELECT image_url FROM src_product_images WHERE product_id=p.id ORDER BY sort_order ASC LIMIT 1)
          ) as primary_image,
          COALESCE(
            (SELECT json_agg(json_build_object(
              'id', pc.id,
              'color_name', TRIM(pc.color_name),
              'color_hex', pc.color_hex,
              'is_default', COALESCE(pc.is_default, FALSE),
              'total_stock', COALESCE((
                SELECT SUM(sv.stock) FROM src_product_variants sv
                WHERE sv.product_id = p.id AND COALESCE(sv.is_available,TRUE)=TRUE
                  AND (sv.color_id = pc.id OR LOWER(TRIM(COALESCE(sv.color,''))) = LOWER(TRIM(pc.color_name)))
              ), 0),
              'in_stock', COALESCE((
                SELECT SUM(sv.stock) FROM src_product_variants sv
                WHERE sv.product_id = p.id AND COALESCE(sv.is_available,TRUE)=TRUE
                  AND (sv.color_id = pc.id OR LOWER(TRIM(COALESCE(sv.color,''))) = LOWER(TRIM(pc.color_name)))
              ), 0) > 0,
              'primary_image', COALESCE(
                (SELECT img.image_url FROM src_product_images img WHERE img.product_id=p.id AND (img.color_id=pc.id OR LOWER(TRIM(COALESCE(img.color_name,'')))=LOWER(TRIM(pc.color_name))) ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1),
                (SELECT img2.image_url FROM src_product_images img2 WHERE img2.product_id=p.id ORDER BY img2.is_primary DESC, img2.sort_order ASC LIMIT 1)
              )
            ) ORDER BY pc.sort_order ASC, pc.id ASC)
             FROM src_product_colours pc WHERE pc.product_id=p.id AND COALESCE(pc.is_available,TRUE)=TRUE),
            '[]'::json
          ) as colour_swatches,
          (SELECT COALESCE(SUM(stock),0) FROM src_product_variants WHERE product_id=p.id AND COALESCE(is_available,TRUE)=TRUE) as total_stock,
          (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews WHERE product_id=p.id AND is_hidden=FALSE) as avg_rating,
          (SELECT COUNT(*) FROM src_reviews WHERE product_id=p.id AND is_hidden=FALSE) as review_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE ${where} ORDER BY ${orderBy} LIMIT $${idx} OFFSET $${idx + 1}`,
        values
      );
      const isRetailTenant = !isClothingTenant(req.tenant?.tenant_key);
      const category_filters = isRetailTenant ? getFiltersForCategory(category || '', '') : [];
      return { products: result.rows, total, page: Number(page), limit: Number(limit), category_filters };
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getProduct = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(
      `SELECT p.*, c.name as category_name, c.slug as category_slug,
        sp.brand_name as seller_brand, sp.description as seller_description,
        sp.logo_url as seller_logo, sp.id as seller_profile_id,
        sp.total_products as seller_total_products,
        (SELECT AVG(r.rating)::NUMERIC(3,1) FROM src_reviews r WHERE r.product_id=p.id AND r.is_hidden=FALSE) as avg_rating,
        (SELECT COUNT(*) FROM src_reviews r WHERE r.product_id=p.id AND r.is_hidden=FALSE) as review_count
       FROM src_products p
       LEFT JOIN src_categories c ON p.category_id = c.id
       LEFT JOIN src_users u ON p.seller_id = u.id
       LEFT JOIN src_seller_profiles sp ON sp.user_id = u.id
       WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN p.id = $1::int ELSE UPPER(p.product_code) = UPPER($1) END)
         AND p.deleted_at IS NULL
         AND p.business_id = $2`,
      [req.params.id, businessId]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Product not found' });
    const product = result.rows[0];

    const [images, variantsRes, coloursRes, reviews] = await Promise.all([
      pool.query('SELECT * FROM src_product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order ASC, id ASC', [product.id]),
      pool.query('SELECT * FROM src_product_variants WHERE product_id=$1 ORDER BY sort_order ASC, id ASC', [product.id]),
      pool.query('SELECT * FROM src_product_colours WHERE product_id=$1 ORDER BY sort_order ASC, id ASC', [product.id]).catch(() => ({ rows: [] })),
      pool.query(`SELECT r.*, u.name as user_name, u.avatar_url FROM src_reviews r JOIN src_users u ON r.user_id=u.id WHERE r.product_id=$1 AND r.is_hidden=FALSE ORDER BY r.is_pinned DESC, r.created_at DESC LIMIT 20`, [product.id]),
    ]);

    const bundle = buildProductVariantBundle(product, images.rows, variantsRes.rows, coloursRes.rows);
    const size_system = resolveProductSizeSystem(product, bundle.variants);
    const garment_group = inferGarmentGroup(product.category_slug, product.category_name, product.title);
    const size_guide = await getEffectiveSizeGuide(product, bundle.variants);

    await pool.query('UPDATE src_products SET views=views+1 WHERE id=$1', [product.id]);
    const attrs = inferProductAttributes(product);
    const resolvedAvailColours = bundle.colours.length
      ? bundle.colours.map(c => ({ name: c.color_name, hex: c.color_hex, family: c.colour_family }))
      : attrs.available_colours;

    const isClothing = isClothingTenant(req.tenant?.tenant_key);
    res.json({
      ...product,
      size_system,
      size_mode: product.size_mode || (isClothing ? 'multiple_sizes' : 'no_size'),
      variant_attributes: Array.isArray(product.variant_attributes) ? product.variant_attributes : [],
      garment_group: isClothing ? garment_group : (product.category_slug || 'general'),
      fit_type: product.fit_type || (isClothing ? 'Regular Fit' : null),
      size_guide,
      images: images.rows,
      images_by_color: bundle.images_by_color,
      colours: bundle.colours,
      variants: bundle.variants,
      size_summary: bundle.size_summary,
      reviews: reviews.rows,
      available_colours: resolvedAvailColours,
      colour_attributes: {
        primary_colour: bundle.colours[0]?.color_name || attrs.primary_colour,
        secondary_colour: attrs.secondary_colour,
        colour_family: attrs.colour_family,
        hex_colour: bundle.colours[0]?.color_hex || attrs.hex_colour,
        colour_temperature: attrs.colour_temperature,
        pattern: isClothing ? attrs.pattern : null,
        fabric: isClothing ? attrs.fabric : null,
        style: isClothing ? attrs.style : null,
        occasion: isClothing ? attrs.occasion : null,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

function parseJsonField(val, fallback = null) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch { return fallback; }
  }
  return val;
}

const createProduct = async (req, res) => {
  const {
    title, description, price, discount_percent = 0, category_id, sizes, variants, colours, colors,
    gender = 'men', size_system, size_template_id, size_guide_id, fit_type, custom_size_guide,
    image_meta, image_urls,
  } = req.body;
  const parsedUrls = parseJsonField(image_urls, []) || [];
  if (!title || !price) return res.status(400).json({ message: 'Title and price are required' });
  if (!req.files?.length && !parsedUrls.length) return res.status(400).json({ message: 'At least one image is required' });

  // All admin-type roles auto-approve; only regular sellers go to pending
  const ADMIN_ROLES = ['admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager'];
  const isAdminRole = ADMIN_ROLES.includes(req.user.role);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const status = isAdminRole ? 'approved' : 'pending';
    const parsedVariantsPre = parseJsonField(variants, null) || parseJsonField(sizes, []) || [];
    const parsedColoursPre = parseJsonField(colours ?? colors, []) || [];
    const parsedImageMeta = parseJsonField(image_meta, []) || [];

    let resolvedSizeSystem = size_system || null;
    if (!resolvedSizeSystem) {
      let catSlug = '', catName = '';
      if (category_id) {
        const cr = await client.query('SELECT slug, name FROM src_categories WHERE id=$1 LIMIT 1', [category_id]);
        if (cr.rows.length) { catSlug = cr.rows[0].slug; catName = cr.rows[0].name; }
      }
      resolvedSizeSystem = detectSizeConfiguration({
        categorySlug: catSlug,
        categoryName: catName,
        title,
        existingVariants: parsedVariantsPre,
      }).size_system;
    }

    const parsedCustomGuide = parseJsonField(custom_size_guide, null);
    const productCode = await generateUniqueProductCode(client);
    const businessId = req.user.role === 'super_admin' && req.body.business_id
      ? Number(req.body.business_id)
      : getEffectiveBusinessId(req);
    const isClothing = isClothingTenant(req.tenant?.tenant_key);
    const effectiveGender = isClothing ? (gender || 'men') : null;
    const resolvedSizeMode = req.body.size_mode || (isClothing ? 'multiple_sizes' : (
      ['no_size','free_size','standard_size'].includes(resolvedSizeSystem) ? resolvedSizeSystem : (parsedVariantsPre.length > 1 ? 'multiple_sizes' : 'no_size')
    ));
    const parsedVariantAttributes = parseJsonField(req.body.variant_attributes, []) || [];
    const effWeightGrams = req.body.weight_grams !== undefined && req.body.weight_grams !== '' ? Number(req.body.weight_grams) : null;
    const productType = String(req.body.product_type || 'individual').toLowerCase();
    const parsedCustomAttrs = parseJsonField(req.body.custom_attributes, {}) || {};
    const parsedSeoMeta = parseJsonField(req.body.seo_meta, {}) || {};
    const parsedSecondaryCats = parseJsonField(req.body.secondary_category_ids, []) || [];
    const parsedTags = parseJsonField(req.body.tags, []) || [];
    const parsedAttrs = parseJsonField(req.body.attributes, {}) || {};
    const parsedSpecs = parseJsonField(req.body.specifications, {}) || {};

    // Reconcile MRP / selling_price / discount_percent cleanly
    let effPrice = Number(price || 0);
    let effMrp = req.body.mrp !== undefined && req.body.mrp !== '' ? Number(req.body.mrp) : effPrice;
    let effDisc = Number(discount_percent || 0);
    if (req.body.selling_price !== undefined && req.body.selling_price !== '') {
      const sellNum = Number(req.body.selling_price);
      if (Number.isFinite(sellNum) && sellNum > 0) {
        effMrp = Math.max(effMrp || sellNum, sellNum);
        effPrice = effMrp;
        if (discount_percent === undefined || discount_percent === '' || Number(discount_percent) === 0) {
          effDisc = effMrp > sellNum ? Number((((effMrp - sellNum) / effMrp) * 100).toFixed(2)) : 0;
        }
      }
    }
    const effPurchasePrice = req.body.purchase_price !== undefined && req.body.purchase_price !== '' ? Number(req.body.purchase_price) : null;
    const effGstRate = req.body.gst_rate !== undefined && req.body.gst_rate !== '' ? Number(req.body.gst_rate) : null;
    const effFeatured = req.body.is_featured === true || req.body.is_featured === 'true';
    const effTrending = req.body.is_trending === true || req.body.is_trending === 'true';
    const effVisible = req.body.website_visible === undefined ? true : (req.body.website_visible === true || req.body.website_visible === 'true');

    const result = await client.query(
      `INSERT INTO src_products
         (business_id, title, description, price, mrp, purchase_price, discount_percent, category_id, seller_id, status, gender,
          product_code, size_system, size_mode, variant_attributes, size_template_id, size_guide_id, fit_type, custom_size_guide,
          product_type, custom_attributes, seo_meta, video_url, sku, secondary_category_ids,
          hsn_code, gst_rate, barcode, manufacturer, weight_grams, tags, attributes, specifications,
          is_featured, is_trending, website_visible)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$21::jsonb,$22::jsonb,$23,$24,$25::jsonb,$26,$27,$28,$29,$30,$31::jsonb,$32::jsonb,$33::jsonb,$34,$35,$36) RETURNING *`,
      [
        businessId, String(title).trim(), description || null, effPrice, effMrp, effPurchasePrice, effDisc,
        category_id || null, req.user.id, status, effectiveGender,
        productCode, resolvedSizeSystem, resolvedSizeMode, JSON.stringify(Array.isArray(parsedVariantAttributes) ? parsedVariantAttributes : []),
        size_template_id || null, size_guide_id || null, fit_type || (isClothing ? 'Regular Fit' : 'Standard'),
        parsedCustomGuide ? JSON.stringify(parsedCustomGuide) : null,
        productType, JSON.stringify(parsedCustomAttrs), JSON.stringify(parsedSeoMeta),
        req.body.video_url || null, req.body.sku || null, JSON.stringify(parsedSecondaryCats),
        req.body.hsn_code || null, effGstRate, req.body.barcode || null, req.body.manufacturer || null, effWeightGrams,
        JSON.stringify(Array.isArray(parsedTags) ? parsedTags : []),
        JSON.stringify(parsedAttrs || {}),
        JSON.stringify(parsedSpecs || {}),
        isAdminRole ? effFeatured : false,
        isAdminRole ? effTrending : false,
        effVisible,
      ]
    );
    const product = result.rows[0];

    // Sync many-to-many categories (primary + secondary)
    const allCatIds = new Set();
    if (category_id) allCatIds.add(Number(category_id));
    for (const cid of parsedSecondaryCats) { if (Number(cid)) allCatIds.add(Number(cid)); }
    for (const cid of allCatIds) {
      await client.query(
        `INSERT INTO src_product_categories (business_id, product_id, category_id, is_primary)
         VALUES ($1,$2,$3,$4) ON CONFLICT (product_id, category_id) DO NOTHING`,
        [businessId, product.id, cid, Number(category_id) === cid]
      ).catch(() => {});
    }

    const savedColours = await syncProductColours(client, product, parsedColoursPre, parsedVariantsPre);
    await syncColourImages(client, {
      productId: product.id,
      colourRows: savedColours,
      files: req.files || [],
      imageMeta: parsedImageMeta,
      imageUrls: parsedUrls,
    });

    if (parsedVariantsPre.length) {
      await syncProductVariants(client, product, parsedVariantsPre, {
        actorId: req.user?.id || null,
        reason: 'product_created',
        businessId,
        colours: savedColours,
      });
    } else if (!isClothing && req.body.create_default_variant !== 'false') {
      // Auto-create a single inventory-tracked variant for No Size / Free Size / Standard Size retail products
      const defSize = resolvedSizeMode === 'free_size' ? 'FREE SIZE' : (resolvedSizeMode === 'standard_size' ? 'STANDARD SIZE' : 'NO SIZE');
      const defStock = Math.max(0, Number(req.body.stock || req.body.default_stock || 0));
      await syncProductVariants(client, product, [{ size: defSize, stock: defStock, sku: req.body.sku || '', mrp: effMrp, selling_price: effDisc > 0 ? Math.round(effMrp * (1 - effDisc / 100)) : effMrp }], {
        actorId: req.user?.id || null,
        reason: 'product_created',
        businessId,
        colours: savedColours,
      });
    }

    // Auto-classify structured colour & fashion attributes ONLY for clothing tenants
    if (isClothing && !savedColours.length) {
      try {
        const attrs = inferProductAttributes({ title, description, gender });
        await client.query(
          `UPDATE src_products SET primary_colour=$1, secondary_colour=$2, colour_family=$3, hex_colour=$4,
             rgb_value=$5::jsonb, hsl_value=$6::jsonb, colour_temperature=$7, pattern=$8, fabric=$9, style=$10, occasion=$11, available_colours=$12::jsonb
           WHERE id=$13`,
          [attrs.primary_colour, attrs.secondary_colour, attrs.colour_family, attrs.hex_colour,
           JSON.stringify(attrs.rgb_value), JSON.stringify(attrs.hsl_value), attrs.colour_temperature,
           attrs.pattern, attrs.fabric, attrs.style, attrs.occasion, JSON.stringify(attrs.available_colours), product.id]
        );
      } catch { /* non-blocking */ }
    }

    await client.query('COMMIT');

    // Clear tenant-scoped & global product list cache
    await invalidate(`t:${businessId}:products:*`);
    await invalidate(`t:${businessId}:categories:*`);
    await invalidate('products:*');
    await invalidate('categories:*');
    await invalidate('rec:catalog:*');

    const prodBiz = require('../services/businessEventService');
    prodBiz.recordBusinessEvent({
      idempotencyKey: `product.created:${product.id}`,
      eventType: 'product.created',
      source: req.posDevice ? 'pos' : 'admin',
      title: 'New Product Published',
      message: `${product.title} · ₹${prodBiz.formatCurrency(product.price)}`,
      entityType: 'product',
      entityId: String(product.id),
      actorUserId: req.user?.id || null,
      metadata: { title: product.title, price: product.price },
    }).catch(() => {});

    res.status(201).json({ ...product, message: status === 'pending' ? 'Product submitted for review' : 'Product published' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message, ...(err.code ? { code: err.code, conflicts: err.conflicts } : {}) });
  } finally {
    client.release();
  }
};

const ADMIN_ROLES = ['admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager'];

const updateProduct = async (req, res) => {
  const {
    title, description, price, mrp, selling_price, discount_percent, category_id, sizes, variants, colours, colors,
    is_featured, is_trending, status, admin_message, gender, website_visible,
    size_system, size_template_id, size_guide_id, fit_type, custom_size_guide,
    image_meta, image_urls, existing_images, replace_images,
    brand_id, supplier_id, manufacturer, purchase_price, gst_rate, hsn_code, barcode,
    primary_colour, hex_colour, fabric, style, occasion, tags, attributes, specifications,
  } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM src_products WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!existing.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Product not found' });
    }
    const p = existing.rows[0];
    assertTenantAccess(req, p.business_id);

    const isAdmin = ADMIN_ROLES.includes(req.user.role);
    if (!isAdmin && p.seller_id !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Resolve price/mrp/discount coherently whether request came from Web Admin or Desktop POS
    let effectivePrice = price !== undefined && price !== '' ? Number(price) : undefined;
    let effectiveMrp = mrp !== undefined && mrp !== '' ? Number(mrp) : undefined;
    let effectiveDisc = discount_percent !== undefined && discount_percent !== '' ? Number(discount_percent) : undefined;
    const sellNum = selling_price !== undefined && selling_price !== '' ? Number(selling_price) : undefined;

    if (sellNum !== undefined && Number.isFinite(sellNum) && sellNum > 0) {
      const baseMrp = effectiveMrp || effectivePrice || sellNum;
      effectiveMrp = Math.max(baseMrp, sellNum);
      effectivePrice = effectiveMrp;
      if (effectiveDisc === undefined) {
        effectiveDisc = effectiveMrp > sellNum
          ? Number((((effectiveMrp - sellNum) / effectiveMrp) * 100).toFixed(2))
          : 0;
      }
    } else if (effectivePrice !== undefined && effectiveMrp === undefined && effectiveDisc !== undefined) {
      effectiveMrp = effectivePrice;
    }

    const fields = [], values = [];
    let idx = 1;
    if (title !== undefined && String(title).trim()) { fields.push(`title=$${idx++}`); values.push(String(title).trim()); }
    if (description !== undefined)       { fields.push(`description=$${idx++}`);       values.push(description); }
    if (effectivePrice !== undefined && !Number.isNaN(effectivePrice)) { fields.push(`price=$${idx++}`); values.push(effectivePrice); }
    if (effectiveMrp !== undefined && !Number.isNaN(effectiveMrp))     { fields.push(`mrp=$${idx++}`);   values.push(effectiveMrp); }
    if (effectiveDisc !== undefined && !Number.isNaN(effectiveDisc))   { fields.push(`discount_percent=$${idx++}`); values.push(effectiveDisc); }
    if (category_id !== undefined)       { fields.push(`category_id=$${idx++}`);       values.push(category_id || null); }
    if (gender !== undefined)            { fields.push(`gender=$${idx++}`);            values.push(gender); }
    if (size_system !== undefined)       { fields.push(`size_system=$${idx++}`);       values.push(size_system || null); }
    if (req.body.size_mode !== undefined){ fields.push(`size_mode=$${idx++}`);         values.push(req.body.size_mode || 'no_size'); }
    if (req.body.variant_attributes !== undefined) {
      const parsedVA = parseJsonField(req.body.variant_attributes, []);
      fields.push(`variant_attributes=$${idx++}`);
      values.push(JSON.stringify(Array.isArray(parsedVA) ? parsedVA : []));
    }
    if (req.body.weight_grams !== undefined && req.body.weight_grams !== '') { fields.push(`weight_grams=$${idx++}`); values.push(Number(req.body.weight_grams)); }
    if (req.body.sku !== undefined)      { fields.push(`sku=$${idx++}`);               values.push(req.body.sku || null); }
    if (req.body.video_url !== undefined){ fields.push(`video_url=$${idx++}`);         values.push(req.body.video_url || null); }
    if (req.body.product_type !== undefined) { fields.push(`product_type=$${idx++}`);  values.push(String(req.body.product_type || 'individual').toLowerCase()); }
    if (req.body.secondary_category_ids !== undefined) {
      const parsedSC = parseJsonField(req.body.secondary_category_ids, []);
      fields.push(`secondary_category_ids=$${idx++}`);
      values.push(JSON.stringify(Array.isArray(parsedSC) ? parsedSC : []));
    }
    if (req.body.seo_meta !== undefined) {
      const parsedSeo = parseJsonField(req.body.seo_meta, {});
      fields.push(`seo_meta=$${idx++}`);
      values.push(JSON.stringify(parsedSeo || {}));
    }
    if (req.body.custom_attributes !== undefined) {
      const parsedCA = parseJsonField(req.body.custom_attributes, {});
      fields.push(`custom_attributes=$${idx++}`);
      values.push(JSON.stringify(parsedCA || {}));
    }
    if (size_template_id !== undefined)  { fields.push(`size_template_id=$${idx++}`);  values.push(size_template_id || null); }
    if (size_guide_id !== undefined)     { fields.push(`size_guide_id=$${idx++}`);     values.push(size_guide_id || null); }
    if (fit_type !== undefined)          { fields.push(`fit_type=$${idx++}`);          values.push(fit_type || 'Regular Fit'); }
    if (custom_size_guide !== undefined) {
      const parsedCustom = parseJsonField(custom_size_guide, null);
      fields.push(`custom_size_guide=$${idx++}`);
      values.push(parsedCustom ? JSON.stringify(parsedCustom) : null);
    }
    if (brand_id !== undefined)          { fields.push(`brand_id=$${idx++}`);          values.push(brand_id ? Number(brand_id) : null); }
    if (supplier_id !== undefined)       { fields.push(`supplier_id=$${idx++}`);       values.push(supplier_id ? Number(supplier_id) : null); }
    if (manufacturer !== undefined)      { fields.push(`manufacturer=$${idx++}`);      values.push(manufacturer || null); }
    if (purchase_price !== undefined && purchase_price !== '') { fields.push(`purchase_price=$${idx++}`); values.push(Number(purchase_price)); }
    if (gst_rate !== undefined && gst_rate !== '')             { fields.push(`gst_rate=$${idx++}`);       values.push(Number(gst_rate)); }
    if (hsn_code !== undefined)          { fields.push(`hsn_code=$${idx++}`);          values.push(hsn_code || null); }
    if (barcode !== undefined)           { fields.push(`barcode=$${idx++}`);           values.push(barcode || null); }
    if (primary_colour !== undefined)    { fields.push(`primary_colour=$${idx++}`);    values.push(primary_colour ? String(primary_colour).trim() : null); }
    if (hex_colour !== undefined)        { fields.push(`hex_colour=$${idx++}`);        values.push(hex_colour || null); }
    if (fabric !== undefined)            { fields.push(`fabric=$${idx++}`);            values.push(fabric || null); }
    if (style !== undefined)             { fields.push(`style=$${idx++}`);             values.push(style || null); }
    if (occasion !== undefined)          { fields.push(`occasion=$${idx++}`);          values.push(occasion || null); }
    if (tags !== undefined) {
      const parsedTags = parseJsonField(tags, []);
      fields.push(`tags=$${idx++}`);
      values.push(JSON.stringify(Array.isArray(parsedTags) ? parsedTags : []));
    }
    if (attributes !== undefined) {
      const parsedAttrs = parseJsonField(attributes, {});
      fields.push(`attributes=$${idx++}`);
      values.push(JSON.stringify(parsedAttrs || {}));
    }
    if (specifications !== undefined) {
      const parsedSpecs = parseJsonField(specifications, {});
      fields.push(`specifications=$${idx++}`);
      values.push(JSON.stringify(parsedSpecs || {}));
    }
    // Admin / Store-Manager fields
    if (isAdmin) {
      if (is_featured !== undefined)   { fields.push(`is_featured=$${idx++}`);       values.push(is_featured === true || is_featured === 'true'); }
      if (is_trending !== undefined)   { fields.push(`is_trending=$${idx++}`);       values.push(is_trending === true || is_trending === 'true'); }
      if (website_visible !== undefined) { fields.push(`website_visible=$${idx++}`); values.push(website_visible === true || website_visible === 'true'); }
      if (status) {
        fields.push(`status=$${idx++}`);
        values.push(status);
        if (website_visible === undefined && ['draft', 'hidden', 'archived'].includes(String(status).toLowerCase())) {
          fields.push(`website_visible=$${idx++}`);
          values.push(false);
        } else if (website_visible === undefined && status === 'approved') {
          fields.push(`website_visible=$${idx++}`);
          values.push(true);
        }
      }
      if (admin_message !== undefined) { fields.push(`admin_message=$${idx++}`);     values.push(admin_message); }
    }
    fields.push('updated_at=NOW()');

    let result;
    if (fields.length) {
      values.push(req.params.id);
      result = await client.query(
        `UPDATE src_products SET ${fields.join(',')} WHERE id=$${idx} RETURNING *`,
        values
      );
    } else {
      result = await client.query('SELECT * FROM src_products WHERE id=$1', [req.params.id]);
    }
    const updatedProduct = result.rows[0];

    // Sync many-to-many categories if primary or secondary changed
    if (category_id !== undefined || req.body.secondary_category_ids !== undefined) {
      const primId = updatedProduct.category_id ? Number(updatedProduct.category_id) : null;
      const secArr = Array.isArray(updatedProduct.secondary_category_ids) ? updatedProduct.secondary_category_ids : [];
      const allCats = new Set();
      if (primId) allCats.add(primId);
      for (const sc of secArr) { if (Number(sc)) allCats.add(Number(sc)); }
      await client.query(`DELETE FROM src_product_categories WHERE product_id = $1 AND business_id = $2`, [updatedProduct.id, updatedProduct.business_id]).catch(() => {});
      for (const cid of allCats) {
        await client.query(
          `INSERT INTO src_product_categories (business_id, product_id, category_id, is_primary)
           VALUES ($1,$2,$3,$4) ON CONFLICT (product_id, category_id) DO NOTHING`,
          [updatedProduct.business_id, updatedProduct.id, cid, cid === primId]
        ).catch(() => {});
      }
    }

    const hasExplicitColoursField = colours !== undefined || colors !== undefined;
    const parsedVariants = parseJsonField(variants, null) ?? parseJsonField(sizes, undefined);
    const parsedColours = parseJsonField(colours ?? colors, undefined);
    const parsedImageMeta = parseJsonField(image_meta, []) || [];
    const parsedImageUrls = parseJsonField(image_urls, []) || [];
    const parsedExistingImages = parseJsonField(existing_images, null);

    let savedColours;
    if (hasExplicitColoursField || (Array.isArray(parsedVariants) && parsedVariants.some(v => v.color || v.color_name))) {
      savedColours = await syncProductColours(
        client,
        updatedProduct,
        Array.isArray(parsedColours) ? parsedColours : [],
        Array.isArray(parsedVariants) ? parsedVariants : [],
        { explicitClear: hasExplicitColoursField }
      );
    } else {
      const cRes = await client.query('SELECT * FROM src_product_colours WHERE product_id=$1 ORDER BY sort_order ASC, id ASC', [updatedProduct.id]);
      savedColours = cRes.rows;
    }

    if (replace_images === true || replace_images === 'true') {
      await client.query('DELETE FROM src_product_images WHERE product_id=$1', [updatedProduct.id]);
    }

    if ((req.files && req.files.length > 0) || parsedImageUrls.length > 0 || Array.isArray(parsedExistingImages)) {
      await syncColourImages(client, {
        productId: updatedProduct.id,
        colourRows: savedColours,
        files: req.files || [],
        imageMeta: parsedImageMeta,
        imageUrls: parsedImageUrls,
        existingImagesUpdate: parsedExistingImages,
      });
    }

    // Synchronize colour-size variants safely without destroying existing variant_ids or barcodes
    let syncedVariants;
    if (Array.isArray(parsedVariants) && parsedVariants.length > 0) {
      syncedVariants = await syncProductVariants(client, updatedProduct, parsedVariants, {
        actorId: req.user?.id || null,
        reason: req.posDevice ? 'pos_product_updated' : 'product_updated',
        businessId: req.user?.business_id || 1,
        colours: savedColours,
      });
    }

    await client.query('COMMIT');

    // Clear caches and broadcast live sync to Website & Desktop POS terminals
    await Promise.all([
      invalidate('products:*'),
      invalidate('categories:*'),
      invalidate('rec:catalog:*'),
    ]).catch(() => {});

    try {
      const io = realtime?.get?.();
      if (io) {
        const room = `business:${req.tenant?.business_id || req.user?.business_id || 1}`;
        io.to(room).emit('product:updated', { product_id: updatedProduct.id, action: 'updated', source: req.posDevice ? 'POS' : 'WEBSITE' });
        if (syncedVariants) {
          io.to(room).emit('stock:updated', { product_id: updatedProduct.id, source: req.posDevice ? 'POS' : 'WEBSITE' });
        }
      }
    } catch {}

    const [finalImgs, finalVars, finalCols] = await Promise.all([
      pool.query('SELECT * FROM src_product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order ASC, id ASC', [updatedProduct.id]),
      pool.query('SELECT * FROM src_product_variants WHERE product_id=$1 ORDER BY sort_order ASC, id ASC', [updatedProduct.id]),
      pool.query('SELECT * FROM src_product_colours WHERE product_id=$1 ORDER BY sort_order ASC, id ASC', [updatedProduct.id]).catch(() => ({ rows: savedColours || [] })),
    ]);
    const finalBundle = buildProductVariantBundle(updatedProduct, finalImgs.rows, finalVars.rows, finalCols.rows);

    const updBiz = require('../services/businessEventService');
    updBiz.recordBusinessEvent({
      idempotencyKey: `product.updated:${updatedProduct.id}:${Date.now()}`,
      eventType: 'product.updated',
      source: req.posDevice ? 'pos' : 'admin',
      title: 'Product Updated',
      message: `${updatedProduct.title} · ₹${updBiz.formatCurrency(updatedProduct.price)}`,
      entityType: 'product',
      entityId: String(updatedProduct.id),
      actorUserId: req.user?.id || null,
      metadata: { title: updatedProduct.title, price: updatedProduct.price },
    }).catch(() => {});

    res.json({
      ...updatedProduct,
      images: finalImgs.rows,
      images_by_color: finalBundle.images_by_color,
      colours: finalBundle.colours,
      variants: finalBundle.variants,
      size_summary: finalBundle.size_summary,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message, ...(err.code ? { code: err.code, conflicts: err.conflicts } : {}) });
  } finally {
    client.release();
  }
};

const deleteProduct = async (req, res) => {
  try {
    const existing = await pool.query('SELECT seller_id, business_id FROM src_products WHERE id=$1', [req.params.id]);
    if (!existing.rows.length) return res.status(404).json({ message: 'Product not found' });
    assertTenantAccess(req, existing.rows[0].business_id);
    const isAdmin = ADMIN_ROLES.includes(req.user.role);
    if (!isAdmin && existing.rows[0].seller_id !== req.user.id)
      return res.status(403).json({ message: 'Not authorized' });
    await pool.query('UPDATE src_products SET deleted_at=NOW() WHERE id=$1', [req.params.id]);
    // Clear tenant-scoped & global product list cache
    await invalidate(`t:${existing.rows[0].business_id}:products:*`);
    await invalidate(`t:${existing.rows[0].business_id}:categories:*`);
    await invalidate('products:*');
    await invalidate('categories:*');
    res.json({ message: 'Product deleted' });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const getRatingLabel = rating => rating >= 5 ? 'Excellent' : rating === 4 ? 'Very Good' : 'Good';
const positiveBlacklist = ['bad','poor','worst','terrible','awful','hate','sucks','disappointed','not good','never again'];

const addReview = async (req, res) => {
  const rating = Number(req.body.rating);
  const comment = req.body.comment?.trim() || null;
  const suggestion = req.body.suggestion?.trim() || null;
  if (!rating || rating < 3 || rating > 5) return res.status(400).json({ message: 'Rating must be Good, Very Good or Excellent' });
  if (comment && positiveBlacklist.some(word => comment.toLowerCase().includes(word))) {
    return res.status(400).json({ message: 'Please keep reviews positive and constructive' });
  }
  try {
    const businessId = getEffectiveBusinessId(req);
    const prodCheck = await pool.query('SELECT id, business_id FROM src_products WHERE id=$1 AND business_id=$2 AND deleted_at IS NULL', [req.params.id, businessId]);
    if (!prodCheck.rows.length) return res.status(404).json({ message: 'Product not found' });
    const image_url = req.file?.path || null;
    const rating_label = getRatingLabel(rating);
    const result = await pool.query(
      `INSERT INTO src_reviews (business_id, user_id, product_id, rating, rating_label, suggestion, comment, image_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (user_id, product_id) DO UPDATE SET
         rating=$4,
         rating_label=$5,
         suggestion=$6,
         comment=$7,
         image_url=COALESCE($8, src_reviews.image_url),
         updated_at=NOW()
       RETURNING *`,
      [businessId, req.user.id, req.params.id, rating, rating_label, suggestion, comment, image_url]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getProductReviews = async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 8;
  const offset = (page - 1) * limit;
  try {
    const reviews = await pool.query(
      `SELECT r.*, u.name as user_name, u.avatar_url, p.title as product_title
       FROM src_reviews r
       JOIN src_users u ON r.user_id = u.id
       JOIN src_products p ON r.product_id = p.id
       WHERE r.product_id=$1 AND r.is_hidden=FALSE
       ORDER BY r.is_pinned DESC, r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.params.id, limit, offset]
    );
    const count = await pool.query('SELECT COUNT(*) FROM src_reviews WHERE product_id=$1 AND is_hidden=FALSE', [req.params.id]);
    res.json({ reviews: reviews.rows, total: parseInt(count.rows[0].count), page, limit });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getCategories = async (req, res) => {
  const { gender, include_children = 'true' } = req.query;
  const businessId = getEffectiveBusinessId(req);
  const disabledGenders = await getDisabledGendersList(req);
  const normalizedGender = gender ? String(gender).trim().toLowerCase() : '';
  if (normalizedGender && disabledGenders.includes(normalizedGender)) {
    return res.json([]);
  }
  const cacheKey = `t:${businessId}:categories:${normalizedGender || 'all'}:${include_children}:${disabledGenders.join(',')}`;
  try {
    const data = await cached(cacheKey, CACHE.LONG, async () => {
      const conditions = ['c.is_active=TRUE', 'c.business_id=$1'];
      const values = [businessId];
      let idx = 2;
      if (normalizedGender) {
        conditions.push(`(LOWER(c.gender) = $${idx} OR c.gender IS NULL)`);
        values.push(normalizedGender);
        idx++;
      }
      if (disabledGenders.length > 0 && req.tenant?.tenant_key === 'shri_ram') {
        conditions.push(`(c.gender IS NULL OR LOWER(c.gender) != ALL($${idx}))`);
        values.push(disabledGenders);
        idx++;
      }
      const productJoinExtra = (disabledGenders.length > 0 && req.tenant?.tenant_key === 'shri_ram')
        ? ` AND (p.gender IS NULL OR LOWER(p.gender) != ALL($${idx}))`
        : '';
      if (disabledGenders.length > 0 && req.tenant?.tenant_key === 'shri_ram') values.push(disabledGenders);

      const where = conditions.join(' AND ');
      const result = await pool.query(
        `SELECT c.*, COUNT(DISTINCT p.id) as product_count
         FROM src_categories c
         LEFT JOIN src_products p ON p.business_id=$1 AND p.status='approved' AND p.deleted_at IS NULL
           AND (p.category_id=c.id OR EXISTS (SELECT 1 FROM src_product_categories pc WHERE pc.product_id=p.id AND pc.category_id=c.id))${productJoinExtra}
         WHERE ${where} GROUP BY c.id ORDER BY c.sort_order ASC, c.id ASC`,
        values
      );
      return result.rows;
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Add images to existing product (supports optional colour assignment) ───────
const addProductImages = async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ message: 'No images provided' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cRes = await client.query('SELECT * FROM src_product_colours WHERE product_id=$1 ORDER BY sort_order ASC', [req.params.id]);
    const parsedMeta = parseJsonField(req.body.image_meta, []) || [];
    const defaultMeta = (req.body.color_name || req.body.color_id)
      ? req.files.map(() => ({ color_name: req.body.color_name || null, color_id: req.body.color_id ? Number(req.body.color_id) : null }))
      : [];
    await syncColourImages(client, {
      productId: Number(req.params.id),
      colourRows: cRes.rows,
      files: req.files,
      imageMeta: parsedMeta.length ? parsedMeta : defaultMeta,
    });
    await client.query('COMMIT');
    await invalidate('products:*');
    const images = await pool.query('SELECT * FROM src_product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order ASC, id ASC', [req.params.id]);
    res.json(images.rows);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// ── Delete single product image ───────────────────────────────────────────────
const deleteProductImage = async (req, res) => {
  try {
    const img = await pool.query('SELECT * FROM src_product_images WHERE id=$1 AND product_id=$2', [req.params.imageId, req.params.id]);
    if (!img.rows.length) return res.status(404).json({ message: 'Image not found' });
    await pool.query('DELETE FROM src_product_images WHERE id=$1', [req.params.imageId]);
    if (img.rows[0].is_primary) {
      await pool.query('UPDATE src_product_images SET is_primary=TRUE WHERE product_id=$1 AND id=(SELECT id FROM src_product_images WHERE product_id=$1 ORDER BY sort_order ASC LIMIT 1)', [req.params.id]);
    }
    await invalidate('products:*');
    const images = await pool.query('SELECT * FROM src_product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order ASC, id ASC', [req.params.id]);
    res.json(images.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── Set primary image (per-colour when scoped, or global) ──────────────────────
const setPrimaryImage = async (req, res) => {
  try {
    const targetRes = await pool.query('SELECT * FROM src_product_images WHERE id=$1 AND product_id=$2', [req.params.imageId, req.params.id]);
    if (!targetRes.rows.length) return res.status(404).json({ message: 'Image not found' });
    const target = targetRes.rows[0];
    const scope = String(req.body?.scope || '').toLowerCase();
    if (scope !== 'global' && (target.color_id || target.color_name)) {
      if (target.color_id) {
        await pool.query('UPDATE src_product_images SET is_primary=FALSE WHERE product_id=$1 AND color_id=$2', [req.params.id, target.color_id]);
      } else {
        await pool.query('UPDATE src_product_images SET is_primary=FALSE WHERE product_id=$1 AND LOWER(COALESCE(color_name,\'\'))=LOWER($2)', [req.params.id, target.color_name]);
      }
    } else {
      await pool.query('UPDATE src_product_images SET is_primary=FALSE WHERE product_id=$1', [req.params.id]);
    }
    await pool.query('UPDATE src_product_images SET is_primary=TRUE WHERE id=$1 AND product_id=$2', [req.params.imageId, req.params.id]);
    await invalidate('products:*');
    const images = await pool.query('SELECT * FROM src_product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order ASC, id ASC', [req.params.id]);
    res.json(images.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── Admin: Get all reviews ───────────────────────────────────────────────────────────────────────────────────
const getAdminReviews = async (req, res) => {
  const { page = 1, limit = 20, search, filter, product_id, sort } = req.query;
  const offset = (page - 1) * limit;
  const businessId = getEffectiveBusinessId(req);
  const conditions = ['p.business_id = $1'];
  const values = [businessId];
  let idx = 2;
  if (search) { conditions.push(`(u.name ILIKE $${idx} OR r.comment ILIKE $${idx} OR p.title ILIKE $${idx})`); values.push(`%${search}%`); idx++; }
  if (filter === 'hidden')  { conditions.push(`r.is_hidden = TRUE`); }
  if (filter === 'visible') { conditions.push(`r.is_hidden = FALSE`); }
  if (filter === 'pinned')  { conditions.push(`r.is_pinned = TRUE`); }
  if (filter === '5') { conditions.push(`r.rating = 5`); }
  if (filter === '4') { conditions.push(`r.rating = 4`); }
  if (filter === '3') { conditions.push(`r.rating = 3`); }
  if (product_id) { conditions.push(`r.product_id = $${idx}`); values.push(product_id); idx++; }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
  values.push(limit, offset);
  const orderMap = {
    recent: 'r.created_at DESC',
    oldest: 'r.created_at ASC',
    rating_desc: 'r.rating DESC',
    rating_asc: 'r.rating ASC',
    product: 'p.title ASC',
  };
  const orderBy = orderMap[sort] || 'r.is_pinned DESC, r.created_at DESC';
  try {
    const result = await pool.query(
      `SELECT r.*, u.name as user_name, u.email as user_email, u.avatar_url,
        p.title as product_title,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) as product_image
       FROM src_reviews r
       JOIN src_users u ON r.user_id = u.id
       JOIN src_products p ON r.product_id = p.id
       ${where}
       ORDER BY ${orderBy}
       LIMIT $${idx} OFFSET $${idx+1}`,
      values
    );
    const count = await pool.query(`SELECT COUNT(*) FROM src_reviews r JOIN src_users u ON r.user_id=u.id JOIN src_products p ON r.product_id=p.id ${where}`, values.slice(0, -2));
    res.json({ reviews: result.rows, total: parseInt(count.rows[0].count) });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const exportReviews = async (req, res) => {
  const { search, filter, product_id, sort, format = 'csv' } = req.query;
  const conditions = [];
  const values = [];
  let idx = 1;
  if (search) { conditions.push(`(u.name ILIKE $${idx} OR r.comment ILIKE $${idx} OR p.title ILIKE $${idx})`); values.push(`%${search}%`); idx++; }
  if (filter === 'hidden')  { conditions.push(`r.is_hidden = TRUE`); }
  if (filter === 'visible') { conditions.push(`r.is_hidden = FALSE`); }
  if (filter === 'pinned')  { conditions.push(`r.is_pinned = TRUE`); }
  if (filter === '5') { conditions.push(`r.rating = 5`); }
  if (filter === '4') { conditions.push(`r.rating = 4`); }
  if (filter === '3') { conditions.push(`r.rating = 3`); }
  if (product_id) { conditions.push(`r.product_id = $${idx}`); values.push(product_id); idx++; }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
  const orderMap = {
    recent: 'r.created_at DESC',
    oldest: 'r.created_at ASC',
    rating_desc: 'r.rating DESC',
    rating_asc: 'r.rating ASC',
    product: 'p.title ASC',
  };
  const orderBy = orderMap[sort] || 'r.is_pinned DESC, r.created_at DESC';
  try {
    const result = await pool.query(
      `SELECT r.id, u.name as user_name, u.email as user_email, p.title as product_title,
        r.rating, r.rating_label, r.suggestion, r.comment, r.is_hidden, r.is_pinned, r.admin_note, r.created_at
       FROM src_reviews r
       JOIN src_users u ON r.user_id = u.id
       JOIN src_products p ON r.product_id = p.id
       ${where}
       ORDER BY ${orderBy}`,
      values
    );
    if (format === 'csv') {
      const rows = result.rows;
      const csv = [
        'Review ID,Customer,Email,Product,Rating,Label,Suggestion,Comment,Hidden,Pinned,Admin Note,Created At',
        ...rows.map(r => [r.id, r.user_name, r.user_email, r.product_title, r.rating, r.rating_label, (r.suggestion||'').replace(/"/g,'""'), (r.comment||'').replace(/"/g,'""'), r.is_hidden, r.is_pinned, (r.admin_note||'').replace(/"/g,'""'), r.created_at.toISOString()].map(v => `"${v}"`).join(',')),
      ].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="reviews-export.csv"');
      return res.send(csv);
    }
    res.json({ reviews: result.rows });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const updateReview = async (req, res) => {
  const { is_hidden, is_pinned, admin_note, remove_media } = req.body;
  try {
    const businessId = getEffectiveBusinessId(req);
    const fields = [], values = [];
    let idx = 1;
    if (is_hidden !== undefined) { fields.push(`is_hidden=$${idx++}`); values.push(is_hidden); }
    if (is_pinned !== undefined) { fields.push(`is_pinned=$${idx++}`); values.push(is_pinned); }
    if (admin_note !== undefined) { fields.push(`admin_note=$${idx++}`); values.push(admin_note); }
    if (remove_media === true || remove_media === 'true') { fields.push('image_url=NULL'); }
    if (!fields.length) return res.status(400).json({ message: 'Nothing to update' });
    values.push(req.params.reviewId, businessId);
    const result = await pool.query(`UPDATE src_reviews SET ${fields.join(',')} WHERE id=$${idx} AND business_id=$${idx+1} RETURNING *`, values);
    if (!result.rows.length) return res.status(404).json({ message: 'Review not found' });
    res.json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const deleteReview = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await pool.query('DELETE FROM src_reviews WHERE id=$1 AND business_id=$2', [req.params.reviewId, businessId]);
    res.json({ message: 'Review deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getReviewStats = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const summary = await pool.query(`
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE r.is_hidden = FALSE) as visible,
        COUNT(*) FILTER (WHERE r.is_hidden = TRUE) as hidden,
        COUNT(*) FILTER (WHERE r.is_pinned = TRUE) as pinned,
        COUNT(*) FILTER (WHERE r.rating = 5) as five_star,
        COUNT(*) FILTER (WHERE r.rating = 4) as four_star,
        COUNT(*) FILTER (WHERE r.rating = 3) as three_star,
        ROUND(AVG(r.rating)::NUMERIC, 1) as avg_rating
      FROM src_reviews r
      JOIN src_products p ON p.id = r.product_id
      WHERE p.business_id = $1
    `, [businessId]);
    const topProducts = await pool.query(`
      SELECT p.id, p.title as product_title,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) as product_image,
        COUNT(r.id) as review_count,
        ROUND(AVG(r.rating)::NUMERIC, 1) as avg_rating
      FROM src_reviews r
      JOIN src_products p ON r.product_id = p.id
      WHERE r.is_hidden = FALSE AND p.business_id = $1
      GROUP BY p.id
      ORDER BY review_count DESC, avg_rating DESC
      LIMIT 6
    `, [businessId]);
    res.json({ ...summary.rows[0], top_products: topProducts.rows });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

module.exports = { getProducts, getProduct, createProduct, updateProduct, deleteProduct, addReview, getProductReviews, getCategories, deleteProductImage, setPrimaryImage, addProductImages, getAdminReviews, exportReviews, updateReview, deleteReview, getReviewStats };


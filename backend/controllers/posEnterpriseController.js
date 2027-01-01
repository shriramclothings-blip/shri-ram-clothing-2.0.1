'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const https = require('https');
const bcrypt = require('bcryptjs');
const { pool, logAudit } = require('../config/db');
const { invalidate } = require('../services/cacheService');
const { inferProductAttributes } = require('../services/ColourCompatibilityService');
const {
  sortVariants,
  detectSizeConfiguration,
  syncProductColours,
  syncProductVariants,
  syncColourImages,
  buildProductVariantBundle,
  adjustVariantStock,
} = require('../services/SizeManagementService');
const { sendMail } = require('../services/mailService');
const realtime = require('../realtime');
const { callerIp } = require('../middleware/posDeviceGuard');
const { getEffectiveBusinessId } = require('../middleware/tenant');
const { getTenantSizeMatrixPayload, isClothingTenant } = require('../config/tenantSizeMatrices');

let whatsappService = null;
try { whatsappService = require('../services/whatsappService'); } catch {}

const getBusinessId = (req) => getEffectiveBusinessId(req);
const sha256 = (s) => crypto.createHash('sha256').update(String(s || '')).digest('hex');

function emitRealtime(businessId, event, payload) {
  try {
    const io = realtime.get?.();
    if (io) io.to(`business:${businessId || 1}`).emit(event, { ...payload, timestamp: new Date().toISOString() });
  } catch (_) {}
}

async function auditPos(db, { businessId = 1, deviceId = null, actorId = null, eventType, refType = null, refId = null, detail = null, ip = null }) {
  try {
    await db.query(
      `INSERT INTO src_pos_audit_events (business_id, device_id, actor_user_id, event_type, ref_type, ref_id, detail, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [businessId, deviceId, actorId, eventType, refType, refId ? String(refId) : null, detail, ip]
    );
  } catch (_) {}
}

async function notifyLowStockIfNeeded(businessId, productTitle, variant, actorName = 'System') {
  try {
    const threshold = Number(variant.low_stock_threshold ?? 5);
    const current = Number(variant.stock ?? 0);
    if (current > threshold) return false;

    const label = current <= 0 ? 'OUT OF STOCK' : 'LOW STOCK ALERT';
    const msg = `${label}: "${productTitle}" (Size ${variant.size}, SKU: ${variant.sku || '-'}) is at ${current} unit(s) (threshold: ${threshold}) [by ${actorName}].`;

    const admins = await pool.query(
      `SELECT id, email, phone FROM src_users
       WHERE role IN ('super_admin','admin','business_owner','store_admin','inventory_manager')
         AND business_id = $1 AND is_banned = FALSE LIMIT 5`,
      [businessId]
    );
    const bizRes = await pool.query(`SELECT name FROM src_businesses WHERE id = $1 LIMIT 1`, [businessId]).catch(() => ({ rows: [] }));
    const brandUpper = String(bizRes.rows[0]?.name || 'Store').trim().toUpperCase();
    for (const adm of admins.rows) {
      await pool.query(
        `INSERT INTO src_notifications (user_id, business_id, message, type) VALUES ($1,$2,$3,'inventory')`,
        [adm.id, businessId, msg]
      ).catch(() => {});
    }
    const adminEmail = admins.rows.find(a => a.email)?.email;
    if (adminEmail && process.env.RESEND_API_KEY) {
      sendMail(
        adminEmail,
        `[${brandUpper}] ${label} — ${productTitle} (${variant.size})`,
        `<div style="font-family:Arial,sans-serif;padding:16px;"><h3>${label}</h3><p>${msg}</p><p>Manage stock directly from Website Admin or Desktop POS.</p></div>`
      ).catch(() => {});
    }
    const adminPhone = admins.rows.find(a => a.phone)?.phone;
    if (adminPhone && whatsappService?.sendText) {
      whatsappService.sendText(adminPhone, `⚠️ *${brandUpper} — ${label}*\n${msg}`).catch(() => {});
    }
    emitRealtime(businessId, 'inventory:low_stock', { productTitle, variant_id: variant.id, stock: current, threshold });
    return true;
  } catch (_) {
    return false;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// A. DIRECT PRODUCT CREATION, VARIANTS & WEBSITE PUBLISHING
// ═════════════════════════════════════════════════════════════════════════════

const getFormMetadata = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const [cats, brands, suppliers, stores, warehouses] = await Promise.all([
      pool.query('SELECT id, name, slug, gender FROM src_categories WHERE business_id=$1 ORDER BY name ASC', [businessId]),
      pool.query('SELECT id, name FROM src_erp_brands WHERE business_id=$1 OR business_id IS NULL ORDER BY name ASC', [businessId]).catch(() => ({ rows: [] })),
      pool.query('SELECT id, supplier_code, name, phone FROM src_erp_suppliers WHERE business_id=$1 AND is_active=TRUE ORDER BY name ASC', [businessId]).catch(() => ({ rows: [] })),
      pool.query('SELECT id, name, store_code, city, state, is_active FROM src_stores WHERE business_id=$1 ORDER BY name ASC', [businessId]),
      pool.query('SELECT id, name, code, city, is_active FROM src_warehouses WHERE business_id=$1 ORDER BY name ASC', [businessId]).catch(() => ({ rows: [] })),
    ]);
    const sizeMatrix = getTenantSizeMatrixPayload(req.tenant?.tenant_key);
    res.json({
      categories: cats.rows,
      brands: brands.rows,
      suppliers: suppliers.rows,
      stores: stores.rows,
      warehouses: warehouses.rows,
      is_clothing: sizeMatrix.is_clothing,
      size_modes: sizeMatrix.size_modes,
      size_systems: sizeMatrix.size_systems,
      attribute_library: sizeMatrix.attribute_library,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const listEnterpriseProducts = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { status = 'all', search = '', category = '', limit = 120 } = req.query;
    const conds = ['p.business_id = $1', 'p.deleted_at IS NULL'];
    const params = [businessId];
    let idx = 2;

    if (status && status !== 'all') {
      if (status === 'published') conds.push(`p.status = 'approved'`);
      else { conds.push(`p.status = $${idx++}`); params.push(status); }
    }
    if (category && category !== 'all') {
      conds.push(`(c.slug = $${idx} OR LOWER(c.name) = LOWER($${idx}))`);
      params.push(category);
      idx++;
    }
    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(p.title ILIKE $${idx} OR COALESCE(p.product_code,'') ILIKE $${idx} OR COALESCE(p.barcode,'') ILIKE $${idx} OR EXISTS (SELECT 1 FROM src_product_variants vx WHERE vx.product_id=p.id AND (vx.sku ILIKE $${idx} OR vx.barcode ILIKE $${idx})))`);
      idx++;
    }

    params.push(Math.min(300, Math.max(1, parseInt(limit, 10) || 120)));
    const pRes = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug,
              b.name AS brand_name, sup.name AS supplier_name,
              (SELECT json_agg(json_build_object('id',img.id,'image_url',img.image_url,'is_primary',img.is_primary,'sort_order',img.sort_order,'color_id',img.color_id,'color_name',img.color_name) ORDER BY img.is_primary DESC, img.sort_order ASC)
               FROM src_product_images img WHERE img.product_id=p.id) AS images_list
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       LEFT JOIN src_erp_brands b ON b.id = p.brand_id
       LEFT JOIN src_erp_suppliers sup ON sup.id = p.supplier_id
       WHERE ${conds.join(' AND ')}
       ORDER BY p.updated_at DESC NULLS LAST, p.id DESC
       LIMIT $${idx}`,
      params
    );

    const ids = pRes.rows.map(r => r.id);
    const varMap = new Map();
    const colMap = new Map();
    if (ids.length) {
      const [vRes, cRes] = await Promise.all([
        pool.query(`SELECT * FROM src_product_variants WHERE product_id = ANY($1::int[]) ORDER BY sort_order ASC, id ASC`, [ids]),
        pool.query(`SELECT * FROM src_product_colours WHERE product_id = ANY($1::int[]) ORDER BY sort_order ASC, id ASC`, [ids]).catch(() => ({ rows: [] })),
      ]);
      for (const v of vRes.rows) {
        if (!varMap.has(v.product_id)) varMap.set(v.product_id, []);
        varMap.get(v.product_id).push(v);
      }
      for (const c of cRes.rows) {
        if (!colMap.has(c.product_id)) colMap.set(c.product_id, []);
        colMap.get(c.product_id).push(c);
      }
    }

    const products = pRes.rows.map(p => {
      const imgs = Array.isArray(p.images_list) ? p.images_list : [];
      const bundle = buildProductVariantBundle(p, imgs, varMap.get(p.id) || [], colMap.get(p.id) || []);
      const vars = bundle.variants;
      const totalStock = vars.reduce((s, v) => s + Number(v.stock || 0), 0);
      const reservedStock = vars.reduce((s, v) => s + Number(v.reserved_stock || 0), 0);
      const damagedStock = vars.reduce((s, v) => s + Number(v.damaged_stock || 0), 0);
      const sellingPrice = Number(p.discount_percent || 0) > 0
        ? Math.round(Number(p.price || 0) * (1 - Number(p.discount_percent) / 100))
        : Number(p.price || 0);
      return {
        ...p,
        images: imgs.map(i => i.image_url),
        images_meta: imgs,
        images_by_color: bundle.images_by_color,
        colours: bundle.colours,
        size_summary: bundle.size_summary,
        primary_image: imgs[0]?.image_url || null,
        selling_price: sellingPrice,
        mrp: Number(p.mrp || p.price || 0),
        total_stock: totalStock,
        reserved_stock: reservedStock,
        damaged_stock: damagedStock,
        variants: vars,
      };
    });

    res.json({ products });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createEnterpriseProduct = async (req, res) => {
  const businessId = getBusinessId(req);
  const client = await pool.connect();
  try {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const price = Number(body.selling_price || body.price || 0);
    if (!title || !(price > 0)) {
      return res.status(400).json({ message: 'Product title and positive selling price/price are required' });
    }

    const mrp = Number(body.mrp || price);
    const discountPercent = body.discount_percent !== undefined
      ? Number(body.discount_percent || 0)
      : (mrp > price ? Number((((mrp - price) / mrp) * 100).toFixed(2)) : 0);

    const actionMode = String(body.action_mode || body.status || 'publish').toLowerCase();
    let dbStatus = 'approved';
    let websiteVisible = true;
    if (actionMode === 'draft') { dbStatus = 'draft'; websiteVisible = false; }
    else if (actionMode === 'hidden' || actionMode === 'hide') { dbStatus = 'hidden'; websiteVisible = false; }
    else if (actionMode === 'archived' || actionMode === 'archive') { dbStatus = 'archived'; websiteVisible = false; }
    else if (body.website_visible === 'false' || body.website_visible === false) { websiteVisible = false; }

    const parsedVariants = body.variants
      ? (typeof body.variants === 'string' ? JSON.parse(body.variants) : body.variants)
      : (body.sizes ? (typeof body.sizes === 'string' ? JSON.parse(body.sizes) : body.sizes) : []);

    let catSlug = '', catName = '';
    if (body.category_id) {
      const cr = await pool.query('SELECT slug, name FROM src_categories WHERE id=$1 LIMIT 1', [body.category_id]);
      if (cr.rows.length) { catSlug = cr.rows[0].slug; catName = cr.rows[0].name; }
    }
    const resolvedSizeSystem = body.size_system || detectSizeConfiguration({
      categorySlug: catSlug, categoryName: catName, title, existingVariants: parsedVariants,
    }).size_system;

    const tags = body.tags ? (typeof body.tags === 'string' ? JSON.parse(body.tags) : body.tags) : [];
    const attrsInput = body.attributes ? (typeof body.attributes === 'string' ? JSON.parse(body.attributes) : body.attributes) : {};
    const specsInput = body.specifications ? (typeof body.specifications === 'string' ? JSON.parse(body.specifications) : body.specifications) : {};
    const inferred = inferProductAttributes({ title, description: body.description || '', gender: body.gender || 'men' });

    const { generateUniqueProductCode, isValidProductCode6 } = require('../utils/productCodeGenerator');
    const explicitCode = body.product_code ? String(body.product_code).trim().toUpperCase() : '';
    const productCode = isValidProductCode6(explicitCode) ? explicitCode : await generateUniqueProductCode(client);
    const prodBarcode = body.barcode ? String(body.barcode).trim() : null;

    await client.query('BEGIN');

    const pRes = await client.query(
      `INSERT INTO src_products
         (business_id, title, description, price, discount_percent, category_id, seller_id, status, gender,
          is_featured, is_trending, product_code, size_system, fit_type,
          brand_id, supplier_id, manufacturer, purchase_price, mrp, gst_rate, hsn_code, barcode,
          tags, attributes, specifications, website_visible, created_from_channel,
          primary_colour, secondary_colour, colour_family, hex_colour, fabric, style, occasion, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23::jsonb,$24::jsonb,$25::jsonb,$26,$27,$28,$29,$30,$31,$32,$33,$34,NOW())
       RETURNING *`,
      [
        businessId,
        title,
        body.description || '',
        mrp,
        discountPercent,
        body.category_id ? Number(body.category_id) : null,
        req.user.id,
        dbStatus,
        businessId === 1 ? (body.gender || 'men') : (body.gender || null),
        body.is_featured === true || body.is_featured === 'true',
        body.is_trending === true || body.is_trending === 'true',
        productCode,
        resolvedSizeSystem,
        body.fit_type || 'Regular Fit',
        body.brand_id ? Number(body.brand_id) : null,
        body.supplier_id ? Number(body.supplier_id) : null,
        body.manufacturer || null,
        Number(body.purchase_price || 0),
        mrp,
        Number(body.gst_rate ?? 0),
        body.hsn_code || null,
        prodBarcode,
        JSON.stringify(Array.isArray(tags) ? tags : []),
        JSON.stringify(attrsInput || {}),
        JSON.stringify(specsInput || {}),
        websiteVisible,
        req.posDevice ? 'POS' : (body.created_from_channel || 'WEBSITE'),
        body.primary_colour || inferred.primary_colour || null,
        inferred.secondary_colour || null,
        inferred.colour_family || null,
        body.hex_colour || inferred.hex_colour || null,
        body.fabric || attrsInput?.material || inferred.fabric || null,
        body.style || inferred.style || null,
        body.occasion || inferred.occasion || null,
      ]
    );
    const product = pRes.rows[0];

    const parsedColours = body.colours || body.colors
      ? (typeof (body.colours || body.colors) === 'string' ? JSON.parse(body.colours || body.colors) : (body.colours || body.colors))
      : [];
    const parsedImageMeta = body.image_meta
      ? (typeof body.image_meta === 'string' ? JSON.parse(body.image_meta) : body.image_meta)
      : [];
    const bodyUrls = body.image_urls
      ? (typeof body.image_urls === 'string' ? JSON.parse(body.image_urls) : body.image_urls)
      : [];

    // Create variants (letter / numerical_waist / footwear / custom × colours)
    const variantsInput = Array.isArray(parsedVariants) && parsedVariants.length
      ? parsedVariants
      : [{ size: 'M', color: body.primary_colour || null, color_hex: body.hex_colour || null, stock: Number(body.stock || 0), sku: productCode + '-M', barcode: prodBarcode }];

    const savedColours = await syncProductColours(client, product, Array.isArray(parsedColours) ? parsedColours : [], variantsInput);

    await syncColourImages(client, {
      productId: product.id,
      colourRows: savedColours,
      files: req.files || [],
      imageMeta: Array.isArray(parsedImageMeta) ? parsedImageMeta : [],
      imageUrls: Array.isArray(bodyUrls) ? bodyUrls : [],
    });

    const enrichedVariantsInput = variantsInput.map(v => ({
      ...v,
      low_stock_threshold: v.low_stock_threshold !== undefined ? Number(v.low_stock_threshold) : 5,
      cost_price: v.cost_price !== undefined && v.cost_price !== '' ? Number(v.cost_price) : Number(body.purchase_price || 0),
      color: v.color || v.color_name || body.primary_colour || null,
      material: v.material || body.fabric || null,
    }));

    const synced = await syncProductVariants(client, product, enrichedVariantsInput, {
      actorId: req.user.id,
      reason: req.posDevice ? 'pos_product_created' : 'admin_product_created',
      businessId,
      colours: savedColours,
    });

    const targetStoreId = body.store_id ? Number(body.store_id) : (req.posDevice?.store_id || null);
    if (targetStoreId) {
      for (const v of synced) {
        await client.query(
          `INSERT INTO src_store_variant_stock (business_id, store_id, product_id, variant_id, available_stock, low_stock_threshold)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (store_id, variant_id) WHERE store_id IS NOT NULL
           DO UPDATE SET available_stock = EXCLUDED.available_stock, updated_at = NOW()`,
          [businessId, targetStoreId, product.id, v.id, Number(v.stock || 0), Number(v.low_stock_threshold ?? 5)]
        );
      }
    }

    const uploadedPaths = (req.files || []).map(f => f.path).filter(Boolean);
    const allImages = [...uploadedPaths, ...(Array.isArray(bodyUrls) ? bodyUrls.map(u => typeof u === 'string' ? u : u?.url).filter(Boolean) : [])];

    await auditPos(client, {
      businessId,
      deviceId: req.posDevice?.id || null,
      actorId: req.user.id,
      eventType: 'product.created',
      refType: 'product',
      refId: product.id,
      detail: `Created product "${product.title}" (${dbStatus}) from ${req.posDevice ? req.posDevice.device_code : 'WEB_ADMIN'}`,
      ip: callerIp(req),
    });

    await client.query('COMMIT');

    await Promise.all([invalidate('products:*'), invalidate('categories:*'), invalidate('rec:catalog:*')]).catch(() => {});
    emitRealtime(businessId, 'product:updated', { product_id: product.id, status: dbStatus, action: 'created' });
    emitRealtime(businessId, 'stock:updated', { product_id: product.id, source: req.posDevice ? 'POS' : 'WEBSITE' });

    res.status(201).json({
      product: { ...product, colours: savedColours, images: allImages, variants: synced },
      message: dbStatus === 'approved' ? 'Product created & published to Website and POS!' : `Product saved as ${dbStatus}.`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message, ...(err.code ? { code: err.code, conflicts: err.conflicts } : {}) });
  } finally {
    client.release();
  }
};

const updatePublishState = async (req, res) => {
  const businessId = getBusinessId(req);
  const { id } = req.params;
  const { action } = req.body; // 'publish' | 'draft' | 'hide' | 'archive'
  const map = {
    publish: { status: 'approved', website_visible: true },
    draft:   { status: 'draft',    website_visible: false },
    hide:    { status: 'hidden',   website_visible: false },
    archive: { status: 'archived', website_visible: false },
  };
  const cfg = map[String(action || '').toLowerCase()];
  if (!cfg) return res.status(400).json({ message: 'action must be publish, draft, hide, or archive' });

  try {
    const r = await pool.query(
      `UPDATE src_products SET status=$1, website_visible=$2, updated_at=NOW() WHERE id=$3 AND business_id=$4 AND deleted_at IS NULL RETURNING *`,
      [cfg.status, cfg.website_visible, id, businessId]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Product not found' });

    await auditPos(pool, {
      businessId,
      deviceId: req.posDevice?.id || null,
      actorId: req.user.id,
      eventType: `product.${action}`,
      refType: 'product',
      refId: id,
      detail: `Product "${r.rows[0].title}" status set to ${cfg.status} (visible=${cfg.website_visible})`,
      ip: callerIp(req),
    });
    await logAudit(pool, { adminId: req.user.id, action: `product.${action}`, targetType: 'product', targetId: id, details: r.rows[0].title });
    await Promise.all([invalidate('products:*'), invalidate('categories:*'), invalidate('rec:catalog:*')]).catch(() => {});
    emitRealtime(businessId, 'product:updated', { product_id: Number(id), status: cfg.status, action });

    res.json({ product: r.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ═════════════════════════════════════════════════════════════════════════════
// B. COMPLETE CENTRALIZED INVENTORY CONTROL (STOCK, TRANSFERS, RESERVATIONS)
// ═════════════════════════════════════════════════════════════════════════════

const getInventoryDashboard = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const [kpiRes, valRes, lowRes, movRes, trRes, resRes, storeStockRes] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM src_products WHERE business_id = $1 AND deleted_at IS NULL AND status != 'archived')::INT AS total_products,
           COUNT(v.id)::INT AS total_variants,
           COALESCE(SUM(v.stock), 0)::INT AS total_available_stock,
           COALESCE(SUM(COALESCE(v.reserved_stock, 0)), 0)::INT AS reserved_stock,
           COALESCE(SUM(COALESCE(v.damaged_stock, 0)), 0)::INT AS damaged_stock,
           COUNT(v.id) FILTER (WHERE v.stock > 0 AND v.stock <= COALESCE(v.low_stock_threshold, 5))::INT AS low_stock_variants,
           COUNT(v.id) FILTER (WHERE v.stock <= 0)::INT AS out_of_stock_variants
         FROM src_product_variants v
         JOIN src_products p ON p.id = v.product_id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL AND p.status != 'archived'`,
        [businessId]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(v.stock * COALESCE(NULLIF(v.cost_price,0), NULLIF(p.purchase_price,0), 0)), 0) AS valuation_cost,
           COALESCE(SUM(v.stock * (CASE WHEN COALESCE(p.discount_percent,0)>0 THEN ROUND(p.price*(1-p.discount_percent/100)) ELSE p.price END + COALESCE(v.extra_price,0))), 0) AS valuation_retail
         FROM src_product_variants v
         JOIN src_products p ON p.id = v.product_id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL AND p.status != 'archived'`,
        [businessId]
      ),
      pool.query(
        `SELECT v.id AS variant_id, v.product_id, p.product_code, p.title, v.size, v.color, v.color_hex, v.sku, v.barcode, v.stock,
                COALESCE(v.low_stock_threshold, 5) AS low_stock_threshold,
                COALESCE(v.reserved_stock, 0) AS reserved_stock,
                COALESCE(v.damaged_stock, 0) AS damaged_stock
         FROM src_product_variants v
         JOIN src_products p ON p.id = v.product_id
         WHERE p.business_id = $1 AND p.deleted_at IS NULL AND p.status != 'archived' AND v.stock <= COALESCE(v.low_stock_threshold, 5)
         ORDER BY v.stock ASC, p.title ASC LIMIT 50`,
        [businessId]
      ),
      pool.query(
        `SELECT h.*, p.title AS product_title, p.product_code, u.name AS actor_name
         FROM src_variant_inventory_history h
         JOIN src_products p ON p.id = h.product_id AND p.business_id = $1
         LEFT JOIN src_users u ON u.id = h.created_by
         ORDER BY h.created_at DESC LIMIT 60`,
        [businessId]
      ),
      pool.query(
        `SELECT t.*, p.title AS product_title, v.size, v.sku,
                fs.name AS from_store_name, ts.name AS to_store_name,
                fw.name AS from_warehouse_name, tw.name AS to_warehouse_name
         FROM src_stock_transfers t
         JOIN src_products p ON p.id = t.product_id
         JOIN src_product_variants v ON v.id = t.variant_id
         LEFT JOIN src_stores fs ON fs.id = t.from_store_id
         LEFT JOIN src_stores ts ON ts.id = t.to_store_id
         LEFT JOIN src_warehouses fw ON fw.id = t.from_warehouse_id
         LEFT JOIN src_warehouses tw ON tw.id = t.to_warehouse_id
         WHERE t.business_id = $1
         ORDER BY t.created_at DESC LIMIT 50`,
        [businessId]
      ),
      pool.query(
        `SELECT r.*, p.title AS product_title, v.size, v.sku, s.name AS store_name
         FROM src_stock_reservations r
         JOIN src_products p ON p.id = r.product_id
         JOIN src_product_variants v ON v.id = r.variant_id
         LEFT JOIN src_stores s ON s.id = r.store_id
         WHERE r.business_id = $1 AND r.status = 'active'
         ORDER BY r.created_at DESC LIMIT 40`,
        [businessId]
      ),
      pool.query(
        `SELECT svs.*, s.name AS store_name, w.name AS warehouse_name, p.title AS product_title, v.size, v.sku
         FROM src_store_variant_stock svs
         JOIN src_products p ON p.id = svs.product_id
         JOIN src_product_variants v ON v.id = svs.variant_id
         LEFT JOIN src_stores s ON s.id = svs.store_id
         LEFT JOIN src_warehouses w ON w.id = svs.warehouse_id
         WHERE svs.business_id = $1
         ORDER BY svs.updated_at DESC LIMIT 100`,
        [businessId]
      ),
    ]);

    const movs = movRes.rows;
    const recentAdditions = movs.filter(m => Number(m.change_qty) > 0).slice(0, 15);
    const recentReductions = movs.filter(m => Number(m.change_qty) < 0).slice(0, 15);
    const pendingTransfers = trRes.rows.filter(t => t.status === 'pending' || t.status === 'in_transit');

    res.json({
      overview: {
        ...kpiRes.rows[0],
        inventory_valuation_cost: Number(valRes.rows[0]?.valuation_cost || 0),
        inventory_valuation_retail: Number(valRes.rows[0]?.valuation_retail || 0),
        pending_transfers: pendingTransfers.length,
      },
      low_stock_alerts: lowRes.rows,
      movements: movs,
      recent_additions: recentAdditions,
      recent_reductions: recentReductions,
      transfers: trRes.rows,
      reservations: resRes.rows,
      store_stock: storeStockRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const adjustVariantStockEnterprise = async (req, res) => {
  const businessId = getBusinessId(req);
  const {
    variant_id,
    action_type = 'add', // 'add' | 'reduce' | 'damaged' | 'return' | 'set_threshold'
    quantity = 0,
    low_stock_threshold,
    reason = '',
    store_id = null,
    warehouse_id = null,
  } = req.body;

  const variantId = parseInt(variant_id, 10);
  if (!variantId) return res.status(400).json({ message: 'variant_id is required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const vRes = await client.query(
      `SELECT v.*, p.title AS product_title FROM src_product_variants v JOIN src_products p ON p.id=v.product_id WHERE v.id=$1 FOR UPDATE OF v`,
      [variantId]
    );
    if (!vRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Variant not found' });
    }
    const v = vRes.rows[0];

    let updatedVariant = v;
    if (action_type === 'set_threshold') {
      const thresh = Math.max(0, parseInt(low_stock_threshold ?? quantity, 10) || 5);
      const u = await client.query(
        `UPDATE src_product_variants SET low_stock_threshold=$1, updated_at=NOW() WHERE id=$2 RETURNING *`,
        [thresh, variantId]
      );
      updatedVariant = u.rows[0];
    } else {
      const qty = Math.max(1, parseInt(quantity, 10) || 0);
      if (!qty) throw Object.assign(new Error('Positive quantity is required'), { status: 400 });
      const delta = (action_type === 'add' || action_type === 'return') ? qty : -qty;
      if (delta < 0 && Number(v.stock) < Math.abs(delta)) {
        throw Object.assign(new Error(`Insufficient available stock (${v.stock}) to deduct ${Math.abs(delta)}`), { status: 409 });
      }
      const adj = await adjustVariantStock(client, {
        variantId,
        delta,
        reason: `${action_type}: ${reason || 'manual_pos_adjustment'}`.slice(0, 100),
        referenceType: req.posDevice ? 'pos_device' : 'admin',
        referenceId: req.posDevice?.device_code || String(req.user.id),
        actorId: req.user.id,
      });
      if (action_type === 'damaged') {
        const dRes = await client.query(
          `UPDATE src_product_variants SET damaged_stock = COALESCE(damaged_stock, 0) + $1, updated_at=NOW() WHERE id=$2 RETURNING *`,
          [qty, variantId]
        );
        updatedVariant = dRes.rows[0];
      } else {
        const cur = await client.query('SELECT * FROM src_product_variants WHERE id=$1', [variantId]);
        updatedVariant = cur.rows[0];
      }

      if (store_id) {
        await client.query(
          `INSERT INTO src_store_variant_stock (business_id, store_id, product_id, variant_id, available_stock, damaged_stock)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (store_id, variant_id) WHERE store_id IS NOT NULL
           DO UPDATE SET available_stock = GREATEST(0, src_store_variant_stock.available_stock + $7),
                         damaged_stock = src_store_variant_stock.damaged_stock + $6,
                         updated_at = NOW()`,
          [businessId, Number(store_id), v.product_id, variantId, Math.max(0, adj.stock_after), action_type === 'damaged' ? qty : 0, delta]
        );
      } else if (warehouse_id) {
        await client.query(
          `INSERT INTO src_store_variant_stock (business_id, warehouse_id, product_id, variant_id, available_stock, damaged_stock)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (warehouse_id, variant_id) WHERE warehouse_id IS NOT NULL
           DO UPDATE SET available_stock = GREATEST(0, src_store_variant_stock.available_stock + $7),
                         damaged_stock = src_store_variant_stock.damaged_stock + $6,
                         updated_at = NOW()`,
          [businessId, Number(warehouse_id), v.product_id, variantId, Math.max(0, adj.stock_after), action_type === 'damaged' ? qty : 0, delta]
        );
      }
    }

    await auditPos(client, {
      businessId,
      deviceId: req.posDevice?.id || null,
      actorId: req.user.id,
      eventType: `inventory.${action_type}`,
      refType: 'variant',
      refId: variantId,
      detail: `${v.product_title} (${v.size}): ${action_type} ${quantity} (${reason})`,
      ip: callerIp(req),
    });

    await client.query('COMMIT');
    await invalidate('products:*').catch(() => {});
    emitRealtime(businessId, 'stock:updated', { variant_ids: [variantId], source: req.posDevice ? 'POS' : 'ADMIN' });
    notifyLowStockIfNeeded(businessId, v.product_title, updatedVariant, req.user.name);

    res.json({ variant: updatedVariant });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const createStockTransfer = async (req, res) => {
  const businessId = getBusinessId(req);
  const { from_store_id, from_warehouse_id, to_store_id, to_warehouse_id, variant_id, quantity, notes = '', complete_immediately = false } = req.body;
  const qty = Math.max(1, parseInt(quantity, 10) || 0);
  if (!variant_id || !(qty > 0)) return res.status(400).json({ message: 'variant_id and positive quantity required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const vRes = await client.query('SELECT * FROM src_product_variants WHERE id=$1 FOR UPDATE OF src_product_variants', [variant_id]);
    if (!vRes.rows.length) throw Object.assign(new Error('Variant not found'), { status: 404 });
    const v = vRes.rows[0];
    if (Number(v.stock) < qty) throw Object.assign(new Error(`Insufficient central stock (${v.stock}) for transfer of ${qty}`), { status: 409 });

    const transferNo = `TRF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const trRes = await client.query(
      `INSERT INTO src_stock_transfers
         (business_id, transfer_no, from_store_id, from_warehouse_id, to_store_id, to_warehouse_id,
          product_id, variant_id, quantity, status, notes, requested_by, completed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [
        businessId, transferNo,
        from_store_id || null, from_warehouse_id || null,
        to_store_id || null, to_warehouse_id || null,
        v.product_id, variant_id, qty,
        complete_immediately ? 'completed' : 'pending',
        notes || null, req.user.id,
        complete_immediately ? new Date() : null,
      ]
    );

    if (complete_immediately) {
      await applyTransferStockMoves(client, trRes.rows[0]);
    }

    await client.query('COMMIT');
    emitRealtime(businessId, 'stock:updated', { variant_ids: [variant_id], source: 'TRANSFER' });
    res.status(201).json({ transfer: trRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

async function applyTransferStockMoves(client, tr) {
  if (tr.from_store_id) {
    await client.query(
      `INSERT INTO src_store_variant_stock (business_id, store_id, product_id, variant_id, available_stock)
       VALUES ($1,$2,$3,$4,0)
       ON CONFLICT (store_id, variant_id) WHERE store_id IS NOT NULL
       DO UPDATE SET available_stock = GREATEST(0, src_store_variant_stock.available_stock - $5), updated_at=NOW()`,
      [tr.business_id, tr.from_store_id, tr.product_id, tr.variant_id, tr.quantity]
    );
  } else if (tr.from_warehouse_id) {
    await client.query(
      `INSERT INTO src_store_variant_stock (business_id, warehouse_id, product_id, variant_id, available_stock)
       VALUES ($1,$2,$3,$4,0)
       ON CONFLICT (warehouse_id, variant_id) WHERE warehouse_id IS NOT NULL
       DO UPDATE SET available_stock = GREATEST(0, src_store_variant_stock.available_stock - $5), updated_at=NOW()`,
      [tr.business_id, tr.from_warehouse_id, tr.product_id, tr.variant_id, tr.quantity]
    );
  }

  if (tr.to_store_id) {
    await client.query(
      `INSERT INTO src_store_variant_stock (business_id, store_id, product_id, variant_id, available_stock)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (store_id, variant_id) WHERE store_id IS NOT NULL
       DO UPDATE SET available_stock = src_store_variant_stock.available_stock + $5, updated_at=NOW()`,
      [tr.business_id, tr.to_store_id, tr.product_id, tr.variant_id, tr.quantity]
    );
  } else if (tr.to_warehouse_id) {
    await client.query(
      `INSERT INTO src_store_variant_stock (business_id, warehouse_id, product_id, variant_id, available_stock)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (warehouse_id, variant_id) WHERE warehouse_id IS NOT NULL
       DO UPDATE SET available_stock = src_store_variant_stock.available_stock + $5, updated_at=NOW()`,
      [tr.business_id, tr.to_warehouse_id, tr.product_id, tr.variant_id, tr.quantity]
    );
  }

  await client.query(
    `INSERT INTO src_variant_inventory_history (variant_id, product_id, size, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
     SELECT id, product_id, size, 0, stock, stock, 'location_transfer', 'transfer', $1, $2 FROM src_product_variants WHERE id=$3`,
    [tr.transfer_no, tr.approved_by || tr.requested_by, tr.variant_id]
  ).catch(() => {});
}

const completeStockTransfer = async (req, res) => {
  const businessId = getBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tRes = await client.query('SELECT * FROM src_stock_transfers WHERE id=$1 AND business_id=$2 FOR UPDATE', [req.params.id, businessId]);
    if (!tRes.rows.length) throw Object.assign(new Error('Transfer not found'), { status: 404 });
    const tr = tRes.rows[0];
    if (tr.status === 'completed') throw Object.assign(new Error('Transfer already completed'), { status: 400 });

    const upd = await client.query(
      `UPDATE src_stock_transfers SET status='completed', approved_by=$1, completed_at=NOW(), updated_at=NOW() WHERE id=$2 RETURNING *`,
      [req.user.id, tr.id]
    );
    await applyTransferStockMoves(client, upd.rows[0]);
    await client.query('COMMIT');
    emitRealtime(businessId, 'stock:updated', { variant_ids: [tr.variant_id], source: 'TRANSFER' });
    res.json({ transfer: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const createReservation = async (req, res) => {
  const businessId = getBusinessId(req);
  const { variant_id, quantity = 1, store_id = null, reference_type = 'hold', reference_id = '', notes = '' } = req.body;
  const qty = Math.max(1, parseInt(quantity, 10) || 1);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const vRes = await client.query('SELECT * FROM src_product_variants WHERE id=$1 FOR UPDATE', [variant_id]);
    if (!vRes.rows.length) throw Object.assign(new Error('Variant not found'), { status: 404 });
    const v = vRes.rows[0];
    if (Number(v.stock) < qty) throw Object.assign(new Error(`Insufficient available stock (${v.stock}) to reserve ${qty}`), { status: 409 });

    await client.query(
      `UPDATE src_product_variants SET stock = stock - $1, reserved_stock = COALESCE(reserved_stock, 0) + $1, updated_at=NOW() WHERE id=$2`,
      [qty, variant_id]
    );
    const ins = await client.query(
      `INSERT INTO src_stock_reservations (business_id, store_id, product_id, variant_id, quantity, reference_type, reference_id, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [businessId, store_id, v.product_id, variant_id, qty, reference_type, reference_id || `RES-${Date.now()}`, notes, req.user.id]
    );
    await client.query('COMMIT');
    emitRealtime(businessId, 'stock:updated', { variant_ids: [variant_id], source: 'RESERVATION' });
    res.status(201).json({ reservation: ins.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const releaseReservation = async (req, res) => {
  const businessId = getBusinessId(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rRes = await client.query('SELECT * FROM src_stock_reservations WHERE id=$1 AND business_id=$2 FOR UPDATE', [req.params.id, businessId]);
    if (!rRes.rows.length) throw Object.assign(new Error('Reservation not found'), { status: 404 });
    const r = rRes.rows[0];
    if (r.status !== 'active') throw Object.assign(new Error('Reservation already closed'), { status: 400 });

    await client.query(
      `UPDATE src_product_variants SET stock = stock + $1, reserved_stock = GREATEST(0, COALESCE(reserved_stock,0) - $1), updated_at=NOW() WHERE id=$2`,
      [r.quantity, r.variant_id]
    );
    const upd = await client.query(`UPDATE src_stock_reservations SET status='released', updated_at=NOW() WHERE id=$1 RETURNING *`, [r.id]);
    await client.query('COMMIT');
    emitRealtime(businessId, 'stock:updated', { variant_ids: [r.variant_id], source: 'RESERVATION_RELEASE' });
    res.json({ reservation: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// ═════════════════════════════════════════════════════════════════════════════
// C. AUTOMATIC MULTI-DEVICE REGISTRATION, TELEMETRY & 16 ADMIN CONTROLS
// ═════════════════════════════════════════════════════════════════════════════

const autoRegisterDevice = async (req, res) => {
  const {
    installation_id,
    device_fingerprint = '',
    device_name,
    hostname,
    os_name,
    os_version,
    cpu_arch,
    processor_info,
    ram_gb,
    storage_gb,
    app_version = '1.0.0',
    location_permission_granted = false,
    reported_coordinates = null,
    installation_location = null,
    business_id = null,
    rebind_key = false,
    current_key_prefix = null,
  } = req.body;

  const resolvedBusinessId =
    (req.user?.id && req.user.role !== 'super_admin' && req.user.business_id)
      ? Number(req.user.business_id)
      : (Number(business_id) || getEffectiveBusinessId(req) || 1);

  if (!installation_id || String(installation_id).length < 12) {
    return res.status(400).json({ message: 'Valid installation_id UUID (min 12 chars) is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Look up by permanent installation_id first, falling back to device_fingerprint for cross-DB snapshot resilience
    const existing = await client.query(
      `SELECT d.*,
              s.name AS store_name, s.store_code, s.address AS store_address, s.city AS store_city, s.state AS store_state, s.pincode AS store_pincode, s.phone AS store_phone,
              c.counter_name, c.counter_code, c.billing_address AS counter_billing_address, c.city AS counter_city, c.state AS counter_state, c.pincode AS counter_pincode, c.phone AS counter_phone,
              u.name AS assigned_employee_name
       FROM src_pos_devices d
       LEFT JOIN src_stores s ON s.id = d.store_id
       LEFT JOIN src_pos_counters c ON c.id = d.counter_id
       LEFT JOIN src_users u ON u.id = d.assigned_employee_id
       WHERE d.installation_id = $1
          OR ($2 != '' AND d.device_fingerprint = $2)
       ORDER BY CASE WHEN d.installation_id = $1 THEN 0 ELSE 1 END ASC, d.id DESC
       LIMIT 1`,
      [installation_id, String(device_fingerprint || '').trim()]
    );

    if (existing.rows.length) {
      const dev = existing.rows[0];
      // Self-healing credential rebind across DB failovers (e.g. DB4 -> DB1):
      // ONLY allowed for an already active/approved terminal when caller holds a verified staff/admin JWT in the same business.
      const callerIsAuthedStaff = Boolean(
        req.user?.id > 0 &&
        ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier', 'employee', 'accountant'].includes(String(req.user.role || '').toLowerCase()) &&
        (req.user.role === 'super_admin' || !dev.business_id || Number(req.user.business_id) === Number(dev.business_id))
      );
      const isActiveDevice = ['active', 'approved'].includes(dev.status);
      const keyDriftDetected = Boolean(
        current_key_prefix && dev.api_key_prefix && String(current_key_prefix).trim() !== String(dev.api_key_prefix).trim()
      );
      let rotatedRawKey = null;
      let nextKeyPrefix = dev.api_key_prefix;
      if (callerIsAuthedStaff && isActiveDevice && (Boolean(rebind_key) || keyDriftDetected || !dev.api_key_hash)) {
        rotatedRawKey = 'src_dev_' + crypto.randomBytes(32).toString('hex');
        const newHash = await bcrypt.hash(rotatedRawKey, 12);
        nextKeyPrefix = rotatedRawKey.slice(0, 10);
        await client.query(
          `UPDATE src_pos_devices SET api_key_hash = $1, api_key_prefix = $2, installation_id = $3, updated_at = NOW() WHERE id = $4`,
          [newHash, nextKeyPrefix, installation_id, dev.id]
        );
        await auditPos(client, {
          businessId: dev.business_id || resolvedBusinessId,
          deviceId: dev.id,
          actorId: req.user.id,
          eventType: 'device.key_rebound',
          refType: 'device',
          refId: dev.device_code,
          detail: keyDriftDetected ? 'Auto-rebound terminal credential after DB failover drift' : 'Rebound terminal credential for active device',
          ip: callerIp(req),
        });
      }

      await client.query(
        `UPDATE src_pos_devices
         SET installation_id = COALESCE(installation_id, $12),
             hostname = COALESCE($1, hostname),
             os_name = COALESCE($2, os_name),
             os_version = COALESCE($3, os_version),
             cpu_arch = COALESCE($4, cpu_arch),
             processor_info = COALESCE($5, processor_info),
             ram_gb = COALESCE($6, ram_gb),
             storage_gb = COALESCE($7, storage_gb),
             app_version = COALESCE($8, app_version),
             device_fingerprint = COALESCE(NULLIF($9,''), device_fingerprint),
             last_seen_at = NOW(),
             connection_status = 'online',
             last_ip = COALESCE($10, last_ip),
             updated_at = NOW()
         WHERE id = $11`,
        [hostname, os_name, os_version, cpu_arch, processor_info, ram_gb || null, storage_gb || null, app_version, device_fingerprint, callerIp(req), dev.id, installation_id]
      );
      await client.query('COMMIT');
      return res.json({
        is_new: false,
        key_rebound: Boolean(rotatedRawKey),
        device: {
          id: dev.id,
          device_code: dev.device_code,
          installation_id: dev.installation_id || installation_id,
          device_name: dev.device_name,
          status: dev.status,
          business_id: dev.business_id,
          api_key_prefix: nextKeyPrefix || null,
          store_id: dev.store_id,
          store_name: dev.store_name,
          store_code: dev.store_code || null,
          store_address: dev.store_address || null,
          store_city: dev.store_city || null,
          store_state: dev.store_state || null,
          store_pincode: dev.store_pincode || null,
          store_phone: dev.store_phone || null,
          counter_id: dev.counter_id,
          counter_code: dev.counter_code || null,
          counter_name: dev.counter_name,
          counter_billing_address: dev.counter_billing_address || null,
          counter_city: dev.counter_city || null,
          counter_state: dev.counter_state || null,
          counter_pincode: dev.counter_pincode || null,
          counter_phone: dev.counter_phone || null,
          assigned_employee_id: dev.assigned_employee_id,
          assigned_employee_name: dev.assigned_employee_name,
          app_version: app_version || dev.app_version,
          required_update_version: dev.required_update_version,
          force_update: dev.force_update,
        },
        ...(rotatedRawKey ? { device_key: rotatedRawKey } : {}),
      });
    }

    // New device installation -> generate sequential permanent Device Code SRC-POS-000001
    const seqRes = await client.query(`SELECT nextval('src_pos_device_code_seq') AS seq`);
    const deviceCode = `SRC-POS-${String(seqRes.rows[0].seq).padStart(6, '0')}`;
    const rawKey = 'src_dev_' + crypto.randomBytes(32).toString('hex');
    const keyHash = await bcrypt.hash(rawKey, 12);
    const keyPrefix = rawKey.slice(0, 10);
    const safeFingerprint = (device_fingerprint && String(device_fingerprint).trim()) || installation_id;

    // Never grant active or admin rights automatically: defaults to 'pending' requiring Admin approval!
    const insDev = await client.query(
      `INSERT INTO src_pos_devices
         (business_id, device_code, installation_id, device_fingerprint, device_name,
          registered_by, status, api_key_hash, api_key_prefix,
          hostname, os_name, os_version, cpu_arch, processor_info, ram_gb, storage_gb,
          app_version, installed_at, last_seen_at, last_ip, connection_status,
          location_permission_granted, reported_coordinates, installation_location, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),NOW(),$17,'online',$18,$19::jsonb,$20,NOW(),NOW())
       RETURNING *`,
      [
        resolvedBusinessId,
        deviceCode,
        installation_id,
        safeFingerprint,
        device_name || `${hostname || 'Windows'}-POS`,
        req.user?.id || null,
        keyHash,
        keyPrefix,
        hostname || null,
        os_name || null,
        os_version || null,
        cpu_arch || null,
        processor_info || null,
        ram_gb !== undefined ? Number(ram_gb) : null,
        storage_gb !== undefined ? Number(storage_gb) : null,
        app_version,
        callerIp(req),
        Boolean(location_permission_granted),
        reported_coordinates ? JSON.stringify(reported_coordinates) : null,
        installation_location || null,
      ]
    );
    const device = insDev.rows[0];

    await client.query(
      `INSERT INTO src_device_installations
         (installation_id, device_id, business_id, app_version, os_name, os_version, hostname, hardware_specs, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,'registered')
       ON CONFLICT (installation_id) DO NOTHING`,
      [
        installation_id, device.id, device.business_id, app_version, os_name || null, os_version || null, hostname || null,
        JSON.stringify({ cpu_arch, processor_info, ram_gb, storage_gb }),
      ]
    );

    await auditPos(client, {
      businessId: device.business_id,
      deviceId: device.id,
      actorId: req.user?.id || null,
      eventType: 'device.auto_registered',
      refType: 'device',
      refId: deviceCode,
      detail: `New installation ${deviceCode} (${hostname || 'PC'}) pending Administrator approval`,
      ip: callerIp(req),
    });

    await client.query('COMMIT');

    // Notify online website administrators immediately
    emitRealtime(device.business_id, 'device:registered', {
      device_id: device.id,
      device_code: device.device_code,
      device_name: device.device_name,
      status: device.status,
    });

    res.status(201).json({
      is_new: true,
      message: `Device registered as ${deviceCode} (Pending Administrator Approval).`,
      device: {
        id: device.id,
        device_code: device.device_code,
        installation_id: device.installation_id,
        device_name: device.device_name,
        status: device.status,
      },
      device_key: rawKey,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const deviceHeartbeat = async (req, res) => {
  try {
    const dev = req.posDevice;
    if (!dev) return res.status(401).json({ message: 'Device headers required for heartbeat' });

    const { app_version, os_name, os_version, ram_gb, storage_gb, connection_status = 'online', sync_completed = false } = req.body || {};

    await pool.query(
      `UPDATE src_pos_devices
       SET app_version = COALESCE($1, app_version),
           os_name = COALESCE($2, os_name),
           os_version = COALESCE($3, os_version),
           ram_gb = COALESCE($4, ram_gb),
           storage_gb = COALESCE($5, storage_gb),
           connection_status = $6,
           last_seen_at = NOW(),
           last_sync_at = CASE WHEN $7 THEN NOW() ELSE last_sync_at END,
           force_sync_requested_at = CASE WHEN $7 THEN NULL ELSE force_sync_requested_at END,
           update_status = CASE WHEN $1 IS NOT NULL AND required_update_version IS NOT NULL AND $1 = required_update_version THEN 'up_to_date' ELSE update_status END,
           updated_at = NOW()
       WHERE id = $8`,
      [app_version || null, os_name || null, os_version || null, ram_gb || null, storage_gb || null, connection_status, Boolean(sync_completed), dev.id]
    );

    await pool.query(
      `INSERT INTO src_device_telemetry (device_id, app_version, os_name, os_version, ram_gb, storage_gb, connection_status, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [dev.id, app_version || dev.app_version, os_name || dev.os_name, os_version || dev.os_version, ram_gb || dev.ram_gb, storage_gb || dev.storage_gb, connection_status, callerIp(req)]
    ).catch(() => {});

    const [latestRel, devMetaRes] = await Promise.all([
      pool.query(
        `SELECT id, version, is_mandatory, release_notes, sha512_checksum, signature_verified, rollout_stage, installer_url
         FROM src_app_releases WHERE is_active = TRUE AND rollout_stage != 'disabled' ORDER BY created_at DESC LIMIT 1`
      ),
      pool.query(
        `SELECT s.name AS store_name, s.store_code, s.address AS store_address, s.city AS store_city, s.state AS store_state, s.pincode AS store_pincode, s.phone AS store_phone,
                c.counter_code, c.counter_name, c.billing_address AS counter_billing_address, c.city AS counter_city, c.state AS counter_state, c.pincode AS counter_pincode, c.phone AS counter_phone
         FROM src_pos_devices d
         LEFT JOIN src_stores s ON s.id = d.store_id
         LEFT JOIN src_pos_counters c ON c.id = d.counter_id
         WHERE d.id = $1 LIMIT 1`,
        [dev.id]
      ),
    ]);
    const meta = devMetaRes.rows[0] || {};

    res.json({
      device_code: dev.device_code,
      status: dev.status,
      store_id: dev.store_id,
      store_name: meta.store_name || null,
      store_code: meta.store_code || null,
      store_address: meta.store_address || null,
      store_city: meta.store_city || null,
      store_state: meta.store_state || null,
      store_pincode: meta.store_pincode || null,
      store_phone: meta.store_phone || null,
      counter_id: dev.counter_id,
      counter_code: meta.counter_code || null,
      counter_name: meta.counter_name || null,
      counter_billing_address: meta.counter_billing_address || null,
      counter_city: meta.counter_city || null,
      counter_state: meta.counter_state || null,
      counter_pincode: meta.counter_pincode || null,
      counter_phone: meta.counter_phone || null,
      force_sync_requested: Boolean(dev.force_sync_requested_at),
      required_update_version: dev.required_update_version,
      force_update: dev.force_update,
      latest_release: latestRel.rows[0] || null,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const listDevicesEnterprise = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { status = 'all', store_id = '', search = '' } = req.query;
    const conds = ['d.business_id = $1'];
    const params = [businessId];
    let idx = 2;

    if (status && status !== 'all') {
      if (status === 'offline') {
        conds.push(`(d.last_seen_at IS NULL OR d.last_seen_at < NOW() - INTERVAL '5 minutes')`);
      } else if (status === 'online') {
        conds.push(`d.last_seen_at >= NOW() - INTERVAL '5 minutes'`);
      } else {
        conds.push(`d.status = $${idx++}`);
        params.push(status);
      }
    }
    if (store_id) {
      conds.push(`d.store_id = $${idx++}`);
      params.push(Number(store_id));
    }
    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(COALESCE(d.device_code,'') ILIKE $${idx} OR d.device_name ILIKE $${idx} OR COALESCE(d.hostname,'') ILIKE $${idx} OR COALESCE(d.os_name,'') ILIKE $${idx})`);
      idx++;
    }

    const r = await pool.query(
      `SELECT d.id, d.device_code, d.installation_id, d.device_fingerprint, d.device_name,
              d.store_id, s.name AS store_name, s.store_code,
              d.counter_id, c.counter_name, c.counter_code,
              d.assigned_employee_id, emp.name AS assigned_employee_name,
              d.branch_id, d.warehouse_id, w.name AS warehouse_name, d.installation_location,
              d.hostname, d.os_name, d.os_version, d.cpu_arch, d.processor_info, d.ram_gb, d.storage_gb,
              d.app_version, d.installed_at, d.first_activated_at, d.approved_at,
              d.status, d.api_key_prefix, d.last_seen_at, d.last_sync_at, d.last_ip,
              d.required_update_version, d.force_update, d.update_status, d.notes, d.created_at,
              (d.last_seen_at >= NOW() - INTERVAL '5 minutes' AND d.status IN ('active','approved')) AS is_online,
              (SELECT COUNT(*)::INT FROM src_erp_sales sa WHERE sa.pos_device_id = d.id) AS total_sales_count,
              (SELECT COALESCE(SUM(sa.total), 0) FROM src_erp_sales sa WHERE sa.pos_device_id = d.id) AS total_sales_revenue
       FROM src_pos_devices d
       LEFT JOIN src_stores s ON s.id = d.store_id
       LEFT JOIN src_pos_counters c ON c.id = d.counter_id
       LEFT JOIN src_users emp ON emp.id = d.assigned_employee_id
       LEFT JOIN src_warehouses w ON w.id = d.warehouse_id
       WHERE ${conds.join(' AND ')}
       ORDER BY CASE WHEN d.status='pending' THEN 0 ELSE 1 END, d.created_at DESC`,
      params
    );

    const allRes = await pool.query(
      `SELECT
         COUNT(*)::INT AS total_devices,
         COUNT(*) FILTER (WHERE status IN ('active','approved'))::INT AS active_devices,
         COUNT(*) FILTER (WHERE status = 'pending')::INT AS pending_devices,
         COUNT(*) FILTER (WHERE status = 'suspended')::INT AS suspended_devices,
         COUNT(*) FILTER (WHERE status = 'revoked')::INT AS revoked_devices,
         COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '5 minutes' AND status IN ('active','approved'))::INT AS online_devices
       FROM src_pos_devices WHERE business_id = $1`,
      [businessId]
    );
    const dlCountRes = await pool.query(`SELECT COUNT(*)::INT AS total_downloads FROM src_app_download_events`);
    const instCountRes = await pool.query(`SELECT COUNT(*)::INT AS total_installations FROM src_device_installations`);
    const verDist = await pool.query(
      `SELECT COALESCE(app_version, '1.0.0') AS version, COUNT(*)::INT AS count FROM src_pos_devices WHERE business_id=$1 GROUP BY 1 ORDER BY count DESC`,
      [businessId]
    );

    res.json({
      devices: r.rows,
      overview: {
        ...allRes.rows[0],
        offline_devices: Math.max(0, Number(allRes.rows[0].active_devices) - Number(allRes.rows[0].online_devices)),
        total_downloads: dlCountRes.rows[0]?.total_downloads || 0,
        total_installations: instCountRes.rows[0]?.total_installations || 0,
        version_distribution: verDist.rows,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getDeviceDetailEnterprise = async (req, res) => {
  try {
    const id = req.params.id;
    const devRes = await pool.query(
      `SELECT d.*, s.name AS store_name, s.address AS store_address, c.counter_name, c.counter_code,
              emp.name AS assigned_employee_name, emp.email AS assigned_employee_email,
              app_u.name AS approved_by_name, w.name AS warehouse_name
       FROM src_pos_devices d
       LEFT JOIN src_stores s ON s.id = d.store_id
       LEFT JOIN src_pos_counters c ON c.id = d.counter_id
       LEFT JOIN src_users emp ON emp.id = d.assigned_employee_id
       LEFT JOIN src_users app_u ON app_u.id = d.approved_by
       LEFT JOIN src_warehouses w ON w.id = d.warehouse_id
       WHERE d.id = $1 LIMIT 1`,
      [id]
    );
    if (!devRes.rows.length) return res.status(404).json({ message: 'Device not found' });
    const device = devRes.rows[0];
    delete device.api_key_hash;

    const [sales, activities, telemetry, invOps, syncs, activations] = await Promise.all([
      pool.query(`SELECT s.id, s.bill_no, s.invoice_number, s.total, s.payment_method, s.created_at, u.name AS cashier_name FROM src_erp_sales s LEFT JOIN src_users u ON u.id=s.cashier_id WHERE s.pos_device_id=$1 ORDER BY s.created_at DESC LIMIT 30`, [id]),
      pool.query(`SELECT e.*, u.name AS actor_name FROM src_pos_audit_events e LEFT JOIN src_users u ON u.id=e.actor_user_id WHERE e.device_id=$1 ORDER BY e.created_at DESC LIMIT 40`, [id]),
      pool.query(`SELECT * FROM src_device_telemetry WHERE device_id=$1 ORDER BY reported_at DESC LIMIT 20`, [id]),
      pool.query(`SELECT * FROM src_pos_audit_events WHERE device_id=$1 AND event_type LIKE 'inventory.%' ORDER BY created_at DESC LIMIT 30`, [id]),
      pool.query(`SELECT * FROM src_pos_sync_queue WHERE device_id=$1 ORDER BY created_at DESC LIMIT 20`, [id]),
      pool.query(`SELECT a.*, u.name AS actor_name FROM src_device_activations a LEFT JOIN src_users u ON u.id=a.actor_user_id WHERE a.device_id=$1 ORDER BY a.created_at DESC LIMIT 20`, [id]),
    ]);

    res.json({
      device,
      sales: sales.rows,
      activities: activities.rows,
      telemetry: telemetry.rows,
      inventory_operations: invOps.rows,
      sync_events: syncs.rows,
      activations: activations.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const adminControlDevice = async (req, res) => {
  const businessId = getBusinessId(req);
  const { id } = req.params;
  const { action } = req.body;
  // Supported actions: approve, reject, activate, suspend, revoke, rename, assign, reset, force_sync, require_update

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const dRes = await client.query('SELECT * FROM src_pos_devices WHERE id=$1 AND business_id=$2 FOR UPDATE', [id, businessId]);
    if (!dRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Device not found' });
    }
    const dev = dRes.rows[0];
    let issuedNewKey = null;
    let updatedDev = dev;

    switch (action) {
      case 'approve':
      case 'activate': {
        const u = await client.query(
          `UPDATE src_pos_devices
           SET status='active', approved_by=$1, approved_at=COALESCE(approved_at, NOW()),
               first_activated_at=COALESCE(first_activated_at, NOW()), rejected_reason=NULL, updated_at=NOW()
           WHERE id=$2 RETURNING *`,
          [req.user.id, id]
        );
        updatedDev = u.rows[0];
        await client.query(`UPDATE src_device_installations SET status='activated' WHERE device_id=$1`, [id]).catch(() => {});
        break;
      }
      case 'reject': {
        const u = await client.query(
          `UPDATE src_pos_devices SET status='rejected', rejected_reason=$1, revoked_by=$2, revoked_at=NOW(), updated_at=NOW() WHERE id=$3 RETURNING *`,
          [req.body.reason || 'Rejected by administrator', req.user.id, id]
        );
        updatedDev = u.rows[0];
        await client.query(`UPDATE src_device_installations SET status='rejected' WHERE device_id=$1`, [id]).catch(() => {});
        break;
      }
      case 'suspend': {
        const u = await client.query(
          `UPDATE src_pos_devices SET status='suspended', notes=COALESCE($1, notes), updated_at=NOW() WHERE id=$2 RETURNING *`,
          [req.body.notes || null, id]
        );
        updatedDev = u.rows[0];
        break;
      }
      case 'revoke': {
        // Invalidates credentials permanently on server by wiping api_key_hash + marking revoked
        const u = await client.query(
          `UPDATE src_pos_devices SET status='revoked', api_key_hash=NULL, revoked_at=NOW(), revoked_by=$1, notes=COALESCE($2, notes), updated_at=NOW() WHERE id=$3 RETURNING *`,
          [req.user.id, req.body.notes || 'Revoked by administrator', id]
        );
        updatedDev = u.rows[0];
        break;
      }
      case 'rename': {
        if (!req.body.device_name) throw Object.assign(new Error('device_name required'), { status: 400 });
        const u = await client.query(`UPDATE src_pos_devices SET device_name=$1, updated_at=NOW() WHERE id=$2 RETURNING *`, [req.body.device_name.trim(), id]);
        updatedDev = u.rows[0];
        break;
      }
      case 'assign': {
        const { store_id = null, counter_id = null, assigned_employee_id = null, branch_id = null, warehouse_id = null, installation_location = null } = req.body;
        if (counter_id) {
          const cCheck = await client.query(`SELECT id, allow_multiple_devices FROM src_pos_counters WHERE id=$1`, [counter_id]);
          if (cCheck.rows.length && !cCheck.rows[0].allow_multiple_devices) {
            const occupied = await client.query(
              `SELECT id, device_code FROM src_pos_devices WHERE counter_id=$1 AND id!=$2 AND status IN ('active','approved','pending') LIMIT 1`,
              [counter_id, id]
            );
            if (occupied.rows.length) {
              throw Object.assign(new Error(`Counter is already assigned to device ${occupied.rows[0].device_code}`), { status: 409 });
            }
          }
        }
        const u = await client.query(
          `UPDATE src_pos_devices
           SET store_id=$1, counter_id=$2, assigned_employee_id=$3, branch_id=COALESCE($4, branch_id),
               warehouse_id=$5, installation_location=COALESCE($6, installation_location), updated_at=NOW()
           WHERE id=$7 RETURNING *`,
          [store_id || null, counter_id || null, assigned_employee_id || null, branch_id || null, warehouse_id || null, installation_location || null, id]
        );
        updatedDev = u.rows[0];
        if (assigned_employee_id) {
          await client.query(`UPDATE src_employee_device_assignments SET is_active=FALSE WHERE device_id=$1`, [id]);
          await client.query(
            `INSERT INTO src_employee_device_assignments (business_id, device_id, store_id, counter_id, employee_id, assigned_by)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [businessId, id, store_id || null, counter_id || null, assigned_employee_id, req.user.id]
          );
        }
        break;
      }
      case 'reset': {
        issuedNewKey = 'src_dev_' + crypto.randomBytes(32).toString('hex');
        const newHash = await bcrypt.hash(issuedNewKey, 12);
        const u = await client.query(
          `UPDATE src_pos_devices SET status='pending', api_key_hash=$1, api_key_prefix=$2, revoked_at=NULL, updated_at=NOW() WHERE id=$3 RETURNING *`,
          [newHash, issuedNewKey.slice(0, 10), id]
        );
        updatedDev = u.rows[0];
        break;
      }
      case 'force_sync': {
        const u = await client.query(`UPDATE src_pos_devices SET force_sync_requested_at=NOW(), updated_at=NOW() WHERE id=$1 RETURNING *`, [id]);
        updatedDev = u.rows[0];
        emitRealtime(businessId, 'device:force_sync', { device_id: Number(id), device_code: dev.device_code });
        break;
      }
      case 'require_update': {
        const ver = req.body.version;
        if (!ver) throw Object.assign(new Error('version is required'), { status: 400 });
        const u = await client.query(
          `UPDATE src_pos_devices SET required_update_version=$1, force_update=$2, update_status='update_required', updated_at=NOW() WHERE id=$3 RETURNING *`,
          [ver, req.body.force_update !== false, id]
        );
        updatedDev = u.rows[0];
        emitRealtime(businessId, 'device:update_required', { device_id: Number(id), version: ver, force_update: req.body.force_update !== false });
        break;
      }
      default:
        throw Object.assign(new Error(`Unsupported device action "${action}"`), { status: 400 });
    }

    await client.query(
      `INSERT INTO src_device_activations (device_id, business_id, actor_user_id, action, notes) VALUES ($1,$2,$3,$4,$5)`,
      [id, businessId, req.user.id, action, req.body.notes || req.body.reason || null]
    );
    await auditPos(client, {
      businessId,
      deviceId: Number(id),
      actorId: req.user.id,
      eventType: `device.${action}`,
      refType: 'device',
      refId: dev.device_code || id,
      detail: `Admin ${req.user.name} executed ${action} on ${dev.device_code || dev.device_name}`,
      ip: callerIp(req),
    });
    await logAudit(client, { adminId: req.user.id, action: `pos_device.${action}`, targetType: 'pos_device', targetId: id, details: dev.device_code });

    await client.query('COMMIT');
    delete updatedDev.api_key_hash;
    res.json({ device: updatedDev, new_device_key: issuedNewKey });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
};

// ═════════════════════════════════════════════════════════════════════════════
// D. MULTI-STORE & MULTI-COUNTER HIERARCHY
// ═════════════════════════════════════════════════════════════════════════════

const listCounters = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const { store_id = '' } = req.query;
    const conds = ['c.business_id = $1'];
    const params = [businessId];
    if (store_id) { conds.push('c.store_id = $2'); params.push(Number(store_id)); }
    const r = await pool.query(
      `SELECT c.*, s.name AS store_name, s.store_code, u.name AS assigned_employee_name,
              (SELECT json_agg(json_build_object('id',d.id,'device_code',d.device_code,'device_name',d.device_name,'status',d.status,'last_seen_at',d.last_seen_at))
               FROM src_pos_devices d WHERE d.counter_id = c.id) AS devices
       FROM src_pos_counters c
       JOIN src_stores s ON s.id = c.store_id
       LEFT JOIN src_users u ON u.id = c.assigned_employee_id
       WHERE ${conds.join(' AND ')}
       ORDER BY s.name ASC, c.counter_code ASC`,
      params
    );
    res.json({ counters: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createCounter = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const {
      store_id, counter_code, counter_name, shared_group = null,
      allow_multiple_devices = false, assigned_employee_id = null,
      billing_address = null, city = null, state = null, pincode = null, phone = null,
    } = req.body;
    if (!store_id || !counter_code || !counter_name) return res.status(400).json({ message: 'store_id, counter_code, and counter_name are required' });
    const r = await pool.query(
      `INSERT INTO src_pos_counters
         (business_id, store_id, counter_code, counter_name, shared_group, allow_multiple_devices, assigned_employee_id, billing_address, city, state, pincode, phone)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        businessId, Number(store_id), counter_code.trim().toUpperCase(), counter_name.trim(), shared_group,
        Boolean(allow_multiple_devices), assigned_employee_id || null,
        billing_address || null, city || null, state || null, pincode || null, phone || null,
      ]
    );
    await logAudit(pool, { adminId: req.user.id, action: 'pos_counter.created', targetType: 'pos_counter', targetId: r.rows[0].id, details: `${counter_code} @ store ${store_id}` });
    res.status(201).json({ counter: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'Counter code already exists in this store' });
    res.status(500).json({ message: err.message });
  }
};

const updateCounter = async (req, res) => {
  try {
    const { id } = req.params;
    const { counter_name, allow_multiple_devices, assigned_employee_id, is_active, billing_address, city, state, pincode, phone } = req.body;
    const r = await pool.query(
      `UPDATE src_pos_counters
       SET counter_name=COALESCE($1, counter_name), allow_multiple_devices=COALESCE($2, allow_multiple_devices),
           assigned_employee_id=$3, is_active=COALESCE($4, is_active),
           billing_address=COALESCE($5, billing_address), city=COALESCE($6, city),
           state=COALESCE($7, state), pincode=COALESCE($8, pincode), phone=COALESCE($9, phone),
           updated_at=NOW()
       WHERE id=$10 RETURNING *`,
      [
        counter_name || null, allow_multiple_devices, assigned_employee_id || null, is_active,
        billing_address !== undefined ? billing_address : null,
        city !== undefined ? city : null,
        state !== undefined ? state : null,
        pincode !== undefined ? pincode : null,
        phone !== undefined ? phone : null,
        id,
      ]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Counter not found' });
    res.json({ counter: r.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ═════════════════════════════════════════════════════════════════════════════
// E. DOWNLOAD, INSTALLATION, ACTIVATION ANALYTICS & APPLICATION RELEASES
// ═════════════════════════════════════════════════════════════════════════════

const GITHUB_REPO = process.env.GITHUB_POS_REPO || 'shriramclothings-blip/shri-ram-clothing-2.0.1';
const RELEASE_DIR = path.join(__dirname, '..', '..', 'desktop-pos', 'release');
let _lastGitHubSyncAt = 0;

function fetchHttpsText(urlStr, extraHeaders = {}, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.get(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        headers: {
          'User-Agent': 'ShriRamClothings-POS-Updater/1.0',
          Accept: 'application/vnd.github+json',
          ...extraHeaders,
        },
        timeout: 10000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, urlStr).toString();
          return resolve(fetchHttpsText(nextUrl, extraHeaders, redirectsLeft - 1));
        }
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) return resolve(data);
          const err = new Error(`HTTP ${res.statusCode} from ${u.hostname}`);
          err.statusCode = res.statusCode;
          reject(err);
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('HTTP timeout')); });
  });
}

function parseLatestYmlSha512(ymlText) {
  const shaMatch = String(ymlText || '').match(/sha512:\s*([A-Za-z0-9+/=]+)/);
  const sizeMatch = String(ymlText || '').match(/size:\s*(\d+)/);
  return {
    sha512: shaMatch ? shaMatch[1].trim() : null,
    size: sizeMatch ? Number(sizeMatch[1]) : 0,
  };
}

function computeFileSha512(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    sha512: crypto.createHash('sha512').update(buf).digest('base64'),
    size: buf.length,
  };
}

function findLocalExeForVersion(version, installerType = 'nsis') {
  if (!fs.existsSync(RELEASE_DIR)) return null;
  const exact = installerType === 'portable'
    ? path.join(RELEASE_DIR, `ShriRamClothings-POS-Portable-${version}-x64.exe`)
    : path.join(RELEASE_DIR, `ShriRamClothings-POS-Setup-${version}-x64.exe`);
  if (fs.existsSync(exact)) return exact;
  return null;
}

async function getNextReleaseNumber() {
  const r = await pool.query('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM src_app_releases');
  return `SRC-REL-${String(r.rows[0]?.next_id || 1).padStart(4, '0')}`;
}

async function syncReleasesWithGitHub({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - _lastGitHubSyncAt < 3 * 60 * 1000) return false;
  _lastGitHubSyncAt = now;

  try {
    const raw = await fetchHttpsText(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`);
    const releases = JSON.parse(raw);
    if (!Array.isArray(releases)) return false;

    for (const gh of releases) {
      if (gh.draft || !Array.isArray(gh.assets)) continue;
      const assets = gh.assets;
      const setupAsset = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name) && !/portable/i.test(a.name));
      const portableAsset = assets.find((a) => /portable.*\.exe$/i.test(a.name));
      const ymlAsset = assets.find((a) => /^latest\.yml$/i.test(a.name));
      if (!setupAsset && !portableAsset) continue;

      const cleanVer = String(gh.tag_name || '').replace(/^(pos-)?v/i, '').trim();
      if (!/^\d+\.\d+\.\d+/.test(cleanVer)) continue;

      let sha512 = null;
      let fileSize = setupAsset?.size || 0;
      if (ymlAsset?.browser_download_url) {
        try {
          const ymlText = await fetchHttpsText(ymlAsset.browser_download_url);
          const parsed = parseLatestYmlSha512(ymlText);
          if (parsed.sha512) sha512 = parsed.sha512;
          if (parsed.size > 0) fileSize = parsed.size;
        } catch {}
      }

      const relNumMatch = String(gh.name || '').match(/(SRC-REL-\d+)/i);
      const releaseNumber = relNumMatch ? relNumMatch[1].toUpperCase() : `SRC-REL-${cleanVer.replace(/\./g, '')}`;

      await pool.query(
        `INSERT INTO src_app_releases
           (business_id, version, release_number, github_tag, platform, channel, installer_url, portable_url, yml_url,
            sha512_checksum, file_size_bytes, release_notes, rollout_percentage, rollout_stage, is_active, created_at, updated_at)
         VALUES (1,$1,$2,$3,'win32','stable',$4,$5,$6,$7,$8,$9,100,'all',TRUE,COALESCE($10::timestamptz, NOW()),NOW())
         ON CONFLICT (version) DO UPDATE SET
           release_number = COALESCE(src_app_releases.release_number, EXCLUDED.release_number),
           github_tag = COALESCE(EXCLUDED.github_tag, src_app_releases.github_tag),
           installer_url = COALESCE(EXCLUDED.installer_url, src_app_releases.installer_url),
           portable_url = COALESCE(EXCLUDED.portable_url, src_app_releases.portable_url),
           yml_url = COALESCE(EXCLUDED.yml_url, src_app_releases.yml_url),
           sha512_checksum = COALESCE(EXCLUDED.sha512_checksum, src_app_releases.sha512_checksum),
           file_size_bytes = CASE WHEN EXCLUDED.file_size_bytes > 0 THEN EXCLUDED.file_size_bytes ELSE src_app_releases.file_size_bytes END,
           updated_at = NOW()`,
        [
          cleanVer,
          releaseNumber,
          gh.tag_name,
          setupAsset?.browser_download_url || null,
          portableAsset?.browser_download_url || null,
          ymlAsset?.browser_download_url || null,
          sha512,
          Number(fileSize || 0),
          gh.body || gh.name || `Shri Ram Clothings POS v${cleanVer}`,
          gh.published_at || gh.created_at || null,
        ]
      ).catch(() => {});
    }
    return true;
  } catch (err) {
    return false;
  }
}

async function queryLatestActiveRelease() {
  const r = await pool.query(
    `SELECT * FROM src_app_releases
     WHERE is_active = TRUE AND rollout_stage != 'disabled'
     ORDER BY STRING_TO_ARRAY(REGEXP_REPLACE(COALESCE(version, '0.0.0'), '[^0-9.]', '', 'g'), '.')::int[] DESC NULLS LAST, id DESC
     LIMIT 1`
  );
  return r.rows[0] || null;
}

const getDistributionAnalytics = async (req, res) => {
  try {
    await syncReleasesWithGitHub().catch(() => {});
    const businessId = getBusinessId(req);
    const [dlAgg, instAgg, actAgg, devAgg, dlEvents, instEvents, releases, updateLogs] = await Promise.all([
      pool.query(`SELECT COUNT(*)::INT AS total_downloads, COUNT(*) FILTER (WHERE installer_type='nsis')::INT AS nsis_downloads, COUNT(*) FILTER (WHERE installer_type='portable')::INT AS portable_downloads FROM src_app_download_events`),
      pool.query(`SELECT COUNT(*)::INT AS total_installations, COUNT(*) FILTER (WHERE status='activated')::INT AS activated_installs FROM src_device_installations WHERE business_id=$1`, [businessId]),
      pool.query(`SELECT COUNT(*)::INT AS total_activations FROM src_device_activations WHERE business_id=$1 AND action IN ('approve','activate')`, [businessId]),
      pool.query(`SELECT COUNT(*)::INT AS total_devices, COUNT(*) FILTER (WHERE status='active')::INT AS active_devices, COUNT(*) FILTER (WHERE status='pending')::INT AS pending_devices FROM src_pos_devices WHERE business_id=$1`, [businessId]),
      pool.query(`SELECT e.*, r.version AS release_version FROM src_app_download_events e LEFT JOIN src_app_releases r ON r.id=e.release_id ORDER BY e.created_at DESC LIMIT 40`),
      pool.query(`SELECT i.*, d.device_code, d.device_name, s.name AS store_name, c.counter_name FROM src_device_installations i LEFT JOIN src_pos_devices d ON d.id=i.device_id LEFT JOIN src_stores s ON s.id=d.store_id LEFT JOIN src_pos_counters c ON c.id=d.counter_id WHERE i.business_id=$1 ORDER BY i.registered_at DESC LIMIT 40`, [businessId]),
      pool.query(`SELECT * FROM src_app_releases ORDER BY STRING_TO_ARRAY(REGEXP_REPLACE(COALESCE(version, '0.0.0'), '[^0-9.]', '', 'g'), '.')::int[] DESC NULLS LAST, id DESC LIMIT 30`),
      pool.query(`SELECT u.*, d.device_code, d.device_name FROM src_app_update_logs u JOIN src_pos_devices d ON d.id=u.device_id ORDER BY u.created_at DESC LIMIT 40`),
    ]);

    res.json({
      summary: {
        total_downloads: dlAgg.rows[0]?.total_downloads || 0,
        nsis_downloads: dlAgg.rows[0]?.nsis_downloads || 0,
        portable_downloads: dlAgg.rows[0]?.portable_downloads || 0,
        total_installations: instAgg.rows[0]?.total_installations || 0,
        activated_devices: devAgg.rows[0]?.active_devices || 0,
        pending_registrations: devAgg.rows[0]?.pending_devices || 0,
        activation_events: actAgg.rows[0]?.total_activations || 0,
      },
      download_events: dlEvents.rows,
      installation_events: instEvents.rows,
      releases: releases.rows,
      update_logs: updateLogs.rows,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const listReleases = async (req, res) => {
  try {
    await syncReleasesWithGitHub({ force: req.query.sync === '1' }).catch(() => {});
    const r = await pool.query(
      `SELECT * FROM src_app_releases
       ORDER BY STRING_TO_ARRAY(REGEXP_REPLACE(COALESCE(version, '0.0.0'), '[^0-9.]', '', 'g'), '.')::int[] DESC NULLS LAST, id DESC
       LIMIT 40`
    );
    res.json({ releases: r.rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const publishRelease = async (req, res) => {
  try {
    const businessId = getBusinessId(req);
    const {
      version, release_number = null, github_tag = null, yml_url = '',
      platform = 'win32', channel = 'stable',
      installer_url = '', portable_url = '', sha512_checksum = '',
      file_size_bytes = 0,
      signature_verified = false, signer_subject = '',
      release_notes = '', is_mandatory = false,
      rollout_percentage = 100, rollout_stage = 'all', min_supported_version = '1.0.0',
    } = req.body;

    if (!version) return res.status(400).json({ message: 'version is required (e.g. 1.1.0)' });
    const relNum = release_number || await getNextReleaseNumber();
    const r = await pool.query(
      `INSERT INTO src_app_releases
         (business_id, version, release_number, github_tag, platform, channel, installer_url, portable_url, yml_url,
          sha512_checksum, file_size_bytes, signature_verified, signer_subject, release_notes, is_mandatory,
          rollout_percentage, rollout_stage, min_supported_version, is_active, published_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,TRUE,$19) RETURNING *`,
      [
        businessId, version.trim(), relNum, github_tag || null, platform, channel,
        installer_url || null, portable_url || null, yml_url || null,
        sha512_checksum || null, Number(file_size_bytes || 0),
        Boolean(signature_verified), signer_subject || null,
        release_notes || null, Boolean(is_mandatory), Number(rollout_percentage ?? 100),
        rollout_stage, min_supported_version, req.user.id,
      ]
    );
    await logAudit(pool, { adminId: req.user.id, action: 'pos_release.published', targetType: 'app_release', targetId: r.rows[0].id, details: `v${version} (${relNum}, ${rollout_stage})` });
    res.status(201).json({ release: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'Release version already exists' });
    res.status(500).json({ message: err.message });
  }
};

const ciPublishRelease = async (req, res) => {
  try {
    const {
      version, release_number, github_tag, commit_sha = null,
      installer_url = '', portable_url = '', yml_url = '',
      sha512_checksum = '', file_size_bytes = 0, release_notes = '',
      is_mandatory = false, rollout_stage = 'all',
    } = req.body || {};

    if (!version || !github_tag) {
      return res.status(400).json({ message: 'version and github_tag are required' });
    }

    const secret = process.env.POS_RELEASE_WEBHOOK_SECRET;
    if (secret) {
      const provided = String(req.headers['x-pos-release-secret'] || '');
      if (provided !== secret) {
        return res.status(403).json({ message: 'Invalid release webhook secret' });
      }
    } else {
      // Zero-config security: verify directly against public GitHub Release API on our repository
      try {
        const ghRaw = await fetchHttpsText(`https://api.github.com/repos/${GITHUB_REPO}/releases/tags/${encodeURIComponent(github_tag)}`);
        const ghRel = JSON.parse(ghRaw);
        const assetUrls = (ghRel.assets || []).map((a) => a.browser_download_url);
        if (!ghRel.id || (installer_url && !assetUrls.includes(installer_url))) {
          return res.status(403).json({ message: 'Release asset could not be verified on GitHub Releases' });
        }
      } catch {
        return res.status(403).json({ message: `GitHub tag "${github_tag}" not found on ${GITHUB_REPO}` });
      }
    }

    const cleanVer = String(version).replace(/^(pos-)?v/i, '').trim();
    const relNum = release_number || await getNextReleaseNumber();

    const upRes = await pool.query(
      `INSERT INTO src_app_releases
         (business_id, version, release_number, github_tag, commit_sha, platform, channel,
          installer_url, portable_url, yml_url, sha512_checksum, file_size_bytes,
          release_notes, is_mandatory, rollout_percentage, rollout_stage, is_active, updated_at)
       VALUES (1,$1,$2,$3,$4,'win32','stable',$5,$6,$7,$8,$9,$10,$11,100,$12,TRUE,NOW())
       ON CONFLICT (version) DO UPDATE SET
         release_number = COALESCE(EXCLUDED.release_number, src_app_releases.release_number),
         github_tag = COALESCE(EXCLUDED.github_tag, src_app_releases.github_tag),
         commit_sha = COALESCE(EXCLUDED.commit_sha, src_app_releases.commit_sha),
         installer_url = COALESCE(EXCLUDED.installer_url, src_app_releases.installer_url),
         portable_url = COALESCE(EXCLUDED.portable_url, src_app_releases.portable_url),
         yml_url = COALESCE(EXCLUDED.yml_url, src_app_releases.yml_url),
         sha512_checksum = COALESCE(EXCLUDED.sha512_checksum, src_app_releases.sha512_checksum),
         file_size_bytes = CASE WHEN EXCLUDED.file_size_bytes > 0 THEN EXCLUDED.file_size_bytes ELSE src_app_releases.file_size_bytes END,
         release_notes = COALESCE(NULLIF(EXCLUDED.release_notes, ''), src_app_releases.release_notes),
         is_active = TRUE,
         updated_at = NOW()
       RETURNING *`,
      [
        cleanVer, relNum, github_tag, commit_sha,
        installer_url || null, portable_url || null, yml_url || null,
        sha512_checksum || null, Number(file_size_bytes || 0),
        release_notes || `Automated CI Release ${relNum} (v${cleanVer})`,
        Boolean(is_mandatory), rollout_stage,
      ]
    );

    emitRealtime(1, 'pos:release_published', {
      version: cleanVer,
      release_number: relNum,
      is_mandatory: Boolean(is_mandatory),
    });

    res.status(201).json({ ok: true, release: upRes.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateRelease = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active, is_mandatory, rollout_stage, rollout_percentage, signature_verified } = req.body;
    const r = await pool.query(
      `UPDATE src_app_releases
       SET is_active=COALESCE($1, is_active), is_mandatory=COALESCE($2, is_mandatory),
           rollout_stage=COALESCE($3, rollout_stage), rollout_percentage=COALESCE($4, rollout_percentage),
           signature_verified=COALESCE($5, signature_verified), updated_at=NOW()
       WHERE id=$6 RETURNING *`,
      [is_active, is_mandatory, rollout_stage || null, rollout_percentage ?? null, signature_verified, id]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Release not found' });
    res.json({ release: r.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getLatestReleasePublic = async (req, res) => {
  try {
    await syncReleasesWithGitHub().catch(() => {});
    const rel = await queryLatestActiveRelease();
    if (!rel) return res.json({ release: null });

    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.get('host');
    const origin = host ? `${proto}://${host}` : '';
    const ver = rel.version;
    const setupAvailable = Boolean(rel.installer_url || findLocalExeForVersion(ver, 'nsis'));
    const portableAvailable = Boolean(rel.portable_url || findLocalExeForVersion(ver, 'portable'));

    res.json({
      release: {
        ...rel,
        setup_available: setupAvailable,
        portable_available: portableAvailable,
        setup_download_url: origin
          ? `${origin}/api/pos-releases/download/${rel.id}/ShriRamClothings-POS-Setup-${ver}-x64.exe?type=nsis&source=pos_app`
          : `/api/pos-releases/download/${rel.id}/ShriRamClothings-POS-Setup-${ver}-x64.exe?type=nsis&source=pos_app`,
        portable_download_url: origin
          ? `${origin}/api/pos-releases/download/${rel.id}/ShriRamClothings-POS-Portable-${ver}-x64.exe?type=portable&source=pos_app`
          : `/api/pos-releases/download/${rel.id}/ShriRamClothings-POS-Portable-${ver}-x64.exe?type=portable&source=pos_app`,
        feed_url: origin ? `${origin}/api/pos-releases/feed` : '/api/pos-releases/feed',
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getUpdateFeedYml = async (req, res) => {
  try {
    await syncReleasesWithGitHub().catch(() => {});
    let rel = await queryLatestActiveRelease();

    // Check if local desktop-pos/release/latest.yml matches or exists when no GitHub release is available
    const localYmlPath = path.join(RELEASE_DIR, 'latest.yml');
    if (fs.existsSync(localYmlPath) && (!rel || (!rel.installer_url && !findLocalExeForVersion(rel.version, 'nsis')))) {
      res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
      return res.sendFile(localYmlPath);
    }

    if (!rel) {
      return res.status(404).send('No active release published');
    }

    const setupName = `ShriRamClothings-POS-Setup-${rel.version}-x64.exe`;
    let sha512 = rel.sha512_checksum || null;
    let size = Number(rel.file_size_bytes || 0);

    const localExe = findLocalExeForVersion(rel.version, 'nsis');
    if (localExe && (!sha512 || !size)) {
      const meta = computeFileSha512(localExe);
      sha512 = sha512 || meta.sha512;
      size = size || meta.size;
      pool.query(
        'UPDATE src_app_releases SET sha512_checksum = COALESCE(sha512_checksum, $1), file_size_bytes = CASE WHEN file_size_bytes = 0 THEN $2 ELSE file_size_bytes END WHERE id = $3',
        [sha512, size, rel.id]
      ).catch(() => {});
    }

    if (!sha512 && rel.yml_url) {
      try {
        const ymlText = await fetchHttpsText(rel.yml_url);
        const parsed = parseLatestYmlSha512(ymlText);
        if (parsed.sha512) sha512 = parsed.sha512;
        if (parsed.size > 0) size = parsed.size;
      } catch {}
    }

    if (!sha512 || (!localExe && !rel.installer_url)) {
      return res.status(404).send('Release update metadata not yet ready');
    }

    const releaseDate = new Date(rel.updated_at || rel.created_at || Date.now()).toISOString();
    const yamlBody = [
      `version: ${rel.version}`,
      `files:`,
      `  - url: ${setupName}`,
      `    sha512: ${sha512}`,
      size > 0 ? `    size: ${size}` : null,
      `path: ${setupName}`,
      `sha512: ${sha512}`,
      `releaseDate: '${releaseDate}'`,
      rel.release_notes ? `releaseNotes: ${JSON.stringify(String(rel.release_notes))}` : null,
      '',
    ].filter((l) => l !== null).join('\n');

    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(yamlBody);
  } catch (err) {
    res.status(500).send(err.message);
  }
};

const serveUpdateFeedFile = async (req, res) => {
  try {
    const filename = path.basename(String(req.params.filename || ''));
    if (!filename) return res.status(400).send('Filename required');

    const localCandidate = path.join(RELEASE_DIR, filename);
    if (fs.existsSync(localCandidate) && fs.statSync(localCandidate).isFile()) {
      if (filename.toLowerCase().endsWith('.exe')) {
        res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      }
      return res.sendFile(localCandidate);
    }

    await syncReleasesWithGitHub().catch(() => {});
    const verMatch = filename.match(/(\d+\.\d+\.\d+)/);
    const rel = verMatch
      ? (await pool.query('SELECT * FROM src_app_releases WHERE version=$1 LIMIT 1', [verMatch[1]])).rows[0]
      : await queryLatestActiveRelease();

    if (!rel) return res.status(404).send('Update file not found');

    if (filename.endsWith('.yml') && rel.yml_url) {
      return res.redirect(302, rel.yml_url);
    }
    if (filename.endsWith('.blockmap') && rel.installer_url) {
      return res.redirect(302, `${rel.installer_url}.blockmap`);
    }
    if (/portable/i.test(filename) && rel.portable_url) {
      return res.redirect(302, rel.portable_url);
    }
    if (rel.installer_url) {
      return res.redirect(302, rel.installer_url);
    }

    return res.status(404).send('Update asset unavailable');
  } catch (err) {
    res.status(500).send(err.message);
  }
};

const downloadReleaseTracked = async (req, res) => {
  try {
    await syncReleasesWithGitHub().catch(() => {});
    const { id } = req.params;
    const installerType = req.query.type === 'portable' ? 'portable' : 'nsis';
    const source = String(req.query.source || 'website_admin').slice(0, 60);

    let rel = id === 'latest'
      ? await queryLatestActiveRelease()
      : (await pool.query(`SELECT * FROM src_app_releases WHERE id=$1 LIMIT 1`, [id])).rows[0];

    if (!rel) return res.status(404).json({ message: 'Release not found or disabled' });
    if (!rel.is_active || rel.rollout_stage === 'disabled') {
      return res.status(410).json({ message: 'This software release has been disabled by the administrator.' });
    }

    const downloadId = 'DL-' + crypto.randomUUID();
    await pool.query(
      `INSERT INTO src_app_download_events (download_id, release_id, version, installer_type, download_source, ip_hash, user_agent, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'initiated')`,
      [downloadId, rel.id, rel.version, installerType, source, sha256(callerIp(req) || 'unknown'), String(req.headers['user-agent'] || '').slice(0, 200)]
    );
    await pool.query(`UPDATE src_app_releases SET download_count = download_count + 1 WHERE id=$1`, [rel.id]);

    const exactFilename = installerType === 'portable'
      ? `ShriRamClothings-POS-Portable-${rel.version}-x64.exe`
      : `ShriRamClothings-POS-Setup-${rel.version}-x64.exe`;

    // 1. Direct local binary matching exact version
    const localFile = findLocalExeForVersion(rel.version, installerType);
    if (localFile) {
      res.setHeader('X-POS-Download-Id', downloadId);
      res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
      res.setHeader('Content-Disposition', `attachment; filename="${exactFilename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.download(localFile, exactFilename);
    }

    // 2. GitHub / Remote release asset URL (.exe)
    const targetUrl = installerType === 'portable' ? rel.portable_url : rel.installer_url;
    if (targetUrl) {
      res.setHeader('X-POS-Download-Id', downloadId);
      return res.redirect(302, targetUrl);
    }

    // 3. Fallback to any newer/matching built local .exe ONLY if DB release lacked remote URL
    if (fs.existsSync(RELEASE_DIR)) {
      const files = fs.readdirSync(RELEASE_DIR).filter((f) =>
        installerType === 'portable' ? /Portable-.*-x64\.exe$/i.test(f) : /Setup-.*-x64\.exe$/i.test(f)
      );
      if (files.length) {
        const fbFile = path.join(RELEASE_DIR, files[files.length - 1]);
        const fbName = path.basename(fbFile);
        res.setHeader('X-POS-Download-Id', downloadId);
        res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
        res.setHeader('Content-Disposition', `attachment; filename="${fbName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.download(fbFile, fbName);
      }
    }

    // Never return HTTP 200 JSON to a browser .exe download request (prevents saving JSON as broken file)
    return res.status(404).json({
      download_id: downloadId,
      version: rel.version,
      installer_type: installerType,
      message: `No Windows .exe installer attached for v${rel.version}. Push to main to build via GitHub Actions or attach a .exe URL in App Versions.`,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const logDeviceUpdateStatus = async (req, res) => {
  try {
    const dev = req.posDevice;
    if (!dev) return res.status(401).json({ message: 'POS device headers required' });
    const { from_version = dev.app_version, to_version, status = 'installed', error_message = null } = req.body;
    if (!to_version) return res.status(400).json({ message: 'to_version required' });

    await pool.query(
      `INSERT INTO src_app_update_logs (device_id, from_version, to_version, status, error_message) VALUES ($1,$2,$3,$4,$5)`,
      [dev.id, from_version, to_version, status, error_message]
    );
    await pool.query(
      `UPDATE src_pos_devices
       SET app_version = CASE WHEN $1='installed' THEN $2 ELSE app_version END,
           update_status = $1,
           updated_at = NOW()
       WHERE id = $3`,
      [status, to_version, dev.id]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = {
  getFormMetadata,
  listEnterpriseProducts,
  createEnterpriseProduct,
  updatePublishState,
  getInventoryDashboard,
  adjustVariantStockEnterprise,
  createStockTransfer,
  completeStockTransfer,
  createReservation,
  releaseReservation,
  autoRegisterDevice,
  deviceHeartbeat,
  listDevicesEnterprise,
  getDeviceDetailEnterprise,
  adminControlDevice,
  listCounters,
  createCounter,
  updateCounter,
  getDistributionAnalytics,
  listReleases,
  publishRelease,
  ciPublishRelease,
  updateRelease,
  getLatestReleasePublic,
  getUpdateFeedYml,
  serveUpdateFeedFile,
  downloadReleaseTracked,
  logDeviceUpdateStatus,
};

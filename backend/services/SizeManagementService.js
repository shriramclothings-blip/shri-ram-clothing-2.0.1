/**
 * SizeManagementService
 * Enterprise category-aware clothing sizing, automatic size-type detection,
 * variant SKU/barcode & inventory history tracking, ERP stock sync,
 * dynamic measurement size guides (inches/cm), and smart Fit Finder engine.
 */

const { pool } = require('../config/db');

const LETTER_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', 'XXXXL', '4XL'];

function computeEan13(digits12) {
  const d = String(digits12).replace(/\D/g, '').padStart(12, '0').slice(0, 12).split('').map(Number);
  const sum = d.reduce((s, v, i) => s + v * (i % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return d.join('') + check;
}

function generateVariantSku(product, size) {
  const prefix = product?.product_code
    ? String(product.product_code).trim().toUpperCase()
    : `SRC-${String(product?.id || 0).padStart(4, '0')}`;
  const cleanSize = String(size || 'STD').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
  return `${prefix}-${cleanSize || 'STD'}`;
}

function generateVariantBarcode(productId, sizeIndex = 0) {
  const pPart = String(productId || 1).padStart(5, '0').slice(-5);
  const rPart = String(Math.floor(100000 + Math.random() * 899999)).slice(0, 5);
  const sPart = String((sizeIndex % 90) + 10);
  return computeEan13(`89${pPart}${rPart.slice(0, 3)}${sPart}`.slice(0, 12));
}

function sortVariants(variants = []) {
  return [...variants].sort((a, b) => {
    const soDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0);
    if (soDiff !== 0) return soDiff;
    const sa = String(a.size || '').trim().toUpperCase();
    const sb = String(b.size || '').trim().toUpperCase();
    const na = Number(sa);
    const nb = Number(sb);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    const ia = LETTER_ORDER.indexOf(sa);
    const ib = LETTER_ORDER.indexOf(sb);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return sa.localeCompare(sb);
  });
}

function inferGarmentGroup(categorySlug = '', categoryName = '', title = '') {
  const s = `${categorySlug} ${categoryName} ${title}`.toLowerCase();
  if (/(shoe|footwear|sneaker|boot|loafer|sandal|slipper|chappal)/.test(s)) {
    return 'footwear';
  }
  if (/(jean|trouser|chino|cargo|short|jogger|track|pant|pajama|bottom|palazzo|legging|skirt|dhoti)/.test(s)) {
    return 'bottomwear';
  }
  if (/(watch|belt|handbag|wallet|scarf|accessor|free size|one size|cap)/.test(s)) {
    return 'accessory';
  }
  return 'upperwear';
}

function detectSizeConfiguration({ categorySlug = '', categoryName = '', title = '', existingVariants = [] } = {}) {
  const s = `${categorySlug} ${categoryName} ${title}`.toLowerCase();
  const group = inferGarmentGroup(categorySlug, categoryName, title);

  if (group === 'footwear') {
    return {
      size_system: 'footwear',
      garment_group: 'footwear',
      label_prompt: 'Select Shoe Size (UK)',
      suggested_sizes: ['6', '7', '8', '9', '10', '11'],
      all_available_sizes: ['5', '6', '7', '8', '9', '10', '11', '12'],
      suggested_guide_category: 'footwear',
    };
  }

  // If product already has numeric waist variants, respect that signal cleanly
  const hasNumericVariants = existingVariants.length > 0 && existingVariants.every(v => /^\d{2}(\.\d+)?$/.test(String(v.size || '').trim()));
  const hasLetterVariants = existingVariants.length > 0 && existingVariants.some(v => LETTER_ORDER.includes(String(v.size || '').toUpperCase()));

  if (hasNumericVariants || (group === 'bottomwear' && !hasLetterVariants)) {
    const isJeans = s.includes('jean');
    return {
      size_system: 'numerical_waist',
      garment_group: 'bottomwear',
      label_prompt: 'Select Waist Size',
      suggested_sizes: ['28', '30', '32', '34', '36', '38', '40'],
      all_available_sizes: ['26', '28', '30', '32', '34', '36', '38', '40', '42', '44', '46'],
      suggested_guide_category: isJeans ? 'jeans' : 'trousers',
    };
  }

  if (group === 'accessory') {
    return {
      size_system: 'custom',
      garment_group: 'accessory',
      label_prompt: 'Select Size Option',
      suggested_sizes: ['Free Size'],
      all_available_sizes: ['Free Size', 'One Size'],
      suggested_guide_category: null,
    };
  }

  const isShirt = /\bshirts?\b/.test(s) && !/\b(t-shirts?|t shirts?|tees?)\b/.test(s);
  const isKurta = /(kurta|kurti|sherwani|pathani|ethnic)/.test(s);

  return {
    size_system: 'letter',
    garment_group: 'upperwear',
    label_prompt: 'Select Size',
    suggested_sizes: isShirt ? ['S', 'M', 'L', 'XL', 'XXL'] : ['S', 'M', 'L', 'XL', 'XXL'],
    all_available_sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'],
    suggested_guide_category: isKurta ? 'men-kurta-sets' : (isShirt ? 'shirts' : 't-shirts'),
  };
}

function resolveProductSizeSystem(product = {}, variants = []) {
  const explicit = product.size_system;
  if (explicit === 'footwear') return 'footwear';
  const allSingleNumeric = variants.length > 0 && variants.every(v => /^([5-9]|1[0-3])$/.test(String(v.size || '').trim()));
  if (allSingleNumeric) return 'footwear';
  const allNumeric = variants.length > 0 && variants.every(v => /^\d{2}$/.test(String(v.size || '').trim()));
  if (allNumeric) return 'numerical_waist';
  const allCustom = variants.length > 0 && variants.every(v => /free|one|custom/i.test(String(v.size || '')));
  if (allCustom) return 'custom';
  if (explicit && ['letter', 'numerical_waist', 'footwear', 'custom'].includes(explicit)) {
    const hasLetters = variants.some(v => LETTER_ORDER.includes(String(v.size || '').toUpperCase()));
    if (explicit === 'numerical_waist' && hasLetters) return 'letter';
    return explicit;
  }
  return detectSizeConfiguration({
    categorySlug: product.category_slug,
    categoryName: product.category_name,
    title: product.title,
    existingVariants: variants,
  }).size_system;
}

/**
 * Sync one variant row with src_erp_inventory_items when an inventory record exists or SKU/barcode is provided.
 */
async function syncVariantToErpInventory(client, { businessId = 1, product, variant }) {
  if (!variant?.id || !variant?.sku) return;
  try {
    const existing = await client.query(
      `SELECT id, current_stock FROM src_erp_inventory_items WHERE variant_id = $1 OR (business_id = $2 AND sku = $3) LIMIT 1`,
      [variant.id, businessId, variant.sku]
    );
    const salePrice = product.discount_percent > 0
      ? Math.round(Number(product.price || 0) * (1 - Number(product.discount_percent) / 100))
      : Number(product.price || 0);
    const unitPrice = salePrice + Number(variant.extra_price || 0);

    if (existing.rows.length) {
      await client.query(
        `UPDATE src_erp_inventory_items
         SET variant_id = $1, title = $2, sku = $3, barcode = COALESCE($4, barcode),
             variant_size = $5, selling_price = $6, mrp = $7, current_stock = $8,
             unit_weight = COALESCE($9, unit_weight), updated_at = NOW()
         WHERE id = $10`,
        [
          variant.id,
          `${product.title} (${variant.size})`.slice(0, 200),
          variant.sku,
          variant.barcode || null,
          variant.size,
          unitPrice,
          Number(product.price || 0),
          Number(variant.stock || 0),
          variant.weight_grams ? Number(variant.weight_grams) / 1000 : null,
          existing.rows[0].id,
        ]
      );
    } else if (variant.sku && variant.barcode) {
      await client.query(
        `INSERT INTO src_erp_inventory_items
           (business_id, variant_id, title, category, sku, barcode, internal_product_id,
            variant_size, selling_price, mrp, current_stock, reorder_level, unit_weight, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,5,$12,'active',NOW(),NOW())
         ON CONFLICT DO NOTHING`,
        [
          businessId,
          variant.id,
          `${product.title} (${variant.size})`.slice(0, 200),
          product.category_name || null,
          variant.sku,
          variant.barcode,
          product.product_code || String(product.id),
          variant.size,
          unitPrice,
          Number(product.price || 0),
          Number(variant.stock || 0),
          variant.weight_grams ? Number(variant.weight_grams) / 1000 : null,
        ]
      );
    }
  } catch (err) {
    console.warn('[SizeManagementService] ERP sync skipped:', err.message);
  }
}

/**
 * Safely upsert product size variants without breaking existing order/cart variant_id references.
 */
async function syncProductVariants(client, product, variantsInput = [], { actorId = null, reason = 'admin_update', businessId = 1 } = {}) {
  const existingRes = await client.query(`SELECT * FROM src_product_variants WHERE product_id = $1 ORDER BY id ASC`, [product.id]);
  const existingById = new Map(existingRes.rows.map(r => [Number(r.id), r]));
  const existingBySize = new Map(existingRes.rows.map(r => [String(r.size).trim().toUpperCase(), r]));

  const keptIds = new Set();
  const savedVariants = [];

  for (let i = 0; i < variantsInput.length; i++) {
    const raw = variantsInput[i];
    const sizeStr = String(raw.size || '').trim();
    if (!sizeStr) continue;

    const match = (raw.id && existingById.get(Number(raw.id))) || existingBySize.get(sizeStr.toUpperCase()) || null;
    const stockNum = Math.max(0, parseInt(raw.stock ?? 0, 10) || 0);
    const extraPrice = Number(raw.extra_price || 0);
    const weightGrams = raw.weight_grams !== undefined && raw.weight_grams !== '' && raw.weight_grams !== null
      ? Number(raw.weight_grams)
      : null;
    const isAvailable = raw.is_available !== false && raw.is_available !== 'false';
    const measurements = raw.measurements && typeof raw.measurements === 'object' ? raw.measurements : {};
    const sku = (raw.sku && String(raw.sku).trim()) || match?.sku || generateVariantSku(product, sizeStr);
    const barcode = (raw.barcode && String(raw.barcode).trim()) || match?.barcode || generateVariantBarcode(product.id, i + 1);

    let saved;
    if (match) {
      const prevStock = Number(match.stock || 0);
      const u = await client.query(
        `UPDATE src_product_variants
         SET size=$1, stock=$2, extra_price=$3, sku=$4, barcode=$5, weight_grams=$6,
             is_available=$7, sort_order=$8, measurements=$9::jsonb, updated_at=NOW()
         WHERE id=$10 RETURNING *`,
        [sizeStr, stockNum, extraPrice, sku, barcode, weightGrams, isAvailable, i + 1, JSON.stringify(measurements), match.id]
      );
      saved = u.rows[0];
      keptIds.add(saved.id);

      if (prevStock !== stockNum) {
        await client.query(
          `INSERT INTO src_variant_inventory_history
             (variant_id, product_id, size, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'product_edit',$9,$10)`,
          [saved.id, product.id, sizeStr, sku, stockNum - prevStock, prevStock, stockNum, reason, String(product.id), actorId]
        );
      }
    } else {
      const ins = await client.query(
        `INSERT INTO src_product_variants
           (product_id, size, stock, extra_price, sku, barcode, weight_grams, is_available, sort_order, measurements, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,NOW()) RETURNING *`,
        [product.id, sizeStr, stockNum, extraPrice, sku, barcode, weightGrams, isAvailable, i + 1, JSON.stringify(measurements)]
      );
      saved = ins.rows[0];
      keptIds.add(saved.id);

      if (stockNum > 0) {
        await client.query(
          `INSERT INTO src_variant_inventory_history
             (variant_id, product_id, size, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
           VALUES ($1,$2,$3,$4,$5,0,$6,'initial_stock','product_edit',$7,$8)`,
          [saved.id, product.id, sizeStr, sku, stockNum, stockNum, String(product.id), actorId]
        );
      }
    }

    await syncVariantToErpInventory(client, { businessId, product, variant: saved });
    savedVariants.push(saved);
  }

  // Handle removed variants safely: preserve if referenced by orders, otherwise remove
  for (const oldVar of existingRes.rows) {
    if (keptIds.has(oldVar.id)) continue;
    const ordRef = await client.query(`SELECT 1 FROM src_order_items WHERE variant_id = $1 LIMIT 1`, [oldVar.id]);
    if (ordRef.rows.length) {
      await client.query(`UPDATE src_product_variants SET is_available = FALSE, stock = 0, updated_at = NOW() WHERE id = $1`, [oldVar.id]);
    } else {
      await client.query(`DELETE FROM src_product_variants WHERE id = $1`, [oldVar.id]);
    }
  }

  return sortVariants(savedVariants);
}

/**
 * Atomic variant stock decrement / restoration with history + ERP sync.
 */
async function adjustVariantStock(client, { variantId, delta, reason = 'order_sale', referenceType = 'order', referenceId = null, actorId = null }) {
  if (!variantId || !delta) return null;
  const vRes = await client.query(`SELECT * FROM src_product_variants WHERE id = $1 LIMIT 1`, [variantId]);
  if (!vRes.rows.length) return null;
  const current = vRes.rows[0];
  const prevStock = Number(current.stock || 0);
  const nextStock = Math.max(0, prevStock + Number(delta));

  await client.query(`UPDATE src_product_variants SET stock = $1, updated_at = NOW() WHERE id = $2`, [nextStock, variantId]);
  await client.query(
    `INSERT INTO src_variant_inventory_history
       (variant_id, product_id, size, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [variantId, current.product_id, current.size, current.sku || null, Number(delta), prevStock, nextStock, reason, referenceType, referenceId ? String(referenceId) : null, actorId]
  ).catch(() => {});

  // Keep linked ERP inventory in sync
  await client.query(
    `UPDATE src_erp_inventory_items SET current_stock = $1, updated_at = NOW() WHERE variant_id = $2`,
    [nextStock, variantId]
  ).catch(() => {});

  return { variant_id: variantId, stock_before: prevStock, stock_after: nextStock };
}

async function getEffectiveSizeGuide(product = {}, variants = []) {
  // 1. Custom size guide stored on product itself
  if (product.custom_size_guide && Array.isArray(product.custom_size_guide.rows) && product.custom_size_guide.rows.length) {
    return { source: 'product_custom', ...product.custom_size_guide };
  }

  // 2. Explicit size_guide_id on product
  let guide = null;
  if (product.size_guide_id) {
    const r = await pool.query(`SELECT * FROM src_size_guides WHERE id = $1 LIMIT 1`, [product.size_guide_id]);
    guide = r.rows[0] || null;
  }

  // 3. Auto-match size guide based on effective size system & category
  const sizeSys = resolveProductSizeSystem(product, variants);
  const detected = detectSizeConfiguration({
    categorySlug: product.category_slug,
    categoryName: product.category_name,
    title: product.title,
    existingVariants: variants,
  });

  if (!guide) {
    if (detected.suggested_guide_category) {
      const r = await pool.query(
        `SELECT * FROM src_size_guides WHERE is_active = TRUE AND (category_slug = $1 OR size_system = $2) ORDER BY (category_slug = $1) DESC, id ASC LIMIT 1`,
        [detected.suggested_guide_category, sizeSys]
      );
      guide = r.rows[0] || null;
    }
    if (!guide) {
      const r = await pool.query(`SELECT * FROM src_size_guides WHERE is_active = TRUE AND size_system = $1 ORDER BY id ASC LIMIT 1`, [sizeSys]);
      guide = r.rows[0] || null;
    }
  }

  // Merge variant-specific custom measurements if admin entered them
  const variantHasMeasurements = variants.some(v => v.measurements && Object.keys(v.measurements).some(k => Number(v.measurements[k]) > 0));
  if (variantHasMeasurements) {
    const baseCols = guide?.columns || (sizeSys === 'numerical_waist'
      ? [{ key: 'waist', label: 'Waist' }, { key: 'hip', label: 'Hip' }, { key: 'inseam', label: 'Inseam' }]
      : [{ key: 'chest', label: 'Chest' }, { key: 'shoulder', label: 'Shoulder' }, { key: 'length', label: 'Body Length' }]);

    const rows = sortVariants(variants).map(v => {
      const baseRow = (guide?.rows || []).find(r => String(r.size).toUpperCase() === String(v.size).toUpperCase()) || {};
      return {
        ...baseRow,
        ...(v.measurements || {}),
        size: v.size,
      };
    });

    return {
      id: guide?.id || null,
      name: `${product.title} — Garment Spec`,
      garment_group: guide?.garment_group || detected.garment_group,
      size_system: sizeSys,
      columns: baseCols,
      rows,
      fit_note: guide?.fit_note || 'Actual garment measurements for this product.',
      source: 'variant_measurements',
    };
  }

  return guide ? { ...guide, source: 'template_guide' } : null;
}

/**
 * Estimate customer size from body metrics + garment measurements + fit preference.
 */
function recommendSize({ product = {}, variants = [], sizeGuide = null, input = {} }) {
  const unit = String(input.unit || 'in').toLowerCase();
  const toIn = (val) => {
    const n = Number(val);
    if (!n || Number.isNaN(n) || n <= 0) return null;
    return unit === 'cm' ? n / 2.54 : n;
  };

  const sizeSys = resolveProductSizeSystem(product, variants);
  const group = sizeGuide?.garment_group || inferGarmentGroup(product.category_slug, product.category_name, product.title);
  const fitPref = input.fit_preference || 'Regular Fit';

  let chestIn = toIn(input.chest);
  let waistIn = toIn(input.waist);
  let hipIn = toIn(input.hip);

  const heightCm = Number(input.height_cm || 0);
  const weightKg = Number(input.weight_kg || 0);

  // Estimate body chest/waist from height + weight when explicit tape measurement wasn't entered
  if (!chestIn && weightKg > 0) {
    const hM = heightCm > 0 ? heightCm / 100 : 1.72;
    const bmiFactor = weightKg / (hM * hM);
    chestIn = Math.max(33, Math.min(50, 31 + weightKg * 0.135 + (bmiFactor - 22) * 0.28));
  }
  if (!waistIn && weightKg > 0) {
    const hM = heightCm > 0 ? heightCm / 100 : 1.72;
    const bmiFactor = weightKg / (hM * hM);
    waistIn = Math.max(26, Math.min(46, 25 + weightKg * 0.115 + (bmiFactor - 22) * 0.35));
  }

  const rows = sizeGuide?.rows || [];
  const availableSizes = sortVariants(variants)
    .filter(v => v.is_available !== false && Number(v.stock) > 0)
    .map(v => String(v.size));
  const allVariantSizes = sortVariants(variants).map(v => String(v.size));
  const candidateSizes = allVariantSizes.length ? allVariantSizes : rows.map(r => String(r.size));

  if (!candidateSizes.length) {
    return {
      recommended_size: null,
      in_stock: false,
      is_available_now: false,
      reason: 'No sizes configured for this product.',
      explanation: 'No sizes configured for this product.',
      disclaimer: 'This recommendation is only an estimate. Please verify with product size specifications.',
    };
  }

  // Fit ease adjustments (inches between body measurement and garment spec)
  const upperEase = { 'Slim Fit': 1.5, 'Regular Fit': 3.0, 'Relaxed Fit': 4.5, 'Oversized Fit': 6.0 }[fitPref] ?? 3.0;
  const lowerEase = { 'Slim Fit': 0.25, 'Regular Fit': 0.75, 'Relaxed Fit': 1.75, 'Oversized Fit': 2.75 }[fitPref] ?? 0.75;

  let bestSize = candidateSizes[0];
  let bestDiff = Infinity;

  if (sizeSys === 'numerical_waist' || group === 'bottomwear') {
    const targetWaist = (waistIn || 32) + lowerEase;
    for (const sz of candidateSizes) {
      const row = rows.find(r => String(r.size).toUpperCase() === sz.toUpperCase());
      const garmentWaist = Number(row?.waist) || Number(sz) || 32;
      const hipScore = hipIn && row?.hip ? Math.abs(Number(row.hip) - (hipIn + lowerEase + 3)) * 0.4 : 0;
      // Slightly prefer sizing up over too-tight waist
      const delta = garmentWaist >= targetWaist ? (garmentWaist - targetWaist) : (targetWaist - garmentWaist) * 1.45;
      const totalDiff = delta + hipScore;
      if (totalDiff < bestDiff) {
        bestDiff = totalDiff;
        bestSize = sz;
      }
    }
  } else {
    const targetGarmentChest = (chestIn || 39) + upperEase;
    for (const sz of candidateSizes) {
      const row = rows.find(r => String(r.size).toUpperCase() === sz.toUpperCase());
      const fallbackIdx = LETTER_ORDER.indexOf(sz.toUpperCase());
      const garmentChest = Number(row?.chest) || (fallbackIdx >= 0 ? 36 + fallbackIdx * 2 : 40);
      const delta = garmentChest >= targetGarmentChest
        ? (garmentChest - targetGarmentChest)
        : (targetGarmentChest - garmentChest) * 1.4;
      if (delta < bestDiff) {
        bestDiff = delta;
        bestSize = sz;
      }
    }
  }

  const isInStock = availableSizes.includes(bestSize);
  const nearestInStock = isInStock
    ? bestSize
    : (availableSizes.find(s => candidateSizes.indexOf(s) >= candidateSizes.indexOf(bestSize)) || availableSizes[0] || null);

  const metricDesc = group === 'bottomwear'
    ? (waistIn ? `estimated waist ~${waistIn.toFixed(1)}"` : 'default fit metrics')
    : (chestIn ? `estimated chest ~${chestIn.toFixed(1)}"` : 'default fit metrics');

  const reasonMsg = `Matched ${metricDesc} with ${fitPref} allowance against garment specs.`;
  return {
    recommended_size: bestSize,
    in_stock: isInStock,
    is_available_now: isInStock,
    nearest_available_size: nearestInStock,
    fit_preference: fitPref,
    size_system: sizeSys,
    reason: reasonMsg,
    explanation: reasonMsg,
    disclaimer: 'This is an approximate estimate based on provided metrics and fit preference. Please compare with the product Size Chart above before purchasing.',
  };
}

module.exports = {
  LETTER_ORDER,
  computeEan13,
  generateVariantSku,
  generateVariantBarcode,
  sortVariants,
  inferGarmentGroup,
  detectSizeConfiguration,
  resolveProductSizeSystem,
  syncProductVariants,
  adjustVariantStock,
  getEffectiveSizeGuide,
  recommendSize,
};

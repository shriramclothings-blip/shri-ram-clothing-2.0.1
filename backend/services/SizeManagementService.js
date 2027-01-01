/**
 * SizeManagementService
 * Enterprise category-aware clothing sizing, automatic size-type detection,
 * variant SKU/barcode & inventory history tracking, ERP stock sync,
 * dynamic measurement size guides (inches/cm), and smart Fit Finder engine.
 */

const { pool } = require('../config/db');
const { COLOUR_PALETTE, normalizeColourEntry } = require('./ColourCompatibilityService');

const LETTER_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', 'XXXXL', '4XL'];

function computeEan13(digits12) {
  const d = String(digits12).replace(/\D/g, '').padStart(12, '0').slice(0, 12).split('').map(Number);
  const sum = d.reduce((s, v, i) => s + v * (i % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return d.join('') + check;
}

function normalizeColorToken(colorName = '') {
  const clean = String(colorName || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (!clean) return '';
  const map = {
    BLACK: 'BLK', WHITE: 'WHT', OFFWHITE: 'OFW', NAVYBLUE: 'NVY', NAVY: 'NVY',
    SKYBLUE: 'SKY', ROYALBLUE: 'RYL', BLUE: 'BLU', MAROON: 'MRN', OLIVEGREEN: 'OLV',
    OLIVE: 'OLV', FORESTGREEN: 'FGR', GREEN: 'GRN', CHARCOAL: 'CHR', GREY: 'GRY',
    GRAY: 'GRY', BEIGE: 'BGE', CREAM: 'CRM', KHAKI: 'KHK', BROWN: 'BRN', RED: 'RED',
    MUSTARD: 'MST', YELLOW: 'YLW', PINK: 'PNK', LAVENDER: 'LAV', TAN: 'TAN',
  };
  return map[clean] || clean.slice(0, 4);
}

function generateVariantSku(product, size, color = '') {
  const prefix = product?.product_code
    ? String(product.product_code).trim().toUpperCase()
    : `SRC-${String(product?.id || 0).padStart(4, '0')}`;
  const cleanColor = normalizeColorToken(color);
  const cleanSize = String(size || 'STD').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
  return cleanColor ? `${prefix}-${cleanColor}-${cleanSize || 'STD'}` : `${prefix}-${cleanSize || 'STD'}`;
}

function generateVariantBarcode(productId, sizeIndex = 0) {
  const pPart = String(productId || 1).padStart(5, '0').slice(-5);
  const rPart = String(Math.floor(100000 + Math.random() * 899999)).slice(0, 5);
  const sPart = String((sizeIndex % 90) + 10);
  return computeEan13(`89${pPart}${rPart.slice(0, 3)}${sPart}`.slice(0, 12));
}

async function generateUniqueVariantBarcode(client, productId, seedIndex = 0) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = generateVariantBarcode(productId, seedIndex + attempt * 7);
    const exists = await client.query(
      `SELECT 1 FROM (
         SELECT barcode FROM src_product_variants WHERE barcode = $1
         UNION ALL
         SELECT barcode FROM src_erp_inventory_items WHERE barcode = $1
       ) t LIMIT 1`,
      [candidate]
    ).catch(() => ({ rows: [] }));
    if (!exists.rows.length) return candidate;
  }
  return computeEan13(`89${String(Date.now()).slice(-10)}`);
}

async function generateUniqueVariantSku(client, product, size, color = '', excludeVariantId = null) {
  const base = generateVariantSku(product, size, color);
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const res = await client.query(
      `SELECT id FROM src_product_variants WHERE UPPER(sku) = UPPER($1) AND ($2::int IS NULL OR id != $2) LIMIT 1`,
      [candidate, excludeVariantId || null]
    ).catch(() => ({ rows: [] }));
    if (!res.rows.length) return candidate;
  }
  return `${base}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function resolveVariantPricing(product = {}, variant = null) {
  const prodMrp = Number(product.mrp || product.price || 0);
  const prodDisc = Number(product.discount_percent || 0);
  const prodSelling = prodDisc > 0 ? Math.round(Number(product.price || prodMrp) * (1 - prodDisc / 100)) : Number(product.price || prodMrp);

  if (!variant) {
    return {
      mrp: prodMrp,
      selling_price: prodSelling,
      discount_percent: prodDisc,
    };
  }

  const hasExplicitSell = variant.selling_price !== null && variant.selling_price !== undefined && Number(variant.selling_price) > 0;
  const hasExplicitMrp = variant.mrp !== null && variant.mrp !== undefined && Number(variant.mrp) > 0;
  const hasExplicitDisc = variant.discount_percent !== null && variant.discount_percent !== undefined;

  const mrp = hasExplicitMrp ? Number(variant.mrp) : prodMrp;
  const variantSellStaleAtMrp =
    hasExplicitSell &&
    !hasExplicitDisc &&
    prodDisc > 0 &&
    Math.abs(Number(variant.selling_price) - mrp) < 0.01;
  let selling = (hasExplicitSell && !variantSellStaleAtMrp)
    ? Number(variant.selling_price)
    : ((hasExplicitDisc && Number(variant.discount_percent) > 0
        ? Math.round(mrp * (1 - Number(variant.discount_percent) / 100))
        : (prodDisc > 0 ? Math.round(mrp * (1 - prodDisc / 100)) : mrp)) + Math.round(Number(variant.extra_price || 0)));

  if ((!hasExplicitSell || variantSellStaleAtMrp) && !hasExplicitMrp && Number(variant.extra_price || 0) !== 0) {
    selling = prodSelling + Math.round(Number(variant.extra_price || 0));
  }

  const discPct = hasExplicitDisc
    ? Number(variant.discount_percent)
    : (mrp > selling && mrp > 0 ? Math.round(((mrp - selling) / mrp) * 100) : prodDisc);

  return {
    mrp: Math.max(selling, mrp),
    selling_price: Math.max(0, selling),
    discount_percent: Math.max(0, discPct),
  };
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
async function syncVariantToErpInventory(client, { businessId = 1, product, variant, colorImageUrl = null }) {
  if (!variant?.id || !variant?.sku) return;
  try {
    const existing = await client.query(
      `SELECT id, current_stock, barcode FROM src_erp_inventory_items WHERE variant_id = $1 OR (business_id = $2 AND sku = $3) LIMIT 1`,
      [variant.id, businessId, variant.sku]
    );
    const pricing = resolveVariantPricing(product, variant);
    const unitPrice = pricing.selling_price;
    const labelParts = [variant.color, variant.size].filter(Boolean).join(' / ');
    const itemTitle = labelParts ? `${product.title} (${labelParts})` : product.title;

    if (existing.rows.length) {
      await client.query(
        `UPDATE src_erp_inventory_items
         SET variant_id = $1, title = $2, sku = $3, barcode = COALESCE(NULLIF($4,''), barcode),
             variant_size = $5, variant_color = COALESCE(NULLIF($6,''), variant_color),
             selling_price = $7, mrp = $8, current_stock = $9,
             unit_weight = COALESCE($10, unit_weight),
             image_url = COALESCE(NULLIF($11,''), image_url),
             product_code = COALESCE($12, product_code),
             updated_at = NOW()
         WHERE id = $13`,
        [
          variant.id,
          itemTitle.slice(0, 200),
          variant.sku,
          variant.barcode || null,
          variant.size,
          variant.color || product.primary_colour || null,
          unitPrice,
          pricing.mrp,
          Number(variant.stock || 0),
          variant.weight_grams ? Number(variant.weight_grams) / 1000 : null,
          colorImageUrl || null,
          product.product_code || null,
          existing.rows[0].id,
        ]
      );
    } else if (variant.sku && variant.barcode) {
      await client.query(
        `INSERT INTO src_erp_inventory_items
           (business_id, variant_id, title, category, sku, barcode, internal_product_id, product_code,
            variant_size, variant_color, selling_price, mrp, current_stock, reorder_level, unit_weight, image_url, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,5,$14,$15,'active',NOW(),NOW())
         ON CONFLICT DO NOTHING`,
        [
          businessId,
          variant.id,
          itemTitle.slice(0, 200),
          product.category_name || null,
          variant.sku,
          variant.barcode,
          String(product.id),
          product.product_code || null,
          variant.size,
          variant.color || product.primary_colour || null,
          unitPrice,
          pricing.mrp,
          Number(variant.stock || 0),
          variant.weight_grams ? Number(variant.weight_grams) / 1000 : null,
          colorImageUrl || null,
        ]
      );
    }
  } catch (err) {
    console.warn('[SizeManagementService] ERP sync skipped:', err.message);
  }
}

/**
 * Normalize & persist product colours in src_product_colours and update src_products.available_colours.
 */
async function syncProductColours(client, product, coloursInput = [], variantsInput = [], { explicitClear = false } = {}) {
  const existingColoursRes = await client.query(
    `SELECT * FROM src_product_colours WHERE product_id = $1 ORDER BY sort_order ASC, id ASC`,
    [product.id]
  );
  const existingByName = new Map(
    existingColoursRes.rows.map(c => [String(c.color_name || '').trim().toLowerCase(), c])
  );

  // Merge explicitly declared colours + any colours appearing inside variantsInput
  const mergedMap = new Map();
  const addEntry = (raw, idx) => {
    const name = String(raw?.color_name || raw?.name || raw?.color || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (mergedMap.has(key)) return;
    const norm = normalizeColourEntry(name, raw?.color_hex || raw?.hex);
    mergedMap.set(key, {
      id: raw?.id ? Number(raw.id) : existingByName.get(key)?.id || null,
      color_name: name,
      color_hex: String(raw?.color_hex || raw?.hex || norm.hex || '#18181B').trim(),
      colour_family: raw?.colour_family || raw?.color_family || norm.family || 'Neutral',
      sort_order: raw?.sort_order !== undefined ? Number(raw.sort_order) : idx,
      is_available: raw?.is_available !== false && raw?.is_available !== 'false',
      is_default: Boolean(raw?.is_default),
    });
  };

  (Array.isArray(coloursInput) ? coloursInput : []).forEach((c, idx) => addEntry(c, idx));
  (Array.isArray(variantsInput) ? variantsInput : []).forEach((v, idx) => {
    if (v?.color || v?.color_name) {
      addEntry({ color_name: v.color || v.color_name, color_hex: v.color_hex }, idx + 100);
    }
  });

  if (!mergedMap.size) {
    if (explicitClear) {
      await client.query(`UPDATE src_product_images SET color_id = NULL, color_name = NULL WHERE product_id = $1`, [product.id]);
      await client.query(`UPDATE src_product_variants SET color_id = NULL WHERE product_id = $1`, [product.id]);
      await client.query(`DELETE FROM src_product_colours WHERE product_id = $1`, [product.id]);
      await client.query(`UPDATE src_products SET available_colours = '[]'::jsonb WHERE id = $1`, [product.id]);
      return [];
    }
    return existingColoursRes.rows;
  }

  // Ensure exactly one default colour if none marked
  const entriesArr = Array.from(mergedMap.values());
  if (!entriesArr.some(e => e.is_default)) {
    entriesArr[0].is_default = true;
  }

  const keptIds = new Set();
  const savedColours = [];
  let sortIdx = 0;

  for (const entry of entriesArr) {
    sortIdx += 1;
    let saved;
    const existing = entry.id
      ? existingColoursRes.rows.find(r => Number(r.id) === entry.id)
      : existingByName.get(entry.color_name.toLowerCase());

    if (existing) {
      const u = await client.query(
        `UPDATE src_product_colours
         SET color_name=$1, color_hex=$2, colour_family=$3, sort_order=$4, is_available=$5, is_default=$6, updated_at=NOW()
         WHERE id=$7 RETURNING *`,
        [entry.color_name, entry.color_hex, entry.colour_family, sortIdx, entry.is_available, entry.is_default, existing.id]
      );
      saved = u.rows[0];
    } else {
      const ins = await client.query(
        `INSERT INTO src_product_colours (product_id, color_name, color_hex, colour_family, sort_order, is_available, is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [product.id, entry.color_name, entry.color_hex, entry.colour_family, sortIdx, entry.is_available, entry.is_default]
      );
      saved = ins.rows[0];
    }
    keptIds.add(saved.id);
    savedColours.push(saved);
  }

  // Remove orphaned colours when colour list is explicitly managed
  if (explicitClear || (Array.isArray(coloursInput) && coloursInput.length > 0)) {
    for (const oldCol of existingColoursRes.rows) {
      if (keptIds.has(oldCol.id)) continue;
      await client.query(`UPDATE src_product_images SET color_id = NULL, color_name = NULL WHERE product_id = $1 AND color_id = $2`, [product.id, oldCol.id]);
      await client.query(`UPDATE src_product_variants SET color_id = NULL WHERE product_id = $1 AND color_id = $2`, [product.id, oldCol.id]);
      await client.query(`DELETE FROM src_product_colours WHERE id = $1`, [oldCol.id]);
    }
  }

  // Sync src_products.available_colours & primary_colour
  const defCol = savedColours.find(c => c.is_default) || savedColours[0];
  const availPayload = savedColours
    .filter(c => c.is_available !== false)
    .map(c => ({ name: c.color_name, hex: c.color_hex, family: c.colour_family, is_default: Boolean(c.is_default) }));
  if (availPayload.length && defCol) {
    await client.query(
      `UPDATE src_products
       SET available_colours = $1::jsonb,
           primary_colour = COALESCE(NULLIF($2,''), primary_colour),
           hex_colour = COALESCE(NULLIF($3,''), hex_colour)
       WHERE id = $4`,
      [JSON.stringify(availPayload), defCol.color_name, defCol.color_hex, product.id]
    );
  }

  return savedColours;
}

/**
 * Check if a barcode or SKU conflicts with another variant/ERP item.
 */
async function checkVariantCodeConflicts(client, { barcode = null, sku = null, excludeVariantId = null }) {
  const conflicts = [];
  if (barcode && String(barcode).trim()) {
    const cleanBc = String(barcode).trim();
    const res = await client.query(
      `SELECT v.id AS variant_id, v.product_id, v.size, v.color, v.sku, v.barcode, p.title AS product_title, p.product_code
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE p.deleted_at IS NULL AND v.barcode = $1 AND ($2::int IS NULL OR v.id != $2)
       LIMIT 5`,
      [cleanBc, excludeVariantId || null]
    );
    if (res.rows.length) {
      conflicts.push({ type: 'barcode', code: cleanBc, matches: res.rows });
    }
  }
  if (sku && String(sku).trim()) {
    const cleanSku = String(sku).trim();
    const res = await client.query(
      `SELECT v.id AS variant_id, v.product_id, v.size, v.color, v.sku, v.barcode, p.title AS product_title, p.product_code
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE p.deleted_at IS NULL AND UPPER(v.sku) = UPPER($1) AND ($2::int IS NULL OR v.id != $2)
       LIMIT 5`,
      [cleanSku, excludeVariantId || null]
    );
    if (res.rows.length) {
      conflicts.push({ type: 'sku', code: cleanSku, matches: res.rows });
    }
  }
  return conflicts;
}

/**
 * Safely upsert product colour-size variants without breaking existing order/cart variant_id references
 * and strictly preserving existing barcodes.
 */
async function syncProductVariants(client, product, variantsInput = [], { actorId = null, reason = 'admin_update', businessId = 1, colours = null } = {}) {
  const colourRows = colours || await syncProductColours(client, product, [], variantsInput);
  const colourByName = new Map(colourRows.map(c => [String(c.color_name || '').trim().toLowerCase(), c]));

  // Map colour -> primary image for ERP sync
  const imgRes = await client.query(
    `SELECT color_id, color_name, image_url FROM src_product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order ASC`,
    [product.id]
  );
  const getColorImg = (cId, cName) => {
    const cleanName = String(cName || '').trim().toLowerCase();
    const match = imgRes.rows.find(img =>
      (cId && Number(img.color_id) === Number(cId)) ||
      (cleanName && img.color_name && img.color_name.trim().toLowerCase() === cleanName)
    );
    return match?.image_url || imgRes.rows[0]?.image_url || null;
  };

  const existingRes = await client.query(`SELECT * FROM src_product_variants WHERE product_id = $1 ORDER BY id ASC`, [product.id]);
  const existingById = new Map(existingRes.rows.map(r => [Number(r.id), r]));
  const existingByColorSize = new Map();
  const existingUncolouredBySize = new Map();
  for (const r of existingRes.rows) {
    const ck = String(r.color || '').trim().toLowerCase();
    const sk = String(r.size || '').trim().toUpperCase();
    const lk = String(r.variant_label || '').trim().toLowerCase();
    existingByColorSize.set(`${ck}::${sk}::${lk}`, r);
    if (!ck && !lk) existingUncolouredBySize.set(sk, r);
  }

  // Deduplicate incoming variants on (color, size, variant_label, sorted attribute_values)
  // so retail products (e.g. Skincare 30ml vs 50ml, Pack of 2 vs 4) never collapse!
  const dedupedMap = new Map();
  for (const raw of (Array.isArray(variantsInput) ? variantsInput : [])) {
    const rawSz = String(raw?.size || '').trim();
    const attrVals = raw?.attribute_values && typeof raw.attribute_values === 'object' ? raw.attribute_values : {};
    const attrKeys = Object.keys(attrVals).sort();
    const attrSig = attrKeys.length ? attrKeys.map(k => `${k}=${String(attrVals[k] ?? '').trim().toLowerCase()}`).join('|') : '';
    const vLabel = String(raw?.variant_label || '').trim();
    const sz = rawSz || (vLabel ? 'STANDARD' : 'NO SIZE');
    const col = String(raw?.color ?? raw?.color_name ?? attrVals.colour ?? attrVals.color ?? '').trim();
    const dedupKey = attrSig || vLabel
      ? `${col.toLowerCase()}::${sz.toUpperCase()}::${vLabel.toLowerCase()}::${attrSig}`
      : `${col.toLowerCase()}::${sz.toUpperCase()}`;
    dedupedMap.set(dedupKey, { ...raw, _cleanSize: sz, _cleanColor: col, _attrVals: attrVals, _variantLabel: vLabel || null });
  }
  const normalizedInputs = Array.from(dedupedMap.values());

  const keptIds = new Set();
  const savedVariants = [];

  for (let i = 0; i < normalizedInputs.length; i++) {
    const raw = normalizedInputs[i];
    const sizeStr = raw._cleanSize;
    const colorStr = raw._cleanColor;
    const explicitColorCleared = raw.color === '' || raw.color === null;
    const colObj = colorStr ? colourByName.get(colorStr.toLowerCase()) : null;
    const colorId = colorStr ? (raw.color_id ? Number(raw.color_id) : (colObj?.id || null)) : null;
    const colorHex = colorStr
      ? (raw.color_hex ? String(raw.color_hex).trim() : (colObj?.color_hex || normalizeColourEntry(colorStr).hex))
      : null;

    const matchByKey = existingByColorSize.get(`${colorStr.toLowerCase()}::${sizeStr.toUpperCase()}::${(raw._variantLabel || '').toLowerCase()}`);
    const matchById = raw.id ? existingById.get(Number(raw.id)) : null;
    // Prefer exact (color, size, label) match when another row already owns that key; otherwise allow editing by id safely
    const match =
      (matchByKey && (!matchById || matchByKey.id === matchById.id) ? matchByKey : null) ||
      (matchById && !keptIds.has(matchById.id) ? matchById : null) ||
      matchByKey ||
      (colorStr || raw._variantLabel ? null : existingUncolouredBySize.get(sizeStr.toUpperCase())) ||
      null;

    const parsedStock = Number(raw.stock);
    const stockNum = Math.max(0, Number.isFinite(parsedStock) ? Math.floor(parsedStock) : 0);
    const extraPrice = Number(raw.extra_price || 0);
    const mrpNum = raw.mrp !== undefined
      ? (raw.mrp !== '' && raw.mrp !== null && Number(raw.mrp) > 0 ? Number(raw.mrp) : null)
      : (match?.mrp ?? null);
    const sellingPriceNum = raw.selling_price !== undefined
      ? (raw.selling_price !== '' && raw.selling_price !== null && Number(raw.selling_price) > 0 ? Number(raw.selling_price) : null)
      : (match?.selling_price ?? null);
    const discountPctNum = raw.discount_percent !== undefined
      ? (raw.discount_percent !== '' && raw.discount_percent !== null ? Number(raw.discount_percent) : null)
      : (match?.discount_percent ?? null);
    const costPriceNum = raw.cost_price !== undefined
      ? (raw.cost_price !== '' && raw.cost_price !== null ? Number(raw.cost_price) : null)
      : (match?.cost_price ?? null);
    const lowStockThresh = raw.low_stock_threshold !== undefined && raw.low_stock_threshold !== '' ? Number(raw.low_stock_threshold) : (match?.low_stock_threshold ?? 5);
    const weightGrams = raw.weight_grams !== undefined && raw.weight_grams !== '' && raw.weight_grams !== null
      ? Number(raw.weight_grams)
      : (match?.weight_grams ?? null);
    const isAvailable = raw.is_available !== false && raw.is_available !== 'false';
    const measurements = raw.measurements && typeof raw.measurements === 'object' ? raw.measurements : (match?.measurements || {});

    // CRITICAL: Preserve existing barcode & SKU automatically if present; only validate/generate if explicitly changed or brand new
    const requestedSku = raw.sku && String(raw.sku).trim() ? String(raw.sku).trim() : null;
    const requestedBarcode = raw.barcode && String(raw.barcode).trim() ? String(raw.barcode).trim() : null;

    const sku = requestedSku || match?.sku || await generateUniqueVariantSku(client, product, sizeStr, colorStr, match?.id);
    const barcode = requestedBarcode || match?.barcode || await generateUniqueVariantBarcode(client, product.id, i + 1);

    // Check explicit admin-entered barcode/SKU conflict against other variants
    const conflicts = await checkVariantCodeConflicts(client, {
      barcode: requestedBarcode && requestedBarcode !== match?.barcode ? requestedBarcode : null,
      sku: requestedSku && requestedSku !== match?.sku ? requestedSku : null,
      excludeVariantId: match?.id || null,
    });
    if (conflicts.length) {
      const c0 = conflicts[0];
      const other = c0.matches[0];
      throw Object.assign(
        new Error(`${c0.type.toUpperCase()} "${c0.code}" already belongs to "${other.product_title}" (${[other.color, other.size].filter(Boolean).join(' / ')}). Preserve existing barcodes or resolve the conflict first.`),
        { status: 409, code: 'BARCODE_CONFLICT', conflicts }
      );
    }

    const finalColor = explicitColorCleared ? null : (colorStr || match?.color || null);
    const finalColorId = explicitColorCleared ? null : (colorId || match?.color_id || null);
    const finalColorHex = explicitColorCleared ? null : (colorHex || match?.color_hex || null);
    const attrValsJson = JSON.stringify(raw._attrVals && Object.keys(raw._attrVals).length ? raw._attrVals : (match?.attribute_values || {}));
    const varImageUrl = raw.image_url !== undefined ? (raw.image_url || null) : (match?.image_url || null);
    const packQty = raw.pack_quantity !== undefined && raw.pack_quantity !== '' && raw.pack_quantity !== null
      ? (Number.isFinite(Number(raw.pack_quantity)) ? Number(raw.pack_quantity) : match?.pack_quantity || null)
      : (match?.pack_quantity ?? null);
    const finalLabel = raw._variantLabel || match?.variant_label || null;
    const finalMaterial = raw.material || raw._attrVals?.material || match?.material || null;

    let saved;
    if (match) {
      const prevStock = Number(match.stock || 0);
      const u = await client.query(
        `UPDATE src_product_variants
         SET size=$1, stock=$2, extra_price=$3, sku=$4, barcode=$5, weight_grams=$6,
             is_available=$7, sort_order=$8, measurements=$9::jsonb,
             color=$10, color_id=$11, color_hex=$12, mrp=$13, selling_price=$14, discount_percent=$15,
             cost_price=$16, low_stock_threshold=$17, material=$18,
             attribute_values=$19::jsonb, image_url=$20, pack_quantity=$21, variant_label=$22,
             updated_at=NOW()
         WHERE id=$23 RETURNING *`,
        [
          sizeStr, stockNum, extraPrice, sku, barcode, weightGrams,
          isAvailable, i + 1, JSON.stringify(measurements),
          finalColor, finalColorId, finalColorHex,
          mrpNum, sellingPriceNum, discountPctNum,
          costPriceNum, lowStockThresh, finalMaterial,
          attrValsJson, varImageUrl, packQty, finalLabel,
          match.id,
        ]
      );
      saved = u.rows[0];
      keptIds.add(saved.id);

      if (prevStock !== stockNum) {
        await client.query(
          `INSERT INTO src_variant_inventory_history
             (variant_id, product_id, size, color, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'product_edit',$10,$11)`,
          [saved.id, product.id, sizeStr, saved.color || null, sku, stockNum - prevStock, prevStock, stockNum, reason, String(product.id), actorId]
        );
      }
    } else {
      const ins = await client.query(
        `INSERT INTO src_product_variants
           (product_id, size, stock, extra_price, sku, barcode, weight_grams, is_available, sort_order, measurements,
            color, color_id, color_hex, mrp, selling_price, discount_percent, cost_price, low_stock_threshold, material,
            attribute_values, image_url, pack_quantity, variant_label, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21,$22,$23,NOW()) RETURNING *`,
        [
          product.id, sizeStr, stockNum, extraPrice, sku, barcode, weightGrams, isAvailable, i + 1, JSON.stringify(measurements),
          finalColor, finalColorId, finalColorHex, mrpNum, sellingPriceNum, discountPctNum,
          costPriceNum, lowStockThresh, finalMaterial,
          attrValsJson, varImageUrl, packQty, finalLabel,
        ]
      );
      saved = ins.rows[0];
      keptIds.add(saved.id);

      if (stockNum > 0) {
        await client.query(
          `INSERT INTO src_variant_inventory_history
             (variant_id, product_id, size, color, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,0,$7,'initial_stock','product_edit',$8,$9)`,
          [saved.id, product.id, sizeStr, saved.color || null, sku, stockNum, stockNum, String(product.id), actorId]
        );
      }
    }

    await syncVariantToErpInventory(client, {
      businessId,
      product,
      variant: saved,
      colorImageUrl: getColorImg(saved.color_id, saved.color),
    });
    savedVariants.push(saved);
  }

  // Handle removed variants safely: preserve if referenced by orders or POS sales, otherwise remove
  for (const oldVar of existingRes.rows) {
    if (keptIds.has(oldVar.id)) continue;
    const refRes = await client.query(
      `SELECT 1 FROM (
         SELECT variant_id FROM src_order_items WHERE variant_id = $1
         UNION ALL
         SELECT variant_id FROM src_erp_sale_items WHERE variant_id = $1
       ) t LIMIT 1`,
      [oldVar.id]
    ).catch(() => ({ rows: [] }));
    if (refRes.rows.length) {
      await client.query(`UPDATE src_product_variants SET is_available = FALSE, stock = 0, updated_at = NOW() WHERE id = $1`, [oldVar.id]);
      await client.query(`UPDATE src_erp_inventory_items SET current_stock = 0, status = 'inactive', updated_at = NOW() WHERE variant_id = $1`, [oldVar.id]).catch(() => {});
    } else {
      await client.query(`DELETE FROM src_erp_inventory_items WHERE variant_id = $1`, [oldVar.id]).catch(() => {});
      await client.query(`DELETE FROM src_product_variants WHERE id = $1`, [oldVar.id]);
    }
  }

  return sortVariants(savedVariants);
}

/**
 * Sync colour-tagged uploaded files and existing image colour assignments cleanly.
 */
async function syncColourImages(client, {
  productId,
  colourRows = [],
  files = [],
  imageMeta = [],
  imageUrls = [],
  existingImagesUpdate = null,
}) {
  const colourByName = new Map(colourRows.map(c => [String(c.color_name || '').trim().toLowerCase(), c]));

  // 1. Update color assignment / primary flags / order for existing images if requested (without duplicating files)
  if (Array.isArray(existingImagesUpdate)) {
    for (let i = 0; i < existingImagesUpdate.length; i++) {
      const item = existingImagesUpdate[i];
      if (!item?.id) continue;
      const cName = item.color_name ? String(item.color_name).trim() : null;
      const col = cName ? colourByName.get(cName.toLowerCase()) : null;
      await client.query(
        `UPDATE src_product_images
         SET color_id = $1, color_name = $2, sort_order = COALESCE($3, sort_order),
             is_primary = COALESCE($4, is_primary)
         WHERE id = $5 AND product_id = $6`,
        [col?.id || (cName ? item.color_id || null : null), cName, item.sort_order ?? item.display_order ?? i, item.is_primary ?? null, item.id, productId]
      );
    }
  }

  const sortRes = await client.query(
    `SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM src_product_images WHERE product_id = $1`,
    [productId]
  );
  let nextSort = Number(sortRes.rows[0]?.max_order ?? -1) + 1;
  const hasGlobalPrimaryRes = await client.query(
    `SELECT id FROM src_product_images WHERE product_id = $1 AND is_primary = TRUE LIMIT 1`,
    [productId]
  );
  let hasGlobalPrimary = hasGlobalPrimaryRes.rows.length > 0;

  // Track which colors already have a primary image
  const existingColorImgRes = await client.query(
    `SELECT LOWER(COALESCE(color_name,'')) AS cname, BOOL_OR(is_primary) AS has_primary
     FROM src_product_images WHERE product_id = $1 GROUP BY 1`,
    [productId]
  );
  const colorHasPrimary = new Map(existingColorImgRes.rows.map(r => [r.cname, !!r.has_primary]));

  const resolveColorMeta = (meta = {}, fieldname = '') => {
    let cName = meta?.color_name || meta?.color || '';
    if (!cName && fieldname && fieldname.startsWith('color_images_')) {
      cName = fieldname.slice('color_images_'.length).replace(/_/g, ' ').trim();
    }
    const cleanName = cName ? String(cName).trim() : null;
    const col = cleanName ? colourByName.get(cleanName.toLowerCase()) : null;
    return { color_id: col?.id || meta?.color_id || null, color_name: col?.color_name || cleanName };
  };

  // 2. Insert uploaded files (supports uploadProduct.any() and uploadProduct.array('images'))
  for (let i = 0; i < (files || []).length; i++) {
    const f = files[i];
    const url = f?.path || f?.url;
    if (!url) continue;
    const meta = Array.isArray(imageMeta) ? (imageMeta[i] || {}) : {};
    const { color_id, color_name } = resolveColorMeta(meta, f.fieldname || '');
    const cKey = (color_name || '').toLowerCase();
    const wantPrimary = meta.is_primary === true || (!hasGlobalPrimary && i === 0) || (color_name && !colorHasPrimary.get(cKey));
    if (!hasGlobalPrimary && wantPrimary) hasGlobalPrimary = true;
    if (color_name && wantPrimary) colorHasPrimary.set(cKey, true);

    await client.query(
      `INSERT INTO src_product_images (product_id, image_url, is_primary, sort_order, color_id, color_name)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [productId, url, !!wantPrimary, meta.sort_order ?? nextSort++, color_id, color_name]
    );
  }

  // 3. Insert hosted URLs if supplied (e.g. from POS or bulk URL import)
  for (let i = 0; i < (imageUrls || []).length; i++) {
    const entry = imageUrls[i];
    const url = typeof entry === 'string' ? entry.trim() : String(entry?.url || entry?.image_url || '').trim();
    if (!url) continue;
    const meta = (typeof entry === 'object' && entry) ? entry : (Array.isArray(imageMeta) ? (imageMeta[i] || {}) : {});
    const { color_id, color_name } = resolveColorMeta(meta, '');
    const cKey = (color_name || '').toLowerCase();
    const wantPrimary = meta.is_primary === true || (!hasGlobalPrimary && i === 0) || (color_name && !colorHasPrimary.get(cKey));
    if (!hasGlobalPrimary && wantPrimary) hasGlobalPrimary = true;
    if (color_name && wantPrimary) colorHasPrimary.set(cKey, true);

    await client.query(
      `INSERT INTO src_product_images (product_id, image_url, is_primary, sort_order, color_id, color_name)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [productId, url, !!wantPrimary, meta.sort_order ?? nextSort++, color_id, color_name]
    );
  }
}

/**
 * Build unified colour + image gallery + variant response used across Website, Admin & Desktop POS.
 */
function buildProductVariantBundle(product, imagesRows = [], variantsRows = [], colourRows = []) {
  const sortedVariants = sortVariants(variantsRows);

  // Build normalized colour entries from src_product_colours OR distinct variant colours
  const colorMap = new Map();
  for (const c of colourRows) {
    const cleanName = String(c.color_name || '').trim();
    const key = cleanName.toLowerCase();
    if (!key) continue;
    colorMap.set(key, {
      id: c.id,
      color_name: cleanName,
      color_hex: c.color_hex || normalizeColourEntry(cleanName).hex,
      colour_family: c.colour_family || normalizeColourEntry(cleanName).family,
      sort_order: Number(c.sort_order || 0),
      is_available: c.is_available !== false,
      is_default: Boolean(c.is_default),
    });
  }
  for (const v of sortedVariants) {
    const cName = String(v.color || '').trim();
    if (!cName) continue;
    const key = cName.toLowerCase();
    if (!colorMap.has(key)) {
      const norm = normalizeColourEntry(cName, v.color_hex);
      colorMap.set(key, {
        id: v.color_id || null,
        color_name: cName,
        color_hex: v.color_hex || norm.hex,
        colour_family: norm.family,
        sort_order: colorMap.size,
        is_available: true,
        is_default: colorMap.size === 0,
      });
    }
  }

  // Fallback for legacy single-colour product if primary_colour is present
  const fallbackColorName = product.primary_colour || null;
  const imagesByColor = {};
  const generalImages = [];

  for (const img of imagesRows) {
    const rawCol = String(img.color_name || '').trim();
    if (rawCol) {
      const matchedCol = colorMap.get(rawCol.toLowerCase());
      const canonKey = matchedCol ? matchedCol.color_name : rawCol;
      if (!imagesByColor[canonKey]) imagesByColor[canonKey] = [];
      imagesByColor[canonKey].push({ ...img, color_name: canonKey });
    } else {
      generalImages.push(img);
    }
  }

  const pickImageForColor = (cName, cId) => {
    const clean = String(cName || '').trim().toLowerCase();
    const exact = imagesRows.find(img =>
      (cId && Number(img.color_id) === Number(cId)) ||
      (clean && img.color_name && img.color_name.trim().toLowerCase() === clean)
    );
    return exact?.image_url || imagesRows[0]?.image_url || product.primary_image || null;
  };

  const singleColorFallback = colorMap.size === 1 ? Array.from(colorMap.values())[0] : null;
  const enrichedVariants = sortedVariants.map(v => {
    const pricing = resolveVariantPricing(product, v);
    const trimmedCol = String(v.color || '').trim() || (singleColorFallback ? singleColorFallback.color_name : '');
    const cName = trimmedCol || null;
    const colMeta = cName ? colorMap.get(cName.toLowerCase()) : null;
    const rawMrp = v.mrp !== null && v.mrp !== undefined && Number(v.mrp) > 0 ? Number(v.mrp) : null;
    const rawSelling = v.selling_price !== null && v.selling_price !== undefined && Number(v.selling_price) > 0 ? Number(v.selling_price) : null;
    return {
      ...v,
      size: String(v.size || '').trim(),
      color: cName,
      color_id: v.color_id || colMeta?.id || null,
      color_hex: v.color_hex || colMeta?.color_hex || (cName ? normalizeColourEntry(cName).hex : product.hex_colour || null),
      raw_mrp: rawMrp,
      raw_selling_price: rawSelling,
      has_custom_price: Boolean(rawMrp || rawSelling),
      mrp: pricing.mrp,
      selling_price: pricing.selling_price,
      variant_price: pricing.selling_price,
      discount_percent: pricing.discount_percent,
      image_url: v.image_url || pickImageForColor(cName, v.color_id || colMeta?.id),
      attribute_values: v.attribute_values && typeof v.attribute_values === 'object' ? v.attribute_values : {},
    };
  });

  const colours = Array.from(colorMap.values()).map(col => {
    const cKeyLower = col.color_name.toLowerCase();
    const colImages = imagesRows.filter(img =>
      (col.id && Number(img.color_id) === Number(col.id)) ||
      (img.color_name && img.color_name.trim().toLowerCase() === cKeyLower)
    );
    const colVars = enrichedVariants.filter(v => String(v.color || '').trim().toLowerCase() === cKeyLower);
    const totalStock = colVars.reduce((s, v) => s + (v.is_available !== false ? Number(v.stock || 0) : 0), 0);
    const inStockSizes = colVars.filter(v => v.is_available !== false && Number(v.stock || 0) > 0).map(v => v.size);
    return {
      ...col,
      images: colImages.length ? colImages : generalImages,
      has_dedicated_images: colImages.length > 0,
      primary_image: (colImages[0] || generalImages[0] || imagesRows[0])?.image_url || null,
      variants: colVars,
      sizes: colVars.map(v => v.size),
      in_stock_sizes: inStockSizes,
      in_stock_sizes_count: inStockSizes.length,
      total_sizes_count: colVars.length,
      total_stock: totalStock,
      in_stock: totalStock > 0,
    };
  });

  // Cross-colour per-size summary (e.g. "M: 3/4 colours remaining", "L: 1/4 colour remaining", "XL: 0 stock everywhere")
  const sizeGroupMap = new Map();
  for (const v of enrichedVariants) {
    const szKey = String(v.size || '').trim().toUpperCase();
    if (!szKey) continue;
    if (!sizeGroupMap.has(szKey)) {
      sizeGroupMap.set(szKey, {
        size: v.size,
        total_stock: 0,
        in_stock: false,
        total_variants_count: 0,
        in_stock_variants_count: 0,
        in_stock_colours: [],
        out_of_stock_colours: [],
      });
    }
    const g = sizeGroupMap.get(szKey);
    const stk = v.is_available !== false ? Number(v.stock || 0) : 0;
    const avail = v.is_available !== false && stk > 0;
    g.total_variants_count += 1;
    g.total_stock += stk;
    if (avail) {
      g.in_stock = true;
      g.in_stock_variants_count += 1;
      if (v.color && !g.in_stock_colours.includes(v.color)) g.in_stock_colours.push(v.color);
    } else if (v.color && !g.out_of_stock_colours.includes(v.color)) {
      g.out_of_stock_colours.push(v.color);
    }
  }

  return {
    colours,
    variants: enrichedVariants,
    size_summary: Array.from(sizeGroupMap.values()),
    images_by_color: imagesByColor,
    general_images: generalImages,
    fallback_colour: fallbackColorName,
  };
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
       (variant_id, product_id, size, color, sku, change_qty, stock_before, stock_after, reason, reference_type, reference_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [variantId, current.product_id, current.size, current.color || null, current.sku || null, Number(delta), prevStock, nextStock, reason, referenceType, referenceId ? String(referenceId) : null, actorId]
  ).catch(() => {});

  // Keep linked ERP inventory in sync
  await client.query(
    `UPDATE src_erp_inventory_items SET current_stock = $1, updated_at = NOW() WHERE variant_id = $2`,
    [nextStock, variantId]
  ).catch(() => {});

  const threshold = Number(current.low_stock_threshold ?? 5);
  if (Number(delta) < 0 && nextStock <= threshold) {
    try {
      const { recordBusinessEvent } = require('./businessEventService');
      const pRow = await client.query('SELECT title, product_code FROM src_products WHERE id = $1 LIMIT 1', [current.product_id]);
      const prodTitle = pRow.rows[0]?.title || `Product #${current.product_id}`;
      recordBusinessEvent({
        idempotencyKey: `inventory.low_stock:variant:${variantId}:${nextStock}`,
        eventType: 'inventory.low_stock',
        source: referenceType === 'pos_sale' ? 'pos' : 'website',
        title: nextStock <= 0 ? 'Out of Stock Alert' : 'Low Stock Alert',
        message: `${prodTitle} (${current.color || ''} ${current.size}) — ${nextStock} left`,
        entityType: 'product',
        entityId: String(current.product_id),
        actorUserId: actorId || null,
        metadata: { variantId, sku: current.sku, stock: nextStock, threshold },
      }).catch(() => {});
    } catch (_) {}
  }

  return { variant_id: variantId, stock_before: prevStock, stock_after: nextStock };
}

async function getEffectiveSizeGuide(product = {}, variants = []) {
  // Never attach a size guide to no_size / free_size products unless explicitly assigned
  if (['no_size'].includes(String(product.size_mode || '').toLowerCase()) && !product.size_guide_id && !product.custom_size_guide) {
    return null;
  }

  // 1. Custom size guide stored on product itself
  if (product.custom_size_guide && Array.isArray(product.custom_size_guide.rows) && product.custom_size_guide.rows.length) {
    return { source: 'product_custom', ...product.custom_size_guide };
  }

  const bizId = product.business_id || null;

  // 2. Explicit size_guide_id on product (strictly tenant-scoped when business_id known)
  let guide = null;
  if (product.size_guide_id) {
    const r = bizId
      ? await pool.query(`SELECT * FROM src_size_guides WHERE id = $1 AND business_id = $2 LIMIT 1`, [product.size_guide_id, bizId])
      : await pool.query(`SELECT * FROM src_size_guides WHERE id = $1 LIMIT 1`, [product.size_guide_id]);
    guide = r.rows[0] || null;
  }

  // 3. Auto-match size guide based on effective size system & category (strictly same tenant!)
  const sizeSys = resolveProductSizeSystem(product, variants);
  const detected = detectSizeConfiguration({
    categorySlug: product.category_slug,
    categoryName: product.category_name,
    title: product.title,
    existingVariants: variants,
  });

  if (!guide && !['no_size', 'free_size', 'standard_size'].includes(String(product.size_mode || sizeSys).toLowerCase())) {
    if (bizId) {
      if (detected.suggested_guide_category || product.category_slug) {
        const slugTry = detected.suggested_guide_category || product.category_slug || '';
        const r = await pool.query(
          `SELECT * FROM src_size_guides WHERE is_active = TRUE AND business_id = $1 AND (category_slug = $2 OR size_system = $3) ORDER BY (category_slug = $2) DESC, id ASC LIMIT 1`,
          [bizId, slugTry, sizeSys]
        );
        guide = r.rows[0] || null;
      }
      if (!guide) {
        const r = await pool.query(
          `SELECT * FROM src_size_guides WHERE is_active = TRUE AND business_id = $1 AND size_system = $2 ORDER BY id ASC LIMIT 1`,
          [bizId, sizeSys]
        );
        guide = r.rows[0] || null;
      }
    } else {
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
  COLOUR_PALETTE,
  LETTER_ORDER,
  computeEan13,
  normalizeColorToken,
  generateVariantSku,
  generateVariantBarcode,
  generateUniqueVariantBarcode,
  generateUniqueVariantSku,
  resolveVariantPricing,
  sortVariants,
  inferGarmentGroup,
  detectSizeConfiguration,
  resolveProductSizeSystem,
  syncProductColours,
  checkVariantCodeConflicts,
  syncProductVariants,
  syncColourImages,
  syncVariantToErpInventory,
  buildProductVariantBundle,
  adjustVariantStock,
  getEffectiveSizeGuide,
  recommendSize,
};

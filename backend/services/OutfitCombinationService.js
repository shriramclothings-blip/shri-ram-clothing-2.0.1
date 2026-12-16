/**
 * OutfitCombinationService
 * Builds multi-piece outfit combinations from real database inventory, calculates
 * tiered combo discounts, supplies compatible swap candidates, and commits validated
 * outfit bundles atomically into the existing src_cart table.
 */

const crypto = require('crypto');
const { pool } = require('../config/db');
const { inferProductAttributes, scorePair } = require('./ColourCompatibilityService');
const { inferGarmentRole, getCategoryCompatibilityScore } = require('./ProductRelationshipService');

function effectiveUnitPrice(product) {
  const base = Number(product.price || 0);
  const disc = Number(product.discount_percent || 0);
  return disc > 0 ? Math.round(base * (1 - disc / 100)) : Math.round(base);
}

function getPreferredPickScore(srcProduct, candidate, { targetRoles = [], weights = {}, customerPrefs = null } = {}) {
  const catComp = getCategoryCompatibilityScore(srcProduct, candidate);
  const scored = scorePair(srcProduct, candidate, {
    categoryScore: catComp.score,
    weights,
    customerPrefs,
  });
  const roleBoost = targetRoles.includes(catComp.targetRole) ? 12 : 0;
  const stockBoost = candidate.variants?.some(v => Number(v.stock) > 0) ? 5 : -30;
  return {
    ...scored,
    targetRole: catComp.targetRole,
    rankScore: scored.score + roleBoost + stockBoost,
  };
}

function enrichOutfitPiece(product, scoreInfo = null, roleLabel = 'Piece') {
  const attrs = scoreInfo?.target_attrs || inferProductAttributes(product);
  const basePrice = Math.round(Number(product.price || 0));
  const salePrice = effectiveUnitPrice(product);
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const inStockVariants = variants.filter(v => Number(v.stock) > 0);
  const defaultVariant = inStockVariants[0] || variants[0] || null;

  return {
    id: product.id,
    title: product.title,
    slug: product.slug || String(product.id),
    category_id: product.category_id,
    category_name: product.category_name || '',
    category_slug: product.category_slug || '',
    gender: product.gender,
    price: basePrice,
    discount_percent: Number(product.discount_percent || 0),
    effective_price: salePrice,
    primary_image: product.primary_image || product.image_url || '/og-image.jpg',
    avg_rating: Number(product.avg_rating || 0),
    review_count: Number(product.review_count || 0),
    variants,
    default_variant_id: defaultVariant?.id || null,
    default_size: defaultVariant?.size || null,
    in_stock: inStockVariants.length > 0,
    available_colours: attrs.available_colours,
    colour_attributes: {
      primary_colour: attrs.primary_colour,
      secondary_colour: attrs.secondary_colour,
      colour_family: attrs.colour_family,
      hex_colour: attrs.hex_colour,
      colour_temperature: attrs.colour_temperature,
      pattern: attrs.pattern,
      fabric: attrs.fabric,
      style: attrs.style,
      occasion: attrs.occasion,
    },
    role_label: roleLabel,
    compatibility_score: scoreInfo ? scoreInfo.score : 100,
    harmony_type: scoreInfo?.harmony_type || 'Anchor Piece',
    harmony_reason: scoreInfo?.reason || 'Primary selected garment',
  };
}

function calculateComboPricing(selectedItems = [], comboDiscounts = [], customComboDiscount = null) {
  const count = selectedItems.length;
  let originalMrpTotal = 0;
  let subtotalAfterProductDiscounts = 0;

  for (const item of selectedItems) {
    const qty = Math.max(1, Number(item.quantity || 1));
    const mrp = Math.round(Number(item.price || 0)) * qty;
    const sale = Number(item.effective_price ?? effectiveUnitPrice(item)) * qty;
    originalMrpTotal += mrp;
    subtotalAfterProductDiscounts += sale;
  }

  let appliedRule = null;
  let extraComboSavings = 0;

  // Check explicit combo discount first if >= 2 items selected
  if (count >= 2 && customComboDiscount && Number(customComboDiscount.discount_value) > 0) {
    if (customComboDiscount.discount_type === 'fixed') {
      extraComboSavings = Math.min(subtotalAfterProductDiscounts, Math.round(Number(customComboDiscount.discount_value)));
    } else {
      extraComboSavings = Math.round(subtotalAfterProductDiscounts * (Number(customComboDiscount.discount_value) / 100));
    }
    appliedRule = {
      name: customComboDiscount.name || 'Curated Outfit Combo Savings',
      discount_type: customComboDiscount.discount_type,
      discount_value: Number(customComboDiscount.discount_value),
    };
  } else if (count >= 2 && Array.isArray(comboDiscounts) && comboDiscounts.length) {
    // Pick best active tier matching count
    const eligible = comboDiscounts
      .filter(r => r.is_active !== false && count >= Number(r.min_items || 2))
      .sort((a, b) => Number(b.min_items) - Number(a.min_items) || Number(b.priority || 0) - Number(a.priority || 0));

    if (eligible.length) {
      const rule = eligible[0];
      if (rule.discount_type === 'fixed') {
        extraComboSavings = Math.min(subtotalAfterProductDiscounts, Math.round(Number(rule.discount_value)));
      } else {
        extraComboSavings = Math.round(subtotalAfterProductDiscounts * (Number(rule.discount_value) / 100));
      }
      appliedRule = {
        id: rule.id,
        name: rule.name,
        min_items: Number(rule.min_items),
        discount_type: rule.discount_type,
        discount_value: Number(rule.discount_value),
      };
    }
  }

  const finalOutfitPrice = Math.max(0, subtotalAfterProductDiscounts - extraComboSavings);
  const totalProductSavings = Math.max(0, originalMrpTotal - subtotalAfterProductDiscounts);
  const totalSavings = Math.max(0, originalMrpTotal - finalOutfitPrice);
  const effectiveDiscountPercent = originalMrpTotal > 0
    ? Math.round((totalSavings / originalMrpTotal) * 100)
    : 0;

  return {
    item_count: count,
    original_price: originalMrpTotal,
    subtotal_price: subtotalAfterProductDiscounts,
    combo_discount_amount: extraComboSavings,
    product_discount_amount: totalProductSavings,
    final_price: finalOutfitPrice,
    total_savings: totalSavings,
    effective_discount_percent: effectiveDiscountPercent,
    applied_rule: appliedRule,
  };
}

async function getComboDiscounts() {
  try {
    const res = await pool.query(
      `SELECT * FROM src_combo_discounts WHERE is_active = TRUE ORDER BY min_items DESC, priority DESC`
    );
    return res.rows;
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[OutfitCombinationService] src_combo_discounts table missing — returning empty. Run migrations to fix.');
    }
    return [];
  }
}

async function getCuratedCombosForProduct(productId) {
  try {
    const combosRes = await pool.query(
      `SELECT DISTINCT c.*
       FROM src_outfit_combos c
       LEFT JOIN src_outfit_combo_items ci ON ci.combo_id = c.id
       WHERE c.is_active = TRUE
         AND (c.primary_product_id = $1 OR ci.product_id = $1)
       ORDER BY c.priority DESC, c.id DESC
       LIMIT 5`,
      [productId]
    );
    if (!combosRes.rows.length) return [];

    const comboIds = combosRes.rows.map(c => c.id);
    const itemsRes = await pool.query(
      `SELECT * FROM src_outfit_combo_items WHERE combo_id = ANY($1) ORDER BY sort_order ASC, id ASC`,
      [comboIds]
    );
    return combosRes.rows.map(c => ({
      ...c,
      items: itemsRes.rows.filter(i => i.combo_id === c.id),
    }));
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[OutfitCombinationService] outfit combo tables missing — returning empty. Run migrations to fix.');
    }
    return [];
  }
}

/**
 * Build multiple Complete Your Look outfit combinations for sourceProduct
 * using curated combos + intelligent colour-theory matching against actual DB stock.
 */
async function buildOutfitsForProduct(sourceProduct, catalog = [], { weights = {}, customerPrefs = null, manualTargetIds = [] } = {}) {
  const [comboDiscounts, curatedCombos] = await Promise.all([
    getComboDiscounts().catch(() => []),
    getCuratedCombosForProduct(sourceProduct.id).catch(() => []),
  ]);

  const byId = new Map(catalog.map(p => [Number(p.id), p]));
  const srcAttrs = inferProductAttributes(sourceProduct);
  const srcRole = inferGarmentRole(sourceProduct.category_slug, sourceProduct.title, srcAttrs.style);

  // Rank all available catalog products (excluding source product)
  const others = catalog.filter(p => Number(p.id) !== Number(sourceProduct.id) && p.variants?.some(v => Number(v.stock) > 0));
  const rankedPool = others.map(p => {
    const pick = getPreferredPickScore(sourceProduct, p, { weights, customerPrefs });
    const manualBonus = manualTargetIds.includes(Number(p.id)) ? 25 : 0;
    return { product: p, pick, totalRank: pick.rankScore + manualBonus };
  }).sort((a, b) => b.totalRank - a.totalRank);

  const outfits = [];
  const usedSignatures = new Set();

  // 1. Add admin-curated combos first
  for (const combo of curatedCombos) {
    const pieces = [enrichOutfitPiece(sourceProduct, null, 'Selected Item')];
    for (const ci of combo.items) {
      if (Number(ci.product_id) === Number(sourceProduct.id)) continue;
      const prod = byId.get(Number(ci.product_id));
      if (!prod) continue;
      const scored = scorePair(sourceProduct, prod, {
        categoryScore: getCategoryCompatibilityScore(sourceProduct, prod).score,
        weights,
        customerPrefs,
      });
      pieces.push(enrichOutfitPiece(prod, scored, ci.role_label || prod.category_name || 'Match'));
    }
    if (pieces.length >= 2) {
      const sig = pieces.map(p => p.id).sort((a, b) => a - b).join('-');
      usedSignatures.add(sig);
      outfits.push({
        combo_id: combo.id,
        key: `curated-${combo.id}`,
        name: combo.name,
        occasion: combo.occasion || srcAttrs.occasion,
        style: combo.style || srcAttrs.style,
        is_curated: true,
        items: pieces,
        pricing: calculateComboPricing(
          pieces,
          comboDiscounts,
          { name: combo.name, discount_type: combo.discount_type, discount_value: combo.discount_value }
        ),
      });
    }
  }

  // 2. Determine ideal outfit templates based on source garment role & real DB inventory
  const bottoms = rankedPool.filter(x => x.pick.targetRole === 'bottomwear');
  const shirts = rankedPool.filter(x => x.pick.targetRole === 'shirt_top' || x.pick.targetRole === 'formal_top');
  const tees = rankedPool.filter(x => x.pick.targetRole === 'tee_top');
  const outerwear = rankedPool.filter(x => x.pick.targetRole === 'outerwear');
  const ethnic = rankedPool.filter(x => x.pick.targetRole === 'ethnic_top');

  const createAutoOutfit = (key, name, occasion, style, extraPicks) => {
    const uniqueExtra = [];
    const seen = new Set([Number(sourceProduct.id)]);
    for (const candidate of extraPicks) {
      if (!candidate || seen.has(Number(candidate.product.id))) continue;
      seen.add(Number(candidate.product.id));
      uniqueExtra.push(candidate);
    }
    if (!uniqueExtra.length) return;

    const pieces = [
      enrichOutfitPiece(sourceProduct, null, 'Selected Piece'),
      ...uniqueExtra.map(c => enrichOutfitPiece(c.product, c.pick, c.product.category_name || 'Matched Piece')),
    ];
    const sig = pieces.map(p => p.id).sort((a, b) => a - b).join('-');
    if (usedSignatures.has(sig)) return;
    usedSignatures.add(sig);

    outfits.push({
      combo_id: null,
      key,
      name,
      occasion,
      style,
      is_curated: false,
      items: pieces,
      pricing: calculateComboPricing(pieces, comboDiscounts),
    });
  };

  if (srcRole === 'shirt_top' || srcRole === 'formal_top') {
    if (bottoms[0]) {
      createAutoOutfit(
        'auto-shirt-classic',
        srcRole === 'formal_top' ? 'Tailored Formal Ensemble' : 'Smart Casual Edit',
        srcAttrs.occasion,
        srcAttrs.style,
        [bottoms[0], outerwear[0] || tees[0] || bottoms[1]]
      );
    }
    if (bottoms[1] || bottoms[0]) {
      createAutoOutfit(
        'auto-shirt-layered',
        'Versatile Shirt & Bottom Pairing',
        'Everyday & Evening',
        'Smart Casual',
        [bottoms[1] || bottoms[0], tees[0] || shirts[0]]
      );
    }
  } else if (srcRole === 'tee_top' || srcRole === 'topwear') {
    if (bottoms[0]) {
      createAutoOutfit(
        'auto-tee-casual',
        'Everyday Street & Denim Look',
        'Weekend & Casual',
        'Casual',
        [bottoms[0], shirts[0] || outerwear[0] || bottoms[1]]
      );
    }
    if (bottoms[1] || bottoms[0]) {
      createAutoOutfit(
        'auto-tee-layered',
        'Layered Overshirt Combo',
        'Everyday Style',
        'Smart Casual',
        [bottoms[1] || bottoms[0], shirts[1] || shirts[0] || tees[0]]
      );
    }
  } else if (srcRole === 'bottomwear') {
    if (shirts[0] || tees[0]) {
      createAutoOutfit(
        'auto-bottom-smart',
        'Sharp Top & Bottom Ensemble',
        srcAttrs.occasion,
        'Smart Casual',
        [shirts[0] || tees[0], tees[0] && shirts[0] ? tees[0] : (outerwear[0] || shirts[1])]
      );
    }
    if (tees[0]) {
      createAutoOutfit(
        'auto-bottom-relaxed',
        'Relaxed Weekend Pairing',
        'Weekend & Casual',
        'Casual',
        [tees[0], shirts[0] || tees[1]]
      );
    }
  } else if (srcRole === 'ethnic_top') {
    if (bottoms[0] || outerwear[0]) {
      createAutoOutfit(
        'auto-ethnic',
        'Festive & Traditional Look',
        'Festive & Traditional',
        'Traditional',
        [bottoms[0] || rankedPool[0], outerwear[0] || ethnic[0]]
      );
    }
  } else {
    if (rankedPool.length >= 2) {
      createAutoOutfit('auto-complete', 'Complete Styled Look', srcAttrs.occasion, srcAttrs.style, [rankedPool[0], rankedPool[1]]);
    }
  }

  // Fallback combo if DB has small category spread
  if (!outfits.length && rankedPool.length >= 1) {
    createAutoOutfit(
      'auto-fallback',
      'Curated Style Pairing',
      srcAttrs.occasion,
      srcAttrs.style,
      [rankedPool[0], rankedPool[1]].filter(Boolean)
    );
  }

  // Build replacement candidates grouped cleanly for the "Replace Product" drawer
  const replacementCandidates = rankedPool.slice(0, 14).map(c =>
    enrichOutfitPiece(c.product, c.pick, c.product.category_name || 'Alternative')
  );

  return {
    outfits: outfits.slice(0, 4),
    combo_discounts: comboDiscounts,
    replacement_candidates: replacementCandidates,
  };
}

/**
 * Validate variant stock for all selected outfit items and add atomically to src_cart.
 */
async function addOutfitToCart({ userId, items = [], comboId = null, sessionId = null, sourceProductId = null }) {
  if (!userId) {
    const err = new Error('Please sign in to add this outfit to your cart');
    err.status = 401;
    throw err;
  }
  if (!Array.isArray(items) || !items.length) {
    const err = new Error('Select at least one outfit item');
    err.status = 400;
    throw err;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Load active combo discounts to stamp bundle attribution on cart items
    const rulesRes = await client.query(`SELECT * FROM src_combo_discounts WHERE is_active = TRUE ORDER BY min_items DESC, priority DESC`);
    const eligibleRule = items.length >= 2
      ? rulesRes.rows.find(r => items.length >= Number(r.min_items || 2))
      : null;
    const comboDiscountPct = eligibleRule && eligibleRule.discount_type === 'percent'
      ? Number(eligibleRule.discount_value || 0)
      : 0;
    const comboGroupId = items.length >= 2 ? `CMB_${crypto.randomBytes(4).toString('hex').toUpperCase()}` : null;

    const addedRows = [];
    let totalValue = 0;

    for (const item of items) {
      const productId = parseInt(item.product_id, 10);
      const qty = Math.max(1, parseInt(item.quantity || 1, 10));
      const selectedColour = item.selected_colour ? String(item.selected_colour).slice(0, 60) : null;

      // Resolve product + verify active
      const pRes = await client.query(
        `SELECT id, title, price, discount_percent, status FROM src_products WHERE id=$1 AND deleted_at IS NULL AND status='approved' LIMIT 1`,
        [productId]
      );
      if (!pRes.rows.length) {
        throw Object.assign(new Error(`Product #${productId} is currently unavailable`), { status: 404 });
      }
      const prod = pRes.rows[0];

      let variantId = item.variant_id ? parseInt(item.variant_id, 10) : null;
      let variantRow = null;
      if (variantId) {
        const vRes = await client.query(
          `SELECT id, size, stock, COALESCE(is_available, TRUE) AS is_available FROM src_product_variants WHERE id=$1 AND product_id=$2 LIMIT 1`,
          [variantId, productId]
        );
        variantRow = vRes.rows[0] || null;
        if (variantRow && variantRow.is_available === false) variantRow = null;
      } else {
        const vRes = await client.query(
          `SELECT id, size, stock FROM src_product_variants WHERE product_id=$1 AND COALESCE(is_available, TRUE) = TRUE AND stock >= $2 ORDER BY id ASC LIMIT 1`,
          [productId, qty]
        );
        variantRow = vRes.rows[0] || null;
        variantId = variantRow?.id || null;
      }

      if (!variantRow) {
        throw Object.assign(new Error(`Please choose an available size for "${prod.title}"`), { status: 400 });
      }
      if (Number(variantRow.stock) < qty) {
        throw Object.assign(new Error(`Insufficient stock for "${prod.title}" (Size ${variantRow.size})`), { status: 400 });
      }

      const unitPrice = effectiveUnitPrice(prod);
      totalValue += unitPrice * qty;

      const cartRes = await client.query(
        `INSERT INTO src_cart (user_id, product_id, variant_id, quantity, selected_colour, combo_group_id, combo_discount_percent)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (user_id, product_id, variant_id)
         DO UPDATE SET
           quantity = LEAST(src_cart.quantity + $4, $8),
           selected_colour = COALESCE($5, src_cart.selected_colour),
           combo_group_id = COALESCE($6, src_cart.combo_group_id),
           combo_discount_percent = GREATEST(COALESCE(src_cart.combo_discount_percent, 0), $7)
         RETURNING *`,
        [userId, productId, variantId, qty, selectedColour, comboGroupId, comboDiscountPct, Number(variantRow.stock)]
      );
      addedRows.push(cartRes.rows[0]);
    }

    // Track real recommendation analytics event
    await client.query(
      `INSERT INTO src_recommendation_events
         (event_type, source_product_id, combo_id, section_key, user_id, session_id, revenue_amount, metadata)
       VALUES ('outfit_add_to_cart', $1, $2, 'complete_look', $3, $4, $5, $6::jsonb)`,
      [
        sourceProductId || items[0]?.product_id || null,
        comboId || null,
        userId,
        sessionId || null,
        totalValue,
        JSON.stringify({ item_count: items.length, combo_group_id: comboGroupId, discount_percent: comboDiscountPct }),
      ]
    ).catch(() => {});

    await client.query('COMMIT');
    return {
      added_count: addedRows.length,
      combo_group_id: comboGroupId,
      combo_discount_percent: comboDiscountPct,
      items: addedRows,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  effectiveUnitPrice,
  enrichOutfitPiece,
  calculateComboPricing,
  getComboDiscounts,
  getCuratedCombosForProduct,
  buildOutfitsForProduct,
  addOutfitToCart,
};

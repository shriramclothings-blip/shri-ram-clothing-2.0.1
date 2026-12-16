/**
 * Fashion Recommendation, Colour Compatibility, Outfit & Personalization Controller
 */

const { pool } = require('../config/db');
const { invalidate } = require('../services/cacheService');
const { hexToRgb, rgbToHsl, normalizeColourEntry } = require('../services/ColourCompatibilityService');
const { listManualRelationships, upsertManualRelationship, deleteManualRelationship } = require('../services/ProductRelationshipService');
const { trackActivity, clearCustomerHistory } = require('../services/CustomerPreferenceService');
const { calculateComboPricing, addOutfitToCart, getComboDiscounts } = require('../services/OutfitCombinationService');
const {
  getRecommendationConfig,
  autoClassifyCatalogProducts,
  getProductRecommendations,
  getPersonalizedFeed,
  trackRecommendationEvent,
  getAnalyticsSummary,
} = require('../services/ProductRecommendationService');

const getSessionId = (req) =>
  req.headers['x-session-id'] || req.query.session_id || req.body?.session_id || null;

const getUserId = (req) => (req.user?.id && Number(req.user.id) > 0 ? Number(req.user.id) : null);

// Simple sliding-window limiter for public tracking endpoints (per IP/min)
const _trackBuckets = new Map();
function allowTrack(req) {
  const key = req.ip || 'local';
  const now = Date.now();
  const list = (_trackBuckets.get(key) || []).filter(t => now - t < 60000);
  if (list.length >= 120) return false;
  list.push(now);
  _trackBuckets.set(key, list);
  return true;
}

// ── Public / Customer Endpoints ───────────────────────────────────────────────

const getProductRecs = async (req, res) => {
  try {
    const data = await getProductRecommendations(req.params.productId, {
      userId: getUserId(req),
      sessionId: getSessionId(req),
      businessId: req.tenant?.business_id || 1,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const getSectionPaginated = async (req, res) => {
  try {
    const { productId, sectionKey } = req.params;
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(24, Math.max(4, parseInt(req.query.limit || '8', 10)));
    const data = await getProductRecommendations(productId, {
      userId: getUserId(req),
      sessionId: getSessionId(req),
      businessId: req.tenant?.business_id || 1,
    });
    const sec = data.sections.find(s => s.key === sectionKey);
    if (!sec) return res.json({ items: [], total: 0, page, has_more: false });
    const start = (page - 1) * limit;
    const items = sec.items.slice(start, start + limit);
    res.json({
      section: sec.key,
      title: sec.title,
      items,
      total: sec.items.length,
      page,
      has_more: start + limit < sec.items.length,
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const getOutfits = async (req, res) => {
  try {
    const data = await getProductRecommendations(req.params.productId, {
      userId: getUserId(req),
      sessionId: getSessionId(req),
      businessId: req.tenant?.business_id || 1,
    });
    res.json(data.complete_look);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const previewOutfitPrice = async (req, res) => {
  try {
    const { items = [], custom_discount = null } = req.body || {};
    const discounts = await getComboDiscounts().catch(() => []);
    const pricing = calculateComboPricing(items, discounts, custom_discount);
    res.json(pricing);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const addOutfitBundleToCart = async (req, res) => {
  try {
    const { items, combo_id, source_product_id } = req.body || {};
    const result = await addOutfitToCart({
      userId: getUserId(req),
      items,
      comboId: combo_id || null,
      sourceProductId: source_product_id || null,
      sessionId: getSessionId(req),
    });
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

const getPersonalized = async (req, res) => {
  try {
    const limit = Math.min(20, Math.max(4, parseInt(req.query.limit || '8', 10)));
    const data = await getPersonalizedFeed({
      userId: getUserId(req),
      sessionId: getSessionId(req),
      businessId: req.tenant?.business_id || 1,
      limit,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const trackEvent = async (req, res) => {
  if (!allowTrack(req)) return res.status(429).json({ message: 'Rate limit exceeded' });
  const {
    event_type,
    product_id,
    source_product_id,
    target_product_id,
    combo_id,
    section_key,
    colour_pair,
    search_query,
    revenue_amount,
    metadata,
  } = req.body || {};

  const userId = getUserId(req);
  const sessionId = getSessionId(req);

  try {
    if (['product_view', 'search', 'cart_add', 'wishlist_add'].includes(event_type)) {
      await trackActivity({
        userId,
        sessionId,
        eventType: event_type,
        productId: product_id || source_product_id || null,
        searchQuery: search_query || null,
        metadata: metadata || {},
      });
    }
    if (['impression', 'click', 'outfit_view', 'outfit_add_to_cart', 'outfit_purchase', 'homepage_section_view'].includes(event_type)) {
      await trackRecommendationEvent({
        eventType: event_type,
        sourceProductId: source_product_id || product_id || null,
        targetProductId: target_product_id || null,
        comboId: combo_id || null,
        sectionKey: section_key || null,
        colourPair: colour_pair || null,
        userId,
        sessionId,
        revenueAmount: revenue_amount || 0,
        metadata: metadata || {},
      });
    }
    res.json({ tracked: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const clearHistory = async (req, res) => {
  try {
    const deleted = await clearCustomerHistory({
      userId: getUserId(req),
      sessionId: getSessionId(req),
    });
    res.json({ cleared: true, count: deleted });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Admin Configuration & Merchandising Studio Endpoints ──────────────────────

const getConfig = async (req, res) => {
  try {
    const cfg = await getRecommendationConfig(req.tenant?.business_id || req.user?.business_id || 1);
    res.json(cfg);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateConfig = async (req, res) => {
  const b = req.body || {};
  const businessId = req.tenant?.business_id || req.user?.business_id || 1;
  try {
    const resDb = await pool.query(
      `INSERT INTO src_recommendation_config (
         business_id, weight_colour, weight_category, weight_style, weight_occasion, weight_pattern, weight_preference,
         max_sections_pdp, items_per_section,
         enable_complete_look, enable_fbt, enable_similar, enable_recommended, enable_other_categories, enable_trending, enable_recently_viewed,
         updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
       ON CONFLICT (business_id) DO UPDATE SET
         weight_colour=$2, weight_category=$3, weight_style=$4, weight_occasion=$5, weight_pattern=$6, weight_preference=$7,
         max_sections_pdp=$8, items_per_section=$9,
         enable_complete_look=$10, enable_fbt=$11, enable_similar=$12, enable_recommended=$13, enable_other_categories=$14, enable_trending=$15, enable_recently_viewed=$16,
         updated_at=NOW()
       RETURNING *`,
      [
        businessId,
        Number(b.weight_colour ?? 35),
        Number(b.weight_category ?? 25),
        Number(b.weight_style ?? 15),
        Number(b.weight_occasion ?? 10),
        Number(b.weight_pattern ?? 5),
        Number(b.weight_preference ?? 10),
        Math.min(10, Math.max(1, Number(b.max_sections_pdp ?? 7))),
        Math.min(20, Math.max(2, Number(b.items_per_section ?? 8))),
        b.enable_complete_look !== false,
        b.enable_fbt !== false,
        b.enable_similar !== false,
        b.enable_recommended !== false,
        b.enable_other_categories !== false,
        b.enable_trending !== false,
        b.enable_recently_viewed !== false,
      ]
    );
    await invalidate('rec:catalog:*').catch(() => {});
    res.json({ message: 'Recommendation settings updated', config: resDb.rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const listAdminProductsAttributes = async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT p.id, p.title, p.price, p.discount_percent, p.gender, p.status,
              p.primary_colour, p.secondary_colour, p.colour_family, p.hex_colour,
              p.colour_temperature, p.pattern, p.fabric, p.style, p.occasion, p.available_colours,
              c.name AS category_name, c.slug AS category_slug,
              (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) AS primary_image
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.deleted_at IS NULL
       ORDER BY p.id DESC`
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateProductAttributes = async (req, res) => {
  const { productId } = req.params;
  const {
    primary_colour, secondary_colour, colour_family, hex_colour,
    colour_temperature, pattern, fabric, style, occasion, available_colours,
  } = req.body || {};

  try {
    const norm = normalizeColourEntry(primary_colour || hex_colour || 'Black', hex_colour);
    const resolvedHex = hex_colour || norm.hex;
    const rgb = hexToRgb(resolvedHex);
    const hsl = rgbToHsl(rgb);

    const r = await pool.query(
      `UPDATE src_products SET
         primary_colour = COALESCE($1, primary_colour),
         secondary_colour = $2,
         colour_family = COALESCE($3, colour_family),
         hex_colour = COALESCE($4, hex_colour),
         rgb_value = $5::jsonb,
         hsl_value = $6::jsonb,
         colour_temperature = COALESCE($7, colour_temperature),
         pattern = COALESCE($8, pattern),
         fabric = COALESCE($9, fabric),
         style = COALESCE($10, style),
         occasion = COALESCE($11, occasion),
         available_colours = COALESCE($12::jsonb, available_colours)
       WHERE id = $13 AND deleted_at IS NULL
       RETURNING *`,
      [
        primary_colour || norm.name,
        secondary_colour || null,
        colour_family || norm.family,
        resolvedHex,
        JSON.stringify(rgb),
        JSON.stringify(hsl),
        colour_temperature || norm.temp,
        pattern || null,
        fabric || null,
        style || null,
        occasion || null,
        available_colours ? JSON.stringify(available_colours) : null,
        productId,
      ]
    );
    if (!r.rows.length) return res.status(404).json({ message: 'Product not found' });
    await invalidate('rec:catalog:*').catch(() => {});
    res.json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const autoClassifyProducts = async (req, res) => {
  try {
    const onlyMissing = req.body?.only_missing === true;
    const updated = await autoClassifyCatalogProducts({ onlyMissing });
    res.json({ message: `Classified ${updated.length} products`, count: updated.length, products: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getRelationships = async (req, res) => {
  try {
    const rows = await listManualRelationships({
      sourceProductId: req.query.source_product_id,
      type: req.query.type,
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createRelationship = async (req, res) => {
  try {
    const { source_product_id, target_product_id, relationship_type, priority, notes } = req.body || {};
    if (!source_product_id || !target_product_id) {
      return res.status(400).json({ message: 'source_product_id and target_product_id are required' });
    }
    const row = await upsertManualRelationship({
      sourceProductId: source_product_id,
      targetProductId: target_product_id,
      relationshipType: relationship_type || 'complementary',
      priority: priority || 100,
      notes,
      createdBy: req.user.id,
    });
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const removeRelationship = async (req, res) => {
  try {
    await deleteManualRelationship(req.params.id);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const listOutfits = async (req, res) => {
  try {
    const combos = await pool.query(`SELECT * FROM src_outfit_combos ORDER BY priority DESC, id DESC`).catch(err => {
      if (err.message.includes('does not exist')) return { rows: [] };
      throw err;
    });
    if (!combos.rows.length) return res.json([]);
    const items = await pool.query(
      `SELECT ci.*, p.title, p.price, p.discount_percent,
              (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) AS primary_image
       FROM src_outfit_combo_items ci
       JOIN src_products p ON p.id = ci.product_id
       ORDER BY ci.sort_order ASC`
    ).catch(() => ({ rows: [] }));
    const enriched = combos.rows.map(c => ({
      ...c,
      items: items.rows.filter(i => i.combo_id === c.id),
    }));
    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const saveOutfit = async (req, res) => {
  const { id } = req.params;
  const { name, occasion, style, primary_product_id, description, discount_type, discount_value, is_active, priority, product_ids = [] } = req.body || {};
  if (!name || !Array.isArray(product_ids) || product_ids.length < 2) {
    return res.status(400).json({ message: 'Outfit name and at least 2 products are required' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const slug = String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
    let combo;
    if (id) {
      const u = await client.query(
        `UPDATE src_outfit_combos SET name=$1, slug=$2, occasion=$3, style=$4, primary_product_id=$5, description=$6,
           discount_type=$7, discount_value=$8, is_active=$9, priority=$10, updated_at=NOW()
         WHERE id=$11 RETURNING *`,
        [name, slug, occasion || 'Casual', style || 'Smart Casual', primary_product_id || product_ids[0], description || null,
         discount_type || 'percent', Number(discount_value ?? 10), is_active !== false, Number(priority || 10), id]
      );
      combo = u.rows[0];
      await client.query('DELETE FROM src_outfit_combo_items WHERE combo_id=$1', [id]);
    } else {
      const ins = await client.query(
        `INSERT INTO src_outfit_combos (name, slug, occasion, style, primary_product_id, description, discount_type, discount_value, is_active, priority, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [name, slug, occasion || 'Casual', style || 'Smart Casual', primary_product_id || product_ids[0], description || null,
         discount_type || 'percent', Number(discount_value ?? 10), is_active !== false, Number(priority || 10), req.user.id]
      );
      combo = ins.rows[0];
    }
    for (let i = 0; i < product_ids.length; i++) {
      const pid = parseInt(product_ids[i], 10);
      await client.query(
        `INSERT INTO src_outfit_combo_items (combo_id, product_id, role_label, sort_order, is_required)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [combo.id, pid, i === 0 ? 'Hero Piece' : `Piece ${i + 1}`, i + 1, i === 0]
      );
    }
    await client.query('COMMIT');
    res.status(id ? 200 : 201).json(combo);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

const deleteOutfit = async (req, res) => {
  try {
    await pool.query('DELETE FROM src_outfit_combos WHERE id=$1', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const listComboDiscounts = async (req, res) => {
  try {
    const r = await pool.query(`SELECT * FROM src_combo_discounts ORDER BY min_items ASC, priority DESC`);
    res.json(r.rows);
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      return res.json([]); // Table not yet created on this DB — return empty safely
    }
    res.status(500).json({ message: err.message });
  }
};

const saveComboDiscount = async (req, res) => {
  const { id } = req.params;
  const { name, min_items, discount_type, discount_value, is_active, priority } = req.body || {};
  if (!name || !min_items) return res.status(400).json({ message: 'Name and min_items required' });
  try {
    if (id) {
      const u = await pool.query(
        `UPDATE src_combo_discounts SET name=$1, min_items=$2, discount_type=$3, discount_value=$4, is_active=$5, priority=$6 WHERE id=$7 RETURNING *`,
        [name, Number(min_items), discount_type || 'percent', Number(discount_value || 0), is_active !== false, Number(priority || 10), id]
      );
      return res.json(u.rows[0]);
    }
    const ins = await pool.query(
      `INSERT INTO src_combo_discounts (name, min_items, discount_type, discount_value, is_active, priority) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [name, Number(min_items), discount_type || 'percent', Number(discount_value || 0), is_active !== false, Number(priority || 10)]
    );
    res.status(201).json(ins.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const deleteComboDiscount = async (req, res) => {
  try {
    await pool.query('DELETE FROM src_combo_discounts WHERE id=$1', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getAnalytics = async (req, res) => {
  try {
    const data = await getAnalyticsSummary({ days: req.query.days || 30 });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = {
  getProductRecs,
  getSectionPaginated,
  getOutfits,
  previewOutfitPrice,
  addOutfitBundleToCart,
  getPersonalized,
  trackEvent,
  clearHistory,
  getConfig,
  updateConfig,
  listAdminProductsAttributes,
  updateProductAttributes,
  autoClassifyProducts,
  getRelationships,
  createRelationship,
  removeRelationship,
  listOutfits,
  saveOutfit,
  deleteOutfit,
  listComboDiscounts,
  saveComboDiscount,
  deleteComboDiscount,
  getAnalytics,
};

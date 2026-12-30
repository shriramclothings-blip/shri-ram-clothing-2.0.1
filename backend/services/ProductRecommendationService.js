/**
 * ProductRecommendationService
 * Core fashion recommendation orchestrator combining:
 *  - Manual admin priority pairings
 *  - Colour Compatibility Service (0..100 weighted colour theory)
 *  - Dynamic DB-aware Category Compatibility Matrix
 *  - Historical co-purchase analysis (FBT)
 *  - Customer & guest personalized signals
 *  - Strict cross-section deduplication + configurable limits
 *  - Real database-backed analytics & attribution
 */

const { pool } = require('../config/db');
const { cached, invalidate } = require('./cacheService');
const { inferProductAttributes, scorePair } = require('./ColourCompatibilityService');
const { getCategoryCompatibilityScore, getManualTargetsForProduct } = require('./ProductRelationshipService');
const { getCustomerProfile } = require('./CustomerPreferenceService');
const { buildOutfitsForProduct, enrichOutfitPiece } = require('./OutfitCombinationService');
const { getResolvedCategorySettings } = require('../controllers/homepageController');

const DEFAULT_REC_CONFIG = {
  business_id: 1,
  weight_colour: 35,
  weight_category: 25,
  weight_style: 15,
  weight_occasion: 10,
  weight_pattern: 5,
  weight_preference: 10,
  max_sections_pdp: 7,
  items_per_section: 8,
  enable_complete_look: true,
  enable_fbt: true,
  enable_similar: true,
  enable_recommended: true,
  enable_other_categories: true,
  enable_trending: true,
  enable_recently_viewed: true,
};

async function getRecommendationConfig(businessId = 1) {
  try {
    const res = await pool.query(
      `SELECT * FROM src_recommendation_config WHERE business_id = $1 LIMIT 1`,
      [businessId || 1]
    );
    if (res.rows.length) return res.rows[0];
    return { ...DEFAULT_REC_CONFIG, business_id: businessId || 1 };
  } catch (err) {
    // Table may not exist yet on this database â€” return safe defaults
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[RecommendationService] src_recommendation_config table missing â€” using defaults. Run migrations to fix.');
      // Trigger background broadcast migration
      try {
        const { broadcastMigrations } = require('../migrations/broadcastMigrations');
        broadcastMigrations().catch(() => {});
      } catch {}
    }
    return { ...DEFAULT_REC_CONFIG, business_id: businessId || 1 };
  }
}

async function getDisabledGenders(businessId = null) {
  const cs = await getResolvedCategorySettings(businessId);
  if (cs.is_multi_category) return [];
  const disabled = [];
  if (!cs.men_enabled) disabled.push('men');
  if (!cs.women_enabled) disabled.push('women');
  for (const seg of cs.segments || []) {
    if (seg && seg.enabled === false && seg.slug && !disabled.includes(seg.slug)) {
      disabled.push(String(seg.slug).toLowerCase());
    }
  }
  return disabled;
}

async function loadActiveCatalog(disabledGenders = [], businessId = 1) {
  const effBizId = Number(businessId) || 1;
  const key = `rec:catalog:b${effBizId}:${disabledGenders.join(',') || 'all'}`;
  return cached(key, 60, async () => {
    const params = [effBizId];
    let extra = '';
    if (disabledGenders.length) {
      params.push(disabledGenders);
      extra = ` AND (p.gender IS NULL OR LOWER(p.gender) != ALL($2)) AND (c.gender IS NULL OR LOWER(c.gender) != ALL($2))`;
    }
    const res = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) AS primary_image,
        (SELECT COALESCE(json_agg(json_build_object('id', v.id, 'size', v.size, 'stock', v.stock, 'extra_price', v.extra_price) ORDER BY v.id), '[]'::json)
         FROM src_product_variants v WHERE v.product_id=p.id) AS variants,
        (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews WHERE product_id=p.id AND is_hidden=FALSE) AS avg_rating,
        (SELECT COUNT(*)::int FROM src_reviews WHERE product_id=p.id AND is_hidden=FALSE) AS review_count
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.deleted_at IS NULL AND p.status = 'approved' AND p.business_id = $1${extra}
       ORDER BY p.is_featured DESC, p.is_trending DESC, p.views DESC, p.id DESC`,
      params
    );
    return res.rows;
  });
}

/**
 * Populate & persist structured colour/pattern/fabric/style/occasion fields on src_products.
 */
async function autoClassifyCatalogProducts({ onlyMissing = false, productId = null } = {}) {
  const conds = ['p.deleted_at IS NULL'];
  const vals = [];
  if (productId) {
    vals.push(productId);
    conds.push(`p.id = $${vals.length}`);
  } else if (onlyMissing) {
    conds.push(`(p.primary_colour IS NULL OR p.hex_colour IS NULL OR p.style IS NULL)`);
  }

  const res = await pool.query(
    `SELECT p.*, c.slug AS category_slug, c.name AS category_name
     FROM src_products p LEFT JOIN src_categories c ON c.id = p.category_id
     WHERE ${conds.join(' AND ')}`,
    vals
  );

  const updated = [];
  for (const p of res.rows) {
    // Pass raw title/cat without pre-existing fields if onlyMissing is false
    const seed = onlyMissing ? p : { id: p.id, title: p.title, description: p.description, category_slug: p.category_slug, category_name: p.category_name };
    const attrs = inferProductAttributes(seed);
    await pool.query(
      `UPDATE src_products SET
         primary_colour = $1,
         secondary_colour = $2,
         colour_family = $3,
         hex_colour = $4,
         rgb_value = $5::jsonb,
         hsl_value = $6::jsonb,
         colour_temperature = $7,
         pattern = $8,
         fabric = $9,
         style = $10,
         occasion = $11,
         available_colours = $12::jsonb
       WHERE id = $13`,
      [
        attrs.primary_colour,
        attrs.secondary_colour,
        attrs.colour_family,
        attrs.hex_colour,
        JSON.stringify(attrs.rgb_value),
        JSON.stringify(attrs.hsl_value),
        attrs.colour_temperature,
        attrs.pattern,
        attrs.fabric,
        attrs.style,
        attrs.occasion,
        JSON.stringify(attrs.available_colours),
        p.id,
      ]
    );
    updated.push({ id: p.id, title: p.title, primary_colour: attrs.primary_colour, hex_colour: attrs.hex_colour, style: attrs.style, occasion: attrs.occasion });
  }
  await invalidate('rec:catalog:*').catch(() => {});
  return updated;
}

function formatScoredCard(product, scoreInfo = null, extra = {}) {
  const enriched = enrichOutfitPiece(product, scoreInfo, extra.role_label || product.category_name);
  return {
    ...enriched,
    ...extra,
    image_url: enriched.primary_image,
  };
}

async function getProductRecommendations(productId, { userId = null, sessionId = null, businessId = null } = {}) {
  const numId = parseInt(productId, 10);
  if (!numId) throw Object.assign(new Error('Invalid product ID'), { status: 400 });

  const [config, disabledGenders, customerPrefs, manualRels, fbtOrderRes] = await Promise.all([
    getRecommendationConfig(businessId || 1),
    getDisabledGenders(businessId),
    getCustomerProfile({ userId, sessionId }),
    getManualTargetsForProduct(numId).catch(() => []),
    pool.query(
      `SELECT oi2.product_id, COUNT(*)::int AS pair_count
       FROM src_order_items oi1
       JOIN src_order_items oi2 ON oi1.order_id = oi2.order_id AND oi1.product_id != oi2.product_id
       WHERE oi1.product_id = $1
       GROUP BY oi2.product_id
       ORDER BY pair_count DESC
       LIMIT 12`,
      [numId]
    ).catch(() => ({ rows: [] })),
  ]);

  const effBizId = Number(businessId) || 1;
  const catalog = await loadActiveCatalog(disabledGenders, effBizId);
  let sourceProduct = catalog.find(p => Number(p.id) === numId);
  if (!sourceProduct) {
    const fallbackRes = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) AS primary_image,
        (SELECT COALESCE(json_agg(json_build_object('id', v.id, 'size', v.size, 'stock', v.stock, 'extra_price', v.extra_price)), '[]'::json)
         FROM src_product_variants v WHERE v.product_id=p.id) AS variants
       FROM src_products p LEFT JOIN src_categories c ON c.id=p.category_id
       WHERE p.id=$1 AND p.business_id=$2 AND p.deleted_at IS NULL LIMIT 1`,
      [numId, effBizId]
    );
    sourceProduct = fallbackRes.rows[0];
  }
  if (!sourceProduct) throw Object.assign(new Error('Product not found'), { status: 404 });

  const limit = Math.max(4, Math.min(16, Number(config.items_per_section || 8)));
  const maxSections = Math.max(1, Math.min(10, Number(config.max_sections_pdp || 7)));
  const byId = new Map(catalog.map(p => [Number(p.id), p]));
  const fbtCounts = new Map(fbtOrderRes.rows.map(r => [Number(r.product_id), Number(r.pair_count)]));

  // Score all other active products once cleanly
  const otherCatalog = catalog.filter(p => Number(p.id) !== numId);
  const scoredAll = otherCatalog.map(target => {
    const catRes = getCategoryCompatibilityScore(sourceProduct, target);
    const fullScore = scorePair(sourceProduct, target, {
      categoryScore: catRes.score,
      weights: config,
      customerPrefs,
    });
    return {
      product: target,
      catRes,
      scoreInfo: fullScore,
      isSameCategory: Number(target.category_id) === Number(sourceProduct.category_id),
      fbtCount: fbtCounts.get(Number(target.id)) || 0,
    };
  });

  const manualByType = (type) =>
    manualRels
      .filter(r => !type || r.relationship_type === type)
      .map(r => byId.get(Number(r.target_product_id)))
      .filter(Boolean);

  // Build Complete Your Look (uses its own multi-item combo pool)
  const manualLookIds = manualRels
    .filter(r => r.relationship_type === 'complete_look' || r.relationship_type === 'complementary')
    .map(r => Number(r.target_product_id));

  const completeLook = config.enable_complete_look !== false
    ? await buildOutfitsForProduct(sourceProduct, catalog, {
        weights: config,
        customerPrefs,
        manualTargetIds: manualLookIds,
      })
    : { outfits: [], combo_discounts: [], replacement_candidates: [] };

  const sections = [];
  const usedAcrossCards = new Set([numId]);

  const pickUnique = (candidates, count = limit, allowFallbackReuse = false) => {
    const picked = [];
    const seenLocal = new Set();
    for (const item of candidates) {
      const pid = Number(item.product.id);
      if (seenLocal.has(pid)) continue;
      if (!allowFallbackReuse && usedAcrossCards.has(pid)) continue;
      seenLocal.add(pid);
      usedAcrossCards.add(pid);
      picked.push(formatScoredCard(item.product, item.scoreInfo, item.extra || {}));
      if (picked.length >= count) break;
    }
    // If strict dedup left section sparse (<3 items) on small catalogs, allow cross-section backfill without local duplicates
    if (picked.length < Math.min(4, count) && !allowFallbackReuse) {
      for (const item of candidates) {
        const pid = Number(item.product.id);
        if (pid === numId || seenLocal.has(pid)) continue;
        seenLocal.add(pid);
        picked.push(formatScoredCard(item.product, item.scoreInfo, item.extra || {}));
        if (picked.length >= Math.min(4, count)) break;
      }
    }
    return picked;
  };

  // Section 02: FREQUENTLY BOUGHT TOGETHER (Manual FBT + Order co-purchase + Cross-category complementary)
  if (config.enable_fbt !== false) {
    const fbtManual = manualByType('fbt').map(p => ({
      product: p,
      scoreInfo: scoredAll.find(s => Number(s.product.id) === Number(p.id))?.scoreInfo || null,
      extra: { source: 'manual_fbt' },
    }));
    const fbtAlgo = [...scoredAll]
      .filter(x => !x.isSameCategory || x.fbtCount > 0)
      .sort((a, b) => (b.fbtCount * 20 + b.scoreInfo.score) - (a.fbtCount * 20 + a.scoreInfo.score))
      .map(x => ({ product: x.product, scoreInfo: x.scoreInfo, extra: { fbt_orders: x.fbtCount } }));
    const items = pickUnique([...fbtManual, ...fbtAlgo], limit);
    if (items.length) {
      sections.push({
        key: 'fbt',
        title: 'Frequently Bought Together',
        eyebrow: 'Smart Pairings',
        subtitle: 'Complementary pieces curated by colour harmony and shopper pairings',
        view_all_link: '/shop?sort=popular',
        items,
      });
    }
  }

  // Section 03: SIMILAR PRODUCTS (Manual similar + same category)
  if (config.enable_similar !== false) {
    const simManual = manualByType('similar').map(p => ({
      product: p,
      scoreInfo: scoredAll.find(s => Number(s.product.id) === Number(p.id))?.scoreInfo || null,
      extra: { source: 'manual_similar' },
    }));
    const simAlgo = [...scoredAll]
      .filter(x => x.isSameCategory)
      .sort((a, b) => b.scoreInfo.style_score - a.scoreInfo.style_score || b.scoreInfo.score - a.scoreInfo.score)
      .map(x => ({ product: x.product, scoreInfo: x.scoreInfo }));
    const items = pickUnique([...simManual, ...simAlgo], limit);
    if (items.length) {
      sections.push({
        key: 'similar',
        title: sourceProduct.category_name ? `More in ${sourceProduct.category_name}` : 'Similar Styles',
        eyebrow: 'Similar Products',
        subtitle: 'Alternative silhouettes, patterns, and colours in this category',
        view_all_link: sourceProduct.category_slug
          ? `/shop?category=${encodeURIComponent(sourceProduct.category_slug)}${sourceProduct.gender ? `&gender=${sourceProduct.gender}` : ''}`
          : '/shop',
        items,
      });
    }
  }

  // Section 04: RECOMMENDED FOR YOU (Weighted score + Customer preferences)
  if (config.enable_recommended !== false) {
    const compManual = manualByType('complementary').map(p => ({
      product: p,
      scoreInfo: scoredAll.find(s => Number(s.product.id) === Number(p.id))?.scoreInfo || null,
      extra: { source: 'manual_priority' },
    }));
    const recAlgo = [...scoredAll]
      .sort((a, b) => (b.scoreInfo.score + b.scoreInfo.preference_score * 0.25) - (a.scoreInfo.score + a.scoreInfo.preference_score * 0.25))
      .map(x => ({ product: x.product, scoreInfo: x.scoreInfo }));
    const items = pickUnique([...compManual, ...recAlgo], limit);
    if (items.length) {
      sections.push({
        key: 'recommended',
        title: 'Recommended For You',
        eyebrow: 'Colour & Style Match',
        subtitle: 'Tailored around colour compatibility and your browsing preferences',
        view_all_link: '/shop',
        items,
      });
    }
  }

  // Section 05: EXPLORE OTHER CATEGORIES (Strict diversity across other active DB categories)
  if (config.enable_other_categories !== false) {
    const crossByCat = new Map();
    const crossCandidates = [];
    for (const x of [...scoredAll].filter(s => !s.isSameCategory).sort((a, b) => b.scoreInfo.score - a.scoreInfo.score)) {
      const cid = Number(x.product.category_id || 0);
      const countInCat = crossByCat.get(cid) || 0;
      if (countInCat < 3) {
        crossByCat.set(cid, countInCat + 1);
        crossCandidates.push({ product: x.product, scoreInfo: x.scoreInfo });
      }
    }
    const items = pickUnique(crossCandidates, limit);
    if (items.length) {
      sections.push({
        key: 'explore_other',
        title: 'Explore Other Categories',
        eyebrow: 'Cross-Category Discovery',
        subtitle: 'Complete your wardrobe across shirts, tees, denim, and essentials',
        view_all_link: '/shop',
        items,
      });
    }
  }

  // Section 06: TRENDING COLLECTIONS
  if (config.enable_trending !== false) {
    const trendingAlgo = [...scoredAll]
      .sort((a, b) => {
        const ta = (a.product.is_trending ? 40 : 0) + Math.min(30, Number(a.product.views || 0) / 5);
        const tb = (b.product.is_trending ? 40 : 0) + Math.min(30, Number(b.product.views || 0) / 5);
        return (tb + b.scoreInfo.score * 0.4) - (ta + a.scoreInfo.score * 0.4);
      })
      .map(x => ({ product: x.product, scoreInfo: x.scoreInfo }));
    const items = pickUnique(trendingAlgo, limit);
    if (items.length) {
      sections.push({
        key: 'trending',
        title: 'Trending Collections',
        eyebrow: 'In Demand Now',
        subtitle: 'Popular Shri Ram Clothings styles trending across shoppers',
        view_all_link: '/shop?sort=popular',
        items,
      });
    }
  }

  // Section 07: RECENTLY VIEWED PRODUCTS (Real browsing history, deduped against current product)
  if (config.enable_recently_viewed !== false && customerPrefs.recentlyViewedIds?.length) {
    const recentItems = customerPrefs.recentlyViewedIds
      .filter(rid => Number(rid) !== numId && byId.has(Number(rid)))
      .slice(0, limit)
      .map(rid => {
        const p = byId.get(Number(rid));
        const sc = scoredAll.find(s => Number(s.product.id) === Number(rid))?.scoreInfo || null;
        return formatScoredCard(p, sc);
      });
    if (recentItems.length) {
      sections.push({
        key: 'recently_viewed',
        title: 'Recently Viewed Products',
        eyebrow: 'Pick Up Where You Left Off',
        subtitle: 'Items from your recent browsing session',
        view_all_link: '/shop',
        items: recentItems,
      });
    }
  }

  // Respect admin max_sections_pdp (note: complete_look counts as section #1 if enabled)
  const remainingSlots = config.enable_complete_look !== false ? Math.max(0, maxSections - 1) : maxSections;
  const srcEnriched = formatScoredCard(sourceProduct, null);

  return {
    product: srcEnriched,
    complete_look: completeLook,
    sections: sections.slice(0, remainingSlots),
    config: {
      max_sections_pdp: Number(config.max_sections_pdp || 7),
      items_per_section: limit,
    },
  };
}

async function getPersonalizedFeed({ userId = null, sessionId = null, businessId = null, limit = 8 } = {}) {
  const [disabledGenders, profile, config] = await Promise.all([
    getDisabledGenders(businessId),
    getCustomerProfile({ userId, sessionId }),
    getRecommendationConfig(businessId || 1),
  ]);
  const catalog = await loadActiveCatalog(disabledGenders, Number(businessId) || 1);
  const byId = new Map(catalog.map(p => [Number(p.id), p]));

  const recentlyViewed = (profile.recentlyViewedIds || [])
    .map(id => byId.get(Number(id)))
    .filter(Boolean)
    .slice(0, limit)
    .map(p => formatScoredCard(p));

  const recentSet = new Set(recentlyViewed.map(p => Number(p.id)));
  const recommended = catalog
    .filter(p => !profile.purchasedIds?.includes(p.id))
    .map(p => {
      const attrs = inferProductAttributes(p);
      let affinity = p.is_featured ? 15 : 0;
      if (p.is_trending) affinity += 12;
      if (profile.preferredCategoryIds?.includes(Number(p.category_id))) affinity += 35;
      if (profile.preferredColours?.includes(attrs.colour_family)) affinity += 28;
      if (profile.searchTerms?.some(q => String(p.title || '').toLowerCase().includes(q.toLowerCase()))) affinity += 22;
      return { p, attrs, affinity };
    })
    .sort((a, b) => b.affinity - a.affinity)
    .slice(0, limit)
    .map(({ p }) => formatScoredCard(p));

  const basedOnInterests = catalog
    .filter(p => !recentSet.has(Number(p.id)))
    .filter(p => {
      if (!profile.preferredCategoryIds?.length && !profile.preferredColours?.length) return p.is_trending || p.is_featured;
      const attrs = inferProductAttributes(p);
      return profile.preferredCategoryIds?.includes(Number(p.category_id)) || profile.preferredColours?.includes(attrs.colour_family);
    })
    .slice(0, limit)
    .map(p => formatScoredCard(p));

  return {
    is_guest: !userId,
    preferences_summary: {
      preferred_categories_count: profile.preferredCategoryIds.length,
      preferred_colours: profile.preferredColours.slice(0, 4),
      avg_price: profile.avgPrice,
    },
    recently_viewed: recentlyViewed,
    recommended_for_you: recommended,
    based_on_interests: basedOnInterests,
    weights: config,
  };
}

async function trackRecommendationEvent({
  eventType,
  sourceProductId = null,
  targetProductId = null,
  comboId = null,
  sectionKey = null,
  colourPair = null,
  userId = null,
  sessionId = null,
  revenueAmount = 0,
  metadata = {},
}) {
  if (!eventType) return null;
  const r = await pool.query(
    `INSERT INTO src_recommendation_events
       (event_type, source_product_id, target_product_id, combo_id, section_key, colour_pair, user_id, session_id, revenue_amount, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
     RETURNING id`,
    [
      String(eventType).slice(0, 50),
      sourceProductId || null,
      targetProductId || null,
      comboId || null,
      sectionKey ? String(sectionKey).slice(0, 60) : null,
      colourPair ? String(colourPair).slice(0, 120) : null,
      userId || null,
      sessionId ? String(sessionId).slice(0, 120) : null,
      Number(revenueAmount || 0),
      JSON.stringify(metadata || {}),
    ]
  ).catch(() => ({ rows: [] }));
  return r.rows[0]?.id || null;
}

async function getAnalyticsSummary({ days = 30 } = {}) {
  const safeDays = Math.min(365, Math.max(1, Number(days) || 30));
  const since = new Date(Date.now() - safeDays * 86400 * 1000).toISOString();

  const EMPTY = {
    period_days: safeDays,
    summary: { impressions: 0, clicks: 0, ctr_percent: 0, outfit_views: 0, outfit_add_to_cart: 0, outfit_purchases: 0, outfit_conversion_percent: 0, attributed_revenue: 0 },
    section_performance: [], popular_colour_combinations: [], popular_product_pairings: [], top_combos: [],
  };

  try {
    const [totalsRes, sectionsRes, colourPairsRes, pairingsRes, combosRes] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
           COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
           COUNT(*) FILTER (WHERE event_type = 'outfit_view')::int AS outfit_views,
           COUNT(*) FILTER (WHERE event_type = 'outfit_add_to_cart')::int AS outfit_add_to_cart,
           COUNT(*) FILTER (WHERE event_type = 'outfit_purchase')::int AS outfit_purchases,
           COALESCE(SUM(revenue_amount) FILTER (WHERE event_type IN ('outfit_purchase','purchase_attributed')),0)::numeric(12,2) AS attributed_revenue
         FROM src_recommendation_events WHERE created_at >= $1`, [since]
      ).catch(() => ({ rows: [{}] })),
      pool.query(
        `SELECT section_key,
           COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
           COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
           COUNT(*) FILTER (WHERE event_type = 'outfit_add_to_cart')::int AS add_to_cart
         FROM src_recommendation_events
         WHERE created_at >= $1 AND section_key IS NOT NULL
         GROUP BY section_key ORDER BY clicks DESC`, [since]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT colour_pair,
           COUNT(*)::int AS events,
           COUNT(*) FILTER (WHERE event_type IN ('outfit_add_to_cart','outfit_purchase','click'))::int AS engagements
         FROM src_recommendation_events
         WHERE created_at >= $1 AND colour_pair IS NOT NULL AND colour_pair != ''
         GROUP BY colour_pair ORDER BY engagements DESC LIMIT 10`, [since]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT e.source_product_id, sp.title AS source_title, e.target_product_id, tp.title AS target_title, COUNT(*)::int AS events
         FROM src_recommendation_events e
         LEFT JOIN src_products sp ON sp.id = e.source_product_id
         LEFT JOIN src_products tp ON tp.id = e.target_product_id
         WHERE e.created_at >= $1 AND e.source_product_id IS NOT NULL AND e.target_product_id IS NOT NULL
         GROUP BY e.source_product_id, sp.title, e.target_product_id, tp.title
         ORDER BY events DESC LIMIT 10`, [since]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT c.id, c.name, c.occasion,
           COUNT(e.id)::int AS interactions,
           COUNT(*) FILTER (WHERE e.event_type = 'outfit_add_to_cart')::int AS cart_adds,
           COALESCE(SUM(e.revenue_amount),0)::numeric(12,2) AS revenue
         FROM src_outfit_combos c
         LEFT JOIN src_recommendation_events e ON e.combo_id = c.id AND e.created_at >= $1
         GROUP BY c.id ORDER BY cart_adds DESC LIMIT 10`, [since]
      ).catch(() => ({ rows: [] })),
    ]);

    const t = totalsRes.rows[0] || {};
    const ctr = t.impressions > 0 ? Number(((t.clicks / t.impressions) * 100).toFixed(2)) : 0;
    const outfitConv = t.outfit_views > 0 ? Number(((t.outfit_add_to_cart / t.outfit_views) * 100).toFixed(2)) : 0;

    return {
      period_days: safeDays,
      summary: {
        impressions: t.impressions || 0, clicks: t.clicks || 0, ctr_percent: ctr,
        outfit_views: t.outfit_views || 0, outfit_add_to_cart: t.outfit_add_to_cart || 0,
        outfit_purchases: t.outfit_purchases || 0, outfit_conversion_percent: outfitConv,
        attributed_revenue: Number(t.attributed_revenue || 0),
      },
      section_performance: sectionsRes.rows,
      popular_colour_combinations: colourPairsRes.rows,
      popular_product_pairings: pairingsRes.rows,
      top_combos: combosRes.rows,
    };
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[ProductRecommendationService] Analytics tables missing on this DB — returning zeros. Migrations will fix this.');
    }
    return EMPTY;
  }
}

module.exports = {
  getRecommendationConfig,
  loadActiveCatalog,
  autoClassifyCatalogProducts,
  getProductRecommendations,
  getPersonalizedFeed,
  trackRecommendationEvent,
  getAnalyticsSummary,
};

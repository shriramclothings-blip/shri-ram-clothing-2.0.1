/**
 * CustomerPreferenceService
 * Tracks registered & guest browsing, searches, cart & wishlist preferences
 * for personalized product discovery while supporting privacy & retention clearing.
 */

const { pool } = require('../config/db');
const { inferProductAttributes } = require('./ColourCompatibilityService');

async function trackActivity({
  userId = null,
  sessionId = null,
  eventType = 'product_view',
  productId = null,
  categoryId = null,
  colourFamily = null,
  price = null,
  searchQuery = null,
  metadata = {},
}) {
  if (!userId && !sessionId) return null;
  try {
    let resolvedCatId = categoryId;
    let resolvedColour = colourFamily;
    let resolvedPrice = price;

    if (productId && (!resolvedCatId || !resolvedColour || !resolvedPrice)) {
      const pRes = await pool.query(
        `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.category_id,
                p.primary_colour, p.colour_family, p.hex_colour, c.slug AS category_slug
         FROM src_products p
         LEFT JOIN src_categories c ON c.id = p.category_id
         WHERE p.id = $1 AND p.deleted_at IS NULL LIMIT 1`,
        [productId]
      );
      if (pRes.rows.length) {
        const prod = pRes.rows[0];
        const attrs = inferProductAttributes(prod);
        resolvedCatId = resolvedCatId || prod.category_id;
        resolvedColour = resolvedColour || attrs.colour_family;
        resolvedPrice = resolvedPrice ?? Number(prod.discount_percent > 0 ? prod.price * (1 - prod.discount_percent / 100) : prod.price);
      } else {
        productId = null;
      }
    }

    const res = await pool.query(
      `INSERT INTO src_customer_activity
         (user_id, session_id, event_type, product_id, category_id, colour_family, price, search_query, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
       RETURNING id`,
      [
        userId || null,
        sessionId ? String(sessionId).slice(0, 120) : null,
        String(eventType || 'product_view').slice(0, 40),
        productId || null,
        resolvedCatId || null,
        resolvedColour || null,
        resolvedPrice !== null && resolvedPrice !== undefined ? Number(resolvedPrice) : null,
        searchQuery ? String(searchQuery).slice(0, 200) : null,
        JSON.stringify(metadata || {}),
      ]
    );
    return res.rows[0]?.id || null;
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      // Table missing on this DB — trigger background migration broadcast
      console.warn('[CustomerPreferenceService] src_customer_activity table missing — activity not recorded. Triggering migration...');
      try {
        const { broadcastMigrations } = require('../migrations/broadcastMigrations');
        broadcastMigrations().catch(() => {});
      } catch {}
    }
    // Always non-fatal — analytics must never break the main request
    return null;
  }
}

async function getCustomerProfile({ userId = null, sessionId = null } = {}) {
  if (!userId && !sessionId) {
    return {
      preferredCategoryIds: [],
      preferredColours: [],
      avgPrice: 0,
      recentlyViewedIds: [],
      searchTerms: [],
      purchasedIds: [],
    };
  }

  const cond = userId && sessionId
    ? `(user_id = $1 OR session_id = $2)`
    : (userId ? `user_id = $1` : `session_id = $1`);
  const vals = userId && sessionId ? [userId, sessionId] : [userId || sessionId];

  const [activityRes, orderRes, wishRes, cartRes] = await Promise.all([
    pool.query(
      `SELECT event_type, product_id, category_id, colour_family, price, search_query, created_at
       FROM src_customer_activity
       WHERE ${cond}
       ORDER BY created_at DESC
       LIMIT 80`,
      vals
    ).catch(() => ({ rows: [] })),
    userId
      ? pool.query(
          `SELECT oi.product_id, oi.price, p.category_id, p.colour_family
           FROM src_order_items oi
           JOIN src_orders o ON o.id = oi.order_id
           LEFT JOIN src_products p ON p.id = oi.product_id
           WHERE o.user_id = $1
           ORDER BY o.created_at DESC
           LIMIT 30`,
          [userId]
        ).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    userId
      ? pool.query(
          `SELECT w.product_id, p.category_id, p.colour_family, p.price
           FROM src_wishlists w
           JOIN src_products p ON p.id = w.product_id
           WHERE w.user_id = $1 AND p.deleted_at IS NULL
           LIMIT 30`,
          [userId]
        ).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    userId
      ? pool.query(
          `SELECT c.product_id, p.category_id, p.colour_family, p.price
           FROM src_cart c
           JOIN src_products p ON p.id = c.product_id
           WHERE c.user_id = $1 AND p.deleted_at IS NULL`,
          [userId]
        ).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
  ]);

  const catScores = new Map();
  const colourScores = new Map();
  const prices = [];
  const recentlyViewedIds = [];
  const seenRecent = new Set();
  const searchTerms = [];
  const purchasedIds = [];

  const bump = (map, key, weight) => {
    if (!key) return;
    map.set(key, (map.get(key) || 0) + weight);
  };

  for (const row of activityRes.rows) {
    const w = row.event_type === 'cart_add' ? 4 : row.event_type === 'wishlist_add' ? 3 : 1;
    if (row.category_id) bump(catScores, Number(row.category_id), w);
    if (row.colour_family) bump(colourScores, row.colour_family, w);
    if (row.price > 0) prices.push(Number(row.price));
    if (row.product_id && row.event_type === 'product_view' && !seenRecent.has(row.product_id)) {
      seenRecent.add(row.product_id);
      recentlyViewedIds.push(row.product_id);
    }
    if (row.search_query && !searchTerms.includes(row.search_query)) {
      searchTerms.push(row.search_query);
    }
  }

  for (const row of orderRes.rows) {
    if (row.product_id) purchasedIds.push(row.product_id);
    bump(catScores, Number(row.category_id), 5);
    bump(colourScores, row.colour_family, 5);
    if (row.price > 0) prices.push(Number(row.price));
  }

  for (const row of [...wishRes.rows, ...cartRes.rows]) {
    bump(catScores, Number(row.category_id), 3);
    bump(colourScores, row.colour_family, 3);
    if (row.price > 0) prices.push(Number(row.price));
  }

  const preferredCategoryIds = [...catScores.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const preferredColours = [...colourScores.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const avgPrice = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;

  return {
    preferredCategoryIds,
    preferredColours,
    avgPrice,
    recentlyViewedIds: recentlyViewedIds.slice(0, 20),
    searchTerms: searchTerms.slice(0, 10),
    purchasedIds,
  };
}

async function clearCustomerHistory({ userId = null, sessionId = null } = {}) {
  if (!userId && !sessionId) return 0;
  if (userId) {
    const r = await pool.query('DELETE FROM src_customer_activity WHERE user_id = $1', [userId]);
    return r.rowCount || 0;
  }
  const r = await pool.query('DELETE FROM src_customer_activity WHERE session_id = $1', [sessionId]);
  return r.rowCount || 0;
}

module.exports = {
  trackActivity,
  getCustomerProfile,
  clearCustomerHistory,
};

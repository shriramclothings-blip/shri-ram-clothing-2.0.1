const RECENT_KEY = 'snnx_recently_viewed';
const INTEREST_KEY = 'snnx_category_interests';
const MAX_RECENT = 16;

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function normalizeProductSummary(p) {
  if (!p?.id) return null;
  const primaryImage =
    p.primary_image ||
    (Array.isArray(p.images) ? p.images.find((i) => i?.is_primary)?.image_url || p.images[0]?.image_url : null) ||
    p.image_url ||
    '/og-image.jpg';
  const totalStock =
    p.total_stock !== undefined
      ? Number(p.total_stock)
      : Array.isArray(p.variants)
        ? p.variants.reduce((sum, v) => sum + Math.max(0, Number(v?.stock || 0)), 0)
        : undefined;

  return {
    id: Number(p.id),
    product_code: p.product_code || null,
    title: p.title || 'Product',
    price: Number(p.mrp || p.price || 0),
    discount_percent: Number(p.discount_percent || 0),
    primary_image: primaryImage,
    category_id: p.category_id ? Number(p.category_id) : null,
    category_name: p.category_name || '',
    category_slug: p.category_slug || '',
    is_trending: Boolean(p.is_trending),
    is_featured: Boolean(p.is_featured),
    avg_rating: Number(p.avg_rating || 0),
    review_count: Number(p.review_count || 0),
    total_stock: totalStock,
    default_variant_id:
      p.default_variant_id ||
      (Array.isArray(p.variants) ? (p.variants.find((v) => Number(v?.stock || 0) > 0) || p.variants[0])?.id : null) ||
      null,
    viewed_at: Date.now(),
  };
}

export function recordProductView(product) {
  const item = normalizeProductSummary(product);
  if (!item) return;

  const existing = safeRead(RECENT_KEY, []);
  const filtered = (Array.isArray(existing) ? existing : []).filter((x) => Number(x?.id) !== item.id);
  safeWrite(RECENT_KEY, [item, ...filtered].slice(0, MAX_RECENT));

  if (item.category_id || item.category_slug || item.category_name) {
    const interests = safeRead(INTEREST_KEY, {});
    const key = String(item.category_slug || item.category_id || item.category_name).toLowerCase();
    interests[key] = {
      id: item.category_id,
      slug: item.category_slug,
      name: item.category_name,
      score: (interests[key]?.score || 0) + 1,
      lastViewed: Date.now(),
    };
    safeWrite(INTEREST_KEY, interests);
  }
}

export function getRecentlyViewed(excludeProductId = null) {
  const list = safeRead(RECENT_KEY, []);
  if (!Array.isArray(list)) return [];
  return excludeProductId
    ? list.filter((item) => Number(item?.id) !== Number(excludeProductId))
    : list;
}

export function clearRecentlyViewed() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    // ignore
  }
}

export function getCategoryInterests() {
  const map = safeRead(INTEREST_KEY, {});
  if (!map || typeof map !== 'object') return [];
  return Object.values(map).sort((a, b) => (b.score || 0) - (a.score || 0));
}

export function getCategoryInterestScore(product, interestsMap = null) {
  const map = interestsMap || safeRead(INTEREST_KEY, {});
  if (!map || typeof map !== 'object' || !product) return 0;
  const keySlug = String(product.category_slug || '').toLowerCase();
  const keyId = String(product.category_id || '').toLowerCase();
  const keyName = String(product.category_name || '').toLowerCase();
  return (map[keySlug]?.score || 0) + (map[keyId]?.score || 0) + (map[keyName]?.score || 0);
}

const RECENT_PRODUCTS_KEY = 'snnx_recent_products';
const RECENT_SEARCHES_KEY = 'snnx_recent_searches';

export function recordRecentlyViewed(product) {
  if (!product?.id) return;
  try {
    const existing = getRecentlyViewed().filter((p) => Number(p.id) !== Number(product.id));
    const compact = {
      id: product.id,
      product_code: product.product_code || null,
      title: product.title,
      price: product.price,
      discount_percent: product.discount_percent || 0,
      primary_image: product.primary_image || product.images?.[0]?.image_url || '',
      category_name: product.category_name || '',
      avg_rating: product.avg_rating || null,
      review_count: product.review_count || 0,
      product_type: product.product_type || 'individual',
    };
    localStorage.setItem(RECENT_PRODUCTS_KEY, JSON.stringify([compact, ...existing].slice(0, 12)));
  } catch {}
}

export function getRecentlyViewed() {
  try {
    const raw = localStorage.getItem(RECENT_PRODUCTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function recordRecentSearch(term) {
  const clean = String(term || '').trim();
  if (clean.length < 2) return;
  try {
    const existing = getRecentSearches().filter((t) => t.toLowerCase() !== clean.toLowerCase());
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify([clean, ...existing].slice(0, 6)));
  } catch {}
}

export function getRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function clearRecentSearches() {
  try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch {}
}

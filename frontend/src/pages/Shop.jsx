import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X, ChevronDown } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import api from '../utils/api';
import { useSiteSettings } from '../context/SiteSettingsContext';

const MEN_CATS = [
  { label: 'All Men',                slug: '' },
  { label: 'T-Shirts',               slug: 't-shirts' },
  { label: 'Oversized T-Shirts',     slug: 'oversized-t-shirts' },
  { label: 'Polo',                   slug: 'polo' },
  { label: 'Full Sleeve Tees',       slug: 'full-sleeve-tees' },
  { label: 'Henley & Graphic Tees',  slug: 'henley-tees' },
  { label: 'Shirts',                 slug: 'shirts' },
  { label: 'Casual Shirts',          slug: 'casual-shirts' },
  { label: 'Formal Shirts',          slug: 'formal-shirts' },
  { label: 'Linen Shirts',           slug: 'linen-shirts' },
  { label: 'Printed Shirts',         slug: 'printed-shirts' },
  { label: 'Jeans',                  slug: 'jeans' },
  { label: 'Chinos',                 slug: 'chinos' },
  { label: 'Cargo Pants',            slug: 'cargo' },
  { label: 'Trousers',               slug: 'trousers' },
  { label: 'Formal Trousers',        slug: 'formal-trousers' },
  { label: 'Joggers',                slug: 'joggers' },
  { label: 'Track Pants',            slug: 'track-pants' },
  { label: 'Shorts',                 slug: 'shorts' },
  { label: 'Jackets',                slug: 'jackets' },
  { label: 'Denim & Bomber Jackets', slug: 'bomber-jackets' },
  { label: 'Hoodies',                slug: 'hoodies' },
  { label: 'Sweatshirts',            slug: 'sweatshirts' },
  { label: 'Sweaters & Cardigans',   slug: 'sweaters' },
  { label: 'Blazers',                slug: 'blazers' },
  { label: 'Suits & Tuxedos',        slug: 'suits-tuxedos' },
  { label: 'Kurta Sets',             slug: 'men-kurta-sets' },
  { label: 'Nehru Jackets',          slug: 'nehru-jackets' },
  { label: 'Sherwani & Indo-West',   slug: 'sherwani' },
  { label: 'Pathani Suits',          slug: 'pathani-suits' },
  { label: 'Ethnic Wear',            slug: 'men-ethnic-wear' },
  { label: 'Activewear',             slug: 'activewear' },
  { label: 'Innerwear',              slug: 'innerwear' },
  { label: 'Footwear',               slug: 'men-footwear' },
  { label: 'Watches & Belts',        slug: 'men-belts-watches' },
  { label: 'Accessories',            slug: 'accessories' },
];

const WOMEN_CATS = [
  { label: 'All Women',        slug: '' },
  { label: 'Kurtis',           slug: 'kurtis' },
  { label: 'Kurtas',           slug: 'kurtas' },
  { label: 'Kurta Sets',       slug: 'kurta-sets' },
  { label: 'Anarkali Suits',   slug: 'anarkali-suits' },
  { label: 'Salwar Suits',     slug: 'salwar-suits' },
  { label: 'Chikankari',       slug: 'chikankari' },
  { label: 'Co-Ord Sets',      slug: 'co-ord-sets' },
  { label: 'Cotton Kurtis',    slug: 'cotton-kurtis' },
  { label: 'Printed Kurtis',   slug: 'printed-kurtis' },
  { label: 'Tops',             slug: 'tops' },
  { label: 'Dresses',          slug: 'dresses' },
  { label: 'Maxi Dresses',     slug: 'maxi-dresses' },
  { label: 'Skirts',           slug: 'skirts' },
  { label: 'Leggings',         slug: 'leggings' },
  { label: 'Palazzo',          slug: 'palazzo' },
  { label: 'Sharara',          slug: 'sharara' },
  { label: 'Jeans',            slug: 'women-jeans' },
  { label: 'Trousers',         slug: 'women-trousers' },
  { label: 'Jackets',          slug: 'women-jackets' },
  { label: 'Dupattas',         slug: 'dupattas' },
  { label: 'Handbags',         slug: 'handbags' },
  { label: 'Scarves',          slug: 'scarves' },
];

const SORTS = [
  { label: 'Newest',            value: 'newest' },
  { label: 'Price: Low -> High', value: 'price_asc' },
  { label: 'Price: High -> Low', value: 'price_desc' },
  { label: 'Most Popular',      value: 'popular' },
];

const LIMIT = 12;

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const { segments, activeSegments, menEnabled, womenEnabled } = useSiteSettings();

  const category = searchParams.get('category') || '';
  const search   = searchParams.get('search')   || '';
  const sort     = searchParams.get('sort')     || 'newest';
  const featured = searchParams.get('featured') || '';
  const trending = searchParams.get('trending') || '';
  const gender   = searchParams.get('gender')   || '';
  const colorFilter = searchParams.get('color') || '';
  const sizeFilter  = searchParams.get('size')  || '';
  const priceRange  = searchParams.get('price') || '';
  const inStockOnly = searchParams.get('in_stock') === 'true';
  const [colourPalette, setColourPalette] = useState([]);

  // Detect if URL explicitly targets a currently-disabled segment
  const isRequestedSegmentDisabled = useMemo(() => {
    if (!gender) return false;
    const g = gender.toLowerCase();
    if (g === 'men') return !menEnabled;
    if (g === 'women') return !womenEnabled;
    const found = (segments || []).find(s => s.slug === g);
    return found ? found.enabled === false : false;
  }, [gender, menEnabled, womenEnabled, segments]);

  useEffect(() => {
    const q = gender ? `?gender=${encodeURIComponent(gender)}` : '';
    api.get(`/products/categories${q}`)
      .then(r => setDbCategories(Array.isArray(r.data) ? r.data : []))
      .catch(() => setDbCategories([]));
  }, [gender, menEnabled, womenEnabled, activeSegments.length]);

  useEffect(() => {
    api.get('/sizes/colours')
      .then(r => setColourPalette(Array.isArray(r.data) ? r.data : []))
      .catch(() => setColourPalette([]));
  }, []);

  // Build visible category pills respecting enabled segments & including admin-created DB categories
  const CATS = useMemo(() => {
    if (isRequestedSegmentDisabled) return [];
    const seen = new Set();
    const list = [{ label: gender === 'men' ? 'All Men' : gender === 'women' ? 'All Women' : 'All', slug: '' }];
    const pushUnique = (label, slug) => {
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      list.push({ label, slug });
    };

    // Include DB categories first (reflects real active categories + custom segment categories)
    for (const c of dbCategories) {
      pushUnique(c.name, c.slug);
    }

    if (gender === 'men' && menEnabled) {
      MEN_CATS.slice(1).forEach(c => pushUnique(c.label, c.slug));
    } else if (gender === 'women' && womenEnabled) {
      WOMEN_CATS.slice(1).forEach(c => pushUnique(c.label, c.slug));
    } else if (!gender) {
      if (menEnabled) MEN_CATS.slice(1).forEach(c => pushUnique(c.label, c.slug));
      if (womenEnabled) WOMEN_CATS.slice(1).forEach(c => pushUnique(c.label, c.slug));
    }

    return list;
  }, [gender, menEnabled, womenEnabled, dbCategories, isRequestedSegmentDisabled]);

  const fetchProducts = useCallback(async () => {
    if (isRequestedSegmentDisabled) {
      setProducts([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const p = new URLSearchParams({ page, limit: LIMIT, sort });
      if (category) p.set('category', category);
      if (search)   p.set('search', search);
      if (featured) p.set('featured', featured);
      if (trending) p.set('trending', trending);
      if (gender)   p.set('gender', gender);
      if (colorFilter) p.set('color', colorFilter);
      if (sizeFilter)  p.set('size', sizeFilter);
      if (inStockOnly) p.set('in_stock', 'true');
      if (priceRange === 'under-999') { p.set('max_price', '999'); }
      else if (priceRange === '1000-1999') { p.set('min_price', '1000'); p.set('max_price', '1999'); }
      else if (priceRange === '2000-plus') { p.set('min_price', '2000'); }
      const res = await api.get(`/products?${p}`);
      setProducts(res.data.products || []);
      setTotal(res.data.total || 0);
    } catch { setProducts([]); }
    finally { setLoading(false); }
  }, [page, category, search, sort, featured, trending, gender, colorFilter, sizeFilter, priceRange, inStockOnly, isRequestedSegmentDisabled]);

  useEffect(() => { setPage(1); }, [category, search, sort, featured, trending, gender, colorFilter, sizeFilter, priceRange, inStockOnly]);
  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const setParams = (updates) => {
    const p = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value) p.set(key, value); else p.delete(key);
    });
    setSearchParams(p);
  };

  const setParam = (key, value) => {
    const p = new URLSearchParams(searchParams);
    if (value) p.set(key, value); else p.delete(key);
    if (key !== 'sort' && key !== 'gender') { p.delete('featured'); p.delete('trending'); }
    setSearchParams(p);
  };

  const activeSegLabel = (activeSegments || []).find(s => s.slug === gender)?.label || gender;

  const pageTitle = isRequestedSegmentDisabled
    ? 'Collection Unavailable'
    : featured ? (gender ? `${activeSegLabel} New Arrivals` : 'Featured Collection')
    : trending ? (gender ? `${activeSegLabel} Trending Now` : 'Trending Now')
    : search   ? `Results for "${search}"`
    : gender && !category ? `${activeSegLabel} Collection`
    : category ? CATS.find(c => c.slug === category)?.label || 'Shop'
    : 'All Products';

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>

      {/* Header */}
      <div style={{ background: '#fff', borderBottom: '1px solid #f3f4f6' }}>
        <div className="wrap" style={{ paddingTop: 'clamp(14px, 3vw, 24px)', paddingBottom: 'clamp(12px, 2vw, 20px)' }}>
          <h1 className="font-display" style={{ fontSize: 'clamp(20px, 4vw, 30px)', fontWeight: 900, color: '#111827', marginBottom: 14 }}>
            {pageTitle}
          </h1>

          {/* Segment tabs */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {[
              { label: 'All', value: '' },
              ...(activeSegments || []).map(seg => ({ label: seg.label, value: seg.slug })),
            ].map(g => (
              <button key={g.value || 'all'}
                onClick={() => setParams({ gender: g.value, category: '' })}
                style={{
                  padding: '6px 18px', borderRadius: 100, fontSize: 12, fontWeight: 600,
                  border: 'none', cursor: 'pointer', transition: 'all 0.15s',
                  background: gender === g.value ? '#1a1a18' : '#f3f4f6',
                  color: gender === g.value ? '#faf9f7' : '#374151',
                }}>
                {g.label}
              </button>
            ))}
          </div>

          {/* Category pills */}
          {CATS.length > 0 && (
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
              {CATS.map(cat => (
                <button key={cat.slug || 'all-cat'} onClick={() => setParam('category', cat.slug)}
                  style={{
                    flexShrink: 0, padding: '7px 16px', borderRadius: 100, fontSize: 13, fontWeight: 500,
                    border: 'none', cursor: 'pointer', transition: 'all 0.15s',
                    background: category === cat.slug ? '#c9a96e' : '#f3f4f6',
                    color: category === cat.slug ? '#fff' : '#374151',
                    boxShadow: category === cat.slug ? '0 2px 8px rgba(201,169,110,0.35)' : 'none',
                  }}>
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="wrap" style={{ paddingTop: 24, paddingBottom: 48 }}>

        {isRequestedSegmentDisabled ? (
          <div style={{ textAlign: 'center', padding: '72px 20px', background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6' }}>
            <p style={{ fontSize: 18, fontWeight: 700, color: '#111827', marginBottom: 8 }}>This collection is currently unavailable</p>
            <p style={{ fontSize: 14, color: '#6b7280', marginBottom: 20 }}>Explore our active Shri Ram Clothings collections instead.</p>
            <button
              onClick={() => setParams({ gender: '', category: '' })}
              style={{ padding: '10px 24px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#faf9f6', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              View Active Collections
            </button>
          </div>
        ) : (
          <>
            {/* Toolbar + Discovery Filters (Colour, Size, Price, Availability) */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <p style={{ fontSize: 13, color: '#9ca3af', margin: 0 }}>{total} product{total !== 1 ? 's' : ''} found</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  value={colorFilter}
                  onChange={e => setParam('color', e.target.value)}
                  style={{ background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 10, padding: '8px 12px', fontSize: 13, color: '#374151', cursor: 'pointer', outline: 'none', minHeight: 38 }}
                >
                  <option value="">All Colours</option>
                  {colourPalette.map(c => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
                <select
                  value={sizeFilter}
                  onChange={e => setParam('size', e.target.value)}
                  style={{ background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 10, padding: '8px 12px', fontSize: 13, color: '#374151', cursor: 'pointer', outline: 'none', minHeight: 38 }}
                >
                  <option value="">All Sizes</option>
                  {['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '28', '30', '32', '34', '36', '38', '40', 'Free Size'].map(sz => (
                    <option key={sz} value={sz}>{sz}</option>
                  ))}
                </select>
                <select
                  value={priceRange}
                  onChange={e => setParam('price', e.target.value)}
                  style={{ background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 10, padding: '8px 12px', fontSize: 13, color: '#374151', cursor: 'pointer', outline: 'none', minHeight: 38 }}
                >
                  <option value="">All Prices</option>
                  <option value="under-999">Under ₹999</option>
                  <option value="1000-1999">₹1,000 – ₹1,999</option>
                  <option value="2000-plus">₹2,000+</option>
                </select>
                <button
                  type="button"
                  onClick={() => setParam('in_stock', inStockOnly ? '' : 'true')}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    minHeight: 38,
                    border: `1.5px solid ${inStockOnly ? '#111827' : '#e5e7eb'}`,
                    background: inStockOnly ? '#111827' : '#fff',
                    color: inStockOnly ? '#fff' : '#374151',
                  }}
                >
                  In Stock Only
                </button>
                <div style={{ position: 'relative' }}>
                  <select value={sort} onChange={e => setParam('sort', e.target.value)}
                    style={{ appearance: 'none', background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 10, padding: '8px 32px 8px 12px', fontSize: 13, color: '#374151', cursor: 'pointer', outline: 'none', fontFamily: 'inherit', minHeight: 38 }}>
                    {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                  <ChevronDown size={13} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', pointerEvents: 'none' }} />
                </div>
              </div>
            </div>

            {/* Active filter chips */}
            {(search || category || gender || colorFilter || sizeFilter || priceRange || inStockOnly) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
                {gender && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: gender === 'women' ? '#fce7f3' : '#f0fdf4', color: gender === 'women' ? '#be185d' : '#15803d', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: `1px solid ${gender === 'women' ? '#fbcfe8' : '#bbf7d0'}` }}>
                    {activeSegLabel}
                    <button onClick={() => setParams({ gender: '', category: '' })} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
                {search && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff7ed', color: '#c2410c', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: '1px solid #fed7aa' }}>
                    Search: {search}
                    <button onClick={() => setParam('search', '')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
                {category && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff7ed', color: '#c2410c', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: '1px solid #fed7aa' }}>
                    {CATS.find(c => c.slug === category)?.label || category}
                    <button onClick={() => setParam('category', '')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
                {colorFilter && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f3f4f6', color: '#111827', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: '1px solid #e5e7eb' }}>
                    Colour: {colorFilter}
                    <button onClick={() => setParam('color', '')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
                {sizeFilter && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f3f4f6', color: '#111827', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: '1px solid #e5e7eb' }}>
                    Size: {sizeFilter}
                    <button onClick={() => setParam('size', '')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
                {priceRange && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f3f4f6', color: '#111827', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: '1px solid #e5e7eb' }}>
                    Price: {priceRange}
                    <button onClick={() => setParam('price', '')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
                {inStockOnly && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f0fdf4', color: '#15803d', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, border: '1px solid #bbf7d0' }}>
                    In Stock
                    <button onClick={() => setParam('in_stock', '')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', padding: 0 }}><X size={11} /></button>
                  </span>
                )}
              </div>
            )}

            {/* Grid */}
            {loading ? (
              <div className="grid-2-3-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 16 }} />
                ))}
              </div>
            ) : products.length ? (
              <div className="grid-2-3-4">
                {products.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '80px 0' }}>
                <p style={{ fontSize: 18, fontWeight: 600, color: '#374151', marginBottom: 6 }}>No products found</p>
                <p style={{ fontSize: 14, color: '#9ca3af' }}>Try a different category or search term</p>
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 40, flexWrap: 'wrap' }}>
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                  style={{ padding: '9px 14px', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', fontSize: 13, color: '#374151', cursor: 'pointer', opacity: page === 1 ? 0.4 : 1, minHeight: 40 }}>
                  &larr; Prev
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const n = page <= 3 ? i + 1 : page - 2 + i;
                  if (n < 1 || n > totalPages) return null;
                  return (
                    <button key={n} onClick={() => setPage(n)}
                      style={{ width: 40, height: 40, borderRadius: 10, border: n === page ? 'none' : '1.5px solid #e5e7eb', background: n === page ? '#c9a96e' : '#fff', color: n === page ? '#fff' : '#374151', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      {n}
                    </button>
                  );
                })}
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                  style={{ padding: '9px 14px', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', fontSize: 13, color: '#374151', cursor: 'pointer', opacity: page === totalPages ? 0.4 : 1, minHeight: 40 }}>
                  Next &rarr;
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

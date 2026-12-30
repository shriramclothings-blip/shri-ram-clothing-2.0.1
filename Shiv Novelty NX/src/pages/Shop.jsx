import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X, SlidersHorizontal } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import api from '../utils/api';
import { useSiteSettings } from '../context/SiteSettingsContext';

const SORTS = [
  { label: 'Newest First', value: 'newest' },
  { label: 'Price: Low to High', value: 'price_asc' },
  { label: 'Price: High to Low', value: 'price_desc' },
  { label: 'Most Popular', value: 'popular' },
];

const LIMIT = 16;

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories = [], rawCategories = [] } = useSiteSettings();
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const category = searchParams.get('category') || '';
  const search = searchParams.get('search') || '';
  const sort = searchParams.get('sort') || 'newest';
  const featured = searchParams.get('featured') || '';
  const trending = searchParams.get('trending') || '';
  const minPrice = searchParams.get('min_price') || '';
  const maxPrice = searchParams.get('max_price') || '';
  const inStock = searchParams.get('in_stock') || '';

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    setPage(1);
    setSearchParams(next);
  };

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/products', {
        params: {
          page,
          limit: LIMIT,
          sort,
          category: category || undefined,
          search: search || undefined,
          featured: featured || undefined,
          trending: trending || undefined,
          min_price: minPrice || undefined,
          max_price: maxPrice || undefined,
          in_stock: inStock || undefined,
        },
      });
      setProducts(res.data?.products || []);
      setTotal(Number(res.data?.total || 0));
    } catch {
      setProducts([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, sort, category, search, featured, trending, minPrice, maxPrice, inStock]);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  const activeCatObj = rawCategories.find((c) => c.slug === category) || categories.find((c) => c.slug === category);
  const heading = search ? `Search: "${search}"` : (activeCatObj?.name || (featured ? 'Featured & Special Deals' : trending ? 'Trending Products' : 'All Products'));
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <main style={{ background: '#F8FAFC', minHeight: '75vh', padding: '24px 0 48px' }}>
      <div className="wrap">
        {/* Header Bar */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: '18px 22px', marginBottom: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 'clamp(20px, 2.5vw, 26px)', fontWeight: 900, color: '#0F2142', margin: 0 }}>{heading}</h1>
            <p style={{ fontSize: 12.5, color: '#64748b', margin: '3px 0 0' }}>{total} product(s) available in Shiv Novelty NX</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {(category || search || featured || trending || minPrice || maxPrice || inStock) && (
              <button onClick={() => { setPage(1); setSearchParams({}); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 999, border: '1px solid #fecdd3', background: '#fff1f2', color: '#be123c', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                <X size={13} /> Clear Filters
              </button>
            )}
            <select value={sort} onChange={(e) => updateParam('sort', e.target.value)}
              style={{ height: 38, padding: '0 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12.5, fontWeight: 600, color: '#0F2142' }}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>

        {/* Main Grid: Sidebar + Products */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          <aside style={{ flex: '1 1 220px', maxWidth: 260, width: '100%', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0F2142', marginBottom: 12 }}>
              <SlidersHorizontal size={14} /> Categories
            </div>
            <button onClick={() => updateParam('category', '')}
              style={{ width: '100%', textAlign: 'left', padding: '7px 10px', borderRadius: 8, border: 'none', background: !category ? '#2D0A4E' : 'transparent', color: !category ? '#fff' : '#334155', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', marginBottom: 4 }}>
              All Categories
            </button>
            {categories.map((cat) => (
              <div key={cat.slug} style={{ marginBottom: 6 }}>
                <button onClick={() => updateParam('category', cat.slug)}
                  style={{ width: '100%', textAlign: 'left', padding: '6px 10px', borderRadius: 8, border: 'none', background: category === cat.slug ? '#2D0A4E' : 'transparent', color: category === cat.slug ? '#fff' : '#0F2142', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                  {cat.name}
                </button>
                {cat.subcategories?.length > 0 && (category === cat.slug || cat.subcategories.some((s) => s.slug === category)) && (
                  <div style={{ paddingLeft: 12, marginTop: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {cat.subcategories.map((sub) => (
                      <button key={sub.slug} onClick={() => updateParam('category', sub.slug)}
                        style={{ textAlign: 'left', padding: '4px 8px', borderRadius: 6, border: 'none', background: category === sub.slug ? '#f3e8ff' : 'transparent', color: category === sub.slug ? '#581c87' : '#475569', fontSize: 12, fontWeight: category === sub.slug ? 700 : 500, cursor: 'pointer' }}>
                        {sub.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            <div style={{ borderTop: '1px solid #f1f5f9', marginTop: 14, paddingTop: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                <input type="checkbox" checked={inStock === 'true'} onChange={(e) => updateParam('in_stock', e.target.checked ? 'true' : '')} />
                In Stock Only
              </label>
            </div>
          </aside>

          <section style={{ flex: '999 1 320px', minWidth: 0 }}>
            {loading ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 16 }}>
                {Array.from({ length: 8 }).map((_, i) => <div key={i} style={{ height: 300, borderRadius: 14, background: '#e2e8f0' }} />)}
              </div>
            ) : products.length === 0 ? (
              <div style={{ background: '#fff', border: '1px dashed #cbd5e1', borderRadius: 16, padding: 56, textAlign: 'center', color: '#64748b' }}>
                <p style={{ fontSize: 16, fontWeight: 800, color: '#0F2142', margin: '0 0 6px' }}>No products found</p>
                <p style={{ fontSize: 13, margin: 0 }}>Try clearing filters or browsing another category.</p>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 16 }}>
                  {products.map((p) => <ProductCard key={p.id} product={p} />)}
                </div>
                {totalPages > 1 && (
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 28 }}>
                    <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
                      style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12.5, fontWeight: 700, cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.5 : 1 }}>
                      Previous
                    </button>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: '#0F2142' }}>Page {page} of {totalPages}</span>
                    <button disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12.5, fontWeight: 700, cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.5 : 1 }}>
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, ChevronLeft, ChevronRight, Sparkles, Tag, Clock, Layers,
  Check, Plus, ShoppingCart, Gem, Scissors, HeartHandshake, Droplets,
  Watch, Home, ShoppingBag, Smartphone, Wrench, Flame, Trash2, Compass,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ProductCard from './ProductCard';
import CompleteYourLook from './CompleteYourLook';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { getGuestSessionId, trackFashionEvent } from '../utils/sessionTracking';
import {
  getRecentlyViewed,
  clearRecentlyViewed,
  getCategoryInterests,
  getCategoryInterestScore,
  normalizeProductSummary,
} from '../utils/recentlyViewed';

const CATEGORY_ICON_MAP = [
  { match: /jewel|earring|bangle|ring|neck/i, Icon: Gem, bg: '#fdf2f8', fg: '#9d174d' },
  { match: /hair|clip|comb|scrunch/i, Icon: Scissors, bg: '#f5f3ff', fg: '#6d28d9' },
  { match: /beauty|makeup|cosmetic/i, Icon: HeartHandshake, bg: '#fff1f2', fg: '#be123c' },
  { match: /skin|serum|wash|cream|care/i, Icon: Droplets, bg: '#ecfeff', fg: '#0e7490' },
  { match: /watch|belt/i, Icon: Watch, bg: '#f1f5f9', fg: '#0f172a' },
  { match: /daily|essential|home|house/i, Icon: Home, bg: '#f0fdf4', fg: '#15803d' },
  { match: /bag|wallet|pouch|accessor/i, Icon: ShoppingBag, bg: '#fefce8', fg: '#a16207' },
  { match: /electron|gadget|mobile|led|charg/i, Icon: Smartphone, bg: '#eff6ff', fg: '#1d4ed8' },
  { match: /tool|repair|utility/i, Icon: Wrench, bg: '#f8fafc', fg: '#334155' },
  { match: /trend|best|feature|deal|collect/i, Icon: Flame, bg: '#fff7ed', fg: '#c2410c' },
];

function getCatVisual(name = '') {
  return CATEGORY_ICON_MAP.find((c) => c.match.test(name)) || { Icon: Layers, bg: '#f1f5f9', fg: '#0F2142' };
}

function getEffectivePrice(p) {
  const mrp = Number(p?.mrp || p?.price || 0);
  const disc = Number(p?.discount_percent || 0);
  return disc > 0 ? Math.round(mrp * (1 - disc / 100)) : Math.round(mrp);
}

function getPrimaryImg(p) {
  return (
    p?.primary_image ||
    (Array.isArray(p?.images) ? p.images.find((i) => i?.is_primary)?.image_url || p.images[0]?.image_url : null) ||
    p?.image_url ||
    '/og-image.jpg'
  );
}

function SectionHeading({ eyebrow, title, subtitle, action, scrollRef = null }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
      <div style={{ minWidth: 0 }}>
        {eyebrow && (
          <p style={{ margin: '0 0 4px', fontSize: 10.5, fontWeight: 800, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#7c3aed' }}>
            {eyebrow}
          </p>
        )}
        <h2 style={{ margin: 0, fontSize: 'clamp(19px, 2.6vw, 26px)', fontWeight: 900, color: '#0F2142', lineHeight: 1.2 }}>
          {title}
        </h2>
        {subtitle && (
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>{subtitle}</p>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {action}
        {scrollRef && (
          <div className="snnx-scroll-arrows" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => scrollRef.current?.scrollBy({ left: -300, behavior: 'smooth' })}
              aria-label={`Scroll ${title} left`}
              style={arrowBtnStyle}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => scrollRef.current?.scrollBy({ left: 300, behavior: 'smooth' })}
              aria-label={`Scroll ${title} right`}
              style={arrowBtnStyle}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const arrowBtnStyle = {
  width: 34,
  height: 34,
  borderRadius: '50%',
  border: '1px solid #cbd5e1',
  background: '#fff',
  color: '#0F2142',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxShadow: '0 2px 6px rgba(15,33,66,0.06)',
};

const viewAllLinkStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 12,
  fontWeight: 800,
  color: '#3B0B59',
  textDecoration: 'none',
  padding: '6px 12px',
  borderRadius: 999,
  background: '#f5f3ff',
  border: '1px solid #e9d5ff',
  whiteSpace: 'nowrap',
};

function HorizontalCarousel({ items, sourceProductId, sectionKey, emptyBadge = null }) {
  const scrollRef = useRef(null);
  if (!items.length) return null;
  return (
    <div ref={scrollRef} className="snnx-h-scroll">
      {items.map((p) => (
        <div
          key={`${sectionKey}-${p.id}`}
          className="snnx-h-card"
          onClick={() =>
            trackFashionEvent({
              event_type: 'click',
              source_product_id: Number(sourceProductId),
              target_product_id: Number(p.id),
              section_key: sectionKey,
            })
          }
        >
          <ProductCard product={p} />
          {emptyBadge && emptyBadge(p)}
        </div>
      ))}
    </div>
  );
}

function ComboDealBuilder({ currentProduct, currentVariant, companionItems, comboDiscounts, onCartUpdated }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const bundleList = useMemo(() => {
    const main = normalizeProductSummary(currentProduct);
    if (!main) return [];
    if (currentVariant?.id) main.default_variant_id = currentVariant.id;
    const extras = companionItems.filter((x) => Number(x?.id) !== main.id).slice(0, 2).map(normalizeProductSummary).filter(Boolean);
    return [main, ...extras];
  }, [currentProduct, currentVariant, companionItems]);

  const [checkedIds, setCheckedIds] = useState(() => new Set(bundleList.map((b) => b.id)));
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setCheckedIds(new Set(bundleList.map((b) => b.id)));
  }, [bundleList.map((b) => b.id).join(',')]);

  if (bundleList.length < 2) return null;

  const toggle = (id) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selected = bundleList.filter((b) => checkedIds.has(b.id));
  const mrpTotal = selected.reduce((s, b) => s + Number(b.price || 0), 0);
  const saleTotal = selected.reduce((s, b) => s + getEffectivePrice(b), 0);
  let extraComboOff = 0;
  let activeRule = null;
  if (selected.length >= 2 && Array.isArray(comboDiscounts) && comboDiscounts.length) {
    const rule = comboDiscounts
      .filter((r) => r.is_active !== false && selected.length >= Number(r.min_items || 2))
      .sort((a, b) => Number(b.min_items) - Number(a.min_items))[0];
    if (rule) {
      activeRule = rule;
      extraComboOff = rule.discount_type === 'fixed'
        ? Math.min(saleTotal, Math.round(Number(rule.discount_value || 0)))
        : Math.round(saleTotal * (Number(rule.discount_value || 0) / 100));
    }
  }
  const finalTotal = Math.max(0, saleTotal - extraComboOff);
  const totalSaved = Math.max(0, mrpTotal - finalTotal);

  const handleAddBundle = async () => {
    if (!selected.length) return toast.error('Select at least one product');
    if (!user) {
      toast.error('Please sign in to add bundle items to cart');
      navigate('/login');
      return;
    }
    setAdding(true);
    try {
      let addedCount = 0;
      for (const item of selected) {
        let variantId = item.default_variant_id;
        if (!variantId) {
          const pr = await api.get(`/products/${item.id}`);
          const vars = pr.data?.variants || [];
          variantId = (vars.find((v) => v.is_available !== false && Number(v.stock) > 0) || vars[0])?.id;
        }
        if (!variantId) continue;
        await api.post('/cart/add', { product_id: item.id, variant_id: variantId, quantity: 1 });
        addedCount++;
      }
      if (onCartUpdated) onCartUpdated();
      toast.success(`Added ${addedCount} item${addedCount === 1 ? '' : 's'} to cart!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add selected items');
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="snnx-disc-card" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 18, padding: 'clamp(16px, 3vw, 24px)' }}>
      <SectionHeading
        eyebrow="Bundle & Save"
        title="Frequently Bought Together"
        subtitle={activeRule ? `Add ${activeRule.min_items}+ items for extra ${activeRule.discount_type === 'fixed' ? `₹${activeRule.discount_value}` : `${activeRule.discount_value}%`} combo savings` : 'Pair this item with complementary picks and add them together in one click.'}
      />

      <div className="snnx-combo-grid">
        <div className="snnx-combo-items">
          {bundleList.map((item, idx) => {
            const isChecked = checkedIds.has(item.id);
            const eff = getEffectivePrice(item);
            const isCurrent = Number(item.id) === Number(currentProduct.id);
            return (
              <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {idx > 0 && (
                  <span className="snnx-combo-plus" aria-hidden="true">
                    <Plus size={16} color="#64748b" />
                  </span>
                )}
                <div
                  onClick={() => toggle(item.id)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 10,
                    borderRadius: 14,
                    border: isChecked ? '2px solid #3B0B59' : '1.5px solid #e2e8f0',
                    background: isChecked ? '#faf5ff' : '#f8fafc',
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'all 0.2s',
                  }}
                >
                  <button
                    type="button"
                    aria-label={isChecked ? 'Deselect item' : 'Select item'}
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: isChecked ? 'none' : '1.5px solid #94a3b8',
                      background: isChecked ? '#3B0B59' : '#fff',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 0,
                      cursor: 'pointer',
                      zIndex: 2,
                    }}
                  >
                    {isChecked && <Check size={13} strokeWidth={3} />}
                  </button>
                  <Link
                    to={`/product/${item.product_code || item.id}`}
                    onClick={(e) => e.stopPropagation()}
                    style={{ display: 'block', borderRadius: 10, overflow: 'hidden', aspectRatio: '1/1', background: '#fff' }}
                  >
                    <img src={item.primary_image} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </Link>
                  <div>
                    <span style={{ fontSize: 10, fontWeight: 800, color: isCurrent ? '#7c3aed' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      {isCurrent ? 'This Item' : (item.category_name || 'Recommended')}
                    </span>
                    <p style={{ margin: '2px 0 4px', fontSize: 12.5, fontWeight: 700, color: '#0F2142', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {item.title}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 900, color: '#0F2142' }}>₹{eff.toLocaleString('en-IN')}</span>
                      {eff < item.price && (
                        <span style={{ fontSize: 11.5, color: '#94a3b8', textDecoration: 'line-through' }}>₹{item.price.toLocaleString('en-IN')}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="snnx-combo-summary">
          <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {selected.length} Item{selected.length === 1 ? '' : 's'} Selected
          </p>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 26, fontWeight: 900, color: '#0F2142' }}>₹{finalTotal.toLocaleString('en-IN')}</span>
            {mrpTotal > finalTotal && (
              <span style={{ fontSize: 13.5, color: '#94a3b8', textDecoration: 'line-through' }}>₹{mrpTotal.toLocaleString('en-IN')}</span>
            )}
          </div>
          {totalSaved > 0 && (
            <span style={{ display: 'inline-block', marginBottom: 12, padding: '3px 9px', borderRadius: 999, background: '#ecfdf5', color: '#047857', fontSize: 11.5, fontWeight: 800 }}>
              You Save ₹{totalSaved.toLocaleString('en-IN')}
            </span>
          )}
          <button
            type="button"
            disabled={adding || !selected.length}
            onClick={handleAddBundle}
            style={{
              width: '100%',
              marginTop: totalSaved > 0 ? 4 : 12,
              padding: '12px 16px',
              borderRadius: 11,
              border: 'none',
              background: '#0F2142',
              color: '#fff',
              fontSize: 13.5,
              fontWeight: 800,
              cursor: selected.length ? 'pointer' : 'not-allowed',
              opacity: !selected.length ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <ShoppingCart size={16} />
            {adding ? 'Adding...' : `Add ${selected.length} Selected to Cart`}
          </button>
          <p style={{ margin: '10px 0 0', fontSize: 11.5, color: '#64748b', textAlign: 'center' }}>
            Free shipping on orders above ₹1599 · Direct UPI Checkout
          </p>
        </div>
      </div>
    </section>
  );
}

export default function ProductDiscoverySuite({ product, selectedVariant = null, onCartUpdated }) {
  const { user } = useAuth();
  const [recData, setRecData] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [categories, setCategories] = useState([]);
  const [recentList, setRecentList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeInterestTab, setActiveInterestTab] = useState('for_you');
  const [morePage, setMorePage] = useState(1);
  const [moreHasNext, setMoreHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const similarRef = useRef(null);
  const dealsRef = useRef(null);
  const crossRef = useRef(null);
  const recentRef = useRef(null);

  const productId = product?.id;

  useEffect(() => {
    if (!productId) return;
    let alive = true;
    setLoading(true);
    setMorePage(1);
    setRecentList(getRecentlyViewed(productId));

    const headers = { 'X-Session-Id': getGuestSessionId() };

    Promise.all([
      api.get(`/recommendations/product/${productId}`, { headers }).catch(() => ({ data: {} })),
      api.get('/products?limit=24&page=1&status=approved', { headers }).catch(() => ({ data: { products: [] } })),
      api.get('/products/categories', { headers }).catch(() => ({ data: [] })),
    ])
      .then(([recRes, prodRes, catRes]) => {
        if (!alive) return;
        setRecData(recRes.data || {});
        const prods = Array.isArray(prodRes.data?.products) ? prodRes.data.products : [];
        setCatalog(prods);
        const total = Number(prodRes.data?.total || prods.length);
        setMoreHasNext(prods.length >= 24 && prods.length < total);
        const cats = Array.isArray(catRes.data) ? catRes.data : (catRes.data?.categories || []);
        setCategories(cats);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => { alive = false; };
  }, [productId]);

  const loadMoreCatalog = async () => {
    if (loadingMore || !moreHasNext) return;
    setLoadingMore(true);
    try {
      const next = morePage + 1;
      const res = await api.get(`/products?limit=12&page=${next}&status=approved`);
      const incoming = Array.isArray(res.data?.products) ? res.data.products : [];
      setCatalog((prev) => {
        const seen = new Set(prev.map((x) => Number(x.id)));
        return [...prev, ...incoming.filter((x) => !seen.has(Number(x.id)))];
      });
      setMorePage(next);
      setMoreHasNext(incoming.length >= 12);
    } catch {
      setMoreHasNext(false);
    } finally {
      setLoadingMore(false);
    }
  };

  // Normalized pools (excluding current product where appropriate)
  const others = useMemo(
    () => catalog.filter((p) => Number(p.id) !== Number(productId)),
    [catalog, productId]
  );

  const recSectionMap = useMemo(() => {
    const map = {};
    for (const s of recData?.sections || []) {
      map[s.key] = Array.isArray(s.items) ? s.items.filter((i) => Number(i.id) !== Number(productId)) : [];
    }
    return map;
  }, [recData, productId]);

  // 1. Combo / FBT companions
  const comboCompanions = useMemo(() => {
    const fbt = recSectionMap.fbt || [];
    const rec = recSectionMap.recommended || [];
    const merged = [...fbt, ...rec, ...others];
    const seen = new Set([Number(productId)]);
    return merged.filter((p) => {
      const id = Number(p?.id);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    }).slice(0, 4);
  }, [recSectionMap, others, productId]);

  // 2. Similar products & same category
  const similarItems = useMemo(() => {
    const sameCat = others.filter(
      (p) =>
        (product?.category_id && Number(p.category_id) === Number(product.category_id)) ||
        (product?.category_slug && p.category_slug === product.category_slug)
    );
    const merged = [...(recSectionMap.similar || []), ...sameCat, ...(recSectionMap.recommended || []), ...others];
    const seen = new Set([Number(productId)]);
    return merged.filter((p) => {
      const id = Number(p?.id);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    }).slice(0, 12);
  }, [recSectionMap, others, product, productId]);

  // 3. Picked For Your Interests (dynamic filter chips)
  const interestItems = useMemo(() => {
    const userInterests = getCategoryInterests();
    const interestMap = {};
    userInterests.forEach((it) => {
      if (it.slug) interestMap[String(it.slug).toLowerCase()] = it;
      if (it.id) interestMap[String(it.id).toLowerCase()] = it;
      if (it.name) interestMap[String(it.name).toLowerCase()] = it;
    });

    let pool = [...others];
    if (activeInterestTab === 'trending') {
      const tr = pool.filter((p) => p.is_trending || p.is_featured);
      pool = tr.length ? tr : pool;
    } else if (activeInterestTab === 'deals') {
      const disc = pool.filter((p) => Number(p.discount_percent || 0) > 0).sort((a, b) => Number(b.discount_percent) - Number(a.discount_percent));
      pool = disc.length ? disc : pool;
    } else if (activeInterestTab === 'under500') {
      const cheap = pool.filter((p) => getEffectivePrice(p) <= 500);
      pool = cheap.length ? cheap : [...pool].sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    } else if (activeInterestTab === 'new') {
      pool = [...pool].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    } else {
      // 'for_you' — rank by customer category interest + featured/trending + discount
      pool = [...pool].sort((a, b) => {
        const sa = getCategoryInterestScore(a, interestMap) * 10 + (a.is_trending ? 4 : 0) + (a.is_featured ? 3 : 0) + (Number(a.discount_percent || 0) > 0 ? 2 : 0);
        const sb = getCategoryInterestScore(b, interestMap) * 10 + (b.is_trending ? 4 : 0) + (b.is_featured ? 3 : 0) + (Number(b.discount_percent || 0) > 0 ? 2 : 0);
        return sb - sa;
      });
    }
    return pool.slice(0, 10);
  }, [others, activeInterestTab]);

  // 4. Special Discounts / Featured Showcase
  const dealItems = useMemo(() => {
    const discounted = others
      .filter((p) => Number(p.discount_percent || 0) > 0)
      .sort((a, b) => Number(b.discount_percent) - Number(a.discount_percent));
    if (discounted.length) return { mode: 'deals', list: discounted.slice(0, 10) };
    const featured = others.filter((p) => p.is_featured || p.is_trending);
    return { mode: 'featured', list: (featured.length ? featured : others).slice(0, 10) };
  }, [others]);

  // 5. Top-level Categories mosaic
  const mainCategories = useMemo(() => {
    const tops = categories.filter((c) => !c.parent_id && c.is_active !== false);
    return (tops.length ? tops : categories.filter((c) => c.is_active !== false)).slice(0, 10);
  }, [categories]);

  // 6. Cross-category / Mix & Match items
  const crossItems = useMemo(() => {
    const differentCat = others.filter(
      (p) => !product?.category_id || Number(p.category_id) !== Number(product.category_id)
    );
    const merged = [...(recSectionMap.explore_other || []), ...(recSectionMap.trending || []), ...differentCat];
    const seen = new Set([Number(productId)]);
    return merged.filter((p) => {
      const id = Number(p?.id);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    }).slice(0, 12);
  }, [recSectionMap, others, product, productId]);

  const topInterestName = getCategoryInterests()[0]?.name || null;

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28, marginTop: 28 }}>
        <div className="skeleton" style={{ height: 180, borderRadius: 18 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 12 }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="snnx-discovery-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 36, marginTop: 32 }}>
      {/* 1. Curated Complete Look (if admin configured outfits) */}
      {(recData?.complete_your_look?.outfits || []).length > 0 && (
        <CompleteYourLook
          product={product}
          completeLookData={recData.complete_your_look}
          primaryVariantId={selectedVariant?.id || null}
          onCartUpdated={onCartUpdated}
          user={user}
        />
      )}

      {/* 2. Smart Combo / Frequently Bought Together */}
      <ComboDealBuilder
        currentProduct={product}
        currentVariant={selectedVariant}
        companionItems={comboCompanions}
        comboDiscounts={recData?.complete_your_look?.combo_discounts || []}
        onCartUpdated={onCartUpdated}
      />

      {/* 3. Similar Products & Same Category — Horizontal Carousel */}
      {similarItems.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Similar Finds"
            title={product?.category_name ? `More in ${product.category_name} & Similar Picks` : 'Similar Products You May Like'}
            subtitle="Scroll sideways to compare styles, designs, and price options."
            scrollRef={similarRef}
            action={
              <Link to={product?.category_slug ? `/shop?category=${encodeURIComponent(product.category_slug)}` : '/shop'} style={viewAllLinkStyle}>
                View All <ArrowRight size={13} />
              </Link>
            }
          />
          <div ref={similarRef} className="snnx-h-scroll">
            {similarItems.map((p) => (
              <div key={`sim-${p.id}`} className="snnx-h-card">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Picked For Your Interests — Interactive Filterable Vertical Grid */}
      {interestItems.length > 0 && (
        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 18, padding: 'clamp(16px, 3vw, 24px)' }}>
          <SectionHeading
            eyebrow="Personalized Discovery"
            title="Picked For Your Interests"
            subtitle={topInterestName ? `Curated around your browsing interest in ${topInterestName} and store highlights.` : 'Switch tabs below to explore trending picks, deals, budget finds, and new arrivals.'}
            action={
              <Link to="/shop" style={viewAllLinkStyle}>
                Shop All <ArrowRight size={13} />
              </Link>
            }
          />
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 12, marginBottom: 8, scrollbarWidth: 'none' }}>
            {[
              { id: 'for_you', label: 'For You', Icon: Sparkles },
              { id: 'trending', label: 'Trending Now', Icon: Flame },
              { id: 'deals', label: 'Best Deals', Icon: Tag },
              { id: 'under500', label: 'Budget Picks', Icon: ShoppingBag },
              { id: 'new', label: 'New Arrivals', Icon: Clock },
            ].map(({ id, label, Icon }) => {
              const active = activeInterestTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveInterestTab(id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 14px',
                    borderRadius: 999,
                    border: active ? '1.5px solid #3B0B59' : '1px solid #cbd5e1',
                    background: active ? '#3B0B59' : '#f8fafc',
                    color: active ? '#fff' : '#334155',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    transition: 'all 0.2s',
                  }}
                >
                  <Icon size={13} /> {label}
                </button>
              );
            })}
          </div>
          <div className="snnx-v-grid">
            {interestItems.map((p) => (
              <ProductCard key={`int-${activeInterestTab}-${p.id}`} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 5. Special Discounts & Featured Highlights Band */}
      {dealItems.list.length > 0 && (
        <section
          style={{
            borderRadius: 20,
            padding: 'clamp(18px, 3vw, 28px)',
            background: 'linear-gradient(135deg, #0F2142 0%, #241645 100%)',
            color: '#fff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
            <div>
              <p style={{ margin: '0 0 4px', fontSize: 10.5, fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#facc15' }}>
                {dealItems.mode === 'deals' ? 'Limited-Time Offers' : 'Storefront Spotlight'}
              </p>
              <h2 style={{ margin: 0, fontSize: 'clamp(20px, 2.8vw, 28px)', fontWeight: 900, color: '#fff' }}>
                {dealItems.mode === 'deals' ? 'Special Discounts & Value Deals' : 'Featured Best Sellers & Hot Picks'}
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#cbd5e1' }}>
                {dealItems.mode === 'deals' ? 'Real savings across popular Shiv Novelty NX products.' : 'Top-loved products curated by the Shiv Novelty NX team.'}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Link
                to={dealItems.mode === 'deals' ? '/shop?sort=discount' : '/shop?featured=true'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 999,
                  background: '#fff',
                  color: '#0F2142',
                  fontSize: 12,
                  fontWeight: 800,
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                Explore All <ArrowRight size={13} />
              </Link>
              <div className="snnx-scroll-arrows" style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={() => dealsRef.current?.scrollBy({ left: -300, behavior: 'smooth' })} aria-label="Scroll deals left" style={{ ...arrowBtnStyle, background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.25)', color: '#fff' }}>
                  <ChevronLeft size={16} />
                </button>
                <button type="button" onClick={() => dealsRef.current?.scrollBy({ left: 300, behavior: 'smooth' })} aria-label="Scroll deals right" style={{ ...arrowBtnStyle, background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.25)', color: '#fff' }}>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>

          <div ref={dealsRef} className="snnx-h-scroll">
            {dealItems.list.map((p) => {
              const mrp = Number(p.mrp || p.price || 0);
              const eff = getEffectivePrice(p);
              const saved = Math.max(0, mrp - eff);
              return (
                <div key={`deal-${p.id}`} className="snnx-h-card">
                  <ProductCard product={p} />
                  {saved > 0 && (
                    <div style={{ marginTop: 6, padding: '4px 10px', borderRadius: 999, background: 'rgba(250,204,21,0.18)', border: '1px solid rgba(250,204,21,0.4)', color: '#fde047', fontSize: 11.5, fontWeight: 800, textAlign: 'center' }}>
                      Save ₹{saved.toLocaleString('en-IN')} ({Math.round(Number(p.discount_percent))}% OFF)
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. Explore Different Categories — Dynamic Retail Hub */}
      {mainCategories.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Browse The Store"
            title="Explore Different Categories"
            subtitle="Jump across Jewellery, Hair Accessories, Beauty, Skincare, Daily Essentials, Gadgets & Tools."
            action={
              <Link to="/shop" style={viewAllLinkStyle}>
                All Categories <ArrowRight size={13} />
              </Link>
            }
          />
          <div className="snnx-cat-grid">
            {mainCategories.map((cat) => {
              const { Icon, bg, fg } = getCatVisual(cat.name);
              return (
                <Link
                  key={cat.id}
                  to={`/shop?category=${encodeURIComponent(cat.slug || cat.id)}`}
                  className="snnx-cat-tile"
                >
                  <div style={{ width: 46, height: 46, borderRadius: 14, background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={22} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13.5, fontWeight: 800, color: '#0F2142', lineHeight: 1.25 }}>
                      {cat.name}
                    </p>
                    <p style={{ margin: '2px 0 0', fontSize: 11.5, color: '#64748b', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {cat.description || 'Explore collection'}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 7. Mix & Match / Cross-Category Discovery — Split Editorial + Horizontal */}
      {crossItems.length > 0 && (
        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 18, padding: 'clamp(16px, 3vw, 24px)' }}>
          <div className="snnx-split-row">
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: 'fit-content', padding: '5px 10px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                <Compass size={13} /> Cross-Category Mix
              </span>
              <h2 style={{ margin: 0, fontSize: 'clamp(20px, 2.5vw, 26px)', fontWeight: 900, color: '#0F2142', lineHeight: 1.2 }}>
                Mix, Match &amp; Discover Something New
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: '#475569', lineHeight: 1.6 }}>
                Customers exploring {product?.category_name || 'this item'} also discover complementary picks across jewellery, accessories, beauty &amp; daily essentials.
              </p>
              <Link to="/shop" style={{ ...viewAllLinkStyle, width: 'fit-content', marginTop: 4 }}>
                Browse Full Catalog <ArrowRight size={13} />
              </Link>
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginBottom: 10 }} className="snnx-scroll-arrows">
                <button type="button" onClick={() => crossRef.current?.scrollBy({ left: -280, behavior: 'smooth' })} aria-label="Scroll mix & match left" style={arrowBtnStyle}>
                  <ChevronLeft size={15} />
                </button>
                <button type="button" onClick={() => crossRef.current?.scrollBy({ left: 280, behavior: 'smooth' })} aria-label="Scroll mix & match right" style={arrowBtnStyle}>
                  <ChevronRight size={15} />
                </button>
              </div>
              <div ref={crossRef} className="snnx-h-scroll">
                {crossItems.map((p) => (
                  <div key={`cross-${p.id}`} className="snnx-h-card">
                    <ProductCard product={p} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 8. Recently Viewed Products */}
      {recentList.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Your History"
            title="Recently Viewed Products"
            subtitle="Pick up right where you left off."
            scrollRef={recentRef}
            action={
              <button
                type="button"
                onClick={() => {
                  clearRecentlyViewed();
                  setRecentList([]);
                  toast.success('Recently viewed history cleared');
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '6px 11px',
                  borderRadius: 999,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#475569',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Trash2 size={12} /> Clear
              </button>
            }
          />
          <div ref={recentRef} className="snnx-h-scroll">
            {recentList.map((p) => (
              <div key={`rec-${p.id}`} className="snnx-h-card-sm">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 9. More To Discover — Vertical Paginated Grid */}
      {others.length > 0 && (
        <section style={{ paddingTop: 28, borderTop: '1px solid #e2e8f0' }}>
          <SectionHeading
            eyebrow="Keep Exploring"
            title="More Products To Discover"
            subtitle="Every approved Shiv Novelty NX item across all retail categories."
          />
          <div className="snnx-v-grid">
            {others.map((p) => (
              <ProductCard key={`more-${p.id}`} product={p} />
            ))}
          </div>
          {moreHasNext && (
            <div style={{ textAlign: 'center', marginTop: 24 }}>
              <button
                type="button"
                onClick={loadMoreCatalog}
                disabled={loadingMore}
                style={{
                  padding: '12px 28px',
                  borderRadius: 999,
                  border: '1.5px solid #0F2142',
                  background: '#fff',
                  color: '#0F2142',
                  fontSize: 13.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {loadingMore ? 'Loading More...' : 'Load More Products'}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Responsive CSS */}
      <style>{`
        .snnx-h-scroll {
          display: flex;
          gap: 14px;
          overflow-x: auto;
          scroll-snap-type: x proximity;
          padding-bottom: 8px;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: thin;
        }
        .snnx-h-scroll::-webkit-scrollbar { height: 5px; }
        .snnx-h-scroll::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; }
        .snnx-h-card {
          flex: 0 0 clamp(168px, 44vw, 232px);
          scroll-snap-align: start;
        }
        .snnx-h-card-sm {
          flex: 0 0 clamp(152px, 38vw, 196px);
          scroll-snap-align: start;
        }
        .snnx-v-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 16px;
        }
        .snnx-cat-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 12px;
        }
        .snnx-cat-tile {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 14px;
          border-radius: 14px;
          background: #fff;
          border: 1px solid #e2e8f0;
          text-decoration: none;
          transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
        }
        .snnx-cat-tile:hover {
          transform: translateY(-2px);
          border-color: #c4b5fd;
          box-shadow: 0 10px 24px rgba(15, 33, 66, 0.08);
        }
        .snnx-combo-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 260px;
          gap: 20px;
          align-items: center;
        }
        .snnx-combo-items {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 12px;
        }
        .snnx-combo-plus {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: #f1f5f9;
          flex-shrink: 0;
        }
        .snnx-combo-summary {
          padding: 18px;
          border-radius: 14px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        .snnx-split-row {
          display: grid;
          grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
          gap: 24px;
          align-items: center;
        }
        @media (max-width: 1280px) {
          .snnx-v-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
          .snnx-cat-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        }
        @media (max-width: 1024px) {
          .snnx-v-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
          .snnx-cat-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
          .snnx-combo-grid { grid-template-columns: 1fr; }
          .snnx-split-row { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
          .snnx-v-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
          .snnx-cat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
          .snnx-cat-tile { padding: 10px; gap: 8px; }
          .snnx-combo-plus { display: none; }
          .snnx-combo-items { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .snnx-scroll-arrows { display: none !important; }
        }
      `}</style>
    </div>
  );
}

import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ShoppingCart, Heart, Star, ChevronLeft, ChevronRight, Minus, Plus,
  Ruler, X, Check, CheckCircle2, ShieldCheck, Truck, Package, Home,
  Maximize2, Gem, BadgeCheck, Headphones, Flame,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import toast from 'react-hot-toast';
import ReviewSection from '../components/ReviewSection';
import ShareProductButton from '../components/ShareProductButton';
import ProductDiscoverySuite from '../components/ProductDiscoverySuite';
import { trackFashionEvent } from '../utils/sessionTracking';
import { recordProductView } from '../utils/recentlyViewed';
import { getSelectorLabel, ATTRIBUTE_LIBRARY } from '../config/sizeMatrix';

function RetailSizeGuideModal({ guide, categoryName, onClose }) {
  useEffect(() => {
    const fn = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', fn);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', fn); document.body.style.overflow = ''; };
  }, [onClose]);

  const columns = Array.isArray(guide?.columns) ? guide.columns : [];
  const rows = Array.isArray(guide?.rows) ? guide.rows : [];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(17,17,17,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div style={{ background: '#fff', width: '100%', maxWidth: 680, maxHeight: '88vh', borderRadius: 18, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #E5DEC9' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Ruler size={18} color="#111111" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#111111' }}>{guide?.name || `${categoryName || 'Product'} Size Guide`}</h3>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#FBF8F1', color: '#111111', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ overflowY: 'auto', padding: 20 }}>
          {rows.length > 0 && columns.length > 0 && (
            <div style={{ overflowX: 'auto', marginBottom: 18 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#111111', color: '#FBF8F1' }}>
                    <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, textTransform: 'uppercase' }}>Size</th>
                    {columns.map((col) => (
                      <th key={col.key} style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, textTransform: 'uppercase' }}>{col.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr key={idx} style={{ background: idx % 2 === 0 ? '#fff' : '#FBF8F1', borderBottom: '1px solid #E5DEC9' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 800, color: '#111111' }}>{row.size}</td>
                      {columns.map((col) => (
                        <td key={col.key} style={{ padding: '10px 12px', color: '#2C2A27' }}>{row[col.key] ?? '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {guide?.fit_note && (
            <div style={{ background: '#FBF8F1', border: '1px solid #E5DEC9', borderRadius: 12, padding: 14, fontSize: 13, color: '#2C2A27', lineHeight: 1.55 }}>
              <strong>How to Measure:</strong> {guide.fit_note}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImageLightbox({ images, activeIdx, setActiveIdx, title, onClose }) {
  useEffect(() => {
    const fn = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setActiveIdx((i) => (i + 1) % images.length);
      if (e.key === 'ArrowLeft') setActiveIdx((i) => (i - 1 + images.length) % images.length);
    };
    document.addEventListener('keydown', fn);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', fn); document.body.style.overflow = ''; };
  }, [images.length, onClose, setActiveIdx]);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(17,17,17,0.92)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <button onClick={onClose} aria-label="Close zoom"
        style={{ position: 'fixed', top: 20, right: 20, width: 42, height: 42, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(17,17,17,0.8)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <X size={20} />
      </button>
      {images.length > 1 && (
        <button onClick={() => setActiveIdx((i) => (i - 1 + images.length) % images.length)} aria-label="Previous image"
          style={{ position: 'fixed', left: 16, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.92)', color: '#111111', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ChevronLeft size={22} />
        </button>
      )}
      <img src={images[activeIdx] || images[0]} alt={title}
        style={{ maxWidth: '92vw', maxHeight: '86vh', objectFit: 'contain', borderRadius: 12 }} />
      {images.length > 1 && (
        <button onClick={() => setActiveIdx((i) => (i + 1) % images.length)} aria-label="Next image"
          style={{ position: 'fixed', right: 16, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.92)', color: '#111111', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ChevronRight size={22} />
        </button>
      )}
      <div style={{ position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: 999 }}>
        {activeIdx + 1} / {images.length}
      </div>
    </div>
  );
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, fetchCart } = useAuth();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeImg, setActiveImg] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [wishlisted, setWishlisted] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showLightbox, setShowLightbox] = useState(false);

  const loadProduct = () => {
    api.get(`/products/${id}`)
      .then((res) => {
        const prod = res.data;
        setProduct(prod);
        setWishlisted(Boolean(prod?.is_wishlisted));
        const vars = Array.isArray(prod?.variants) ? prod.variants : [];
        const firstInStock = vars.find((v) => v.is_available !== false && Number(v.stock) > 0);
        setSelectedVariant(firstInStock || vars[0] || null);
        if (prod?.title) document.title = `${prod.title} | Shiv Novelty NX`;
        if (prod?.id) {
          recordProductView(prod);
          trackFashionEvent({ event_type: 'product_view', product_id: Number(prod.id) });
        }
      })
      .catch(() => navigate('/shop'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setLoading(true);
    setActiveImg(0);
    setQuantity(1);
    setShowLightbox(false);
    loadProduct();
  }, [id]);

  // Derived universal sizing state (preserves full Shiv Novelty NX size matrix!)
  const sizeMode = useMemo(() => {
    if (!product) return 'no_size';
    if (product.size_mode) return product.size_mode;
    if (['no_size', 'free_size', 'standard_size'].includes(product.size_system)) return product.size_system;
    const vars = product.variants || [];
    const distinctSizes = [...new Set(vars.map((v) => String(v.size || '').trim().toUpperCase()).filter(Boolean))];
    if (!distinctSizes.length || distinctSizes.every((s) => s === 'NO SIZE')) return 'no_size';
    if (distinctSizes.length === 1 && distinctSizes[0] === 'FREE SIZE') return 'free_size';
    if (distinctSizes.length === 1 && (distinctSizes[0] === 'STANDARD SIZE' || distinctSizes[0] === 'STANDARD')) return 'standard_size';
    return distinctSizes.length > 1 ? 'multiple_sizes' : 'no_size';
  }, [product]);

  const variants = useMemo(() => (Array.isArray(product?.variants) ? product.variants : []), [product]);

  const hasLabelledVariants = useMemo(
    () => variants.some((v) => v.variant_label || (v.attribute_values && Object.keys(v.attribute_values).length > 0)),
    [variants]
  );

  const distinctSizes = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const v of variants) {
      const s = String(v.size || '').trim();
      if (!s || seen.has(s.toUpperCase())) continue;
      if (['NO SIZE', 'FREE SIZE', 'STANDARD SIZE', 'STANDARD'].includes(s.toUpperCase())) continue;
      seen.add(s.toUpperCase());
      out.push(s);
    }
    return out;
  }, [variants]);

  const galleryImages = useMemo(() => {
    const base = Array.isArray(product?.images) && product.images.length
      ? product.images.map((img) => img.image_url)
      : (product?.primary_image ? [product.primary_image] : []);
    if (selectedVariant?.image_url && !base.includes(selectedVariant.image_url)) {
      return [selectedVariant.image_url, ...base];
    }
    return base.length ? base : ['https://placehold.co/700x700/FBF8F1/6E6A63?text=No+Image'];
  }, [product, selectedVariant]);

  const handleSelectVariant = (v) => {
    setSelectedVariant(v);
    setQuantity(1);
    if (v?.image_url) {
      const idx = galleryImages.indexOf(v.image_url);
      if (idx >= 0) setActiveImg(idx);
      else setActiveImg(0);
    }
  };

  // Pricing resolved from active variant or base product
  const baseMrp = Number(product?.mrp || product?.price || 0);
  const baseDisc = Number(product?.discount_percent || 0);
  const baseSell = baseDisc > 0 ? Math.round(baseMrp * (1 - baseDisc / 100)) : baseMrp;
  const activeMrp = Number(selectedVariant?.mrp || baseMrp || 0);
  const activeSell = selectedVariant?.selling_price != null && Number(selectedVariant.selling_price) > 0
    ? Number(selectedVariant.selling_price)
    : baseSell;
  const activeDiscount = activeMrp > activeSell && activeMrp > 0
    ? Math.round(((activeMrp - activeSell) / activeMrp) * 100)
    : Math.round(baseDisc);

  const isInStock = selectedVariant
    ? (selectedVariant.is_available !== false && Number(selectedVariant.stock) > 0)
    : (Number(product?.total_stock ?? 0) > 0);
  const activeStock = Number(selectedVariant?.stock ?? product?.total_stock ?? 0);

  const handleAddToCart = async (redirect = false) => {
    if (!user) { toast.error('Please login to continue'); navigate('/login'); return; }
    if (!isInStock) { toast.error('This option is currently out of stock'); return; }
    setAdding(true);
    try {
      await api.post('/cart', {
        product_id: product.id,
        variant_id: selectedVariant?.id || undefined,
        quantity,
        selected_colour: selectedVariant?.color || undefined,
      });
      await fetchCart();
      trackFashionEvent({ event_type: 'cart_add', product_id: product.id });
      toast.success('Added to cart!');
      if (redirect) navigate('/cart');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to add to cart');
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = async () => {
    if (!user) { toast.error('Please login to save items'); return; }
    try {
      const res = await api.post('/users/wishlist', { product_id: product.id });
      setWishlisted(res.data.wishlisted);
      toast.success(res.data.wishlisted ? 'Saved to wishlist' : 'Removed from wishlist');
    } catch { toast.error('Failed to update wishlist'); }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF' }}>
        <div className="spinner" />
      </div>
    );
  }
  if (!product) return null;

  const selectorLabel = getSelectorLabel(product.size_system, product.category_slug, product.category_name);
  const attrsEntries = Object.entries({
    ...(product.attributes && typeof product.attributes === 'object' ? product.attributes : {}),
    ...(product.custom_attributes && typeof product.custom_attributes === 'object' ? product.custom_attributes : {}),
  }).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
  const specsEntries = Object.entries(
    product.specifications && typeof product.specifications === 'object' ? product.specifications : {}
  ).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');

  // Short crisp summary line directly beneath price (matching reference)
  const shortSummary = (() => {
    const raw = String(product.description || '').replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    return raw.length > 135 ? `${raw.slice(0, 132).trim()}…` : raw;
  })();

  // Dynamic 2-column Product Highlights (real attributes/specs first, tasteful retail defaults as fill)
  const highlights = (() => {
    const fromAttrs = [...attrsEntries, ...specsEntries]
      .slice(0, 6)
      .map(([k, v]) => `${ATTRIBUTE_LIBRARY[k]?.label || k.replace(/_/g, ' ')}: ${String(v)}`);
    if (fromAttrs.length >= 4) return fromAttrs.slice(0, 6);
    const defaults = [
      'Premium Quality Finish',
      'Carefully Inspected Before Dispatch',
      'Authentic Shiv Novelty NX Collection',
      'Safe & Protective Packaging',
      'Ideal for Daily & Festive Use',
      'Fast Pan-India Delivery',
    ];
    return [...fromAttrs, ...defaults].slice(0, 6);
  })();

  const avgRating = Number(product.avg_rating || 0);
  const reviewCount = Number(product.review_count || 0);
  const unitsSold = Number(product.units_sold || product.sold_count || 0);
  const skuCode = selectedVariant?.sku || product.sku || product.product_code || `SNX-${product.id}`;

  return (
    <main style={{ background: '#FFFFFF', minHeight: '80vh', padding: '18px 0 60px', overflowX: 'hidden' }}>
      <div className="wrap">
        {/* Clean Reference Breadcrumb */}
        <nav className="snnx-breadcrumb" aria-label="Breadcrumb">
          <Link to="/" className="snnx-bc-link" aria-label="Home"><Home size={14} /></Link>
          <ChevronRight size={13} color="#9E988E" />
          <Link to="/shop" className="snnx-bc-link">Shop</Link>
          {product.category_name && (
            <>
              <ChevronRight size={13} color="#9E988E" />
              <Link to={`/shop?category=${product.category_slug || ''}`} className="snnx-bc-link">
                {product.category_name}
              </Link>
            </>
          )}
          <ChevronRight size={13} color="#9E988E" />
          <span className="snnx-bc-current">{product.title}</span>
        </nav>

        {/* Main Two-Column Luxury Layout */}
        <div className="snnx-pdp-layout">
          {/* LEFT: Vertical Thumbnail Strip + Large Rounded Hero Image */}
          <div className="snnx-gallery-wrap">
            {galleryImages.length > 1 && (
              <div className="snnx-thumb-rail" role="tablist" aria-label="Product images">
                {galleryImages.map((url, idx) => (
                  <button
                    key={url + idx}
                    type="button"
                    onClick={() => setActiveImg(idx)}
                    aria-label={`View photo ${idx + 1}`}
                    className={`snnx-thumb-btn ${idx === activeImg ? 'is-active' : ''}`}
                  >
                    <img src={url} alt="" />
                  </button>
                ))}
              </div>
            )}

            <div className="snnx-hero-frame">
              <img
                src={galleryImages[activeImg] || galleryImages[0]}
                alt={product.title}
                onClick={() => setShowLightbox(true)}
                className="snnx-hero-img"
              />

              {/* Top-left subtle premium badge */}
              <div className="snnx-hero-badge">
                <Gem size={12} />
                <span>{product.is_featured ? 'Premium Pick' : (activeDiscount >= 20 ? 'Best Value' : 'Genuine Pick')}</span>
              </div>

              {/* Left / Right arrows */}
              {galleryImages.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() => setActiveImg((i) => (i - 1 + galleryImages.length) % galleryImages.length)}
                    className="snnx-gallery-arrow snnx-arrow-left"
                  >
                    <ChevronLeft size={19} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setActiveImg((i) => (i + 1) % galleryImages.length)}
                    className="snnx-gallery-arrow snnx-arrow-right"
                  >
                    <ChevronRight size={19} />
                  </button>
                </>
              )}

              {/* Bottom-left counter pill */}
              <div className="snnx-img-counter">
                {activeImg + 1} / {galleryImages.length}
              </div>

              {/* Bottom-right fullscreen zoom button */}
              <button
                type="button"
                aria-label="Zoom image"
                onClick={() => setShowLightbox(true)}
                className="snnx-zoom-btn"
              >
                <Maximize2 size={16} />
              </button>
            </div>
          </div>

          {/* RIGHT: Clean Airy Purchase Panel */}
          <div className="snnx-info-col">
            {/* Category Pill + Share */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Link
                to={product.category_slug ? `/shop?category=${product.category_slug}` : '/shop'}
                className="snnx-cat-pill"
              >
                {product.category_name || 'Shiv Novelty NX'}
              </Link>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShareProductButton product={product} />
                <button
                  type="button"
                  onClick={handleWishlist}
                  aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                  className={`snnx-icon-circle ${wishlisted ? 'is-loved' : ''}`}
                >
                  <Heart size={17} color={wishlisted ? '#E11D48' : '#111111'} fill={wishlisted ? '#E11D48' : 'none'} />
                </button>
              </div>
            </div>

            {/* Product Title */}
            <h1 className="snnx-pdp-title">{product.title}</h1>

            {/* Rating + Stock / Sold Row */}
            <div className="snnx-rating-row">
              {avgRating > 0 ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ display: 'inline-flex', gap: 1 }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        size={14}
                        color="#F59E0B"
                        fill={n <= Math.round(avgRating) ? '#F59E0B' : 'none'}
                      />
                    ))}
                  </span>
                  <strong style={{ color: '#111111', fontSize: 13 }}>{avgRating.toFixed(1)}</strong>
                  <span style={{ color: '#6E6A63', fontSize: 13 }}>({reviewCount} {reviewCount === 1 ? 'Review' : 'Reviews'})</span>
                </span>
              ) : (
                <span style={{ color: '#6E6A63', fontSize: 12.5, fontWeight: 600 }}>SKU: {skuCode}</span>
              )}

              <span style={{ color: '#DFD8CA' }}>|</span>

              {unitsSold > 0 ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#2C2A27', fontSize: 13, fontWeight: 700 }}>
                  <Flame size={14} color="#EA580C" fill="#EA580C" /> {unitsSold}+ Sold
                </span>
              ) : (
                <span style={{ fontSize: 12.5, fontWeight: 700, color: isInStock ? '#15803D' : '#DC2626' }}>
                  {isInStock ? (activeStock <= 5 ? `Only ${activeStock} left` : 'In Stock') : 'Out of Stock'}
                </span>
              )}
            </div>

            {/* Prominent Price Row */}
            <div className="snnx-price-row">
              <span className="snnx-price-now">₹{activeSell.toLocaleString('en-IN')}</span>
              {activeMrp > activeSell && (
                <>
                  <span className="snnx-price-mrp">₹{activeMrp.toLocaleString('en-IN')}</span>
                  {activeDiscount > 0 && (
                    <span className="snnx-discount-pill">{activeDiscount}% OFF</span>
                  )}
                </>
              )}
            </div>

            {/* Concise Description Snippet */}
            {shortSummary && <p className="snnx-short-desc">{shortSummary}</p>}

            {/* 4-Item Warm Ivory Trust Bar */}
            <div className="snnx-mini-trust-bar">
              <div><Gem size={16} /> <span>Premium Quality</span></div>
              <div><BadgeCheck size={16} /> <span>Trusted Brand</span></div>
              <div><Truck size={16} /> <span>Fast Delivery</span></div>
              <div><Headphones size={16} /> <span>Dedicated Support</span></div>
            </div>

            {/* Universal Size Matrix (Hidden on NO SIZE!) */}
            {sizeMode === 'free_size' && (
              <div className="snnx-size-badge">
                <Check size={14} color="#111111" />
                <span>Size:</span>
                <strong>FREE SIZE</strong>
              </div>
            )}
            {sizeMode === 'standard_size' && (
              <div className="snnx-size-badge">
                <Package size={14} color="#111111" />
                <span>Size:</span>
                <strong>STANDARD SIZE</strong>
              </div>
            )}

            {(sizeMode === 'multiple_sizes' || sizeMode === 'custom_size') && distinctSizes.length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#111111' }}>{selectorLabel}</span>
                  {product.size_guide && (
                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: '#111111', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      <Ruler size={14} /> Size Guide
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {distinctSizes.map((sz) => {
                    const matchVar =
                      variants.find((v) => String(v.size).trim().toUpperCase() === sz.toUpperCase() && (!selectedVariant?.color || v.color === selectedVariant.color)) ||
                      variants.find((v) => String(v.size).trim().toUpperCase() === sz.toUpperCase());
                    const active = selectedVariant?.size?.toUpperCase() === sz.toUpperCase();
                    const oos = !matchVar || matchVar.is_available === false || Number(matchVar.stock) <= 0;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => matchVar && handleSelectVariant(matchVar)}
                        className={`snnx-option-pill ${active ? 'is-active' : ''} ${oos ? 'is-oos' : ''}`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {hasLabelledVariants && variants.length > 1 && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#111111', marginBottom: 8 }}>Choose Option</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {variants.map((v) => {
                    const label =
                      v.variant_label ||
                      Object.values(v.attribute_values || {}).filter(Boolean).join(' · ') ||
                      v.color ||
                      v.size;
                    const active = selectedVariant?.id === v.id;
                    const oos = v.is_available === false || Number(v.stock) <= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handleSelectVariant(v)}
                        className={`snnx-option-pill ${active ? 'is-active' : ''} ${oos ? 'is-oos' : ''}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity Stepper + Add to Cart + Buy Now */}
            <div className="snnx-cta-row">
              <div className="snnx-qty-box">
                <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                  <Minus size={15} />
                </button>
                <span>{quantity}</span>
                <button type="button" aria-label="Increase quantity" onClick={() => setQuantity((q) => Math.min(Math.max(1, activeStock), q + 1))}>
                  <Plus size={15} />
                </button>
              </div>

              <button
                type="button"
                disabled={adding || !isInStock}
                onClick={() => handleAddToCart(false)}
                className="snnx-btn-cart"
              >
                <ShoppingCart size={17} /> {adding ? 'Adding…' : (isInStock ? 'Add to Cart' : 'Out of Stock')}
              </button>

              <button
                type="button"
                disabled={adding || !isInStock}
                onClick={() => handleAddToCart(true)}
                className="snnx-btn-buy"
              >
                Buy Now
              </button>
            </div>

            {/* 3 Service Benefit Cards */}
            <div className="snnx-service-cards">
              <div className="snnx-service-card">
                <BadgeCheck size={20} color="#111111" />
                <div>
                  <strong>Quality Assured</strong>
                  <span>Checked Before Dispatch</span>
                </div>
              </div>
              <div className="snnx-service-card">
                <ShieldCheck size={20} color="#111111" />
                <div>
                  <strong>Secure Payment</strong>
                  <span>100% Safe Online UPI</span>
                </div>
              </div>
              <div className="snnx-service-card">
                <Truck size={20} color="#111111" />
                <div>
                  <strong>Free Shipping</strong>
                  <span>On Orders Above ₹1599</span>
                </div>
              </div>
            </div>

            {/* Product Highlights (2-Column Checklist) */}
            <div className="snnx-highlights-block">
              <h2 className="snnx-highlights-title">Product Highlights</h2>
              <div className="snnx-highlights-grid">
                {highlights.map((item, idx) => (
                  <div key={idx} className="snnx-highlight-item">
                    <CheckCircle2 size={15} color="#111111" style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Full Product Details & Specifications Section */}
        {(product.description || attrsEntries.length > 0 || specsEntries.length > 0) && (
          <section className="snnx-details-panel">
            {product.description && (
              <div>
                <h2 className="snnx-section-h2">Product Description</h2>
                <p style={{ margin: 0, fontSize: 14, color: '#2C2A27', lineHeight: 1.75, whiteSpace: 'pre-line' }}>
                  {product.description}
                </p>
              </div>
            )}
            {(attrsEntries.length > 0 || specsEntries.length > 0) && (
              <div>
                <h2 className="snnx-section-h2">Specifications &amp; Details</h2>
                <div style={{ border: '1px solid #E5DEC9', borderRadius: 12, overflow: 'hidden' }}>
                  {[...attrsEntries, ...specsEntries].map(([k, v], idx) => (
                    <div
                      key={k + idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(120px, 180px) 1fr',
                        padding: '10px 14px',
                        fontSize: 13,
                        background: idx % 2 === 0 ? '#FBF8F1' : '#FFFFFF',
                        borderBottom: '1px solid #EFE9DD',
                      }}
                    >
                      <span style={{ fontWeight: 700, color: '#6E6A63' }}>{ATTRIBUTE_LIBRARY[k]?.label || k.replace(/_/g, ' ')}</span>
                      <span style={{ fontWeight: 600, color: '#111111' }}>{String(v)}</span>
                    </div>
                  ))}
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 180px) 1fr', padding: '10px 14px', fontSize: 13, background: '#FFFFFF' }}>
                    <span style={{ fontWeight: 700, color: '#6E6A63' }}>SKU</span>
                    <span style={{ fontWeight: 600, color: '#111111', fontFamily: 'monospace' }}>{skuCode}</span>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Reviews */}
        <div style={{ marginTop: 32 }}>
          <ReviewSection productId={product.id} reviews={product.reviews || []} onReviewAdded={loadProduct} />
        </div>

        {/* Multi-Layout Discovery Suite ("You Might Also Like", Similar, Combos, Recently Viewed) */}
        <ProductDiscoverySuite
          product={product}
          selectedVariant={selectedVariant}
          onCartUpdated={fetchCart}
        />
      </div>

      {showGuide && product.size_guide && (
        <RetailSizeGuideModal guide={product.size_guide} categoryName={product.category_name} onClose={() => setShowGuide(false)} />
      )}
      {showLightbox && (
        <ImageLightbox
          images={galleryImages}
          activeIdx={activeImg}
          setActiveIdx={setActiveImg}
          title={product.title}
          onClose={() => setShowLightbox(false)}
        />
      )}

      <style>{`
        .snnx-breadcrumb {
          display: flex;
          align-items: center;
          gap: 7px;
          font-size: 12.5px;
          color: #6E6A63;
          margin-bottom: 18px;
          flex-wrap: wrap;
        }
        .snnx-bc-link {
          display: inline-flex;
          align-items: center;
          color: #6E6A63;
          text-decoration: none;
          font-weight: 500;
          transition: color 0.15s;
        }
        .snnx-bc-link:hover { color: #111111; }
        .snnx-bc-current {
          color: #111111;
          font-weight: 700;
        }

        .snnx-pdp-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
          gap: clamp(24px, 3.5vw, 44px);
          align-items: start;
        }

        .snnx-gallery-wrap {
          display: flex;
          gap: 14px;
          align-items: flex-start;
        }
        .snnx-thumb-rail {
          display: flex;
          flex-direction: column;
          gap: 10px;
          width: 74px;
          flex-shrink: 0;
          max-height: 540px;
          overflow-y: auto;
        }
        .snnx-thumb-btn {
          width: 72px;
          height: 72px;
          border-radius: 12px;
          overflow: hidden;
          border: 1.5px solid #E5DEC9;
          padding: 2px;
          background: #FFFFFF;
          cursor: pointer;
          flex-shrink: 0;
          transition: border-color 0.15s, transform 0.15s;
        }
        .snnx-thumb-btn.is-active {
          border: 2px solid #111111;
        }
        .snnx-thumb-btn img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: 9px;
          display: block;
        }

        .snnx-hero-frame {
          position: relative;
          flex: 1;
          min-width: 0;
          aspect-ratio: 1 / 1;
          border-radius: 18px;
          overflow: hidden;
          background: #FBF8F1;
          border: 1px solid #EFE9DD;
        }
        .snnx-hero-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          cursor: zoom-in;
          display: block;
        }
        .snnx-hero-badge {
          position: absolute;
          top: 14px;
          left: 14px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: rgba(17, 17, 17, 0.86);
          color: #FBF8F1;
          font-size: 11.5px;
          font-weight: 700;
          padding: 5px 12px;
          border-radius: 999px;
          letter-spacing: 0.02em;
          backdrop-filter: blur(4px);
        }
        .snnx-gallery-arrow {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          width: 38px;
          height: 38px;
          border-radius: 50%;
          border: 1px solid #EFE9DD;
          background: rgba(255, 255, 255, 0.94);
          color: #111111;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
          transition: transform 0.15s, background 0.15s;
        }
        .snnx-gallery-arrow:hover { background: #111111; color: #FFFFFF; }
        .snnx-arrow-left { left: 14px; }
        .snnx-arrow-right { right: 14px; }
        .snnx-img-counter {
          position: absolute;
          bottom: 14px;
          left: 14px;
          background: rgba(17, 17, 17, 0.78);
          color: #FFFFFF;
          font-size: 11.5px;
          font-weight: 700;
          padding: 4px 11px;
          border-radius: 999px;
        }
        .snnx-zoom-btn {
          position: absolute;
          bottom: 14px;
          right: 14px;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: rgba(17, 17, 17, 0.8);
          color: #FFFFFF;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s;
        }
        .snnx-zoom-btn:hover { background: #111111; }

        .snnx-info-col {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }
        .snnx-cat-pill {
          display: inline-flex;
          align-items: center;
          background: #EFE9DD;
          color: #2C2A27;
          font-size: 11.5px;
          font-weight: 700;
          padding: 5px 12px;
          border-radius: 999px;
          text-decoration: none;
          letter-spacing: 0.02em;
        }
        .snnx-icon-circle {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: 1px solid #DFD8CA;
          background: #FFFFFF;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.15s, border-color 0.15s;
        }
        .snnx-icon-circle.is-loved { background: #FFF1F2; border-color: #FECDD3; }

        .snnx-pdp-title {
          margin: 0;
          font-size: clamp(23px, 2.7vw, 31px);
          font-weight: 900;
          color: #111111;
          line-height: 1.2;
          letter-spacing: -0.02em;
        }
        .snnx-rating-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }
        .snnx-price-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
        }
        .snnx-price-now {
          font-size: clamp(28px, 3vw, 34px);
          font-weight: 900;
          color: #111111;
          letter-spacing: -0.02em;
          line-height: 1;
        }
        .snnx-price-mrp {
          font-size: 18px;
          color: #8C877E;
          text-decoration: line-through;
          font-weight: 500;
        }
        .snnx-discount-pill {
          background: #111111;
          color: #FBF8F1;
          font-size: 11.5px;
          font-weight: 800;
          padding: 5px 12px;
          border-radius: 999px;
          letter-spacing: 0.03em;
        }
        .snnx-short-desc {
          margin: 0;
          font-size: 13.5px;
          color: #4A4640;
          line-height: 1.6;
        }

        .snnx-mini-trust-bar {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          background: #FBF8F1;
          border: 1px solid #EFE9DD;
          border-radius: 12px;
          padding: 12px 10px;
        }
        .snnx-mini-trust-bar > div {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 700;
          color: #111111;
          text-align: center;
          line-height: 1.25;
        }

        .snnx-size-badge {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 7px 14px;
          border-radius: 999px;
          background: #FBF8F1;
          border: 1px solid #DFD8CA;
          width: fit-content;
          font-size: 12.5px;
          color: #6E6A63;
        }
        .snnx-size-badge strong { color: #111111; }

        .snnx-option-pill {
          min-width: 52px;
          padding: 9px 15px;
          border-radius: 10px;
          border: 1.5px solid #DFD8CA;
          background: #FFFFFF;
          color: #111111;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s;
        }
        .snnx-option-pill.is-active {
          border-color: #111111;
          background: #111111;
          color: #FBF8F1;
        }
        .snnx-option-pill.is-oos {
          background: #FBF8F1;
          color: #9E988E;
          text-decoration: line-through;
        }

        .snnx-cta-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .snnx-qty-box {
          display: inline-flex;
          align-items: center;
          border: 1.5px solid #DFD8CA;
          border-radius: 10px;
          height: 46px;
          background: #FFFFFF;
          overflow: hidden;
          flex-shrink: 0;
        }
        .snnx-qty-box button {
          width: 38px;
          height: 100%;
          border: none;
          background: transparent;
          color: #111111;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .snnx-qty-box button:hover { background: #FBF8F1; }
        .snnx-qty-box span {
          width: 36px;
          text-align: center;
          font-weight: 800;
          font-size: 14px;
          color: #111111;
        }
        .snnx-btn-cart {
          flex: 1.25 1 160px;
          height: 46px;
          border-radius: 10px;
          border: none;
          background: #111111;
          color: #FFFFFF;
          font-weight: 800;
          font-size: 14px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          cursor: pointer;
          transition: background 0.15s, opacity 0.15s;
        }
        .snnx-btn-cart:hover:not(:disabled) { background: #2C2A27; }
        .snnx-btn-cart:disabled { opacity: 0.5; cursor: not-allowed; }
        .snnx-btn-buy {
          flex: 1 1 140px;
          height: 46px;
          border-radius: 10px;
          border: 1.5px solid #111111;
          background: #FFFFFF;
          color: #111111;
          font-weight: 800;
          font-size: 14px;
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }
        .snnx-btn-buy:hover:not(:disabled) { background: #FBF8F1; }
        .snnx-btn-buy:disabled { opacity: 0.5; cursor: not-allowed; }

        .snnx-service-cards {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        .snnx-service-card {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 12px;
          border-radius: 12px;
          background: #FBF8F1;
          border: 1px solid #EFE9DD;
        }
        .snnx-service-card strong {
          display: block;
          font-size: 12.5px;
          font-weight: 800;
          color: #111111;
          line-height: 1.25;
        }
        .snnx-service-card span {
          display: block;
          font-size: 11px;
          color: #6E6A63;
          line-height: 1.3;
          margin-top: 2px;
        }

        .snnx-highlights-block {
          padding-top: 14px;
          border-top: 1px solid #EFE9DD;
        }
        .snnx-highlights-title {
          margin: 0 0 12px;
          font-size: 17px;
          font-weight: 900;
          color: #111111;
        }
        .snnx-highlights-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px 16px;
        }
        .snnx-highlight-item {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 13px;
          color: #2C2A27;
          font-weight: 500;
          line-height: 1.4;
        }

        .snnx-details-panel {
          margin-top: 32px;
          padding: clamp(18px, 3vw, 28px);
          border-radius: 18px;
          background: #FFFFFF;
          border: 1px solid #EFE9DD;
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 24px;
        }
        .snnx-section-h2 {
          margin: 0 0 10px;
          font-size: 17px;
          font-weight: 900;
          color: #111111;
        }

        @media (max-width: 900px) {
          .snnx-pdp-layout { grid-template-columns: 1fr; gap: 22px; }
          .snnx-gallery-wrap { flex-direction: column-reverse; }
          .snnx-thumb-rail {
            flex-direction: row;
            width: 100%;
            max-height: none;
            overflow-x: auto;
            padding-bottom: 4px;
          }
          .snnx-thumb-btn { width: 64px; height: 64px; }
          .snnx-mini-trust-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        }
        @media (max-width: 560px) {
          .snnx-service-cards { grid-template-columns: 1fr; }
          .snnx-highlights-grid { grid-template-columns: 1fr; }
          .snnx-cta-row { flex-wrap: wrap; }
          .snnx-qty-box { width: 100%; justify-content: space-between; }
          .snnx-btn-cart, .snnx-btn-buy { flex: 1 1 46%; }
        }
      `}</style>
    </main>
  );
}

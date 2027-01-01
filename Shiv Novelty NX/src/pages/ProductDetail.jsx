import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ShoppingCart, Heart, Star, ChevronLeft, ChevronRight, Minus, Plus,
  ArrowLeft, Ruler, X, Check, ShieldCheck, Truck, RotateCcw, Package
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
    <div onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.58)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', width: '100%', maxWidth: 680, maxHeight: '88vh', borderRadius: 18, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Ruler size={18} color="#3B0B59" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0F2142' }}>{guide?.name || `${categoryName || 'Product'} Size Guide`}</h3>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ overflowY: 'auto', padding: 20 }}>
          {rows.length > 0 && columns.length > 0 && (
            <div style={{ overflowX: 'auto', marginBottom: 18 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#0F2142', color: '#fff' }}>
                    <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, textTransform: 'uppercase' }}>Size</th>
                    {columns.map((col) => (
                      <th key={col.key} style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, textTransform: 'uppercase' }}>{col.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr key={idx} style={{ background: idx % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 800, color: '#0F2142' }}>{row.size}</td>
                      {columns.map((col) => (
                        <td key={col.key} style={{ padding: '10px 12px', color: '#334155' }}>{row[col.key] ?? '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {guide?.fit_note && (
            <div style={{ background: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: 12, padding: 14, fontSize: 13, color: '#3B0B59', lineHeight: 1.55 }}>
              <strong>How to Measure:</strong> {guide.fit_note}
            </div>
          )}
        </div>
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
    loadProduct();
  }, [id]);

  // Derived universal sizing state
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

  // Separate non-size variant options (e.g. Volume 30ml/50ml, Pack of 2/4, Colour)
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
    // If selected variant has its own dedicated image_url, prepend it cleanly
    if (selectedVariant?.image_url && !base.includes(selectedVariant.image_url)) {
      return [selectedVariant.image_url, ...base];
    }
    return base.length ? base : ['https://placehold.co/600x700/f1f5f9/94a3b8?text=No+Image'];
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
    : baseDisc;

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
      <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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

  return (
    <main style={{ background: '#F8FAFC', minHeight: '80vh', padding: '20px 0 56px', overflowX: 'hidden' }}>
      <div className="wrap">
        {/* Breadcrumb */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#64748b', marginBottom: 18, flexWrap: 'wrap' }}>
          <button onClick={() => navigate('/shop')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', cursor: 'pointer', color: '#3B0B59', fontWeight: 700, padding: 0 }}>
            <ArrowLeft size={14} /> Shop
          </button>
          {product.category_name && (
            <>
              <span>/</span>
              <button onClick={() => navigate(`/shop?category=${product.category_slug || ''}`)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', padding: 0 }}>
                {product.category_name}
              </button>
            </>
          )}
          <span>/</span>
          <span style={{ color: '#0F2142', fontWeight: 700 }}>{product.title}</span>
        </nav>

        {/* Main 2-column layout */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1fr)', gap: 28, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 20, padding: 'clamp(16px, 3vw, 28px)' }} className="snnx-pdp-grid">
          {/* Gallery */}
          <div>
            <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: '#f1f5f9', aspectRatio: '1/1', marginBottom: 12 }}>
              <img src={galleryImages[activeImg] || galleryImages[0]} alt={product.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              {activeDiscount > 0 && (
                <span style={{ position: 'absolute', top: 14, left: 14, background: '#9D174D', color: '#fff', fontSize: 12, fontWeight: 800, padding: '5px 11px', borderRadius: 999 }}>
                  {activeDiscount}% OFF
                </span>
              )}
              {galleryImages.length > 1 && (
                <>
                  <button onClick={() => setActiveImg((i) => (i - 1 + galleryImages.length) % galleryImages.length)}
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.9)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ChevronLeft size={18} />
                  </button>
                  <button onClick={() => setActiveImg((i) => (i + 1) % galleryImages.length)}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.9)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
            </div>
            {galleryImages.length > 1 && (
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                {galleryImages.map((url, idx) => (
                  <button key={url + idx} onClick={() => setActiveImg(idx)}
                    style={{ width: 68, height: 68, borderRadius: 10, overflow: 'hidden', border: idx === activeImg ? '2.5px solid #3B0B59' : '1px solid #e2e8f0', padding: 0, cursor: 'pointer', flexShrink: 0, background: '#fff' }}>
                    <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info & Purchase */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {product.category_name || 'Shiv Novelty NX'}
                </span>
                <ShareProductButton product={product} />
              </div>
              <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(20px, 2.5vw, 26px)', fontWeight: 900, color: '#0F2142', lineHeight: 1.25 }}>
                {product.title}
              </h1>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, fontSize: 12.5, color: '#64748b' }}>
                {Number(product.avg_rating) > 0 && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#ecfdf5', color: '#047857', padding: '2px 8px', borderRadius: 999, fontWeight: 800 }}>
                    <Star size={12} fill="#047857" /> {product.avg_rating} ({product.review_count || 0})
                  </span>
                )}
                <span>SKU: <strong style={{ color: '#0F2142' }}>{selectedVariant?.sku || product.sku || product.product_code || `SNX-${product.id}`}</strong></span>
                <span style={{ fontWeight: 700, color: isInStock ? '#059669' : '#dc2626' }}>
                  {isInStock ? (activeStock <= 5 ? `Only ${activeStock} left!` : 'In Stock') : 'Out of Stock'}
                </span>
              </div>
            </div>

            {/* Price */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '12px 16px', background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: 28, fontWeight: 900, color: '#0F2142' }}>₹{activeSell}</span>
              {activeMrp > activeSell && (
                <>
                  <span style={{ fontSize: 15, color: '#94a3b8', textDecoration: 'line-through' }}>₹{activeMrp}</span>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: '#059669' }}>Save ₹{activeMrp - activeSell} ({activeDiscount}% OFF)</span>
                </>
              )}
            </div>

            {/* Size Badge for FREE SIZE / STANDARD SIZE (Hidden completely on NO SIZE!) */}
            {sizeMode === 'free_size' && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 10, background: '#faf5ff', border: '1px solid #d8b4fe', width: 'fit-content', fontSize: 13 }}>
                <Check size={15} color="#3B0B59" />
                <span style={{ color: '#475569', fontWeight: 600 }}>Size:</span>
                <strong style={{ color: '#3B0B59' }}>FREE SIZE</strong>
              </div>
            )}
            {sizeMode === 'standard_size' && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 10, background: '#f1f5f9', border: '1px solid #cbd5e1', width: 'fit-content', fontSize: 13 }}>
                <Package size={15} color="#0F2142" />
                <span style={{ color: '#475569', fontWeight: 600 }}>Size:</span>
                <strong style={{ color: '#0F2142' }}>STANDARD SIZE</strong>
              </div>
            )}

            {/* Multi-Size Selector (Bangles 2.2-2.10, Rings, Belts 28"-40", Watches) */}
            {(sizeMode === 'multiple_sizes' || sizeMode === 'custom_size') && distinctSizes.length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#0F2142' }}>{selectorLabel}:</span>
                  {product.size_guide && (
                    <button type="button" onClick={() => setShowGuide(true)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: '#3B0B59', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', textDecoration: 'underline' }}>
                      <Ruler size={14} /> Size Guide
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {distinctSizes.map((sz) => {
                    const matchVar = variants.find((v) => String(v.size).trim().toUpperCase() === sz.toUpperCase() && (!selectedVariant?.color || v.color === selectedVariant.color)) || variants.find((v) => String(v.size).trim().toUpperCase() === sz.toUpperCase());
                    const active = selectedVariant?.size?.toUpperCase() === sz.toUpperCase();
                    const oos = !matchVar || matchVar.is_available === false || Number(matchVar.stock) <= 0;
                    return (
                      <button key={sz} type="button" onClick={() => matchVar && handleSelectVariant(matchVar)}
                        style={{
                          minWidth: 52, padding: '9px 14px', borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 800,
                          border: active ? '2px solid #3B0B59' : '1.5px solid #cbd5e1',
                          background: active ? '#3B0B59' : (oos ? '#f1f5f9' : '#fff'),
                          color: active ? '#fff' : (oos ? '#94a3b8' : '#0F2142'),
                          textDecoration: oos ? 'line-through' : 'none',
                        }}>
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Separate Attribute Variants (Volume 30ml/50ml, Pack Qty, Shade, Design, Colour) */}
            {hasLabelledVariants && variants.length > 1 && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0F2142', marginBottom: 8 }}>Choose Variant / Option:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {variants.map((v) => {
                    const label = v.variant_label
                      || Object.values(v.attribute_values || {}).filter(Boolean).join(' · ')
                      || v.color
                      || v.size;
                    const active = selectedVariant?.id === v.id;
                    const oos = v.is_available === false || Number(v.stock) <= 0;
                    return (
                      <button key={v.id} type="button" onClick={() => handleSelectVariant(v)}
                        style={{
                          padding: '8px 14px', borderRadius: 10, cursor: 'pointer', fontSize: 12.5, fontWeight: 700,
                          border: active ? '2px solid #3B0B59' : '1.5px solid #cbd5e1',
                          background: active ? '#faf5ff' : '#fff',
                          color: active ? '#3B0B59' : (oos ? '#94a3b8' : '#0F2142'),
                          opacity: oos ? 0.6 : 1,
                        }}>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity & CTA Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 4 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', border: '1.5px solid #cbd5e1', borderRadius: 10, overflow: 'hidden' }}>
                <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} style={{ width: 38, height: 42, border: 'none', background: '#fff', cursor: 'pointer' }}><Minus size={15} /></button>
                <span style={{ width: 36, textAlign: 'center', fontWeight: 800, fontSize: 14 }}>{quantity}</span>
                <button type="button" onClick={() => setQuantity((q) => Math.min(Math.max(1, activeStock), q + 1))} style={{ width: 38, height: 42, border: 'none', background: '#fff', cursor: 'pointer' }}><Plus size={15} /></button>
              </div>
              <button type="button" disabled={adding || !isInStock} onClick={() => handleAddToCart(false)}
                style={{ flex: '1 1 160px', height: 44, borderRadius: 10, border: 'none', background: '#0F2142', color: '#fff', fontWeight: 800, fontSize: 13.5, cursor: isInStock ? 'pointer' : 'not-allowed', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, opacity: !isInStock ? 0.55 : 1 }}>
                <ShoppingCart size={16} /> {adding ? 'Adding…' : 'Add to Cart'}
              </button>
              <button type="button" disabled={adding || !isInStock} onClick={() => handleAddToCart(true)}
                style={{ flex: '1 1 150px', height: 44, borderRadius: 10, border: 'none', background: '#3B0B59', color: '#fff', fontWeight: 800, fontSize: 13.5, cursor: isInStock ? 'pointer' : 'not-allowed', opacity: !isInStock ? 0.55 : 1 }}>
                Buy Now
              </button>
              <button type="button" onClick={handleWishlist}
                style={{ width: 44, height: 44, borderRadius: 10, border: '1.5px solid #e2e8f0', background: wishlisted ? '#fff1f2' : '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Heart size={18} color={wishlisted ? '#e11d48' : '#475569'} fill={wishlisted ? '#e11d48' : 'none'} />
              </button>
            </div>

            {/* Trust Badges */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, paddingTop: 10, borderTop: '1px solid #f1f5f9', fontSize: 11.5, color: '#475569', fontWeight: 600 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Truck size={15} color="#3B0B59" /> Free shipping ₹1599+</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}><RotateCcw size={15} color="#3B0B59" /> 7-Day Returns</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}><ShieldCheck size={15} color="#3B0B59" /> Secure Direct UPI</div>
            </div>

            {/* Description */}
            {product.description && (
              <div style={{ paddingTop: 10, borderTop: '1px solid #f1f5f9' }}>
                <h2 style={{ fontSize: 14, fontWeight: 800, color: '#0F2142', margin: '0 0 6px' }}>Product Description</h2>
                <p style={{ margin: 0, fontSize: 13.5, color: '#334155', lineHeight: 1.65, whiteSpace: 'pre-line' }}>{product.description}</p>
              </div>
            )}

            {/* Attributes & Specifications Table */}
            {(attrsEntries.length > 0 || specsEntries.length > 0) && (
              <div style={{ paddingTop: 10, borderTop: '1px solid #f1f5f9' }}>
                <h2 style={{ fontSize: 14, fontWeight: 800, color: '#0F2142', margin: '0 0 8px' }}>Attributes &amp; Specifications</h2>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                  {[...attrsEntries, ...specsEntries].map(([k, v], idx) => (
                    <div key={k + idx} style={{ display: 'grid', gridTemplateColumns: '140px 1fr', padding: '8px 12px', fontSize: 12.5, background: idx % 2 === 0 ? '#f8fafc' : '#fff', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ fontWeight: 700, color: '#475569' }}>{ATTRIBUTE_LIBRARY[k]?.label || k.replace(/_/g, ' ')}</span>
                      <span style={{ color: '#0F2142', fontWeight: 600 }}>{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Reviews & Multi-Layout Discovery Suite */}
        <div style={{ marginTop: 28 }}>
          <ReviewSection productId={product.id} reviews={product.reviews || []} onReviewAdded={loadProduct} />
        </div>
        <ProductDiscoverySuite
          product={product}
          selectedVariant={selectedVariant}
          onCartUpdated={fetchCart}
        />
      </div>

      {showGuide && product.size_guide && (
        <RetailSizeGuideModal guide={product.size_guide} categoryName={product.category_name} onClose={() => setShowGuide(false)} />
      )}

      <style>{`
        @media (max-width: 860px) {
          .snnx-pdp-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </main>
  );
}

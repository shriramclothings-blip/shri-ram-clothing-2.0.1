import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import toast from 'react-hot-toast';

export default function ProductCard({ product }) {
  const { user, fetchWishlist, employeePrivilege } = useAuth();
  const [wishlisted, setWishlisted] = useState(false);
  const [toggling, setToggling]     = useState(false);
  const [hovered, setHovered]       = useState(false);
  const [previewImg, setPreviewImg] = useState(null);
  const [activeSwatch, setActiveSwatch] = useState(null);

  const swatches = Array.isArray(product.colour_swatches) && product.colour_swatches.length > 0
    ? product.colour_swatches
    : [];

  const discounted = product.discount_percent > 0
    ? Math.round(product.price * (1 - product.discount_percent / 100))
    : null;

  const isSoldOut = product.total_stock !== undefined && Number(product.total_stock) <= 0;
  const badgeInfo = isSoldOut
    ? { label: 'Out of Stock', cls: 'badge-sale' }
    : product.discount_percent > 0
      ? { label: `-${product.discount_percent}%`, cls: 'badge-sale' }
      : product.is_trending
        ? { label: 'Best Seller', cls: 'badge-bestseller' }
        : { label: 'New', cls: 'badge-new' };

  const handleWishlist = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) return toast.error('Please sign in to save to wishlist');
    if (toggling) return;
    setToggling(true);
    try {
      const res = await api.post('/users/wishlist', { product_id: product.id });
      setWishlisted(res.data.wishlisted);
      fetchWishlist();
      toast.success(res.data.wishlisted ? 'Added to wishlist' : 'Removed from wishlist');
    } catch {
      toast.error('Action failed. Please try again.');
    } finally {
      setToggling(false);
    }
  };

  return (
    <Link
      to={`/product/${product.product_code || product.id}${activeSwatch ? `?colour=${encodeURIComponent(activeSwatch)}` : ''}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setPreviewImg(null); setActiveSwatch(null); }}
      style={{
        display: 'block',
        background: '#ffffff',
        border: '1px solid #eae6df',
        borderRadius: 10,
        overflow: 'hidden',
        textDecoration: 'none',
        position: 'relative',
        transition: 'transform 0.25s ease, box-shadow 0.25s ease',
        transform: hovered ? 'translateY(-4px)' : 'translateY(0)',
        boxShadow: hovered ? '0 14px 32px rgba(26,26,24,0.09)' : '0 2px 10px rgba(26,26,24,0.03)',
      }}
    >
      {/* Image container (square 1:1 ratio for jewellery, beauty, hair & everyday products) */}
      <div style={{ position: 'relative', overflow: 'hidden', background: '#f8fafc', aspectRatio: '1/1' }}>
        <img
          src={previewImg || product.primary_image || product.image_url || '/og-image.jpg'}
          alt={`${product.title}${product.category_name ? ` - ${product.category_name}` : ''} | Shiv Novelty NX`}
          title={`${product.title}${product.category_name ? ` (${product.category_name})` : ''} — Shiv Novelty NX`}
          decoding="async"
          style={{
            width: '100%', height: '100%', objectFit: 'cover', display: 'block',
            transition: 'transform 0.55s cubic-bezier(0.4,0,0.2,1)',
            transform: hovered ? 'scale(1.05)' : 'scale(1)',
          }}
          loading="lazy"
        />

        {/* Subtle hover vignette */}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'rgba(26,26,24,0.08)',
          opacity: hovered ? 1 : 0,
          transition: 'opacity 0.25s ease',
          pointerEvents: 'none',
        }} />

        {/* Reference Top-Left Pill Badge */}
        <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className={badgeInfo.cls}>{badgeInfo.label}</span>
        </div>

        {/* Wishlist button */}
        <button
          onClick={handleWishlist}
          title={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          data-wishlist-btn
          style={{
            position: 'absolute', top: 10, right: 10,
            width: 34, height: 34, borderRadius: '50%',
            background: wishlisted ? '#1a1a18' : 'rgba(255,255,255,0.92)',
            border: '1px solid rgba(26,26,24,0.08)', cursor: toggling ? 'wait' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
            transition: 'all 0.2s',
            opacity: hovered || wishlisted ? 1 : 0.85,
          }}
        >
          <Heart size={14}
            color={wishlisted ? '#c9a96e' : '#1a1a18'}
            fill={wishlisted ? '#c9a96e' : 'none'}
          />
        </button>

        {/* Quick shop bar */}
        <div
          data-quickshop-bar
          style={{
            position: 'absolute', bottom: 0, left: 0, right: 0,
            background: 'rgba(26,26,24,0.92)',
            padding: '10px 14px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            transform: hovered ? 'translateY(0)' : 'translateY(100%)',
            transition: 'transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          <ShoppingBag size={13} color="#c9a96e" />
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#faf9f6' }}>
            View Details
          </span>
        </div>
      </div>

      {/* Product info */}
      <div style={{ padding: '14px 14px 16px' }}>
        {product.category_name && (
          <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#8c877e', marginBottom: 4 }}>
            {product.category_name}
          </p>
        )}
        <h3 style={{
          fontSize: 14, fontWeight: 600, color: '#1a1a18', lineHeight: 1.4, marginBottom: 8,
          overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}>
          {product.title}
        </h3>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: '#1a1a18' }}>
              ₹{(discounted ?? Number(product.price || 0)).toLocaleString('en-IN')}
            </span>
            {discounted && (
              <span style={{ fontSize: 12, color: '#9e9a94', textDecoration: 'line-through' }}>
                ₹{Number(product.price || 0).toLocaleString('en-IN')}
              </span>
            )}
          </div>
          {product.product_code && (
            <span style={{ fontSize: 10, fontFamily: 'monospace', fontWeight: 700, color: '#8c877e', letterSpacing: '0.04em' }}>
              {product.product_code}
            </span>
          )}
        </div>
        {employeePrivilege?.eligible && (() => {
          const baseP = discounted ?? Number(product.price || 0);
          const empPct = Number(employeePrivilege.discount_percent || 20);
          const empPrice = Math.round(baseP * (1 - empPct / 100));
          const empSave = Math.max(0, baseP - empPrice);
          return baseP > 0 ? (
            <div style={{
              marginTop: 6, padding: '4px 8px', borderRadius: 6,
              background: '#f0fdf4', border: '1px solid #bbf7d0',
              fontSize: 11, fontWeight: 700, color: '#15803d',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <span>Employee {empPct}% OFF: ₹{empPrice.toLocaleString('en-IN')}</span>
              <span>Save ₹{empSave.toLocaleString('en-IN')}</span>
            </div>
          ) : null;
        })()}
        {swatches.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
            {swatches.slice(0, 6).map((sw) => {
              const isAct = activeSwatch === sw.color_name;
              const swOut = sw.in_stock === false;
              return (
                <button
                  key={sw.id || sw.color_name}
                  type="button"
                  title={`${sw.color_name}${swOut ? ' (Out of stock)' : ''}`}
                  onMouseEnter={() => { if (sw.primary_image) setPreviewImg(sw.primary_image); setActiveSwatch(sw.color_name); }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (sw.primary_image) setPreviewImg(sw.primary_image);
                    setActiveSwatch(sw.color_name);
                  }}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: '50%',
                    padding: 0,
                    cursor: 'pointer',
                    background: sw.color_hex || '#18181B',
                    opacity: swOut ? 0.42 : 1,
                    border: isAct ? '2px solid #1a1a18' : '1px solid rgba(0,0,0,0.2)',
                    boxShadow: isAct ? '0 0 0 1px #fff inset' : 'none',
                  }}
                />
              );
            })}
            {swatches.length > 6 && (
              <span style={{ fontSize: 10, color: '#8c877e', fontWeight: 600 }}>+{swatches.length - 6}</span>
            )}
          </div>
        )}
      </div>
    </Link>
  );
}

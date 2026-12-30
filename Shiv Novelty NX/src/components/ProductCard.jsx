import { Link } from 'react-router-dom';
import { Heart, Star, Eye, ShoppingBag } from 'lucide-react';
import { formatINR, getFinalPrice, resolveImageUrl } from '../api/client';
import { useStore } from '../context/StoreContext';

export default function ProductCard({ product, onQuickView }) {
  const { wishlistIds, toggleWishlist } = useStore();
  const isWishlisted = wishlistIds.has(Number(product.id));
  const finalPrice = getFinalPrice(product);
  const mrp = Math.round(Number(product.price || 0));
  const disc = Math.round(Number(product.discount_percent || 0));
  const image = resolveImageUrl(product.primary_image || product.image_url, '/images/promo-essentials.png');
  const stockKnown = product.total_stock !== undefined && product.total_stock !== null;
  const outOfStock = stockKnown && Number(product.total_stock) <= 0;
  const lowStock = stockKnown && Number(product.total_stock) > 0 && Number(product.total_stock) <= 5;
  const detailUrl = `/product/${product.product_code || product.id}`;

  return (
    <article className="group bg-white rounded-xl border border-[#E8E4EE] hover:border-[#2D0A4E]/30 hover:shadow-[0_8px_24px_rgba(45,10,78,0.08)] transition-all duration-200 overflow-hidden flex flex-col h-full">
      {/* Strict 1:1 Image Frame */}
      <div className="relative aspect-square bg-[#F7F6F9] overflow-hidden">
        <Link to={detailUrl} className="block w-full h-full">
          <img
            src={image}
            alt={product.title}
            loading="lazy"
            className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-300"
          />
        </Link>

        {/* Discount & Stock Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1">
          {disc > 0 && (
            <span className="bg-[#7A1442] text-white text-[10px] font-bold px-2 py-0.5 rounded-md tracking-wide">
              -{disc}%
            </span>
          )}
          {outOfStock ? (
            <span className="bg-[#141218]/85 text-white text-[9px] font-bold uppercase px-1.5 py-0.5 rounded">
              Sold Out
            </span>
          ) : lowStock ? (
            <span className="bg-amber-600/95 text-white text-[9px] font-bold uppercase px-1.5 py-0.5 rounded">
              Only {product.total_stock} left
            </span>
          ) : null}
        </div>

        {/* Product Type Badge */}
        {product.product_type && product.product_type !== 'individual' && (
          <span className="absolute bottom-2.5 left-2.5 bg-white/95 text-[#2D0A4E] border border-[#E8E4EE] text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded">
            {product.product_type}
          </span>
        )}

        {/* Action Buttons */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
          <button
            onClick={(e) => { e.preventDefault(); toggleWishlist(product.id); }}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className={`w-8 h-8 rounded-full bg-white/95 border border-[#E8E4EE] shadow-sm flex items-center justify-center transition-colors cursor-pointer ${
              isWishlisted ? 'text-rose-600 border-rose-200' : 'text-[#5E5869] hover:text-rose-600'
            }`}
          >
            <Heart className="w-3.5 h-3.5" fill={isWishlisted ? 'currentColor' : 'none'} strokeWidth={2} />
          </button>
          {onQuickView && (
            <button
              onClick={(e) => { e.preventDefault(); onQuickView(product.product_code || product.id); }}
              aria-label="Quick view"
              className="hidden sm:flex w-8 h-8 rounded-full bg-white/95 border border-[#E8E4EE] shadow-sm items-center justify-center text-[#5E5869] hover:text-[#2D0A4E] opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Product Info */}
      <div className="p-3 sm:p-3.5 flex flex-col flex-1">
        {product.category_name && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#665F73] mb-1 truncate">
            {product.category_name}
          </span>
        )}

        <Link
          to={detailUrl}
          className="text-[13px] font-semibold text-[#141218] hover:text-[#2D0A4E] line-clamp-2 leading-[1.35] mb-2 flex-1"
        >
          {product.title}
        </Link>

        {/* Rating Row */}
        <div className="flex items-center gap-1.5 mb-2.5">
          <span className="inline-flex items-center gap-0.5 bg-[#F8F5FC] border border-[#E8E4EE] text-[#141218] px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums">
            {product.avg_rating ? Number(product.avg_rating).toFixed(1) : '4.5'}
            <Star className="w-2.5 h-2.5 fill-[#B4751E] text-[#B4751E]" />
          </span>
          <span className="text-[11px] text-[#8F879C] tabular-nums">
            ({product.review_count || 0})
          </span>
        </div>

        {/* Price + Action Footer */}
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#F1EEF5]">
          <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
            <span className="text-[15px] font-extrabold text-[#141218] tabular-nums">{formatINR(finalPrice)}</span>
            {disc > 0 && mrp > finalPrice && (
              <span className="text-[11px] text-[#8F879C] line-through tabular-nums">{formatINR(mrp)}</span>
            )}
          </div>
          {onQuickView ? (
            <button
              onClick={() => onQuickView(product.product_code || product.id)}
              disabled={outOfStock}
              title="Quick Add"
              className="w-8 h-8 rounded-lg bg-[#EFE9F6] hover:bg-[#2D0A4E] text-[#2D0A4E] hover:text-white disabled:opacity-40 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Link
              to={detailUrl}
              title="View Product"
              className="w-8 h-8 rounded-lg bg-[#EFE9F6] hover:bg-[#2D0A4E] text-[#2D0A4E] hover:text-white flex items-center justify-center transition-colors shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

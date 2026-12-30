import { Link } from 'react-router-dom';
import { Heart, Star, ShoppingBag } from 'lucide-react';
import { formatINR, getFinalPrice, resolveImageUrl } from '../api/client';
import { useStore } from '../context/StoreContext';

export default function ProductCard({ product }) {
  const { wishlistIds, toggleWishlist } = useStore();
  const isWishlisted = wishlistIds.has(Number(product.id));
  const finalPrice = getFinalPrice(product);
  const mrp = Math.round(Number(product.price || 0));
  const disc = Math.round(Number(product.discount_percent || 0));
  const image = resolveImageUrl(product.primary_image || product.image_url, '/images/promo-essentials.png');

  return (
    <div className="group bg-white rounded-2xl border border-[#ECE9F0] hover:border-[#2D0A4E]/25 hover:shadow-[0_8px_24px_rgba(45,10,78,0.08)] transition-all duration-200 overflow-hidden flex flex-col">
      {/* Product Image Area */}
      <div className="relative aspect-square bg-[#F7F6FA] overflow-hidden">
        <Link to={`/product/${product.product_code || product.id}`} className="block w-full h-full">
          <img
            src={image}
            alt={product.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        </Link>

        {/* Discount Badge */}
        {disc > 0 && (
          <span className="absolute top-2.5 left-2.5 bg-[#7A1442] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
            {disc}% OFF
          </span>
        )}

        {/* Product Type Badge (Multipack / Combo / Bundle) */}
        {product.product_type && product.product_type !== 'individual' && (
          <span className="absolute bottom-2.5 left-2.5 bg-[#2D0A4E]/90 text-white text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-md">
            {product.product_type}
          </span>
        )}

        {/* Wishlist Heart */}
        <button
          onClick={(e) => { e.preventDefault(); toggleWishlist(product.id); }}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/95 shadow-sm flex items-center justify-center transition-colors cursor-pointer ${
            isWishlisted ? 'text-rose-600' : 'text-[#5B5566] hover:text-rose-600'
          }`}
        >
          <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} strokeWidth={1.9} />
        </button>
      </div>

      {/* Product Details */}
      <div className="p-3.5 flex flex-col flex-1">
        {product.category_name && (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B21A8] mb-1 truncate">
            {product.category_name}
          </span>
        )}

        <Link
          to={`/product/${product.product_code || product.id}`}
          className="text-[13px] sm:text-sm font-semibold text-[#16131A] hover:text-[#2D0A4E] line-clamp-2 leading-snug mb-1.5 flex-1"
        >
          {product.title}
        </Link>

        {/* Rating */}
        <div className="flex items-center gap-1 mb-2">
          <div className="inline-flex items-center gap-0.5 bg-[#F3EBF9] text-[#2D0A4E] px-1.5 py-0.5 rounded text-[11px] font-bold">
            <span>{product.avg_rating ? Number(product.avg_rating).toFixed(1) : '4.5'}</span>
            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
          </div>
          <span className="text-[11px] text-[#787185]">
            ({product.review_count || 0})
          </span>
        </div>

        {/* Price Row */}
        <div className="flex items-end justify-between gap-2 pt-1 border-t border-[#F4F2F7]">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-[15px] font-extrabold text-[#16131A]">{formatINR(finalPrice)}</span>
            {disc > 0 && mrp > finalPrice && (
              <span className="text-xs text-[#8E8799] line-through">{formatINR(mrp)}</span>
            )}
          </div>
          <Link
            to={`/product/${product.product_code || product.id}`}
            className="w-8 h-8 rounded-full bg-[#F3EBF9] hover:bg-[#2D0A4E] text-[#2D0A4E] hover:text-white flex items-center justify-center transition-colors shrink-0"
            title="View Product"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

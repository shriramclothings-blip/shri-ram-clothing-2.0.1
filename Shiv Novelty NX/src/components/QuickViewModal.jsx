import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { X, Star, Heart, ShoppingBag, ArrowRight, CheckCircle2, Minus, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { CatalogService } from '../services';
import { formatINR, getFinalPrice, resolveImageUrl } from '../api/client';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';

export default function QuickViewModal({ productId, onClose }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToCart, wishlistIds, toggleWishlist } = useStore();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState('');
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (!productId) return;
    let active = true;
    setLoading(true);
    CatalogService.getProduct(productId)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        setSelectedImage(data.images?.[0]?.image_url || data.primary_image || '');
        const first = (data.variants || []).find((v) => v.is_available !== false && Number(v.stock) > 0) || data.variants?.[0] || null;
        setSelectedVariant(first);
      })
      .catch(() => { if (active) onClose?.(); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [productId, onClose]);

  if (!productId) return null;

  const images = product?.images?.length ? product.images : [{ id: 0, image_url: product?.primary_image }];
  const mrp = Number(selectedVariant?.mrp || product?.mrp || product?.price || 0);
  const disc = Number(selectedVariant?.discount_percent ?? product?.discount_percent ?? 0);
  const finalPrice = selectedVariant?.selling_price
    ? Number(selectedVariant.selling_price)
    : disc > 0 ? Math.round(mrp * (1 - disc / 100)) : getFinalPrice(product);
  const stock = selectedVariant ? Number(selectedVariant.stock || 0) : Number(product?.total_stock ?? 0);
  const isWishlisted = product ? wishlistIds.has(Number(product.id)) : false;

  const handleAdd = async () => {
    if (!user) {
      toast.error('Please sign in to add items to your cart');
      onClose?.();
      navigate('/login');
      return;
    }
    if (!selectedVariant?.id) {
      onClose?.();
      navigate(`/product/${product.product_code || product.id}`);
      return;
    }
    const ok = await addToCart({
      product_id: product.id,
      variant_id: selectedVariant.id,
      quantity: qty,
      selected_colour: selectedVariant.color || null,
    });
    if (ok) onClose?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl snnx-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white/95 backdrop-blur border-b border-[#E8E4EE] px-5 py-3 flex items-center justify-between z-10">
          <span className="text-xs font-bold uppercase tracking-wider text-[#665F73]">Quick View</span>
          <button onClick={onClose} aria-label="Close quick view" className="p-1.5 rounded-lg hover:bg-[#F7F6F9] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading || !product ? (
          <div className="py-20 flex items-center justify-center"><div className="snnx-spinner" /></div>
        ) : (
          <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2.5">
              <div className="aspect-square rounded-lg border border-[#E8E4EE] bg-[#F7F6F9] overflow-hidden">
                <img src={resolveImageUrl(selectedImage)} alt={product.title} className="w-full h-full object-cover" />
              </div>
              {images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                  {images.slice(0, 5).map((im) => (
                    <button
                      key={im.id || im.image_url}
                      onClick={() => setSelectedImage(im.image_url)}
                      className={`w-14 h-14 rounded-md overflow-hidden border-2 shrink-0 cursor-pointer ${
                        selectedImage === im.image_url ? 'border-[#2D0A4E]' : 'border-[#E8E4EE]'
                      }`}
                    >
                      <img src={resolveImageUrl(im.image_url)} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col space-y-3.5">
              <div>
                {product.category_name && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A1442]">{product.category_name}</span>
                )}
                <h2 className="text-lg sm:text-xl font-extrabold text-[#141218] leading-snug mt-0.5">{product.title}</h2>
                <div className="flex items-center gap-2 mt-2">
                  <span className="inline-flex items-center gap-1 bg-[#2D0A4E] text-white text-[11px] font-bold px-2 py-0.5 rounded">
                    {product.avg_rating ? Number(product.avg_rating).toFixed(1) : '4.5'}
                    <Star className="w-2.5 h-2.5 fill-amber-300 text-amber-300" />
                  </span>
                  <span className="text-xs text-[#665F73]">{product.review_count || 0} Reviews</span>
                  {stock > 0 ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 ml-auto">
                      <CheckCircle2 className="w-3 h-3" /> In Stock
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-rose-600 ml-auto">Out of Stock</span>
                  )}
                </div>
              </div>

              <div className="flex items-baseline gap-2.5 py-2.5 border-y border-[#E8E4EE]">
                <span className="text-2xl font-extrabold text-[#141218] tabular-nums">{formatINR(finalPrice)}</span>
                {disc > 0 && mrp > finalPrice && (
                  <>
                    <span className="text-sm text-[#8F879C] line-through tabular-nums">{formatINR(mrp)}</span>
                    <span className="text-[11px] font-bold text-[#7A1442] bg-[#FBF1F5] px-2 py-0.5 rounded">{Math.round(disc)}% OFF</span>
                  </>
                )}
              </div>

              {product.variants?.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#665F73] mb-2">Select Option</p>
                  <div className="flex flex-wrap gap-1.5">
                    {product.variants.map((v) => {
                      const label = v.variant_label || [v.color, v.size].filter(Boolean).join(' · ') || 'Standard';
                      const active = selectedVariant?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          disabled={v.is_available === false || Number(v.stock) <= 0}
                          onClick={() => setSelectedVariant(v)}
                          className={`px-3 py-1.5 rounded-md border text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                            active ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white' : 'border-[#D5CFE0] text-[#141218] hover:border-[#2D0A4E]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {product.description && (
                <p className="text-xs text-[#5E5869] line-clamp-2 leading-relaxed">{product.description}</p>
              )}

              <div className="flex items-center gap-2 pt-2">
                <div className="inline-flex items-center border border-[#D5CFE0] rounded-lg h-10">
                  <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="w-8 h-full flex items-center justify-center cursor-pointer" aria-label="Decrease"><Minus className="w-3.5 h-3.5" /></button>
                  <span className="w-7 text-center text-xs font-bold tabular-nums">{qty}</span>
                  <button onClick={() => setQty((q) => q + 1)} className="w-8 h-full flex items-center justify-center cursor-pointer" aria-label="Increase"><Plus className="w-3.5 h-3.5" /></button>
                </div>
                <button onClick={handleAdd} className="snnx-btn-primary flex-1 h-10">
                  <ShoppingBag className="w-4 h-4" /> Add to Cart
                </button>
                <button
                  onClick={() => toggleWishlist(product.id)}
                  aria-label="Wishlist"
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center cursor-pointer ${
                    isWishlisted ? 'border-rose-400 text-rose-600 bg-rose-50' : 'border-[#D5CFE0] text-[#5E5869] hover:border-rose-400'
                  }`}
                >
                  <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
                </button>
              </div>

              <Link
                to={`/product/${product.product_code || product.id}`}
                onClick={onClose}
                className="mt-auto pt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#2D0A4E] hover:text-[#7A1442]"
              >
                View Full Product Details <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Heart, ShoppingBag, Star, ShieldCheck, Truck, RotateCcw,
  Minus, Plus, CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { CatalogService } from '../services';
import { formatINR, getFinalPrice, resolveImageUrl } from '../api/client';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import ProductCard from '../components/ProductCard';
import SeoHead from '../components/SeoHead';

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { config } = useTenant();
  const { addToCart, wishlistIds, toggleWishlist } = useStore();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    CatalogService.getProduct(id)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        const imgs = data.images || [];
        setSelectedImage(imgs[0]?.image_url || data.primary_image || '');
        const firstAvailable = (data.variants || []).find((v) => v.is_available !== false && Number(v.stock) > 0) || data.variants?.[0] || null;
        setSelectedVariant(firstAvailable);
        if (data.category_slug) {
          CatalogService.getProducts({ category: data.category_slug, limit: 5 })
            .then((r) => {
              if (active) setRelated((r.products || []).filter((p) => p.id !== data.id).slice(0, 4));
            })
            .catch(() => {});
        }
      })
      .catch(() => { if (active) setProduct(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  if (loading) {
    return (
      <div className="snnx-container py-20 flex flex-col items-center gap-4">
        <div className="snnx-spinner" />
        <p className="text-sm text-[#6B6478]">Loading product details...</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="snnx-container py-20 text-center">
        <h1 className="text-2xl font-extrabold text-[#16131A]">Product Not Found</h1>
        <p className="text-sm text-[#6B6478] mt-2">This product may be unavailable or removed from {config.shortName}.</p>
        <Link to="/shop" className="mt-5 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">
          Back to Shop
        </Link>
      </div>
    );
  }

  const images = product.images?.length ? product.images : [{ id: 0, image_url: '/images/promo-essentials.png' }];
  const variants = product.variants || [];
  const isWishlisted = wishlistIds.has(Number(product.id));
  const mrp = Number(selectedVariant?.mrp || product.mrp || product.price || 0);
  const disc = Number(selectedVariant?.discount_percent ?? product.discount_percent ?? 0);
  const finalPrice = selectedVariant?.selling_price
    ? Number(selectedVariant.selling_price)
    : disc > 0 ? Math.round(mrp * (1 - disc / 100)) : getFinalPrice(product);
  const stockCount = selectedVariant ? Number(selectedVariant.stock || 0) : 10;

  const customAttrs = product.custom_attributes && typeof product.custom_attributes === 'object'
    ? Object.entries(product.custom_attributes).filter(([, v]) => v)
    : [];
  const specs = product.specifications && typeof product.specifications === 'object'
    ? Object.entries(product.specifications).filter(([, v]) => v)
    : [];

  const handleAdd = async (buyNow = false) => {
    if (!user) {
      toast.error('Please sign in first');
      navigate('/login');
      return;
    }
    const vid = selectedVariant?.id;
    if (!vid) {
      toast.error('No purchasable variant is configured for this product yet');
      return;
    }
    const ok = await addToCart({
      product_id: product.id,
      variant_id: vid,
      quantity: qty,
      selected_colour: selectedVariant?.color || null,
    });
    if (ok && buyNow) navigate('/checkout');
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!user) return toast.error('Sign in to post a review');
    setSubmittingReview(true);
    try {
      const fd = new FormData();
      fd.append('rating', String(reviewForm.rating));
      fd.append('comment', reviewForm.comment);
      await CatalogService.addReview(product.id, fd);
      toast.success('Thank you for your review!');
      const updated = await CatalogService.getProduct(id);
      setProduct(updated);
      setReviewForm({ rating: 5, comment: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit review');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <main className="snnx-container py-6 md:py-10">
      <SeoHead
        title={product.title}
        description={product.description?.slice(0, 155) || product.title}
        canonicalPath={`/product/${product.product_code || product.id}`}
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.title,
          image: images.map((i) => resolveImageUrl(i.image_url)),
          description: product.description,
          sku: product.sku || product.product_code,
          offers: {
            '@type': 'Offer',
            priceCurrency: 'INR',
            price: finalPrice,
            availability: stockCount > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          },
        }}
      />

      {/* Breadcrumb */}
      <div className="text-xs text-[#787185] mb-5">
        <Link to="/" className="hover:text-[#2D0A4E]">Home</Link> /{' '}
        {product.category_slug && (
          <>
            <Link to={`/shop?category=${product.category_slug}`} className="hover:text-[#2D0A4E]">{product.category_name}</Link> /{' '}
          </>
        )}
        <span className="text-[#16131A] font-medium">{product.title}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
        {/* Image Gallery */}
        <div className="space-y-3">
          <div className="aspect-square rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] overflow-hidden">
            <img
              src={resolveImageUrl(selectedImage || images[0]?.image_url)}
              alt={product.title}
              className="w-full h-full object-cover"
            />
          </div>
          {images.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {images.map((img) => (
                <button
                  key={img.id || img.image_url}
                  onClick={() => setSelectedImage(img.image_url)}
                  className={`w-18 h-18 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                    selectedImage === img.image_url ? 'border-[#2D0A4E]' : 'border-[#ECE9F0]'
                  }`}
                >
                  <img src={resolveImageUrl(img.image_url)} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              {product.category_name && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B21A8] bg-[#F3EBF9] px-2.5 py-0.5 rounded-full">
                  {product.category_name}
                </span>
              )}
              {product.product_type && product.product_type !== 'individual' && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full">
                  {product.product_type}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A] leading-tight">
              {product.title}
            </h1>
            <div className="flex items-center gap-3 mt-2.5">
              <span className="inline-flex items-center gap-1 bg-[#2D0A4E] text-white text-xs font-bold px-2.5 py-0.5 rounded-md">
                {product.avg_rating ? Number(product.avg_rating).toFixed(1) : '4.6'}
                <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
              </span>
              <span className="text-xs text-[#6B6478]">{product.review_count || 0} Reviews</span>
              {product.product_code && <span className="text-xs text-[#8E8799]">SKU: {product.sku || product.product_code}</span>}
            </div>
          </div>

          {/* Pricing */}
          <div className="p-4 rounded-2xl bg-[#FAF8FC] border border-[#ECE9F0]">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-extrabold text-[#16131A]">{formatINR(finalPrice)}</span>
              {disc > 0 && mrp > finalPrice && (
                <>
                  <span className="text-base text-[#8E8799] line-through">{formatINR(mrp)}</span>
                  <span className="text-xs font-extrabold text-[#7A1442] bg-rose-100 px-2 py-0.5 rounded-full">
                    Save {Math.round(disc)}%
                  </span>
                </>
              )}
            </div>
            <p className="text-[11px] text-[#6B6478] mt-1">Inclusive of all taxes · Free shipping above ₹{config.freeShippingThreshold}</p>
          </div>

          {/* Flexible Variant Picker (Pack Qty, Material, Colour, Model, Size, etc.) */}
          {variants.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#16131A] mb-2.5">Select Option / Variant</p>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                  const label = v.variant_label || [v.color, v.size].filter(Boolean).join(' · ') || 'Standard';
                  const active = selectedVariant?.id === v.id;
                  const outOfStock = v.is_available === false || Number(v.stock || 0) <= 0;
                  return (
                    <button
                      key={v.id}
                      disabled={outOfStock}
                      onClick={() => setSelectedVariant(v)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white shadow-sm'
                          : 'bg-white border-[#DCD7E5] text-[#231E2B] hover:border-[#2D0A4E]'
                      }`}
                    >
                      {v.color_hex && (
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 border border-black/15 align-middle"
                          style={{ backgroundColor: v.color_hex }}
                        />
                      )}
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className={`text-xs mt-2 font-semibold ${stockCount > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {stockCount > 0 ? `In Stock (${stockCount} available)` : 'Currently Out of Stock'}
              </p>
            </div>
          )}

          {/* Qty & CTA Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="inline-flex items-center border border-[#DCD7E5] rounded-full h-11 px-1">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="w-9 h-9 flex items-center justify-center cursor-pointer" aria-label="Decrease quantity">
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-sm font-bold">{qty}</span>
              <button onClick={() => setQty((q) => Math.min(Math.max(1, stockCount), q + 1))} className="w-9 h-9 flex items-center justify-center cursor-pointer" aria-label="Increase quantity">
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={() => handleAdd(false)}
              disabled={stockCount <= 0 && variants.length > 0}
              className="flex-1 min-w-[160px] h-11 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] disabled:opacity-40 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <ShoppingBag className="w-4 h-4" /> Add to Cart
            </button>

            <button
              onClick={() => handleAdd(true)}
              disabled={stockCount <= 0 && variants.length > 0}
              className="h-11 px-6 rounded-full border-2 border-[#2D0A4E] text-[#2D0A4E] hover:bg-[#F3EBF9] text-sm font-bold cursor-pointer transition-colors"
            >
              Buy Now
            </button>

            <button
              onClick={() => toggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className={`w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer ${
                isWishlisted ? 'border-rose-500 text-rose-600 bg-rose-50' : 'border-[#DCD7E5] text-[#433D4F] hover:border-rose-400'
              }`}
            >
              <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>
          </div>

          {/* Trust Row */}
          <div className="grid grid-cols-3 gap-2.5 pt-2 text-[11px] font-semibold text-[#3E384A]">
            <div className="p-2.5 rounded-xl bg-[#F7F5FA] flex items-center gap-2"><Truck className="w-4 h-4 text-[#2D0A4E] shrink-0" /> Fast Delivery</div>
            <div className="p-2.5 rounded-xl bg-[#F7F5FA] flex items-center gap-2"><RotateCcw className="w-4 h-4 text-[#2D0A4E] shrink-0" /> 7-Day Returns</div>
            <div className="p-2.5 rounded-xl bg-[#F7F5FA] flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#2D0A4E] shrink-0" /> Verified Quality</div>
          </div>

          {/* Description */}
          {product.description && (
            <div className="border-t border-[#ECE9F0] pt-5">
              <h2 className="text-sm font-extrabold text-[#16131A] mb-2">Product Details</h2>
              <p className="text-sm text-[#4A4356] leading-relaxed whitespace-pre-line">{product.description}</p>
            </div>
          )}

          {/* Attributes & Specifications */}
          {(customAttrs.length > 0 || specs.length > 0) && (
            <div className="border-t border-[#ECE9F0] pt-5">
              <h2 className="text-sm font-extrabold text-[#16131A] mb-3">Specifications</h2>
              <div className="rounded-xl border border-[#ECE9F0] overflow-hidden divide-y divide-[#ECE9F0]">
                {[...customAttrs, ...specs].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-3 text-xs">
                    <span className="col-span-1 bg-[#FAF8FC] px-3 py-2 font-semibold text-[#5B5566] capitalize">{k.replace(/_/g, ' ')}</span>
                    <span className="col-span-2 px-3 py-2 text-[#16131A]">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reviews */}
      <section className="mt-14 border-t border-[#ECE9F0] pt-10 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div>
          <h2 className="text-xl font-extrabold text-[#16131A]">Customer Reviews</h2>
          <p className="text-xs text-[#6B6478] mt-1">Share your experience with this product</p>
          <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3 bg-[#FAF8FC] p-4 rounded-2xl border border-[#ECE9F0]">
            <div className="flex items-center gap-2">
              {[3, 4, 5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReviewForm((f) => ({ ...f, rating: r }))}
                  className={`px-3 py-1 rounded-full text-xs font-bold border cursor-pointer ${
                    reviewForm.rating === r ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white' : 'bg-white border-[#DCD7E5] text-[#433D4F]'
                  }`}
                >
                  {r} ★
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reviewForm.comment}
              onChange={(e) => setReviewForm((f) => ({ ...f, comment: e.target.value }))}
              placeholder="Write a helpful review..."
              className="w-full p-3 rounded-xl border border-[#DCD7E5] bg-white text-xs outline-none focus:border-[#2D0A4E]"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="w-full h-9 rounded-full bg-[#2D0A4E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-2 space-y-3">
          {product.reviews?.length > 0 ? product.reviews.map((rev) => (
            <div key={rev.id} className="p-4 rounded-2xl border border-[#ECE9F0] bg-white">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#16131A]">{rev.user_name}</span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Verified
                  </span>
                </div>
                <span className="text-xs font-bold text-[#2D0A4E]">{rev.rating} ★</span>
              </div>
              {rev.comment && <p className="text-xs text-[#433D4F] leading-relaxed">{rev.comment}</p>}
            </div>
          )) : (
            <div className="p-8 rounded-2xl border border-dashed border-[#D8D1E3] text-center text-xs text-[#6B6478]">
              No reviews yet. Be the first to review this item!
            </div>
          )}
        </div>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="text-xl font-extrabold text-[#16131A] mb-5">You May Also Like</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {related.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </main>
  );
}

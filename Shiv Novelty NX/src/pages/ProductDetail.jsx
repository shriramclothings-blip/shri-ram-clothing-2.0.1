import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Heart, ShoppingBag, Star, ShieldCheck, Truck, RotateCcw,
  Minus, Plus, CheckCircle2, ZoomIn, Banknote, ChevronDown,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { CatalogService } from '../services';
import { formatINR, getFinalPrice, resolveImageUrl } from '../api/client';
import { recordRecentlyViewed, getRecentlyViewed } from '../utils/history';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import ProductCard from '../components/ProductCard';
import QuickViewModal from '../components/QuickViewModal';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs, SectionHeader } from '../components/UI';

const PDP_FAQS = [
  { q: 'How quickly will this order be dispatched?', a: 'Orders are packed and dispatched within 24–48 business hours with live tracking sent via email/SMS.' },
  { q: 'Is Cash on Delivery available?', a: 'Yes, Cash on Delivery (COD) and online payments (UPI, Cards, NetBanking) are both supported.' },
  { q: 'What if the product arrives damaged?', a: 'Share photos and an unboxing video within 48 hours of delivery for a free replacement or full refund.' },
];

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { config } = useTenant();
  const { addToCart, wishlistIds, toggleWishlist } = useStore();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [recent, setRecent] = useState([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [activeInfoTab, setActiveInfoTab] = useState('description');
  const [openFaq, setOpenFaq] = useState(0);
  const [quickViewId, setQuickViewId] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    CatalogService.getProduct(id)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        recordRecentlyViewed(data);
        setRecent(getRecentlyViewed().filter((p) => Number(p.id) !== Number(data.id)).slice(0, 6));
        setSelectedImage(data.images?.[0]?.image_url || data.primary_image || '');
        const firstAvailable = (data.variants || []).find((v) => v.is_available !== false && Number(v.stock) > 0) || data.variants?.[0] || null;
        setSelectedVariant(firstAvailable);
        if (data.category_slug) {
          CatalogService.getProducts({ category: data.category_slug, limit: 7 })
            .then((r) => {
              if (active) setRelated((r.products || []).filter((p) => p.id !== data.id).slice(0, 6));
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
      <div className="snnx-container py-12 grid grid-cols-1 lg:grid-cols-2 gap-10 animate-pulse">
        <div className="aspect-square rounded-xl bg-[#F2F0F5]" />
        <div className="space-y-4 py-4">
          <div className="h-4 w-28 bg-[#EDEAF2] rounded" />
          <div className="h-8 w-3/4 bg-[#EDEAF2] rounded" />
          <div className="h-14 w-full bg-[#EDEAF2] rounded-lg" />
          <div className="h-12 w-2/3 bg-[#EDEAF2] rounded-lg" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="snnx-container py-20 text-center">
        <h1 className="text-2xl font-extrabold text-[#141218]">Product Not Found</h1>
        <p className="text-sm text-[#665F73] mt-2">This product may be unavailable or removed.</p>
        <Link to="/shop" className="snnx-btn-primary mt-5">Back to Shop</Link>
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
    ? Object.entries(product.custom_attributes).filter(([, v]) => v) : [];
  const specs = product.specifications && typeof product.specifications === 'object'
    ? Object.entries(product.specifications).filter(([, v]) => v) : [];
  const specRows = Array.from(new Map([...customAttrs, ...specs].map(([k, v]) => [k, v])).entries());

  const handleAdd = async (buyNow = false) => {
    if (!user) {
      toast.error('Please sign in first');
      navigate('/login');
      return;
    }
    const vid = selectedVariant?.id;
    if (!vid) {
      toast.error('No purchasable option is currently configured for this item');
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
    <main className="snnx-container py-6 md:py-8">
      <SeoHead
        title={product.seo_meta?.title || product.title}
        description={product.seo_meta?.description || product.description?.slice(0, 155) || product.title}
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

      <Breadcrumbs
        items={[
          ...(product.category_slug ? [{ label: product.category_name, to: `/shop?category=${product.category_slug}` }] : [{ label: 'Shop', to: '/shop' }]),
          { label: product.title },
        ]}
      />

      {/* Two-Column Desktop Gallery & Purchase Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] gap-8 xl:gap-14 items-start">
        {/* Gallery */}
        <div className="flex flex-col-reverse sm:flex-row gap-3 lg:sticky lg:top-[128px]">
          {images.length > 1 && (
            <div className="flex sm:flex-col gap-2.5 overflow-x-auto sm:overflow-y-auto no-scrollbar sm:w-20 shrink-0">
              {images.map((img) => (
                <button
                  key={img.id || img.image_url}
                  onClick={() => setSelectedImage(img.image_url)}
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-colors ${
                    selectedImage === img.image_url ? 'border-[#2D0A4E]' : 'border-[#E8E4EE] hover:border-[#A59EB0]'
                  }`}
                >
                  <img src={resolveImageUrl(img.image_url)} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 aspect-square rounded-xl border border-[#E8E4EE] bg-[#F7F6F9] overflow-hidden group">
            <img
              src={resolveImageUrl(selectedImage || images[0]?.image_url)}
              alt={product.title}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
            {disc > 0 && (
              <span className="absolute top-3.5 left-3.5 bg-[#7A1442] text-white text-xs font-bold px-2.5 py-1 rounded-md">
                {Math.round(disc)}% OFF
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1 absolute bottom-3 right-3 bg-white/90 text-[#3D3747] text-[10px] font-semibold px-2.5 py-1 rounded-md border border-[#E8E4EE]">
              <ZoomIn className="w-3 h-3" /> Hover to zoom
            </span>
          </div>
        </div>

        {/* Purchase Panel */}
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              {product.category_name && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#2D0A4E] bg-[#EFE9F6] px-2.5 py-0.5 rounded-md">
                  {product.category_name}
                </span>
              )}
              {product.product_type && product.product_type !== 'individual' && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A1442] bg-[#FBF1F5] px-2.5 py-0.5 rounded-md">
                  {product.product_type}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] leading-[1.2] tracking-[-0.02em]">
              {product.title}
            </h1>
            {product.manufacturer && (
              <p className="text-xs text-[#665F73] mt-1">Brand: <strong className="text-[#141218]">{product.manufacturer}</strong></p>
            )}
            <div className="flex items-center gap-3 mt-3 flex-wrap">
              <span className="inline-flex items-center gap-1 bg-[#2D0A4E] text-white text-xs font-bold px-2.5 py-0.5 rounded-md tabular-nums">
                {product.avg_rating ? Number(product.avg_rating).toFixed(1) : '4.5'}
                <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
              </span>
              <span className="text-xs font-medium text-[#665F73]">{product.review_count || 0} Customer Reviews</span>
              {product.product_code && (
                <span className="text-xs text-[#8F879C]">SKU: {product.sku || product.product_code}</span>
              )}
            </div>
          </div>

          {/* Pricing Block */}
          <div className="p-4 sm:p-5 rounded-xl bg-[#F8F5FC] border border-[#E8E4EE]">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-3xl sm:text-4xl font-extrabold text-[#141218] tabular-nums">{formatINR(finalPrice)}</span>
              {disc > 0 && mrp > finalPrice && (
                <>
                  <span className="text-base text-[#8F879C] line-through tabular-nums">MRP {formatINR(mrp)}</span>
                  <span className="text-xs font-extrabold text-[#7A1442] bg-[#FBF1F5] border border-[#F2CFD9] px-2.5 py-0.5 rounded-md">
                    Save {formatINR(mrp - finalPrice)} ({Math.round(disc)}%)
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-[#665F73] mt-1.5">
              Final listed price · Free shipping on orders above ₹{config.freeShippingThreshold}
            </p>
          </div>

          {/* Flexible Variant Selector */}
          {variants.length > 0 && (
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#141218] mb-2.5">Select Option / Variant</p>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                  const label = v.variant_label || [v.color, v.size].filter(Boolean).join(' · ') || 'Standard';
                  const active = selectedVariant?.id === v.id;
                  const out = v.is_available === false || Number(v.stock || 0) <= 0;
                  return (
                    <button
                      key={v.id}
                      disabled={out}
                      onClick={() => setSelectedVariant(v)}
                      className={`px-4 py-2 rounded-lg border text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:line-through ${
                        active
                          ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white shadow-sm'
                          : 'bg-white border-[#D5CFE0] text-[#141218] hover:border-[#2D0A4E]'
                      }`}
                    >
                      {v.color_hex && (
                        <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 border border-black/15 align-middle" style={{ backgroundColor: v.color_hex }} />
                      )}
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className={`text-xs mt-2 font-bold ${stockCount > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {stockCount > 0 ? `✓ In Stock (${stockCount} available)` : 'Currently Out of Stock'}
              </p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="inline-flex items-center border border-[#D5CFE0] rounded-lg h-12 bg-white">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="w-10 h-full flex items-center justify-center cursor-pointer" aria-label="Decrease"><Minus className="w-4 h-4" /></button>
              <span className="w-9 text-center text-sm font-bold tabular-nums">{qty}</span>
              <button onClick={() => setQty((q) => Math.min(Math.max(1, stockCount), q + 1))} className="w-10 h-full flex items-center justify-center cursor-pointer" aria-label="Increase"><Plus className="w-4 h-4" /></button>
            </div>

            <button
              onClick={() => handleAdd(false)}
              disabled={stockCount <= 0 && variants.length > 0}
              className="snnx-btn-primary flex-1 min-w-[160px] h-12 !text-sm"
            >
              <ShoppingBag className="w-4 h-4" /> Add to Cart
            </button>

            <button
              onClick={() => handleAdd(true)}
              disabled={stockCount <= 0 && variants.length > 0}
              className="snnx-btn-outline h-12 !text-sm !px-6"
            >
              Buy Now
            </button>

            <button
              onClick={() => toggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className={`w-12 h-12 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                isWishlisted ? 'border-rose-400 text-rose-600 bg-rose-50' : 'border-[#D5CFE0] text-[#3D3747] hover:border-rose-400'
              }`}
            >
              <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>
          </div>

          {/* Trust Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            {[
              { Icon: Truck, label: 'Fast Dispatch' },
              { Icon: Banknote, label: 'COD Available' },
              { Icon: RotateCcw, label: '7-Day Returns' },
              { Icon: ShieldCheck, label: 'Quality Checked' },
            ].map(({ Icon, label }) => (
              <div key={label} className="p-2.5 rounded-lg bg-[#F7F6F9] border border-[#E8E4EE] flex items-center gap-2 text-[11px] font-semibold text-[#141218]">
                <Icon className="w-4 h-4 text-[#2D0A4E] shrink-0" />
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>

          {/* Tabbed Details: Description / Specs / FAQ */}
          <div className="border border-[#E8E4EE] rounded-xl overflow-hidden bg-white">
            <div className="flex border-b border-[#E8E4EE] bg-[#FAF9FC]">
              {[
                { id: 'description', label: 'Description' },
                { id: 'specs', label: `Specifications (${specRows.length})` },
                { id: 'faq', label: 'Shipping & FAQ' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveInfoTab(t.id)}
                  className={`flex-1 py-3 px-3 text-xs font-bold cursor-pointer border-b-2 transition-colors ${
                    activeInfoTab === t.id ? 'border-[#2D0A4E] text-[#2D0A4E] bg-white' : 'border-transparent text-[#665F73] hover:text-[#141218]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-5">
              {activeInfoTab === 'description' && (
                <p className="text-sm text-[#3D3747] leading-relaxed whitespace-pre-line">
                  {product.description || 'Thoughtfully sourced everyday quality from ' + config.shortName + '.'}
                </p>
              )}

              {activeInfoTab === 'specs' && (
                specRows.length > 0 ? (
                  <div className="divide-y divide-[#F1EEF5]">
                    {specRows.map(([k, v]) => (
                      <div key={k} className="grid grid-cols-3 py-2 text-xs">
                        <span className="font-semibold text-[#665F73] capitalize">{k.replace(/_/g, ' ')}</span>
                        <span className="col-span-2 text-[#141218] font-medium">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#665F73]">Detailed specifications are listed in the product description.</p>
                )
              )}

              {activeInfoTab === 'faq' && (
                <div className="divide-y divide-[#F1EEF5]">
                  {PDP_FAQS.map((f, i) => (
                    <div key={f.q} className="py-2.5">
                      <button onClick={() => setOpenFaq(openFaq === i ? -1 : i)} className="w-full flex items-center justify-between text-left text-xs font-bold text-[#141218] cursor-pointer">
                        <span>{f.q}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openFaq === i ? 'rotate-180' : ''}`} />
                      </button>
                      {openFaq === i && <p className="text-xs text-[#5E5869] mt-1.5 leading-relaxed">{f.a}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="mt-14 pt-10 border-t border-[#E8E4EE] grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div>
          <h2 className="text-xl font-extrabold text-[#141218]">Customer Reviews</h2>
          <p className="text-xs text-[#665F73] mt-1">Share your experience with this product</p>
          <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3 bg-[#F8F7FA] p-4 rounded-xl border border-[#E8E4EE]">
            <div className="flex gap-2">
              {[3, 4, 5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReviewForm((f) => ({ ...f, rating: r }))}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold border cursor-pointer ${
                    reviewForm.rating === r ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white' : 'bg-white border-[#D5CFE0] text-[#3D3747]'
                  }`}
                >
                  {r} ★
                </button>
              ))}
            </div>
            <textarea rows={3} value={reviewForm.comment} onChange={(e) => setReviewForm((f) => ({ ...f, comment: e.target.value }))} placeholder="Write a helpful review..." className="w-full p-3 rounded-lg border border-[#D5CFE0] bg-white text-xs outline-none focus:border-[#2D0A4E]" />
            <button type="submit" disabled={submittingReview} className="snnx-btn-primary w-full">
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-2 space-y-3">
          {product.reviews?.length > 0 ? product.reviews.map((rev) => (
            <div key={rev.id} className="p-4 rounded-xl border border-[#E8E4EE] bg-white">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#141218]">{rev.user_name}</span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Verified Buyer
                  </span>
                </div>
                <span className="text-xs font-bold text-[#2D0A4E] tabular-nums">{rev.rating} ★</span>
              </div>
              {rev.comment && <p className="text-xs text-[#3D3747] leading-relaxed">{rev.comment}</p>}
            </div>
          )) : (
            <div className="p-10 rounded-xl border border-dashed border-[#D5CFE0] text-center text-xs text-[#665F73]">
              No reviews yet. Be the first to review this product!
            </div>
          )}
        </div>
      </section>

      {related.length > 0 && (
        <section className="mt-14">
          <SectionHeader eyebrow="Similar Items" title="Related Products" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {related.map((p) => <ProductCard key={p.id} product={p} onQuickView={setQuickViewId} />)}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-14">
          <SectionHeader eyebrow="Recently Browsed" title="Recently Viewed" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {recent.map((p) => <ProductCard key={p.id} product={p} onQuickView={setQuickViewId} />)}
          </div>
        </section>
      )}

      <QuickViewModal productId={quickViewId} onClose={() => setQuickViewId(null)} />
    </main>
  );
}

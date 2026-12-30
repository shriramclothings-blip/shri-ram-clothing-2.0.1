import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, Minus, Plus, ShoppingCart, ArrowRight, ShieldCheck, Truck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { CatalogService } from '../services';
import { formatINR, resolveImageUrl } from '../api/client';
import ProductCard from '../components/ProductCard';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs, EmptyState, SectionHeader } from '../components/UI';

export default function Cart() {
  const { user } = useAuth();
  const { config } = useTenant();
  const { cart, cartSubtotal, updateCartQty, removeFromCart, clearCart } = useStore();
  const navigate = useNavigate();
  const [recommended, setRecommended] = useState([]);

  useEffect(() => {
    CatalogService.getProducts({ sort: 'popular', limit: 6 })
      .then((res) => setRecommended(res.products || []))
      .catch(() => {});
  }, []);

  const freeDelivery = cartSubtotal >= config.freeShippingThreshold || cartSubtotal === 0;
  const shippingFee = freeDelivery ? 0 : config.defaultDeliveryCharge;
  const remaining = Math.max(0, config.freeShippingThreshold - cartSubtotal);
  const progressPct = Math.min(100, Math.round((cartSubtotal / Math.max(1, config.freeShippingThreshold)) * 100));

  if (!user) {
    return (
      <main className="snnx-container py-16">
        <EmptyState
          Icon={ShoppingCart}
          title="Sign in to view your cart"
          description="Keep your items synced safely across desktop and mobile."
          primaryLabel="Sign In"
          primaryTo="/login"
          secondaryLabel="Continue Shopping"
          secondaryTo="/shop"
        />
      </main>
    );
  }

  return (
    <main className="snnx-container py-6 md:py-8">
      <SeoHead title="Shopping Cart" />
      <Breadcrumbs items={[{ label: 'Shopping Cart' }]} />

      <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E8E4EE]">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] tracking-[-0.02em]">
          Shopping Cart <span className="text-[#8F879C] font-semibold text-lg">({cart.length})</span>
        </h1>
        {cart.length > 0 && (
          <button onClick={clearCart} className="text-xs font-bold text-rose-600 hover:underline cursor-pointer">
            Clear Cart
          </button>
        )}
      </div>

      {cart.length === 0 ? (
        <EmptyState
          Icon={ShoppingCart}
          title="Your cart is empty"
          description="Explore beauty & personal care, jewellery, hair accessories, daily essentials & gadgets."
          primaryLabel="Start Shopping"
          primaryTo="/shop"
          secondaryLabel="Special Deals"
          secondaryTo="/deals"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-8 items-start">
          <div className="space-y-3.5">
            {/* Free shipping progress meter */}
            <div className="p-4 rounded-xl bg-[#F8F5FC] border border-[#E8E4EE]">
              <div className="flex items-center gap-2 text-xs font-bold text-[#2D0A4E] mb-2">
                <Truck className="w-4 h-4" />
                {remaining > 0 ? (
                  <span>Add <strong className="tabular-nums">{formatINR(remaining)}</strong> more for FREE shipping</span>
                ) : (
                  <span>You unlocked <strong>FREE pan-India shipping!</strong></span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#E6DDF0] overflow-hidden">
                <div className="h-full bg-[#2D0A4E] transition-all duration-300" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            {cart.map((item) => {
              const unit = Number(item.variant_selling_price || 0) > 0
                ? Number(item.variant_selling_price)
                : Number(item.discount_percent || 0) > 0
                  ? Math.round(Number(item.price || 0) * (1 - Number(item.discount_percent) / 100))
                  : Number(item.price || 0);
              return (
                <div key={item.id} className="flex gap-4 p-4 rounded-xl border border-[#E8E4EE] bg-white">
                  <Link to={`/product/${item.product_code || item.product_id}`} className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden bg-[#F7F6F9] border border-[#E8E4EE] shrink-0">
                    <img src={resolveImageUrl(item.image_url)} alt={item.title} className="w-full h-full object-cover" />
                  </Link>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/product/${item.product_code || item.product_id}`} className="text-sm font-bold text-[#141218] hover:text-[#2D0A4E] line-clamp-2">
                          {item.title}
                        </Link>
                        <p className="text-xs text-[#665F73] mt-0.5">
                          {[item.selected_colour || item.color, item.variant_label || item.size].filter(Boolean).join(' · ') || 'Standard'}
                        </p>
                      </div>
                      <button onClick={() => removeFromCart(item.id)} className="text-[#8F879C] hover:text-rose-600 p-1 cursor-pointer shrink-0" aria-label="Remove item">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="inline-flex items-center border border-[#D5CFE0] rounded-lg h-8">
                        <button onClick={() => item.quantity > 1 && updateCartQty(item.id, item.quantity - 1)} className="w-7 h-full flex items-center justify-center cursor-pointer"><Minus className="w-3 h-3" /></button>
                        <span className="w-7 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                        <button onClick={() => updateCartQty(item.id, item.quantity + 1)} className="w-7 h-full flex items-center justify-center cursor-pointer"><Plus className="w-3 h-3" /></button>
                      </div>
                      <span className="text-base font-extrabold text-[#141218] tabular-nums">{formatINR(unit * item.quantity)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <aside className="rounded-xl border border-[#E8E4EE] bg-[#F8F7FA] p-5 lg:sticky lg:top-[128px] space-y-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#141218]">Order Summary</h2>
            <div className="space-y-2.5 text-xs text-[#3D3747]">
              <div className="flex justify-between"><span>Items Subtotal</span><span className="font-bold text-[#141218] tabular-nums">{formatINR(cartSubtotal)}</span></div>
              <div className="flex justify-between"><span>Shipping</span><span className="font-bold text-emerald-700">{shippingFee === 0 ? 'FREE' : formatINR(shippingFee)}</span></div>
              <div className="border-t border-[#DED8E8] pt-3 flex justify-between text-base font-extrabold text-[#141218]">
                <span>Total</span><span className="tabular-nums">{formatINR(cartSubtotal + shippingFee)}</span>
              </div>
            </div>
            <button onClick={() => navigate('/checkout')} className="snnx-btn-primary w-full h-11">
              Proceed to Checkout <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-[11px] text-[#665F73] text-center flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2D0A4E]" /> Secure encrypted checkout
            </p>
          </aside>
        </div>
      )}

      {recommended.length > 0 && (
        <section className="mt-14 pt-10 border-t border-[#E8E4EE]">
          <SectionHeader eyebrow="Popular Picks" title="Recommended For You" actionLabel="View All" actionTo="/shop" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {recommended.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </main>
  );
}

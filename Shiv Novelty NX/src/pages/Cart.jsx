import { Link, useNavigate } from 'react-router-dom';
import { Trash2, Minus, Plus, ShoppingCart, ArrowRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { formatINR, resolveImageUrl } from '../api/client';
import SeoHead from '../components/SeoHead';

export default function Cart() {
  const { user } = useAuth();
  const { config } = useTenant();
  const { cart, cartSubtotal, updateCartQty, removeFromCart, clearCart } = useStore();
  const navigate = useNavigate();

  const freeDelivery = cartSubtotal >= config.freeShippingThreshold || cartSubtotal === 0;
  const shippingFee = freeDelivery ? 0 : config.defaultDeliveryCharge;
  const remaining = Math.max(0, config.freeShippingThreshold - cartSubtotal);

  if (!user) {
    return (
      <main className="snnx-container py-20 text-center">
        <ShoppingCart className="w-12 h-12 text-[#6B21A8] mx-auto mb-3 opacity-70" />
        <h1 className="text-2xl font-extrabold text-[#16131A]">Your Shopping Cart</h1>
        <p className="text-sm text-[#6B6478] mt-1">Sign in to view and manage your saved cart items.</p>
        <Link to="/login" className="mt-5 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">
          Sign In
        </Link>
      </main>
    );
  }

  return (
    <main className="snnx-container py-8">
      <SeoHead title="Shopping Cart" />
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#ECE9F0]">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A]">Shopping Cart ({cart.length})</h1>
        {cart.length > 0 && (
          <button onClick={clearCart} className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer">
            Clear Cart
          </button>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D1E3] bg-[#FAF8FC] p-14 text-center">
          <ShoppingCart className="w-12 h-12 text-[#6B21A8] mx-auto mb-3 opacity-70" />
          <h2 className="text-lg font-bold text-[#16131A]">Your cart is empty</h2>
          <p className="text-xs sm:text-sm text-[#6B6478] mt-1">Explore beauty, jewellery, hair clips, daily essentials &amp; gadgets!</p>
          <Link to="/shop" className="mt-5 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-3">
            {remaining > 0 && (
              <div className="p-3 rounded-xl bg-[#F3EBF9] text-xs font-semibold text-[#2D0A4E]">
                Add {formatINR(remaining)} more to unlock <strong>FREE Shipping</strong>!
              </div>
            )}
            {cart.map((item) => {
              const unit = Number(item.variant_selling_price || 0) > 0
                ? Number(item.variant_selling_price)
                : Number(item.discount_percent || 0) > 0
                  ? Math.round(Number(item.price || 0) * (1 - Number(item.discount_percent) / 100))
                  : Number(item.price || 0);
              return (
                <div key={item.id} className="flex gap-4 p-4 rounded-2xl border border-[#ECE9F0] bg-white">
                  <Link to={`/product/${item.product_code || item.product_id}`} className="w-20 h-20 rounded-xl overflow-hidden bg-[#F7F6FA] shrink-0">
                    <img src={resolveImageUrl(item.image_url)} alt={item.title} className="w-full h-full object-cover" />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <Link to={`/product/${item.product_code || item.product_id}`} className="text-sm font-bold text-[#16131A] hover:text-[#2D0A4E] line-clamp-1">
                      {item.title}
                    </Link>
                    <p className="text-xs text-[#6B6478] mt-0.5">
                      {[item.selected_colour || item.color, item.variant_label || item.size].filter(Boolean).join(' · ') || 'Standard'}
                    </p>
                    <div className="mt-3 flex items-center justify-between flex-wrap gap-2">
                      <div className="inline-flex items-center border border-[#DCD7E5] rounded-full h-8 px-1">
                        <button onClick={() => item.quantity > 1 && updateCartQty(item.id, item.quantity - 1)} className="w-6 h-6 flex items-center justify-center cursor-pointer"><Minus className="w-3 h-3" /></button>
                        <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                        <button onClick={() => updateCartQty(item.id, item.quantity + 1)} className="w-6 h-6 flex items-center justify-center cursor-pointer"><Plus className="w-3 h-3" /></button>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold text-[#16131A]">{formatINR(unit * item.quantity)}</span>
                        <button onClick={() => removeFromCart(item.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer" aria-label="Remove item">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <aside className="rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] p-5 h-fit space-y-4">
            <h2 className="text-base font-extrabold text-[#16131A]">Order Summary</h2>
            <div className="space-y-2 text-xs text-[#433D4F]">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-semibold text-[#16131A]">{formatINR(cartSubtotal)}</span></div>
              <div className="flex justify-between"><span>Shipping</span><span className="font-semibold text-emerald-700">{shippingFee === 0 ? 'FREE' : formatINR(shippingFee)}</span></div>
              <div className="border-t border-[#E4DEEC] pt-2.5 flex justify-between text-sm font-extrabold text-[#16131A]">
                <span>Total</span><span>{formatINR(cartSubtotal + shippingFee)}</span>
              </div>
            </div>
            <button
              onClick={() => navigate('/checkout')}
              className="w-full h-11 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              Proceed to Checkout <ArrowRight className="w-4 h-4" />
            </button>
          </aside>
        </div>
      )}
    </main>
  );
}

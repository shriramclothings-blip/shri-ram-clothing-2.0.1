import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ShieldCheck, Tag, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { useTenant } from '../context/TenantContext';
import { OrderService, UserService } from '../services';
import { formatINR } from '../api/client';
import SeoHead from '../components/SeoHead';

export default function Checkout() {
  const { user } = useAuth();
  const { config } = useTenant();
  const { cart, cartSubtotal, clearCart } = useStore();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: user?.name || '',
    email: user?.email || '',
    mobile: user?.phone || '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    landmark: '',
    notes: '',
    payment_method: 'cod',
  });
  const [couponCode, setCouponCode] = useState('');
  const [couponInfo, setCouponInfo] = useState(null);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    if (!user) return;
    UserService.getAddresses()
      .then((list) => {
        const def = list.find((a) => a.is_default) || list[0];
        if (def) {
          setForm((f) => ({
            ...f,
            full_name: def.full_name || f.full_name,
            mobile: def.mobile || f.mobile,
            address: def.address || '',
            city: def.city || '',
            state: def.state || '',
            pincode: def.pincode || '',
            landmark: def.landmark || '',
          }));
        }
      })
      .catch(() => {});
  }, [user]);

  const freeDelivery = cartSubtotal >= config.freeShippingThreshold;
  const deliveryCharge = freeDelivery ? 0 : config.defaultDeliveryCharge;
  const discountAmount = Number(couponInfo?.discount || 0);
  const total = Math.max(0, cartSubtotal - discountAmount + deliveryCharge);

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    try {
      const res = await OrderService.validateCoupon(couponCode.trim(), cartSubtotal);
      setCouponInfo(res);
      toast.success(`Coupon applied! Saved ${formatINR(res.discount)}`);
    } catch (err) {
      setCouponInfo(null);
      toast.error(err.response?.data?.message || 'Invalid coupon');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!cart.length) return toast.error('Your cart is empty');
    setPlacing(true);
    try {
      const payload = {
        ...form,
        items: cart.map((it) => ({
          product_id: it.product_id,
          variant_id: it.variant_id,
          title: it.title,
          size: it.size,
          color: it.selected_colour || it.color,
          quantity: it.quantity,
          price: it.variant_selling_price || it.price,
          image_url: it.image_url,
        })),
        subtotal: cartSubtotal,
        discount_amount: discountAmount,
        coupon_code: couponInfo?.coupon?.code || null,
        delivery_charge: deliveryCharge,
        free_delivery_applied: freeDelivery,
        total,
      };

      if (form.payment_method === 'paytm') {
        const res = await OrderService.initiatePaytm(payload);
        if (res.paytmUrl && res.params) {
          const pForm = document.createElement('form');
          pForm.method = 'POST';
          pForm.action = res.paytmUrl;
          Object.entries(res.params).forEach(([k, v]) => {
            const input = document.createElement('input');
            input.type = 'hidden';
            input.name = k;
            input.value = String(v);
            pForm.appendChild(input);
          });
          document.body.appendChild(pForm);
          pForm.submit();
          return;
        }
      }

      const order = await OrderService.placeOrder(payload);
      await clearCart();
      toast.success(`Order #${order.order_id || order.id} placed!`);
      navigate(`/orders`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not place order');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <main className="snnx-container py-8">
      <SeoHead title="Checkout" />
      <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A] mb-6">Checkout</h1>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-white space-y-4">
            <h2 className="text-base font-extrabold text-[#16131A]">Delivery Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <input required placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input required placeholder="Mobile Number" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input required type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="sm:col-span-2 h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input required placeholder="House No., Building, Street Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="sm:col-span-2 h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input required placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input required placeholder="PIN Code" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
              <input placeholder="Landmark (Optional)" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-white space-y-3">
            <h2 className="text-base font-extrabold text-[#16131A]">Payment Method</h2>
            <label className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer ${form.payment_method === 'cod' ? 'border-[#2D0A4E] bg-[#FAF5FF]' : 'border-[#ECE9F0]'}`}>
              <input type="radio" name="pay" checked={form.payment_method === 'cod'} onChange={() => setForm({ ...form, payment_method: 'cod' })} className="accent-[#2D0A4E]" />
              <div>
                <p className="text-sm font-bold text-[#16131A]">Cash on Delivery (COD)</p>
                <p className="text-xs text-[#6B6478]">Pay conveniently when your order arrives</p>
              </div>
            </label>
            <label className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer ${form.payment_method === 'paytm' ? 'border-[#2D0A4E] bg-[#FAF5FF]' : 'border-[#ECE9F0]'}`}>
              <input type="radio" name="pay" checked={form.payment_method === 'paytm'} onChange={() => setForm({ ...form, payment_method: 'paytm' })} className="accent-[#2D0A4E]" />
              <div>
                <p className="text-sm font-bold text-[#16131A]">Online Payment (UPI / Cards / NetBanking)</p>
                <p className="text-xs text-[#6B6478]">Processed securely via centralized payment gateway</p>
              </div>
            </label>
          </div>
        </div>

        <aside className="rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] p-5 h-fit space-y-4">
          <h2 className="text-base font-extrabold text-[#16131A]">Order Summary</h2>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-[#787185] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Coupon code"
                className="w-full h-9 pl-8 pr-2 rounded-lg border border-[#DCD7E5] bg-white text-xs outline-none focus:border-[#2D0A4E]"
              />
            </div>
            <button type="button" onClick={handleApplyCoupon} className="px-3.5 h-9 rounded-lg bg-[#2D0A4E] text-white text-xs font-bold cursor-pointer">
              Apply
            </button>
          </div>

          <div className="space-y-2 text-xs text-[#433D4F]">
            <div className="flex justify-between"><span>Items ({cart.length})</span><span className="font-semibold text-[#16131A]">{formatINR(cartSubtotal)}</span></div>
            {discountAmount > 0 && <div className="flex justify-between text-emerald-700"><span>Coupon Discount</span><span>-{formatINR(discountAmount)}</span></div>}
            <div className="flex justify-between"><span>Shipping</span><span className="font-semibold">{deliveryCharge === 0 ? 'FREE' : formatINR(deliveryCharge)}</span></div>
            <div className="border-t border-[#E4DEEC] pt-2.5 flex justify-between text-base font-extrabold text-[#16131A]">
              <span>Payable</span><span>{formatINR(total)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={placing || cart.length === 0}
            className="w-full h-11 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] disabled:opacity-40 text-white text-sm font-bold cursor-pointer"
          >
            {placing ? 'Placing Order...' : `Place Order · ${formatINR(total)}`}
          </button>

          <div className="flex items-center justify-center gap-3 text-[11px] text-[#6B6478]">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Encrypted</span>
            <span className="inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> Trackable</span>
          </div>
        </aside>
      </form>
    </main>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ShieldCheck, Tag, Truck, CheckCircle2, CreditCard, Banknote } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { useTenant } from '../context/TenantContext';
import { OrderService, UserService } from '../services';
import { formatINR } from '../api/client';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs } from '../components/UI';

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
      toast.success(`Order #${order.order_id || order.id} confirmed!`);
      navigate(`/order/${order.order_id || order.id}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not place order');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <main className="snnx-container py-6 md:py-8">
      <SeoHead title="Secure Checkout" />
      <Breadcrumbs items={[{ label: 'Cart', to: '/cart' }, { label: 'Checkout' }]} />

      {/* Progress Indicator */}
      <div className="mb-6 pb-5 border-b border-[#E8E4EE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] tracking-[-0.02em]">Secure Checkout</h1>
        <div className="flex items-center gap-3 text-xs font-bold">
          <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-4 h-4" /> Cart</span>
          <span className="text-[#D5CFE0]">—</span>
          <span className="inline-flex items-center gap-1 text-[#2D0A4E]"><span className="w-5 h-5 rounded-full bg-[#2D0A4E] text-white text-[10px] inline-flex items-center justify-center">2</span> Shipping &amp; Payment</span>
          <span className="text-[#D5CFE0]">—</span>
          <span className="text-[#8F879C]">Confirmation</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8 items-start">
        <div className="space-y-6">
          <section className="p-5 sm:p-6 rounded-xl border border-[#E8E4EE] bg-white space-y-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#141218]">1. Contact &amp; Delivery Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <input required placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="snnx-input" />
              <input required placeholder="Mobile Number" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="snnx-input" />
              <input required type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="sm:col-span-2 snnx-input" />
              <input required placeholder="House No., Building, Street Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="sm:col-span-2 snnx-input" />
              <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="snnx-input" />
              <input required placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="snnx-input" />
              <input required placeholder="PIN Code" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className="snnx-input" />
              <input placeholder="Landmark (Optional)" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} className="snnx-input" />
              <textarea rows={2} placeholder="Order notes / delivery instructions (Optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sm:col-span-2 p-3 rounded-lg border border-[#D5CFE0] text-sm outline-none focus:border-[#2D0A4E]" />
            </div>
          </section>

          <section className="p-5 sm:p-6 rounded-xl border border-[#E8E4EE] bg-white space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#141218]">2. Payment Method</h2>
            <label className={`flex items-center gap-3.5 p-4 rounded-lg border cursor-pointer transition-colors ${form.payment_method === 'cod' ? 'border-[#2D0A4E] bg-[#F8F5FC]' : 'border-[#E8E4EE] hover:border-[#C7BDD4]'}`}>
              <input type="radio" name="pay" checked={form.payment_method === 'cod'} onChange={() => setForm({ ...form, payment_method: 'cod' })} className="accent-[#2D0A4E]" />
              <Banknote className="w-5 h-5 text-[#2D0A4E] shrink-0" />
              <div>
                <p className="text-sm font-bold text-[#141218]">Cash on Delivery (COD)</p>
                <p className="text-xs text-[#665F73]">Pay in cash or UPI upon doorstep delivery</p>
              </div>
            </label>
            <label className={`flex items-center gap-3.5 p-4 rounded-lg border cursor-pointer transition-colors ${form.payment_method === 'paytm' ? 'border-[#2D0A4E] bg-[#F8F5FC]' : 'border-[#E8E4EE] hover:border-[#C7BDD4]'}`}>
              <input type="radio" name="pay" checked={form.payment_method === 'paytm'} onChange={() => setForm({ ...form, payment_method: 'paytm' })} className="accent-[#2D0A4E]" />
              <CreditCard className="w-5 h-5 text-[#2D0A4E] shrink-0" />
              <div>
                <p className="text-sm font-bold text-[#141218]">Online Payment (UPI / Cards / NetBanking)</p>
                <p className="text-xs text-[#665F73]">Fast, encrypted payment verification</p>
              </div>
            </label>
          </section>
        </div>

        <aside className="rounded-xl border border-[#E8E4EE] bg-[#F8F7FA] p-5 lg:sticky lg:top-[128px] space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#141218]">Order Summary</h2>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-[#8F879C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Coupon code"
                className="snnx-input !h-9 !pl-8 !text-xs"
              />
            </div>
            <button type="button" onClick={handleApplyCoupon} className="snnx-btn-primary !h-9 !px-4 !text-xs">
              Apply
            </button>
          </div>

          <div className="space-y-2.5 text-xs text-[#3D3747]">
            <div className="flex justify-between"><span>Items ({cart.length})</span><span className="font-bold text-[#141218] tabular-nums">{formatINR(cartSubtotal)}</span></div>
            {discountAmount > 0 && <div className="flex justify-between text-emerald-700 font-semibold"><span>Coupon Discount</span><span className="tabular-nums">-{formatINR(discountAmount)}</span></div>}
            <div className="flex justify-between"><span>Shipping</span><span className="font-bold text-emerald-700">{deliveryCharge === 0 ? 'FREE' : formatINR(deliveryCharge)}</span></div>
            <div className="border-t border-[#DED8E8] pt-3 flex justify-between text-base font-extrabold text-[#141218]">
              <span>Payable</span><span className="tabular-nums">{formatINR(total)}</span>
            </div>
          </div>

          <button type="submit" disabled={placing || cart.length === 0} className="snnx-btn-primary w-full h-12 !text-sm">
            {placing ? 'Placing Order...' : `Place Order · ${formatINR(total)}`}
          </button>

          <div className="flex items-center justify-center gap-4 text-[11px] text-[#665F73]">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-[#2D0A4E]" /> SSL Encrypted</span>
            <span className="inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5 text-[#2D0A4E]" /> Trackable</span>
          </div>
        </aside>
      </form>
    </main>
  );
}

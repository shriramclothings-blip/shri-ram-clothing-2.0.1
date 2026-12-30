import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Clock, Package, Truck, Printer, MapPin, CreditCard, XCircle,
} from 'lucide-react';
import { OrderService } from '../services';
import { useTenant } from '../context/TenantContext';
import { TENANT_CONFIG } from '../configuration/tenantConfig';
import { formatINR, resolveImageUrl } from '../api/client';
import SeoHead from '../components/SeoHead';

const STEPS = [
  { key: 'pending', label: 'Order Placed', Icon: Clock },
  { key: 'confirmed', label: 'Confirmed', Icon: CheckCircle2 },
  { key: 'processing', label: 'Packed', Icon: Package },
  { key: 'shipped', label: 'Shipped', Icon: Truck },
  { key: 'delivered', label: 'Delivered', Icon: CheckCircle2 },
];

export default function OrderDetail() {
  const { id } = useParams();
  const { config } = useTenant();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    OrderService.getOrder(id)
      .then(setOrder)
      .catch(() => setOrder(null))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <main className="snnx-container py-20 flex flex-col items-center gap-3">
        <div className="snnx-spinner" />
        <p className="text-xs text-[#6B6478]">Loading order details...</p>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="snnx-container py-20 text-center">
        <h1 className="text-2xl font-extrabold text-[#16131A]">Order Not Found</h1>
        <p className="text-xs text-[#6B6478] mt-1">This order does not exist or does not belong to your {config.shortName} account.</p>
        <Link to="/orders" className="mt-5 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">
          Back to My Orders
        </Link>
      </main>
    );
  }

  const isCancelled = order.status === 'cancelled' || order.status === 'refunded';
  const currentStepIdx = Math.max(0, STEPS.findIndex((s) => s.key === order.status));

  return (
    <main className="snnx-container py-8 max-w-5xl">
      <SeoHead title={`Order #${order.order_id}`} />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 print:hidden">
        <Link to="/orders" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2D0A4E] hover:underline">
          <ArrowLeft className="w-4 h-4" /> Back to My Orders
        </Link>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DCD7E5] text-xs font-bold text-[#16131A] hover:bg-[#F7F5FA] cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" /> Print Invoice
        </button>
      </div>

      {/* Printable Header */}
      <div className="rounded-2xl border border-[#ECE9F0] bg-white p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#ECE9F0]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B21A8]">{config.brandName}</p>
            <h1 className="text-2xl font-extrabold text-[#16131A] mt-0.5">Order #{order.order_id}</h1>
            <p className="text-xs text-[#6B6478] mt-1">
              Placed on {new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
              isCancelled ? 'bg-rose-100 text-rose-700' : 'bg-[#F3EBF9] text-[#2D0A4E]'
            }`}>
              {order.status}
            </span>
            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
              order.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
            }`}>
              Payment: {order.payment_status}
            </span>
          </div>
        </div>

        {/* Status Timeline */}
        {isCancelled ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-3 text-rose-800 text-xs font-semibold">
            <XCircle className="w-5 h-5 shrink-0" />
            <div>
              <p className="font-bold uppercase">Order {order.status}</p>
              {order.rejection_reason && <p className="font-normal mt-0.5">{order.rejection_reason}</p>}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-2 py-2">
            {STEPS.map(({ key, label, Icon }, idx) => {
              const done = idx <= currentStepIdx;
              return (
                <div key={key} className="flex flex-col items-center text-center gap-1.5 relative">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                    done ? 'bg-[#2D0A4E] text-white' : 'bg-[#F4F2F7] text-[#9A93A6]'
                  }`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className={`text-[10px] sm:text-xs font-bold ${done ? 'text-[#2D0A4E]' : 'text-[#8E8799]'}`}>
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Ordered Items */}
        <div>
          <h2 className="text-sm font-extrabold text-[#16131A] mb-3">Ordered Items ({order.items?.length || 0})</h2>
          <div className="divide-y divide-[#F1EEF5] rounded-xl border border-[#ECE9F0] overflow-hidden">
            {(order.items || []).map((item, idx) => (
              <div key={idx} className="flex items-center gap-4 p-4 bg-white">
                <img
                  src={resolveImageUrl(item.image_url)}
                  alt={item.title}
                  className="w-16 h-16 rounded-xl object-cover bg-[#F7F6FA] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-[#16131A] truncate">{item.title}</p>
                  <p className="text-xs text-[#6B6478] mt-0.5">
                    {[item.color, item.size].filter(Boolean).join(' · ') || 'Standard'}
                    {item.sku ? ` · SKU: ${item.sku}` : ''}
                  </p>
                  <p className="text-xs text-[#6B6478]">Qty: {item.quantity} × {formatINR(item.price)}</p>
                </div>
                <span className="text-sm font-extrabold text-[#16131A] shrink-0">
                  {formatINR(Number(item.price) * Number(item.quantity))}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Address & Totals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div className="p-4 rounded-xl bg-[#FAF8FC] border border-[#ECE9F0] space-y-1.5 text-xs">
            <h3 className="font-extrabold text-[#16131A] flex items-center gap-1.5 mb-2">
              <MapPin className="w-4 h-4 text-[#2D0A4E]" /> Shipping Address
            </h3>
            <p className="font-bold text-[#16131A]">{order.full_name}</p>
            <p className="text-[#4A4356]">{order.address}</p>
            {order.landmark && <p className="text-[#6B6478]">Landmark: {order.landmark}</p>}
            <p className="text-[#4A4356]">{order.city}, {order.state} — {order.pincode}</p>
            <p className="text-[#4A4356]">Phone: {order.mobile} · {order.email}</p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8FC] border border-[#ECE9F0] space-y-2 text-xs">
            <h3 className="font-extrabold text-[#16131A] flex items-center gap-1.5 mb-2">
              <CreditCard className="w-4 h-4 text-[#2D0A4E]" /> Payment Summary
            </h3>
            <div className="flex justify-between"><span>Payment Method</span><span className="font-bold uppercase">{order.payment_method || 'COD'}</span></div>
            <div className="flex justify-between"><span>Subtotal</span><span className="font-semibold">{formatINR(order.subtotal)}</span></div>
            {Number(order.discount_amount || 0) > 0 && (
              <div className="flex justify-between text-emerald-700"><span>Discount {order.coupon_code ? `(${order.coupon_code})` : ''}</span><span>-{formatINR(order.discount_amount)}</span></div>
            )}
            <div className="flex justify-between"><span>Shipping</span><span className="font-semibold">{Number(order.delivery_charge || 0) === 0 ? 'FREE' : formatINR(order.delivery_charge)}</span></div>
            <div className="flex justify-between text-base font-extrabold text-[#16131A] border-t border-[#E4DEEC] pt-2">
              <span>Grand Total</span><span>{formatINR(order.total)}</span>
            </div>
          </div>
        </div>

        {/* Footer Attribution for Printed Invoice */}
        <div className="text-[10px] text-[#8E8799] text-center border-t border-[#F1EEF5] pt-4">
          {config.shortName} · Support: {config.supportEmail} · {TENANT_CONFIG.technologyPartnerRole} <strong>{TENANT_CONFIG.technologyPartner}</strong>
        </div>
      </div>
    </main>
  );
}

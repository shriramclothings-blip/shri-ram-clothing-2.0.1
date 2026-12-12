import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  Package, Truck, CheckCircle, MapPin,
  RefreshCw, ChevronDown, ChevronUp,
  FileText, Share2, Copy, XCircle
} from 'lucide-react';
import toast from 'react-hot-toast';

// Always use the backend API URL — this page is public, no auth needed
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const STAGES = [
  { key: 'confirmed',  label: 'Order Confirmed',  icon: CheckCircle },
  { key: 'processing', label: 'Packed',            icon: Package },
  { key: 'shipped',    label: 'Shipped',           icon: Truck },
  { key: 'transit',    label: 'In Transit',        icon: MapPin },
  { key: 'ofd',        label: 'Out for Delivery',  icon: Truck },
  { key: 'delivered',  label: 'Delivered',         icon: CheckCircle },
];

const getStageIdx = (status, shipmentStatus) => {
  const s = (shipmentStatus || status || '').toLowerCase();
  if (s.includes('delivered'))                                      return 5;
  if (s.includes('out for delivery') || s.includes('ofd'))         return 4;
  if (s.includes('in transit') || s.includes('transit'))           return 3;
  if (s === 'shipped' || s.includes('picked') || s.includes('manifested')) return 2;
  if (s === 'processing')                                           return 1;
  if (s === 'confirmed' || s === 'pending')                         return 0;
  return 0;
};

const STATUS_COLOR = {
  pending:    { bg: '#fef9c3', color: '#854d0e' },
  confirmed:  { bg: '#dbeafe', color: '#1e40af' },
  processing: { bg: '#f3e8ff', color: '#6b21a8' },
  shipped:    { bg: '#e0e7ff', color: '#3730a3' },
  delivered:  { bg: '#dcfce7', color: '#166534' },
  cancelled:  { bg: '#fee2e2', color: '#991b1b' },
  refunded:   { bg: '#f3f4f6', color: '#374151' },
};

const PAY_LABEL = {
  cod:     'Cash on Delivery',
  paytm:   'Paytm',
  razorpay:'Razorpay / UPI',
  upi:     'UPI',
  online:  'Online Payment',
};

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtDateTime = (d) => d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtMoney = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

export default function PublicOrderTracking() {
  const { token } = useParams();
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      // token from useParams is the clean path segment — query params are ignored
      const cleanToken = token.split('?')[0]; // extra safety
      const res = await fetch(`${API_BASE}/track/${cleanToken}`, {
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Tracking link not found');
      setData(json);
    } catch (e) {
      setError(e.message || 'Failed to load order. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, [token]);

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: 'Track My Shri Ram Clothings Order', url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url).catch(() => {});
      toast.success('Tracking link copied!');
    }
  };

  const handleCopy = async (text) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    toast.success('Copied!');
  };

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#f5f0e8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16 }}>
      <img src="/logo.png" alt="Shri Ram Clothings" style={{ height: 56, objectFit: 'contain', borderRadius: 10 }} />
      <div style={{ width: 36, height: 36, border: '3px solid #e6e0d8', borderTopColor: '#c9a96e', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      <p style={{ color: '#9e9a94', fontSize: 13 }}>Loading your order…</p>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error) return (
    <div style={{ minHeight: '100vh', background: '#f5f0e8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', border: '1px solid #e6e0d8', padding: 40, maxWidth: 400, textAlign: 'center' }}>
        <XCircle size={40} color="#ef4444" style={{ marginBottom: 16 }} />
        <h2 style={{ fontSize: 18, fontWeight: 700, color: '#1a1a18', marginBottom: 8 }}>Link Not Found</h2>
        <p style={{ color: '#9e9a94', fontSize: 13, marginBottom: 24 }}>{error}</p>
        <a href="https://www.shriramclothings.in" style={{ display: 'inline-block', background: '#1a1a18', color: '#faf9f7', padding: '12px 24px', fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', textDecoration: 'none' }}>
          Go to Shri Ram Clothings
        </a>
      </div>
    </div>
  );

  const { order, items = [], timeline = [] } = data;
  const isCancelled = order.status === 'cancelled' || order.status === 'refunded';
  const isDelivered = order.status === 'delivered';
  const stageIdx = isCancelled ? -1 : getStageIdx(order.status, order.shipment_status);
  const statusStyle = STATUS_COLOR[order.status] || STATUS_COLOR.pending;
  const subtotal = parseFloat(order.subtotal || 0);
  const discount = parseFloat(order.discount_amount || 0);
  const delivery = parseFloat(order.delivery_charge || 0);
  const total    = parseFloat(order.total || 0);

  return (
    <div style={{ minHeight: '100vh', background: '#f5f0e8', paddingBottom: 60 }}>
      {/* ── Header ── */}
      <div style={{ background: '#1a1a18', padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <a href="https://www.shriramclothings.in" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: '#faf9f6' }}>
          <img src="/logo.png" alt="Shri Ram Clothings" style={{ height: 36, objectFit: 'contain', borderRadius: 6 }} />
          <span style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 16, fontWeight: 700, color: '#faf9f6' }}>Shri Ram Clothings</span>
        </a>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => load(true)} disabled={refreshing}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: '1px solid #3a3a38', color: '#c9a96e', cursor: 'pointer', padding: '8px 14px', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            <RefreshCw size={13} style={{ animation: refreshing ? 'spin 0.8s linear infinite' : 'none' }} />
            Refresh
          </button>
          <button onClick={handleShare}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: '1px solid #3a3a38', color: '#c9a96e', cursor: 'pointer', padding: '8px 14px', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            <Share2 size={13} />
            Share
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px' }}>

        {/* ── Order Header Card ── */}
        <div style={{ background: '#faf9f7', border: '1px solid #e6e0d8', padding: '24px', marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <p style={{ fontSize: 10, color: '#9e9a94', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 4 }}>
                Order Reference
              </p>
              <p style={{ fontSize: 20, fontWeight: 700, color: '#1a1a18', fontFamily: 'monospace' }}>
                #{order.order_id}
              </p>
              <p style={{ fontSize: 12, color: '#9e9a94', marginTop: 4 }}>
                Placed on {fmtDateTime(order.created_at)}
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
              <span style={{ background: statusStyle.bg, color: statusStyle.color, fontSize: 11, fontWeight: 700, padding: '5px 12px', borderRadius: 100, textTransform: 'capitalize' }}>
                {order.status}
              </span>
              {order.tracking_id && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, color: '#9e9a94' }}>AWB:</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#c9a96e', fontFamily: 'monospace' }}>{order.tracking_id}</span>
                  <button onClick={() => handleCopy(order.tracking_id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9e9a94', padding: 2 }}>
                    <Copy size={12} />
                  </button>
                </div>
              )}
              {order.estimated_delivery && !isCancelled && (
                <p style={{ fontSize: 12, color: '#5a5750' }}>
                  Est. Delivery: <strong>{fmtDate(order.estimated_delivery)}</strong>
                </p>
              )}
            </div>
          </div>

          {/* Quick info row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
            {[
              { label: 'Total Amount', value: fmtMoney(total) },
              { label: 'Payment', value: PAY_LABEL[order.payment_method] || order.payment_method || 'Online' },
              { label: 'Items', value: `${items.length} item${items.length !== 1 ? 's' : ''}` },
              order.courier_name ? { label: 'Courier', value: order.courier_name } : null,
            ].filter(Boolean).map((info, i) => (
              <div key={i} style={{ padding: '10px 14px', background: '#f5f0e8', borderLeft: '3px solid #c9a96e' }}>
                <p style={{ fontSize: 10, color: '#9e9a94', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>{info.label}</p>
                <p style={{ fontSize: 14, fontWeight: 700, color: '#1a1a18' }}>{info.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Delivery Progress ── */}
        {!isCancelled && (
          <div style={{ background: '#faf9f7', border: '1px solid #e6e0d8', padding: '24px', marginBottom: 16 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: '#1a1a18', marginBottom: 24, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              Delivery Progress
            </p>
            <div style={{ position: 'relative', overflowX: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', minWidth: 480, position: 'relative' }}>
                {/* Progress line */}
                <div style={{ position: 'absolute', top: 20, left: '8%', right: '8%', height: 3, background: '#e6e0d8', zIndex: 0 }} />
                <div style={{
                  position: 'absolute', top: 20, left: '8%',
                  width: `${Math.max(0, Math.min(100, (stageIdx / (STAGES.length - 1)) * 84))}%`,
                  height: 3, background: '#c9a96e', zIndex: 1, transition: 'width 0.5s ease'
                }} />
                {STAGES.map((stage, i) => {
                  const done = i <= stageIdx;
                  const active = i === stageIdx;
                  const Icon = stage.icon;
                  return (
                    <div key={stage.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, zIndex: 2 }}>
                      <div style={{
                        width: 40, height: 40,
                        background: done ? '#c9a96e' : '#fff',
                        border: `3px solid ${done ? '#c9a96e' : '#e6e0d8'}`,
                        borderRadius: '50%',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: active ? '0 0 0 4px #c9a96e33' : 'none',
                        transition: 'all 0.3s',
                      }}>
                        <Icon size={16} color={done ? '#fff' : '#9e9a94'} />
                      </div>
                      <p style={{ fontSize: 10, fontWeight: done ? 700 : 400, color: done ? '#1a1a18' : '#9e9a94', marginTop: 8, textAlign: 'center', letterSpacing: '0.03em' }}>
                        {stage.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
            {isDelivered && order.delivered_at && (
              <p style={{ fontSize: 12, color: '#16a34a', fontWeight: 600, marginTop: 16, textAlign: 'center' }}>
                ✓ Delivered on {fmtDateTime(order.delivered_at)}
              </p>
            )}
            {order.shipped_at && !isDelivered && (
              <p style={{ fontSize: 12, color: '#3730a3', fontWeight: 600, marginTop: 16, textAlign: 'center' }}>
                Shipped on {fmtDateTime(order.shipped_at)}
              </p>
            )}
          </div>
        )}

        {/* ── Cancelled Banner ── */}
        {isCancelled && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '20px 24px', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <XCircle size={24} color="#dc2626" />
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: '#dc2626' }}>
                  {order.status === 'refunded' ? 'Order Refunded' : 'Order Cancelled'}
                </p>
                {order.cancellation_reason && (
                  <p style={{ fontSize: 12, color: '#991b1b', marginTop: 4 }}>
                    Reason: {order.cancellation_reason}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Tracking Timeline ── */}
        {timeline.length > 0 && (
          <div style={{ background: '#faf9f7', border: '1px solid #e6e0d8', padding: '24px', marginBottom: 16 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: '#1a1a18', marginBottom: 20, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              Tracking History
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {timeline.map((log, i) => (
                <div key={i} style={{ display: 'flex', gap: 16, paddingBottom: 20, position: 'relative' }}>
                  {i < timeline.length - 1 && (
                    <div style={{ position: 'absolute', left: 11, top: 24, bottom: 0, width: 2, background: '#e6e0d8' }} />
                  )}
                  <div style={{ width: 24, height: 24, background: i === 0 ? '#c9a96e' : '#f5f0e8', border: `2px solid ${i === 0 ? '#c9a96e' : '#e6e0d8'}`, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>
                    {i === 0 && <div style={{ width: 8, height: 8, background: '#fff', borderRadius: '50%' }} />}
                  </div>
                  <div style={{ flex: 1, paddingTop: 2 }}>
                    <p style={{ fontSize: 13, fontWeight: i === 0 ? 700 : 500, color: '#1a1a18', marginBottom: 2 }}>
                      {log.status}
                    </p>
                    {log.location && (
                      <p style={{ fontSize: 12, color: '#5a5750', marginBottom: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <MapPin size={11} color="#c9a96e" />{log.location}
                      </p>
                    )}
                    {log.instructions && (
                      <p style={{ fontSize: 11, color: '#9e9a94' }}>{log.instructions}</p>
                    )}
                    <p style={{ fontSize: 11, color: '#b8a898', marginTop: 4 }}>
                      {fmtDateTime(log.scanned_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Order Invoice ── */}
        <div style={{ background: '#faf9f7', border: '1px solid #e6e0d8', marginBottom: 16 }}>
          <button
            onClick={() => setShowInvoice(v => !v)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FileText size={16} color="#c9a96e" />
              <span style={{ fontSize: 12, fontWeight: 700, color: '#1a1a18', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Invoice & Order Details
              </span>
            </div>
            {showInvoice ? <ChevronUp size={16} color="#9e9a94" /> : <ChevronDown size={16} color="#9e9a94" />}
          </button>

          {showInvoice && (
            <div style={{ padding: '0 24px 24px', borderTop: '1px solid #f0ece6' }}>

              {/* Invoice header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', margin: '20px 0 16px', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <p style={{ fontSize: 20, fontWeight: 700, color: '#1a1a18', fontFamily: "'Playfair Display', Georgia, serif" }}>Shri Ram Clothings</p>
                  <p style={{ fontSize: 11, color: '#9e9a94' }}>Wear the Elegance · Style | Comfort | Confidence</p>
                  <p style={{ fontSize: 11, color: '#9e9a94' }}>Support: support@shriramclothings.in</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p style={{ fontSize: 11, color: '#9e9a94', marginBottom: 2 }}>Invoice / Order Summary</p>
                  <p style={{ fontSize: 14, fontWeight: 700, color: '#1a1a18', fontFamily: 'monospace' }}>#{order.order_id}</p>
                  <p style={{ fontSize: 11, color: '#9e9a94' }}>{fmtDate(order.created_at)}</p>
                </div>
              </div>

              <div style={{ width: '100%', height: 1, background: '#e6e0d8', marginBottom: 16 }} />

              {/* Ship to */}
              <div style={{ marginBottom: 20 }}>
                <p style={{ fontSize: 10, fontWeight: 600, color: '#9e9a94', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 8 }}>
                  Ship To
                </p>
                <p style={{ fontSize: 13, fontWeight: 700, color: '#1a1a18' }}>{order.full_name}</p>
                <p style={{ fontSize: 12, color: '#5a5750' }}>{order.address}</p>
                <p style={{ fontSize: 12, color: '#5a5750' }}>{order.city}, {order.state} — {order.pincode}</p>
                {order.landmark && <p style={{ fontSize: 12, color: '#9e9a94' }}>Landmark: {order.landmark}</p>}
                <p style={{ fontSize: 12, color: '#9e9a94', marginTop: 4 }}>
                  {order.mobile} · {order.email}
                </p>
              </div>

              {/* Items table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 20 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e6e0d8' }}>
                    {['Item', 'Size', 'Qty', 'Price', 'Total'].map(h => (
                      <th key={h} style={{ textAlign: h === 'Item' ? 'left' : 'right', padding: '8px 6px', fontSize: 10, fontWeight: 600, color: '#9e9a94', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f0ece6' }}>
                      <td style={{ padding: '10px 6px', display: 'flex', alignItems: 'center', gap: 10 }}>
                        {item.image_url && (
                          <img src={item.image_url} alt={item.title} style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }} />
                        )}
                        <span style={{ fontSize: 13, color: '#1a1a18', fontWeight: 500 }}>{item.title}</span>
                      </td>
                      <td style={{ padding: '10px 6px', fontSize: 12, color: '#5a5750', textAlign: 'right' }}>{item.size || '—'}</td>
                      <td style={{ padding: '10px 6px', fontSize: 12, color: '#5a5750', textAlign: 'right' }}>{item.quantity}</td>
                      <td style={{ padding: '10px 6px', fontSize: 12, color: '#5a5750', textAlign: 'right' }}>{fmtMoney(item.price)}</td>
                      <td style={{ padding: '10px 6px', fontSize: 13, fontWeight: 600, color: '#1a1a18', textAlign: 'right' }}>{fmtMoney(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totals */}
              <div style={{ borderTop: '1px solid #e6e0d8', paddingTop: 12 }}>
                {[
                  { label: 'Subtotal', value: fmtMoney(subtotal) },
                  discount > 0 ? { label: `Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}`, value: `-${fmtMoney(discount)}`, green: true } : null,
                  delivery > 0 ? { label: 'Delivery Charge', value: fmtMoney(delivery) } : { label: 'Delivery', value: 'FREE', green: true },
                ].filter(Boolean).map((row, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 12, color: row.green ? '#16a34a' : '#5a5750' }}>
                    <span>{row.label}</span>
                    <span style={{ fontWeight: 500 }}>{row.value}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0 0', fontSize: 15, fontWeight: 700, color: '#1a1a18', borderTop: '2px solid #e6e0d8', marginTop: 8 }}>
                  <span>Total</span>
                  <span>{fmtMoney(total)}</span>
                </div>
                <p style={{ fontSize: 12, color: '#9e9a94', marginTop: 6 }}>
                  Payment: {PAY_LABEL[order.payment_method] || order.payment_method} ·{' '}
                  <span style={{ color: order.payment_status === 'paid' ? '#16a34a' : '#9e9a94', fontWeight: 600 }}>
                    {order.payment_status === 'paid' ? 'Paid' : 'Payment Pending'}
                  </span>
                </p>
              </div>

            </div>
          )}
        </div>

        {/* ── Delivery Address Card ── */}
        <div style={{ background: '#faf9f7', border: '1px solid #e6e0d8', padding: '20px 24px', marginBottom: 16 }}>
          <p style={{ fontSize: 10, fontWeight: 600, color: '#9e9a94', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 12 }}>
            Delivery Address
          </p>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#1a1a18', marginBottom: 4 }}>{order.full_name}</p>
          <p style={{ fontSize: 13, color: '#5a5750' }}>{order.address}</p>
          <p style={{ fontSize: 13, color: '#5a5750' }}>{order.city}, {order.state} — {order.pincode}</p>
        </div>

        {/* ── Footer ── */}
        <div style={{ textAlign: 'center', paddingTop: 16 }}>
          <p style={{ fontSize: 11, color: '#8c877e', marginBottom: 8 }}>
            <strong style={{ color: '#c9a96e' }}>Shri Ram Clothings</strong> &middot; Tech &amp; Ops by Dinesh Global Enterprise Pvt. Ltd.
          </p>
          <p style={{ fontSize: 11, color: '#8c877e' }}>
            Questions?{' '}
            <a href="mailto:support@shriramclothings.in" style={{ color: '#c9a96e', textDecoration: 'none' }}>support@shriramclothings.in</a>
            {' '}·{' '}
            <a href="https://www.shriramclothings.in" style={{ color: '#c9a96e', textDecoration: 'none' }}>www.shriramclothings.in</a>
          </p>
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

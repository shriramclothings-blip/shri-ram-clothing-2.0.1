import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  MapPin, Plus, X, ShieldCheck, Lock, QrCode, Smartphone,
  CheckCircle2, Sparkles, ArrowRight, RefreshCw, AlertTriangle, Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import toast from 'react-hot-toast';
import YoupiPaymentModal from '../components/YoupiPaymentModal';

const NAVY = '#0F2142';
const MAGENTA = '#9D174D';

const UPI_APP_BADGES = [
  { name: 'Google Pay', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  { name: 'PhonePe', bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  { name: 'Paytm', bg: '#ecfeff', color: '#0e7490', border: '#a5f3fc' },
  { name: 'BHIM', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  { name: 'Amazon Pay', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  { name: 'CRED', bg: '#f8fafc', color: '#0f172a', border: '#cbd5e1' },
];

export default function Checkout() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user, employeePrivilege } = useAuth();
  const [addresses, setAddresses] = useState([]);
  const [selectedAddr, setSelectedAddr] = useState(null);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [freeDelivery, setFreeDelivery] = useState(null);
  const [paySettings, setPaySettings] = useState(null);
  const [youpiConfig, setYoupiConfig] = useState(null);
  const [loadingPay, setLoadingPay] = useState(true);
  const [youpiModal, setYoupiModal] = useState({ open: false, session: null, order: null });
  const [empDiscount, setEmpDiscount] = useState(state?.employee_discount || null);
  const [addrForm, setAddrForm] = useState({
    full_name: user?.name || '',
    mobile: user?.phone || '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    landmark: '',
    is_default: false,
  });

  const buildOrderPayload = useCallback(() => (state?.items || []).map((item) => ({
    product_id: item.product_id,
    variant_id: item.variant_id,
    title: item.title,
    size: item.size,
    color: item.selected_colour || item.color || null,
    color_hex: item.color_hex || null,
    sku: item.sku || null,
    price: item.variant_selling_price != null && Number(item.variant_selling_price) > 0
      ? Number(item.variant_selling_price)
      : ((item.discount_percent > 0 ? Math.round(item.price * (1 - item.discount_percent / 100)) : Number(item.price || 0)) + Math.round(Number(item.extra_price || 0))),
    quantity: item.quantity,
    image_url: item.image_url,
  })), [state?.items]);

  const loadPaymentConfig = useCallback(() => {
    setLoadingPay(true);
    Promise.all([
      api.get(`/homepage/settings?t=${Date.now()}`).catch(() => ({ data: {} })),
      api.get(`/youpi/public-config?t=${Date.now()}`).catch(() => ({ data: { enabled: false } })),
    ]).then(([sRes, yRes]) => {
      setPaySettings(sRes.data || {});
      setYoupiConfig(yRes.data || { enabled: false });
    }).finally(() => setLoadingPay(false));
  }, []);

  useEffect(() => {
    if (!state?.items?.length) { navigate('/cart'); return; }
    if (employeePrivilege?.eligible) {
      api.post('/v1/employee-benefits/calculate', {
        items: buildOrderPayload().map((it) => ({
          product_id: it.product_id,
          variant_id: it.variant_id,
          unit_price: it.price,
          quantity: it.quantity,
        })),
        channel: 'website',
        coupon_code: state.coupon_code || null,
      }).then((r) => {
        if (r.data?.eligible && r.data?.applied) setEmpDiscount(r.data);
        else setEmpDiscount(null);
      }).catch(() => {});
    } else {
      setEmpDiscount(null);
    }
    api.get('/users/addresses').then((r) => {
      setAddresses(r.data);
      const def = r.data.find((a) => a.is_default) || r.data[0];
      if (def) setSelectedAddr(def);
    }).catch(() => {});
    api.get('/users/free-delivery')
      .then((r) => setFreeDelivery(r.data))
      .catch(() => setFreeDelivery({ eligible: false }));
    loadPaymentConfig();
  }, [state, navigate, employeePrivilege?.eligible, buildOrderPayload, loadPaymentConfig]);

  const flagOn = (val, fallback = true) => {
    if (val === undefined || val === null || val === '') return fallback;
    return val === true || String(val).toLowerCase() === 'true';
  };

  // Shiv Novelty NX accepts ONLY online UPI payments via the YouPI-PG open-source gateway.
  const youpiEnabled = Boolean(youpiConfig?.enabled) && flagOn(paySettings?.payment_youpi_enabled, true);
  const freeThreshold = Number(paySettings?.shipping_free_threshold ?? 1599);
  const standardCost = Number(paySettings?.shipping_standard_cost ?? 99);
  const alwaysFree = flagOn(paySettings?.shipping_free_always, false);
  const minOrderAmt = Number(paySettings?.min_order_amount ?? 0);
  const onlineNote = paySettings?.checkout_online_note
    || 'Instant, secure online UPI payment via Google Pay, PhonePe, Paytm, BHIM or any UPI app. Zero gateway fee.';

  const effectiveSubtotal = empDiscount?.applied ? Number(empDiscount.product_subtotal) : Number(state?.subtotal || 0);
  const effectiveDiscount = empDiscount?.applied
    ? Number(empDiscount.discount_amount || 0)
    : Number(state?.discount || 0);

  const baseTotal = empDiscount?.applied
    ? Math.max(0, effectiveSubtotal - effectiveDiscount)
    : (Number.isFinite(state?.total)
      ? state.total
      : Number.isFinite(state?.finalTotal) ? state.finalTotal : 0);

  const isFreeDelivery = alwaysFree || freeDelivery?.eligible || baseTotal >= freeThreshold;
  const shippingCost = isFreeDelivery ? 0 : standardCost;
  const finalTotal = baseTotal + shippingCost;

  const saveAddress = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/users/addresses', addrForm);
      setAddresses((prev) => [...prev, res.data]);
      setSelectedAddr(res.data);
      setShowAddrForm(false);
      toast.success('Delivery address saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save address');
    }
  };

  const handlePayOnline = async () => {
    if (!selectedAddr) return toast.error('Please select or add a delivery address');
    if (!youpiEnabled) return toast.error('Online UPI gateway is temporarily unavailable. Please retry in a moment.');
    setPlacing(true);
    try {
      const payload = {
        items: buildOrderPayload(),
        subtotal: effectiveSubtotal,
        discount_amount: effectiveDiscount,
        total: finalTotal,
        delivery_charge: shippingCost,
        free_delivery_applied: isFreeDelivery,
        coupon_code: empDiscount?.coupon_blocked ? null : state.coupon_code,
        ...selectedAddr,
        email: user?.email || selectedAddr.email,
      };
      const res = await api.post('/youpi/website/initiate', payload);
      const { order, session } = res.data || {};
      if (!session?.sessionId) throw new Error('Invalid payment session response');

      if (session.mode === 'external' && session.externalCheckoutUrl) {
        window.location.href = session.externalCheckoutUrl;
        return;
      }
      setYoupiModal({ open: true, session, order });
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Unable to launch online UPI payment');
    } finally {
      setPlacing(false);
    }
  };

  const handleYoupiOutcome = (finalSession) => {
    const orderObj = youpiModal.order;
    const ordRef = orderObj?.order_id || finalSession?.orderRef || '';
    const ordDbId = orderObj?.id || finalSession?.orderId || '';
    const utr = finalSession?.observedUtr || finalSession?.customerUtr || '';

    if (finalSession.status === 'RECONCILED' || finalSession.status === 'SUCCESS') {
      setYoupiModal({ open: false, session: null, order: null });
      navigate(`/order-success?orderId=${encodeURIComponent(ordDbId)}&utr=${encodeURIComponent(utr)}`, {
        state: { order: { ...orderObj, payment_status: 'paid', youpi_utr: utr }, utr },
      });
    } else if (finalSession.status === 'MANUAL_REVIEW' || finalSession.status === 'OBSERVED_SUCCESS') {
      setYoupiModal({ open: false, session: null, order: null });
      navigate(`/order-success?orderId=${encodeURIComponent(ordDbId)}&utr=${encodeURIComponent(utr)}`, {
        state: { order: { ...orderObj, payment_status: 'pending_verification', youpi_utr: utr }, utr, pendingVerification: true },
      });
    } else if (finalSession.status === 'EXPIRED') {
      setYoupiModal({ open: false, session: null, order: null });
      navigate(`/order-expired?orderId=${encodeURIComponent(ordRef)}`);
    } else if (finalSession.status === 'CANCELLED') {
      setYoupiModal({ open: false, session: null, order: null });
      navigate(`/order-cancelled?orderId=${encodeURIComponent(ordRef)}`);
    } else if (finalSession.status === 'FAILED') {
      setYoupiModal({ open: false, session: null, order: null });
      navigate(`/order-failed?orderId=${encodeURIComponent(ordRef)}`, {
        state: { message: finalSession.rejectionReason || 'UPI verification timed out. If debited, share your UTR with support.', orderId: ordRef },
      });
    }
  };

  if (!state?.items?.length) return null;

  const inp = {
    width: '100%', padding: '10px 13px', fontSize: 13,
    border: '1.5px solid #cbd5e1', borderRadius: 9, outline: 'none',
    fontFamily: 'inherit', color: '#0f172a', background: '#fff', boxSizing: 'border-box',
  };

  const canPay = !placing && !loadingPay && Boolean(selectedAddr) && youpiEnabled && !(minOrderAmt > 0 && baseTotal < minOrderAmt);

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9', padding: 'clamp(18px, 3vw, 34px) 0 60px' }}>
      <div className="wrap">
        {/* Page Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
          marginBottom: 22,
        }}>
          <div>
            <h1 style={{ fontSize: 'clamp(22px, 3.2vw, 28px)', fontWeight: 900, color: NAVY, letterSpacing: '-0.02em', margin: 0 }}>
              Secure Checkout
            </h1>
            <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
              Review your delivery address &amp; pay securely online via Direct UPI
            </p>
          </div>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 99,
            padding: '7px 14px', fontSize: 12, fontWeight: 700, color: NAVY,
          }}>
            <Lock size={13} color="#16a34a" /> 100% Encrypted Online Checkout
          </div>
        </div>

        <div className="checkout-grid">
          {/* Left Column: Address + Single Online UPI Payment Card */}
          <div className="checkout-main" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Delivery Address Card */}
            <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '15px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc',
              }}>
                <p style={{ fontSize: 14, fontWeight: 800, color: NAVY, display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
                  <MapPin size={16} color={MAGENTA} /> 1. Delivery Address
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddrForm((s) => !s)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 700,
                    color: MAGENTA, background: 'none', border: 'none', cursor: 'pointer',
                  }}
                >
                  {showAddrForm ? <><X size={14} /> Cancel</> : <><Plus size={14} /> Add New Address</>}
                </button>
              </div>

              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {showAddrForm && (
                  <form onSubmit={saveAddress} style={{
                    background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 12,
                    padding: 16, marginBottom: 4,
                  }}>
                    <div className="form-grid-2">
                      {[
                        ['full_name', 'Full Name', true],
                        ['mobile', 'Mobile Number (10 digits)', true],
                        ['address', 'House No., Street, Area', true],
                        ['city', 'City', true],
                        ['state', 'State', true],
                        ['pincode', 'Pincode', true],
                        ['landmark', 'Landmark (Optional)', false],
                      ].map(([field, label, required]) => (
                        <div key={field} className={field === 'full_name' || field === 'address' || field === 'landmark' ? 'col-span-2' : ''}>
                          <input
                            required={required}
                            value={addrForm[field] || ''}
                            onChange={(e) => setAddrForm((p) => ({ ...p, [field]: e.target.value }))}
                            placeholder={label}
                            style={inp}
                          />
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                      <button type="submit" style={{
                        padding: '10px 22px', borderRadius: 9, fontSize: 13, fontWeight: 700,
                        background: NAVY, color: '#fff', border: 'none', cursor: 'pointer',
                      }}>
                        Save Address
                      </button>
                      <button type="button" onClick={() => setShowAddrForm(false)} style={{
                        padding: '10px 20px', borderRadius: 9, fontSize: 13, fontWeight: 600,
                        border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', color: '#334155',
                      }}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {addresses.map((addr) => {
                  const active = selectedAddr?.id === addr.id;
                  return (
                    <label
                      key={addr.id}
                      style={{
                        display: 'flex', gap: 12, padding: 15, borderRadius: 12,
                        border: `2px solid ${active ? NAVY : '#e2e8f0'}`,
                        cursor: 'pointer', background: active ? '#f8fafc' : '#fff',
                        transition: 'border-color 0.15s',
                      }}
                    >
                      <input
                        type="radio"
                        name="address"
                        checked={active}
                        onChange={() => setSelectedAddr(addr)}
                        style={{ marginTop: 3, accentColor: NAVY, flexShrink: 0 }}
                      />
                      <div style={{ fontSize: 13, minWidth: 0 }}>
                        <p style={{ fontWeight: 700, color: NAVY, margin: 0 }}>
                          {addr.full_name} <span style={{ color: '#64748b', fontWeight: 500 }}>· {addr.mobile}</span>
                        </p>
                        <p style={{ color: '#475569', marginTop: 3, fontSize: 12.5, lineHeight: 1.5 }}>
                          {addr.address}, {addr.city}, {addr.state} - {addr.pincode}
                        </p>
                        {addr.landmark ? <p style={{ color: '#64748b', fontSize: 12, marginTop: 2 }}>Near: {addr.landmark}</p> : null}
                        {addr.is_default ? (
                          <span style={{
                            fontSize: 10, fontWeight: 700, color: MAGENTA, background: '#fdf2f8',
                            border: '1px solid #fbcfe8', padding: '2px 8px', borderRadius: 99,
                            display: 'inline-block', marginTop: 5,
                          }}>
                            Default
                          </span>
                        ) : null}
                      </div>
                    </label>
                  );
                })}

                {!addresses.length && !showAddrForm && (
                  <div style={{ textAlign: 'center', padding: '28px 0', color: '#64748b' }}>
                    <MapPin size={30} style={{ margin: '0 auto 8px', opacity: 0.35 }} />
                    <p style={{ fontSize: 13, fontWeight: 600 }}>No saved delivery addresses yet.</p>
                    <button type="button" onClick={() => setShowAddrForm(true)} style={{
                      marginTop: 10, padding: '8px 18px', borderRadius: 8, background: NAVY, color: '#fff',
                      border: 'none', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                    }}>
                      + Add Delivery Address
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Payment Method Card — STRICTLY ONLY Direct UPI Online Payment */}
            <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8,
                padding: '15px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc',
              }}>
                <p style={{ fontSize: 14, fontWeight: 800, color: NAVY, display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
                  <QrCode size={16} color={MAGENTA} /> 2. Online Payment
                </p>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  fontSize: 11, fontWeight: 700, color: '#15803d',
                  background: '#dcfce7', border: '1px solid #bbf7d0',
                  padding: '3px 9px', borderRadius: 99,
                }}>
                  <Sparkles size={11} /> Zero Fee · Online Only
                </span>
              </div>

              <div style={{ padding: 20 }}>
                {minOrderAmt > 0 && baseTotal < minOrderAmt && (
                  <div style={{
                    background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10,
                    padding: '10px 14px', fontSize: 12.5, color: '#92400e', marginBottom: 14, fontWeight: 600,
                  }}>
                    Minimum order amount is ₹{minOrderAmt}. Add ₹{minOrderAmt - baseTotal} more to proceed.
                  </div>
                )}

                {loadingPay ? (
                  <div style={{ padding: '24px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                    Loading secure online payment gateway...
                  </div>
                ) : youpiEnabled ? (
                  <div style={{
                    border: `2px solid ${NAVY}`, borderRadius: 14, background: '#f8fafc',
                    padding: '18px 18px 16px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: 1 }}>
                        <div style={{
                          width: 42, height: 42, borderRadius: 11, background: NAVY, color: '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                        }}>
                          <QrCode size={22} />
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>
                              Direct UPI — Instant QR &amp; App Pay
                            </span>
                            <span style={{
                              fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em',
                              background: MAGENTA, color: '#fff', padding: '2px 8px', borderRadius: 99,
                            }}>
                              Selected
                            </span>
                          </div>
                          <p style={{ fontSize: 12.5, color: '#475569', marginTop: 4, lineHeight: 1.5 }}>
                            {onlineNote}
                          </p>
                        </div>
                      </div>
                      <CheckCircle2 size={22} color="#16a34a" style={{ flexShrink: 0 }} />
                    </div>

                    {/* Accepted UPI Apps */}
                    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Smartphone size={12} color={MAGENTA} /> Pay instantly using any UPI app
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                        {UPI_APP_BADGES.map((app) => (
                          <span key={app.name} style={{
                            fontSize: 11.5, fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                            background: app.bg, color: app.color, border: `1px solid ${app.border}`,
                          }}>
                            {app.name}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div style={{
                      marginTop: 12, display: 'flex', alignItems: 'center', gap: 6,
                      fontSize: 11.5, color: '#334155', fontWeight: 600,
                    }}>
                      <ShieldCheck size={14} color="#16a34a" />
                      {youpiConfig?.branding?.trustBadgeText || 'SHIV NOVELTY NX Verified Direct UPI · Bank-to-Bank Secure'}
                    </div>
                  </div>
                ) : (
                  <div style={{
                    padding: 18, borderRadius: 12, background: '#fef2f2',
                    border: '1px solid #fecaca', textAlign: 'center',
                  }}>
                    <AlertTriangle size={26} color="#dc2626" style={{ margin: '0 auto 8px' }} />
                    <p style={{ fontSize: 13.5, fontWeight: 700, color: '#991b1b', margin: 0 }}>
                      Online UPI gateway is temporarily unavailable
                    </p>
                    <p style={{ fontSize: 12, color: '#7f1d1d', marginTop: 4 }}>
                      Please refresh in a moment or contact support at +91 79846 26447.
                    </p>
                    <button type="button" onClick={loadPaymentConfig} style={{
                      marginTop: 12, padding: '8px 16px', borderRadius: 8,
                      background: NAVY, color: '#fff', border: 'none',
                      fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                    }}>
                      <RefreshCw size={13} /> Retry Connection
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Order Summary */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', padding: 20 }}>
              <p style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 16 }}>
                Order Summary ({state.items.reduce((s, x) => s + Number(x.quantity || 1), 0)} items)
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
                {state.items.map((item, i) => {
                  const unit = item.variant_selling_price != null && Number(item.variant_selling_price) > 0
                    ? Number(item.variant_selling_price)
                    : (item.discount_percent > 0 ? Math.round(item.price * (1 - item.discount_percent / 100)) : Number(item.price || 0));
                  const variantLabel = [item.selected_colour || item.color, item.size && item.size !== 'STD' ? item.size : null]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div key={i} style={{ display: 'flex', gap: 11, alignItems: 'center' }}>
                      <img
                        src={item.image_url || 'https://placehold.co/56x56/f1f5f9/64748b?text=Item'}
                        alt={item.title}
                        style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 9, flexShrink: 0, background: '#f8fafc', border: '1px solid #e2e8f0' }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{
                          fontSize: 12.5, fontWeight: 600, color: '#0f172a', margin: 0,
                          overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.35,
                        }}>
                          {item.title}
                        </p>
                        <p style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          {variantLabel ? `${variantLabel} · ` : ''}Qty: {item.quantity}
                        </p>
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: NAVY, flexShrink: 0 }}>
                        ₹{(unit * item.quantity).toLocaleString('en-IN')}
                      </div>
                    </div>
                  );
                })}
              </div>

              {employeePrivilege?.eligible && empDiscount?.applied && (
                <div style={{
                  background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 10,
                  padding: '10px 12px', marginBottom: 12, fontSize: 12, color: '#166534',
                }}>
                  <strong>Employee Discount Applied!</strong> ({empDiscount.discount_percent}% OFF · Saving ₹{effectiveDiscount.toLocaleString('en-IN')})
                </div>
              )}

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                  <span>Subtotal</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>₹{effectiveSubtotal.toLocaleString('en-IN')}</span>
                </div>

                {effectiveDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#16a34a', fontWeight: 700 }}>
                    <span>{empDiscount?.applied ? `Employee Discount (${empDiscount.discount_percent}%)` : 'Discount'}</span>
                    <span>-₹{effectiveDiscount.toLocaleString('en-IN')}</span>
                  </div>
                )}

                {(freeDelivery?.eligible || alwaysFree) && (
                  <div style={{
                    background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 9,
                    padding: '8px 12px', fontSize: 12, color: '#166534',
                    display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600,
                  }}>
                    <Truck size={14} /> Free Delivery Applied!
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                  <span>Delivery</span>
                  <span style={{ fontWeight: 700, color: isFreeDelivery ? '#16a34a' : '#0f172a' }}>
                    {isFreeDelivery ? 'FREE' : `₹${standardCost}`}
                  </span>
                </div>

                {!isFreeDelivery && !alwaysFree && baseTotal < freeThreshold && (
                  <p style={{ fontSize: 11.5, color: '#64748b', margin: 0 }}>
                    Add ₹{(freeThreshold - baseTotal).toLocaleString('en-IN')} more for free delivery
                  </p>
                )}

                <div style={{
                  display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 17,
                  color: NAVY, borderTop: '1.5px solid #e2e8f0', paddingTop: 12, marginTop: 4,
                }}>
                  <span>Total Payable</span>
                  <span>₹{finalTotal.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePayOnline}
              disabled={!canPay}
              style={{
                width: '100%', padding: '15px 18px', borderRadius: 12, border: 'none',
                background: canPay ? MAGENTA : '#94a3b8', color: '#ffffff',
                fontSize: 15, fontWeight: 800, cursor: canPay ? 'pointer' : 'not-allowed',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                boxShadow: canPay ? '0 8px 22px rgba(157,23,77,0.3)' : 'none',
                transition: 'transform 0.12s, background 0.15s',
              }}
            >
              {placing ? (
                'Opening Secure UPI Gateway...'
              ) : (
                <>
                  <Lock size={16} /> Pay ₹{finalTotal.toLocaleString('en-IN')} Securely via UPI <ArrowRight size={16} />
                </>
              )}
            </button>

            <div style={{
              background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10,
              padding: '10px 14px', fontSize: 11.5, color: '#475569', textAlign: 'center', lineHeight: 1.55,
            }}>
              <ShieldCheck size={13} color="#16a34a" style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              {youpiConfig?.branding?.footerGuarantee || '100% Secure Online UPI Payment · Zero Gateway Fee'}
              <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 3 }}>
                Direct bank-to-bank transfer · Powered by our open-source UPI gateway
              </div>
            </div>
          </div>
        </div>
      </div>

      <YoupiPaymentModal
        open={youpiModal.open}
        sessionId={youpiModal.session?.sessionId}
        initialSession={youpiModal.session}
        onOutcome={handleYoupiOutcome}
        onClose={() => setYoupiModal({ open: false, session: null, order: null })}
      />
    </div>
  );
}

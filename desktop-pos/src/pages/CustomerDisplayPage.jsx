import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingBag,
  Sparkles,
  QrCode,
  CheckCircle2,
  Plus,
  Minus,
  Trash2,
  Search,
  Banknote,
  CreditCard,
  Smartphone,
  Split,
  Bell,
  Clock,
  ShieldCheck,
  X,
  Tag,
  Copy,
  Check,
  Delete,
  ArrowRight,
  Lock,
} from 'lucide-react';
import {
  getLastCfdState,
  subscribeCfdState,
  sendCfdCustomerAction,
  playCfdChime,
} from '../services/cfdBridge';
import { resolveImageUrl } from '../services/api';

const GOLD = '#c9a96e';
const DARK = '#151513';
const PANEL = '#1d1d1a';
const CREAM = '#faf9f6';
const BORDER = 'rgba(201,169,110,0.28)';
const MUTED = '#a69f92';

function inr(n) {
  const num = Number(n || 0);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: num % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

function maskPhone(phone = '') {
  const s = String(phone || '').replace(/\D/g, '');
  if (s.length < 6) return phone || '';
  return `${s.slice(0, 2)}••••${s.slice(-4)}`;
}

function fmtTimer(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function CustomerDisplayPage() {
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState('auto'); // 'auto' | 'bag' | 'catalogue' | 'pay'
  const [clock, setClock] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [searchQ, setSearchQ] = useState('');
  const [variantModal, setVariantModal] = useState(null);
  const [pickedColor, setPickedColor] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [showUtrPad, setShowUtrPad] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [qrCountdown, setQrCountdown] = useState(0);
  const [promoIdx, setPromoIdx] = useState(0);
  const [helpSent, setHelpSent] = useState(false);
  const [thankYouLeft, setThankYouLeft] = useState(12);
  const prevPaidRef = useRef(false);

  // Initial load + live subscription + request latest snapshot from cashier
  useEffect(() => {
    let alive = true;
    (async () => {
      const last = await getLastCfdState();
      if (alive && last) setState(last);
    })();
    const unsub = subscribeCfdState((next) => {
      if (!alive) return;
      setState(next);
      if (next?.youpiSession?.timeRemainingSeconds != null) {
        setQrCountdown(Number(next.youpiSession.timeRemainingSeconds || 0));
      }
      if (next?.forcedMode && next.forcedMode !== 'auto') {
        setActiveTab(next.forcedMode);
      }
      const isPaid = Boolean(next?.completedSale || ['RECONCILED', 'SUCCESS'].includes(next?.youpiSession?.status));
      if (isPaid && !prevPaidRef.current) {
        if (next?.soundEnabled !== false) playCfdChime('success');
        setThankYouLeft(12);
      }
      prevPaidRef.current = isPaid;
    });
    sendCfdCustomerAction({ type: 'REQUEST_STATE' });
    return () => { alive = false; unsub(); };
  }, []);

  // Clock + Promo ticker + QR countdown + Thank-You auto-reset
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
    };
    tick();
    const ct = setInterval(tick, 10000);
    const pt = setInterval(() => setPromoIdx((i) => i + 1), 5000);
    const qt = setInterval(() => setQrCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => { clearInterval(ct); clearInterval(pt); clearInterval(qt); };
  }, []);

  const isCompleted = Boolean(state?.completedSale);
  useEffect(() => {
    if (!isCompleted) return;
    const t = setInterval(() => {
      setThankYouLeft((prev) => {
        if (prev <= 1) {
          sendCfdCustomerAction({ type: 'RESET_THANK_YOU' });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [isCompleted]);

  const cart = Array.isArray(state?.cart) ? state.cart : [];
  const products = Array.isArray(state?.products) ? state.products : [];
  const totals = state?.totals || { rawSubtotal: 0, totalDiscount: 0, gstIncluded: 0, netPayable: 0 };
  const customer = state?.customer || { name: 'Valued Customer', is_walkin: true };
  const branding = state?.branding || {};
  const storeName = branding.storeName || 'Shri Ram Clothings';
  const counterLabel = branding.counterLabel || 'Flagship Billing Counter';
  const touchEnabled = state?.touchEnabled !== false;
  const youpi = state?.youpiSession || null;
  const standQr = state?.standQr || null;
  const paymentMethod = state?.paymentMethod || 'cash';
  const splitPayments = Array.isArray(state?.splitPayments) ? state.splitPayments : [];

  const promos = useMemo(() => {
    const list = [];
    if (state?.promoMessage) list.push(state.promoMessage);
    list.push(
      'Direct UPI Payments — Instant & 0% Convenience Fee',
      'Shop Online Anytime at shriramclothings.in',
      'Tap "Browse Catalogue" to Add Pieces Directly to Your Bag',
      'Ask Our Stylist for Instant Alterations & Exchange Policy'
    );
    return list;
  }, [state?.promoMessage]);

  const categories = useMemo(() => {
    const s = new Set(['All']);
    products.forEach((p) => { if (p.category_name || p.category) s.add(p.category_name || p.category); });
    return Array.from(s).slice(0, 12);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return products.filter((p) => {
      const cat = p.category_name || p.category || '';
      if (catFilter !== 'All' && cat !== catFilter) return false;
      if (!q) return true;
      return String(p.title || p.name || '').toLowerCase().includes(q)
        || String(p.sku || p.product_code || '').toLowerCase().includes(q)
        || cat.toLowerCase().includes(q);
    }).slice(0, 48);
  }, [products, catFilter, searchQ]);

  const effectiveView = useMemo(() => {
    if (isCompleted) return 'thank_you';
    if (state?.forcedMode === 'stand_qr' && standQr) return 'stand_qr';
    if (state?.forcedMode === 'upi_qr' && youpi) return 'pay';
    if (activeTab === 'catalogue') return 'catalogue';
    if (activeTab === 'pay') return 'pay';
    if (activeTab === 'bag') return cart.length ? 'bag' : 'welcome';
    if (youpi && ['ACTIVE', 'PROCESSING', 'QUEUED', 'MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(youpi.status)) return 'pay';
    if (cart.length > 0) return 'bag';
    return 'welcome';
  }, [isCompleted, state?.forcedMode, standQr, youpi, activeTab, cart.length]);

  const handleOpenProduct = (p) => {
    if (!touchEnabled) return;
    const vars = Array.isArray(p.variants) ? p.variants : [];
    const firstColor = vars.find((v) => v.color && Number(v.stock || 0) > 0)?.color || vars[0]?.color || '';
    setPickedColor(firstColor);
    setVariantModal(p);
  };

  const handleAddVariant = (product, variant) => {
    if (!touchEnabled) return;
    playCfdChime('tap');
    sendCfdCustomerAction({ type: 'ADD_TO_CART', productId: product.id, variantId: variant?.id || null });
    setVariantModal(null);
    setActiveTab('bag');
  };

  const handleCallStaff = () => {
    playCfdChime('alert');
    sendCfdCustomerAction({ type: 'CALL_STAFF', customerName: customer?.name || 'Customer' });
    setHelpSent(true);
    setTimeout(() => setHelpSent(false), 5000);
  };

  const handleSelectPayment = (method) => {
    playCfdChime('tap');
    sendCfdCustomerAction({ type: 'SELECT_PAYMENT', method });
    if (method === 'upi') setActiveTab('pay');
  };

  const handleSubmitUtr = () => {
    const clean = utrInput.trim();
    if (clean.length < 6) return;
    sendCfdCustomerAction({ type: 'SUBMIT_UTR', sessionId: youpi?.sessionId, utr: clean });
    setShowUtrPad(false);
    setUtrInput('');
  };

  const copyVpa = (vpa) => {
    navigator.clipboard?.writeText(String(vpa || '')).then(() => {
      setCopiedVpa(true);
      setTimeout(() => setCopiedVpa(false), 1800);
    }).catch(() => {});
  };

  const totalItems = cart.reduce((s, it) => s + Number(it.qty || it.quantity || 1), 0);

  return (
    <div style={{
      width: '100vw', height: '100vh', overflow: 'hidden',
      background: `radial-gradient(circle at top right, #26241d 0%, ${DARK} 52%, #0e0e0c 100%)`,
      color: CREAM, fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      display: 'flex', flexDirection: 'column', userSelect: 'none',
    }}>
      {/* ── TOP BRAND & NAVIGATION BAR ── */}
      <header style={{
        height: 74, flexShrink: 0, padding: '0 24px',
        background: 'rgba(18,18,16,0.92)', borderBottom: `1.5px solid ${BORDER}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, border: `1.5px solid ${GOLD}`,
            background: '#22211c', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 22, fontWeight: 700, color: GOLD,
          }}>SR</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 23, fontWeight: 700, letterSpacing: '0.09em', lineHeight: 1.05, color: CREAM }}>
              {storeName.toUpperCase()}
            </div>
            <div style={{ fontSize: 10.5, letterSpacing: '0.18em', color: GOLD, textTransform: 'uppercase', marginTop: 2 }}>
              {counterLabel} · {clock}
            </div>
          </div>
        </div>

        {/* Center Touch Navigation Pills */}
        {effectiveView !== 'thank_you' && (
          <div style={{ display: 'flex', gap: 8, background: 'rgba(255,255,255,0.05)', padding: 5, borderRadius: 14, border: `1px solid ${BORDER}` }}>
            {[
              { id: 'bag', label: `Your Bag (${totalItems})`, Icon: ShoppingBag },
              { id: 'catalogue', label: 'Browse Catalogue', Icon: Sparkles },
              { id: 'pay', label: 'Pay Now', Icon: QrCode },
            ].map(({ id, label, Icon }) => {
              const active = (id === 'bag' && (effectiveView === 'bag' || effectiveView === 'welcome'))
                || (id === 'catalogue' && effectiveView === 'catalogue')
                || (id === 'pay' && (effectiveView === 'pay' || effectiveView === 'stand_qr'));
              return (
                <button key={id} type="button" onClick={() => setActiveTab(id)}
                  style={{
                    height: 44, padding: '0 18px', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: active ? GOLD : 'transparent',
                    color: active ? DARK : CREAM,
                    fontSize: 13.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8,
                    transition: 'all 0.15s',
                  }}>
                  <Icon size={16} /> {label}
                </button>
              );
            })}
          </div>
        )}

        {/* Call Staff Touch Button */}
        <button type="button" onClick={handleCallStaff}
          style={{
            height: 44, padding: '0 16px', borderRadius: 12,
            border: `1px solid ${helpSent ? '#16a34a' : BORDER}`,
            background: helpSent ? '#16a34a' : 'rgba(201,169,110,0.12)',
            color: CREAM, fontSize: 13, fontWeight: 700, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: 7,
          }}>
          <Bell size={15} color={helpSent ? '#fff' : GOLD} />
          {helpSent ? 'Staff Notified!' : 'Call Staff'}
        </button>
      </header>

      {/* ── MAIN CONTENT AREA ── */}
      <main style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {/* 1. THANK YOU / PAYMENT COLLECTED */}
        {effectiveView === 'thank_you' && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
            <div style={{
              maxWidth: 640, width: '100%', textAlign: 'center',
              background: PANEL, border: `2px solid ${GOLD}`, borderRadius: 28, padding: '44px 40px',
              boxShadow: '0 30px 90px rgba(0,0,0,0.55)',
            }}>
              <div style={{
                width: 88, height: 88, borderRadius: '50%', background: 'rgba(22,163,74,0.18)',
                border: '2px solid #22c55e', display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 20px',
              }}>
                <CheckCircle2 size={48} color="#22c55e" />
              </div>
              <div style={{ fontSize: 12, letterSpacing: '0.25em', color: GOLD, textTransform: 'uppercase', fontWeight: 700 }}>Payment Collected Successfully</div>
              <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 48, fontWeight: 700, margin: '8px 0', color: CREAM }}>
                Thank You{!customer.is_walkin && customer.name ? `, ${customer.name.split(' ')[0]}` : ''}!
              </h1>
              <p style={{ fontSize: 15, color: MUTED, marginBottom: 24 }}>We appreciate your visit to {storeName}. Please collect your garments & receipt.</p>

              <div style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${BORDER}`, borderRadius: 16, padding: '18px 24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, textAlign: 'left', marginBottom: 22 }}>
                <div>
                  <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Amount Paid</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: GOLD }}>{inr(state?.completedSale?.total ?? totals.netPayable)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Payment Method</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: CREAM, textTransform: 'uppercase', marginTop: 4 }}>{state?.completedSale?.payment_method || paymentMethod}</div>
                </div>
                {state?.completedSale?.bill_no && (
                  <div>
                    <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Bill Number</div>
                    <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'monospace' }}>{state.completedSale.bill_no}</div>
                  </div>
                )}
                {(state?.completedSale?.utr || youpi?.observedUtr) && (
                  <div>
                    <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>UPI UTR Ref</div>
                    <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'monospace', color: '#4ade80' }}>{state?.completedSale?.utr || youpi?.observedUtr}</div>
                  </div>
                )}
              </div>

              {Number(totals.totalDiscount || 0) > 0 && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(22,163,74,0.16)', color: '#4ade80', padding: '8px 18px', borderRadius: 99, fontSize: 14, fontWeight: 700, marginBottom: 18 }}>
                  <Tag size={15} /> You saved {inr(totals.totalDiscount)} today!
                </div>
              )}

              <div style={{ fontSize: 12.5, color: MUTED }}>Digital bill sent via WhatsApp / Email if provided · Returning to home in {thankYouLeft}s</div>
            </div>
          </div>
        )}

        {/* 2. WELCOME / OFFERS SHOWCASE */}
        {effectiveView === 'welcome' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 28, padding: '28px 32px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: GOLD, fontSize: 12.5, letterSpacing: '0.24em', textTransform: 'uppercase', fontWeight: 700 }}>
                <Sparkles size={15} /> Welcome to {storeName}
              </div>
              <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 58, fontWeight: 700, lineHeight: 1.04, color: CREAM }}>
                Timeless Elegance,<br /><span style={{ color: GOLD }}>Tailored for You.</span>
              </h1>
              <p style={{ fontSize: 17, color: MUTED, maxWidth: 520, lineHeight: 1.55 }}>
                Your items, exclusive offers, and instant 0% fee UPI QR checkout will appear right here. You can also tap below to browse our collection directly!
              </p>

              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 6 }}>
                <button type="button" onClick={() => setActiveTab('catalogue')}
                  style={{
                    height: 58, padding: '0 28px', borderRadius: 14, border: 'none', cursor: 'pointer',
                    background: GOLD, color: DARK, fontSize: 16, fontWeight: 800,
                    display: 'inline-flex', alignItems: 'center', gap: 10,
                  }}>
                  <Sparkles size={19} /> Browse Catalogue & Shop <ArrowRight size={18} />
                </button>
                {standQr && (
                  <button type="button" onClick={() => setActiveTab('pay')}
                    style={{
                      height: 58, padding: '0 22px', borderRadius: 14, cursor: 'pointer',
                      border: `1.5px solid ${GOLD}`, background: 'rgba(201,169,110,0.1)',
                      color: CREAM, fontSize: 15, fontWeight: 700,
                      display: 'inline-flex', alignItems: 'center', gap: 8,
                    }}>
                    <QrCode size={18} color={GOLD} /> Show Counter UPI QR
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
                {['0% Fee Direct UPI', 'Instant Digital Bill', 'Easy In-Store Exchange'].map((t) => (
                  <div key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: CREAM, background: 'rgba(255,255,255,0.05)', border: `1px solid ${BORDER}`, padding: '8px 14px', borderRadius: 99 }}>
                    <ShieldCheck size={14} color={GOLD} /> {t}
                  </div>
                ))}
              </div>
            </div>

            {/* Right Featured Preview Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignContent: 'center' }}>
              {products.slice(0, 4).map((p) => {
                const img = p.images?.[0] ? resolveImageUrl(p.images[0]) : '';
                const price = p.selling_price ?? p.discount_price ?? p.price ?? p.mrp ?? 0;
                return (
                  <div key={p.id} onClick={() => { setActiveTab('catalogue'); handleOpenProduct(p); }}
                    style={{ background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 16, overflow: 'hidden', cursor: 'pointer' }}>
                    <div style={{ height: 165, background: '#262520', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <ShoppingBag size={30} color={GOLD} opacity={0.4} />}
                    </div>
                    <div style={{ padding: '10px 12px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: CREAM, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title || p.name}</div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: GOLD, marginTop: 2 }}>{inr(price)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. ACTIVE BILLING BAG */}
        {effectiveView === 'bag' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.35fr 0.65fr', gap: 22, padding: '22px 26px', overflow: 'hidden' }}>
            {/* Scrollable Cart Items */}
            <div style={{ background: PANEL, borderRadius: 20, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '16px 22px', borderBottom: `1px solid ${BORDER}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: CREAM }}>Your Shopping Bag</div>
                  <div style={{ fontSize: 12.5, color: MUTED, marginTop: 2 }}>
                    {totalItems} item{totalItems !== 1 ? 's' : ''}
                    {!customer.is_walkin && customer.name ? ` · ${customer.name}` : ''}
                    {customer.phone ? ` (${maskPhone(customer.phone)})` : ''}
                  </div>
                </div>
                {touchEnabled ? (
                  <button type="button" onClick={() => setActiveTab('catalogue')}
                    style={{ height: 40, padding: '0 14px', borderRadius: 10, border: `1px solid ${GOLD}`, background: 'transparent', color: GOLD, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                    + Add More Items
                  </button>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: MUTED }}><Lock size={12} /> Managed by Cashier</span>
                )}
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {cart.map((item, idx) => {
                  const img = item.image_url ? resolveImageUrl(item.image_url) : '';
                  const qty = Number(item.qty || item.quantity || 1);
                  const lineGross = Number(item.unit_price || 0) * qty;
                  const lineDisc = Number(item.discount || 0);
                  return (
                    <div key={`${item.product_id}_${item.variant_id || idx}`} style={{
                      display: 'flex', alignItems: 'center', gap: 14, padding: 12,
                      background: 'rgba(255,255,255,0.035)', borderRadius: 14, border: `1px solid rgba(255,255,255,0.07)`,
                    }}>
                      <div style={{ width: 64, height: 74, borderRadius: 10, overflow: 'hidden', background: '#262520', flexShrink: 0 }}>
                        {img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: CREAM, lineHeight: 1.25 }}>{item.title}</div>
                        <div style={{ fontSize: 12.5, color: MUTED, marginTop: 3 }}>
                          {[item.color, item.size].filter(Boolean).join(' · ')} · {inr(item.unit_price)} each
                        </div>
                        {lineDisc > 0 && <div style={{ fontSize: 11.5, color: '#4ade80', fontWeight: 700, marginTop: 2 }}>Discount: -{inr(lineDisc)}</div>}
                      </div>
                      {touchEnabled ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button type="button" onClick={() => sendCfdCustomerAction({ type: 'UPDATE_QTY', key: item.cart_key || item.variant_id || item.product_id, delta: -1 })}
                            style={{ width: 38, height: 38, borderRadius: 10, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Minus size={16} /></button>
                          <span style={{ width: 28, textAlign: 'center', fontSize: 16, fontWeight: 800 }}>{qty}</span>
                          <button type="button" onClick={() => sendCfdCustomerAction({ type: 'UPDATE_QTY', key: item.cart_key || item.variant_id || item.product_id, delta: 1 })}
                            style={{ width: 38, height: 38, borderRadius: 10, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Plus size={16} /></button>
                          <button type="button" onClick={() => sendCfdCustomerAction({ type: 'REMOVE_ITEM', key: item.cart_key || item.variant_id || item.product_id })}
                            style={{ width: 36, height: 38, borderRadius: 10, border: 'none', background: 'rgba(220,38,38,0.18)', color: '#f87171', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', marginLeft: 4 }}><Trash2 size={15} /></button>
                        </div>
                      ) : (
                        <div style={{ fontSize: 15, fontWeight: 700, color: MUTED }}>×{qty}</div>
                      )}
                      <div style={{ width: 96, textAlign: 'right', fontSize: 18, fontWeight: 800, color: GOLD }}>{inr(Math.max(0, lineGross - lineDisc))}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Bill Summary & Touch Payment Picker */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ background: PANEL, borderRadius: 20, border: `1.5px solid ${GOLD}`, padding: 22 }}>
                {state?.employeeDiscount?.applied && (
                  <div style={{ background: 'rgba(22,163,74,0.16)', border: '1px solid #22c55e', borderRadius: 11, padding: '10px 12px', marginBottom: 14, fontSize: 12.5, color: '#4ade80', fontWeight: 700 }}>
                    ★ Employee Privilege ({state.employeeDiscount.discount_percent}% OFF) Applied!
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, color: MUTED, marginBottom: 8 }}>
                  <span>Subtotal</span><span style={{ color: CREAM, fontWeight: 600 }}>{inr(totals.rawSubtotal)}</span>
                </div>
                {Number(totals.totalDiscount) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, color: '#4ade80', fontWeight: 700, marginBottom: 8 }}>
                    <span>Savings & Discount</span><span>-{inr(totals.totalDiscount)}</span>
                  </div>
                )}
                <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 14, marginTop: 10 }}>
                  <div style={{ fontSize: 12, letterSpacing: '0.16em', color: GOLD, textTransform: 'uppercase', fontWeight: 700 }}>Total Payable</div>
                  <div style={{ fontSize: 44, fontWeight: 900, color: CREAM, lineHeight: 1.1, marginTop: 4 }}>{inr(totals.netPayable)}</div>
                </div>
              </div>

              {/* Choose Payment Method */}
              <div style={{ background: PANEL, borderRadius: 20, border: `1px solid ${BORDER}`, padding: 18, flex: 1 }}>
                <div style={{ fontSize: 12, letterSpacing: '0.14em', color: GOLD, textTransform: 'uppercase', fontWeight: 700, marginBottom: 12 }}>Choose How to Pay</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {[
                    { id: 'upi', label: 'UPI QR (0% Fee)', Icon: Smartphone },
                    { id: 'cash', label: 'Cash at Counter', Icon: Banknote },
                    { id: 'card', label: 'Card / Tap', Icon: CreditCard },
                    { id: 'split', label: 'Split Payment', Icon: Split },
                  ].map(({ id, label, Icon }) => {
                    const sel = paymentMethod === id;
                    return (
                      <button key={id} type="button" onClick={() => handleSelectPayment(id)}
                        style={{
                          height: 70, borderRadius: 14, cursor: 'pointer',
                          border: `2px solid ${sel ? GOLD : BORDER}`,
                          background: sel ? 'rgba(201,169,110,0.18)' : 'rgba(255,255,255,0.03)',
                          color: CREAM, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6,
                          fontSize: 13.5, fontWeight: 700,
                        }}>
                        <Icon size={20} color={sel ? GOLD : CREAM} />
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. TOUCH-SCREEN PRODUCT CATALOGUE */}
        {effectiveView === 'catalogue' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '18px 24px', gap: 14 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', width: 290 }}>
                <Search size={17} color={GOLD} style={{ position: 'absolute', left: 13, top: 14 }} />
                <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search shirts, kurtas, denim..."
                  style={{ width: '100%', height: 46, paddingLeft: 40, paddingRight: 14, borderRadius: 12, border: `1px solid ${BORDER}`, background: PANEL, color: CREAM, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', flex: 1, paddingBottom: 2 }}>
                {categories.map((c) => (
                  <button key={c} type="button" onClick={() => setCatFilter(c)}
                    style={{
                      height: 44, padding: '0 16px', borderRadius: 99, cursor: 'pointer', whiteSpace: 'nowrap',
                      border: `1px solid ${catFilter === c ? GOLD : BORDER}`,
                      background: catFilter === c ? GOLD : PANEL,
                      color: catFilter === c ? DARK : CREAM,
                      fontSize: 13, fontWeight: 700,
                    }}>
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14, paddingBottom: 14 }}>
              {filteredProducts.map((p) => {
                const img = p.images?.[0] ? resolveImageUrl(p.images[0]) : '';
                const price = Number(p.selling_price ?? p.discount_price ?? p.price ?? p.mrp ?? 0);
                const mrp = Number(p.mrp || 0);
                const hasDisc = mrp > price;
                const totalStock = Array.isArray(p.variants) && p.variants.length
                  ? p.variants.reduce((s, v) => s + Number(v.stock || 0), 0)
                  : Number(p.stock || 1);
                return (
                  <div key={p.id} onClick={() => totalStock > 0 && handleOpenProduct(p)}
                    style={{
                      background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 16, overflow: 'hidden',
                      display: 'flex', flexDirection: 'column', cursor: totalStock > 0 && touchEnabled ? 'pointer' : 'default',
                      opacity: totalStock > 0 ? 1 : 0.45,
                    }}>
                    <div style={{ height: 185, background: '#262520', position: 'relative', overflow: 'hidden' }}>
                      {img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
                      {hasDisc && (
                        <span style={{ position: 'absolute', top: 10, left: 10, background: '#b93829', color: '#fff', padding: '3px 8px', borderRadius: 99, fontSize: 11, fontWeight: 800 }}>
                          {Math.round((1 - price / mrp) * 100)}% OFF
                        </span>
                      )}
                    </div>
                    <div style={{ padding: 12, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: CREAM, lineHeight: 1.25 }}>{p.title || p.name}</div>
                        <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>{p.category_name || p.category || 'Collection'}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div>
                          <span style={{ fontSize: 18, fontWeight: 800, color: GOLD }}>{inr(price)}</span>
                          {hasDisc && <span style={{ fontSize: 12, color: MUTED, textDecoration: 'line-through', marginLeft: 6 }}>{inr(mrp)}</span>}
                        </div>
                        {touchEnabled && totalStock > 0 && (
                          <div style={{ width: 38, height: 38, borderRadius: 10, background: GOLD, color: DARK, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Plus size={20} strokeWidth={2.5} />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 5. FULL YouPI-PG DYNAMIC QR & SPLIT PAYMENT SCREEN */}
        {(effectiveView === 'pay' || effectiveView === 'stand_qr') && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 26, padding: '22px 30px', alignItems: 'center', overflow: 'hidden' }}>
            {/* HUGE Scannable Vector QR Card */}
            <div style={{
              background: CREAM, color: DARK, borderRadius: 26, border: `3px solid ${GOLD}`,
              padding: '24px 28px', textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,0.45)',
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#8c6d46' }}>
                {youpi ? 'YouPI-PG Direct Bank Transfer · 0% Fee' : 'Official Counter UPI Stand'}
              </div>
              <div style={{ fontSize: 38, fontWeight: 900, color: DARK, margin: '4px 0' }}>
                {youpi ? inr(youpi.amount) : (totals.netPayable > 0 ? inr(totals.netPayable) : 'Any Amount')}
              </div>

              {(youpi?.qrSvg || standQr?.qrSvg) ? (
                <div style={{ width: 280, height: 280, margin: '10px auto', padding: 10, background: '#fff', borderRadius: 16, border: '2px solid #e6e0d8' }}
                  dangerouslySetInnerHTML={{ __html: (youpi?.qrSvg || standQr?.qrSvg).replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }} />
              ) : (
                <div style={{ width: 260, height: 260, margin: '12px auto', background: '#f5f0e8', borderRadius: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#8c877e' }}>
                  <QrCode size={48} color={GOLD} />
                  <span style={{ fontSize: 14, fontWeight: 600 }}>Ask Cashier to Generate Live QR</span>
                </div>
              )}

              {(youpi?.payeeVpa || standQr?.payeeVpa) && (
                <button type="button" onClick={() => copyVpa(youpi?.payeeVpa || standQr?.payeeVpa)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: '#f2ede6', border: '1px solid #d4c4b0', padding: '7px 14px', borderRadius: 99, fontSize: 13.5, fontWeight: 700, color: DARK, cursor: 'pointer', marginTop: 4 }}>
                  {copiedVpa ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
                  {youpi?.payeeVpa || standQr?.payeeVpa}
                </button>
              )}
              <div style={{ fontSize: 11.5, color: '#5a5750', fontWeight: 700, marginTop: 10, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                GPay · PhonePe · Paytm · BHIM · Amazon Pay · CRED
              </div>
            </div>

            {/* Right Live Status, Split Payment & Touch UTR Pad */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {youpi && (
                <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${BORDER}`, padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: GOLD, letterSpacing: '0.14em', textTransform: 'uppercase' }}>Live Auto-Detection</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(22,163,74,0.18)', color: '#4ade80', padding: '5px 12px', borderRadius: 99, fontSize: 12, fontWeight: 700 }}>
                      <Clock size={13} /> {fmtTimer(qrCountdown)}
                    </span>
                  </div>
                  <div style={{ fontSize: 14, color: CREAM, fontWeight: 600 }}>
                    Ref: <span style={{ fontFamily: 'monospace', color: GOLD }}>{youpi.orderRef}</span> · Status: <strong>{youpi.status}</strong>
                  </div>
                  <p style={{ fontSize: 12.5, color: MUTED, marginTop: 6, lineHeight: 1.5 }}>
                    Scan & pay — our system automatically detects bank credit alerts. Or tap below if you have already paid.
                  </p>
                  <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                    <button type="button" onClick={() => sendCfdCustomerAction({ type: 'PAYMENT_DONE', sessionId: youpi.sessionId })}
                      style={{ flex: 1, height: 48, borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
                      ✓ I Have Paid
                    </button>
                    <button type="button" onClick={() => setShowUtrPad((s) => !s)}
                      style={{ flex: 1, height: 48, borderRadius: 12, border: `1.5px solid ${GOLD}`, background: 'transparent', color: CREAM, fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
                      Enter 12-Digit UTR
                    </button>
                  </div>
                </div>
              )}

              {showUtrPad && youpi && (
                <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${GOLD}`, padding: 16 }}>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                    <div style={{ flex: 1, height: 46, borderRadius: 10, background: '#11110f', border: `1px solid ${BORDER}`, padding: '0 14px', display: 'flex', alignItems: 'center', fontFamily: 'monospace', fontSize: 20, letterSpacing: '0.14em', color: GOLD }}>
                      {utrInput || '000000000000'}
                    </div>
                    <button type="button" onClick={() => setUtrInput((u) => u.slice(0, -1))}
                      style={{ width: 52, height: 46, borderRadius: 10, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Delete size={18} /></button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 7 }}>
                    {['1','2','3','4','5','6','7','8','9','0'].map((d) => (
                      <button key={d} type="button" onClick={() => setUtrInput((u) => (u.length < 18 ? u + d : u))}
                        style={{ height: 44, borderRadius: 9, border: `1px solid ${BORDER}`, background: '#262520', color: CREAM, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>{d}</button>
                    ))}
                    <button type="button" onClick={handleSubmitUtr}
                      style={{ gridColumn: 'span 2', height: 44, borderRadius: 9, border: 'none', background: '#16a34a', color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer' }}>Submit UTR</button>
                  </div>
                </div>
              )}

              {/* Split Payment Breakdown */}
              {paymentMethod === 'split' && splitPayments.length > 0 && (
                <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${BORDER}`, padding: 18 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: GOLD, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 10 }}>Split Payment Breakdown</div>
                  {splitPayments.map((sp, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: 14.5 }}>
                      <span style={{ textTransform: 'uppercase', color: MUTED }}>{sp.method}</span>
                      <span style={{ fontWeight: 800, color: CREAM }}>{inr(sp.amount || 0)}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Switch payment method */}
              <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${BORDER}`, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 10 }}>Other Ways to Pay</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {[
                    { id: 'cash', label: 'Cash', Icon: Banknote },
                    { id: 'card', label: 'Card', Icon: CreditCard },
                    { id: 'split', label: 'Split', Icon: Split },
                  ].map(({ id, label, Icon }) => (
                    <button key={id} type="button" onClick={() => handleSelectPayment(id)}
                      style={{ height: 48, borderRadius: 11, border: `1px solid ${paymentMethod === id ? GOLD : BORDER}`, background: paymentMethod === id ? 'rgba(201,169,110,0.18)' : 'rgba(255,255,255,0.03)', color: CREAM, fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Icon size={16} color={GOLD} /> {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ── BOTTOM PROMO TICKER ── */}
      <footer style={{
        height: 44, flexShrink: 0, padding: '0 24px',
        background: '#11110f', borderTop: `1px solid ${BORDER}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13,
      }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: GOLD, fontWeight: 600 }}>
          <Tag size={14} /> {promos[promoIdx % promos.length]}
        </div>
        <div style={{ fontSize: 11.5, color: MUTED, letterSpacing: '0.08em' }}>
          shriramclothings.in · 100% Authentic Apparel
        </div>
      </footer>

      {/* ── TOUCH VARIANT PICKER MODAL ── */}
      {variantModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 560, background: PANEL, border: `2px solid ${GOLD}`, borderRadius: 22, overflow: 'hidden' }}>
            <div style={{ padding: '18px 22px', borderBottom: `1px solid ${BORDER}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, color: CREAM }}>{variantModal.title || variantModal.name}</div>
                <div style={{ fontSize: 13, color: GOLD, marginTop: 2 }}>Select Colour & Size to Add to Your Bag</div>
              </div>
              <button type="button" onClick={() => setVariantModal(null)} style={{ width: 42, height: 42, borderRadius: 99, border: 'none', background: 'rgba(255,255,255,0.1)', color: CREAM, cursor: 'pointer' }}><X size={20} /></button>
            </div>
            <div style={{ padding: 22 }}>
              {(() => {
                const vars = Array.isArray(variantModal.variants) ? variantModal.variants : [];
                const colors = Array.from(new Set(vars.map((v) => v.color).filter(Boolean)));
                const visibleVars = pickedColor ? vars.filter((v) => v.color === pickedColor) : vars;
                if (!vars.length) {
                  return (
                    <button type="button" onClick={() => handleAddVariant(variantModal, null)}
                      style={{ width: '100%', height: 56, borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>
                      Add to Bag — {inr(variantModal.selling_price ?? variantModal.price ?? 0)}
                    </button>
                  );
                }
                return (
                  <>
                    {colors.length > 0 && (
                      <div style={{ marginBottom: 16 }}>
                        <div style={{ fontSize: 11.5, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Colour</div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {colors.map((c) => (
                            <button key={c} type="button" onClick={() => setPickedColor(c)}
                              style={{ height: 44, padding: '0 16px', borderRadius: 10, border: `1.5px solid ${pickedColor === c ? GOLD : BORDER}`, background: pickedColor === c ? GOLD : '#262520', color: pickedColor === c ? DARK : CREAM, fontWeight: 700, cursor: 'pointer' }}>{c}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div style={{ fontSize: 11.5, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Size</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                      {visibleVars.map((v) => {
                        const out = Number(v.stock || 0) <= 0;
                        return (
                          <button key={v.id} type="button" disabled={out} onClick={() => handleAddVariant(variantModal, v)}
                            style={{
                              height: 58, borderRadius: 12, cursor: out ? 'not-allowed' : 'pointer',
                              border: `1.5px solid ${out ? '#3a3a35' : GOLD}`,
                              background: out ? '#1a1a18' : 'rgba(201,169,110,0.12)',
                              color: out ? '#6b6760' : CREAM, fontWeight: 800, fontSize: 15,
                            }}>
                            {v.size || 'STD'}
                            <div style={{ fontSize: 10, fontWeight: 600, color: out ? '#ef4444' : GOLD, marginTop: 2 }}>{out ? 'Out' : `${v.stock} left`}</div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

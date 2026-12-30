import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingBag, Sparkles, QrCode, CheckCircle2, Plus, Minus, Trash2, Search,
  Banknote, CreditCard, Smartphone, Split, Bell, Clock, ShieldCheck, Tag,
  Copy, Check, Delete, ArrowRight, Lock,
} from 'lucide-react';
import {
  getLastCfdState, subscribeCfdState, sendCfdCustomerAction, playCfdChime,
} from '../../utils/cfdBridge';
import api from '../../utils/api';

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

function fmtTimer(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function CustomerDisplay() {
  const [state, setState] = useState(null);
  const [publicProducts, setPublicProducts] = useState([]);
  const [activeTab, setActiveTab] = useState('auto');
  const [clock, setClock] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [searchQ, setSearchQ] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [showUtrPad, setShowUtrPad] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [qrCountdown, setQrCountdown] = useState(0);
  const [promoIdx, setPromoIdx] = useState(0);
  const [helpSent, setHelpSent] = useState(false);
  const [thankYouLeft, setThankYouLeft] = useState(12);
  const prevPaidRef = useRef(false);

  useEffect(() => {
    const last = getLastCfdState();
    if (last) setState(last);
    api.get('/products?limit=48&status=approved')
      .then((r) => setPublicProducts(r.data?.products || r.data || []))
      .catch(() => {});

    const unsub = subscribeCfdState((next) => {
      setState(next);
      if (next?.youpiSession?.timeRemainingSeconds != null) {
        setQrCountdown(Number(next.youpiSession.timeRemainingSeconds || 0));
      }
      if (next?.forcedMode && next.forcedMode !== 'auto') setActiveTab(next.forcedMode);
      const isPaid = Boolean(next?.completedSale || ['RECONCILED', 'SUCCESS'].includes(next?.youpiSession?.status));
      if (isPaid && !prevPaidRef.current) {
        if (next?.soundEnabled !== false) playCfdChime('success');
        setThankYouLeft(12);
      }
      prevPaidRef.current = isPaid;
    });
    sendCfdCustomerAction({ type: 'REQUEST_STATE' });
    return unsub;
  }, []);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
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
        if (prev <= 1) { sendCfdCustomerAction({ type: 'RESET_THANK_YOU' }); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [isCompleted]);

  const cart = Array.isArray(state?.cart) ? state.cart : [];
  const products = (Array.isArray(state?.products) && state.products.length) ? state.products : publicProducts;
  const totals = state?.totals || { rawSubtotal: 0, totalDiscount: 0, netPayable: 0 };
  const customer = state?.customer || { name: 'Valued Guest' };
  const touchEnabled = state?.touchEnabled !== false;
  const youpi = state?.youpiSession || null;
  const paymentMethod = state?.paymentMethod || 'cash';
  const splitPayments = Array.isArray(state?.splitPayments) ? state.splitPayments : [];
  const totalItems = cart.reduce((s, it) => s + Number(it.quantity || it.qty || 1), 0);

  const promos = useMemo(() => {
    const list = [];
    if (state?.promoMessage) list.push(state.promoMessage);
    list.push(
      'Direct UPI Payments — Instant & 0% Fee',
      'Shop Online Anytime at shriramclothings.in',
      'Tap "Browse Catalogue" to Pick Items Directly'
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
      return String(p.title || p.name || '').toLowerCase().includes(q) || String(p.sku || '').toLowerCase().includes(q);
    }).slice(0, 48);
  }, [products, catFilter, searchQ]);

  const effectiveView = useMemo(() => {
    if (isCompleted) return 'thank_you';
    if (state?.forcedMode === 'upi_qr' && youpi) return 'pay';
    if (activeTab === 'catalogue') return 'catalogue';
    if (activeTab === 'pay') return 'pay';
    if (activeTab === 'bag') return cart.length ? 'bag' : 'welcome';
    if (youpi && ['ACTIVE', 'PROCESSING', 'QUEUED', 'MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(youpi.status)) return 'pay';
    if (cart.length > 0) return 'bag';
    return 'welcome';
  }, [isCompleted, state?.forcedMode, youpi, activeTab, cart.length]);

  const handleCallStaff = () => {
    playCfdChime('alert');
    sendCfdCustomerAction({ type: 'CALL_STAFF', customerName: customer?.name || 'Guest' });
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

  return (
    <div style={{
      width: '100vw', height: '100vh', overflow: 'hidden',
      background: `radial-gradient(circle at top right, #26241d 0%, ${DARK} 52%, #0e0e0c 100%)`,
      color: CREAM, fontFamily: "'Inter', sans-serif",
      display: 'flex', flexDirection: 'column', userSelect: 'none',
    }}>
      {/* Top Bar */}
      <header style={{ height: 72, flexShrink: 0, padding: '0 24px', background: 'rgba(18,18,16,0.94)', borderBottom: `1.5px solid ${BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="/logo.png" alt="SR" onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ width: 42, height: 42, borderRadius: 10, objectFit: 'contain', background: '#fff', padding: 3, border: `1.5px solid ${GOLD}` }} />
          <div>
            <div style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 22, fontWeight: 700, letterSpacing: '0.09em', lineHeight: 1.05 }}>SHRI RAM CLOTHINGS</div>
            <div style={{ fontSize: 10.5, letterSpacing: '0.18em', color: GOLD, textTransform: 'uppercase', marginTop: 2 }}>Customer Display · {clock}</div>
          </div>
        </div>

        {effectiveView !== 'thank_you' && (
          <div style={{ display: 'flex', gap: 6, background: 'rgba(255,255,255,0.05)', padding: 5, borderRadius: 14, border: `1px solid ${BORDER}` }}>
            {[
              { id: 'bag', label: `Your Bag (${totalItems})`, Icon: ShoppingBag },
              { id: 'catalogue', label: 'Catalogue', Icon: Sparkles },
              { id: 'pay', label: 'Pay Now', Icon: QrCode },
            ].map(({ id, label, Icon }) => {
              const on = (id === 'bag' && (effectiveView === 'bag' || effectiveView === 'welcome')) || effectiveView === id;
              return (
                <button key={id} type="button" onClick={() => setActiveTab(id)}
                  style={{ height: 42, padding: '0 16px', borderRadius: 10, border: 'none', cursor: 'pointer', background: on ? GOLD : 'transparent', color: on ? DARK : CREAM, fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Icon size={15} /> {label}
                </button>
              );
            })}
          </div>
        )}

        <button type="button" onClick={handleCallStaff}
          style={{ height: 42, padding: '0 15px', borderRadius: 12, border: `1px solid ${helpSent ? '#16a34a' : BORDER}`, background: helpSent ? '#16a34a' : 'rgba(201,169,110,0.12)', color: CREAM, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <Bell size={15} color={helpSent ? '#fff' : GOLD} /> {helpSent ? 'Notified!' : 'Call Staff'}
        </button>
      </header>

      <main style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {effectiveView === 'thank_you' && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
            <div style={{ maxWidth: 600, width: '100%', textAlign: 'center', background: PANEL, border: `2px solid ${GOLD}`, borderRadius: 26, padding: '42px 36px' }}>
              <CheckCircle2 size={64} color="#22c55e" style={{ margin: '0 auto 14px' }} />
              <div style={{ fontSize: 12, letterSpacing: '0.24em', color: GOLD, textTransform: 'uppercase', fontWeight: 700 }}>Payment Collected</div>
              <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 46, fontWeight: 700, margin: '8px 0' }}>Thank You!</h1>
              <div style={{ fontSize: 32, fontWeight: 900, color: GOLD, marginBottom: 10 }}>{inr(state?.completedSale?.total ?? totals.netPayable)}</div>
              {state?.completedSale?.bill_no && <div style={{ fontSize: 14, color: MUTED, fontFamily: 'monospace' }}>Bill: {state.completedSale.bill_no}</div>}
              {state?.completedSale?.utr && <div style={{ fontSize: 14, color: '#4ade80', fontFamily: 'monospace', marginTop: 4 }}>UTR: {state.completedSale.utr}</div>}
              <div style={{ fontSize: 12, color: MUTED, marginTop: 18 }}>Resetting in {thankYouLeft}s</div>
            </div>
          </div>
        )}

        {effectiveView === 'welcome' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: 28, padding: '28px 32px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18 }}>
              <div style={{ color: GOLD, fontSize: 12.5, letterSpacing: '0.24em', textTransform: 'uppercase', fontWeight: 700 }}>Welcome to Shri Ram Clothings</div>
              <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 54, fontWeight: 700, lineHeight: 1.04 }}>Timeless Elegance,<br /><span style={{ color: GOLD }}>Tailored for You.</span></h1>
              <p style={{ fontSize: 16, color: MUTED, maxWidth: 480 }}>Your live bill, exclusive discounts, and instant 0% fee UPI QR will appear here automatically. Tap below to browse our collection!</p>
              <div>
                <button type="button" onClick={() => setActiveTab('catalogue')}
                  style={{ height: 56, padding: '0 26px', borderRadius: 14, border: 'none', background: GOLD, color: DARK, fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Sparkles size={18} /> Browse Catalogue <ArrowRight size={17} />
                </button>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                {['0% Fee Direct UPI', 'Instant Digital Invoice', 'Easy Exchange'].map((t) => (
                  <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, border: `1px solid ${BORDER}`, background: 'rgba(255,255,255,0.04)', padding: '7px 13px', borderRadius: 99 }}>
                    <ShieldCheck size={14} color={GOLD} /> {t}
                  </span>
                ))}
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignContent: 'center' }}>
              {products.slice(0, 4).map((p) => (
                <div key={p.id} onClick={() => setActiveTab('catalogue')} style={{ background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 16, overflow: 'hidden', cursor: 'pointer' }}>
                  <div style={{ height: 155, background: '#262520' }}>
                    {(p.image_url || p.images?.[0]) && <img src={p.image_url || p.images?.[0]?.image_url || p.images?.[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div style={{ padding: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: GOLD }}>{inr(p.price || p.unit_price || 0)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {effectiveView === 'bag' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.35fr 0.65fr', gap: 20, padding: '20px 26px', overflow: 'hidden' }}>
            <div style={{ background: PANEL, borderRadius: 20, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: `1px solid ${BORDER}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800 }}>Your Shopping Bag</div>
                  <div style={{ fontSize: 12.5, color: MUTED }}>{totalItems} item(s) · {customer.name}</div>
                </div>
                {touchEnabled ? (
                  <button type="button" onClick={() => setActiveTab('catalogue')} style={{ height: 38, padding: '0 13px', borderRadius: 9, border: `1px solid ${GOLD}`, background: 'transparent', color: GOLD, fontWeight: 700, cursor: 'pointer' }}>+ Add More</button>
                ) : <span style={{ fontSize: 11.5, color: MUTED }}><Lock size={12} style={{ display: 'inline' }} /> Cashier Managed</span>}
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
                {cart.map((item, idx) => {
                  const qty = Number(item.quantity || item.qty || 1);
                  const line = Number(item.line_total ?? (Number(item.unit_price || 0) * qty - Number(item.discount || 0)));
                  return (
                    <div key={item.inventory_item_id || item.id || idx} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: 'rgba(255,255,255,0.035)', borderRadius: 13, border: '1px solid rgba(255,255,255,0.06)' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 15, fontWeight: 700 }}>{item.title}</div>
                        <div style={{ fontSize: 12.5, color: MUTED }}>{inr(item.unit_price)} each</div>
                      </div>
                      {touchEnabled ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button type="button" onClick={() => sendCfdCustomerAction({ type: 'UPDATE_QTY', key: item.inventory_item_id || item.id, delta: -1 })} style={{ width: 36, height: 36, borderRadius: 9, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer' }}><Minus size={15} /></button>
                          <span style={{ width: 26, textAlign: 'center', fontWeight: 800 }}>{qty}</span>
                          <button type="button" onClick={() => sendCfdCustomerAction({ type: 'UPDATE_QTY', key: item.inventory_item_id || item.id, delta: 1 })} style={{ width: 36, height: 36, borderRadius: 9, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer' }}><Plus size={15} /></button>
                          <button type="button" onClick={() => sendCfdCustomerAction({ type: 'REMOVE_ITEM', key: item.inventory_item_id || item.id })} style={{ width: 36, height: 36, borderRadius: 9, border: 'none', background: 'rgba(220,38,38,0.2)', color: '#f87171', cursor: 'pointer' }}><Trash2 size={15} /></button>
                        </div>
                      ) : <span style={{ color: MUTED }}>×{qty}</span>}
                      <div style={{ width: 90, textAlign: 'right', fontSize: 18, fontWeight: 800, color: GOLD }}>{inr(line)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ background: PANEL, borderRadius: 20, border: `1.5px solid ${GOLD}`, padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14.5, color: MUTED, marginBottom: 6 }}><span>Subtotal</span><span style={{ color: CREAM }}>{inr(totals.rawSubtotal)}</span></div>
                {Number(totals.totalDiscount) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14.5, color: '#4ade80', fontWeight: 700, marginBottom: 6 }}><span>Discount</span><span>-{inr(totals.totalDiscount)}</span></div>}
                <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 12, marginTop: 8 }}>
                  <div style={{ fontSize: 11.5, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.16em', fontWeight: 700 }}>Total Payable</div>
                  <div style={{ fontSize: 42, fontWeight: 900 }}>{inr(totals.netPayable)}</div>
                </div>
              </div>
              <div style={{ background: PANEL, borderRadius: 20, border: `1px solid ${BORDER}`, padding: 16 }}>
                <div style={{ fontSize: 11.5, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.14em', fontWeight: 700, marginBottom: 10 }}>Choose Payment</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
                  {[{ id: 'upi', label: 'UPI QR (0%)', Icon: Smartphone }, { id: 'cash', label: 'Cash', Icon: Banknote }, { id: 'card', label: 'Card', Icon: CreditCard }, { id: 'split', label: 'Split', Icon: Split }].map(({ id, label, Icon }) => (
                    <button key={id} type="button" onClick={() => handleSelectPayment(id)} style={{ height: 64, borderRadius: 12, border: `2px solid ${paymentMethod === id ? GOLD : BORDER}`, background: paymentMethod === id ? 'rgba(201,169,110,0.18)' : 'rgba(255,255,255,0.03)', color: CREAM, fontWeight: 700, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      <Icon size={18} color={GOLD} /> {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {effectiveView === 'catalogue' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '16px 24px', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', width: 270 }}>
                <Search size={16} color={GOLD} style={{ position: 'absolute', left: 12, top: 14 }} />
                <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search products..." style={{ width: '100%', height: 44, paddingLeft: 38, paddingRight: 12, borderRadius: 11, border: `1px solid ${BORDER}`, background: PANEL, color: CREAM, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div style={{ display: 'flex', gap: 7, overflowX: 'auto', flex: 1 }}>
                {categories.map((c) => (
                  <button key={c} type="button" onClick={() => setCatFilter(c)} style={{ height: 42, padding: '0 15px', borderRadius: 99, border: `1px solid ${catFilter === c ? GOLD : BORDER}`, background: catFilter === c ? GOLD : PANEL, color: catFilter === c ? DARK : CREAM, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{c}</button>
                ))}
              </div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 13 }}>
              {filteredProducts.map((p) => (
                <div key={p.id || p.inventory_item_id} onClick={() => { if (!touchEnabled) return; playCfdChime('tap'); sendCfdCustomerAction({ type: 'ADD_TO_CART', product: p }); setActiveTab('bag'); }}
                  style={{ background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 15, overflow: 'hidden', cursor: touchEnabled ? 'pointer' : 'default' }}>
                  <div style={{ height: 170, background: '#262520' }}>
                    {(p.image_url || p.images?.[0]) && <img src={p.image_url || p.images?.[0]?.image_url || p.images?.[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div style={{ padding: 11, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: GOLD }}>{inr(p.price || p.unit_price || 0)}</div>
                    </div>
                    {touchEnabled && <div style={{ width: 34, height: 34, borderRadius: 9, background: GOLD, color: DARK, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Plus size={18} /></div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {effectiveView === 'pay' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, padding: '22px 28px', alignItems: 'center' }}>
            <div style={{ background: CREAM, color: DARK, borderRadius: 24, border: `3px solid ${GOLD}`, padding: 24, textAlign: 'center' }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#8c6d46' }}>YouPI-PG Direct UPI · 0% Fee</div>
              <div style={{ fontSize: 38, fontWeight: 900, margin: '4px 0' }}>{youpi ? inr(youpi.amount) : inr(totals.netPayable)}</div>
              {youpi?.qrSvg ? (
                <div style={{ width: 270, height: 270, margin: '10px auto', padding: 10, background: '#fff', borderRadius: 15, border: '2px solid #e6e0d8' }} dangerouslySetInnerHTML={{ __html: youpi.qrSvg.replace('<svg ', '<svg style="width:100%;height:100%" ') }} />
              ) : (
                <div style={{ width: 250, height: 250, margin: '12px auto', background: '#f5f0e8', borderRadius: 15, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#8c877e', gap: 8 }}>
                  <QrCode size={46} color={GOLD} />
                  <span>Ask Cashier to Show Live QR</span>
                </div>
              )}
              {youpi?.payeeVpa && (
                <button type="button" onClick={() => { navigator.clipboard?.writeText(youpi.payeeVpa); setCopiedVpa(true); setTimeout(() => setCopiedVpa(false), 1800); }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f2ede6', border: '1px solid #d4c4b0', padding: '7px 14px', borderRadius: 99, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                  {copiedVpa ? <Check size={14} color="#16a34a" /> : <Copy size={14} />} {youpi.payeeVpa}
                </button>
              )}
              <div style={{ fontSize: 11, color: '#5a5750', fontWeight: 700, marginTop: 10, textTransform: 'uppercase' }}>GPay · PhonePe · Paytm · BHIM · Amazon Pay · CRED</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {youpi && (
                <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${BORDER}`, padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.14em' }}>Auto-Detection Active</span>
                    <span style={{ background: 'rgba(22,163,74,0.18)', color: '#4ade80', padding: '4px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700 }}><Clock size={12} style={{ display: 'inline', marginRight: 4 }} />{fmtTimer(qrCountdown)}</span>
                  </div>
                  <div style={{ fontSize: 14 }}>Ref: <strong style={{ fontFamily: 'monospace', color: GOLD }}>{youpi.orderRef}</strong> · {youpi.status}</div>
                  <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                    <button type="button" onClick={() => sendCfdCustomerAction({ type: 'PAYMENT_DONE', sessionId: youpi.sessionId })} style={{ flex: 1, height: 48, borderRadius: 11, border: 'none', background: GOLD, color: DARK, fontWeight: 800, cursor: 'pointer' }}>✓ I Have Paid</button>
                    <button type="button" onClick={() => setShowUtrPad((s) => !s)} style={{ flex: 1, height: 48, borderRadius: 11, border: `1.5px solid ${GOLD}`, background: 'transparent', color: CREAM, fontWeight: 700, cursor: 'pointer' }}>Enter UTR</button>
                  </div>
                </div>
              )}
              {showUtrPad && youpi && (
                <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${GOLD}`, padding: 14 }}>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <div style={{ flex: 1, height: 44, borderRadius: 9, background: '#11110f', border: `1px solid ${BORDER}`, padding: '0 12px', display: 'flex', alignItems: 'center', fontFamily: 'monospace', fontSize: 18, color: GOLD }}>{utrInput || '000000000000'}</div>
                    <button type="button" onClick={() => setUtrInput((u) => u.slice(0, -1))} style={{ width: 48, borderRadius: 9, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer' }}><Delete size={17} /></button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
                    {['1','2','3','4','5','6','7','8','9','0'].map((d) => (
                      <button key={d} type="button" onClick={() => setUtrInput((u) => (u.length < 18 ? u + d : u))} style={{ height: 42, borderRadius: 8, border: `1px solid ${BORDER}`, background: '#262520', color: CREAM, fontSize: 17, fontWeight: 800, cursor: 'pointer' }}>{d}</button>
                    ))}
                    <button type="button" onClick={handleSubmitUtr} style={{ gridColumn: 'span 2', height: 42, borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>Submit</button>
                  </div>
                </div>
              )}
              {paymentMethod === 'split' && splitPayments.length > 0 && (
                <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${BORDER}`, padding: 16 }}>
                  <div style={{ fontSize: 11.5, color: GOLD, fontWeight: 700, textTransform: 'uppercase', marginBottom: 8 }}>Split Payment</div>
                  {splitPayments.map((sp, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                      <span style={{ textTransform: 'uppercase', color: MUTED }}>{sp.method}</span><strong>{inr(sp.amount || 0)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <footer style={{ height: 42, flexShrink: 0, padding: '0 24px', background: '#11110f', borderTop: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5 }}>
        <span style={{ color: GOLD, fontWeight: 600 }}><Tag size={13} style={{ display: 'inline', marginRight: 6 }} />{promos[promoIdx % promos.length]}</span>
        <span style={{ color: MUTED }}>shriramclothings.in</span>
      </footer>
    </div>
  );
}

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
  X,
  Copy,
  Check,
  Delete,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  RefreshCw,
  Lock,
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Ban,
} from 'lucide-react';
import {
  getLastCfdState,
  subscribeCfdState,
  sendCfdCustomerAction,
  playCfdChime,
} from '../services/cfdBridge';
import { StaffCallVoiceSession, attachKioskCameraResponder } from '../services/staffCallClient';
import { resolveImageUrl } from '../services/api';

const GOLD = '#c9a96e';
const DARK = '#121210';
const PANEL = '#1b1b18';
const CARD = '#21211d';
const CREAM = '#faf9f6';
const BORDER = 'rgba(201,169,110,0.24)';
const MUTED = '#9e978a';

function inr(n) {
  const num = Number(n || 0);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: num % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

function fmtTimer(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function CustomerDisplayPage() {
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState('catalogue'); // 'catalogue' | 'bag' | 'pay'
  const [payViewMethod, setPayViewMethod] = useState('upi'); // 'upi' | 'stand_qr' | 'card' | 'cash' | 'split'
  const [catFilter, setCatFilter] = useState('All');
  const [searchQ, setSearchQ] = useState('');
  const [variantModal, setVariantModal] = useState(null);
  const [pickedColor, setPickedColor] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [showUtrPad, setShowUtrPad] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [qrCountdown, setQrCountdown] = useState(0);
  const [helpSent, setHelpSent] = useState(false);
  const [thankYouLeft, setThankYouLeft] = useState(10);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [cancelDismissedSession, setCancelDismissedSession] = useState(null);

  // WebRTC live voice state
  const [voiceStatus, setVoiceStatus] = useState('idle');
  const [voiceCall, setVoiceCall] = useState(null);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceElapsed, setVoiceElapsed] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  const voiceRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const prevPaidRef = useRef(false);
  const prevCartLenRef = useRef(0);
  const prevForcedRef = useRef('auto');
  const prevSessionIdRef = useRef(null);

  // Initial state + live subscription
  useEffect(() => {
    let alive = true;
    (async () => {
      const last = await getLastCfdState();
      if (alive && last) setState(last);
    })();
    const unsub = subscribeCfdState((next) => {
      if (!alive) return;
      setState(next);

      // Remote force-refresh triggered by Ctrl+R on POS
      if (next?.forceRefreshAt && next.forceRefreshAt !== window.__srcLastCfdReload) {
        window.__srcLastCfdReload = next.forceRefreshAt;
        window.location.reload();
        return;
      }

      if (next?.youpiSession?.timeRemainingSeconds != null) {
        setQrCountdown(Number(next.youpiSession.timeRemainingSeconds || 0));
      }

      // Auto-follow cashier forcing QR mode ONLY on transition to that mode
      const nextForced = next?.forcedMode || 'auto';
      if (nextForced !== prevForcedRef.current) {
        if (nextForced === 'upi_qr' && next?.youpiSession) {
          setCancelDismissedSession(null);
          setPayViewMethod('upi');
          setActiveTab('pay');
        } else if (nextForced === 'stand_qr' && next?.standQr) {
          setPayViewMethod('stand_qr');
          setActiveTab('pay');
        } else if (nextForced === 'catalogue') {
          setActiveTab('catalogue');
        }
        prevForcedRef.current = nextForced;
      }

      // Auto-open payment view when a brand-new YouPI session is created
      const nextSessId = next?.youpiSession?.sessionId || null;
      if (nextSessId && nextSessId !== prevSessionIdRef.current) {
        const active = ['ACTIVE', 'PROCESSING', 'QUEUED', 'MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(next?.youpiSession?.status);
        if (active) {
          setCancelDismissedSession(null);
          setPayViewMethod('upi');
          setActiveTab('pay');
        }
      }
      prevSessionIdRef.current = nextSessId;

      // Keep payment method synced when cashier picks a method
      if (next?.paymentMethod && ['upi', 'cash', 'card', 'split'].includes(next.paymentMethod) && next.paymentMethod !== payViewMethod) {
        if (payViewMethod !== 'stand_qr') setPayViewMethod(next.paymentMethod);
      }

      // Auto-switch from empty catalogue to bag when cashier scans first item
      const nextLen = Array.isArray(next?.cart) ? next.cart.length : 0;
      if (prevCartLenRef.current === 0 && nextLen > 0 && !next?.completedSale) {
        setActiveTab((cur) => (cur === 'pay' ? 'pay' : 'bag'));
      } else if (prevCartLenRef.current > 0 && nextLen === 0 && !next?.completedSale) {
        setActiveTab('catalogue');
      }
      prevCartLenRef.current = nextLen;

      const isPaid = Boolean(next?.completedSale || ['RECONCILED', 'SUCCESS'].includes(next?.youpiSession?.status));
      if (isPaid && !prevPaidRef.current) {
        if (next?.soundEnabled !== false) playCfdChime('success');
        setThankYouLeft(10);
      }
      prevPaidRef.current = isPaid;
    });
    sendCfdCustomerAction({ type: 'REQUEST_STATE' });
    return () => { alive = false; unsub(); };
  }, []);

  // QR countdown ticker + confirmRestart auto-timeout
  useEffect(() => {
    const qt = setInterval(() => setQrCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(qt);
  }, []);

  useEffect(() => {
    if (!confirmRestart) return;
    const t = setTimeout(() => setConfirmRestart(false), 4500);
    return () => clearTimeout(t);
  }, [confirmRestart]);

  const isCompleted = Boolean(state?.completedSale);
  useEffect(() => {
    if (!isCompleted) return;
    const t = setInterval(() => {
      setThankYouLeft((prev) => {
        if (prev <= 1) {
          sendCfdCustomerAction({ type: 'RESET_THANK_YOU' });
          setActiveTab('catalogue');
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
  const customer = state?.customer || { name: 'Walk-in Customer', is_walkin: true };
  const branding = state?.branding || {};
  const storeName = branding.storeName || 'Shri Ram Clothings';
  const counterLabel = branding.counterLabel || 'Main Billing Counter';
  const touchEnabled = state?.touchEnabled !== false;
  const rawYoupi = state?.youpiSession || null;
  const youpi = (rawYoupi && rawYoupi.sessionId !== cancelDismissedSession) ? rawYoupi : null;
  const standQr = state?.standQr || null;
  const paymentMethod = state?.paymentMethod || 'cash';
  const splitPayments = Array.isArray(state?.splitPayments) ? state.splitPayments : [];
  const totalItems = cart.reduce((s, it) => s + Number(it.qty || it.quantity || 1), 0);

  const splitAllocated = splitPayments.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
  const splitRemaining = Math.max(0, Number(totals.netPayable || 0) - splitAllocated);

  const categories = useMemo(() => {
    const s = new Set(['All']);
    products.forEach((p) => { if (p.category_name || p.category) s.add(p.category_name || p.category); });
    return Array.from(s).slice(0, 14);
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
    }).slice(0, 80);
  }, [products, catFilter, searchQ]);

  const effectiveView = isCompleted ? 'thank_you' : activeTab;

  // Actions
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
  };

  const handleCancelPayment = () => {
    playCfdChime('tap');
    if (youpi?.sessionId) {
      setCancelDismissedSession(youpi.sessionId);
    }
    sendCfdCustomerAction({ type: 'CANCEL_PAYMENT', sessionId: youpi?.sessionId || null });
    setShowUtrPad(false);
    setUtrInput('');
    setActiveTab(cart.length > 0 ? 'bag' : 'catalogue');
  };

  const handleCancelOrderAndRestart = () => {
    if (!confirmRestart) {
      setConfirmRestart(true);
      return;
    }
    playCfdChime('tap');
    if (youpi?.sessionId) {
      setCancelDismissedSession(youpi.sessionId);
    }
    sendCfdCustomerAction({ type: 'CANCEL_ORDER', sessionId: youpi?.sessionId || null });
    setConfirmRestart(false);
    setShowUtrPad(false);
    setUtrInput('');
    setSearchQ('');
    setCatFilter('All');
    setActiveTab('catalogue');
  };

  const handleSelectPayment = (method) => {
    playCfdChime('tap');
    setPayViewMethod(method);
    setShowUtrPad(false);
    if (method === 'stand_qr') {
      setActiveTab('pay');
      return;
    }
    sendCfdCustomerAction({ type: 'SELECT_PAYMENT', method });
    if (method === 'upi') {
      setCancelDismissedSession(null);
      if (!youpi && totals.netPayable > 0) {
        sendCfdCustomerAction({ type: 'REGENERATE_UPI', amount: totals.netPayable });
      }
    }
    setActiveTab('pay');
  };

  const handleRegenerateUpi = (amountOverride = null) => {
    playCfdChime('tap');
    setCancelDismissedSession(null);
    setShowUtrPad(false);
    setUtrInput('');
    sendCfdCustomerAction({ type: 'REGENERATE_UPI', amount: amountOverride || totals.netPayable });
    setPayViewMethod('upi');
    setActiveTab('pay');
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

  const handleResetThankYouNow = () => {
    playCfdChime('tap');
    sendCfdCustomerAction({ type: 'RESET_THANK_YOU' });
    setActiveTab('catalogue');
  };

  // Silent internal one-way webcam responder (no UI shown on customer display).
  const counterKeyForCam = branding.counterKey || 'main-counter';
  useEffect(() => {
    const detach = attachKioskCameraResponder(counterKeyForCam);
    return () => { detach?.(); };
  }, [counterKeyForCam]);

  // WebRTC Staff Call
  const handleCallStaff = async () => {
    playCfdChime('alert');
    sendCfdCustomerAction({ type: 'CALL_STAFF', customerName: customer?.name || 'Guest' });
    setHelpSent(true);
    setVoiceError('');
    setVoiceElapsed(0);
    setVoiceMuted(false);

    try {
      const session = new StaffCallVoiceSession({
        onStatus: (st) => {
          setVoiceStatus(st);
          if (st === 'connected') playCfdChime('success');
          if (st === 'ended') {
            setTimeout(() => { setVoiceStatus('idle'); setVoiceCall(null); setHelpSent(false); }, 2500);
          }
        },
        onCallUpdate: (c) => setVoiceCall(c),
        onRemoteStream: (stream) => {
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = stream;
            remoteAudioRef.current.play?.().catch(() => {});
          }
        },
        onError: (msg) => setVoiceError(msg),
      });
      voiceRef.current = session;
      await session.startCustomerCall({
        counterKey: branding.counterKey || branding.counterLabel || 'main-counter',
        counterLabel: counterLabel || 'Main Billing Counter',
        customerName: customer?.name || 'Walk-in Guest',
        customerPhone: customer?.phone || '',
        cartSnapshot: cart,
        cartTotal: totals.netPayable,
        paymentMethod,
      });
    } catch (err) {
      setVoiceError(err?.message || 'Staff notified — heading over to your counter!');
      setTimeout(() => setHelpSent(false), 5000);
    }
  };

  useEffect(() => {
    if (voiceStatus !== 'connected') return;
    const t = setInterval(() => setVoiceElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [voiceStatus]);

  useEffect(() => {
    if (voiceRef.current && ['ringing', 'connecting', 'connected'].includes(voiceStatus)) {
      voiceRef.current.pushLiveCart({
        cartSnapshot: cart,
        cartTotal: totals.netPayable,
        paymentMethod,
        activityLabel: `Updated bag: ${totalItems} item(s) · ₹${Number(totals.netPayable || 0).toLocaleString('en-IN')}`,
      });
    }
  }, [cart, totals.netPayable, paymentMethod, voiceStatus, totalItems]);

  const paymentOptions = [
    { id: 'upi', label: 'UPI QR', sub: '0% Fee · Auto-Detect', Icon: Smartphone },
    ...(standQr ? [{ id: 'stand_qr', label: 'Counter QR', sub: 'Static Stand QR', Icon: QrCode }] : []),
    { id: 'card', label: 'Card', sub: 'Debit · Credit · Tap', Icon: CreditCard },
    { id: 'cash', label: 'Cash', sub: 'Pay at Counter', Icon: Banknote },
    { id: 'split', label: 'Split', sub: 'Cash + UPI + Card', Icon: Split },
  ];

  return (
    <div style={{
      width: '100vw', height: '100vh', overflow: 'hidden',
      background: `radial-gradient(circle at top right, #23211a 0%, ${DARK} 55%, #0c0c0a 100%)`,
      color: CREAM, fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      display: 'flex', flexDirection: 'column', userSelect: 'none',
    }}>
      {/* ── MINIMAL KIOSK HEADER (Brand + Nav + Actions) ── */}
      <header style={{
        height: 64, flexShrink: 0, padding: '0 20px',
        background: 'rgba(15,15,13,0.96)', borderBottom: `1px solid ${BORDER}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14,
      }}>
        {/* Brand Only */}
        <button
          type="button"
          onClick={() => setActiveTab('catalogue')}
          style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
        >
          <div style={{
            width: 38, height: 38, borderRadius: 10, border: `1.5px solid ${GOLD}`,
            background: '#1e1d18', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 19, fontWeight: 700, color: GOLD,
          }}>SR</div>
          <span style={{
            fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 22, fontWeight: 700,
            letterSpacing: '0.1em', color: CREAM, whiteSpace: 'nowrap',
          }}>
            {storeName.toUpperCase()}
          </span>
        </button>

        {/* Minimal Center Navigation */}
        {effectiveView !== 'thank_you' && (
          <nav style={{ display: 'flex', gap: 4, background: 'rgba(255,255,255,0.05)', padding: 4, borderRadius: 12, border: `1px solid ${BORDER}` }}>
            {[
              { id: 'catalogue', label: 'Browse', Icon: Sparkles },
              { id: 'bag', label: `Bag${totalItems > 0 ? ` (${totalItems})` : ''}`, Icon: ShoppingBag },
              { id: 'pay', label: 'Pay', Icon: QrCode },
            ].map(({ id, label, Icon }) => {
              const on = effectiveView === id;
              return (
                <button key={id} type="button" onClick={() => setActiveTab(id)}
                  style={{
                    height: 38, padding: '0 18px', borderRadius: 9, border: 'none', cursor: 'pointer',
                    background: on ? GOLD : 'transparent',
                    color: on ? DARK : CREAM,
                    fontSize: 13.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 7,
                  }}>
                  <Icon size={15} /> {label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right Compact Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {effectiveView !== 'thank_you' && (cart.length > 0 || youpi || activeTab === 'pay') && (
            <button type="button" onClick={handleCancelOrderAndRestart}
              style={{
                height: 38, padding: '0 13px', borderRadius: 10, cursor: 'pointer',
                border: `1px solid ${confirmRestart ? '#ef4444' : 'rgba(239,68,68,0.45)'}`,
                background: confirmRestart ? '#dc2626' : 'rgba(220,38,38,0.14)',
                color: confirmRestart ? '#fff' : '#fca5a5',
                fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
              <RotateCcw size={14} />
              {confirmRestart ? 'Confirm Reset?' : 'Restart'}
            </button>
          )}
          <button type="button" onClick={handleCallStaff}
            style={{
              height: 38, padding: '0 14px', borderRadius: 10, cursor: 'pointer',
              border: `1px solid ${helpSent ? '#22c55e' : BORDER}`,
              background: helpSent ? '#16a34a' : 'rgba(201,169,110,0.12)',
              color: CREAM, fontSize: 12.5, fontWeight: 700,
              display: 'inline-flex', alignItems: 'center', gap: 6,
            }}>
            <Bell size={14} color={helpSent ? '#fff' : GOLD} />
            {helpSent ? 'Calling…' : 'Call Staff'}
          </button>
        </div>
      </header>

      {/* ── FULL-SCREEN MAIN CANVAS ── */}
      <main style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {/* 1. THANK YOU */}
        {effectiveView === 'thank_you' && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
            <div style={{
              maxWidth: 520, width: '100%', textAlign: 'center',
              background: PANEL, border: `1.5px solid ${GOLD}`, borderRadius: 26, padding: '42px 34px',
            }}>
              <CheckCircle2 size={68} color="#22c55e" style={{ margin: '0 auto 14px' }} />
              <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 48, fontWeight: 700, margin: '0 0 8px' }}>Thank You!</h1>
              <div style={{ fontSize: 38, fontWeight: 900, color: GOLD }}>{inr(state?.completedSale?.total ?? totals.netPayable)}</div>
              <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', fontSize: 13, color: MUTED }}>
                <span style={{ textTransform: 'uppercase', color: CREAM, fontWeight: 700 }}>{state?.completedSale?.payment_method || paymentMethod}</span>
                {state?.completedSale?.bill_no && <span style={{ fontFamily: 'monospace' }}>#{state.completedSale.bill_no}</span>}
                {(state?.completedSale?.utr || youpi?.observedUtr) && <span style={{ fontFamily: 'monospace', color: '#4ade80' }}>UTR: {state?.completedSale?.utr || youpi?.observedUtr}</span>}
              </div>
              <button type="button" onClick={handleResetThankYouNow}
                style={{
                  marginTop: 26, height: 52, padding: '0 28px', borderRadius: 13, border: 'none', cursor: 'pointer',
                  background: GOLD, color: DARK, fontSize: 15, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 8,
                }}>
                <RotateCcw size={16} /> Start New Order ({thankYouLeft}s)
              </button>
            </div>
          </div>
        )}

        {/* 2. VENDING-MACHINE FULL-SCREEN PRODUCT BROWSER */}
        {effectiveView === 'catalogue' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '14px 18px 0', gap: 12 }}>
            {/* Compact Filter Bar */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
              <div style={{ position: 'relative', width: 260, flexShrink: 0 }}>
                <Search size={16} color={GOLD} style={{ position: 'absolute', left: 12, top: 13 }} />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search..."
                  style={{
                    width: '100%', height: 42, paddingLeft: 36, paddingRight: 12,
                    borderRadius: 11, border: `1px solid ${BORDER}`, background: PANEL,
                    color: CREAM, fontSize: 14, outline: 'none', boxSizing: 'border-box',
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 7, overflowX: 'auto', flex: 1, paddingBottom: 2 }}>
                {categories.map((c) => (
                  <button key={c} type="button" onClick={() => setCatFilter(c)}
                    style={{
                      height: 40, padding: '0 16px', borderRadius: 99, cursor: 'pointer', whiteSpace: 'nowrap',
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

            {/* Full-Screen Side-by-Side Product Grid */}
            <div style={{
              flex: 1, overflowY: 'auto', paddingBottom: cart.length > 0 ? 84 : 18,
              display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
              gap: 14, alignContent: 'start',
            }}>
              {filteredProducts.map((p) => {
                const img = p.images?.[0] ? resolveImageUrl(p.images[0]) : '';
                const price = Number(p.selling_price ?? p.discount_price ?? p.price ?? p.mrp ?? 0);
                const mrp = Number(p.mrp || 0);
                const hasDisc = mrp > price;
                const totalStock = Array.isArray(p.variants) && p.variants.length
                  ? p.variants.reduce((s, v) => s + Number(v.stock || 0), 0)
                  : Number(p.stock || 1);
                return (
                  <div
                    key={p.id}
                    onClick={() => totalStock > 0 && handleOpenProduct(p)}
                    style={{
                      background: CARD, border: `1px solid ${BORDER}`, borderRadius: 16, overflow: 'hidden',
                      display: 'flex', flexDirection: 'column',
                      cursor: totalStock > 0 && touchEnabled ? 'pointer' : 'default',
                      opacity: totalStock > 0 ? 1 : 0.42,
                    }}
                  >
                    <div style={{ aspectRatio: '4 / 5', background: '#262520', position: 'relative', overflow: 'hidden' }}>
                      {img ? (
                        <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <ShoppingBag size={36} color={GOLD} opacity={0.35} />
                        </div>
                      )}
                      {hasDisc && (
                        <span style={{ position: 'absolute', top: 9, left: 9, background: '#b93829', color: '#fff', padding: '3px 8px', borderRadius: 7, fontSize: 11, fontWeight: 800 }}>
                          {Math.round((1 - price / mrp) * 100)}% OFF
                        </span>
                      )}
                      {totalStock <= 0 && (
                        <span style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, letterSpacing: '0.12em' }}>
                          SOLD OUT
                        </span>
                      )}
                    </div>
                    <div style={{ padding: '11px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: CREAM, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {p.title || p.name}
                        </div>
                        <div style={{ marginTop: 3, display: 'flex', alignItems: 'baseline', gap: 6 }}>
                          <span style={{ fontSize: 17, fontWeight: 900, color: GOLD }}>{inr(price)}</span>
                          {hasDisc && <span style={{ fontSize: 11.5, color: MUTED, textDecoration: 'line-through' }}>{inr(mrp)}</span>}
                        </div>
                      </div>
                      {touchEnabled && totalStock > 0 && (
                        <div style={{ width: 38, height: 38, borderRadius: 10, background: GOLD, color: DARK, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Plus size={20} strokeWidth={2.7} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Floating Bottom Bag Bar when items exist */}
            {cart.length > 0 && (
              <div style={{
                position: 'fixed', left: '50%', bottom: 18, transform: 'translateX(-50%)',
                zIndex: 40, background: 'rgba(20,20,17,0.96)', border: `1.5px solid ${GOLD}`,
                borderRadius: 99, padding: '8px 10px 8px 20px',
                display: 'flex', alignItems: 'center', gap: 18,
                boxShadow: '0 18px 50px rgba(0,0,0,0.65)', backdropFilter: 'blur(10px)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <ShoppingBag size={18} color={GOLD} />
                  <span style={{ fontSize: 15, fontWeight: 800 }}>{totalItems} item{totalItems !== 1 ? 's' : ''}</span>
                  <span style={{ color: GOLD, fontSize: 18, fontWeight: 900 }}>{inr(totals.netPayable)}</span>
                </div>
                <button type="button" onClick={() => setActiveTab('bag')}
                  style={{ height: 42, padding: '0 22px', borderRadius: 99, border: 'none', background: GOLD, color: DARK, fontSize: 14, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  View Bag <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3. BAG — FULL-SCREEN SIDE-BY-SIDE PRODUCT CARDS + SLIM CHECKOUT RAIL */}
        {effectiveView === 'bag' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 310px', overflow: 'hidden' }}>
            {/* Full-Height Side-by-Side Product Grid */}
            <div style={{ overflowY: 'auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {cart.length === 0 ? (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, color: MUTED }}>
                  <ShoppingBag size={52} color={GOLD} opacity={0.4} />
                  <div style={{ fontSize: 20, fontWeight: 700, color: CREAM }}>Your bag is empty</div>
                  <button type="button" onClick={() => setActiveTab('catalogue')}
                    style={{ height: 50, padding: '0 26px', borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontSize: 15, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Sparkles size={17} /> Browse Products
                  </button>
                </div>
              ) : (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 14,
                  alignContent: 'start',
                }}>
                  {cart.map((item, idx) => {
                    const img = item.image_url ? resolveImageUrl(item.image_url) : '';
                    const qty = Number(item.qty || item.quantity || 1);
                    const lineGross = Number(item.unit_price || 0) * qty;
                    const lineDisc = Number(item.discount || 0);
                    const lineNet = Math.max(0, lineGross - lineDisc);
                    const itemKey = item.cart_key || item.variant_id || item.product_id;
                    return (
                      <div key={`${item.product_id}_${item.variant_id || idx}`}
                        style={{
                          background: CARD, border: `1px solid ${BORDER}`, borderRadius: 18, overflow: 'hidden',
                          display: 'flex', flexDirection: 'column', position: 'relative',
                        }}>
                        {/* Tall Product Photo */}
                        <div style={{ aspectRatio: '4 / 4.3', background: '#272621', position: 'relative', overflow: 'hidden' }}>
                          {img ? (
                            <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <ShoppingBag size={34} color={GOLD} opacity={0.35} />
                            </div>
                          )}
                          {(item.size || item.color) && (
                            <span style={{ position: 'absolute', bottom: 9, left: 9, background: 'rgba(15,15,13,0.85)', border: `1px solid ${BORDER}`, color: CREAM, padding: '3px 9px', borderRadius: 7, fontSize: 11, fontWeight: 700 }}>
                              {[item.color, item.size].filter(Boolean).join(' · ')}
                            </span>
                          )}
                          {lineDisc > 0 && (
                            <span style={{ position: 'absolute', top: 9, left: 9, background: '#15803d', color: '#fff', padding: '3px 8px', borderRadius: 7, fontSize: 10.5, fontWeight: 800 }}>
                              -{inr(lineDisc)}
                            </span>
                          )}
                          {touchEnabled && (
                            <button type="button" onClick={() => sendCfdCustomerAction({ type: 'REMOVE_ITEM', key: itemKey })}
                              title="Remove"
                              style={{ position: 'absolute', top: 9, right: 9, width: 34, height: 34, borderRadius: 9, border: 'none', background: 'rgba(18,18,16,0.82)', color: '#f87171', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>

                        {/* Card Info + Stepper */}
                        <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, flex: 1, justifyContent: 'space-between' }}>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: CREAM, lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                              {item.title}
                            </div>
                            <div style={{ fontSize: 12, color: MUTED, marginTop: 3 }}>{inr(item.unit_price)} each</div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            {touchEnabled ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', background: '#151513', borderRadius: 10, border: `1px solid ${BORDER}`, overflow: 'hidden' }}>
                                <button type="button" onClick={() => sendCfdCustomerAction({ type: 'UPDATE_QTY', key: itemKey, delta: -1 })}
                                  style={{ width: 34, height: 34, border: 'none', background: 'transparent', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Minus size={15} /></button>
                                <span style={{ width: 26, textAlign: 'center', fontSize: 14.5, fontWeight: 800 }}>{qty}</span>
                                <button type="button" onClick={() => sendCfdCustomerAction({ type: 'UPDATE_QTY', key: itemKey, delta: 1 })}
                                  style={{ width: 34, height: 34, border: 'none', background: 'transparent', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Plus size={15} /></button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 13.5, fontWeight: 700, color: MUTED }}>Qty: {qty}</span>
                            )}
                            <div style={{ fontSize: 19, fontWeight: 900, color: GOLD }}>{inr(lineNet)}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Slim Pinned Checkout Rail */}
            <aside style={{
              background: '#161613', borderLeft: `1px solid ${BORDER}`, padding: 20,
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16,
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, letterSpacing: '0.18em', color: GOLD, textTransform: 'uppercase', fontWeight: 800 }}>Order Total</span>
                  <span style={{ fontSize: 12.5, color: MUTED, fontWeight: 700 }}>{totalItems} item{totalItems !== 1 ? 's' : ''}</span>
                </div>

                {!customer.is_walkin && customer.name && (
                  <div style={{ background: PANEL, borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 700, color: CREAM, border: `1px solid rgba(255,255,255,0.06)` }}>
                    {customer.name}
                  </div>
                )}

                {state?.employeeDiscount?.applied && (
                  <div style={{ background: 'rgba(22,163,74,0.16)', border: '1px solid #22c55e', borderRadius: 10, padding: '8px 11px', fontSize: 12, color: '#4ade80', fontWeight: 700 }}>
                    ★ {state.employeeDiscount.discount_percent}% Staff Discount Applied
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: MUTED }}>
                    <span>Subtotal</span><span style={{ color: CREAM, fontWeight: 600 }}>{inr(totals.rawSubtotal)}</span>
                  </div>
                  {Number(totals.totalDiscount) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: '#4ade80', fontWeight: 700 }}>
                      <span>Discount</span><span>-{inr(totals.totalDiscount)}</span>
                    </div>
                  )}
                </div>

                <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 14 }}>
                  <div style={{ fontSize: 42, fontWeight: 900, color: CREAM, lineHeight: 1.05 }}>{inr(totals.netPayable)}</div>
                </div>

                {!touchEnabled && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: MUTED }}>
                    <Lock size={12} /> Managed by Cashier
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button type="button" disabled={cart.length === 0} onClick={() => setActiveTab('pay')}
                  style={{
                    height: 58, borderRadius: 14, border: 'none', cursor: cart.length ? 'pointer' : 'not-allowed',
                    background: cart.length ? GOLD : '#33312b', color: cart.length ? DARK : MUTED,
                    fontSize: 17, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  }}>
                  Pay {inr(totals.netPayable)} <ArrowRight size={19} />
                </button>
                <button type="button" onClick={() => setActiveTab('catalogue')}
                  style={{
                    height: 46, borderRadius: 12, border: `1px solid ${BORDER}`, background: PANEL,
                    color: CREAM, fontSize: 14, fontWeight: 700, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                  }}>
                  <Plus size={16} color={GOLD} /> Add More Items
                </button>
                {cart.length > 0 && (
                  <button type="button" onClick={handleCancelOrderAndRestart}
                    style={{
                      height: 44, borderRadius: 12, cursor: 'pointer',
                      border: `1px solid ${confirmRestart ? '#ef4444' : 'rgba(239,68,68,0.4)'}`,
                      background: confirmRestart ? '#dc2626' : 'rgba(220,38,38,0.12)',
                      color: confirmRestart ? '#fff' : '#fca5a5',
                      fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                    }}>
                    <Ban size={15} /> {confirmRestart ? 'Tap Again to Clear All' : 'Cancel & Start Over'}
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* 4. COMPLETE PAYMENT PAGE (ALL METHODS + CANCEL PAYMENT) */}
        {effectiveView === 'pay' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* Top Payment Sub-Bar */}
            <div style={{
              height: 58, flexShrink: 0, padding: '0 22px', background: '#161613',
              borderBottom: `1px solid ${BORDER}`,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            }}>
              <button type="button" onClick={handleCancelPayment}
                style={{
                  height: 38, padding: '0 14px', borderRadius: 10, border: `1px solid ${BORDER}`,
                  background: PANEL, color: CREAM, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                }}>
                <ArrowLeft size={15} /> Back to Bag
              </button>

              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <span style={{ fontSize: 12, letterSpacing: '0.16em', color: GOLD, textTransform: 'uppercase', fontWeight: 700 }}>Payable</span>
                <span style={{ fontSize: 28, fontWeight: 900, color: CREAM }}>{inr(totals.netPayable)}</span>
              </div>

              <button type="button" onClick={handleCancelPayment}
                style={{
                  height: 38, padding: '0 14px', borderRadius: 10, cursor: 'pointer',
                  border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(220,38,38,0.14)',
                  color: '#fca5a5', fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6,
                }}>
                <X size={15} /> Cancel Payment
              </button>
            </div>

            {/* 2-Column Payment Body */}
            <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '320px 1fr', overflow: 'hidden' }}>
              {/* Left: All Payment Methods */}
              <div style={{ background: '#161613', borderRight: `1px solid ${BORDER}`, padding: 18, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
                <div style={{ fontSize: 11.5, letterSpacing: '0.16em', color: MUTED, textTransform: 'uppercase', fontWeight: 700, marginBottom: 2 }}>Select Method</div>
                {paymentOptions.map(({ id, label, sub, Icon }) => {
                  const sel = payViewMethod === id;
                  return (
                    <button key={id} type="button" onClick={() => handleSelectPayment(id)}
                      style={{
                        padding: '14px 16px', borderRadius: 14, cursor: 'pointer', textAlign: 'left',
                        border: `2px solid ${sel ? GOLD : BORDER}`,
                        background: sel ? 'rgba(201,169,110,0.16)' : PANEL,
                        color: CREAM, display: 'flex', alignItems: 'center', gap: 13,
                      }}>
                      <div style={{
                        width: 42, height: 42, borderRadius: 11, flexShrink: 0,
                        background: sel ? GOLD : 'rgba(255,255,255,0.06)',
                        color: sel ? DARK : GOLD,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <Icon size={21} />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800 }}>{label}</div>
                        <div style={{ fontSize: 11.5, color: sel ? GOLD : MUTED, marginTop: 1 }}>{sub}</div>
                      </div>
                    </button>
                  );
                })}

                <div style={{ marginTop: 'auto', paddingTop: 12 }}>
                  <button type="button" onClick={handleCancelOrderAndRestart}
                    style={{
                      width: '100%', height: 44, borderRadius: 12, cursor: 'pointer',
                      border: `1px solid ${confirmRestart ? '#ef4444' : 'rgba(239,68,68,0.4)'}`,
                      background: confirmRestart ? '#dc2626' : 'rgba(220,38,38,0.1)',
                      color: confirmRestart ? '#fff' : '#fca5a5',
                      fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                    }}>
                    <RotateCcw size={14} /> {confirmRestart ? 'Confirm Start Over?' : 'Cancel Order & Restart'}
                  </button>
                </div>
              </div>

              {/* Right: Active Payment Panel */}
              <div style={{ padding: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', overflowY: 'auto' }}>
                {/* UPI QR & Counter Stand QR */}
                {(payViewMethod === 'upi' || payViewMethod === 'stand_qr') && (
                  <div style={{ width: '100%', maxWidth: 820, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'center' }}>
                    <div style={{ background: CREAM, color: DARK, borderRadius: 24, border: `3px solid ${GOLD}`, padding: 22, textAlign: 'center' }}>
                      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8c6d46' }}>
                        {payViewMethod === 'stand_qr' ? 'Counter Stand UPI QR' : 'Direct UPI · 0% Fee'}
                      </div>
                      <div style={{ fontSize: 34, fontWeight: 900, margin: '4px 0' }}>
                        {payViewMethod === 'stand_qr'
                          ? (totals.netPayable > 0 ? inr(totals.netPayable) : 'Any Amount')
                          : inr(youpi?.amount ?? totals.netPayable)}
                      </div>

                      {((payViewMethod === 'stand_qr' ? standQr?.qrSvg : youpi?.qrSvg) || standQr?.qrSvg) ? (
                        <div
                          style={{ width: 264, height: 264, margin: '10px auto', padding: 10, background: '#fff', borderRadius: 15, border: '2px solid #e6e0d8' }}
                          dangerouslySetInnerHTML={{
                            __html: ((payViewMethod === 'stand_qr' ? standQr?.qrSvg : youpi?.qrSvg) || standQr?.qrSvg)
                              .replace('<svg ', '<svg style="width:100%;height:100%;display:block" '),
                          }}
                        />
                      ) : (
                        <div style={{ width: 250, height: 250, margin: '12px auto', background: '#f5f0e8', borderRadius: 15, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#6b655c' }}>
                          <QrCode size={48} color={GOLD} />
                          <span style={{ fontSize: 13.5, fontWeight: 700 }}>Tap below to load QR</span>
                          <button type="button" onClick={() => handleRegenerateUpi()}
                            style={{ height: 40, padding: '0 18px', borderRadius: 10, border: 'none', background: DARK, color: GOLD, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <RefreshCw size={14} /> Generate QR
                          </button>
                        </div>
                      )}

                      {(youpi?.payeeVpa || standQr?.payeeVpa) && (
                        <button type="button" onClick={() => copyVpa(payViewMethod === 'stand_qr' ? standQr?.payeeVpa : (youpi?.payeeVpa || standQr?.payeeVpa))}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f2ede6', border: '1px solid #d4c4b0', padding: '6px 13px', borderRadius: 99, fontSize: 12.5, fontWeight: 700, color: DARK, cursor: 'pointer' }}>
                          {copiedVpa ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
                          {payViewMethod === 'stand_qr' ? standQr?.payeeVpa : (youpi?.payeeVpa || standQr?.payeeVpa)}
                        </button>
                      )}
                      <div style={{ fontSize: 10.5, color: '#5a5750', fontWeight: 700, marginTop: 9, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                        GPay · PhonePe · Paytm · BHIM · CRED
                      </div>
                    </div>

                    {/* Right Action Controls */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${BORDER}`, padding: 18 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 800, color: GOLD, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
                            {youpi ? 'Auto-Detect Active' : 'Scan & Pay'}
                          </span>
                          {youpi && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(22,163,74,0.18)', color: '#4ade80', padding: '4px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700 }}>
                              <Clock size={12} /> {fmtTimer(qrCountdown)}
                            </span>
                          )}
                        </div>
                        {youpi && (
                          <div style={{ fontSize: 13.5, color: MUTED, marginBottom: 12 }}>
                            Ref: <strong style={{ fontFamily: 'monospace', color: GOLD }}>{youpi.orderRef}</strong> · <strong style={{ color: CREAM }}>{youpi.status}</strong>
                          </div>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                          <button type="button" onClick={() => youpi && sendCfdCustomerAction({ type: 'PAYMENT_DONE', sessionId: youpi.sessionId })}
                            disabled={!youpi}
                            style={{ height: 50, borderRadius: 12, border: 'none', background: youpi ? GOLD : '#33312b', color: youpi ? DARK : MUTED, fontSize: 15, fontWeight: 800, cursor: youpi ? 'pointer' : 'not-allowed' }}>
                            ✓ I Have Paid
                          </button>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
                            <button type="button" onClick={() => setShowUtrPad((s) => !s)} disabled={!youpi}
                              style={{ height: 44, borderRadius: 11, border: `1px solid ${GOLD}`, background: 'transparent', color: CREAM, fontSize: 13, fontWeight: 700, cursor: youpi ? 'pointer' : 'not-allowed' }}>
                              Enter UTR
                            </button>
                            <button type="button" onClick={() => handleRegenerateUpi()}
                              style={{ height: 44, borderRadius: 11, border: `1px solid ${BORDER}`, background: '#262520', color: CREAM, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                              <RefreshCw size={14} color={GOLD} /> New QR
                            </button>
                          </div>
                          <button type="button" onClick={handleCancelPayment}
                            style={{ height: 42, borderRadius: 11, border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(220,38,38,0.12)', color: '#fca5a5', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                            ✕ Cancel Payment
                          </button>
                        </div>
                      </div>

                      {showUtrPad && youpi && (
                        <div style={{ background: PANEL, borderRadius: 18, border: `1px solid ${GOLD}`, padding: 14 }}>
                          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                            <div style={{ flex: 1, height: 42, borderRadius: 9, background: '#11110f', border: `1px solid ${BORDER}`, padding: '0 12px', display: 'flex', alignItems: 'center', fontFamily: 'monospace', fontSize: 18, color: GOLD }}>
                              {utrInput || '000000000000'}
                            </div>
                            <button type="button" onClick={() => setUtrInput((u) => u.slice(0, -1))}
                              style={{ width: 46, height: 42, borderRadius: 9, border: `1px solid ${BORDER}`, background: '#282722', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Delete size={17} /></button>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
                            {['1','2','3','4','5','6','7','8','9','0'].map((d) => (
                              <button key={d} type="button" onClick={() => setUtrInput((u) => (u.length < 18 ? u + d : u))}
                                style={{ height: 42, borderRadius: 8, border: `1px solid ${BORDER}`, background: '#262520', color: CREAM, fontSize: 17, fontWeight: 800, cursor: 'pointer' }}>{d}</button>
                            ))}
                            <button type="button" onClick={handleSubmitUtr}
                              style={{ gridColumn: 'span 2', height: 42, borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>Submit</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* CARD PAYMENT */}
                {payViewMethod === 'card' && (
                  <div style={{ maxWidth: 460, width: '100%', background: PANEL, border: `1.5px solid ${GOLD}`, borderRadius: 24, padding: '38px 30px', textAlign: 'center' }}>
                    <div style={{ width: 82, height: 82, borderRadius: 22, background: 'rgba(201,169,110,0.14)', border: `1.5px solid ${GOLD}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
                      <CreditCard size={40} color={GOLD} />
                    </div>
                    <div style={{ fontSize: 12, letterSpacing: '0.2em', color: GOLD, textTransform: 'uppercase', fontWeight: 800 }}>Card Payment</div>
                    <div style={{ fontSize: 44, fontWeight: 900, margin: '8px 0' }}>{inr(totals.netPayable)}</div>
                    <div style={{ fontSize: 14.5, color: MUTED, marginBottom: 24 }}>Tap, insert, or swipe your card on the counter terminal</div>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="button" onClick={() => handleSelectPayment('upi')}
                        style={{ flex: 1, height: 48, borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontWeight: 800, cursor: 'pointer' }}>
                        Use UPI Instead
                      </button>
                      <button type="button" onClick={handleCancelPayment}
                        style={{ flex: 1, height: 48, borderRadius: 12, border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(220,38,38,0.12)', color: '#fca5a5', fontWeight: 700, cursor: 'pointer' }}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* CASH PAYMENT */}
                {payViewMethod === 'cash' && (
                  <div style={{ maxWidth: 460, width: '100%', background: PANEL, border: `1.5px solid ${GOLD}`, borderRadius: 24, padding: '38px 30px', textAlign: 'center' }}>
                    <div style={{ width: 82, height: 82, borderRadius: 22, background: 'rgba(22,163,74,0.15)', border: '1.5px solid #22c55e', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
                      <Banknote size={42} color="#4ade80" />
                    </div>
                    <div style={{ fontSize: 12, letterSpacing: '0.2em', color: '#4ade80', textTransform: 'uppercase', fontWeight: 800 }}>Cash at Counter</div>
                    <div style={{ fontSize: 44, fontWeight: 900, margin: '8px 0' }}>{inr(totals.netPayable)}</div>
                    <div style={{ fontSize: 14.5, color: MUTED, marginBottom: 24 }}>Please hand cash to the cashier to complete your order</div>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="button" onClick={() => handleSelectPayment('upi')}
                        style={{ flex: 1, height: 48, borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontWeight: 800, cursor: 'pointer' }}>
                        Pay via UPI QR
                      </button>
                      <button type="button" onClick={handleCancelPayment}
                        style={{ flex: 1, height: 48, borderRadius: 12, border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(220,38,38,0.12)', color: '#fca5a5', fontWeight: 700, cursor: 'pointer' }}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* SPLIT PAYMENT */}
                {payViewMethod === 'split' && (
                  <div style={{ maxWidth: 520, width: '100%', background: PANEL, border: `1.5px solid ${GOLD}`, borderRadius: 24, padding: '30px 28px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                      <div>
                        <div style={{ fontSize: 12, letterSpacing: '0.18em', color: GOLD, textTransform: 'uppercase', fontWeight: 800 }}>Split Payment</div>
                        <div style={{ fontSize: 32, fontWeight: 900, marginTop: 2 }}>{inr(totals.netPayable)}</div>
                      </div>
                      <Split size={34} color={GOLD} />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginBottom: 18 }}>
                      {(splitPayments.length ? splitPayments : [{ method: 'cash', amount: 0 }, { method: 'upi', amount: 0 }]).map((sp, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#141411', border: `1px solid ${BORDER}`, borderRadius: 12, padding: '12px 16px' }}>
                          <span style={{ textTransform: 'uppercase', fontWeight: 800, fontSize: 14, color: GOLD }}>{sp.method}</span>
                          <span style={{ fontSize: 20, fontWeight: 900, color: CREAM }}>{inr(sp.amount || 0)}</span>
                        </div>
                      ))}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 4px', borderTop: `1px solid ${BORDER}`, fontSize: 14, marginBottom: 18 }}>
                      <span style={{ color: MUTED }}>Remaining Balance</span>
                      <span style={{ fontWeight: 900, color: splitRemaining > 0.01 ? '#fbbf24' : '#4ade80' }}>{inr(splitRemaining)}</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <button type="button" onClick={() => handleRegenerateUpi(splitRemaining > 0 ? splitRemaining : totals.netPayable)}
                        style={{ height: 50, borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontSize: 14.5, fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                        <QrCode size={18} /> Show UPI QR for {inr(splitRemaining > 0 ? splitRemaining : totals.netPayable)}
                      </button>
                      <button type="button" onClick={handleCancelPayment}
                        style={{ height: 44, borderRadius: 12, border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(220,38,38,0.12)', color: '#fca5a5', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
                        Cancel Split Payment
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Hidden WebRTC audio output */}
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      {/* ── LIVE VOICE CALL OVERLAY ── */}
      {voiceStatus !== 'idle' && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(12,12,10,0.88)', backdropFilter: 'blur(12px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
        }}>
          <div style={{
            width: '100%', maxWidth: 440, textAlign: 'center',
            background: PANEL, border: `2px solid ${GOLD}`, borderRadius: 28, padding: '36px 30px',
          }}>
            <div style={{
              width: 90, height: 90, borderRadius: '50%',
              background: voiceStatus === 'connected' ? 'rgba(22,163,74,0.2)' : 'rgba(201,169,110,0.16)',
              border: `3px solid ${voiceStatus === 'connected' ? '#22c55e' : GOLD}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px',
            }}>
              <Phone size={40} color={voiceStatus === 'connected' ? '#22c55e' : GOLD} />
            </div>
            <div style={{ fontSize: 11.5, letterSpacing: '0.24em', textTransform: 'uppercase', color: GOLD, fontWeight: 700 }}>
              {voiceStatus === 'ringing' ? 'Calling Staff...' : voiceStatus === 'connecting' ? 'Connecting...' : voiceStatus === 'connected' ? 'Connected' : 'Call Ended'}
            </div>
            <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 34, fontWeight: 700, color: CREAM, margin: '6px 0 4px' }}>
              {voiceCall?.pickedBy?.name || voiceCall?.assignedStaff?.[0]?.name || 'Store Assistant'}
            </h2>
            {voiceCall?.pickedBy?.employeeCode && (
              <div style={{ fontSize: 12.5, color: MUTED, marginBottom: 10 }}>ID: {voiceCall.pickedBy.employeeCode}</div>
            )}
            {voiceStatus === 'connected' && (
              <div style={{ display: 'inline-block', padding: '5px 14px', borderRadius: 99, background: 'rgba(22,163,74,0.2)', color: '#4ade80', fontFamily: 'monospace', fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                {fmtTimer(voiceElapsed)}
              </div>
            )}
            {voiceError && <div style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 12 }}>{voiceError}</div>}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginTop: 10 }}>
              {voiceStatus === 'connected' && (
                <button type="button" onClick={() => setVoiceMuted(voiceRef.current?.toggleMute() || false)}
                  style={{ width: 60, height: 60, borderRadius: '50%', border: `1.5px solid ${BORDER}`, background: voiceMuted ? '#d97706' : '#2a2a26', color: CREAM, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {voiceMuted ? <MicOff size={23} /> : <Mic size={23} />}
                </button>
              )}
              <button type="button" onClick={() => { voiceRef.current?.endCall('customer_ended'); setVoiceStatus('idle'); setVoiceCall(null); setHelpSent(false); }}
                style={{ width: 60, height: 60, borderRadius: '50%', border: 'none', background: '#dc2626', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <PhoneOff size={25} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── VARIANT PICKER MODAL ── */}
      {variantModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 520, background: PANEL, border: `2px solid ${GOLD}`, borderRadius: 22, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${BORDER}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 19, fontWeight: 800, color: CREAM }}>{variantModal.title || variantModal.name}</div>
                <div style={{ fontSize: 12.5, color: GOLD, marginTop: 2 }}>Choose Size</div>
              </div>
              <button type="button" onClick={() => setVariantModal(null)} style={{ width: 40, height: 40, borderRadius: 99, border: 'none', background: 'rgba(255,255,255,0.1)', color: CREAM, cursor: 'pointer' }}><X size={19} /></button>
            </div>
            <div style={{ padding: 20 }}>
              {(() => {
                const vars = Array.isArray(variantModal.variants) ? variantModal.variants : [];
                const colors = Array.from(new Set(vars.map((v) => v.color).filter(Boolean)));
                const visibleVars = pickedColor ? vars.filter((v) => v.color === pickedColor) : vars;
                if (!vars.length) {
                  return (
                    <button type="button" onClick={() => handleAddVariant(variantModal, null)}
                      style={{ width: '100%', height: 54, borderRadius: 12, border: 'none', background: GOLD, color: DARK, fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>
                      Add to Bag — {inr(variantModal.selling_price ?? variantModal.price ?? 0)}
                    </button>
                  );
                }
                return (
                  <>
                    {colors.length > 0 && (
                      <div style={{ marginBottom: 14 }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {colors.map((c) => (
                            <button key={c} type="button" onClick={() => setPickedColor(c)}
                              style={{ height: 42, padding: '0 15px', borderRadius: 10, border: `1.5px solid ${pickedColor === c ? GOLD : BORDER}`, background: pickedColor === c ? GOLD : '#262520', color: pickedColor === c ? DARK : CREAM, fontWeight: 700, cursor: 'pointer' }}>{c}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 9 }}>
                      {visibleVars.map((v) => {
                        const out = Number(v.stock || 0) <= 0;
                        return (
                          <button key={v.id} type="button" disabled={out} onClick={() => handleAddVariant(variantModal, v)}
                            style={{
                              height: 56, borderRadius: 12, cursor: out ? 'not-allowed' : 'pointer',
                              border: `1.5px solid ${out ? '#3a3a35' : GOLD}`,
                              background: out ? '#1a1a18' : 'rgba(201,169,110,0.12)',
                              color: out ? '#6b6760' : CREAM, fontWeight: 800, fontSize: 15,
                            }}>
                            {v.size || 'STD'}
                            <div style={{ fontSize: 10, fontWeight: 600, color: out ? '#ef4444' : GOLD, marginTop: 2 }}>{out ? 'Out' : `${v.stock}`}</div>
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

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  X, Copy, Check, ShieldCheck, Clock, Loader2, AlertTriangle,
  Smartphone, CheckCircle2, RefreshCw, Ban, Users, Lock,
  Sparkles, BadgeCheck, ArrowRight, Hash, PhoneCall,
} from 'lucide-react';
import api from '../utils/api';
import toast from 'react-hot-toast';
import BrandLogo from './BrandLogo';

function formatTimer(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const APP_STYLES = {
  'google-pay': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', dot: '#2563eb' },
  phonepe: { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe', dot: '#7c3aed' },
  paytm: { bg: '#ecfeff', color: '#0e7490', border: '#a5f3fc', dot: '#06b6d4' },
  bhim: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', dot: '#10b981' },
  'amazon-pay': { bg: '#fffbeb', color: '#b45309', border: '#fde68a', dot: '#f59e0b' },
  cred: { bg: '#f8fafc', color: '#0f172a', border: '#cbd5e1', dot: '#334155' },
};

function StepBar({ status }) {
  const step =
    ['RECONCILED', 'SUCCESS'].includes(status) ? 3
      : ['PROCESSING', 'MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(status) ? 2
        : 1;
  const items = [
    { n: 1, label: 'Scan / App' },
    { n: 2, label: 'Verifying' },
    { n: 3, label: 'Confirmed' },
  ];
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
      {items.map((it, idx) => {
        const done = step > it.n || (step === 3 && it.n === 3);
        const active = step === it.n && !done;
        return (
          <div key={it.n} style={{ display: 'flex', alignItems: 'center', flex: idx < items.length - 1 ? 1 : 'none', gap: 6 }}>
            <div style={{
              width: 22, height: 22, borderRadius: '50%', fontSize: 11, fontWeight: 800,
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              background: done ? '#16a34a' : active ? '#0F2142' : '#e2e8f0',
              color: done || active ? '#fff' : '#64748b',
            }}>
              {done ? <Check size={12} strokeWidth={3} /> : it.n}
            </div>
            <span style={{
              fontSize: 11, fontWeight: done || active ? 700 : 500, whiteSpace: 'nowrap',
              color: done ? '#15803d' : active ? '#0F2142' : '#64748b',
            }}>
              {it.label}
            </span>
            {idx < items.length - 1 && (
              <div style={{ flex: 1, height: 2, borderRadius: 2, margin: '0 8px', background: step > it.n ? '#16a34a' : '#e2e8f0' }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function YoupiPaymentModal({
  open,
  sessionId,
  initialSession = null,
  isPos = false,
  onOutcome,
  onClose,
}) {
  const [session, setSession] = useState(initialSession);
  const [loading, setLoading] = useState(!initialSession);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(initialSession?.timeRemainingSeconds || 0);
  const [copiedKey, setCopiedKey] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [showUtrForm, setShowUtrForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const outcomeFiredRef = useRef(false);

  const brand = session?.branding || {
    appName: 'SHIV NOVELTY NX',
    primaryColor: '#0F2142',
    accentColor: '#9D174D',
    logoUrl: '',
    supportEmail: 'support@shivnoveltynx.com',
    supportPhone: '+91 79846 26447',
    trustBadgeText: 'SHIV NOVELTY NX Verified Direct UPI',
    footerGuarantee: '100% Secure Online UPI Payment · Zero Gateway Fee',
    hidePoweredBy: true,
  };

  const primary = brand.primaryColor || '#0F2142';
  const accent = brand.accentColor || '#9D174D';

  const fetchState = useCallback(async () => {
    if (!sessionId) return;
    try {
      const r = await api.get(`/youpi/sessions/${encodeURIComponent(sessionId)}/state`);
      const next = r.data;
      setSession(next);
      setSecondsLeft(Number(next.timeRemainingSeconds || 0));
      setError('');

      if (next.isTerminal && !outcomeFiredRef.current) {
        outcomeFiredRef.current = true;
        if (typeof onOutcome === 'function') {
          onOutcome(next);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to reach payment gateway');
    } finally {
      setLoading(false);
    }
  }, [sessionId, onOutcome]);

  useEffect(() => {
    if (!open || !sessionId) return;
    outcomeFiredRef.current = false;
    setShowUtrForm(false);
    setUtrInput('');
    if (initialSession && initialSession.sessionId === sessionId) {
      setSession(initialSession);
      setSecondsLeft(Number(initialSession.timeRemainingSeconds || 0));
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetchState();
  }, [open, sessionId, initialSession, fetchState]);

  useEffect(() => {
    if (!open || !sessionId || session?.isTerminal) return;
    const intervalMs = session?.status === 'PROCESSING' ? 1500 : 2500;
    const poll = setInterval(fetchState, intervalMs);
    return () => clearInterval(poll);
  }, [open, sessionId, session?.status, session?.isTerminal, fetchState]);

  useEffect(() => {
    if (!open || !session || session.isTerminal) return;
    if (session.status !== 'ACTIVE' && session.status !== 'PROCESSING') return;
    const t = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [open, session?.status, session?.isTerminal]);

  if (!open) return null;

  const copyText = (key, text, label) => {
    navigator.clipboard?.writeText(String(text)).then(() => {
      setCopiedKey(key);
      toast.success(`${label} copied`);
      setTimeout(() => setCopiedKey(''), 1800);
    }).catch(() => {});
  };

  const handlePaymentDone = async () => {
    setSubmitting(true);
    try {
      const r = await api.post(`/youpi/sessions/${encodeURIComponent(sessionId)}/payment-done`);
      setSession(r.data);
      setSecondsLeft(Number(r.data.timeRemainingSeconds || 30));
      toast.success('Checking for your bank credit confirmation...');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not start verification');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUtr = async (e) => {
    e?.preventDefault();
    const clean = utrInput.trim();
    if (!clean || clean.length < 6) {
      return toast.error('Please enter your 12-digit UTR / UPI reference number');
    }
    setSubmitting(true);
    try {
      const r = await api.post(`/youpi/sessions/${encodeURIComponent(sessionId)}/submit-utr`, { utr: clean });
      setSession(r.data);
      toast.success('UTR submitted! Confirming your payment shortly.');
      if (!outcomeFiredRef.current && typeof onOutcome === 'function') {
        outcomeFiredRef.current = true;
        onOutcome(r.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit UTR');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePosConfirm = async () => {
    setSubmitting(true);
    try {
      const r = await api.post(`/youpi/pos/${encodeURIComponent(sessionId)}/confirm-counter`, {
        decision: 'verified',
        utr: utrInput.trim() || null,
        note: 'Confirmed received at counter',
      });
      setSession(r.data.session);
      toast.success('UPI payment confirmed!');
      if (!outcomeFiredRef.current && typeof onOutcome === 'function') {
        outcomeFiredRef.current = true;
        onOutcome(r.data.session);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Confirmation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (session?.isTerminal) {
      onClose?.();
      return;
    }
    if (!window.confirm('Cancel this online UPI payment session?')) return;
    setSubmitting(true);
    try {
      const r = await api.post(`/youpi/sessions/${encodeURIComponent(sessionId)}/cancel`, {
        reason: isPos ? 'Cashier cancelled QR' : 'Customer cancelled checkout',
      });
      setSession(r.data);
      if (!outcomeFiredRef.current && typeof onOutcome === 'function') {
        outcomeFiredRef.current = true;
        onOutcome(r.data);
      }
      onClose?.();
    } catch {
      onClose?.();
    } finally {
      setSubmitting(false);
    }
  };

  const health = session?.serverHealth;
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const timerUrgent = secondsLeft <= 60;
  const timerWarn = secondsLeft > 60 && secondsLeft <= 120;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12,
      overflowY: 'auto',
    }}>
      <style>{`
        @keyframes snnxPayPop { from { opacity: 0; transform: translateY(14px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes snnxSpin { to { transform: rotate(360deg); } }
        @keyframes snnxPulse { 0%,100% { opacity: 1; } 50% { opacity: .45; } }
      `}</style>

      <div style={{
        width: '100%', maxWidth: 460,
        background: '#ffffff', borderRadius: 18, overflow: 'hidden',
        border: '1px solid rgba(15,33,66,0.12)',
        boxShadow: '0 30px 90px rgba(15, 23, 42, 0.45)',
        animation: 'snnxPayPop 0.22s ease',
      }}>
        {/* Branded Navy Header with Magenta Accent Strip */}
        <div style={{
          background: primary,
          borderBottom: `3px solid ${accent}`,
          color: '#ffffff', padding: '16px 18px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {brand.logoUrl ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img src={brand.logoUrl} alt={brand.appName}
                  style={{ height: 34, width: 'auto', maxWidth: 120, objectFit: 'contain', background: '#fff', borderRadius: 6, padding: 3 }} />
                <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.01em' }}>{brand.appName}</div>
              </div>
            ) : (
              <BrandLogo variant="light" size="sm" subtitle="Verified Online Payment" />
            )}
          </div>

          <button onClick={handleCancel} aria-label="Close payment window"
            style={{
              width: 32, height: 32, borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.1)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', flexShrink: 0,
            }}>
            <X size={16} />
          </button>
        </div>

        {/* Step Progress Indicator */}
        {session && !loading && <StepBar status={session.status} />}

        {/* Order Amount Strip */}
        {session && (
          <div style={{
            background: '#ffffff', padding: '14px 20px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10.5, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>
                Order Reference
              </div>
              <div style={{ fontSize: 13, fontWeight: 800, color: primary, fontFamily: 'ui-monospace, monospace', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {session.orderRef}
              </div>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4,
                fontSize: 10, fontWeight: 700, color: '#15803d',
                background: '#dcfce7', padding: '2px 7px', borderRadius: 99,
              }}>
                <Sparkles size={10} /> 0% Fee · Direct UPI
              </span>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 10.5, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>
                Amount Payable
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, color: primary, letterSpacing: '-0.02em', lineHeight: 1.15, marginTop: 1 }}>
                ₹{Number(session.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div style={{ padding: '18px 20px', maxHeight: '72vh', overflowY: 'auto' }}>
          {loading ? (
            <div style={{ padding: '44px 12px', textAlign: 'center', color: '#64748b' }}>
              <Loader2 size={30} color={primary} style={{ animation: 'snnxSpin 0.9s linear infinite', margin: '0 auto 12px' }} />
              <p style={{ fontSize: 13.5, fontWeight: 600, color: primary }}>Generating your secure UPI QR...</p>
              <p style={{ fontSize: 12, marginTop: 4 }}>Connecting to {brand.appName} payment desk</p>
            </div>
          ) : error && !session ? (
            <div style={{ padding: '26px 12px', textAlign: 'center' }}>
              <AlertTriangle size={32} color="#dc2626" style={{ margin: '0 auto 10px' }} />
              <p style={{ fontSize: 13.5, fontWeight: 600, color: '#991b1b', marginBottom: 14 }}>{error}</p>
              <button onClick={fetchState} style={{
                padding: '9px 20px', borderRadius: 9, background: primary, color: '#fff',
                border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700,
                display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
                <RefreshCw size={14} /> Try Again
              </button>
            </div>
          ) : session?.status === 'QUEUED' ? (
            /* ── QUEUE WAIT VIEW ── */
            <div style={{ textAlign: 'center', padding: '18px 6px' }}>
              <div style={{
                width: 62, height: 62, borderRadius: '50%', background: '#eff6ff',
                border: `2px solid ${primary}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 14px',
              }}>
                <Users size={28} color={primary} />
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: primary, marginBottom: 6 }}>Almost Your Turn</h3>
              <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.55, marginBottom: 16 }}>
                To keep every payment 100% accurate with zero mix-ups, your QR will appear automatically in a moment.
              </p>
              <div style={{
                background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12,
                padding: '14px 18px', display: 'flex', justifyContent: 'space-around', marginBottom: 18,
              }}>
                <div>
                  <div style={{ fontSize: 10.5, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>Position</div>
                  <div style={{ fontSize: 28, fontWeight: 900, color: primary }}>#{session.queuePosition}</div>
                </div>
                <div style={{ width: 1, background: '#cbd5e1' }} />
                <div>
                  <div style={{ fontSize: 10.5, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>Est. Wait</div>
                  <div style={{ fontSize: 28, fontWeight: 900, color: accent }}>{formatTimer(secondsLeft)}</div>
                </div>
              </div>
              <button onClick={handleCancel} style={{
                background: '#fff', border: '1px solid #cbd5e1', color: '#475569',
                padding: '9px 20px', borderRadius: 9, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
              }}>
                Cancel Payment
              </button>
            </div>
          ) : session?.status === 'PROCESSING' ? (
            /* ── VERIFICATION TIMER VIEW ── */
            <div style={{ textAlign: 'center', padding: '16px 4px' }}>
              <div style={{
                width: 72, height: 72, borderRadius: '50%', background: '#fdf2f8',
                border: `3px solid ${accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 14px',
              }}>
                <Loader2 size={32} color={accent} style={{ animation: 'snnxSpin 1.1s linear infinite' }} />
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: primary, marginBottom: 5 }}>Verifying Your Payment</h3>
              <p style={{ fontSize: 13, color: '#475569', marginBottom: 14, lineHeight: 1.5 }}>
                Checking bank credit alert for <strong>₹{Number(session.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </p>
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                background: primary, color: '#fff', padding: '8px 18px', borderRadius: 99,
                fontSize: 16, fontWeight: 800, fontFamily: 'ui-monospace, monospace', marginBottom: 18,
              }}>
                <Clock size={15} color="#f9a8d4" /> {formatTimer(secondsLeft)}
              </div>

              <div style={{
                background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12,
                padding: 14, textAlign: 'left',
              }}>
                <p style={{ fontSize: 12.5, fontWeight: 700, color: primary, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Hash size={13} color={accent} /> Speed up verification with your 12-digit UTR:
                </p>
                <form onSubmit={handleSubmitUtr} style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="e.g. 432198765432"
                    style={{
                      flex: 1, padding: '10px 12px', fontSize: 13, fontFamily: 'ui-monospace, monospace',
                      border: '1.5px solid #cbd5e1', borderRadius: 9, background: '#fff', outline: 'none',
                    }}
                  />
                  <button type="submit" disabled={submitting} style={{
                    padding: '10px 16px', borderRadius: 9, border: 'none',
                    background: primary, color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                  }}>
                    {submitting ? '...' : 'Submit'}
                  </button>
                </form>
              </div>
              {isPos && (
                <button onClick={handlePosConfirm} disabled={submitting} style={{
                  width: '100%', marginTop: 12, padding: '12px', borderRadius: 10, border: 'none',
                  background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13.5, cursor: 'pointer',
                }}>
                  ✓ Cashier: Confirm Payment Received
                </button>
              )}
            </div>
          ) : session?.status === 'ACTIVE' ? (
            /* ── ACTIVE QR PAYMENT VIEW ── */
            <div>
              {/* Timer + Live Status */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '5px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700,
                  background: timerUrgent ? '#fef2f2' : timerWarn ? '#fffbeb' : '#f1f5f9',
                  color: timerUrgent ? '#dc2626' : timerWarn ? '#b45309' : primary,
                  border: `1px solid ${timerUrgent ? '#fecaca' : timerWarn ? '#fde68a' : '#e2e8f0'}`,
                }}>
                  <Clock size={13} /> Valid for <span style={{ fontFamily: 'ui-monospace, monospace' }}>{formatTimer(secondsLeft)}</span>
                </div>
                {health && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700,
                    color: health.tier === 'GREEN' ? '#15803d' : '#92400e',
                    background: health.tier === 'GREEN' ? '#f0fdf4' : '#fffbeb',
                    border: `1px solid ${health.tier === 'GREEN' ? '#bbf7d0' : '#fde68a'}`,
                    padding: '4px 9px', borderRadius: 99,
                  }}>
                    <span style={{
                      width: 7, height: 7, borderRadius: '50%',
                      background: health.tier === 'GREEN' ? '#22c55e' : '#f59e0b',
                      animation: 'snnxPulse 1.6s ease infinite',
                    }} />
                    {health.label}
                  </div>
                )}
              </div>

              {/* Framed Vector SVG QR Card */}
              <div style={{
                background: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: 16,
                padding: '16px 14px', textAlign: 'center', marginBottom: 14,
              }}>
                <div style={{
                  display: 'inline-block', padding: 12, background: '#ffffff',
                  borderRadius: 14, border: `2px solid ${primary}`,
                  boxShadow: '0 8px 24px rgba(15,33,66,0.08)',
                }}>
                  {session.qrSvg ? (
                    <div
                      style={{ width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      dangerouslySetInnerHTML={{ __html: session.qrSvg.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }}
                    />
                  ) : (
                    <div style={{ width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 12 }}>
                      QR Unavailable
                    </div>
                  )}
                </div>
                <p style={{ fontSize: 12, color: '#475569', marginTop: 10, fontWeight: 600 }}>
                  Scan with any UPI app to pay <strong style={{ color: primary }}>{brand.appName}</strong>
                </p>

                {/* Copy Chips */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => copyText('vpa', session.payeeVpa, 'UPI ID')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '6px 12px', borderRadius: 8, background: '#fff',
                      border: '1px solid #cbd5e1', fontSize: 11.5, fontWeight: 700,
                      fontFamily: 'ui-monospace, monospace', color: primary, cursor: 'pointer',
                    }}>
                    {copiedKey === 'vpa' ? <Check size={12} color="#16a34a" /> : <Copy size={12} color="#64748b" />}
                    {session.payeeVpa}
                  </button>
                  <button type="button" onClick={() => copyText('amt', session.amount, 'Amount')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '6px 11px', borderRadius: 8, background: '#fff',
                      border: '1px solid #cbd5e1', fontSize: 11.5, fontWeight: 800,
                      color: primary, cursor: 'pointer',
                    }}>
                    {copiedKey === 'amt' ? <Check size={12} color="#16a34a" /> : <Copy size={12} color="#64748b" />}
                    ₹{session.amount}
                  </button>
                </div>
              </div>

              {/* UPI App Deep-Links */}
              {session.intentLinks?.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{
                    fontSize: 10.5, fontWeight: 800, color: '#64748b',
                    textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 7,
                    display: 'flex', alignItems: 'center', gap: 5,
                  }}>
                    <Smartphone size={12} color={accent} /> {isMobile ? 'Tap to Open UPI App Directly' : 'Supported UPI Apps'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
                    {session.intentLinks.slice(0, 6).map((p) => {
                      const st = APP_STYLES[p.id] || { bg: '#f8fafc', color: '#0f172a', border: '#cbd5e1', dot: '#64748b' };
                      return (
                        <a key={p.id} href={isMobile ? p.intentUri : session.upiUri}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                            padding: '8px 6px', borderRadius: 9,
                            background: st.bg, color: st.color, border: `1px solid ${st.border}`,
                            fontSize: 11.5, fontWeight: 700, textDecoration: 'none',
                          }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: st.dot, flexShrink: 0 }} />
                          {p.shortName}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Primary Action CTA */}
              {isPos ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="Optional UTR / Ref # (e.g. 432198765432)"
                    style={{
                      width: '100%', padding: '10px 12px', fontSize: 12.5,
                      border: '1.5px solid #cbd5e1', borderRadius: 9, background: '#fff', outline: 'none', boxSizing: 'border-box',
                    }}
                  />
                  <button type="button" onClick={handlePosConfirm} disabled={submitting} style={{
                    width: '100%', padding: '13px', borderRadius: 10, border: 'none',
                    background: '#16a34a', color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer',
                  }}>
                    {submitting ? 'Confirming...' : '✓ Confirm Payment Received'}
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button type="button" onClick={handlePaymentDone} disabled={submitting} style={{
                    width: '100%', padding: '13px 16px', borderRadius: 10, border: 'none',
                    background: accent, color: '#ffffff', fontSize: 13.5, fontWeight: 800,
                    letterSpacing: '0.02em', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    boxShadow: '0 6px 18px rgba(157,23,77,0.28)',
                  }}>
                    {submitting ? (
                      <>
                        <Loader2 size={15} style={{ animation: 'snnxSpin 0.9s linear infinite' }} /> Checking...
                      </>
                    ) : (
                      <>
                        I Have Paid — Verify Payment <ArrowRight size={15} />
                      </>
                    )}
                  </button>

                  {session.allowUtrSubmission !== false && (
                    <>
                      <button type="button" onClick={() => setShowUtrForm((s) => !s)} style={{
                        width: '100%', padding: '9px', borderRadius: 9,
                        border: `1px solid ${primary}33`, background: '#f8fafc', color: primary,
                        fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      }}>
                        {showUtrForm ? 'Hide UTR Entry' : 'Submit 12-Digit UTR / Reference Manually'}
                      </button>

                      {showUtrForm && (
                        <form onSubmit={handleSubmitUtr} style={{
                          display: 'flex', gap: 8, background: '#f1f5f9',
                          padding: 10, borderRadius: 10, border: '1px solid #cbd5e1',
                        }}>
                          <input
                            value={utrInput}
                            onChange={(e) => setUtrInput(e.target.value)}
                            placeholder="12-digit UTR from UPI app"
                            required
                            style={{
                              flex: 1, padding: '9px 11px', fontSize: 12.5,
                              fontFamily: 'ui-monospace, monospace',
                              border: '1.5px solid #cbd5e1', borderRadius: 8, background: '#fff', outline: 'none',
                            }}
                          />
                          <button type="submit" disabled={submitting} style={{
                            padding: '9px 15px', borderRadius: 8, border: 'none',
                            background: primary, color: '#fff', fontSize: 12, fontWeight: 800, cursor: 'pointer',
                          }}>
                            {submitting ? '...' : 'Verify'}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              )}

              <button type="button" onClick={handleCancel} style={{
                width: '100%', marginTop: 10, background: 'none', border: 'none',
                color: '#64748b', fontSize: 12, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline',
              }}>
                Cancel payment
              </button>
            </div>
          ) : (
            /* ── TERMINAL OUTCOME VIEW ── */
            <div style={{ textAlign: 'center', padding: '18px 8px' }}>
              {['RECONCILED', 'SUCCESS'].includes(session?.status) ? (
                <>
                  <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <CheckCircle2 size={38} color="#16a34a" />
                  </div>
                  <h3 style={{ fontSize: 20, fontWeight: 900, color: '#14532d' }}>Payment Confirmed!</h3>
                  <p style={{ fontSize: 13, color: '#475569', marginTop: 6 }}>
                    ₹{Number(session.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} received securely
                    {session.observedUtr || session.customerUtr ? ` · UTR ${session.observedUtr || session.customerUtr}` : ''}
                  </p>
                </>
              ) : ['MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(session?.status) ? (
                <>
                  <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#fdf2f8', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <BadgeCheck size={36} color={accent} />
                  </div>
                  <h3 style={{ fontSize: 19, fontWeight: 900, color: primary }}>Verification In Progress</h3>
                  <p style={{ fontSize: 13, color: '#475569', marginTop: 6, lineHeight: 1.55 }}>
                    {session.customerUtr
                      ? `UTR ${session.customerUtr} received! Our team will confirm your order as soon as the bank credit reflects.`
                      : 'We received your confirmation request. Final bank verification is underway.'}
                  </p>
                </>
              ) : (
                <>
                  <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#fee2e2', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <Ban size={36} color="#dc2626" />
                  </div>
                  <h3 style={{ fontSize: 19, fontWeight: 900, color: '#991b1b' }}>Payment {session?.status}</h3>
                  <p style={{ fontSize: 13, color: '#475569', marginTop: 6, lineHeight: 1.5 }}>
                    {session?.rejectionReason || 'No money was charged to your order. You can retry payment anytime.'}
                  </p>
                </>
              )}

              {(brand.supportPhone || brand.supportEmail) && (
                <div style={{
                  marginTop: 14, padding: '8px 12px', borderRadius: 8, background: '#f8fafc',
                  border: '1px solid #e2e8f0', fontSize: 11.5, color: '#475569',
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                }}>
                  <PhoneCall size={12} color={primary} /> Need help? {brand.supportPhone}
                </div>
              )}

              <div>
                <button type="button" onClick={() => onClose?.()} style={{
                  marginTop: 16, padding: '11px 28px', borderRadius: 10, border: 'none',
                  background: primary, color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer',
                }}>
                  Continue
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Security Guarantee */}
        <div style={{
          background: '#f8fafc', borderTop: '1px solid #e2e8f0',
          padding: '10px 16px', textAlign: 'center',
        }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            fontSize: 11, color: '#334155', fontWeight: 700,
          }}>
            <Lock size={12} color="#16a34a" /> {brand.footerGuarantee}
          </div>
          <div style={{ fontSize: 9.5, color: '#64748b', marginTop: 3 }}>
            <ShieldCheck size={10} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 3 }} />
            Platform Managed by Dinesh Global Enterprises Pvt. Ltd.
          </div>
        </div>
      </div>
    </div>
  );
}

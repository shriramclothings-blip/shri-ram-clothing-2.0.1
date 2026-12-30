import { useState, useEffect, useRef, useCallback } from 'react';
import {
  X, Copy, Check, ShieldCheck, Clock, Loader2, AlertTriangle,
  Smartphone, CheckCircle2, RefreshCw, Ban, Users, Lock,
} from 'lucide-react';
import api from '../utils/api';
import toast from 'react-hot-toast';

function formatTimer(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const APP_STYLES = {
  'google-pay': { bg: '#eef4ff', color: '#1a73e8', border: '#c7dcff' },
  phonepe: { bg: '#f4effc', color: '#5f259f', border: '#d9c5f5' },
  paytm: { bg: '#ebf8ff', color: '#0077b6', border: '#b8e6fe' },
  bhim: { bg: '#eafaf6', color: '#00796b', border: '#b4e8dc' },
  'amazon-pay': { bg: '#fff8ec', color: '#232f3e', border: '#f5d7a3' },
  cred: { bg: '#f3f4f6', color: '#121212', border: '#d1d5db' },
};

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
    appName: 'Shri Ram Clothings',
    primaryColor: '#1a1a18',
    accentColor: '#c9a96e',
    logoUrl: '/logo.png',
    trustBadgeText: 'Shri Ram Clothings Verified Direct UPI',
    footerGuarantee: '100% Secure Direct-to-Bank UPI · Zero Gateway Fee',
    hidePoweredBy: true,
  };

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

  // Real-time polling (every 2.5s while active/queued, every 1.5s while processing!)
  useEffect(() => {
    if (!open || !sessionId || session?.isTerminal) return;
    const intervalMs = session?.status === 'PROCESSING' ? 1500 : 2500;
    const poll = setInterval(fetchState, intervalMs);
    return () => clearInterval(poll);
  }, [open, sessionId, session?.status, session?.isTerminal, fetchState]);

  // Smooth local countdown synced from server-authoritative timeRemainingSeconds
  useEffect(() => {
    if (!open || !session || session.isTerminal) return;
    if (session.status !== 'ACTIVE' && session.status !== 'PROCESSING') return;
    const t = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [open, session?.status, session?.isTerminal]);

  // Escape key closes only if user confirms cancel / already terminal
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
      toast.success('Checking for your bank credit alert...');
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
      toast.success('UTR submitted! Our team will verify and confirm shortly.');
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
        note: 'Confirmed received at POS counter',
      });
      setSession(r.data.session);
      toast.success('POS UPI payment confirmed!');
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
    if (!window.confirm('Cancel this UPI payment session?')) return;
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

  const primary = brand.primaryColor || '#1a1a18';
  const accent = brand.accentColor || '#c9a96e';
  const health = session?.serverHealth;
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(18,18,16,0.72)', backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14,
      overflowY: 'auto',
    }}>
      <div style={{
        width: '100%', maxWidth: 440,
        background: '#faf9f6', borderRadius: 20, overflow: 'hidden',
        border: `1.5px solid ${accent}`,
        boxShadow: '0 28px 80px rgba(0,0,0,0.42)',
        animation: 'fadeInUp 0.2s ease',
      }}>
        {/* Branded Luxury Header */}
        <div style={{
          background: `linear-gradient(135deg, ${primary} 0%, #2c2c29 100%)`,
          color: '#faf9f6', padding: '18px 20px',
          borderBottom: `2px solid ${accent}`,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div style={{
              width: 42, height: 42, borderRadius: 10, background: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden', flexShrink: 0, border: `1px solid ${accent}`,
            }}>
              <img src={brand.logoUrl || '/logo.png'} alt={brand.appName}
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                style={{ width: 34, height: 34, objectFit: 'contain' }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{
                fontFamily: "'Cormorant Garamond', Georgia, serif",
                fontSize: 18, fontWeight: 700, letterSpacing: '0.06em',
                color: '#faf9f6', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                {brand.appName}
              </div>
              <div style={{ fontSize: 10.5, color: accent, letterSpacing: '0.14em', textTransform: 'uppercase', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                <ShieldCheck size={11} /> Direct UPI Checkout
              </div>
            </div>
          </div>

          <button onClick={handleCancel} title="Close"
            style={{
              width: 32, height: 32, borderRadius: 99, border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)', color: '#faf9f6',
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
            }}>
            <X size={16} />
          </button>
        </div>

        {/* Amount Strip */}
        {session && (
          <div style={{
            background: '#f5f0e8', padding: '12px 20px',
            borderBottom: '1px solid #e6e0d8',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ fontSize: 10.5, color: '#8c877e', textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 600 }}>Order Reference</div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: primary, fontFamily: 'monospace', marginTop: 1 }}>{session.orderRef}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 10.5, color: '#8c877e', textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 600 }}>Payable Amount</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: primary, lineHeight: 1.15 }}>₹{Number(session.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div style={{ padding: '18px 20px' }}>
          {loading ? (
            <div style={{ padding: '44px 12px', textAlign: 'center', color: '#8c877e' }}>
              <Loader2 size={28} color={accent} style={{ animation: 'spin 1s linear infinite', margin: '0 auto 10px' }} />
              <p style={{ fontSize: 13 }}>Preparing secure UPI QR...</p>
            </div>
          ) : error && !session ? (
            <div style={{ padding: '24px 12px', textAlign: 'center' }}>
              <AlertTriangle size={28} color="#dc2626" style={{ margin: '0 auto 10px' }} />
              <p style={{ fontSize: 13, color: '#dc2626', marginBottom: 14 }}>{error}</p>
              <button onClick={fetchState} style={{ padding: '8px 18px', borderRadius: 8, background: primary, color: '#fff', border: 'none', cursor: 'pointer', fontSize: 13 }}>
                <RefreshCw size={13} style={{ display: 'inline', marginRight: 6 }} /> Retry
              </button>
            </div>
          ) : session?.status === 'QUEUED' ? (
            /* ── FIFO QUEUE WAIT VIEW ── */
            <div style={{ textAlign: 'center', padding: '18px 8px' }}>
              <div style={{ width: 58, height: 58, borderRadius: '50%', background: '#fef9e7', border: `2px solid ${accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
                <Users size={26} color={accent} />
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: primary, marginBottom: 6 }}>You Are in the Payment Queue</h3>
              <p style={{ fontSize: 12.5, color: '#5a5750', lineHeight: 1.5, marginBottom: 16 }}>
                To ensure zero payment mix-ups, only one customer pays on this UPI account at a time. Your QR will appear automatically!
              </p>
              <div style={{ background: '#f2ede6', borderRadius: 12, padding: '14px 18px', display: 'flex', justifyContent: 'space-around', marginBottom: 16 }}>
                <div>
                  <div style={{ fontSize: 10.5, color: '#8c877e', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Queue Position</div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: primary }}>#{session.queuePosition}</div>
                </div>
                <div style={{ width: 1, background: '#d4c4b0' }} />
                <div>
                  <div style={{ fontSize: 10.5, color: '#8c877e', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Est. Wait</div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: accent }}>{formatTimer(secondsLeft)}</div>
                </div>
              </div>
              <button onClick={handleCancel} style={{ background: 'none', border: '1px solid #d4c4b0', color: '#5a5750', padding: '8px 18px', borderRadius: 8, fontSize: 12, cursor: 'pointer' }}>
                Cancel & Choose Another Method
              </button>
            </div>
          ) : session?.status === 'PROCESSING' ? (
            /* ── 30-SECOND VERIFICATION TIMER VIEW ── */
            <div style={{ textAlign: 'center', padding: '16px 8px' }}>
              <div style={{
                width: 68, height: 68, borderRadius: '50%', background: '#fef9e7',
                border: `3px solid ${accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 14px', position: 'relative',
              }}>
                <Loader2 size={30} color={accent} style={{ animation: 'spin 1.2s linear infinite' }} />
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: primary, marginBottom: 4 }}>Verifying Your Payment...</h3>
              <p style={{ fontSize: 12.5, color: '#5a5750', marginBottom: 14 }}>
                Listening for bank credit alert for <strong>₹{session.amount}</strong>
              </p>
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                background: primary, color: accent, padding: '8px 18px', borderRadius: 99,
                fontSize: 16, fontWeight: 800, fontFamily: 'monospace', marginBottom: 18,
              }}>
                <Clock size={15} /> {formatTimer(secondsLeft)}
              </div>

              <div style={{ background: '#f5f0e8', border: '1px solid #e6e0d8', borderRadius: 12, padding: 14, textAlign: 'left' }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: primary, marginBottom: 8 }}>Already paid? Submit your 12-digit UTR for fast confirmation:</p>
                <form onSubmit={handleSubmitUtr} style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="e.g. 432198765432"
                    style={{ flex: 1, padding: '9px 11px', fontSize: 13, border: '1.5px solid #d4c4b0', borderRadius: 8, background: '#fff', outline: 'none' }}
                  />
                  <button type="submit" disabled={submitting}
                    style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: primary, color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                    {submitting ? '...' : 'Submit'}
                  </button>
                </form>
              </div>
              {isPos && (
                <button onClick={handlePosConfirm} disabled={submitting}
                  style={{ width: '100%', marginTop: 12, padding: '11px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                  ✓ Cashier: Confirm Received on Bank/App
                </button>
              )}
            </div>
          ) : session?.status === 'ACTIVE' ? (
            /* ── ACTIVE QR PAYMENT VIEW ── */
            <div>
              {/* Timer & Observer Health Bar */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '5px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700,
                  background: secondsLeft <= 60 ? '#fef2f2' : '#f2ede6',
                  color: secondsLeft <= 60 ? '#dc2626' : primary,
                  border: `1px solid ${secondsLeft <= 60 ? '#fecaca' : '#e6e0d8'}`,
                }}>
                  <Clock size={13} /> Expires in <span style={{ fontFamily: 'monospace' }}>{formatTimer(secondsLeft)}</span>
                </div>
                {health && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: health.tier === 'GREEN' ? '#15803d' : '#92400e' }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: health.tier === 'GREEN' ? '#22c55e' : '#f59e0b' }} />
                    {health.label}
                  </div>
                )}
              </div>

              {/* Pure Vector SVG QR Box */}
              <div style={{
                background: '#fff', border: '1.5px solid #e6e0d8', borderRadius: 16,
                padding: '16px 14px', textAlign: 'center', marginBottom: 12,
              }}>
                {session.qrSvg ? (
                  <div
                    style={{ width: 210, height: 210, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    dangerouslySetInnerHTML={{ __html: session.qrSvg.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }}
                  />
                ) : (
                  <div style={{ width: 210, height: 210, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 12 }}>
                    QR Unavailable
                  </div>
                )}
                <p style={{ fontSize: 11.5, color: '#5a5750', marginTop: 8, fontWeight: 500 }}>
                  Scan with Google Pay, PhonePe, Paytm, BHIM or any UPI App
                </p>

                {/* Copy UPI ID & Amount */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => copyText('vpa', session.payeeVpa, 'UPI ID')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '6px 11px', borderRadius: 99, background: '#f5f0e8',
                      border: '1px solid #d4c4b0', fontSize: 11.5, fontWeight: 600, color: primary, cursor: 'pointer',
                    }}>
                    {copiedKey === 'vpa' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                    {session.payeeVpa}
                  </button>
                  <button type="button" onClick={() => copyText('amt', session.amount, 'Amount')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '6px 10px', borderRadius: 99, background: '#f5f0e8',
                      border: '1px solid #d4c4b0', fontSize: 11.5, fontWeight: 700, color: primary, cursor: 'pointer',
                    }}>
                    {copiedKey === 'amt' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                    ₹{session.amount}
                  </button>
                </div>
              </div>

              {/* Mobile UPI App Deep-Links */}
              {session.intentLinks?.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#8c877e', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Smartphone size={11} /> {isMobile ? 'Tap to Pay Directly' : 'Quick App Options (Mobile)'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {session.intentLinks.slice(0, 6).map((p) => {
                      const st = APP_STYLES[p.id] || { bg: '#f3f4f6', color: '#111827', border: '#e5e7eb' };
                      return (
                        <a key={p.id} href={isMobile ? p.intentUri : session.upiUri}
                          style={{
                            textAlign: 'center', padding: '7px 6px', borderRadius: 9,
                            background: st.bg, color: st.color, border: `1px solid ${st.border}`,
                            fontSize: 11.5, fontWeight: 700, textDecoration: 'none',
                          }}>
                          {p.shortName}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Primary CTA */}
              {isPos ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="Optional UTR / Ref # (e.g. 432198765432)"
                    style={{ width: '100%', padding: '9px 12px', fontSize: 12.5, border: '1.5px solid #d4c4b0', borderRadius: 9, background: '#fff', outline: 'none', boxSizing: 'border-box' }}
                  />
                  <button type="button" onClick={handlePosConfirm} disabled={submitting}
                    style={{
                      width: '100%', padding: '12px', borderRadius: 11, border: 'none',
                      background: '#16a34a', color: '#fff', fontSize: 13.5, fontWeight: 700, cursor: 'pointer',
                    }}>
                    {submitting ? 'Confirming...' : '✓ Confirm Payment Received (Complete Bill)'}
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button type="button" onClick={handlePaymentDone} disabled={submitting}
                    style={{
                      width: '100%', padding: '12px', borderRadius: 11, border: 'none',
                      background: primary, color: '#faf9f6', fontSize: 13, fontWeight: 700,
                      letterSpacing: '0.04em', cursor: 'pointer',
                    }}>
                    {submitting ? 'Checking...' : '✓ Payment Done — Check My Payment'}
                  </button>

                  {session.allowUtrSubmission !== false && (
                    <>
                      <button type="button" onClick={() => setShowUtrForm((s) => !s)}
                        style={{
                          width: '100%', padding: '9px', borderRadius: 10,
                          border: `1px solid ${accent}`, background: '#fff', color: primary,
                          fontSize: 12, fontWeight: 600, cursor: 'pointer',
                        }}>
                        {showUtrForm ? 'Hide UTR Form' : 'Submit 12-Digit UTR Manually'}
                      </button>

                      {showUtrForm && (
                        <form onSubmit={handleSubmitUtr} style={{ display: 'flex', gap: 8, background: '#f5f0e8', padding: 10, borderRadius: 10, border: '1px solid #e6e0d8' }}>
                          <input
                            value={utrInput}
                            onChange={(e) => setUtrInput(e.target.value)}
                            placeholder="12-digit UTR from UPI app"
                            required
                            style={{ flex: 1, padding: '8px 10px', fontSize: 12.5, border: '1.5px solid #d4c4b0', borderRadius: 8, background: '#fff', outline: 'none' }}
                          />
                          <button type="submit" disabled={submitting}
                            style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: accent, color: primary, fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>
                            {submitting ? '...' : 'Verify'}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              )}

              <button type="button" onClick={handleCancel}
                style={{ width: '100%', marginTop: 10, background: 'none', border: 'none', color: '#8c877e', fontSize: 11.5, cursor: 'pointer', textDecoration: 'underline' }}>
                Cancel payment
              </button>
            </div>
          ) : (
            /* ── TERMINAL OUTCOME VIEW ── */
            <div style={{ textAlign: 'center', padding: '18px 8px' }}>
              {['RECONCILED', 'SUCCESS'].includes(session?.status) ? (
                <>
                  <CheckCircle2 size={46} color="#16a34a" style={{ margin: '0 auto 10px' }} />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: primary }}>Payment Verified!</h3>
                  <p style={{ fontSize: 12.5, color: '#5a5750', marginTop: 4 }}>
                    ₹{session.amount} received{session.observedUtr || session.customerUtr ? ` · UTR ${session.observedUtr || session.customerUtr}` : ''}
                  </p>
                </>
              ) : ['MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(session?.status) ? (
                <>
                  <Clock size={46} color={accent} style={{ margin: '0 auto 10px' }} />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: primary }}>Verification In Progress</h3>
                  <p style={{ fontSize: 12.5, color: '#5a5750', marginTop: 4, lineHeight: 1.5 }}>
                    {session.customerUtr
                      ? `Your UTR (${session.customerUtr}) has been received. Our team will confirm once it reflects in our bank statement.`
                      : 'We detected an incoming credit alert. Final bank confirmation is underway.'}
                  </p>
                </>
              ) : (
                <>
                  <Ban size={46} color="#dc2626" style={{ margin: '0 auto 10px' }} />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: primary }}>Session {session?.status}</h3>
                  <p style={{ fontSize: 12.5, color: '#5a5750', marginTop: 4 }}>
                    {session?.rejectionReason || 'No money was deducted from your order. You can retry checkout anytime.'}
                  </p>
                </>
              )}
              <button type="button" onClick={() => onClose?.()}
                style={{ marginTop: 18, padding: '10px 26px', borderRadius: 10, border: 'none', background: primary, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                Continue
              </button>
            </div>
          )}
        </div>

        {/* Footer Security Guarantee */}
        <div style={{
          background: '#f2ede6', borderTop: '1px solid #e6e0d8',
          padding: '10px 18px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          fontSize: 10.5, color: '#5a5750', fontWeight: 600, letterSpacing: '0.03em',
        }}>
          <Lock size={11} color={accent} /> {brand.footerGuarantee}
        </div>
      </div>
    </div>
  );
}

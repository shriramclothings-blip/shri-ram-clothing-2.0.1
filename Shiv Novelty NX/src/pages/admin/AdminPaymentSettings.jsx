import { useState, useEffect, useCallback } from 'react';
import {
  Save, CreditCard, Truck, BadgePercent, ShieldCheck, ToggleLeft, ToggleRight,
  Loader2, QrCode, Settings2, CheckCircle2, XCircle, Search, RefreshCw, Copy,
  Smartphone, FileSpreadsheet, AlertTriangle, Printer, Activity, Eye, Trash2,
  Plus, ExternalLink, Clock,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const inp = {
  width: '100%', padding: '10px 13px', fontSize: 13,
  border: '1.5px solid #e5e7eb', borderRadius: 9, outline: 'none',
  fontFamily: 'inherit', color: '#111827', background: '#fff',
  boxSizing: 'border-box',
};

const lbl = {
  display: 'block', fontSize: 11, fontWeight: 700, color: '#6b7280',
  marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em',
};

const defaultSettings = {
  payment_youpi_enabled: 'true',
  payment_cod_enabled: 'false',
  payment_razorpay_enabled: 'false',
  shipping_free_threshold: '1599',
  shipping_standard_cost: '99',
  shipping_free_always: 'false',
  cod_extra_charge: '0',
  cod_extra_label: 'COD handling fee',
  checkout_cod_note: 'Cash on Delivery is currently unavailable. Only online UPI payments are accepted.',
  checkout_online_note: 'Instant, secure online UPI payment via Google Pay, PhonePe, Paytm, BHIM or any UPI app. Zero gateway fee.',
  min_order_amount: '0',
};

const defaultYoupi = {
  enabled: true,
  mode: 'builtin',
  payee_vpa: '',
  payee_name: 'SHIV NOVELTY NX',
  mcc: '5999',
  app_name: 'SHIV NOVELTY NX',
  primary_color: '#0F2142',
  accent_color: '#9D174D',
  logo_url: '',
  support_email: 'support@shivnoveltynx.com',
  support_phone: '+917984626447',
  trust_badge_text: 'SHIV NOVELTY NX Verified Direct UPI',
  footer_guarantee: '100% Secure Online UPI Payment · Zero Gateway Fee',
  hide_powered_by: true,
  active_window_sec: 300,
  processing_window_sec: 30,
  late_grace_sec: 1800,
  single_slot_queue_enabled: true,
  allow_utr_submission: true,
  require_manual_review: true,
  auto_confirm_on_observer: false,
  pos_enabled: true,
  pos_cash_enabled: false,
  pos_card_enabled: false,
  android_observer_enabled: true,
  sms_observer_enabled: true,
  gmail_alert_enabled: true,
  android_enrollment_secret: '',
  observer_bearer_token: '',
  external_api_url: '',
  external_portal_url: '',
  external_merchant_id: '',
  external_api_key: '',
  external_webhook_secret: '',
  external_method: 'MANUAL_UPI',
  daily_txn_warning_limit: 20,
  receiving_accounts: [],
};

function Toggle({ value, onChange, label, description }) {
  const on = value === 'true' || value === true;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 0', borderBottom: '1px solid #f3f4f6', gap: 16 }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{label}</p>
          <span style={{
            fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 99,
            background: on ? '#dcfce7' : '#f3f4f6',
            color: on ? '#166534' : '#6b7280',
            textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>{on ? 'ON' : 'OFF'}</span>
        </div>
        {description && <p style={{ fontSize: 12, color: '#9ca3af', lineHeight: 1.4 }}>{description}</p>}
      </div>
      <button type="button" onClick={() => onChange(on ? false : true)}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: on ? '#16a34a' : '#d1d5db', flexShrink: 0, display: 'flex' }}>
        {on ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
      </button>
    </div>
  );
}

function Card({ icon: Icon, title, color = '#c9a96e', right = null, children }) {
  return (
    <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden', marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', borderBottom: '1px solid #f3f4f6', background: '#fafafa', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 9, background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon size={16} color={color} />
          </div>
          <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{title}</span>
        </div>
        {right}
      </div>
      <div style={{ padding: '12px 20px 18px' }}>{children}</div>
    </div>
  );
}

const TABS = [
  { key: 'checkout', label: 'Checkout & Shipping', icon: CreditCard },
  { key: 'youpi', label: 'YouPI-PG Setup & Branding', icon: Settings2 },
  { key: 'queue', label: 'Queue & Verifications', icon: Activity },
  { key: 'observers', label: 'Observers & CSV Recon', icon: Smartphone },
  { key: 'stand', label: 'Counter QR Stand', icon: QrCode },
];

export default function AdminPaymentSettings() {
  const [tab, setTab] = useState('checkout');
  const [settings, setSettings] = useState(defaultSettings);
  const [youpi, setYoupi] = useState(defaultYoupi);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingYoupi, setSavingYoupi] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  // Dashboard / Queue / Verifications state
  const [dash, setDash] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [sessionFilter, setSessionFilter] = useState('all');
  const [sessionSearch, setSessionSearch] = useState('');
  const [observations, setObservations] = useState([]);
  const [pairingQr, setPairingQr] = useState(null);
  const [smsSample, setSmsSample] = useState('Rs. 1,499.00 credited to A/c XX4321 by UPI Ref No 432198765432 from customer@okaxis. Avl Bal Rs. 25,000.00');
  const [smsResult, setSmsResult] = useState(null);
  const [csvText, setCsvText] = useState('');
  const [csvResult, setCsvResult] = useState(null);
  const [standAmount, setStandAmount] = useState('');
  const [standLabel, setStandLabel] = useState('Scan & Pay via Any UPI App');
  const [standHtml, setStandHtml] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [sRes, yRes] = await Promise.all([
        api.get(`/homepage/admin/settings?t=${Date.now()}`).catch(() => api.get(`/homepage/settings?t=${Date.now()}`)).catch(() => ({ data: {} })),
        api.get(`/youpi/admin/config?t=${Date.now()}`).catch(() => ({ data: null })),
      ]);
      const merged = { ...defaultSettings };
      Object.entries(sRes.data || {}).forEach(([k, v]) => {
        if (k in defaultSettings) merged[k] = v === null || v === undefined ? merged[k] : String(v);
      });
      setSettings(merged);
      if (yRes.data) setYoupi((prev) => ({ ...prev, ...yRes.data }));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const [dRes, listRes] = await Promise.all([
        api.get('/youpi/admin/dashboard'),
        api.get(`/youpi/admin/sessions?status=${encodeURIComponent(sessionFilter)}&q=${encodeURIComponent(sessionSearch)}`),
      ]);
      setDash(dRes.data);
      setSessions(listRes.data?.sessions || []);
    } catch {}
  }, [sessionFilter, sessionSearch]);

  const loadObservations = useCallback(async () => {
    try {
      const [oRes, dRes] = await Promise.all([
        api.get('/youpi/admin/observations'),
        api.get('/youpi/admin/dashboard'),
      ]);
      setObservations(oRes.data?.observations || []);
      setDash(dRes.data);
    } catch {}
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => { if (tab === 'queue') loadDashboard(); }, [tab, loadDashboard]);
  useEffect(() => { if (tab === 'observers') loadObservations(); }, [tab, loadObservations]);

  const set = (key, value) => setSettings((prev) => ({ ...prev, [key]: String(value) }));
  const setY = (key, value) => setYoupi((prev) => ({ ...prev, [key]: value }));

  const copy = (text, label = 'Copied') => {
    navigator.clipboard?.writeText(String(text || '')).then(() => toast.success(`${label} copied!`)).catch(() => {});
  };

  const handleToggleCheckoutMethod = async (key, nextBool) => {
    const strVal = nextBool ? 'true' : 'false';
    const nextSettings = { ...settings, [key]: strVal };
    setSettings(nextSettings);
    try {
      await api.put('/homepage/admin/settings', { [key]: strVal });
      if (key === 'payment_youpi_enabled') {
        await api.put('/youpi/admin/config', { enabled: nextBool }).catch(() => {});
        setYoupi((prev) => ({ ...prev, enabled: nextBool }));
      }
      const label = key === 'payment_cod_enabled' ? 'Cash on Delivery' : key === 'payment_youpi_enabled' ? 'Direct UPI (YouPI-PG)' : 'Razorpay';
      toast.success(`${label} ${nextBool ? 'enabled' : 'disabled'}!`);
    } catch (err) {
      setSettings((prev) => ({ ...prev, [key]: nextBool ? 'false' : 'true' }));
      toast.error(err.response?.data?.message || 'Failed to update toggle');
    }
  };

  const handleSaveCheckout = async () => {
    setSaving(true);
    try {
      await api.put('/homepage/admin/settings', settings);
      toast.success('Checkout & payment settings saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    } finally { setSaving(false); }
  };

  const handleSaveYoupi = async (extra = {}) => {
    setSavingYoupi(true);
    try {
      const r = await api.put('/youpi/admin/config', { ...youpi, ...extra });
      if (r.data?.config) setYoupi((prev) => ({ ...prev, ...r.data.config }));
      setSettings((prev) => ({ ...prev, payment_youpi_enabled: (extra.enabled ?? youpi.enabled) ? 'true' : 'false' }));
      toast.success('YouPI-PG configuration saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save YouPI-PG settings');
    } finally { setSavingYoupi(false); }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await api.post('/youpi/admin/test-connection', { external_api_url: youpi.external_api_url });
      setTestResult(r.data);
      toast.success(r.data.message || 'Connection OK!');
    } catch (err) {
      const msg = err.response?.data?.message || err.message;
      setTestResult({ ok: false, message: msg });
      toast.error(msg);
    } finally { setTesting(false); }
  };

  const handleDecision = async (sessionId, decision) => {
    let note = '';
    if (decision === 'rejected') {
      note = window.prompt('Enter rejection reason (required):', 'Payment not found in bank statement');
      if (!note) return;
    } else if (decision === 'verified') {
      note = window.prompt('Optional verification note:', 'Confirmed in bank app / statement') || 'Verified by Admin';
    } else {
      note = window.prompt('Investigation note:', 'Checking bank credit') || 'Under investigation';
    }
    try {
      await api.post(`/youpi/admin/sessions/${encodeURIComponent(sessionId)}/decision`, { decision, note });
      toast.success(`Payment marked ${decision}`);
      loadDashboard();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update session');
    }
  };

  const handlePairingQr = async () => {
    try {
      const r = await api.post('/youpi/admin/devices/pairing-qr');
      setPairingQr(r.data);
      toast.success('Pairing QR generated — scan with Android Observer APK');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate pairing QR');
    }
  };

  const handleTestSms = async (simulate) => {
    try {
      const r = await api.post('/youpi/admin/observations/test-sms', { text: smsSample, simulate });
      setSmsResult(r.data);
      if (!simulate) {
        toast.success(r.data.matchedOrderRef ? `Matched order ${r.data.matchedOrderRef}!` : 'Observation ingested');
        loadObservations();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'SMS test failed');
    }
  };

  const handleCsvUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setCsvText(String(ev.target?.result || ''));
    reader.readAsText(file);
  };

  const handleReconcileCsv = async () => {
    if (!csvText.trim()) return toast.error('Upload or paste a bank statement CSV first');
    try {
      const r = await api.post('/youpi/admin/reconcile-csv', { csvText });
      setCsvResult(r.data);
      toast.success(`Matched ${r.data.matched?.length || 0} payment(s)!`);
      loadObservations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'CSV reconciliation failed');
    }
  };

  const handleGenerateStand = async () => {
    try {
      const params = new URLSearchParams();
      if (standAmount) params.set('amount', standAmount);
      if (standLabel) params.set('label', standLabel);
      const r = await api.get(`/youpi/admin/stand-qr?${params.toString()}`, { responseType: 'text' });
      setStandHtml(r.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Configure Payee UPI ID first');
    }
  };

  const addReceivingAccount = () => {
    setY('receiving_accounts', [
      ...(youpi.receiving_accounts || []),
      { id: `acc_${Date.now()}`, upiId: '', payeeName: youpi.payee_name || 'Shiv Novelty NX', mcc: youpi.mcc || '5651', isActive: true, dailyLimit: 20 },
    ]);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60 }}>
        <Loader2 size={24} style={{ animation: 'spin 1s linear infinite', color: '#c9a96e' }} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 980 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: '#111827', marginBottom: 3 }}>Payment Gateway & YouPI-PG Control Center</h2>
          <p style={{ fontSize: 13, color: '#6b7280' }}>Configure Direct UPI (0% Fee via YouPI-PG), COD, Razorpay, bank observers, and reconciliation</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            padding: '5px 12px', borderRadius: 99, fontSize: 11.5, fontWeight: 700,
            background: youpi.enabled && youpi.payee_vpa ? '#f0fdf4' : '#fef3c7',
            color: youpi.enabled && youpi.payee_vpa ? '#15803d' : '#92400e',
            border: `1px solid ${youpi.enabled && youpi.payee_vpa ? '#bbf7d0' : '#fcd34d'}`,
          }}>
            {youpi.enabled ? (youpi.mode === 'external' ? 'YouPI External Mode' : (youpi.payee_vpa ? 'YouPI Built-in Ready' : 'Set UPI ID')) : 'YouPI Disabled'}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20, background: '#f3f4f6', padding: 5, borderRadius: 12 }}>
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" onClick={() => setTab(key)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '9px 14px', borderRadius: 9, border: 'none', cursor: 'pointer',
              fontSize: 12.5, fontWeight: 700,
              background: tab === key ? '#1a1a18' : 'transparent',
              color: tab === key ? '#c9a96e' : '#4b5563',
              transition: 'all 0.15s',
            }}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* ── TAB 1: CHECKOUT & SHIPPING ── */}
      {tab === 'checkout' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
            <button onClick={handleSaveCheckout} disabled={saving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 22px', borderRadius: 10, border: 'none', background: '#1a1a18', color: '#faf9f7', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {saving ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={14} />}
              {saving ? 'Saving...' : 'Save Checkout Settings'}
            </button>
          </div>

          <Card icon={CreditCard} title="Active Payment Methods" color="#6366f1">
            <Toggle value={settings.payment_youpi_enabled} onChange={(v) => handleToggleCheckoutMethod('payment_youpi_enabled', v)}
              label="Direct UPI — YouPI-PG (0% Fee)"
              description="Show instant dynamic UPI QR, app deep-links (GPay/PhonePe/Paytm), FIFO queue, and UTR verification at checkout" />
            <Toggle value={settings.payment_cod_enabled} onChange={(v) => handleToggleCheckoutMethod('payment_cod_enabled', v)}
              label="Cash on Delivery (COD)" description="Allow customers to pay when the order is delivered (saves & applies immediately)" />
            <Toggle value={settings.payment_razorpay_enabled} onChange={(v) => handleToggleCheckoutMethod('payment_razorpay_enabled', v)}
              label="Razorpay Online Payment" description="Allow customers to pay online via Razorpay gateway" />

            {settings.payment_youpi_enabled !== 'true' && settings.payment_cod_enabled !== 'true' && settings.payment_razorpay_enabled !== 'true' && (
              <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 9, background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: 12.5, fontWeight: 600 }}>
                ⚠ All payment methods are currently OFF — customers will not be able to place orders!
              </div>
            )}

            {settings.payment_cod_enabled === 'true' && (
              <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
                <div>
                  <label style={lbl}>COD Extra Charge (₹)</label>
                  <input type="number" min="0" value={settings.cod_extra_charge} onChange={(e) => set('cod_extra_charge', e.target.value)} style={inp} />
                </div>
                <div>
                  <label style={lbl}>COD Charge Label</label>
                  <input type="text" value={settings.cod_extra_label} onChange={(e) => set('cod_extra_label', e.target.value)} style={inp} />
                </div>
              </div>
            )}
          </Card>

          <Card icon={Truck} title="Shipping & Delivery" color="#0ea5e9">
            <Toggle value={settings.shipping_free_always} onChange={(v) => set('shipping_free_always', v)}
              label="Always Free Shipping" description="Make shipping free for all orders" />
            {settings.shipping_free_always !== 'true' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
                <div>
                  <label style={lbl}>Free Shipping Above (₹)</label>
                  <input type="number" min="0" value={settings.shipping_free_threshold} onChange={(e) => set('shipping_free_threshold', e.target.value)} style={inp} />
                </div>
                <div>
                  <label style={lbl}>Standard Shipping Cost (₹)</label>
                  <input type="number" min="0" value={settings.shipping_standard_cost} onChange={(e) => set('shipping_standard_cost', e.target.value)} style={inp} />
                </div>
              </div>
            )}
          </Card>

          <Card icon={BadgePercent} title="Order Restrictions & Notes" color="#f59e0b">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={lbl}>Minimum Order Amount (₹)</label>
                <input type="number" min="0" value={settings.min_order_amount} onChange={(e) => set('min_order_amount', e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>COD Note</label>
                <input type="text" value={settings.checkout_cod_note} onChange={(e) => set('checkout_cod_note', e.target.value)} style={inp} />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <label style={lbl}>Online Payment Note</label>
              <input type="text" value={settings.checkout_online_note} onChange={(e) => set('checkout_online_note', e.target.value)} style={inp} />
            </div>
          </Card>
        </div>
      )}

      {/* ── TAB 2: YouPI-PG SETUP & BRANDING ── */}
      {tab === 'youpi' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={handleTestConnection} disabled={testing}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', color: '#111827', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                {testing ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <CheckCircle2 size={14} color="#16a34a" />}
                Test Configuration
              </button>
            </div>
            <button onClick={() => handleSaveYoupi()} disabled={savingYoupi}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 24px', borderRadius: 10, border: 'none', background: '#1a1a18', color: '#c9a96e', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              {savingYoupi ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={14} />}
              {savingYoupi ? 'Saving...' : 'Save YouPI-PG Configuration'}
            </button>
          </div>

          {testResult && (
            <div style={{
              marginBottom: 16, padding: 14, borderRadius: 12,
              background: testResult.ok ? '#f0fdf4' : '#fef2f2',
              border: `1.5px solid ${testResult.ok ? '#86efac' : '#fecaca'}`,
              display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'space-between', flexWrap: 'wrap',
            }}>
              <div>
                <p style={{ fontWeight: 700, fontSize: 13, color: testResult.ok ? '#166534' : '#991b1b' }}>{testResult.message}</p>
                {testResult.testUri && <p style={{ fontSize: 11, fontFamily: 'monospace', color: '#4b5563', marginTop: 4 }}>{testResult.testUri}</p>}
              </div>
              {testResult.testQrSvg && (
                <div style={{ width: 96, height: 96, background: '#fff', padding: 6, borderRadius: 10, border: '1px solid #d1d5db' }}
                  dangerouslySetInnerHTML={{ __html: testResult.testQrSvg.replace('<svg ', '<svg style="width:100%;height:100%" ') }} />
              )}
            </div>
          )}

          <Card icon={Settings2} title="Gateway Mode & Core UPI Receiving Account" color="#c9a96e">
            <Toggle value={youpi.enabled} onChange={(v) => setY('enabled', v)}
              label="Enable YouPI-PG Direct UPI" description="Master switch for Website, Web POS, Desktop POS, and API checkout" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
              <div>
                <label style={lbl}>Integration Mode</label>
                <select value={youpi.mode} onChange={(e) => setY('mode', e.target.value)} style={inp}>
                  <option value="builtin">Built-in Engine (Zero Extra Server — Recommended)</option>
                  <option value="external">External YouPI-PG Server (Self-Hosted Microservice)</option>
                </select>
              </div>
              <div>
                <label style={lbl}>Daily Txn Warning Limit (Safety Cap)</label>
                <input type="number" min="1" max="5000" value={youpi.daily_txn_warning_limit} onChange={(e) => setY('daily_txn_warning_limit', Number(e.target.value))} style={inp} />
              </div>
              <div>
                <label style={lbl}>Primary Payee UPI ID (VPA) *</label>
                <input type="text" value={youpi.payee_vpa} onChange={(e) => setY('payee_vpa', e.target.value)} placeholder="e.g. shivnoveltynx@okaxis" style={inp} />
              </div>
              <div>
                <label style={lbl}>Payee Account Name (Shown in UPI App)</label>
                <input type="text" value={youpi.payee_name} onChange={(e) => setY('payee_name', e.target.value)} placeholder="Shiv Novelty NX" style={inp} />
              </div>
              <div>
                <label style={lbl}>Merchant Category Code (MCC)</label>
                <input type="text" value={youpi.mcc} onChange={(e) => setY('mcc', e.target.value)} placeholder="5651 (Clothing Store)" style={inp} />
              </div>
              <div>
                <label style={lbl}>Active / Verify Timers (Seconds)</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="number" min="60" max="1800" value={youpi.active_window_sec} onChange={(e) => setY('active_window_sec', Number(e.target.value))} style={inp} title="Pay Window (sec)" />
                  <input type="number" min="10" max="300" value={youpi.processing_window_sec} onChange={(e) => setY('processing_window_sec', Number(e.target.value))} style={inp} title="Verify Window (sec)" />
                </div>
              </div>
            </div>

            {/* Extra Receiving Accounts */}
            <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid #f3f4f6' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#374151' }}>Backup / Secondary Receiving VPAs</span>
                <button type="button" onClick={addReceivingAccount} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 7, border: '1px solid #d1d5db', background: '#fff', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>
                  <Plus size={12} /> Add VPA
                </button>
              </div>
              {(youpi.receiving_accounts || []).map((acc, idx) => (
                <div key={acc.id || idx} style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr auto', gap: 8, marginBottom: 8 }}>
                  <input value={acc.upiId || ''} placeholder="backup@ybl" style={inp}
                    onChange={(e) => {
                      const next = [...youpi.receiving_accounts]; next[idx] = { ...next[idx], upiId: e.target.value }; setY('receiving_accounts', next);
                    }} />
                  <input value={acc.payeeName || ''} placeholder="Payee Name" style={inp}
                    onChange={(e) => {
                      const next = [...youpi.receiving_accounts]; next[idx] = { ...next[idx], payeeName: e.target.value }; setY('receiving_accounts', next);
                    }} />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                    <input type="checkbox" checked={acc.isActive !== false}
                      onChange={(e) => {
                        const next = [...youpi.receiving_accounts]; next[idx] = { ...next[idx], isActive: e.target.checked }; setY('receiving_accounts', next);
                      }} /> Active
                  </label>
                  <button type="button" onClick={() => setY('receiving_accounts', youpi.receiving_accounts.filter((_, i) => i !== idx))}
                    style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: 8, padding: '0 10px', cursor: 'pointer' }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          <Card icon={ShieldCheck} title="Queue, POS & Verification Rules" color="#10b981">
            <Toggle value={youpi.single_slot_queue_enabled} onChange={(v) => setY('single_slot_queue_enabled', v)}
              label="Single-Slot FIFO Queue (Recommended)" description="Serializes concurrent website UPI sessions on the same VPA to prevent equal-amount collision" />
            <Toggle value={youpi.allow_utr_submission} onChange={(v) => setY('allow_utr_submission', v)}
              label="Allow Customer UTR Submission" description="Buyers can submit their 12-digit UTR number for manual bank-statement verification" />
            <Toggle value={youpi.auto_confirm_on_observer} onChange={(v) => setY('auto_confirm_on_observer', v)}
              label="Auto-Confirm Orders on Observer Match (Use Carefully)"
              description="OFF (safest): SMS/Gmail matches move order to pending_verification for admin check. ON: auto-marks order PAID immediately when SMS/Gmail matches exact amount." />
            <Toggle value={youpi.pos_enabled} onChange={(v) => setY('pos_enabled', v)}
              label="Enable YouPI-PG in Web POS & Desktop POS" description="Show Live UPI QR generator and instant cashier confirmation inside store billing desks" />
          </Card>

          <Card icon={QrCode} title="White-Label Branding (Shiv Novelty NX)" color="#8c6d46">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={lbl}>Brand / Portal Name</label>
                <input type="text" value={youpi.app_name} onChange={(e) => setY('app_name', e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Logo URL</label>
                <input type="text" value={youpi.logo_url} onChange={(e) => setY('logo_url', e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Primary Theme Color</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="color" value={youpi.primary_color || '#1a1a18'} onChange={(e) => setY('primary_color', e.target.value)} style={{ width: 44, height: 38, padding: 2, borderRadius: 8, border: '1px solid #e5e7eb' }} />
                  <input type="text" value={youpi.primary_color} onChange={(e) => setY('primary_color', e.target.value)} style={inp} />
                </div>
              </div>
              <div>
                <label style={lbl}>Gold Accent Color</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="color" value={youpi.accent_color || '#c9a96e'} onChange={(e) => setY('accent_color', e.target.value)} style={{ width: 44, height: 38, padding: 2, borderRadius: 8, border: '1px solid #e5e7eb' }} />
                  <input type="text" value={youpi.accent_color} onChange={(e) => setY('accent_color', e.target.value)} style={inp} />
                </div>
              </div>
              <div>
                <label style={lbl}>Support Email</label>
                <input type="email" value={youpi.support_email} onChange={(e) => setY('support_email', e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Support Phone</label>
                <input type="text" value={youpi.support_phone} onChange={(e) => setY('support_phone', e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Trust Badge Text</label>
                <input type="text" value={youpi.trust_badge_text} onChange={(e) => setY('trust_badge_text', e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Footer Guarantee</label>
                <input type="text" value={youpi.footer_guarantee} onChange={(e) => setY('footer_guarantee', e.target.value)} style={inp} />
              </div>
            </div>
            <Toggle value={youpi.hide_powered_by} onChange={(v) => setY('hide_powered_by', v)}
              label="100% White-Label (Hide Powered-By Attribution)" description="Completely remove default YouPI branding from customer checkout screens" />
          </Card>

          {youpi.mode === 'external' && (
            <Card icon={ExternalLink} title="External Self-Hosted YouPI-PG Server Credentials" color="#6366f1">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Payment API URL (Port 6100)</label>
                  <input type="text" value={youpi.external_api_url} onChange={(e) => setY('external_api_url', e.target.value)} placeholder="https://pay-api.shivnoveltynx.com" style={inp} />
                </div>
                <div>
                  <label style={lbl}>Checkout Portal URL (Port 7000)</label>
                  <input type="text" value={youpi.external_portal_url} onChange={(e) => setY('external_portal_url', e.target.value)} placeholder="https://pay.shivnoveltynx.com" style={inp} />
                </div>
                <div>
                  <label style={lbl}>Merchant ID (UUID)</label>
                  <input type="text" value={youpi.external_merchant_id} onChange={(e) => setY('external_merchant_id', e.target.value)} style={inp} />
                </div>
                <div>
                  <label style={lbl}>External Method</label>
                  <select value={youpi.external_method} onChange={(e) => setY('external_method', e.target.value)} style={inp}>
                    <option value="MANUAL_UPI">MANUAL_UPI (UTR + Admin Bank Check)</option>
                    <option value="UPI">UPI (Observer Queue + Statement Recon)</option>
                  </select>
                </div>
                <div>
                  <label style={lbl}>Merchant API Key (Server-Only)</label>
                  <input type="password" value={youpi.external_api_key} onChange={(e) => setY('external_api_key', e.target.value)} placeholder="Leave masked to keep existing" style={inp} />
                </div>
                <div>
                  <label style={lbl}>Webhook Secret (HMAC-SHA256)</label>
                  <input type="password" value={youpi.external_webhook_secret} onChange={(e) => setY('external_webhook_secret', e.target.value)} placeholder="Leave masked to keep existing" style={inp} />
                </div>
              </div>
              {youpi.webhook_url && (
                <div style={{ marginTop: 12, padding: 12, background: '#f9fafb', borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong>Webhook URL (paste into YouPI-PG Merchant Admin):</strong>
                    <button type="button" onClick={() => copy(youpi.webhook_url, 'Webhook URL')} style={{ background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Copy size={12} /> Copy
                    </button>
                  </div>
                  <code style={{ wordBreak: 'break-all', color: '#374151' }}>{youpi.webhook_url}</code>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* ── TAB 3: LIVE QUEUE & VERIFICATIONS ── */}
      {tab === 'queue' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, color: '#111827' }}>Live Slot Queue & Bank Verification Console</h3>
            <button type="button" onClick={loadDashboard} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9, border: '1px solid #d1d5db', background: '#fff', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
              <RefreshCw size={13} /> Refresh
            </button>
          </div>

          {dash?.stats && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 18 }}>
              {[
                ['Today Paid', `₹${Number(dash.stats.todayAmount || 0).toLocaleString('en-IN')}`, '#16a34a'],
                ['Today Txns', `${dash.stats.todayTotal} / ${dash.stats.dailyWarningLimit}`, dash.stats.todayTotal >= dash.stats.dailyWarningLimit ? '#dc2626' : '#1a1a18'],
                ['Pending Reviews', dash.stats.pendingReviews, '#d97706'],
                ['Active / Queued', `${dash.stats.activeSlots} / ${dash.stats.queuedCount}`, '#6366f1'],
              ].map(([label, value, color]) => (
                <div key={label} style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', padding: 14 }}>
                  <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color, marginTop: 4 }}>{value}</div>
                </div>
              ))}
            </div>
          )}

          {/* Pending UTR / Observer Reviews */}
          <Card icon={AlertTriangle} title={`Pending Bank Verification (${dash?.pendingReviews?.length || 0})`} color="#d97706">
            {!(dash?.pendingReviews?.length) ? (
              <p style={{ fontSize: 13, color: '#9ca3af', padding: '12px 0' }}>No pending UTR claims right now.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {dash.pendingReviews.map((s) => (
                  <div key={s.id} style={{ padding: 14, borderRadius: 11, border: '1px solid #fde68a', background: '#fffbeb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13.5, color: '#111827' }}>
                        #{s.order_ref} · ₹{s.amount} <span style={{ fontSize: 11, color: '#92400e', fontWeight: 600 }}>({s.source})</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#4b5563', marginTop: 2 }}>
                        {s.customer_name || 'Customer'} · {s.customer_phone || ''} · Status: <strong>{s.status}</strong>
                      </div>
                      <div style={{ fontSize: 12, fontFamily: 'monospace', color: '#78350f', marginTop: 3 }}>
                        UTR: <strong>{s.observed_utr || s.customer_utr || 'Not submitted'}</strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button onClick={() => handleDecision(s.id, 'verified')} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        <CheckCircle2 size={13} style={{ display: 'inline', marginRight: 4 }} /> Verify & Fulfill
                      </button>
                      <button onClick={() => handleDecision(s.id, 'under_investigation')} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #d97706', background: '#fff', color: '#92400e', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        <Eye size={13} style={{ display: 'inline', marginRight: 4 }} /> Investigate
                      </button>
                      <button onClick={() => handleDecision(s.id, 'rejected')} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#dc2626', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        <XCircle size={13} style={{ display: 'inline', marginRight: 4 }} /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* All Sessions History */}
          <Card icon={Clock} title="All Payment Sessions" color="#6366f1">
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <input value={sessionSearch} onChange={(e) => setSessionSearch(e.target.value)} placeholder="Search order ref, UTR, customer..." style={{ ...inp, maxWidth: 260 }} />
              <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} style={{ ...inp, maxWidth: 180 }}>
                <option value="all">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="QUEUED">QUEUED</option>
                <option value="PROCESSING">PROCESSING</option>
                <option value="MANUAL_REVIEW">MANUAL_REVIEW</option>
                <option value="OBSERVED_SUCCESS">OBSERVED_SUCCESS</option>
                <option value="RECONCILED">RECONCILED</option>
                <option value="FAILED">FAILED</option>
                <option value="EXPIRED">EXPIRED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
              <button onClick={loadDashboard} style={{ padding: '8px 14px', borderRadius: 9, border: 'none', background: '#1a1a18', color: '#fff', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                <Search size={13} style={{ display: 'inline', marginRight: 5 }} /> Filter
              </button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: '#f9fafb', textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
                    <th style={{ padding: '9px 10px' }}>Order Ref</th>
                    <th style={{ padding: '9px 10px' }}>Source</th>
                    <th style={{ padding: '9px 10px' }}>Amount</th>
                    <th style={{ padding: '9px 10px' }}>Status</th>
                    <th style={{ padding: '9px 10px' }}>UTR</th>
                    <th style={{ padding: '9px 10px' }}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontWeight: 700 }}>{s.order_ref}</td>
                      <td style={{ padding: '9px 10px', textTransform: 'uppercase', fontSize: 11 }}>{s.source}</td>
                      <td style={{ padding: '9px 10px', fontWeight: 700 }}>₹{s.amount}</td>
                      <td style={{ padding: '9px 10px' }}>
                        <span style={{
                          padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 700,
                          background: ['RECONCILED', 'SUCCESS'].includes(s.status) ? '#dcfce7' : ['MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(s.status) ? '#fef3c7' : '#f3f4f6',
                          color: ['RECONCILED', 'SUCCESS'].includes(s.status) ? '#166534' : ['MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(s.status) ? '#92400e' : '#374151',
                        }}>{s.status}</span>
                      </td>
                      <td style={{ padding: '9px 10px', fontFamily: 'monospace' }}>{s.observed_utr || s.customer_utr || '—'}</td>
                      <td style={{ padding: '9px 10px', color: '#6b7280' }}>{new Date(s.created_at).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  {!sessions.length && (
                    <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center', color: '#9ca3af' }}>No YouPI-PG sessions yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ── TAB 4: OBSERVERS & CSV RECONCILIATION ── */}
      {tab === 'observers' && (
        <div>
          <Card icon={Smartphone} title="Android Observer APK Pairing & API Endpoints" color="#10b981">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 16, alignItems: 'start' }}>
              <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div><strong>SMS Observer URL:</strong> <code style={{ background: '#f3f4f6', padding: '2px 6px', borderRadius: 5 }}>{youpi.observer_sms_url}</code>
                  <button onClick={() => copy(youpi.observer_sms_url, 'SMS URL')} style={{ marginLeft: 6, background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer' }}><Copy size={12} /></button>
                </div>
                <div><strong>Gmail Observer URL:</strong> <code style={{ background: '#f3f4f6', padding: '2px 6px', borderRadius: 5 }}>{youpi.observer_gmail_url}</code>
                  <button onClick={() => copy(youpi.observer_gmail_url, 'Gmail URL')} style={{ marginLeft: 6, background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer' }}><Copy size={12} /></button>
                </div>
                <div><strong>Enrollment Secret:</strong> <code style={{ background: '#f3f4f6', padding: '2px 6px', borderRadius: 5 }}>{youpi.android_enrollment_secret || '(save to generate)'}</code>
                  <button onClick={() => copy(youpi.android_enrollment_secret, 'Enrollment Secret')} style={{ marginLeft: 6, background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer' }}><Copy size={12} /></button>
                </div>
                <div><strong>Observer Bearer Token:</strong> <code style={{ background: '#f3f4f6', padding: '2px 6px', borderRadius: 5 }}>{youpi.observer_bearer_token || '(save to generate)'}</code>
                  <button onClick={() => copy(youpi.observer_bearer_token, 'Bearer Token')} style={{ marginLeft: 6, background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer' }}><Copy size={12} /></button>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  <button type="button" onClick={handlePairingQr} style={{ padding: '9px 16px', borderRadius: 9, border: 'none', background: '#1a1a18', color: '#c9a96e', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                    <QrCode size={14} style={{ display: 'inline', marginRight: 6 }} /> Generate Pairing Info & QR
                  </button>
                  <a href={`${(youpi.observer_sms_url || '').replace('/api/youpi/observers/sms', '')}/downloads/shriram-youpi-observer.apk`}
                    download="shriram-youpi-observer.apk"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 9, border: '1.5px solid #16a34a', background: '#f0fdf4', color: '#15803d', fontWeight: 700, fontSize: 12.5, textDecoration: 'none' }}>
                    <Smartphone size={14} /> Download Android APK
                  </a>
                </div>
                {pairingQr?.payload && (
                  <div style={{ marginTop: 8, padding: 10, borderRadius: 9, background: '#f9fafb', border: '1px solid #e5e7eb' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#374151', textTransform: 'uppercase' }}>Pairing JSON (Paste into SR YouPI Observer App)</span>
                      <button type="button" onClick={() => copy(pairingQr.payload, 'Pairing JSON')} style={{ background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontWeight: 700, fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Copy size={12} /> Copy JSON
                      </button>
                    </div>
                    <code style={{ fontSize: 10.5, color: '#4b5563', wordBreak: 'break-all' }}>{pairingQr.payload}</code>
                  </div>
                )}
              </div>
              {pairingQr?.qrSvg && (
                <div style={{ textAlign: 'center', padding: 10, border: '1px solid #e5e7eb', borderRadius: 12, background: '#fff' }}>
                  <div style={{ width: 160, height: 160 }} dangerouslySetInnerHTML={{ __html: pairingQr.qrSvg.replace('<svg ', '<svg style="width:100%;height:100%" ') }} />
                  <p style={{ fontSize: 10.5, color: '#6b7280', marginTop: 4 }}>Scan in YouPI Observer App</p>
                </div>
              )}
            </div>

            {dash?.devices?.length > 0 && (
              <div style={{ marginTop: 14, borderTop: '1px solid #f3f4f6', paddingTop: 12 }}>
                <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Enrolled Android Devices</p>
                {dash.devices.map((d) => (
                  <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#f9fafb', borderRadius: 8, marginBottom: 6, fontSize: 12.5 }}>
                    <span><strong>{d.device_name}</strong> ({d.device_model}) · Last seen: {d.last_heartbeat_at ? new Date(d.last_heartbeat_at).toLocaleString('en-IN') : 'Never'}</span>
                    <button onClick={async () => { await api.delete(`/youpi/admin/devices/${d.id}`); loadObservations(); }} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card icon={Activity} title="Bank SMS Parser Tester" color="#0ea5e9">
            <textarea value={smsSample} onChange={(e) => setSmsSample(e.target.value)} rows={3} style={{ ...inp, fontFamily: 'monospace', fontSize: 12, marginBottom: 10 }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => handleTestSms(true)} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>Test Parse (Dry Run)</button>
              <button onClick={() => handleTestSms(false)} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0ea5e9', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Simulate Live Credit Alert</button>
            </div>
            {smsResult && (
              <pre style={{ marginTop: 10, padding: 12, borderRadius: 9, background: '#111827', color: '#e5e7eb', fontSize: 11.5, overflowX: 'auto' }}>
                {JSON.stringify(smsResult, null, 2)}
              </pre>
            )}
          </Card>

          <Card icon={FileSpreadsheet} title="Bank Statement CSV Reconciliation (HDFC / SBI / ICICI / Axis)" color="#8c6d46">
            <p style={{ fontSize: 12.5, color: '#6b7280', marginBottom: 10 }}>
              Upload your bank statement CSV (with Date, Narration/Description, Deposit/Credit columns). Matches 12-digit UTR + exact ₹ amount and marks orders <strong>RECONCILED / PAID</strong> automatically.
            </p>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} style={{ marginBottom: 10, fontSize: 12.5 }} />
            <textarea value={csvText} onChange={(e) => setCsvText(e.target.value)} rows={4} placeholder="Or paste CSV rows here..." style={{ ...inp, fontFamily: 'monospace', fontSize: 11.5, marginBottom: 10 }} />
            <button onClick={handleReconcileCsv} style={{ padding: '9px 18px', borderRadius: 9, border: 'none', background: '#1a1a18', color: '#c9a96e', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              Reconcile Statement CSV
            </button>
            {csvResult && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: '#f0fdf4', border: '1px solid #86efac', fontSize: 12.5 }}>
                <strong>Scanned:</strong> {csvResult.totalRows} rows · <strong>Credits with UTR:</strong> {csvResult.creditRowsWithUtr} · <strong>Matched & Fulfilled:</strong> {csvResult.matched?.length || 0} · <strong>Unmatched:</strong> {csvResult.unmatched?.length || 0}
              </div>
            )}
          </Card>

          <Card icon={Eye} title="Recent Bank Observations" color="#6366f1">
            {observations.length === 0 ? (
              <p style={{ fontSize: 12.5, color: '#9ca3af' }}>No bank observations recorded yet.</p>
            ) : (
              <div style={{ maxHeight: 280, overflowY: 'auto', fontSize: 12 }}>
                {observations.map((o) => (
                  <div key={o.id} style={{ padding: '8px 0', borderBottom: '1px solid #f3f4f6' }}>
                    <strong>{o.source}</strong> · ₹{o.parsed_amount || '?'} · UTR: <code>{o.parsed_utr || '—'}</code> · <span style={{ color: o.attribution_status === 'ATTRIBUTED' ? '#16a34a' : '#6b7280', fontWeight: 700 }}>{o.attribution_status}</span>
                    <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{o.raw_text?.slice(0, 140)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── TAB 5: COUNTER QR STAND ── */}
      {tab === 'stand' && (
        <Card icon={QrCode} title="Official Shiv Novelty NX Countertop Acrylic QR Stand" color="#c9a96e">
          <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 14 }}>
            Generate an NPCI-compliant branded QR stand for your physical retail counter. Leave amount blank for a static QR stand (mode 02) or enter a fixed amount (mode 04).
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr auto', gap: 10, marginBottom: 14 }}>
            <input type="number" min="0" value={standAmount} onChange={(e) => setStandAmount(e.target.value)} placeholder="Optional ₹ Amount" style={inp} />
            <input type="text" value={standLabel} onChange={(e) => setStandLabel(e.target.value)} placeholder="Stand subtitle label" style={inp} />
            <button onClick={handleGenerateStand} style={{ padding: '10px 18px', borderRadius: 9, border: 'none', background: '#1a1a18', color: '#c9a96e', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              Generate Stand
            </button>
          </div>
          {standHtml && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                <button onClick={() => {
                  const w = window.open('', '_blank');
                  if (w) { w.document.write(standHtml); w.document.close(); }
                }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                  <Printer size={14} /> Open Printable View
                </button>
              </div>
              <iframe title="QR Stand Preview" srcDoc={standHtml} style={{ width: '100%', height: 600, border: '1px solid #e5e7eb', borderRadius: 12, background: '#f5f0e8' }} />
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageCircle,
  QrCode,
  Phone,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Send,
  Smartphone,
  Server,
  Sparkles,
  LogOut,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { api } from '../services/api';
import {
  getUnifiedWhatsappStatus,
  connectLocalOrServerWhatsapp,
  disconnectLocalOrServerWhatsapp,
  sendUnifiedTestMessage,
} from '../services/posWhatsappBridge';

const MODE_OPTIONS = [
  {
    id: 'auto_fallback',
    title: 'Smart Both (Auto)',
    subtitle: 'Prefer this POS device QR WhatsApp; automatically use System Server WhatsApp if offline.',
    icon: Sparkles,
  },
  {
    id: 'device_own',
    title: 'This Device Only (Own QR)',
    subtitle: 'Send bills & PDF invoices exclusively from this counter/device WhatsApp number.',
    icon: Smartphone,
  },
  {
    id: 'system_default',
    title: 'System Server WhatsApp',
    subtitle: 'Always send through the central Shri Ram Clothings business WhatsApp connection.',
    icon: Server,
  },
];

export default function WhatsAppPosView({ deviceInfo, notify }) {
  const [statusData, setStatusData] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [savingPref, setSavingPref] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [testMode, setTestMode] = useState('auto_fallback');
  const [testMsg, setTestMsg] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [unified, logsRes] = await Promise.all([
        getUnifiedWhatsappStatus(),
        api.get('/pos/whatsapp/logs').catch(() => ({ data: { logs: [] } })),
      ]);
      setStatusData(unified);
      setLogs(logsRes.data?.logs || []);
      if (!silent && unified?.preferences?.wa_mode) {
        setTestMode(unified.preferences.wa_mode);
      }
    } catch (err) {
      if (!silent) notify('error', err?.response?.data?.message || 'Failed to load WhatsApp status');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
    const unsub = window.posDesktop?.whatsapp?.onStatus?.((localSt) => {
      setStatusData((prev) => {
        if (!prev) return prev;
        const devWa = { ...(prev.device_whatsapp || {}), ...localSt };
        const devConnected = devWa.status === 'connected';
        const sysConnected = prev.system_whatsapp?.status === 'connected';
        const mode = prev.preferences?.wa_mode || 'auto_fallback';
        return {
          ...prev,
          device_whatsapp: devWa,
          effective_ready: mode === 'device_own' ? devConnected : mode === 'system_default' ? sysConnected : devConnected || sysConnected,
        };
      });
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [loadAll]);

  // Fast-poll while QR code is displayed or connecting
  useEffect(() => {
    const devState = statusData?.device_whatsapp?.status;
    if (!['connecting', 'qr_generated', 'reconnecting'].includes(devState)) return undefined;
    const t = setInterval(() => loadAll({ silent: true }), 2500);
    return () => clearInterval(t);
  }, [statusData?.device_whatsapp?.status, loadAll]);

  const handleGenerateQr = async () => {
    setPairingBusy(true);
    try {
      await connectLocalOrServerWhatsapp({ fresh: true });
      notify('info', 'Generating fresh WhatsApp QR code on this POS device (saved locally across restarts & updates)...');
      setTimeout(() => loadAll({ silent: true }), 1500);
      setTimeout(() => loadAll({ silent: true }), 4000);
    } catch (err) {
      notify('error', err?.response?.data?.message || err?.message || 'Failed to generate device QR code');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleConnect = async () => {
    setPairingBusy(true);
    try {
      await connectLocalOrServerWhatsapp({ fresh: false });
      notify('success', 'Restoring POS device WhatsApp connection...');
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err?.response?.data?.message || err?.message || 'Failed to connect device WhatsApp');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Unpair & clear this POS terminal WhatsApp session from this computer?')) return;
    setPairingBusy(true);
    try {
      await disconnectLocalOrServerWhatsapp();
      notify('info', 'POS device WhatsApp unpaired.');
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err?.response?.data?.message || err?.message || 'Failed to disconnect');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleSavePref = async (patch) => {
    setSavingPref(true);
    try {
      const nextMode = patch.wa_mode ?? statusData?.preferences?.wa_mode ?? 'auto_fallback';
      const nextAuto = patch.wa_auto_send_invoice ?? statusData?.preferences?.wa_auto_send_invoice ?? false;
      const res = await api.put('/pos/whatsapp/preferences', {
        wa_mode: nextMode,
        wa_auto_send_invoice: nextAuto,
      });
      setStatusData((prev) => ({
        ...(prev || {}),
        preferences: res.data?.preferences || { wa_mode: nextMode, wa_auto_send_invoice: nextAuto },
      }));
      setTestMode(nextMode);
      notify('success', res.data?.message || 'WhatsApp mode updated.');
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to save WhatsApp preference');
    } finally {
      setSavingPref(false);
    }
  };

  const handleTestSend = async (e) => {
    e.preventDefault();
    if (!testPhone.trim()) return notify('error', 'Enter recipient WhatsApp number to test.');
    setTesting(true);
    setTestResult(null);
    try {
      const data = await sendUnifiedTestMessage({
        phone: testPhone.trim(),
        mode: testMode,
        message: testMsg.trim(),
      });
      setTestResult({ ok: true, message: data?.message || 'Test message sent!' });
      notify('success', data?.message || 'Test WhatsApp sent!');
      loadAll({ silent: true });
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to send test WhatsApp message';
      setTestResult({ ok: false, message: msg });
      notify('error', msg);
    } finally {
      setTesting(false);
    }
  };

  const devWa = statusData?.device_whatsapp || {};
  const sysWa = statusData?.system_whatsapp || {};
  const prefs = statusData?.preferences || { wa_mode: 'auto_fallback', wa_auto_send_invoice: false };
  const devConnected = devWa.status === 'connected';
  const sysConnected = sysWa.status === 'connected';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header Banner */}
      <div className="card" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 42, height: 42, borderRadius: 10, background: '#111317', color: '#4ADE80', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MessageCircle size={22} />
          </div>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>WhatsApp Invoice &amp; Messaging Hub</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Pair this POS terminal ({deviceInfo?.device_code || statusData?.device_code || 'Counter Terminal'}) via QR code OR send via central System WhatsApp
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className={`badge ${statusData?.effective_ready ? 'badge-green' : 'badge-red'}`} style={{ padding: '5px 12px', fontSize: 12 }}>
            {statusData?.effective_ready ? 'Ready for Invoice PDFs' : 'Action Needed: Connect WhatsApp'}
          </span>
          <button type="button" className="btn btn-outline" onClick={() => loadAll()}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Mode Selection Card */}
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 14.5, fontWeight: 800 }}>1. Delivery Mode Selection (This POS Counter)</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Choose whether invoices send from your counter's WhatsApp QR, central System Server, or Both.</div>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              disabled={savingPref}
              checked={Boolean(prefs.wa_auto_send_invoice)}
              onChange={(e) => handleSavePref({ wa_auto_send_invoice: e.target.checked })}
            />
            Auto-send Invoice PDF on checkout when phone entered
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = prefs.wa_mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={savingPref}
                onClick={() => handleSavePref({ wa_mode: opt.id })}
                style={{
                  textAlign: 'left',
                  padding: 14,
                  borderRadius: 12,
                  cursor: 'pointer',
                  border: active ? '2px solid #111317' : '1px solid var(--border-color)',
                  background: active ? '#111317' : 'var(--bg-subtle)',
                  color: active ? '#FFFFFF' : 'var(--text-primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Icon size={18} style={{ color: active ? '#E4BB71' : '#111317' }} />
                  {active && <span className="badge badge-green" style={{ fontSize: 10 }}>ACTIVE</span>}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{opt.title}</div>
                <div style={{ fontSize: 11.5, opacity: active ? 0.8 : 0.72, lineHeight: 1.35 }}>{opt.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dual Connection Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 14 }}>
        {/* CARD 1: THIS POS DEVICE QR PAIRING */}
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                <Smartphone size={16} /> 2A. This POS Device WhatsApp (`{statusData?.device_instance_name || 'device'}`)
              </h3>
              <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                {devConnected ? (
                  <>
                    <CheckCircle2 size={15} style={{ color: '#16A34A' }} />
                    <span style={{ color: '#16A34A' }}>Connected (+{devWa.phoneNumber || 'Paired'})</span>
                  </>
                ) : ['connecting', 'qr_generated', 'reconnecting'].includes(devWa.status) ? (
                  <>
                    <RefreshCw size={15} style={{ color: '#D97706' }} />
                    <span style={{ color: '#D97706' }}>
                      {devWa.qrCode ? 'Scan QR Code Now' : 'Connecting to WhatsApp...'}
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle size={15} style={{ color: '#DC2626' }} />
                    <span style={{ color: '#DC2626' }}>Disconnected</span>
                  </>
                )}
              </div>
              {devWa.lastError && <div style={{ fontSize: 11.5, color: '#DC2626', marginTop: 4 }}>{devWa.lastError}</div>}
              {devWa.persistedOnDevice && (
                <div style={{ fontSize: 11, color: '#15803D', marginTop: 3, fontWeight: 600 }}>
                  Saved on this PC App ({devWa.hasSavedSession ? 'Auto-restores on app reopen & updates — no rescan needed' : 'Will save locally across app reopen & updates'})
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {!devConnected && (
                <>
                  <button type="button" className="btn btn-gold" style={{ fontSize: 12 }} disabled={pairingBusy} onClick={handleGenerateQr}>
                    <QrCode size={14} /> Generate QR
                  </button>
                  <button type="button" className="btn btn-outline" style={{ fontSize: 12 }} disabled={pairingBusy} onClick={handleConnect}>
                    Reconnect
                  </button>
                </>
              )}
              {devConnected && (
                <button type="button" className="btn btn-danger" style={{ fontSize: 12 }} disabled={pairingBusy} onClick={handleDisconnect}>
                  <LogOut size={14} /> Unpair Device
                </button>
              )}
            </div>
          </div>

          {devWa.qrCode && !devConnected && (
            <div style={{ textAlign: 'center', padding: 14, background: '#FFFFFF', borderRadius: 12, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#92400E', marginBottom: 8 }}>
                Open WhatsApp → Linked Devices → Link a Device
              </div>
              <img
                src={devWa.qrCode}
                alt="POS Device WhatsApp QR"
                style={{ width: 220, height: 220, margin: '0 auto', border: '3px solid #25D366', borderRadius: 10 }}
              />
              <div style={{ fontSize: 11, color: '#6B7280', marginTop: 8 }}>
                QR auto-refreshes every 3s · Expires in ~60 seconds
              </div>
            </div>
          )}

          {!devWa.qrCode && !devConnected && (
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Click <strong>Generate QR</strong> to link your own counter WhatsApp number to this computer, OR keep Mode on <strong>Smart Both / System Server</strong> to send via the store's central WhatsApp.
            </div>
          )}
        </div>

        {/* CARD 2: SYSTEM SERVER WHATSAPP & QUICK TEST */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
              <Server size={16} /> 2B. System Server Default (`{sysWa.name || 'default'}`)
            </h3>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: sysConnected ? '#16A34A' : '#DC2626' }}>
                  {sysConnected ? `Connected (+${sysWa.phoneNumber || 'System'})` : `Disconnected (${sysWa.status || 'offline'})`}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Managed centrally in Website Admin → WhatsApp Management
                </div>
              </div>
              <span className={`badge ${sysConnected ? 'badge-green' : 'badge-amber'}`}>
                {sysConnected ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
            {sysWa.lastError && <div style={{ fontSize: 11.5, color: '#DC2626' }}>{sysWa.lastError}</div>}
          </div>

          {/* Live Test Message Card */}
          <form onSubmit={handleTestSend} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 9 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Send size={15} /> Test Live WhatsApp Delivery
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.85fr', gap: 8 }}>
              <input
                className="input"
                placeholder="Customer phone (e.g. 9876543210)"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
              />
              <select className="select" value={testMode} onChange={(e) => setTestMode(e.target.value)}>
                <option value="auto_fallback">Smart Both (Auto)</option>
                <option value="device_own">Device QR Only</option>
                <option value="system_default">System Server Only</option>
              </select>
            </div>
            <input
              className="input"
              placeholder="Optional custom test message..."
              value={testMsg}
              onChange={(e) => setTestMsg(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ fontSize: 11.5 }}
                disabled={!testPhone.trim()}
                onClick={() => {
                  const clean = testPhone.replace(/\D/g, '');
                  const num = clean.length === 10 ? `91${clean}` : clean;
                  const url = `https://wa.me/${num}?text=${encodeURIComponent(testMsg.trim() || 'Hello from Shri Ram Clothings!')}`;
                  if (window.posDesktop?.openExternal) window.posDesktop.openExternal(url);
                  else window.open(url, '_blank');
                }}
              >
                <ExternalLink size={12} /> Open in Desktop WhatsApp
              </button>
              <button type="submit" className="btn btn-navy" disabled={testing || loading}>
                <Send size={14} /> {testing ? 'Sending...' : 'Send Test Message'}
              </button>
            </div>

            {testResult && (
              <div
                style={{
                  padding: 9,
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  background: testResult.ok ? '#DCFCE7' : '#FEE2E2',
                  color: testResult.ok ? '#166534' : '#991B1B',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {testResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>{testResult.message}</span>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Recent Counter Logs */}
      <div className="card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ fontSize: 14.5, fontWeight: 800 }}>Recent WhatsApp Invoice &amp; Message Logs</h3>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Showing latest 60 events</span>
        </div>
        <div className="table-wrap">
          <table className="pos-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Recipient</th>
                <th>Type</th>
                <th>Sender</th>
                <th>Status</th>
                <th>Details / Error</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{new Date(l.created_at).toLocaleString('en-IN')}</td>
                  <td>
                    <strong>{l.recipient_phone}</strong>
                    {l.recipient_name ? <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{l.recipient_name}</div> : null}
                  </td>
                  <td><span className="badge badge-slate">{l.message_type}</span></td>
                  <td style={{ fontSize: 11.5 }}>{l.sender_phone ? `+${l.sender_phone}` : l.instance_name || 'System'}</td>
                  <td>
                    <span className={`badge ${['sent', 'delivered', 'read'].includes(l.status) ? 'badge-green' : l.status === 'failed' ? 'badge-red' : 'badge-amber'}`}>
                      {l.status}
                    </span>
                  </td>
                  <td style={{ fontSize: 11.5, maxWidth: 320, color: l.error_message ? '#DC2626' : 'var(--text-muted)' }}>
                    {l.error_message || l.message_content?.slice(0, 70)}
                  </td>
                </tr>
              ))}
              {!logs.length && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    No WhatsApp logs recorded for this counter yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

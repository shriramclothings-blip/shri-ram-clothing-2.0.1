import { useState, useEffect } from 'react';
import { MessageSquare, Phone, CheckCircle, XCircle, RefreshCw, Send, Users, BarChart3, MessageCircle } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import AdminWhatsAppChat from './AdminWhatsAppChat';

export default function AdminWhatsApp() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(null);
  const [logs, setLogs] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [activeTab, setActiveTab] = useState('status'); // 'status', 'logs', 'analytics', 'chat'
  const [qrCode, setQrCode] = useState(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiStatus, setAiStatus] = useState(null);
  const [instances, setInstances] = useState([]);
  const [testPhone, setTestPhone] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [testingSend, setTestingSend] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    fetchStatus();
    fetchInstances();
    fetchLogs();
    fetchAnalytics();
    fetchUnreadCount();
    fetchAIStatus();
    
    // Poll status every 10 s so QR / connected state updates automatically
    const statusInterval = setInterval(() => {
      fetchStatus();
      fetchInstances();
    }, 10000);

    // Poll for unread count every 15 seconds
    const interval = setInterval(() => {
      fetchUnreadCount();
      fetchAIStatus();
    }, 15000);
    return () => {
      clearInterval(statusInterval);
      clearInterval(interval);
    };
  }, []);

  const fetchAIStatus = async () => {
    try {
      const res = await api.get('/whatsapp/ai/status');
      setAiStatus(res.data.aiStatus);
      setAiEnabled(res.data.aiStatus?.enabled || false);
    } catch (err) {
      console.error('Failed to fetch AI status:', err);
    }
  };

  const handleToggleAI = async () => {
    try {
      const newState = !aiEnabled;
      await api.put('/whatsapp/ai/toggle', { enabled: newState });
      setAiEnabled(newState);
      toast.success(`AI Chatbot ${newState ? 'enabled' : 'disabled'}`);
      fetchAIStatus();
    } catch (err) {
      toast.error('Failed to toggle AI chatbot');
    }
  };

  const fetchUnreadCount = async () => {
    try {
      const res = await api.get('/whatsapp/conversations/unread/count');
      setUnreadCount(res.data.unreadConversations || 0);
    } catch (err) {
      console.error('Failed to fetch unread count:', err);
    }
  };

  const fetchStatus = async () => {
    try {
      const res = await api.get('/whatsapp/instances/default/status');
      const data = res.data?.instance || res.data;
      setStatus(data);
      if (data?.qrCode && data?.status !== 'connected') {
        setQrCode(data.qrCode);
      } else if (data?.status === 'connected') {
        setQrCode(null);
      }
    } catch (err) {
      console.error('Failed to fetch WhatsApp status:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchInstances = async () => {
    try {
      const res = await api.get('/whatsapp/instances');
      setInstances(res.data?.instances || []);
    } catch (_) {}
  };

  const handleSetDefault = async (name) => {
    try {
      const res = await api.post(`/whatsapp/instances/${encodeURIComponent(name)}/set-default`);
      toast.success(res.data?.message || `Updated default instance to ${name}`);
      fetchInstances();
      fetchStatus();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to set default instance');
    }
  };

  const handleTestSend = async (e) => {
    e.preventDefault();
    if (!testPhone.trim()) return toast.error('Enter recipient phone number');
    setTestingSend(true);
    setTestResult(null);
    try {
      const res = await api.post('/whatsapp/test', {
        phone: testPhone.trim(),
        customMessage: testMsg.trim(),
      });
      setTestResult({ ok: true, message: res.data?.message || 'Test message sent!' });
      toast.success(res.data?.message || 'Test message sent!');
      fetchLogs();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to send test message';
      setTestResult({ ok: false, message: msg });
      toast.error(msg);
      fetchLogs();
    } finally {
      setTestingSend(false);
    }
  };

  const fetchLogs = async () => {
    try {
      const res = await api.get('/whatsapp/logs?limit=50');
      setLogs(res.data.logs || []);
    } catch (err) {
      console.error('Failed to fetch logs:', err);
    }
  };

  const fetchAnalytics = async () => {
    try {
      const res = await api.get('/whatsapp/analytics');
      // Backend wraps in { success, analytics: {...} } — unwrap it
      setAnalytics(res.data.analytics || res.data);
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
    }
  };

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      // createInstance triggers the Baileys socket — QR appears a few seconds later via polling.
      // Backend accepts instanceName (not instanceId).
      await api.post('/whatsapp/instances/create', { instanceName: 'default' });
      toast.success('Connecting… QR code will appear shortly. Check below.');
    } catch (err) {
      const msg = err.response?.data?.message || '';
      // "already connected" is not a real error — just refresh status
      if (msg.includes('already connected')) {
        toast.success('WhatsApp is already connected!');
        fetchStatus();
        setIsConnecting(false);
        return;
      }
      toast.error(msg || 'Failed to start WhatsApp connection');
      setIsConnecting(false);
      return;
    }

    // Poll status every 3 s — stop once connected or QR appears
    const pollInterval = setInterval(async () => {
      try {
        const statusRes = await api.get('/whatsapp/instances/default/status');
        const data = statusRes.data?.instance || statusRes.data;
        setStatus(data);

        if (data?.status === 'connected') {
          clearInterval(pollInterval);
          setQrCode(null);
          toast.success('WhatsApp connected successfully! ✅');
          setIsConnecting(false);
        } else if (data?.qrCode) {
          setQrCode(data.qrCode);
        }
      } catch (_) {}
    }, 3000);

    // Stop polling after 2 minutes regardless
    setTimeout(() => {
      clearInterval(pollInterval);
      setIsConnecting(false);
    }, 120000);
  };

  const handleReset = async () => {
    if (!confirm('Reset WhatsApp connection? You will need to scan the QR code again.')) return;
    try {
      setQrCode(null);
      setStatus(s => ({ ...s, status: 'connecting' }));
      await api.post('/whatsapp/instances/default/reset');
      toast.success('Resetting… QR code will appear in ~10 seconds.');

      // Poll for the new QR
      const pollInterval = setInterval(async () => {
        try {
          const statusRes = await api.get('/whatsapp/instances/default/status');
          const data = statusRes.data?.instance || statusRes.data;
          setStatus(data);
          if (data?.qrCode) {
            setQrCode(data.qrCode);
            clearInterval(pollInterval);
          }
          if (data?.status === 'connected') clearInterval(pollInterval);
        } catch (_) {}
      }, 3000);

      setTimeout(() => clearInterval(pollInterval), 120000);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset connection');
    }
  };

  const tabButtonStyle = (isActive) => ({
    flex: 1,
    padding: '12px 16px',
    background: isActive ? '#1a1a18' : '#fff',
    color: isActive ? '#faf9f7' : '#9e9a94',
    border: `1px solid ${isActive ? '#1a1a18' : '#e6e0d8'}`,
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    fontFamily: 'inherit',
    transition: 'all 0.2s',
  });

  const cardStyle = {
    background: '#faf9f7',
    border: '1px solid #e6e0d8',
    padding: '24px',
    marginBottom: '20px',
  };

  if (loading) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <RefreshCw size={32} className="spin" style={{ color: '#c9a96e' }} />
        <p style={{ marginTop: 16, color: '#9e9a94' }}>Loading WhatsApp settings...</p>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', maxWidth: 1200, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <MessageSquare size={28} style={{ color: '#25D366' }} />
          <h1 style={{ fontSize: 28, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
            WhatsApp Management
          </h1>
        </div>
        <p style={{ color: '#9e9a94', fontSize: 14 }}>
          Manage WhatsApp connection, view logs, and monitor analytics
        </p>
      </div>

      {/* Tab Navigation */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        <button onClick={() => setActiveTab('status')} style={tabButtonStyle(activeTab === 'status')}>
          <Phone size={14} />
          Connection Status
        </button>
        <button 
          onClick={() => setActiveTab('chat')} 
          style={{
            ...tabButtonStyle(activeTab === 'chat'),
            position: 'relative'
          }}
        >
          <MessageCircle size={14} />
          Live Chat
          {unreadCount > 0 && (
            <span style={{
              position: 'absolute',
              top: -6,
              right: -6,
              background: '#ef4444',
              color: '#fff',
              borderRadius: '50%',
              width: 20,
              height: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10,
              fontWeight: 700
            }}>
              {unreadCount}
            </span>
          )}
        </button>
        <button onClick={() => setActiveTab('logs')} style={tabButtonStyle(activeTab === 'logs')}>
          <Send size={14} />
          Message Logs
        </button>
        <button onClick={() => setActiveTab('analytics')} style={tabButtonStyle(activeTab === 'analytics')}>
          <BarChart3 size={14} />
          Analytics
        </button>
      </div>

      {/* Status Tab */}
      {activeTab === 'status' && (
        <div>
          {/* Connection Status Card */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 600, color: '#1a1a18', marginBottom: 8 }}>
                  Connection Status
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {status?.status === 'connected' ? (
                    <>
                      <CheckCircle size={20} style={{ color: '#22c55e' }} />
                      <span style={{ color: '#22c55e', fontWeight: 600, fontSize: 14 }}>Connected</span>
                    </>
                  ) : status?.status === 'connecting' || status?.status === 'reconnecting' ? (
                    <>
                      <RefreshCw size={20} style={{ color: '#f59e0b', animation: 'spin 1s linear infinite' }} />
                      <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: 14 }}>
                        {status.status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle size={20} style={{ color: '#ef4444' }} />
                      <span style={{ color: '#ef4444', fontWeight: 600, fontSize: 14 }}>Disconnected</span>
                    </>
                  )}
                </div>
                {status?.lastError && (
                  <p style={{ fontSize: 11, color: '#dc2626', marginTop: 6, marginBottom: 0 }}>
                    {status.lastError}
                  </p>
                )}
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={fetchStatus}
                  style={{
                    padding: '10px 14px', background: '#fff', border: '1px solid #e6e0d8',
                    cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em',
                    textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6,
                  }}
                >
                  <RefreshCw size={13} /> Refresh
                </button>

                {status?.status === 'connected' ? (
                  <button
                    onClick={handleReset}
                    style={{
                      padding: '10px 16px', background: '#ef4444', color: '#fff', border: 'none',
                      cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Logout / Reset
                  </button>
                ) : (
                  <>
                    {/* Generate QR — always works via reset */}
                    <button
                      onClick={handleReset}
                      style={{
                        padding: '10px 16px', background: '#25D366', color: '#fff', border: 'none',
                        cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em',
                        textTransform: 'uppercase',
                      }}
                    >
                      Generate QR Code
                    </button>
                    {/* Connect (only shows when no QR yet and not currently looping) */}
                    {!qrCode && !isConnecting && (
                      <button
                        onClick={handleConnect}
                        style={{
                          padding: '10px 16px', background: '#1a1a18', color: '#faf9f7', border: 'none',
                          cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Connect
                      </button>
                    )}
                    {isConnecting && (
                      <span style={{ padding: '10px 16px', fontSize: 11, color: '#9e9a94', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                        Connecting…
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Connected phone number */}
            {status?.status === 'connected' && status?.phoneNumber && (
              <div style={{ background: '#f0fdf4', border: '1px solid #86efac', padding: '16px', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Phone size={18} style={{ color: '#16a34a' }} />
                  <div>
                    <p style={{ fontSize: 11, color: '#166534', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Connected Number
                    </p>
                    <p style={{ fontSize: 16, color: '#166534', fontWeight: 700, margin: 0 }}>
                      +{status.phoneNumber}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* QR Code display */}
            {qrCode && status?.status !== 'connected' && (
              <div style={{ marginTop: 8, textAlign: 'center' }}>
                <div style={{ background: '#fff8e6', border: '1px solid #fcd34d', padding: '12px 16px', marginBottom: 16, display: 'inline-block' }}>
                  <p style={{ margin: 0, fontSize: 13, color: '#92400e', fontWeight: 600 }}>
                    ⏱ QR code expires in ~60 seconds — scan quickly!
                  </p>
                </div>
                <div style={{ display: 'inline-block', padding: 20, background: '#fff', border: '3px solid #25D366' }}>
                  <img src={qrCode} alt="WhatsApp QR Code" style={{ width: 260, height: 260, display: 'block' }} />
                </div>
                <p style={{ fontSize: 13, color: '#5a5750', marginTop: 14, fontWeight: 500 }}>
                  Open WhatsApp → <strong>Settings → Linked Devices → Link a Device</strong>
                </p>
                <p style={{ fontSize: 11, color: '#9e9a94', marginTop: 4 }}>
                  After scanning, status will update automatically within 10 seconds
                </p>
              </div>
            )}

            {/* Disconnected guidance */}
            {status?.status === 'disconnected' && !qrCode && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '16px', marginTop: 8 }}>
                <p style={{ margin: '0 0 8px', fontSize: 13, color: '#991b1b', fontWeight: 600 }}>
                  WhatsApp is not connected
                </p>
                <p style={{ margin: 0, fontSize: 12, color: '#7f1d1d' }}>
                  Click <strong>Generate QR Code</strong> above, then scan with your WhatsApp mobile app under Settings → Linked Devices.
                </p>
              </div>
            )}
          </div>

          {/* AI Chatbot Status Card */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 600, color: '#1a1a18', marginBottom: 8 }}>
                  🤖 AI Chatbot (Auto-Reply)
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {aiEnabled ? (
                    <>
                      <CheckCircle size={20} style={{ color: '#22c55e' }} />
                      <span style={{ color: '#22c55e', fontWeight: 600, fontSize: 14 }}>
                        Enabled - Auto-replying to customers
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle size={20} style={{ color: '#ef4444' }} />
                      <span style={{ color: '#ef4444', fontWeight: 600, fontSize: 14 }}>
                        Disabled - Manual replies only
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={handleToggleAI}
                style={{
                  padding: '10px 20px',
                  background: aiEnabled ? '#ef4444' : '#22c55e',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                }}
              >
                {aiEnabled ? 'Disable AI' : 'Enable AI'}
              </button>
            </div>

            <div style={{ 
              background: aiEnabled ? '#f0fdf4' : '#fef2f2', 
              border: `1px solid ${aiEnabled ? '#86efac' : '#fecaca'}`,
              padding: '16px',
              marginTop: 16,
            }}>
              <p style={{ fontSize: 13, color: aiEnabled ? '#166534' : '#991b1b', margin: '0 0 8px 0', fontWeight: 600 }}>
                {aiEnabled ? '✨ AI is actively replying to customer messages' : '⚠️ Customers will not receive automatic replies'}
              </p>
              <p style={{ fontSize: 12, color: aiEnabled ? '#166534' : '#991b1b', margin: 0 }}>
                {aiEnabled 
                  ? 'AI automatically handles: Greetings, Order tracking, Product inquiries, Returns, Payments, Support'
                  : 'Enable AI to automatically respond to customer queries with product info, order tracking, and support'}
              </p>
            </div>

            {aiStatus && (
              <div style={{ marginTop: 16, fontSize: 12, color: '#5a5750' }}>
                <p style={{ margin: '4px 0' }}>
                  <strong>AI Model:</strong> {aiStatus.hasGroqKey ? `${aiStatus.model || 'openai/gpt-oss-120b'} ✅` : 'Fallback responses (Add GROQ_API_KEY) ⚠️'}
                </p>
                <p style={{ margin: '4px 0' }}>
                  <strong>Response Delay:</strong> {aiStatus.responseDelay / 1000} seconds (natural timing)
                </p>
                <p style={{ margin: '4px 0' }}>
                  <strong>Company:</strong> {aiStatus.companyName}
                </p>
              </div>
            )}
            <div style={{ marginTop: 16 }}>
              <button
                onClick={async () => {
                  try {
                    const res = await api.post('/whatsapp/ai/test', { message: 'Hello, what products do you have?' });
                    toast.success('AI is working! Check console for response.');
                    console.log('AI Test Response:', res.data);
                  } catch (err) {
                    toast.error('AI test failed: ' + (err.response?.data?.message || err.message));
                  }
                }}
                style={{
                  padding: '8px 16px',
                  background: '#f5f0e8',
                  border: '1px solid #c9a96e',
                  color: '#c9a96e',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                }}
              >
                🧪 Test AI Response
              </button>
            </div>
          </div>

          {/* Live Test Send + Connected System & POS Device Instances */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 20 }}>
            <form onSubmit={handleTestSend} style={{ ...cardStyle, marginBottom: 0 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: '#1a1a18', marginBottom: 10 }}>
                🧪 Test WhatsApp Delivery &amp; PDF Readiness
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input
                  type="text"
                  placeholder="Recipient WhatsApp Phone (e.g. 9876543210)"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  style={{ padding: '10px 12px', border: '1px solid #e6e0d8', background: '#fff', fontSize: 13 }}
                />
                <input
                  type="text"
                  placeholder="Optional custom test message..."
                  value={testMsg}
                  onChange={(e) => setTestMsg(e.target.value)}
                  style={{ padding: '10px 12px', border: '1px solid #e6e0d8', background: '#fff', fontSize: 13 }}
                />
                <button
                  type="submit"
                  disabled={testingSend}
                  style={{
                    padding: '10px 16px', background: '#1a1a18', color: '#fff', border: 'none',
                    cursor: testingSend ? 'wait' : 'pointer', fontSize: 11, fontWeight: 600,
                    letterSpacing: '0.1em', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  }}
                >
                  <Send size={13} /> {testingSend ? 'Sending Test...' : 'Send Live Test Message'}
                </button>
                {testResult && (
                  <div style={{
                    padding: '10px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                    background: testResult.ok ? '#f0fdf4' : '#fef2f2',
                    color: testResult.ok ? '#166534' : '#991b1b',
                    border: `1px solid ${testResult.ok ? '#86efac' : '#fecaca'}`,
                  }}>
                    {testResult.message}
                  </div>
                )}
              </div>
            </form>

            <div style={{ ...cardStyle, marginBottom: 0 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: '#1a1a18', marginBottom: 10 }}>
                📱 System &amp; POS Counter WhatsApp Sessions ({instances.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                {instances.map((inst) => (
                  <div key={inst.instance_name} style={{ padding: '8px 10px', background: '#fff', border: '1px solid #e6e0d8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 12 }}>
                      <strong>{inst.instance_name}</strong>{' '}
                      {inst.is_default && <span style={{ fontSize: 10, background: '#1a1a18', color: '#fff', padding: '1px 6px' }}>DEFAULT</span>}
                      <div style={{ fontSize: 11, color: '#5a5750' }}>
                        {inst.live_status === 'connected' ? `Connected (+${inst.phone_number || ''})` : `${inst.live_status || inst.status}${inst.last_error ? ` — ${inst.last_error}` : ''}`}
                      </div>
                    </div>
                    {!inst.is_default && inst.live_status === 'connected' && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(inst.instance_name)}
                        style={{ padding: '4px 8px', fontSize: 10, fontWeight: 600, background: '#f5f0e8', border: '1px solid #c9a96e', color: '#1a1a18', cursor: 'pointer' }}
                      >
                        Set Default
                      </button>
                    )}
                  </div>
                ))}
                {instances.length === 0 && <p style={{ fontSize: 12, color: '#9e9a94', margin: 0 }}>No instances registered yet.</p>}
              </div>
            </div>
          </div>

          {/* Info Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16 }}>
            <div style={cardStyle}>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', marginBottom: 12 }}>
                Features Active
              </h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                <li style={{ fontSize: 13, color: '#5a5750', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle size={16} style={{ color: '#22c55e' }} />
                  Password Reset OTP
                </li>
                <li style={{ fontSize: 13, color: '#5a5750', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle size={16} style={{ color: '#22c55e' }} />
                  Phone Login/Signup
                </li>
                <li style={{ fontSize: 13, color: '#5a5750', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle size={16} style={{ color: '#22c55e' }} />
                  Order Notifications
                </li>
              </ul>
            </div>

            <div style={cardStyle}>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', marginBottom: 12 }}>
                Setup URL
              </h3>
              <p style={{ fontSize: 12, color: '#9e9a94', marginBottom: 12 }}>
                Access the standalone setup page:
              </p>
              <a 
                href={`${api.defaults.baseURL.replace('/api', '')}/whatsapp-setup.html`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-block',
                  padding: '8px 12px',
                  background: '#f5f0e8',
                  border: '1px solid #e6e0d8',
                  color: '#c9a96e',
                  textDecoration: 'none',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                }}
              >
                Open Setup Page →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Live Chat Tab */}
      {activeTab === 'chat' && (
        <AdminWhatsAppChat />
      )}

      {/* Logs Tab */}
      {activeTab === 'logs' && (
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
              Recent Messages
            </h2>
            <button
              onClick={fetchLogs}
              style={{
                padding: '8px 12px',
                background: '#fff',
                border: '1px solid #e6e0d8',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>

          {logs.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#9e9a94', padding: '40px 0' }}>
              No messages sent yet
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e6e0d8' }}>
                    <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 11, fontWeight: 600, color: '#5a5750', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Phone
                    </th>
                    <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 11, fontWeight: 600, color: '#5a5750', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Type
                    </th>
                    <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 11, fontWeight: 600, color: '#5a5750', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Status
                    </th>
                    <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 11, fontWeight: 600, color: '#5a5750', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Details / Error
                    </th>
                    <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 11, fontWeight: 600, color: '#5a5750', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Date
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #f0ece6' }}>
                      <td style={{ padding: '12px 8px', fontSize: 13, color: '#1a1a18' }}>
                        {log.recipient_phone || log.phone_number || '-'}
                      </td>
                      <td style={{ padding: '12px 8px', fontSize: 13, color: '#5a5750' }}>
                        {log.message_type || 'text'}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <span style={{
                          display: 'inline-block',
                          padding: '4px 8px',
                          fontSize: 10,
                          fontWeight: 600,
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                          background: ['sent', 'delivered', 'read'].includes(log.status) ? '#f0fdf4' : '#fef2f2',
                          color: ['sent', 'delivered', 'read'].includes(log.status) ? '#16a34a' : '#dc2626',
                          border: `1px solid ${['sent', 'delivered', 'read'].includes(log.status) ? '#86efac' : '#fecaca'}`,
                        }}>
                          {log.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px', fontSize: 12, color: log.error_message ? '#dc2626' : '#5a5750', maxWidth: 280 }}>
                        {log.error_message || log.message_content?.slice(0, 80) || '-'}
                      </td>
                      <td style={{ padding: '12px 8px', fontSize: 12, color: '#9e9a94' }}>
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Analytics Tab */}
      {activeTab === 'analytics' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 20 }}>
            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <Send size={20} style={{ color: '#c9a96e' }} />
                <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
                  Total Sent
                </h3>
              </div>
              <p style={{ fontSize: 28, fontWeight: 700, color: '#1a1a18', margin: 0 }}>
                {analytics?.totalSent ?? 0}
              </p>
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <CheckCircle size={20} style={{ color: '#22c55e' }} />
                <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
                  Delivered
                </h3>
              </div>
              <p style={{ fontSize: 28, fontWeight: 700, color: '#22c55e', margin: 0 }}>
                {analytics?.delivered ?? 0}
              </p>
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <XCircle size={20} style={{ color: '#ef4444' }} />
                <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
                  Failed
                </h3>
              </div>
              <p style={{ fontSize: 28, fontWeight: 700, color: '#ef4444', margin: 0 }}>
                {analytics?.failed ?? 0}
              </p>
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <Users size={20} style={{ color: '#c9a96e' }} />
                <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
                  Unique Users
                </h3>
              </div>
              <p style={{ fontSize: 28, fontWeight: 700, color: '#1a1a18', margin: 0 }}>
                {analytics?.analytics?.uniqueNumbers ?? analytics?.uniqueNumbers ?? 0}
              </p>
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <MessageSquare size={20} style={{ color: '#6366f1' }} />
                <h3 style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18', margin: 0 }}>
                  Incoming
                </h3>
              </div>
              <p style={{ fontSize: 28, fontWeight: 700, color: '#6366f1', margin: 0 }}>
                {analytics?.analytics?.totalIncoming ?? analytics?.totalIncoming ?? 0}
              </p>
            </div>
          </div>

          {analytics?.byType && (
            <div style={cardStyle}>
              <h3 style={{ fontSize: 16, fontWeight: 600, color: '#1a1a18', marginBottom: 16 }}>
                Messages by Type
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {Object.entries(analytics.byType).map(([type, count]) => (
                  <div key={type} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 13, color: '#5a5750', textTransform: 'capitalize' }}>
                      {type}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#1a1a18' }}>
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

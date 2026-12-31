import React, { useState } from 'react';
import { Lock, Mail, Server, ShieldCheck, AlertCircle, Monitor } from 'lucide-react';
import { api, setApiBaseUrl, setAuthToken, DEFAULT_CLOUD_BACKEND, DEFAULT_LOCAL_BACKEND } from '../services/api';
import { vault } from '../services/vault';

export default function LoginScreen({ initialBackendUrl, appInfo, onLoginSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [backendUrl, setBackendUrl] = useState(initialBackendUrl || DEFAULT_CLOUD_BACKEND);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your staff email/phone and password.');
      return;
    }
    setLoading(true);
    try {
      setApiBaseUrl(backendUrl.trim());
      const res = await api.post('/auth/login', {
        email: email.trim(),
        password,
      });
      const { token, user } = res.data || {};
      if (!token || !user) {
        throw new Error('Invalid response from Shri Ram Clothings central server.');
      }
      const allowedRoles = [
        'super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager',
        'manager', 'inventory_manager', 'cashier', 'accountant',
        'staff', 'employee', 'auditor', 'warehouse', 'delivery', 'support',
      ];
      if (!allowedRoles.includes(String(user.role || '').toLowerCase())) {
        throw new Error(`Access denied for role "${user.role}". POS requires staff, cashier, manager, or admin credentials.`);
      }

      setAuthToken(token);
      await vault.set('pos_auth', { token, user, logged_in_at: new Date().toISOString() });
      const prevSettings = await vault.get('pos_settings', {});
      await vault.set('pos_settings', { ...prevSettings, backendUrl: backendUrl.trim() });

      onLoginSuccess({ token, user, backendUrl: backendUrl.trim() });
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Unable to connect to Shri Ram Clothings backend.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        background: 'radial-gradient(circle at 20% 20%, #23262F 0%, #131519 45%, #090A0D 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 450,
          background: '#FFFFFF',
          borderRadius: 18,
          boxShadow: '0 28px 72px rgba(0, 0, 0, 0.55)',
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(180deg, #171A21 0%, #111317 100%)',
            padding: '28px 28px 22px',
            textAlign: 'center',
            borderBottom: '2px solid #E4BB71',
          }}
        >
          <img
            src="./logo-light.png"
            alt="Shri Ram Clothings"
            style={{ height: 50, objectFit: 'contain', margin: '0 auto 10px' }}
          />
          <div style={{ color: '#FFFFFF', fontSize: 18, fontWeight: 700, letterSpacing: '0.06em' }}>
            SHRI RAM CLOTHINGS
          </div>
          <div style={{ color: '#E4BB71', fontSize: 11.5, fontWeight: 600, marginTop: 4, letterSpacing: '0.04em' }}>
            RETAIL POS · VERSION {appInfo?.version || '1.0.12'}
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {error && (
            <div
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                padding: '10px 12px',
                borderRadius: 8,
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Employee Email
            </label>
            <div style={{ position: 'relative' }}>
              <Mail size={15} style={{ position: 'absolute', left: 11, top: 10.5, color: '#64748B' }} />
              <input
                type="email"
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="cashier@shriramclothings.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
                required
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={15} style={{ position: 'absolute', left: 11, top: 10.5, color: '#64748B' }} />
              <input
                type="password"
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Enter your central password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowServerConfig(!showServerConfig)}
              style={{
                background: 'none',
                border: 'none',
                color: '#2563EB',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Server size={13} />
              {showServerConfig ? 'Hide Central Server Connection' : `Server: ${backendUrl}`}
            </button>

            {showServerConfig && (
              <div style={{ marginTop: 8, padding: 12, background: '#F8FAFC', borderRadius: 8, border: '1px solid #E2E8F0' }}>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#475569', marginBottom: 6 }}>
                  Central Backend URL
                </label>
                <input
                  type="url"
                  className="input"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  placeholder="https://shri-ram-clothing-2-0-1.onrender.com"
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ fontSize: 11, padding: '4px 10px' }}
                    onClick={() => setBackendUrl(DEFAULT_LOCAL_BACKEND)}
                  >
                    Local ({DEFAULT_LOCAL_BACKEND})
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ fontSize: 11, padding: '4px 10px' }}
                    onClick={() => setBackendUrl(DEFAULT_CLOUD_BACKEND)}
                  >
                    Live Render Production
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-navy"
            style={{ width: '100%', padding: '11px 16px', fontSize: 14, marginTop: 4 }}
          >
            <ShieldCheck size={16} />
            {loading ? 'Authenticating with Central Server...' : 'Sign In to POS Terminal'}
          </button>

          <div
            style={{
              marginTop: 6,
              paddingTop: 12,
              borderTop: '1px solid #E2E8F0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 11,
              color: '#64748B',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Monitor size={12} /> {appInfo?.installation_id || appInfo?.fingerprint || 'DESKTOP'}
            </span>
            <span>v{appInfo?.version || '1.0.12'}</span>
          </div>
          <div style={{ textAlign: 'center', fontSize: 10.5, color: '#94A3B8' }}>
            Technology & Management Partner: Dinesh Global Enterprise Private Limited
          </div>
        </form>
      </div>
    </div>
  );
}

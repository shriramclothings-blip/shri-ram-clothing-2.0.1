import { useState, useEffect, useCallback } from 'react';
import { HardDrive, Trash2, Save, ShieldCheck, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import {
  EXTENSION_GROUPS,
  STATUS_LABEL_MAP,
  getStatusBadgeStyle,
  formatBytes,
  mono,
} from './pfcHelpers';

export function PfcStorageManagement({ onOpenRequest }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [purging, setPurging] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/private-files/storage');
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load storage analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handlePurge = async () => {
    const days = data?.summary?.retention_days ?? 90;
    if (!window.confirm(`Purge stored files for completed/expired/revoked requests older than ${days} days?`)) return;
    setPurging(true);
    try {
      const res = await api.post('/admin/private-files/storage/purge', { older_than_days: days });
      toast.success(`Purged ${res.data.purged_count} file(s), freed ${formatBytes(res.data.freed_bytes)}`);
      load();
    } catch {
      toast.error('Retention purge failed');
    } finally {
      setPurging(false);
    }
  };

  if (loading) return <div className="skeleton" style={{ height: 240, borderRadius: 6 }} />;
  const s = data?.summary || {};
  const maxBytes = Number(s.max_total_storage_mb || 10240) * 1024 * 1024;
  const pct = maxBytes > 0 ? Math.min(100, (Number(s.active_bytes || 0) / maxBytes) * 100) : 0;
  const maxTypeBytes = Math.max(1, ...(data?.by_file_type || []).map((t) => Number(t.storage_bytes || 0)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <StatCard label="Total Uploaded Files" value={s.active_files ?? 0} sub={`${s.total_files ?? 0} cumulative`} />
        <StatCard label="Total Storage Used" value={formatBytes(s.active_bytes)} sub={`Limit: ${s.max_total_storage_mb ?? 10240} MB`} />
        <StatCard label="Requests With Files" value={s.requests_with_files ?? 0} sub="Active private archives" />
        <StatCard label="Retention Policy" value={`${s.retention_days ?? 90} days`} sub={data?.runtime?.cloudinary_configured ? 'Cloudinary Private' : 'Private Disk'} />
      </div>

      {/* Capacity bar + purge */}
      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <HardDrive size={15} />
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Storage Consumption</span>
            <span style={{ fontSize: 12, color: '#71717a' }}>({pct.toFixed(2)}% used)</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={load} style={mono.btnSecondary}><RefreshCw size={13} /> Refresh</button>
            <button onClick={handlePurge} disabled={purging} style={mono.btnPrimary}>
              <Trash2 size={13} /> {purging ? 'Purging…' : 'Run Retention Cleanup'}
            </button>
          </div>
        </div>
        <div style={{ width: '100%', height: 10, background: '#f4f4f5', border: '1px solid #e4e4e7', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ width: `${Math.max(pct > 0 ? 1 : 0, pct)}%`, height: '100%', background: '#0a0a0a' }} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 12, fontSize: 11.5, color: '#52525b' }}>
          <span>Active Default Provider: <strong style={{ color: '#0a0a0a' }}>{data?.runtime?.active_default_provider}</strong></span>
          <span>Cloudinary Configured: <strong style={{ color: '#0a0a0a' }}>{data?.runtime?.cloudinary_configured ? 'Yes (Authenticated Private)' : 'No (Local Private Vault)'}</strong></span>
          <span>ClamAV Malware Daemon: <strong style={{ color: '#0a0a0a' }}>{data?.runtime?.clamav_configured ? 'Connected' : 'Heuristic Scanner Active'}</strong></span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        {/* File Type Distribution */}
        <div style={{ ...mono.card, padding: 16 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0a0a0a', marginBottom: 12 }}>
            File Type Distribution
          </div>
          {(data?.by_file_type || []).length === 0 ? (
            <div style={{ fontSize: 12.5, color: '#71717a' }}>No uploaded files yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.by_file_type.map((t) => {
                const w = Math.max(2, (Number(t.storage_bytes) / maxTypeBytes) * 100);
                return (
                  <div key={`${t.extension}-${t.category}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                      <span style={{ fontWeight: 600, textTransform: 'uppercase', fontFamily: 'monospace' }}>.{t.extension} <span style={{ color: '#71717a', fontWeight: 400, fontFamily: 'Inter, sans-serif' }}>({t.category})</span></span>
                      <span style={{ color: '#52525b' }}>{t.files_count} files · {formatBytes(t.storage_bytes)}</span>
                    </div>
                    <div style={{ height: 6, background: '#f4f4f5', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ width: `${w}%`, height: '100%', background: '#18181b' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Provider breakdown */}
        <div style={{ ...mono.card, padding: 16 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0a0a0a', marginBottom: 12 }}>
            Storage Usage by Provider
          </div>
          {(data?.by_provider || []).length === 0 ? (
            <div style={{ fontSize: 12.5, color: '#71717a' }}>No files stored yet.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={mono.th}>Provider</th>
                  <th style={mono.th}>Files</th>
                  <th style={mono.th}>Size</th>
                </tr>
              </thead>
              <tbody>
                {data.by_provider.map((p) => (
                  <tr key={p.storage_provider}>
                    <td style={{ ...mono.td, fontFamily: 'monospace', fontSize: 12 }}>{p.storage_provider}</td>
                    <td style={mono.td}>{p.files_count}</td>
                    <td style={mono.td}>{formatBytes(p.storage_bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Storage by Request */}
      <div style={{ ...mono.card, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e4e4e7', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0a0a0a' }}>
          Storage Usage by Request
        </div>
        {(data?.by_request || []).length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', fontSize: 12.5, color: '#71717a' }}>No storage consumption recorded yet.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={mono.th}>Request ID</th>
                  <th style={mono.th}>Customer</th>
                  <th style={mono.th}>Title</th>
                  <th style={mono.th}>Status</th>
                  <th style={mono.th}>Files</th>
                  <th style={mono.th}>Storage Used</th>
                </tr>
              </thead>
              <tbody>
                {data.by_request.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onOpenRequest?.(r.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ ...mono.td, fontFamily: 'monospace', fontWeight: 600 }}>{r.request_code}</td>
                    <td style={mono.td}>{r.customer_name}</td>
                    <td style={mono.td}>{r.title}</td>
                    <td style={mono.td}>
                      <span style={{ ...getStatusBadgeStyle(r.status), fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 3, textTransform: 'uppercase' }}>
                        {STATUS_LABEL_MAP[r.status] || r.status}
                      </span>
                    </td>
                    <td style={mono.td}>{r.files_count}</td>
                    <td style={{ ...mono.td, fontWeight: 600 }}>{formatBytes(r.storage_bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function PfcSettings() {
  const [form, setForm] = useState(null);
  const [runtime, setRuntime] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/admin/private-files/settings')
      .then((res) => {
        setForm(res.data.settings);
        setRuntime(res.data.runtime);
      })
      .catch((err) => toast.error(err.response?.data?.message || 'Failed to load settings'));
  }, []);

  if (!form) return <div className="skeleton" style={{ height: 280, borderRadius: 6 }} />;

  const toggleExt = (ext) => {
    const list = Array.isArray(form.allowed_extensions) ? form.allowed_extensions : [];
    const next = list.includes(ext) ? list.filter((x) => x !== ext) : [...list, ext];
    setForm({ ...form, allowed_extensions: next });
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put('/admin/private-files/settings', form);
      setForm(res.data.settings);
      toast.success('Settings saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 980 }}>
      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 14 }}>
          Defaults & Retention Policy
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
          <div>
            <label style={mono.label}>Default Max Files</label>
            <input type="number" min={1} max={200} value={form.default_max_files} onChange={(e) => setForm({ ...form, default_max_files: Number(e.target.value) })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Default Max File Size (MB)</label>
            <input type="number" min={0.5} max={500} step={0.5} value={form.default_max_file_size_mb} onChange={(e) => setForm({ ...form, default_max_file_size_mb: Number(e.target.value) })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Default Expiry (Hours)</label>
            <input type="number" min={1} max={8760} value={form.default_expiry_hours} onChange={(e) => setForm({ ...form, default_expiry_hours: Number(e.target.value) })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Total Storage Limit (MB)</label>
            <input type="number" min={100} value={form.max_total_storage_mb} onChange={(e) => setForm({ ...form, max_total_storage_mb: Number(e.target.value) })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Retention Period (Days)</label>
            <input type="number" min={7} value={form.retention_days} onChange={(e) => setForm({ ...form, retention_days: Number(e.target.value) })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Signed URL TTL (Seconds)</label>
            <input type="number" min={60} max={3600} value={form.signed_url_ttl_seconds} onChange={(e) => setForm({ ...form, signed_url_ttl_seconds: Number(e.target.value) })} style={mono.input} />
          </div>
        </div>
      </div>

      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 14 }}>
          <ShieldCheck size={14} /> Storage & Security
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 14 }}>
          <div>
            <label style={mono.label}>Private Storage Backend</label>
            <select value={form.storage_preference} onChange={(e) => setForm({ ...form, storage_preference: e.target.value })} style={mono.input}>
              <option value="auto">Auto ({runtime?.cloudinary_configured ? 'Cloudinary Private' : 'Private Local Disk'})</option>
              <option value="cloudinary_private">Cloudinary Authenticated (Private)</option>
              <option value="local_private">Private Local Vault (Non-Static)</option>
            </select>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: '#18181b', cursor: 'pointer', paddingTop: 18 }}>
            <input type="checkbox" checked={Boolean(form.enable_malware_scan)} onChange={(e) => setForm({ ...form, enable_malware_scan: e.target.checked })} />
            Enable server-side signature & malware scanning
          </label>
        </div>

        <label style={mono.label}>Default Permitted File Extensions</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EXTENSION_GROUPS.flatMap((g) => g.exts).map((ext) => {
            const on = (form.allowed_extensions || []).includes(ext);
            return (
              <button
                key={ext}
                type="button"
                onClick={() => toggleExt(ext)}
                style={{
                  padding: '4px 9px', fontSize: 11, fontWeight: 600, borderRadius: 3, textTransform: 'uppercase', cursor: 'pointer',
                  background: on ? '#0a0a0a' : '#fafafa',
                  color: on ? '#ffffff' : '#71717a',
                  border: on ? '1px solid #0a0a0a' : '1px solid #d4d4d8',
                }}
              >
                {ext}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
          Customer Auto-Email &amp; Notification Delivery
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10, marginBottom: 18, paddingBottom: 14, borderBottom: '1px solid #e4e4e7' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#18181b', cursor: 'pointer' }}>
            <input type="checkbox" checked={form.auto_email_on_create !== false} onChange={(e) => setForm({ ...form, auto_email_on_create: e.target.checked })} />
            Automatically email private link to customer email on creation
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#18181b', cursor: 'pointer' }}>
            <input type="checkbox" checked={form.auto_notify_customer_user !== false} onChange={(e) => setForm({ ...form, auto_notify_customer_user: e.target.checked })} />
            Send in-app &amp; push notification to matching registered user
          </label>
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
          Admin Notifications (Reuses Existing Email, Push &amp; In-App Infrastructure)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 14 }}>
          {[
            ['notify_on_open', 'Link opened by customer'],
            ['notify_on_upload_start', 'Upload started'],
            ['notify_on_file_upload', 'Each file uploaded'],
            ['notify_on_submit', 'Documents submitted'],
            ['notify_on_additional_submit', 'Additional docs submitted'],
            ['notify_before_expiry', 'Link approaching expiration'],
          ].map(([key, label]) => (
            <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#18181b', cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div>
            <label style={mono.label}>Expiry Warning Lead Time (Hours)</label>
            <input type="number" min={1} max={168} value={form.expiry_warning_hours} onChange={(e) => setForm({ ...form, expiry_warning_hours: Number(e.target.value) })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Admin Alert Emails (Comma-Separated, Optional)</label>
            <input value={form.admin_notification_emails || ''} onChange={(e) => setForm({ ...form, admin_notification_emails: e.target.value })} placeholder="Defaults to all active admin accounts" style={mono.input} />
          </div>
        </div>
      </div>

      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
          Manual Share Message Templates
        </div>
        <div style={{ fontSize: 11.5, color: '#71717a', marginBottom: 12 }}>
          Placeholders: <code>{'{{customer_name}}'}</code>, <code>{'{{title}}'}</code>, <code>{'{{request_code}}'}</code>, <code>{'{{link}}'}</code>, <code>{'{{expires_at}}'}</code>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={mono.label}>WhatsApp Share Message</label>
            <textarea rows={2} value={form.whatsapp_share_template || ''} onChange={(e) => setForm({ ...form, whatsapp_share_template: e.target.value })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Email Subject</label>
            <input value={form.email_share_subject_template || ''} onChange={(e) => setForm({ ...form, email_share_subject_template: e.target.value })} style={mono.input} />
          </div>
          <div>
            <label style={mono.label}>Email Body</label>
            <textarea rows={4} value={form.email_share_body_template || ''} onChange={(e) => setForm({ ...form, email_share_body_template: e.target.value })} style={mono.input} />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={save} disabled={saving} style={mono.btnPrimary}>
          <Save size={14} /> {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub }) {
  return (
    <div style={{ ...mono.card, padding: '14px 16px' }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#71717a' }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: '#0a0a0a', marginTop: 6, lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: '#71717a', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

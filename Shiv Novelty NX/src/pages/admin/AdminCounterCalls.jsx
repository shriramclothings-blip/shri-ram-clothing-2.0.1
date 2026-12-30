import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Phone, PhoneIncoming, Plus, Trash2, Save, RefreshCw,
  Clock, Loader2, Store, Video, X,
} from 'lucide-react';
import api from '../../utils/api';
import { startAdminCameraViewer } from '../../utils/staffCallClient';
import toast from 'react-hot-toast';

const inp = {
  width: '100%', padding: '9px 12px', fontSize: 13,
  border: '1.5px solid #e5e7eb', borderRadius: 9, outline: 'none',
  fontFamily: 'inherit', color: '#111827', background: '#fff', boxSizing: 'border-box',
};

export default function AdminCounterCalls() {
  const [counters, setCounters] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [activeCalls, setActiveCalls] = useState([]);
  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState({ total: 0, answered: 0, missed: 0, avg_duration_sec: 0 });
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const [newCounterKey, setNewCounterKey] = useState('');
  const [newCounterLabel, setNewCounterLabel] = useState('');
  const [liveCamTarget, setLiveCamTarget] = useState(null);
  const [liveCamStatus, setLiveCamStatus] = useState('connecting');
  const liveVideoRef = useRef(null);
  const stopCamRef = useRef(null);

  const openLiveCam = (counterKey, label) => {
    stopCamRef.current?.();
    setLiveCamTarget({ counterKey, label });
    setLiveCamStatus('connecting');
    const token = localStorage.getItem('token') || localStorage.getItem('snnx_token') || '';
    stopCamRef.current = startAdminCameraViewer({
      token,
      counterKey,
      onStatus: (st) => setLiveCamStatus(st),
      onRemoteStream: (stream) => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play?.().catch(() => {});
        }
      },
    });
  };

  const closeLiveCam = () => {
    stopCamRef.current?.();
    stopCamRef.current = null;
    setLiveCamTarget(null);
  };

  useEffect(() => () => { stopCamRef.current?.(); }, []);

  const loadAll = useCallback(async () => {
    try {
      const [cRes, sRes, aRes, hRes] = await Promise.all([
        api.get('/staff-calls/counters'),
        api.get('/staff-calls/staff-list'),
        api.get('/staff-calls/active').catch(() => ({ data: { calls: [] } })),
        api.get('/staff-calls/admin/history').catch(() => ({ data: { calls: [], stats: {} } })),
      ]);
      setCounters(cRes.data?.counters || []);
      setStaffList(sRes.data?.staff || []);
      setActiveCalls(aRes.data?.calls || []);
      setHistory(hRes.data?.calls || []);
      setStats(hRes.data?.stats || { total: 0, answered: 0, missed: 0, avg_duration_sec: 0 });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load counter calls');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const poll = setInterval(loadAll, 8000);
    return () => clearInterval(poll);
  }, [loadAll]);

  const addCounter = () => {
    const label = newCounterLabel.trim();
    const key = (newCounterKey.trim() || label).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
    if (!key || !label) return toast.error('Enter a counter name');
    if (counters.some((c) => c.counter_key === key)) return toast.error('Counter already exists');
    setCounters((prev) => [...prev, { counter_key: key, counter_label: label, store_id: null, assignments: [] }]);
    setNewCounterKey('');
    setNewCounterLabel('');
  };

  const addStaffToCounter = (counterKey, userId) => {
    const uid = Number(userId);
    if (!uid) return;
    const emp = staffList.find((s) => Number(s.id) === uid);
    if (!emp) return;
    setCounters((prev) => prev.map((c) => {
      if (c.counter_key !== counterKey) return c;
      if (c.assignments.some((a) => Number(a.user_id) === uid)) return c;
      return {
        ...c,
        assignments: [
          ...c.assignments,
          { user_id: emp.id, name: emp.name, employee_code: emp.employee_code, role: emp.role, is_primary: c.assignments.length === 0, priority: c.assignments.length + 1 },
        ],
      };
    }));
  };

  const removeStaffFromCounter = (counterKey, userId) => {
    setCounters((prev) => prev.map((c) => (
      c.counter_key === counterKey
        ? { ...c, assignments: c.assignments.filter((a) => Number(a.user_id) !== Number(userId)) }
        : c
    )));
  };

  const setPrimaryStaff = (counterKey, userId) => {
    setCounters((prev) => prev.map((c) => (
      c.counter_key === counterKey
        ? { ...c, assignments: c.assignments.map((a) => ({ ...a, is_primary: Number(a.user_id) === Number(userId) })) }
        : c
    )));
  };

  const saveCounter = async (counter) => {
    setSavingKey(counter.counter_key);
    try {
      await api.put(`/staff-calls/counters/${encodeURIComponent(counter.counter_key)}/assign`, {
        counter_label: counter.counter_label,
        store_id: counter.store_id || null,
        staff: counter.assignments.map((a, idx) => ({ user_id: a.user_id, is_primary: Boolean(a.is_primary), priority: idx + 1 })),
      });
      toast.success(`Saved staff routing for ${counter.counter_label}!`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save assignment');
    } finally {
      setSavingKey('');
    }
  };

  const triggerTestCall = async (counter) => {
    try {
      await api.post('/staff-calls/initiate', {
        counter_key: counter.counter_key,
        counter_label: counter.counter_label,
        customer_name: 'Admin Test Call',
        cart_snapshot: [{ title: 'Test Kurta Set', size: 'L', qty: 1, unit_price: 1499 }],
        cart_total: 1499,
        payment_method: 'upi',
        reason: 'Testing counter voice routing to Android App',
      });
      toast.success(`Test call sent to ${counter.counter_label} staff!`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Test call failed');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
        <Loader2 size={26} style={{ animation: 'spin 1s linear infinite', color: '#c9a96e' }} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1020 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: '#111827', marginBottom: 3 }}>Counter Staff Call Routing & Live Voice</h2>
          <p style={{ fontSize: 13, color: '#6b7280' }}>Assign specific call-pickup employees per billing counter. Customers call directly from the Touch Display to the employee's Android App via WebRTC + Socket.IO.</p>
        </div>
        <button onClick={loadAll} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 15px', borderRadius: 9, border: '1px solid #d1d5db', background: '#fff', fontWeight: 600, fontSize: 12.5, cursor: 'pointer' }}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 18 }}>
        {[
          ['Calls Today', stats.total, '#1a1a18'],
          ['Answered', stats.answered, '#16a34a'],
          ['Missed', stats.missed, '#dc2626'],
          ['Avg Duration', `${stats.avg_duration_sec}s`, '#c9a96e'],
          ['Active Now', activeCalls.length, '#6366f1'],
        ].map(([label, val, color]) => (
          <div key={label} style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', padding: 14 }}>
            <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color, marginTop: 3 }}>{val}</div>
          </div>
        ))}
      </div>

      {/* Active Calls Banner */}
      {activeCalls.length > 0 && (
        <div style={{ background: '#1a1a18', color: '#faf9f6', border: '2px solid #c9a96e', borderRadius: 14, padding: 16, marginBottom: 18 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#c9a96e', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <PhoneIncoming size={15} /> Active / Ringing Customer Calls ({activeCalls.length})
          </div>
          {activeCalls.map((c) => (
            <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.06)', marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong>{c.counterLabel}</strong> — {c.customerName} · <span style={{ color: '#c9a96e' }}>₹{Number(c.cartTotal || 0).toLocaleString('en-IN')} ({c.itemCount} items)</span>
                <div style={{ fontSize: 11.5, color: '#9ca3af' }}>Status: {c.status.toUpperCase()}{c.pickedBy ? ` · Picked by ${c.pickedBy.name} (${c.pickedBy.employeeCode})` : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => openLiveCam(c.counterKey, c.counterLabel)}
                  style={{ padding: '6px 12px', borderRadius: 7, border: '1px solid #c9a96e', background: 'rgba(201,169,110,0.16)', color: '#c9a96e', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Video size={13} /> Live Cam
                </button>
                <button onClick={async () => { await api.post(`/staff-calls/${c.id}/end`, { reason: 'admin_closed' }); loadAll(); }}
                  style={{ padding: '6px 12px', borderRadius: 7, border: 'none', background: '#dc2626', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  End Call
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Counter */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', padding: 16, marginBottom: 18 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Store size={15} color="#c9a96e" /> Add New Billing Counter
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10 }}>
          <input value={newCounterLabel} onChange={(e) => setNewCounterLabel(e.target.value)} placeholder="Counter Name (e.g. Mens Ethnic Counter 2)" style={inp} />
          <input value={newCounterKey} onChange={(e) => setNewCounterKey(e.target.value)} placeholder="Counter Key (optional, e.g. counter-2)" style={inp} />
          <button onClick={addCounter} style={{ padding: '0 16px', borderRadius: 9, border: 'none', background: '#1a1a18', color: '#c9a96e', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <Plus size={14} style={{ display: 'inline', marginRight: 4 }} /> Add Counter
          </button>
        </div>
      </div>

      {/* Per-Counter Assignment Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 22 }}>
        {counters.map((c) => (
          <div key={c.counter_key} style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
            <div style={{ background: '#fafafa', padding: '12px 18px', borderBottom: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <span style={{ fontSize: 14.5, fontWeight: 800, color: '#111827' }}>{c.counter_label}</span>
                <code style={{ marginLeft: 8, fontSize: 11, background: '#f3f4f6', padding: '2px 7px', borderRadius: 5, color: '#4b5563' }}>{c.counter_key}</code>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => openLiveCam(c.counter_key, c.counter_label)} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #374151', background: '#111827', color: '#f9fafb', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Video size={13} color="#c9a96e" /> Live Cam
                </button>
                <button onClick={() => triggerTestCall(c)} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #c9a96e', background: '#fff', color: '#1a1a18', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  <Phone size={13} style={{ display: 'inline', marginRight: 4 }} /> Test Call
                </button>
                <button onClick={() => saveCounter(c)} disabled={savingKey === c.counter_key}
                  style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#c9a96e', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  <Save size={13} style={{ display: 'inline', marginRight: 4 }} /> {savingKey === c.counter_key ? 'Saving...' : 'Save Staff'}
                </button>
              </div>
            </div>
            <div style={{ padding: 16 }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <select defaultValue="" onChange={(e) => { addStaffToCounter(c.counter_key, e.target.value); e.target.value = ''; }} style={{ ...inp, maxWidth: 360 }}>
                  <option value="">+ Assign Employee (Primary or Backup)...</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.employee_code} · {s.role})</option>
                  ))}
                </select>
              </div>
              {c.assignments.length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#9ca3af', padding: '6px 0' }}>
                  No specific staff assigned — calls from this counter will ring ALL online managers/staff on the Android App & POS.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {c.assignments.map((a) => (
                    <div key={a.user_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 9, background: a.is_primary ? '#fef9e7' : '#f9fafb', border: `1px solid ${a.is_primary ? '#f5d08a' : '#e5e7eb'}` }}>
                      <div style={{ fontSize: 13 }}>
                        <strong>{a.name}</strong> <code style={{ fontSize: 11, color: '#6b7280' }}>{a.employee_code}</code>
                        <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: a.is_primary ? '#92400e' : '#6b7280' }}>
                          {a.is_primary ? '★ PRIMARY PICKUP' : 'Backup'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {!a.is_primary && (
                          <button onClick={() => setPrimaryStaff(c.counter_key, a.user_id)} style={{ fontSize: 11, padding: '4px 9px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontWeight: 600 }}>Make Primary</button>
                        )}
                        <button onClick={() => removeStaffFromCounter(c.counter_key, a.user_id)} style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: 6, padding: '5px 8px', cursor: 'pointer' }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Call History */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
        <div style={{ padding: '12px 18px', borderBottom: '1px solid #f3f4f6', fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
          <Clock size={15} color="#6366f1" /> Recent Staff Calls
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f9fafb', textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
                <th style={{ padding: '9px 12px' }}>Counter</th>
                <th style={{ padding: '9px 12px' }}>Customer</th>
                <th style={{ padding: '9px 12px' }}>Bag Value</th>
                <th style={{ padding: '9px 12px' }}>Answered By</th>
                <th style={{ padding: '9px 12px' }}>Status</th>
                <th style={{ padding: '9px 12px' }}>Duration</th>
                <th style={{ padding: '9px 12px' }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '9px 12px', fontWeight: 600 }}>{h.counterLabel}</td>
                  <td style={{ padding: '9px 12px' }}>{h.customerName}</td>
                  <td style={{ padding: '9px 12px', fontWeight: 700 }}>₹{Number(h.cartTotal || 0).toLocaleString('en-IN')} ({h.itemCount})</td>
                  <td style={{ padding: '9px 12px' }}>{h.pickedBy ? `${h.pickedBy.name} (${h.pickedBy.employeeCode})` : '—'}</td>
                  <td style={{ padding: '9px 12px' }}>
                    <span style={{ padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 700, background: ['accepted', 'ended'].includes(h.status) ? '#dcfce7' : h.status === 'missed' ? '#fef2f2' : '#fef3c7', color: ['accepted', 'ended'].includes(h.status) ? '#166534' : h.status === 'missed' ? '#991b1b' : '#92400e' }}>
                      {h.status.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '9px 12px' }}>{h.durationSec}s</td>
                  <td style={{ padding: '9px 12px', color: '#6b7280' }}>{new Date(h.startedAt).toLocaleString('en-IN')}</td>
                </tr>
              ))}
              {!history.length && (
                <tr><td colSpan={7} style={{ padding: 20, textAlign: 'center', color: '#9ca3af' }}>No staff calls logged yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {liveCamTarget && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 680, background: '#141411', border: '2px solid #c9a96e', borderRadius: 18, overflow: 'hidden', color: '#faf9f6' }}>
            <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(201,169,110,0.3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: liveCamStatus === 'live' ? '#22c55e' : '#eab308', display: 'inline-block' }} />
                <strong style={{ fontSize: 14 }}>{liveCamTarget.label} — Internal One-Way Live Cam</strong>
                <span style={{ fontSize: 11, color: '#9ca3af' }}>({liveCamStatus === 'live' ? 'LIVE' : 'Connecting to counter webcam...'})</span>
              </div>
              <button onClick={closeLiveCam} style={{ border: 'none', background: 'rgba(255,255,255,0.1)', color: '#fff', borderRadius: 8, padding: 6, cursor: 'pointer' }}><X size={16} /></button>
            </div>
            <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <video ref={liveVideoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              {liveCamStatus !== 'live' && (
                <div style={{ position: 'absolute', color: '#a69f92', fontSize: 13, textAlign: 'center', padding: 16 }}>
                  Waiting for Customer Display webcam stream...<br />
                  <span style={{ fontSize: 11, opacity: 0.7 }}>Make sure the counter display is open and camera permission is allowed.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

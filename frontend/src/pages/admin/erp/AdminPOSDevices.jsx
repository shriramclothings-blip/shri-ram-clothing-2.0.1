/**
 * SHRI RAM CLOTHINGS — Enterprise POS Device, Counter, Distribution & Update Control Center
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Monitor,
  RefreshCw,
  CheckCircle,
  XCircle,
  Clock,
  Shield,
  Wifi,
  WifiOff,
  Ban,
  Pause,
  Play,
  Key,
  Store,
  Download,
  Upload,
  Search,
  Plus,
  Edit3,
  Layers,
  Activity,
  RotateCcw,
  ArrowUpCircle,
  X,
  Check,
  AlertTriangle,
  HardDrive,
  Cpu,
} from 'lucide-react';
import api from '../../../utils/api';
import toast from 'react-hot-toast';

const cardStyle = {
  background: '#FFFFFF',
  border: '1px solid #E2E8F0',
  borderRadius: 10,
};

const btnStyle = (variant = 'outline') => {
  const styles = {
    navy: { background: '#0F2143', color: '#FFFFFF', border: '1px solid #0F2143' },
    blue: { background: '#2563EB', color: '#FFFFFF', border: '1px solid #2563EB' },
    green: { background: '#16A34A', color: '#FFFFFF', border: '1px solid #16A34A' },
    amber: { background: '#D97706', color: '#FFFFFF', border: '1px solid #D97706' },
    red: { background: '#DC2626', color: '#FFFFFF', border: '1px solid #DC2626' },
    outline: { background: '#FFFFFF', color: '#0F172A', border: '1px solid #CBD5E1' },
  };
  return {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '7px 13px',
    borderRadius: 8,
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
    ...styles[variant],
  };
};

const inpStyle = {
  width: '100%',
  padding: '8px 11px',
  fontSize: 13,
  border: '1px solid #CBD5E1',
  borderRadius: 8,
  background: '#FFFFFF',
  color: '#0F172A',
  outline: 'none',
  boxSizing: 'border-box',
};

const badgeMap = {
  active: { bg: '#DCFCE7', color: '#166534', label: 'Active' },
  approved: { bg: '#DCFCE7', color: '#166534', label: 'Approved' },
  pending: { bg: '#FEF3C7', color: '#92400E', label: 'Pending Approval' },
  suspended: { bg: '#FFEDD5', color: '#9A3412', label: 'Suspended' },
  revoked: { bg: '#FEE2E2', color: '#991B1B', label: 'Revoked' },
  rejected: { bg: '#FEE2E2', color: '#991B1B', label: 'Rejected' },
};

export default function AdminPOSDevices({ initialTab = 'devices', initialFilter = 'all' }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [devices, setDevices] = useState([]);
  const [overview, setOverview] = useState({});
  const [stores, setStores] = useState([]);
  const [counters, setCounters] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [distribution, setDistribution] = useState(null);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState(initialFilter);
  const [storeFilter, setStoreFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  // Inspector Drawer State
  const [detailData, setDetailData] = useState(null);
  const [detailTab, setDetailTab] = useState('specs');
  const [assignForm, setAssignForm] = useState({
    store_id: '',
    counter_id: '',
    assigned_employee_id: '',
    installation_location: '',
  });
  const [renameVal, setRenameVal] = useState('');
  const [reqUpdateVer, setReqUpdateVer] = useState('');
  const [rotatedKeyBanner, setRotatedKeyBanner] = useState('');

  // Create Counter Modal
  const [showCounterModal, setShowCounterModal] = useState(false);
  const [counterForm, setCounterForm] = useState({
    store_id: '',
    counter_code: '',
    counter_name: '',
    billing_address: '',
    city: '',
    state: '',
    pincode: '',
    phone: '',
    allow_multiple_devices: false,
    assigned_employee_id: '',
  });

  // Publish Release Modal
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseForm, setReleaseForm] = useState({
    version: '1.1.0',
    installer_url: '',
    portable_url: '',
    sha512_checksum: '',
    signature_verified: false,
    is_mandatory: false,
    rollout_stage: 'all',
    rollout_percentage: 100,
    release_notes: '',
  });

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
    if (initialFilter) setStatusFilter(initialFilter);
  }, [initialTab, initialFilter]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [devRes, metaRes, ctrRes, empRes, distRes] = await Promise.all([
        api.get('/pos/enterprise/devices', { params: { status: statusFilter, store_id: storeFilter || undefined, search: search.trim() || undefined } }),
        api.get('/pos/enterprise/meta').catch(() => ({ data: { stores: [] } })),
        api.get('/pos/enterprise/counters').catch(() => ({ data: { counters: [] } })),
        api.get('/erp/employees').catch(() => ({ data: [] })),
        api.get('/pos/enterprise/distribution/analytics').catch(() => ({ data: null })),
      ]);
      setDevices(devRes.data?.devices || []);
      setOverview(devRes.data?.overview || {});
      setStores(metaRes.data?.stores || []);
      setCounters(ctrRes.data?.counters || []);
      const empList = Array.isArray(empRes.data) ? empRes.data : empRes.data?.employees || [];
      setEmployees(empList);
      setDistribution(distRes.data || null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load POS devices');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, storeFilter, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openDeviceDetail = async (id) => {
    setRotatedKeyBanner('');
    try {
      const res = await api.get(`/pos/enterprise/devices/${id}`);
      const d = res.data?.device;
      setDetailData(res.data);
      setDetailTab('specs');
      setRenameVal(d?.device_name || '');
      setReqUpdateVer(d?.required_update_version || distribution?.releases?.[0]?.version || '1.0.11');
      setAssignForm({
        store_id: d?.store_id ? String(d.store_id) : '',
        counter_id: d?.counter_id ? String(d.counter_id) : '',
        assigned_employee_id: d?.assigned_employee_id ? String(d.assigned_employee_id) : '',
        installation_location: d?.installation_location || '',
      });
    } catch {
      toast.error('Failed to load device details');
    }
  };

  const executeDeviceAction = async (deviceId, action, payload = {}) => {
    if (['revoke', 'suspend', 'reject', 'reset'].includes(action)) {
      if (!window.confirm(`Confirm "${action.toUpperCase()}" on this POS terminal?`)) return;
    }
    try {
      const res = await api.post(`/pos/enterprise/devices/${deviceId}/control`, { action, ...payload });
      toast.success(`Device action "${action}" completed`);
      if (res.data?.new_device_key) {
        setRotatedKeyBanner(res.data.new_device_key);
      }
      await loadAll();
      if (detailData?.device?.id === deviceId) {
        await openDeviceDetail(deviceId);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || `Failed to ${action} device`);
    }
  };

  const handleBulkAction = async (action) => {
    if (!selectedIds.length) return;
    if (!window.confirm(`Apply "${action}" to ${selectedIds.length} selected device(s)?`)) return;
    let ok = 0;
    for (const id of selectedIds) {
      try {
        await api.post(`/pos/enterprise/devices/${id}/control`, { action });
        ok++;
      } catch {}
    }
    toast.success(`Completed "${action}" on ${ok} of ${selectedIds.length} devices.`);
    setSelectedIds([]);
    loadAll();
  };

  const exportDevicesCsv = () => {
    const headers = ['Device Code', 'Name', 'Store', 'Counter', 'Employee', 'OS', 'App Version', 'Status', 'Last Seen'];
    const rows = devices.map((d) => [
      d.device_code || '',
      d.device_name || '',
      d.store_name || '',
      d.counter_name || '',
      d.assigned_employee_name || '',
      `${d.os_name || ''} ${d.os_version || ''}`.trim(),
      d.app_version || '',
      d.status || '',
      d.last_seen_at || '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shriramclothings-pos-devices-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateCounter = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pos/enterprise/counters', {
        ...counterForm,
        store_id: Number(counterForm.store_id),
        assigned_employee_id: counterForm.assigned_employee_id ? Number(counterForm.assigned_employee_id) : null,
      });
      toast.success('Billing counter created');
      setShowCounterModal(false);
      setCounterForm({ store_id: '', counter_code: '', counter_name: '', billing_address: '', city: '', state: '', pincode: '', phone: '', allow_multiple_devices: false, assigned_employee_id: '' });
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create counter');
    }
  };

  const handlePublishRelease = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pos/enterprise/releases', releaseForm);
      toast.success(`Release v${releaseForm.version} published!`);
      setShowReleaseModal(false);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to publish release');
    }
  };

  const toggleReleaseField = async (rel, patch) => {
    try {
      await api.put(`/pos/enterprise/releases/${rel.id}`, patch);
      toast.success(`Release v${rel.version} updated`);
      loadAll();
    } catch {
      toast.error('Failed to update release');
    }
  };

  const groupedCounters = useMemo(() => {
    const map = new Map();
    for (const s of stores) map.set(s.id, { store: s, counters: [] });
    for (const c of counters) {
      if (!map.has(c.store_id)) map.set(c.store_id, { store: { id: c.store_id, name: c.store_name, store_code: c.store_code }, counters: [] });
      map.get(c.store_id).counters.push(c);
    }
    return Array.from(map.values());
  }, [stores, counters]);

  const backendOrigin = (api.defaults.baseURL || '').replace(/\/api\/?$/, '');

  const handleDownloadInstaller = async (type = 'nsis', relObj = null) => {
    try {
      const targetRel = relObj || (distribution?.releases || []).find((x) => x.is_active && x.rollout_stage !== 'disabled');
      const ver = targetRel?.version || 'latest';
      const relId = targetRel?.id || 'latest';
      const exeName = type === 'portable'
        ? `ShriRamClothings-POS-Portable-${ver}-x64.exe`
        : `ShriRamClothings-POS-Setup-${ver}-x64.exe`;
      const url = `${backendOrigin}/api/pos-releases/download/${relId}/${encodeURIComponent(exeName)}?type=${type}&source=admin_panel`;

      // Pre-check that backend does not return a 404/410 JSON error before initiating browser download
      const probe = await api.get('/pos-releases/latest').catch(() => null);
      const latestRel = relObj || probe?.data?.release;
      if (!latestRel) {
        return toast.error('No active POS release found yet. Push to GitHub main to trigger automated build or publish a release.');
      }

      const a = document.createElement('a');
      a.href = url;
      a.download = exeName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast.success(`Downloading ${exeName}...`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to initiate Windows .EXE download');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header & Tabs */}
      <div style={{ ...cardStyle, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0F2143' }}>
            POS Multi-Device Registry, Counter Hierarchy & Release Control
          </h2>
          <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 3 }}>
            Central device approval, credential revocation, multi-store counters, download/installation telemetry & signed updates.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {[
            { id: 'devices', label: 'Registered Devices', icon: Monitor },
            { id: 'counters', label: 'Stores & Counters', icon: Layers },
            { id: 'analytics', label: 'Downloads & Installs', icon: Download },
            { id: 'releases', label: 'App Versions & Updates', icon: ArrowUpCircle },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button key={t.id} onClick={() => setActiveTab(t.id)} style={btnStyle(active ? 'navy' : 'outline')}>
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
          <button onClick={loadAll} style={btnStyle('outline')} title="Refresh">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Overview KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 10 }}>
        <KpiBox label="Total Devices" value={overview.total_devices ?? 0} />
        <KpiBox label="Active Approved" value={overview.active_devices ?? 0} color="#16A34A" />
        <KpiBox label="Online Connected" value={overview.online_devices ?? 0} color="#2563EB" />
        <KpiBox label="Offline" value={overview.offline_devices ?? 0} />
        <KpiBox label="Pending Approval" value={overview.pending_devices ?? 0} color="#D97706" highlight={Number(overview.pending_devices) > 0} />
        <KpiBox label="Suspended / Revoked" value={(overview.suspended_devices ?? 0) + (overview.revoked_devices ?? 0)} color="#DC2626" />
        <KpiBox label="Downloads / Installs" value={`${overview.total_downloads ?? 0} / ${overview.total_installations ?? 0}`} />
      </div>

      {/* TAB 1: REGISTERED DEVICES */}
      {activeTab === 'devices' && (
        <div style={{ ...cardStyle, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['all', 'All Devices'],
                ['pending', `Pending (${overview.pending_devices ?? 0})`],
                ['active', 'Active'],
                ['online', 'Online Now'],
                ['offline', 'Offline'],
                ['suspended', 'Suspended'],
                ['revoked', 'Revoked'],
              ].map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setStatusFilter(k)}
                  style={btnStyle(statusFilter === k ? 'navy' : 'outline')}
                >
                  {l}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                style={{ ...inpStyle, width: 170 }}
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
              >
                <option value="">All Stores</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#64748B' }} />
                <input
                  style={{ ...inpStyle, paddingLeft: 30, width: 220 }}
                  placeholder="Search ID, name, hostname..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button style={btnStyle('outline')} onClick={exportDevicesCsv}>
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div style={{ padding: '8px 12px', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 12.5 }}>{selectedIds.length} selected</strong>
              <button style={btnStyle('green')} onClick={() => handleBulkAction('approve')}>Bulk Approve</button>
              <button style={btnStyle('amber')} onClick={() => handleBulkAction('suspend')}>Bulk Suspend</button>
              <button style={btnStyle('blue')} onClick={() => handleBulkAction('force_sync')}>Bulk Force Sync</button>
              <button style={btnStyle('outline')} onClick={() => setSelectedIds([])}>Clear</button>
            </div>
          )}

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#0F2143', color: '#FFFFFF', textAlign: 'left' }}>
                  <th style={{ padding: '10px 10px', width: 32 }}>
                    <input
                      type="checkbox"
                      checked={devices.length > 0 && selectedIds.length === devices.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? devices.map((d) => d.id) : [])}
                    />
                  </th>
                  <th style={{ padding: '10px 10px' }}>Device ID</th>
                  <th style={{ padding: '10px 10px' }}>Device Name</th>
                  <th style={{ padding: '10px 10px' }}>Store</th>
                  <th style={{ padding: '10px 10px' }}>Counter</th>
                  <th style={{ padding: '10px 10px' }}>Employee</th>
                  <th style={{ padding: '10px 10px' }}>OS</th>
                  <th style={{ padding: '10px 10px' }}>App Version</th>
                  <th style={{ padding: '10px 10px' }}>Status</th>
                  <th style={{ padding: '10px 10px' }}>Last Active</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => {
                  const st = badgeMap[d.status] || { bg: '#E2E8F0', color: '#334155', label: d.status };
                  return (
                    <tr key={d.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: '10px' }}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(d.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id)
                            )
                          }
                        />
                      </td>
                      <td style={{ padding: '10px', fontFamily: 'monospace', fontWeight: 700, color: '#0F2143' }}>
                        {d.device_code || `DEV-${d.id}`}
                        <div style={{ fontSize: 10.5, color: '#64748B', fontWeight: 400 }}>{d.hostname || ''}</div>
                      </td>
                      <td style={{ padding: '10px', fontWeight: 600 }}>
                        {d.device_name}
                        <div style={{ fontSize: 11, color: d.is_online ? '#16A34A' : '#94A3B8', display: 'flex', alignItems: 'center', gap: 4 }}>
                          {d.is_online ? <Wifi size={11} /> : <WifiOff size={11} />}
                          {d.is_online ? 'Connected' : 'Offline'}
                        </div>
                      </td>
                      <td style={{ padding: '10px' }}>{d.store_name || <span style={{ color: '#94A3B8' }}>Unassigned</span>}</td>
                      <td style={{ padding: '10px' }}>{d.counter_name || <span style={{ color: '#94A3B8' }}>Unassigned</span>}</td>
                      <td style={{ padding: '10px' }}>{d.assigned_employee_name || <span style={{ color: '#94A3B8' }}>—</span>}</td>
                      <td style={{ padding: '10px', fontSize: 11.5 }}>{[d.os_name, d.cpu_arch].filter(Boolean).join(' · ') || 'Windows'}</td>
                      <td style={{ padding: '10px' }}>
                        <span style={{ background: '#EFF6FF', color: '#1E40AF', padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 700 }}>
                          v{d.app_version || '1.0.0'}
                        </span>
                      </td>
                      <td style={{ padding: '10px' }}>
                        <span style={{ background: st.bg, color: st.color, padding: '3px 9px', borderRadius: 99, fontSize: 11, fontWeight: 700 }}>
                          {st.label}
                        </span>
                      </td>
                      <td style={{ padding: '10px', fontSize: 11.5, color: '#475569' }}>
                        {d.last_seen_at ? new Date(d.last_seen_at).toLocaleString('en-IN') : 'Never'}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 5 }}>
                          {d.status === 'pending' && (
                            <button style={btnStyle('green')} onClick={() => executeDeviceAction(d.id, 'approve')}>
                              <Check size={12} /> Approve
                            </button>
                          )}
                          {d.status === 'suspended' && (
                            <button style={btnStyle('green')} onClick={() => executeDeviceAction(d.id, 'activate')}>
                              <Play size={12} /> Activate
                            </button>
                          )}
                          {d.status === 'active' && (
                            <button style={btnStyle('amber')} onClick={() => executeDeviceAction(d.id, 'suspend')}>
                              <Pause size={12} />
                            </button>
                          )}
                          <button style={btnStyle('navy')} onClick={() => openDeviceDetail(d.id)}>
                            Manage
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && !devices.length && (
                  <tr>
                    <td colSpan={11} style={{ textAlign: 'center', padding: 32, color: '#64748B' }}>
                      No POS terminals registered yet. Launch the Shri Ram Clothings Desktop POS on any Windows PC to auto-register it here.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-STORE & MULTI-COUNTER HIERARCHY */}
      {activeTab === 'counters' && (
        <div style={{ ...cardStyle, padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0F2143' }}>Multi-Store & Counter Hierarchy</h3>
              <div style={{ fontSize: 12, color: '#64748B' }}>
                Assign billing counters per physical branch and prevent duplicate counter conflicts.
              </div>
            </div>
            <button style={btnStyle('navy')} onClick={() => setShowCounterModal(true)}>
              <Plus size={14} /> Add Billing Counter
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 14 }}>
            {groupedCounters.map(({ store, counters: cList }) => (
              <div key={store.id} style={{ border: '1px solid #CBD5E1', borderRadius: 10, padding: 14, background: '#F8FAFC' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #E2E8F0' }}>
                  <div>
                    <strong style={{ fontSize: 14.5, color: '#0F2143' }}>
                      <Store size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      {store.name}
                    </strong>
                    <div style={{ fontSize: 11.5, color: '#64748B' }}>Code: {store.store_code || store.id}</div>
                  </div>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: '#0F2143' }}>{cList.length} Counter(s)</span>
                </div>

                {cList.map((c) => (
                  <div key={c.id} style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 8, padding: 10, marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong style={{ fontSize: 13 }}>{c.counter_code} — {c.counter_name}</strong>
                        <div style={{ fontSize: 11.5, color: '#64748B' }}>
                          Staff: {c.assigned_employee_name || 'Shared'} {c.allow_multiple_devices ? '· Shared Group Allowed' : '· Single Terminal Locked'}
                        </div>
                        {(c.billing_address || c.city || c.state) && (
                          <div style={{ fontSize: 11.5, color: '#0F2143', marginTop: 2 }}>
                            Billing Address: {[c.billing_address, c.city, c.state && c.pincode ? `${c.state} - ${c.pincode}` : c.state || c.pincode].filter(Boolean).join(', ')}
                          </div>
                        )}
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 700, color: c.is_active ? '#16A34A' : '#DC2626' }}>
                        {c.is_active ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </div>
                    <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(c.devices || []).map((dev) => (
                        <span key={dev.id} style={{ background: '#EFF6FF', color: '#1E40AF', padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 600 }}>
                          {dev.device_code} ({dev.status})
                        </span>
                      ))}
                      {!(c.devices || []).length && <span style={{ fontSize: 11, color: '#94A3B8' }}>No POS device assigned yet</span>}
                    </div>
                  </div>
                ))}
                {!cList.length && <div style={{ fontSize: 12, color: '#94A3B8', padding: 10 }}>No counters created for this store yet.</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DOWNLOADS vs INSTALLATIONS vs ACTIVATIONS ANALYTICS */}
      {activeTab === 'analytics' && distribution && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ ...cardStyle, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0F2143' }}>
                Software Distribution, Installation & Activation Analytics
              </h3>
              <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                Downloads from server are tracked separately from genuine first-launch app installations and admin-approved activations.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => handleDownloadInstaller('nsis')}
                style={btnStyle('navy')}
              >
                <Download size={14} /> Download Windows Setup (.EXE)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadInstaller('portable')}
                style={btnStyle('outline')}
              >
                <Download size={14} /> Download Portable (.EXE)
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
            <KpiBox label="Official Server Downloads" value={distribution.summary?.total_downloads ?? 0} sub={`NSIS: ${distribution.summary?.nsis_downloads ?? 0} · Portable: ${distribution.summary?.portable_downloads ?? 0}`} />
            <KpiBox label="Unique Installed Apps" value={distribution.summary?.total_installations ?? 0} color="#2563EB" sub="First-launch UUIDs reported" />
            <KpiBox label="Approved & Activated" value={distribution.summary?.activated_devices ?? 0} color="#16A34A" sub="Admin-authorized terminals" />
            <KpiBox label="Pending Approval" value={distribution.summary?.pending_registrations ?? 0} color="#D97706" />
            <KpiBox label="Activation Audit Events" value={distribution.summary?.activation_events ?? 0} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div style={{ ...cardStyle, padding: 14 }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700 }}>Server Download Events (Not Installations)</h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #CBD5E1', textAlign: 'left' }}>
                    <th style={{ padding: 8 }}>Download ID</th>
                    <th style={{ padding: 8 }}>Version</th>
                    <th style={{ padding: 8 }}>Installer</th>
                    <th style={{ padding: 8 }}>Source</th>
                    <th style={{ padding: 8 }}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {(distribution.download_events || []).map((e) => (
                    <tr key={e.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: 8, fontFamily: 'monospace', fontSize: 11 }}>{e.download_id.slice(0, 14)}</td>
                      <td style={{ padding: 8 }}>v{e.version}</td>
                      <td style={{ padding: 8, textTransform: 'uppercase' }}>{e.installer_type}</td>
                      <td style={{ padding: 8 }}>{e.download_source}</td>
                      <td style={{ padding: 8 }}>{new Date(e.created_at).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  {!(distribution.download_events || []).length && (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 16, color: '#94A3B8' }}>No tracked downloads yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ ...cardStyle, padding: 14 }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700 }}>Genuine App Installation Registrations</h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #CBD5E1', textAlign: 'left' }}>
                    <th style={{ padding: 8 }}>Device ID</th>
                    <th style={{ padding: 8 }}>Host / OS</th>
                    <th style={{ padding: 8 }}>Version</th>
                    <th style={{ padding: 8 }}>Store / Counter</th>
                    <th style={{ padding: 8 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(distribution.installation_events || []).map((i) => (
                    <tr key={i.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: 8, fontWeight: 700 }}>{i.device_code || i.installation_id.slice(0, 10)}</td>
                      <td style={{ padding: 8 }}>{i.hostname || ''} ({i.os_name || 'Win'})</td>
                      <td style={{ padding: 8 }}>v{i.app_version || '1.0.0'}</td>
                      <td style={{ padding: 8 }}>{[i.store_name, i.counter_name].filter(Boolean).join(' / ') || 'Unassigned'}</td>
                      <td style={{ padding: 8, fontWeight: 700 }}>{i.status}</td>
                    </tr>
                  ))}
                  {!(distribution.installation_events || []).length && (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 16, color: '#94A3B8' }}>No installations registered yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: APPLICATION RELEASES & UPDATE CONTROL */}
      {activeTab === 'releases' && distribution && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ ...cardStyle, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0F2143' }}>Application Versions &amp; Staged Rollout Control</h3>
              <div style={{ fontSize: 12, color: '#64748B' }}>
                GitHub Actions auto-publishes versioned builds on push, assigning unique release numbers &amp; pushing OTA updates to active terminals.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                style={btnStyle('outline')}
                onClick={async () => {
                  await api.get('/pos/enterprise/releases?sync=1').catch(() => {});
                  await loadAll();
                  toast.success('Synced releases from GitHub');
                }}
              >
                <RefreshCw size={14} /> Sync GitHub Releases
              </button>
              <button style={btnStyle('navy')} onClick={() => setShowReleaseModal(true)}>
                <Upload size={14} /> Publish New Release
              </button>
            </div>
          </div>

          <div style={{ ...cardStyle, padding: 14 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#0F2143', color: '#FFFFFF', textAlign: 'left' }}>
                  <th style={{ padding: 10 }}>Release / Version</th>
                  <th style={{ padding: 10 }}>Rollout Stage</th>
                  <th style={{ padding: 10 }}>Mandatory</th>
                  <th style={{ padding: 10 }}>Installer &amp; SHA-512</th>
                  <th style={{ padding: 10 }}>Downloads</th>
                  <th style={{ padding: 10 }}>Notes</th>
                  <th style={{ padding: 10, textAlign: 'right' }}>Controls</th>
                </tr>
              </thead>
              <tbody>
                {(distribution.releases || []).map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                    <td style={{ padding: 10 }}>
                      <div style={{ fontWeight: 800 }}>v{r.version}</div>
                      <div style={{ fontSize: 11, color: '#64748B', fontFamily: 'monospace' }}>{r.release_number || `SRC-REL-${r.id}`}</div>
                    </td>
                    <td style={{ padding: 10 }}>
                      <select
                        style={{ ...inpStyle, width: 120, padding: '4px 8px', fontSize: 12 }}
                        value={r.rollout_stage}
                        onChange={(e) => toggleReleaseField(r, { rollout_stage: e.target.value })}
                      >
                        <option value="all">All ({r.rollout_percentage}%)</option>
                        <option value="staged">Staged</option>
                        <option value="paused">Paused</option>
                        <option value="disabled">Disabled</option>
                      </select>
                    </td>
                    <td style={{ padding: 10 }}>
                      <button
                        style={btnStyle(r.is_mandatory ? 'amber' : 'outline')}
                        onClick={() => toggleReleaseField(r, { is_mandatory: !r.is_mandatory })}
                      >
                        {r.is_mandatory ? 'Mandatory' : 'Optional'}
                      </button>
                    </td>
                    <td style={{ padding: 10, fontSize: 11.5 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {r.signature_verified ? <span style={{ color: '#16A34A', fontWeight: 700 }}>Signed Verified</span> : <span style={{ color: '#D97706' }}>SHA-512 Checked</span>}
                        <button
                          type="button"
                          onClick={() => handleDownloadInstaller('nsis', r)}
                          style={{ ...btnStyle('outline'), padding: '2px 7px', fontSize: 11 }}
                        >
                          .EXE
                        </button>
                      </div>
                      <div style={{ fontFamily: 'monospace', color: '#64748B', fontSize: 10 }}>{r.sha512_checksum ? r.sha512_checksum.slice(0, 20) + '...' : 'Auto-computed on build'}</div>
                    </td>
                    <td style={{ padding: 10, fontWeight: 700 }}>{r.download_count || 0}</td>
                    <td style={{ padding: 10, maxWidth: 260 }}>{r.release_notes || '—'}</td>
                    <td style={{ padding: 10, textAlign: 'right' }}>
                      <button
                        style={btnStyle(r.is_active ? 'red' : 'green')}
                        onClick={() => toggleReleaseField(r, { is_active: !r.is_active })}
                      >
                        {r.is_active ? 'Disable Build' : 'Enable Build'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DEVICE DETAIL & 16 ADMIN CONTROLS MODAL */}
      {detailData && (
        <div
          onClick={() => setDetailData(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', display: 'flex', justifyContent: 'flex-end', zIndex: 1100 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 720, height: '100vh', background: '#FFFFFF', overflowY: 'auto', padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #E2E8F0', paddingBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: '#2563EB', fontWeight: 700 }}>
                  {detailData.device.device_code} · Installation: {detailData.device.installation_id}
                </div>
                <h3 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 800, color: '#0F2143' }}>{detailData.device.device_name}</h3>
                <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                  Status: <strong>{detailData.device.status.toUpperCase()}</strong> · App v{detailData.device.app_version || '1.0.0'} · Last IP: {detailData.device.last_ip || 'N/A'}
                </div>
              </div>
              <button style={btnStyle('outline')} onClick={() => setDetailData(null)}><X size={16} /></button>
            </div>

            {rotatedKeyBanner && (
              <div style={{ padding: 12, background: '#FEF3C7', border: '1px solid #F59E0B', borderRadius: 8, fontSize: 12 }}>
                <strong>New Device Key Generated (shown once — paste on terminal reset):</strong>
                <div style={{ fontFamily: 'monospace', marginTop: 4, wordBreak: 'break-all' }}>{rotatedKeyBanner}</div>
              </div>
            )}

            {/* Admin Quick Actions Row */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={btnStyle('green')} onClick={() => executeDeviceAction(detailData.device.id, 'approve')}>Approve</button>
              <button style={btnStyle('red')} onClick={() => executeDeviceAction(detailData.device.id, 'reject')}>Reject</button>
              <button style={btnStyle('navy')} onClick={() => executeDeviceAction(detailData.device.id, 'activate')}>Activate</button>
              <button style={btnStyle('amber')} onClick={() => executeDeviceAction(detailData.device.id, 'suspend')}>Suspend</button>
              <button style={btnStyle('red')} onClick={() => executeDeviceAction(detailData.device.id, 'revoke')}>Revoke Access</button>
              <button style={btnStyle('outline')} onClick={() => executeDeviceAction(detailData.device.id, 'reset')}>Reset Registration</button>
              <button style={btnStyle('blue')} onClick={() => executeDeviceAction(detailData.device.id, 'force_sync')}>Force Sync</button>
            </div>

            {/* Sub-Tabs inside Device Inspector */}
            <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid #E2E8F0', paddingBottom: 8 }}>
              {[
                ['specs', 'Specs & Assignment'],
                ['sales', `Sales (${detailData.sales?.length || 0})`],
                ['activity', `Activity & Logins (${detailData.activities?.length || 0})`],
                ['inventory', `Inventory Ops (${detailData.inventory_operations?.length || 0})`],
              ].map(([k, l]) => (
                <button key={k} style={btnStyle(detailTab === k ? 'navy' : 'outline')} onClick={() => setDetailTab(k)}>{l}</button>
              ))}
            </div>

            {detailTab === 'specs' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, fontSize: 12.5 }}>
                  <SpecTile icon={Cpu} label="Hostname / Arch" value={`${detailData.device.hostname || '-'} (${detailData.device.cpu_arch || '-'})`} />
                  <SpecTile icon={Monitor} label="OS & Version" value={`${detailData.device.os_name || 'Windows'} ${detailData.device.os_version || ''}`} />
                  <SpecTile icon={HardDrive} label="RAM / Storage" value={`${detailData.device.ram_gb || '-'} GB / ${detailData.device.storage_gb || '-'} GB`} />
                </div>

                {/* Rename & Require Update */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ ...cardStyle, padding: 12 }}>
                    <label style={{ fontSize: 11.5, fontWeight: 700, display: 'block', marginBottom: 6 }}>Rename Device</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input style={inpStyle} value={renameVal} onChange={(e) => setRenameVal(e.target.value)} />
                      <button style={btnStyle('navy')} onClick={() => executeDeviceAction(detailData.device.id, 'rename', { device_name: renameVal })}>Save</button>
                    </div>
                  </div>
                  <div style={{ ...cardStyle, padding: 12 }}>
                    <label style={{ fontSize: 11.5, fontWeight: 700, display: 'block', marginBottom: 6 }}>Require App Update</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input style={inpStyle} placeholder="e.g. 1.1.0" value={reqUpdateVer} onChange={(e) => setReqUpdateVer(e.target.value)} />
                      <button style={btnStyle('blue')} onClick={() => executeDeviceAction(detailData.device.id, 'require_update', { version: reqUpdateVer })}>Enforce</button>
                    </div>
                  </div>
                </div>

                {/* Assign Store, Counter, Employee & Location */}
                <div style={{ ...cardStyle, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <strong style={{ fontSize: 13.5, color: '#0F2143' }}>Assign Store, Billing Counter & Employee</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 600 }}>Store / Branch</label>
                      <select style={inpStyle} value={assignForm.store_id} onChange={(e) => setAssignForm({ ...assignForm, store_id: e.target.value, counter_id: '' })}>
                        <option value="">-- Unassigned --</option>
                        {stores.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.store_code})</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 600 }}>Billing Counter</label>
                      <select style={inpStyle} value={assignForm.counter_id} onChange={(e) => setAssignForm({ ...assignForm, counter_id: e.target.value })}>
                        <option value="">-- Unassigned --</option>
                        {counters
                          .filter((c) => !assignForm.store_id || String(c.store_id) === String(assignForm.store_id))
                          .map((c) => <option key={c.id} value={c.id}>{c.counter_code} — {c.counter_name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 600 }}>Assigned Employee</label>
                      <select style={inpStyle} value={assignForm.assigned_employee_id} onChange={(e) => setAssignForm({ ...assignForm, assigned_employee_id: e.target.value })}>
                        <option value="">-- Any Staff --</option>
                        {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.role})</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 600 }}>Installation Location Note</label>
                      <input style={inpStyle} placeholder="e.g. Ground Floor Menswear Counter 1" value={assignForm.installation_location} onChange={(e) => setAssignForm({ ...assignForm, installation_location: e.target.value })} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      style={btnStyle('navy')}
                      onClick={() =>
                        executeDeviceAction(detailData.device.id, 'assign', {
                          store_id: assignForm.store_id ? Number(assignForm.store_id) : null,
                          counter_id: assignForm.counter_id ? Number(assignForm.counter_id) : null,
                          assigned_employee_id: assignForm.assigned_employee_id ? Number(assignForm.assigned_employee_id) : null,
                          installation_location: assignForm.installation_location,
                        })
                      }
                    >
                      Save Assignment
                    </button>
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'sales' && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #CBD5E1', textAlign: 'left' }}>
                    <th style={{ padding: 8 }}>Bill / Invoice</th>
                    <th style={{ padding: 8 }}>Cashier</th>
                    <th style={{ padding: 8 }}>Payment</th>
                    <th style={{ padding: 8, textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(detailData.sales || []).map((s) => (
                    <tr key={s.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: 8 }}><strong>{s.invoice_number || s.bill_no}</strong></td>
                      <td style={{ padding: 8 }}>{s.cashier_name || 'Staff'}</td>
                      <td style={{ padding: 8, textTransform: 'uppercase' }}>{s.payment_method}</td>
                      <td style={{ padding: 8, textAlign: 'right', fontWeight: 700 }}>₹{Number(s.total).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  {!(detailData.sales || []).length && <tr><td colSpan={4} style={{ padding: 18, textAlign: 'center', color: '#94A3B8' }}>No POS sales recorded from this terminal yet.</td></tr>}
                </tbody>
              </table>
            )}

            {detailTab === 'activity' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(detailData.activities || []).map((a) => (
                  <div key={a.id} style={{ padding: 8, borderBottom: '1px solid #E2E8F0', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}>
                    <div><strong>{a.event_type}</strong> · {a.detail || ''} ({a.actor_name || 'System'})</div>
                    <span style={{ color: '#64748B' }}>{new Date(a.created_at).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'inventory' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(detailData.inventory_operations || []).map((a) => (
                  <div key={a.id} style={{ padding: 8, borderBottom: '1px solid #E2E8F0', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}>
                    <div><strong>{a.event_type}</strong> · {a.detail}</div>
                    <span style={{ color: '#64748B' }}>{new Date(a.created_at).toLocaleString('en-IN')}</span>
                  </div>
                ))}
                {!(detailData.inventory_operations || []).length && <div style={{ padding: 18, textAlign: 'center', color: '#94A3B8' }}>No inventory adjustments from this terminal yet.</div>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Counter Modal */}
      {showCounterModal && (
        <div onClick={() => setShowCounterModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ ...cardStyle, width: 420, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>Create Billing Counter</h3>
            <form onSubmit={handleCreateCounter} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select style={inpStyle} required value={counterForm.store_id} onChange={(e) => setCounterForm({ ...counterForm, store_id: e.target.value })}>
                <option value="">Select Store *</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.store_code})</option>)}
              </select>
              <input style={inpStyle} required placeholder="Counter Code (e.g. CTR-01) *" value={counterForm.counter_code} onChange={(e) => setCounterForm({ ...counterForm, counter_code: e.target.value })} />
              <input style={inpStyle} required placeholder="Counter Name (e.g. Counter 01 - Menswear) *" value={counterForm.counter_name} onChange={(e) => setCounterForm({ ...counterForm, counter_name: e.target.value })} />
              <input style={inpStyle} placeholder="Counter Billing Address (Floor / Shop / Street)" value={counterForm.billing_address} onChange={(e) => setCounterForm({ ...counterForm, billing_address: e.target.value })} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.8fr', gap: 8 }}>
                <input style={inpStyle} placeholder="City" value={counterForm.city} onChange={(e) => setCounterForm({ ...counterForm, city: e.target.value })} />
                <input style={inpStyle} placeholder="State" value={counterForm.state} onChange={(e) => setCounterForm({ ...counterForm, state: e.target.value })} />
                <input style={inpStyle} placeholder="Pincode" value={counterForm.pincode} onChange={(e) => setCounterForm({ ...counterForm, pincode: e.target.value })} />
              </div>
              <input style={inpStyle} placeholder="Counter Phone (Optional)" value={counterForm.phone} onChange={(e) => setCounterForm({ ...counterForm, phone: e.target.value })} />
              <select style={inpStyle} value={counterForm.assigned_employee_id} onChange={(e) => setCounterForm({ ...counterForm, assigned_employee_id: e.target.value })}>
                <option value="">Default Cashier / Staff (Optional)</option>
                {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
              </select>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                <input type="checkbox" checked={counterForm.allow_multiple_devices} onChange={(e) => setCounterForm({ ...counterForm, allow_multiple_devices: e.target.checked })} />
                Allow multiple POS devices in shared counter group
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" style={btnStyle('outline')} onClick={() => setShowCounterModal(false)}>Cancel</button>
                <button type="submit" style={btnStyle('navy')}>Create Counter</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Publish Release Modal */}
      {showReleaseModal && (
        <div onClick={() => setShowReleaseModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ ...cardStyle, width: 480, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>Publish Windows POS Application Release</h3>
            <form onSubmit={handlePublishRelease} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input style={inpStyle} required placeholder="Version (e.g. 1.1.0) *" value={releaseForm.version} onChange={(e) => setReleaseForm({ ...releaseForm, version: e.target.value })} />
              <input style={inpStyle} placeholder="Signed NSIS Installer URL (Optional)" value={releaseForm.installer_url} onChange={(e) => setReleaseForm({ ...releaseForm, installer_url: e.target.value })} />
              <input style={inpStyle} placeholder="SHA-512 Checksum" value={releaseForm.sha512_checksum} onChange={(e) => setReleaseForm({ ...releaseForm, sha512_checksum: e.target.value })} />
              <textarea style={{ ...inpStyle, minHeight: 70 }} placeholder="Release notes..." value={releaseForm.release_notes} onChange={(e) => setReleaseForm({ ...releaseForm, release_notes: e.target.value })} />
              <div style={{ display: 'flex', gap: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" checked={releaseForm.signature_verified} onChange={(e) => setReleaseForm({ ...releaseForm, signature_verified: e.target.checked })} />
                  Code-Signed Verified
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" checked={releaseForm.is_mandatory} onChange={(e) => setReleaseForm({ ...releaseForm, is_mandatory: e.target.checked })} />
                  Mandatory Update
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" style={btnStyle('outline')} onClick={() => setShowReleaseModal(false)}>Cancel</button>
                <button type="submit" style={btnStyle('navy')}>Publish Release</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiBox({ label, value, color = '#0F172A', sub = null, highlight = false }) {
  return (
    <div style={{ ...cardStyle, padding: '12px 14px', borderColor: highlight ? '#F59E0B' : '#E2E8F0' }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#64748B' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 10.5, color: '#64748B', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function SpecTile({ icon: Icon, label, value }) {
  return (
    <div style={{ padding: 10, background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8 }}>
      <div style={{ fontSize: 11, color: '#64748B', display: 'flex', alignItems: 'center', gap: 5 }}>
        <Icon size={12} /> {label}
      </div>
      <div style={{ fontWeight: 700, marginTop: 3, wordBreak: 'break-word' }}>{value}</div>
    </div>
  );
}

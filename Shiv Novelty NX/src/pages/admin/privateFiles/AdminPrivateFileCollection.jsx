import { useState, useEffect, useCallback } from 'react';
import {
  Plus, Search, LayoutGrid, Clock, FileCheck, CheckCircle2,
  Ban, HardDrive, Settings, List, Eye, Download, Copy,
  RefreshCw, Lock, FolderLock, X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import {
  STATUS_OPTIONS,
  STATUS_LABEL_MAP,
  getStatusBadgeStyle,
  formatBytes,
  formatDateTime,
  formatDateOnly,
  resolveBackendFileUrl,
  mono,
} from './pfcHelpers';
import PfcCreateRequest from './PfcCreateRequest';
import PfcRequestDetail from './PfcRequestDetail';
import { PfcStorageManagement, PfcSettings } from './PfcStorageAndSettings';

const NAV_TABS = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid },
  { key: 'create', label: 'Create Collection Request', icon: Plus },
  { key: 'all', label: 'All Requests', icon: List },
  { key: 'pending', label: 'Pending Submissions', icon: Clock },
  { key: 'files', label: 'Submitted Files', icon: FileCheck },
  { key: 'completed', label: 'Completed Requests', icon: CheckCircle2 },
  { key: 'expired', label: 'Expired Requests', icon: Ban },
  { key: 'storage', label: 'Storage Management', icon: HardDrive },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function AdminPrivateFileCollection() {
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedRequestId, setSelectedRequestId] = useState(null);

  const openRequest = (id) => {
    setSelectedRequestId(id);
  };

  const handleCreated = (reqObj) => {
    setActiveTab('all');
    setSelectedRequestId(reqObj.id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontFamily: "'Inter', sans-serif", color: '#0a0a0a' }}>
      {/* Module Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid #e4e4e7', paddingBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, background: '#0a0a0a', color: '#ffffff', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <FolderLock size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#71717a' }}>
              Admin Exclusive · Hidden From Public Site
            </div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#0a0a0a', letterSpacing: '-0.01em' }}>
              Private File Collection
            </h1>
          </div>
        </div>
        <button
          onClick={() => { setSelectedRequestId(null); setActiveTab('create'); }}
          style={mono.btnPrimary}
        >
          <Plus size={14} /> Create New Request
        </button>
      </div>

      {/* Sub-navigation bar */}
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 4, borderBottom: '1px solid #e4e4e7' }}>
        {NAV_TABS.map(({ key, label, icon: Icon }) => {
          const active = !selectedRequestId && activeTab === key;
          return (
            <button
              key={key}
              onClick={() => { setSelectedRequestId(null); setActiveTab(key); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                border: 'none',
                borderBottom: active ? '2px solid #0a0a0a' : '2px solid transparent',
                background: active ? '#fafafa' : 'transparent',
                color: active ? '#0a0a0a' : '#71717a',
                fontSize: 12,
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              <Icon size={13} />
              {label}
            </button>
          );
        })}
      </div>

      {/* Active Content */}
      {selectedRequestId ? (
        <PfcRequestDetail
          requestId={selectedRequestId}
          onBack={() => setSelectedRequestId(null)}
          onDeleted={() => { setSelectedRequestId(null); setActiveTab('all'); }}
        />
      ) : activeTab === 'overview' ? (
        <OverviewSection onOpenRequest={openRequest} onNavigate={(tab) => setActiveTab(tab)} />
      ) : activeTab === 'create' ? (
        <PfcCreateRequest onCreated={handleCreated} onCancel={() => setActiveTab('overview')} />
      ) : activeTab === 'all' ? (
        <RequestsTableSection bucket="" title="All Collection Requests" onOpenRequest={openRequest} />
      ) : activeTab === 'pending' ? (
        <RequestsTableSection bucket="pending" title="Pending Submissions" onOpenRequest={openRequest} />
      ) : activeTab === 'completed' ? (
        <RequestsTableSection bucket="completed" title="Completed & Approved Requests" onOpenRequest={openRequest} />
      ) : activeTab === 'expired' ? (
        <RequestsTableSection bucket="expired" title="Expired & Revoked Requests" onOpenRequest={openRequest} />
      ) : activeTab === 'files' ? (
        <SubmittedFilesSection onOpenRequest={openRequest} />
      ) : activeTab === 'storage' ? (
        <PfcStorageManagement onOpenRequest={openRequest} />
      ) : activeTab === 'settings' ? (
        <PfcSettings />
      ) : null}
    </div>
  );
}

/* ── Overview Section ─────────────────────────────────────────────────────── */
function OverviewSection({ onOpenRequest, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/private-files/overview');
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton" style={{ height: 86, borderRadius: 6 }} />)}
      </div>
    );
  }

  const s = data?.stats || {};
  const st = data?.storage || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
        <MetricCard label="Total Requests" value={s.total_requests ?? 0} sub={`+${s.created_last_7_days ?? 0} last 7 days`} onClick={() => onNavigate('all')} />
        <MetricCard label="Pending Submissions" value={s.pending_requests ?? 0} sub="Awaiting customer files" onClick={() => onNavigate('pending')} />
        <MetricCard label="Awaiting Review" value={s.review_queue ?? 0} sub={`${st.pending_verification ?? 0} unverified files`} onClick={() => onNavigate('files')} />
        <MetricCard label="Completed" value={s.completed_requests ?? 0} sub={`+${s.submitted_last_7_days ?? 0} submitted (7d)`} onClick={() => onNavigate('completed')} />
        <MetricCard label="Expired / Revoked" value={(s.expired_requests ?? 0) + (s.revoked_requests ?? 0)} sub={`${s.expired_requests ?? 0} exp · ${s.revoked_requests ?? 0} rev`} onClick={() => onNavigate('expired')} />
        <MetricCard label="Storage Used" value={formatBytes(st.total_bytes)} sub={`${st.total_files ?? 0} private files`} onClick={() => onNavigate('storage')} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
        {/* Recent Requests */}
        <div style={{ ...mono.card, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #e4e4e7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Recent Collection Requests</span>
            <button onClick={() => onNavigate('all')} style={{ ...mono.btnGhost, fontSize: 11.5 }}>View All</button>
          </div>
          {(data?.recent_requests || []).length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: '#71717a' }}>
              No requests yet. Click <strong>Create New Request</strong> to generate your first private upload link.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={mono.th}>ID / Title</th>
                    <th style={mono.th}>Customer</th>
                    <th style={mono.th}>Files</th>
                    <th style={mono.th}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_requests.map((r) => (
                    <tr key={r.id} onClick={() => onOpenRequest(r.id)} style={{ cursor: 'pointer' }}>
                      <td style={mono.td}>
                        <div style={{ fontWeight: 600 }}>{r.title}</div>
                        <div style={{ fontSize: 11, color: '#71717a', fontFamily: 'monospace' }}>{r.request_code}</div>
                      </td>
                      <td style={mono.td}>{r.customer_name}</td>
                      <td style={mono.td}>{r.total_files_count}</td>
                      <td style={mono.td}>
                        <span style={{ ...getStatusBadgeStyle(r.status), fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 3, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                          {STATUS_LABEL_MAP[r.status] || r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div style={{ ...mono.card, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Recent Activity</span>
            <button onClick={load} style={{ ...mono.btnGhost, fontSize: 11 }}><RefreshCw size={12} /> Refresh</button>
          </div>
          {(data?.recent_activity || []).length === 0 ? (
            <div style={{ padding: '20px 0', textAlign: 'center', fontSize: 12.5, color: '#71717a' }}>No activity logged yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.recent_activity.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => ev.request_id && onOpenRequest(ev.request_id)}
                  style={{ display: 'flex', gap: 10, paddingBottom: 9, borderBottom: '1px solid #f4f4f5', cursor: ev.request_id ? 'pointer' : 'default' }}
                >
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: ev.actor_type === 'admin' ? '#0a0a0a' : '#71717a', marginTop: 6, flexShrink: 0 }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, color: '#18181b' }}>{ev.description}</div>
                    <div style={{ fontSize: 11, color: '#71717a', marginTop: 2 }}>
                      {ev.request_code ? `${ev.request_code} · ` : ''}{ev.actor_name || ev.actor_type} · {formatDateTime(ev.created_at)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Enterprise Requests Table Section ────────────────────────────────────── */
function RequestsTableSection({ bucket, title, onOpenRequest }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [submittedFrom, setSubmittedFrom] = useState('');
  const [expiresTo, setExpiresTo] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { bucket, page, limit: 25 };
      if (search.trim()) params.search = search.trim();
      if (status) params.status = status;
      if (createdFrom) params.created_from = createdFrom;
      if (createdTo) params.created_to = createdTo;
      if (submittedFrom) params.submitted_from = submittedFrom;
      if (expiresTo) params.expires_to = expiresTo;
      const res = await api.get('/admin/private-files/requests', { params });
      setItems(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load collection requests');
    } finally {
      setLoading(false);
    }
  }, [bucket, page, search, status, createdFrom, createdTo, submittedFrom, expiresTo]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const quickCopy = async (e, url) => {
    e.stopPropagation();
    if (!url) return toast.error('Link revoked or unavailable');
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Filters */}
      <div style={{ ...mono.card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={14} color="#71717a" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
            <input
              value={search}
              onChange={(e) => { setPage(1); setSearch(e.target.value); }}
              placeholder="Search customer, mobile, request ID, order ID, or file name…"
              style={{ ...mono.input, paddingLeft: 32 }}
            />
          </div>
          <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} style={{ ...mono.input, width: 190 }}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button onClick={load} style={mono.btnSecondary}><RefreshCw size={13} /> Refresh</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <div>
            <label style={{ ...mono.label, fontSize: 10 }}>Created From</label>
            <input type="date" value={createdFrom} onChange={(e) => { setPage(1); setCreatedFrom(e.target.value); }} style={{ ...mono.input, padding: '6px 8px', fontSize: 12 }} />
          </div>
          <div>
            <label style={{ ...mono.label, fontSize: 10 }}>Created To</label>
            <input type="date" value={createdTo} onChange={(e) => { setPage(1); setCreatedTo(e.target.value); }} style={{ ...mono.input, padding: '6px 8px', fontSize: 12 }} />
          </div>
          <div>
            <label style={{ ...mono.label, fontSize: 10 }}>Submitted From</label>
            <input type="date" value={submittedFrom} onChange={(e) => { setPage(1); setSubmittedFrom(e.target.value); }} style={{ ...mono.input, padding: '6px 8px', fontSize: 12 }} />
          </div>
          <div>
            <label style={{ ...mono.label, fontSize: 10 }}>Expires Before</label>
            <input type="date" value={expiresTo} onChange={(e) => { setPage(1); setExpiresTo(e.target.value); }} style={{ ...mono.input, padding: '6px 8px', fontSize: 12 }} />
          </div>
        </div>
      </div>

      {/* Table */}
      <div style={{ ...mono.card, overflow: 'hidden' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e4e4e7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{title}</span>
          <span style={{ fontSize: 11.5, color: '#71717a' }}>{total} record(s)</span>
        </div>

        {loading ? (
          <div style={{ padding: 24 }}><div className="skeleton" style={{ height: 140, borderRadius: 4 }} /></div>
        ) : items.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center', fontSize: 13, color: '#71717a' }}>No collection requests match the current filter.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={mono.th}>Request ID</th>
                  <th style={mono.th}>Customer</th>
                  <th style={mono.th}>Request Title</th>
                  <th style={mono.th}>Order ID</th>
                  <th style={mono.th}>Files</th>
                  <th style={mono.th}>Created</th>
                  <th style={mono.th}>Expires</th>
                  <th style={mono.th}>Status</th>
                  <th style={mono.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} onClick={() => onOpenRequest(r.id)} style={{ cursor: 'pointer' }}>
                    <td style={mono.td}>
                      <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12 }}>{r.request_code}</div>
                      {r.password_protected && <div style={{ fontSize: 10, color: '#71717a', display: 'inline-flex', alignItems: 'center', gap: 3 }}><Lock size={9} /> Protected</div>}
                    </td>
                    <td style={mono.td}>
                      <div style={{ fontWeight: 600 }}>{r.customer_name}</div>
                      <div style={{ fontSize: 11.5, color: '#71717a' }}>{r.customer_mobile}</div>
                    </td>
                    <td style={mono.td}>{r.title}</td>
                    <td style={{ ...mono.td, fontFamily: 'monospace', fontSize: 12 }}>{r.order_ref_id || '—'}</td>
                    <td style={mono.td}>
                      <div style={{ fontWeight: 600 }}>{r.total_files_count} / {r.max_files}</div>
                      <div style={{ fontSize: 11, color: '#71717a' }}>{formatBytes(r.total_storage_bytes)}</div>
                    </td>
                    <td style={{ ...mono.td, fontSize: 12 }}>{formatDateOnly(r.created_at)}</td>
                    <td style={{ ...mono.td, fontSize: 12 }}>{formatDateOnly(r.expires_at)}</td>
                    <td style={mono.td}>
                      <span style={{ ...getStatusBadgeStyle(r.status), fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 3, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                        {STATUS_LABEL_MAP[r.status] || r.status}
                      </span>
                    </td>
                    <td style={mono.td} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={(e) => quickCopy(e, r.upload_url)} style={mono.btnGhost} title="Copy Link">
                          <Copy size={13} />
                        </button>
                        <button onClick={() => onOpenRequest(r.id)} style={{ ...mono.btnSecondary, padding: '4px 9px', fontSize: 11.5 }}>
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {total > 25 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, alignItems: 'center', fontSize: 12 }}>
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} style={mono.btnSecondary}>Prev</button>
          <span>Page {page}</span>
          <button disabled={page * 25 >= total} onClick={() => setPage((p) => p + 1)} style={mono.btnSecondary}>Next</button>
        </div>
      )}
    </div>
  );
}

/* ── Submitted Files Explorer ─────────────────────────────────────────────── */
function SubmittedFilesSection({ onOpenRequest }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [verStatus, setVerStatus] = useState('');
  const [category, setCategory] = useState('');
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/private-files/files', {
        params: { search: search.trim(), verification_status: verStatus, file_category: category, limit: 50 },
      });
      setItems(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load uploaded files');
    } finally {
      setLoading(false);
    }
  }, [search, verStatus, category]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...mono.card, padding: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search size={14} color="#71717a" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search filename, customer, request ID, or order ID…" style={{ ...mono.input, paddingLeft: 32 }} />
        </div>
        <select value={verStatus} onChange={(e) => setVerStatus(e.target.value)} style={{ ...mono.input, width: 170 }}>
          <option value="">All verification</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="replacement_requested">Replacement Requested</option>
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...mono.input, width: 150 }}>
          <option value="">All types</option>
          <option value="document">Documents</option>
          <option value="image">Images</option>
          <option value="archive">Archives</option>
          <option value="video">Videos</option>
        </select>
        <button onClick={load} style={mono.btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      <div style={{ ...mono.card, overflow: 'hidden' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e4e4e7', display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>All Submitted Files</span>
          <span style={{ fontSize: 11.5, color: '#71717a' }}>{total} file(s)</span>
        </div>
        {loading ? (
          <div style={{ padding: 24 }}><div className="skeleton" style={{ height: 140, borderRadius: 4 }} /></div>
        ) : items.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center', fontSize: 13, color: '#71717a' }}>No uploaded files found.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={mono.th}>File</th>
                  <th style={mono.th}>Request</th>
                  <th style={mono.th}>Customer</th>
                  <th style={mono.th}>Size</th>
                  <th style={mono.th}>Batch</th>
                  <th style={mono.th}>Uploaded</th>
                  <th style={mono.th}>Status</th>
                  <th style={mono.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((f) => (
                  <tr key={f.id}>
                    <td style={mono.td}>
                      <div style={{ fontWeight: 600, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.original_filename}</div>
                      <div style={{ fontSize: 11, color: '#71717a', textTransform: 'uppercase', fontFamily: 'monospace' }}>{f.file_extension} · {f.file_category}</div>
                    </td>
                    <td style={mono.td}>
                      <button onClick={() => onOpenRequest(f.request_id)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'monospace', fontWeight: 600, fontSize: 12, textDecoration: 'underline', color: '#0a0a0a' }}>
                        {f.request_code}
                      </button>
                    </td>
                    <td style={mono.td}>{f.customer_name}</td>
                    <td style={mono.td}>{formatBytes(f.file_size_bytes)}</td>
                    <td style={mono.td}>#{f.batch_number}</td>
                    <td style={{ ...mono.td, fontSize: 12 }}>{formatDateTime(f.uploaded_at)}</td>
                    <td style={mono.td}>
                      <span style={{ ...getStatusBadgeStyle(f.verification_status), fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 3, textTransform: 'uppercase' }}>
                        {STATUS_LABEL_MAP[f.verification_status] || f.verification_status}
                      </span>
                    </td>
                    <td style={mono.td}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {f.is_previewable && (
                          <button onClick={() => setPreview(f)} style={mono.btnGhost} title="Preview"><Eye size={14} /></button>
                        )}
                        <a href={resolveBackendFileUrl(f.download_url)} download={f.original_filename} style={{ ...mono.btnGhost, textDecoration: 'none' }} title="Download">
                          <Download size={14} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {preview && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(10,10,10,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 820, background: '#fff', border: '1px solid #d4d4d8', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e4e4e7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, fontWeight: 700 }}>{preview.original_filename}</span>
              <button onClick={() => setPreview(null)} style={{ ...mono.btnGhost, padding: 4 }}><X size={16} /></button>
            </div>
            <div style={{ padding: 16 }}>
              {preview.file_extension === 'pdf' ? (
                <iframe src={resolveBackendFileUrl(preview.preview_url)} title={preview.original_filename} style={{ width: '100%', height: '65vh', border: '1px solid #e4e4e7' }} />
              ) : (
                <img src={resolveBackendFileUrl(preview.preview_url)} alt={preview.original_filename} style={{ maxWidth: '100%', maxHeight: '65vh', margin: '0 auto', display: 'block' }} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, sub, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        ...mono.card,
        padding: '14px 16px',
        textAlign: 'left',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
      }}
    >
      <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#71717a' }}>{label}</span>
      <span style={{ fontSize: 24, fontWeight: 700, color: '#0a0a0a', marginTop: 6, lineHeight: 1.1 }}>{value}</span>
      <span style={{ fontSize: 11.5, color: '#71717a', marginTop: 4 }}>{sub}</span>
    </button>
  );
}

/**
 * NOREN COD Collection Manager
 * Lists all COD orders with collection status, confirm & record actions.
 */
import { useState, useEffect, useCallback } from 'react';
import api from '../../../utils/api';
import {
  Banknote, CheckCircle, Clock, AlertTriangle, RefreshCw,
  Search, ChevronLeft, ChevronRight, Eye,
} from 'lucide-react';
import toast from 'react-hot-toast';

const Rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

export default function FulfillmentCOD({ onViewOrder }) {
  const [orders,  setOrders]  = useState([]);
  const [total,   setTotal]   = useState(0);
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);
  const [search,  setSearch]  = useState('');
  const [confirmed, setConfirmed] = useState('');

  // inline collect modal state
  const [collecting, setCollecting]   = useState(null); // { order_id, expected }
  const [collectAmt,  setCollectAmt]  = useState('');
  const [collectMode, setCollectMode] = useState('cash');
  const [saving, setSaving] = useState(false);

  const LIMIT = 30;

  const load = useCallback(async (p = page) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: p, limit: LIMIT,
        ...(confirmed !== '' && { confirmed }),
        ...(search && { search }),
      });
      const res = await api.get(`/fulfillment/cod?${params}`);
      setOrders(res.data.orders ?? []);
      setTotal(res.data.total ?? 0);
    } catch {
      toast.error('Failed to load COD orders');
    } finally { setLoading(false); }
  }, [page, confirmed, search]);

  useEffect(() => { load(page); }, [load, page]);

  const handleSearch = (e) => { e.preventDefault(); setPage(1); load(1); };

  const openCollect = (o) => {
    setCollecting({ order_id: o.order_id, expected: o.total });
    setCollectAmt(String(o.total));
    setCollectMode('cash');
  };

  const submitCollect = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post(`/fulfillment/cod/${collecting.order_id}/collect`, {
        amount_collected: Number(collectAmt), collection_mode: collectMode,
      });
      toast.success(`Collected ${Rs(res.data.amount_collected)} · Receipt: ${res.data.receipt_number}`);
      setCollecting(null);
      load(page);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSaving(false); }
  };

  const confirmCollection = async (orderId) => {
    if (!window.confirm('Confirm COD collection for this order?')) return;
    try {
      await api.post(`/fulfillment/cod/${orderId}/confirm`, {});
      toast.success('COD confirmed — order marked paid');
      load(page);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#f1f5f9', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Banknote size={20} color="#f59e0b" /> COD Collection
          </h2>
          <p style={{ fontSize: 12, color: '#64748b', margin: '3px 0 0' }}>{total} COD orders</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {[{ label: 'All',       value: ''      },
            { label: 'Pending',   value: 'false' },
            { label: 'Confirmed', value: 'true'  },
          ].map(f => (
            <button key={f.value} onClick={() => { setConfirmed(f.value); setPage(1); }}
              style={{ padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                background: confirmed === f.value ? '#f59e0b' : 'rgba(255,255,255,0.07)',
                color: confirmed === f.value ? '#0f172a' : '#94a3b8' }}>{f.label}</button>
          ))}
          <button onClick={() => load(page)} style={{ padding: '6px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.07)', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#475569' }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search order ID, name, mobile…"
            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px 8px 32px', background: '#1e293b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, color: '#f1f5f9', fontSize: 13, outline: 'none' }} />
        </div>
        <button type="submit" style={{ padding: '8px 16px', background: '#c9a96e', border: 'none', borderRadius: 8, color: '#0f172a', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Search</button>
      </form>

      {/* Table */}
      <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                {['Order','Customer','Expected','Collected','Shortfall','Mode','Receipt','Status','Date','Actions'].map(h => (
                  <th key={h} style={{ padding: '11px 14px', textAlign: 'left', fontSize: 11, color: '#475569', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(8)].map((_, i) => (
                  <tr key={i}>
                    {[...Array(10)].map((_, j) => (
                      <td key={j} style={{ padding: '11px 14px' }}>
                        <div className="skeleton" style={{ height: 16, borderRadius: 4 }} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr><td colSpan={10} style={{ padding: 32, textAlign: 'center', color: '#475569' }}>No COD orders found</td></tr>
              ) : orders.map(o => {
                const isConfirmed = o.is_confirmed;
                const hasCollection = o.amount_collected != null;
                const shortfall = Number(o.shortfall || 0);

                return (
                  <tr key={o.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', transition: 'background 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={{ padding: '11px 14px' }}>
                      <span style={{ color: '#c9a96e', fontWeight: 600, fontFamily: 'monospace', fontSize: 11 }}>{o.order_id}</span>
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      <div style={{ color: '#f1f5f9', fontWeight: 500 }}>{o.full_name}</div>
                      <div style={{ fontSize: 10, color: '#475569' }}>{o.mobile}</div>
                    </td>
                    <td style={{ padding: '11px 14px', color: '#f1f5f9', fontWeight: 600 }}>{Rs(o.amount_expected || o.total)}</td>
                    <td style={{ padding: '11px 14px', color: '#22c55e', fontWeight: 600 }}>{hasCollection ? Rs(o.amount_collected) : '—'}</td>
                    <td style={{ padding: '11px 14px', color: shortfall > 0 ? '#ef4444' : '#22c55e', fontWeight: 600 }}>
                      {hasCollection ? Rs(shortfall) : '—'}
                    </td>
                    <td style={{ padding: '11px 14px', color: '#94a3b8', textTransform: 'capitalize' }}>{o.collection_mode || '—'}</td>
                    <td style={{ padding: '11px 14px' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 11, color: '#475569' }}>{o.receipt_number || '—'}</span>
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      {isConfirmed ? (
                        <span style={{ padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(34,197,94,0.15)', color: '#86efac' }}>Confirmed</span>
                      ) : hasCollection ? (
                        <span style={{ padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(245,158,11,0.15)', color: '#fbbf24' }}>Collected</span>
                      ) : (
                        <span style={{ padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(239,68,68,0.15)', color: '#fca5a5' }}>Pending</span>
                      )}
                    </td>
                    <td style={{ padding: '11px 14px', fontSize: 11, color: '#475569' }}>{new Date(o.created_at).toLocaleDateString('en-IN')}</td>
                    <td style={{ padding: '11px 14px' }}>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button onClick={() => onViewOrder?.(o.order_id)} title="View" style={aBtn('#6366f1', '#a5b4fc')}><Eye size={12} /></button>
                        {!isConfirmed && (
                          <button onClick={() => openCollect(o)} title="Record Collection" style={aBtn('#f59e0b', '#0f172a')}>
                            <Banknote size={12} />
                          </button>
                        )}
                        {hasCollection && !isConfirmed && (
                          <button onClick={() => confirmCollection(o.order_id)} title="Confirm" style={aBtn('#22c55e', '#0f172a')}>
                            <CheckCircle size={12} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <span style={{ fontSize: 12, color: '#475569' }}>{((page-1)*LIMIT)+1}–{Math.min(page*LIMIT, total)} of {total}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page===1} style={pageBtn(page===1)}><ChevronLeft size={14} /></button>
            <span style={{ padding: '5px 12px', background: '#0f172a', borderRadius: 7, fontSize: 12, color: '#94a3b8' }}>{page}/{totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page===totalPages} style={pageBtn(page===totalPages)}><ChevronRight size={14} /></button>
          </div>
        </div>
      </div>

      {/* Collect modal */}
      {collecting && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#1e293b', borderRadius: 16, padding: 28, width: 360, border: '1px solid rgba(255,255,255,0.1)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#f1f5f9', margin: '0 0 6px' }}>Record Collection</h3>
            <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 16px' }}>Order: <b style={{ color: '#c9a96e' }}>{collecting.order_id}</b> · Expected {Rs(collecting.expected)}</p>
            <form onSubmit={submitCollect} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={labelStyle}>Amount Collected</label>
              <input value={collectAmt} onChange={e => setCollectAmt(e.target.value)} type="number" style={inputStyle} required />
              <label style={labelStyle}>Collection Mode</label>
              <select value={collectMode} onChange={e => setCollectMode(e.target.value)} style={inputStyle}>
                {['cash','upi','card','cheque','other'].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button type="submit" disabled={saving} style={{ flex: 1, padding: '10px 0', background: '#f59e0b', border: 'none', borderRadius: 9, color: '#0f172a', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
                  {saving ? 'Saving…' : 'Save Collection'}
                </button>
                <button type="button" onClick={() => setCollecting(null)} style={{ padding: '10px 16px', background: 'rgba(255,255,255,0.07)', border: 'none', borderRadius: 9, color: '#94a3b8', fontSize: 13, cursor: 'pointer' }}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const aBtn = (bg, color) => ({ padding: '5px 7px', background: `${bg}22`, border: 'none', borderRadius: 6, color, cursor: 'pointer', display: 'flex', alignItems: 'center' });
const pageBtn = (d) => ({ padding: '5px 10px', background: d ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)', border: 'none', borderRadius: 7, color: d ? '#334155' : '#94a3b8', cursor: d ? 'default' : 'pointer', display: 'flex', alignItems: 'center' });
const inputStyle = { padding: '8px 12px', background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, color: '#f1f5f9', fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' };
const labelStyle = { fontSize: 11, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' };

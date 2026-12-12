/**
 * NOREN Fulfillment Orders List
 * Paginated, filterable order list with quick stage controls and barcode.
 */
import { useState, useEffect, useCallback } from 'react';
import api from '../../../utils/api';
import {
  Search, Filter, RefreshCw, ChevronLeft, ChevronRight,
  Package, Truck, CheckCircle, Clock, XCircle, RotateCcw,
  Eye, Barcode, ScanLine, Download, Banknote, CreditCard,
} from 'lucide-react';
import toast from 'react-hot-toast';

const Rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const STATUS_COLORS = {
  pending:    { bg: 'rgba(245,158,11,0.15)',  text: '#fbbf24' },
  confirmed:  { bg: 'rgba(99,102,241,0.15)',  text: '#a5b4fc' },
  processing: { bg: 'rgba(56,189,248,0.15)',  text: '#7dd3fc' },
  shipped:    { bg: 'rgba(99,102,241,0.15)',  text: '#a5b4fc' },
  delivered:  { bg: 'rgba(34,197,94,0.15)',   text: '#86efac' },
  returned:   { bg: 'rgba(249,115,22,0.15)',  text: '#fdba74' },
  cancelled:  { bg: 'rgba(239,68,68,0.15)',   text: '#fca5a5' },
};

const PAY_COLORS = {
  paid:    { bg: 'rgba(34,197,94,0.15)',  text: '#86efac' },
  pending: { bg: 'rgba(245,158,11,0.15)', text: '#fbbf24' },
  partial: { bg: 'rgba(56,189,248,0.15)', text: '#7dd3fc' },
  failed:  { bg: 'rgba(239,68,68,0.15)',  text: '#fca5a5' },
};

const STAGE_OPTIONS = ['','packed','dispatched','shipped','out_for_delivery','delivered','returned','cancelled'];
const STATUS_OPTIONS = ['','pending','confirmed','processing','shipped','delivered','returned','cancelled'];
const PAY_OPTIONS    = ['','pending','paid','partial','failed'];
const PAY_METHOD_OPT = ['','cod','paytm','upi','card','bank_transfer','other'];

function Badge({ value, map, fallback = '#94a3b8' }) {
  const c = map?.[value] || { bg: 'rgba(255,255,255,0.08)', text: fallback };
  return (
    <span style={{
      padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 600,
      background: c.bg, color: c.text, whiteSpace: 'nowrap', textTransform: 'capitalize',
    }}>{value || '—'}</span>
  );
}

export default function FulfillmentOrders({ onViewOrder }) {
  const [orders,  setOrders]  = useState([]);
  const [total,   setTotal]   = useState(0);
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);

  const [search,         setSearch]         = useState('');
  const [statusFilter,   setStatusFilter]   = useState('');
  const [payFilter,      setPayFilter]      = useState('');
  const [payMethodFilter,setPayMethodFilter]= useState('');
  const [stageFilter,    setStageFilter]    = useState('');
  const [dateFrom,       setDateFrom]       = useState('');
  const [dateTo,         setDateTo]         = useState('');
  const [showFilters,    setShowFilters]    = useState(false);

  const [selected,    setSelected]    = useState(new Set());
  const [bulkStage,   setBulkStage]   = useState('packed');
  const [bulkLoading, setBulkLoading] = useState(false);

  const LIMIT = 30;

  const load = useCallback(async (p = page) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: p, limit: LIMIT,
        ...(search         && { search }),
        ...(statusFilter   && { status: statusFilter }),
        ...(payFilter      && { payment_status: payFilter }),
        ...(payMethodFilter && { payment_method: payMethodFilter }),
        ...(stageFilter    && { stage: stageFilter }),
        ...(dateFrom       && { date_from: dateFrom }),
        ...(dateTo         && { date_to: dateTo }),
      });
      const res = await api.get(`/fulfillment/orders?${params}`);
      setOrders(res.data.orders ?? []);
      setTotal(res.data.total ?? 0);
    } catch {
      toast.error('Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, payFilter, payMethodFilter, stageFilter, dateFrom, dateTo]);

  useEffect(() => { load(page); }, [load, page]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    load(1);
  };

  const toggleSelect = (id) => {
    setSelected(prev => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  };

  const selectAll = () => {
    if (selected.size === orders.length) setSelected(new Set());
    else setSelected(new Set(orders.map(o => o.order_id)));
  };

  const bulkUpdate = async () => {
    if (!selected.size) return toast.error('Select at least one order');
    setBulkLoading(true);
    try {
      const res = await api.post('/fulfillment/bulk/stage', {
        order_ids: [...selected],
        stage: bulkStage,
      });
      toast.success(res.data.message);
      setSelected(new Set());
      load(page);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Bulk update failed');
    } finally {
      setBulkLoading(false);
    }
  };

  const openBarcode = (orderId) => {
    const url = `/api/fulfillment/orders/${orderId}/barcode?type=code128`;
    window.open(`${import.meta.env.VITE_API_URL?.replace('/api','') || ''}/api/fulfillment/orders/${orderId}/barcode?type=code128`, '_blank');
  };

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#f1f5f9', margin: 0 }}>All Orders</h2>
          <p style={{ fontSize: 12, color: '#64748b', margin: '3px 0 0' }}>{total} orders found</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setShowFilters(f => !f)} style={btnStyle('#475569')}>
            <Filter size={13} /> Filters
          </button>
          <button onClick={() => load(page)} style={btnStyle('#475569')}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#475569' }} />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search order ID, name, mobile, email…"
            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px 8px 32px', background: '#1e293b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, color: '#f1f5f9', fontSize: 13, outline: 'none' }}
          />
        </div>
        <button type="submit" style={btnStyle('#c9a96e', '#0f172a')}>Search</button>
      </form>

      {/* Filter Panel */}
      {showFilters && (
        <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 12, padding: '16px 18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
          {[
            { label: 'Order Status',    value: statusFilter,    set: setStatusFilter,    opts: STATUS_OPTIONS },
            { label: 'Payment Status',  value: payFilter,       set: setPayFilter,       opts: PAY_OPTIONS    },
            { label: 'Payment Method',  value: payMethodFilter, set: setPayMethodFilter, opts: PAY_METHOD_OPT },
            { label: 'Stage',           value: stageFilter,     set: setStageFilter,     opts: STAGE_OPTIONS  },
          ].map(({ label, value, set, opts }) => (
            <div key={label}>
              <label style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 4 }}>{label}</label>
              <select value={value} onChange={e => { set(e.target.value); setPage(1); }}
                style={{ width: '100%', padding: '7px 10px', background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 7, color: '#94a3b8', fontSize: 12, outline: 'none' }}>
                {opts.map(o => <option key={o} value={o}>{o || `All ${label}`}</option>)}
              </select>
            </div>
          ))}
          <div>
            <label style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 4 }}>From</label>
            <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }}
              style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 7, color: '#94a3b8', fontSize: 12, outline: 'none' }} />
          </div>
          <div>
            <label style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 4 }}>To</label>
            <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }}
              style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 7, color: '#94a3b8', fontSize: 12, outline: 'none' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button onClick={() => { setStatusFilter(''); setPayFilter(''); setPayMethodFilter(''); setStageFilter(''); setDateFrom(''); setDateTo(''); setSearch(''); setPage(1); }}
              style={{ padding: '7px 14px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 7, color: '#fca5a5', fontSize: 11, cursor: 'pointer', width: '100%' }}>
              Clear Filters
            </button>
          </div>
        </div>
      )}

      {/* Bulk actions */}
      {selected.size > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(201,169,110,0.1)', border: '1px solid rgba(201,169,110,0.25)', borderRadius: 10 }}>
          <span style={{ fontSize: 13, color: '#c9a96e', fontWeight: 600 }}>{selected.size} selected</span>
          <span style={{ color: '#334155', marginRight: 4 }}>→ Move to:</span>
          <select value={bulkStage} onChange={e => setBulkStage(e.target.value)}
            style={{ padding: '5px 10px', background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 7, color: '#f1f5f9', fontSize: 12, outline: 'none' }}>
            {STAGE_OPTIONS.filter(Boolean).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <button onClick={bulkUpdate} disabled={bulkLoading}
            style={{ padding: '5px 14px', background: '#c9a96e', border: 'none', borderRadius: 7, color: '#0f172a', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: bulkLoading ? 0.6 : 1 }}>
            {bulkLoading ? '…' : 'Apply'}
          </button>
          <button onClick={() => setSelected(new Set())} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: '#475569', cursor: 'pointer', fontSize: 12 }}>Clear</button>
        </div>
      )}

      {/* Table */}
      <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                <th style={th()}><input type="checkbox" checked={selected.size === orders.length && orders.length > 0} onChange={selectAll} /></th>
                {['Order ID','Customer','Amount','Status','Payment','Method','Stage','Items','Date','Actions'].map(h => (
                  <th key={h} style={th()}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(8)].map((_, i) => (
                  <tr key={i}>
                    {[...Array(11)].map((_, j) => (
                      <td key={j} style={td()}>
                        <div className="skeleton" style={{ height: 16, borderRadius: 4, width: j === 0 ? 20 : '80%' }} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr><td colSpan={11} style={{ padding: 32, textAlign: 'center', color: '#475569' }}>No orders found</td></tr>
              ) : orders.map(o => (
                <tr key={o.id}
                  style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', transition: 'background 0.15s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <td style={td()}><input type="checkbox" checked={selected.has(o.order_id)} onChange={() => toggleSelect(o.order_id)} /></td>
                  <td style={td()}>
                    <span style={{ color: '#c9a96e', fontWeight: 600, fontFamily: 'monospace', fontSize: 11 }}>{o.order_id}</span>
                    {o.invoice_number && <div style={{ fontSize: 10, color: '#475569' }}>INV: {o.invoice_number}</div>}
                  </td>
                  <td style={td()}>
                    <div style={{ color: '#f1f5f9', fontWeight: 500 }}>{o.full_name || o.customer_name}</div>
                    <div style={{ fontSize: 10, color: '#475569' }}>{o.mobile}</div>
                    {o.city && <div style={{ fontSize: 10, color: '#475569' }}>{o.city}, {o.state}</div>}
                  </td>
                  <td style={td()}><span style={{ color: '#c9a96e', fontWeight: 700 }}>{Rs(o.total)}</span></td>
                  <td style={td()}><Badge value={o.status} map={STATUS_COLORS} /></td>
                  <td style={td()}><Badge value={o.payment_status} map={PAY_COLORS} /></td>
                  <td style={td()}>
                    <span style={{ fontSize: 11, color: '#94a3b8', textTransform: 'capitalize' }}>{o.payment_method}</span>
                  </td>
                  <td style={td()}>
                    {o.current_stage ? (
                      <span style={{ fontSize: 11, color: '#38bdf8', textTransform: 'capitalize', fontWeight: 500 }}>{o.current_stage.replace(/_/g,' ')}</span>
                    ) : <span style={{ color: '#334155' }}>—</span>}
                  </td>
                  <td style={{ ...td(), textAlign: 'center' }}>{o.item_count}</td>
                  <td style={td()}><span style={{ fontSize: 11, color: '#475569' }}>{new Date(o.created_at).toLocaleDateString('en-IN')}</span></td>
                  <td style={td()}>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button onClick={() => onViewOrder?.(o.order_id)} title="View Detail"
                        style={{ padding: '5px 8px', background: 'rgba(99,102,241,0.15)', border: 'none', borderRadius: 6, color: '#a5b4fc', cursor: 'pointer' }}>
                        <Eye size={13} />
                      </button>
                      <button onClick={() => openBarcode(o.order_id)} title="Open Barcode"
                        style={{ padding: '5px 8px', background: 'rgba(201,169,110,0.12)', border: 'none', borderRadius: 6, color: '#c9a96e', cursor: 'pointer' }}>
                        <ScanLine size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <span style={{ fontSize: 12, color: '#475569' }}>
            {((page-1)*LIMIT)+1}–{Math.min(page*LIMIT, total)} of {total}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1} style={pageBtnStyle(page === 1)}>
              <ChevronLeft size={14} />
            </button>
            <span style={{ padding: '5px 12px', background: '#0f172a', borderRadius: 7, fontSize: 12, color: '#94a3b8' }}>
              {page} / {totalPages}
            </span>
            <button onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page === totalPages} style={pageBtnStyle(page === totalPages)}>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const th = () => ({ padding: '11px 14px', textAlign: 'left', fontSize: 11, color: '#475569', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em', whiteSpace: 'nowrap' });
const td = () => ({ padding: '11px 14px', verticalAlign: 'middle' });
const btnStyle = (bg, color = '#f1f5f9') => ({
  padding: '7px 14px', background: bg === '#c9a96e' ? '#c9a96e' : 'rgba(255,255,255,0.07)',
  border: 'none', borderRadius: 8, color, fontSize: 12, fontWeight: 600,
  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5,
});
const pageBtnStyle = (disabled) => ({
  padding: '5px 10px', background: disabled ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)',
  border: 'none', borderRadius: 7, color: disabled ? '#334155' : '#94a3b8',
  cursor: disabled ? 'default' : 'pointer', display: 'flex', alignItems: 'center',
});

import { useState, useEffect, useCallback } from 'react';
import {
  Wallet, CheckCircle, XCircle, Clock, ArrowDownCircle,
  Search, Filter, Eye, QrCode, X, RefreshCw, ChevronDown,
  Building2, Smartphone, Globe, CreditCard, Bitcoin,
} from 'lucide-react';
import api from '../../../utils/api';
import toast from 'react-hot-toast';

// ── Helpers ──────────────────────────────────────────────────────────────────
const fmtINR  = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 });
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }) : '—';

const inp  = (ex = {}) => ({ width:'100%', padding:'9px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:9, outline:'none', fontFamily:'inherit', color:'#111827', background:'#fff', boxSizing:'border-box', ...ex });
const btn  = (bg='#1a1a18', color='#fff', ex={}) => ({ display:'inline-flex', alignItems:'center', gap:6, padding:'8px 16px', borderRadius:9, border:'none', background:bg, color, fontSize:12, fontWeight:600, cursor:'pointer', ...ex });

const METHODS = {
  upi:          { label:'UPI',          Icon:Smartphone, color:'#7c3aed', bg:'#f5f3ff' },
  bank_transfer:{ label:'Bank Transfer', Icon:Building2,  color:'#1d4ed8', bg:'#eff6ff' },
  netbanking:   { label:'Net Banking',   Icon:Globe,      color:'#0369a1', bg:'#e0f2fe' },
  paypal:       { label:'PayPal',        Icon:CreditCard, color:'#003087', bg:'#eff6ff' },
  cashapp:      { label:'Cash App',      Icon:Wallet,     color:'#00a86b', bg:'#f0fdf4' },
  crypto:       { label:'Crypto',        Icon:Bitcoin,    color:'#f59e0b', bg:'#fffbeb' },
};

const STATUS_CFG = {
  pending:    { bg:'#fef9c3', color:'#854d0e', label:'Pending',    Icon:Clock           },
  approved:   { bg:'#dbeafe', color:'#1d4ed8', label:'Approved',   Icon:CheckCircle     },
  processing: { bg:'#e0f2fe', color:'#0369a1', label:'Processing', Icon:ArrowDownCircle },
  paid:       { bg:'#dcfce7', color:'#15803d', label:'Paid',       Icon:CheckCircle     },
  rejected:   { bg:'#fee2e2', color:'#b91c1c', label:'Rejected',   Icon:XCircle         },
  cancelled:  { bg:'#f3f4f6', color:'#6b7280', label:'Cancelled',  Icon:XCircle         },
};

function Badge({ status }) {
  const s = STATUS_CFG[status] || STATUS_CFG.pending;
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 10px', borderRadius:100, fontSize:11, fontWeight:700, background:s.bg, color:s.color }}>
      <s.Icon size={11}/> {s.label}
    </span>
  );
}

// ── Detail / Action Modal ─────────────────────────────────────────────────────
function DetailModal({ req, onClose, onUpdated }) {
  const [status,  setStatus]  = useState(req.status);
  const [note,    setNote]    = useState(req.admin_note || '');
  const [txnRef,  setTxnRef]  = useState(req.transaction_ref || '');
  const [saving,  setSaving]  = useState(false);

  const methodInfo = METHODS[req.payment_method] || { label: req.payment_method, Icon: Wallet, color:'#6b7280', bg:'#f3f4f6' };
  const pd = req.payment_details || {};

  const save = async () => {
    if (!status) return toast.error('Select a status');
    setSaving(true);
    try {
      await api.patch(`/influencer/admin/withdrawal-requests/${req.id}`, {
        status, admin_note: note, transaction_ref: txnRef,
      });
      toast.success('Withdrawal updated');
      onUpdated();
      onClose();
    } catch (err) { toast.error(err.response?.data?.message || 'Update failed'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(2,6,23,0.65)', display:'flex', alignItems:'center', justifyContent:'center', padding:16 }} onClick={e => e.target===e.currentTarget&&onClose()}>
      <div style={{ background:'#fff', borderRadius:18, width:'100%', maxWidth:540, maxHeight:'90vh', overflow:'auto', boxShadow:'0 32px 80px rgba(0,0,0,0.3)' }}>
        {/* Header */}
        <div style={{ padding:'18px 24px', borderBottom:'1px solid #f3f4f6', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div>
            <div style={{ fontSize:16, fontWeight:800, color:'#111827' }}>Withdrawal #{req.id}</div>
            <div style={{ fontSize:12, color:'#9ca3af', marginTop:2 }}>{req.display_name || req.username} · {fmtDate(req.created_at)}</div>
          </div>
          <button onClick={onClose} style={{ background:'none', border:'none', cursor:'pointer', color:'#9ca3af' }}><X size={20}/></button>
        </div>

        <div style={{ padding:'20px 24px', display:'flex', flexDirection:'column', gap:16 }}>
          {/* Amount + method */}
          <div style={{ display:'flex', gap:12, flexWrap:'wrap' }}>
            <div style={{ flex:1, background:'#f9fafb', borderRadius:12, padding:'14px 16px' }}>
              <div style={{ fontSize:11, color:'#9ca3af', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:4 }}>Amount</div>
              <div style={{ fontSize:28, fontWeight:900, color:'#111827' }}>{fmtINR(req.amount)}</div>
            </div>
            <div style={{ flex:1, background:methodInfo.bg, borderRadius:12, padding:'14px 16px' }}>
              <div style={{ fontSize:11, color:methodInfo.color, fontWeight:600, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:4 }}>Method</div>
              <div style={{ display:'flex', alignItems:'center', gap:7 }}>
                <methodInfo.Icon size={18} color={methodInfo.color}/>
                <span style={{ fontSize:15, fontWeight:700, color:'#111827' }}>{methodInfo.label}</span>
              </div>
            </div>
          </div>

          {/* Payment details */}
          <div style={{ background:'#f9fafb', borderRadius:12, padding:'14px 16px' }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#374151', marginBottom:10 }}>Payment Details</div>
            <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
              {pd.upi_id          && <Row k="UPI ID"          v={pd.upi_id}/>}
              {pd.name            && <Row k="Name"            v={pd.name}/>}
              {pd.account_name    && <Row k="Account Holder"  v={pd.account_name}/>}
              {pd.account_number  && <Row k="Account Number"  v={pd.account_number}/>}
              {pd.ifsc            && <Row k="IFSC"            v={pd.ifsc}/>}
              {pd.bank_name       && <Row k="Bank"            v={pd.bank_name}/>}
              {pd.email           && <Row k="PayPal Email"    v={pd.email}/>}
              {pd.cashtag         && <Row k="$Cashtag"        v={pd.cashtag}/>}
              {pd.currency        && <Row k="Crypto"          v={pd.currency}/>}
              {pd.wallet_address  && <Row k="Wallet"          v={pd.wallet_address}/>}
              {!Object.keys(pd).filter(k=>pd[k]).length && <span style={{ fontSize:12, color:'#9ca3af' }}>No payment details stored</span>}
            </div>
          </div>

          {/* UPI QR — always visible when available, with download */}
          {req.upi_qr_url ? (
            <div style={{ background:'#f5f3ff', border:'2px solid #ddd6fe', borderRadius:14, padding:'16px' }}>
              <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:14 }}>
                <div style={{ width:30, height:30, borderRadius:8, background:'#ede9fe', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <QrCode size={15} color="#7c3aed"/>
                </div>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:'#5b21b6' }}>UPI QR Code</div>
                  <div style={{ fontSize:11, color:'#8b5cf6' }}>Scan to send payment directly</div>
                </div>
                <span style={{ marginLeft:'auto', display:'inline-flex', alignItems:'center', gap:4, fontSize:11, fontWeight:700, color:'#15803d', background:'#dcfce7', padding:'3px 9px', borderRadius:100 }}>
                  <CheckCircle size={11}/> Active
                </span>
              </div>
              <div style={{ display:'flex', gap:16, alignItems:'flex-start', flexWrap:'wrap' }}>
                {/* QR Image */}
                <div style={{ background:'#fff', border:'2px solid #c4b5fd', borderRadius:12, padding:8, flexShrink:0 }}>
                  <img
                    src={req.upi_qr_url}
                    alt="UPI QR Code"
                    style={{ width:150, height:150, objectFit:'contain', display:'block', borderRadius:6 }}
                  />
                </div>
                {/* Actions + details */}
                <div style={{ flex:1, minWidth:120, display:'flex', flexDirection:'column', gap:8 }}>
                  {pd.upi_id && (
                    <div style={{ background:'#fff', border:'1px solid #ddd6fe', borderRadius:9, padding:'9px 12px' }}>
                      <div style={{ fontSize:10, color:'#8b5cf6', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:3 }}>UPI ID</div>
                      <div style={{ fontSize:13, fontWeight:700, color:'#1a1a18', wordBreak:'break-all' }}>{pd.upi_id}</div>
                    </div>
                  )}
                  {pd.name && (
                    <div style={{ background:'#fff', border:'1px solid #ddd6fe', borderRadius:9, padding:'9px 12px' }}>
                      <div style={{ fontSize:10, color:'#8b5cf6', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:3 }}>Name</div>
                      <div style={{ fontSize:13, fontWeight:600, color:'#374151' }}>{pd.name}</div>
                    </div>
                  )}
                  {/* Download button */}
                  <a
                    href={req.upi_qr_url}
                    download={`upi-qr-${req.display_name || req.id}.png`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'8px 14px', borderRadius:9, background:'#7c3aed', color:'#fff', fontSize:12, fontWeight:700, textDecoration:'none', marginTop:4 }}
                  >
                    <QrCode size={13}/> Download QR
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ background:'#f9fafb', border:'1px solid #e5e7eb', borderRadius:12, padding:'12px 16px', display:'flex', alignItems:'center', gap:10 }}>
              <QrCode size={16} color="#d1d5db"/>
              <span style={{ fontSize:12, color:'#9ca3af' }}>No UPI QR uploaded by this influencer yet</span>
            </div>
          )}

          {/* Influencer note */}
          {req.notes && (
            <div style={{ background:'#fffbf5', border:'1px solid #fde68a', borderRadius:10, padding:'10px 14px', fontSize:12, color:'#92400e' }}>
              <strong>Influencer note:</strong> {req.notes}
            </div>
          )}

          {/* Action form */}
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            <div>
              <label style={{ display:'block', fontSize:12, fontWeight:600, color:'#374151', marginBottom:5 }}>Update Status</label>
              <select style={inp()} value={status} onChange={e => setStatus(e.target.value)}>
                {Object.entries(STATUS_CFG).map(([k,v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
            {(status === 'paid' || status === 'processing') && (
              <div>
                <label style={{ display:'block', fontSize:12, fontWeight:600, color:'#374151', marginBottom:5 }}>Transaction / UTR Reference</label>
                <input style={inp()} placeholder="Enter TXN / UTR ID" value={txnRef} onChange={e => setTxnRef(e.target.value)}/>
              </div>
            )}
            <div>
              <label style={{ display:'block', fontSize:12, fontWeight:600, color:'#374151', marginBottom:5 }}>Admin Note (shown to influencer)</label>
              <input style={inp()} placeholder="Optional message for influencer…" value={note} onChange={e => setNote(e.target.value)} maxLength={300}/>
            </div>
            <div style={{ display:'flex', gap:8 }}>
              <button onClick={save} disabled={saving} style={btn('#1a1a18','#c9a96e',{ opacity:saving?0.7:1 })}>
                {saving ? <><RefreshCw size={13} style={{ animation:'spin 1s linear infinite' }}/> Saving…</> : <><CheckCircle size={13}/> Update Request</>}
              </button>
              <button onClick={onClose} style={btn('#f3f4f6','#374151')}>Cancel</button>
            </div>
          </div>
        </div>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

function Row({ k, v }) {
  return (
    <div style={{ display:'flex', gap:8, fontSize:12 }}>
      <span style={{ color:'#9ca3af', minWidth:120, flexShrink:0 }}>{k}</span>
      <span style={{ color:'#111827', fontWeight:600, wordBreak:'break-all' }}>{v}</span>
    </div>
  );
}

// ── Summary Stats ─────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color='#111827', bg='#f9fafb', border='#e5e7eb' }) {
  return (
    <div style={{ background:bg, border:`1px solid ${border}`, borderRadius:12, padding:'14px 18px' }}>
      <div style={{ fontSize:10, color, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:5, opacity:0.8 }}>{label}</div>
      <div style={{ fontSize:24, fontWeight:800, color, lineHeight:1 }}>{value}</div>
      {sub && <div style={{ fontSize:11, color, opacity:0.6, marginTop:4 }}>{sub}</div>}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function AdminInfluencerWithdrawals() {
  const [requests,  setRequests]  = useState([]);
  const [total,     setTotal]     = useState(0);
  const [loading,   setLoading]   = useState(true);
  const [selected,  setSelected]  = useState(null);
  const [search,    setSearch]    = useState('');
  const [statusF,   setStatusF]   = useState('');
  const [page,      setPage]      = useState(1);
  const LIMIT = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ page, limit:LIMIT });
      if (statusF) p.set('status', statusF);
      const r = await api.get(`/influencer/admin/withdrawal-requests?${p}`);
      setRequests(r.data.requests || []);
      setTotal(r.data.total || 0);
    } catch { toast.error('Failed to load withdrawal requests'); }
    finally { setLoading(false); }
  }, [page, statusF]);

  useEffect(() => { load(); }, [load]);

  // Client-side search filter (server already filters by status/page)
  const filtered = search.trim()
    ? requests.filter(r =>
        (r.display_name||'').toLowerCase().includes(search.toLowerCase()) ||
        (r.username||'').toLowerCase().includes(search.toLowerCase()) ||
        (r.email||'').toLowerCase().includes(search.toLowerCase()) ||
        String(r.id).includes(search)
      )
    : requests;

  // Summary counts
  const counts = requests.reduce((acc,r) => { acc[r.status] = (acc[r.status]||0)+1; return acc; }, {});
  const totalPending    = requests.filter(r=>r.status==='pending').reduce((s,r)=>s+Number(r.amount),0);
  const totalThisPage   = requests.reduce((s,r)=>s+Number(r.amount),0);

  const pages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      {/* Header */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', flexWrap:'wrap', gap:12 }}>
        <div>
          <h2 style={{ fontSize:18, fontWeight:800, color:'#111827', margin:0 }}>Withdrawal Requests</h2>
          <p style={{ fontSize:13, color:'#9ca3af', margin:'4px 0 0' }}>Review, approve and process influencer withdrawal requests</p>
        </div>
        <button onClick={load} style={btn('#f3f4f6','#374151')}>
          <RefreshCw size={13}/> Refresh
        </button>
      </div>

      {/* Stats */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))', gap:12 }}>
        <StatCard label="Total Requests"   value={total}                sub="All time"             color="#111827" bg="#f9fafb"  border="#e5e7eb"/>
        <StatCard label="Pending Review"   value={counts.pending||0}    sub={fmtINR(totalPending)} color="#854d0e" bg="#fffbf5"  border="#fde68a"/>
        <StatCard label="Approved"         value={counts.approved||0}   sub="Awaiting transfer"    color="#1d4ed8" bg="#eff6ff"  border="#bfdbfe"/>
        <StatCard label="Paid This Page"   value={fmtINR(totalThisPage)}sub={`${filtered.length} requests shown`} color="#15803d" bg="#f0fdf4" border="#86efac"/>
      </div>

      {/* Filters */}
      <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
        <div style={{ position:'relative', flex:1, minWidth:200 }}>
          <Search size={14} style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', color:'#9ca3af' }}/>
          <input style={inp({ paddingLeft:34 })} placeholder="Search by name, username, email or ID…" value={search} onChange={e => setSearch(e.target.value)}/>
        </div>
        <select style={inp({ width:'auto', minWidth:140 })} value={statusF} onChange={e => { setStatusF(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          {Object.entries(STATUS_CFG).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      {/* Table */}
      <div style={{ background:'#fff', border:'1px solid #f3f4f6', borderRadius:14, overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
            <thead>
              <tr style={{ background:'#f9fafb', borderBottom:'1px solid #f3f4f6' }}>
                {['ID','Influencer','Amount','Method','Status','Requested','Action'].map(h => (
                  <th key={h} style={{ padding:'11px 14px', textAlign:'left', fontSize:11, fontWeight:700, color:'#9ca3af', textTransform:'uppercase', letterSpacing:'0.06em', whiteSpace:'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ padding:'40px 20px', textAlign:'center', color:'#9ca3af' }}>
                  <RefreshCw size={20} style={{ margin:'0 auto 8px', display:'block', animation:'spin 1s linear infinite' }}/> Loading…
                </td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} style={{ padding:'56px 20px', textAlign:'center' }}>
                  <Wallet size={36} color="#e5e7eb" style={{ margin:'0 auto 12px', display:'block' }}/>
                  <div style={{ fontSize:14, fontWeight:600, color:'#374151', marginBottom:4 }}>No requests found</div>
                  <div style={{ fontSize:13, color:'#9ca3af' }}>Try adjusting filters</div>
                </td></tr>
              ) : filtered.map(r => {
                const mi = METHODS[r.payment_method] || { label:r.payment_method||'—', Icon:Wallet, color:'#6b7280', bg:'#f3f4f6' };
                return (
                  <tr key={r.id} style={{ borderBottom:'1px solid #f9fafb' }}
                    onMouseEnter={e => e.currentTarget.style.background='#fafafa'}
                    onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                    <td style={{ padding:'12px 14px', color:'#9ca3af', fontFamily:'monospace', fontSize:12 }}>#{r.id}</td>
                    <td style={{ padding:'12px 14px' }}>
                      <div style={{ fontWeight:600, color:'#111827' }}>{r.display_name || r.username || '—'}</div>
                      <div style={{ fontSize:11, color:'#9ca3af' }}>{r.email}</div>
                    </td>
                    <td style={{ padding:'12px 14px', fontWeight:700, color:'#111827' }}>{fmtINR(r.amount)}</td>
                    <td style={{ padding:'12px 14px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <div style={{ width:26, height:26, borderRadius:7, background:mi.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                          <mi.Icon size={13} color={mi.color}/>
                        </div>
                        <span style={{ fontSize:12, fontWeight:500 }}>{mi.label}</span>
                        {r.upi_qr_url && <QrCode size={12} color="#7c3aed" title="QR available"/>}
                      </div>
                    </td>
                    <td style={{ padding:'12px 14px' }}><Badge status={r.status}/></td>
                    <td style={{ padding:'12px 14px', fontSize:12, color:'#9ca3af', whiteSpace:'nowrap' }}>{fmtDate(r.created_at)}</td>
                    <td style={{ padding:'12px 14px' }}>
                      <button onClick={() => setSelected(r)} style={btn('#f3f4f6','#374151',{ padding:'6px 12px' })}>
                        <Eye size={12}/> Review
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {pages > 1 && (
        <div style={{ display:'flex', justifyContent:'center', alignItems:'center', gap:8 }}>
          <button onClick={() => setPage(p=>Math.max(1,p-1))} disabled={page===1} style={btn('#f3f4f6','#374151',{ opacity:page===1?0.4:1 })}>← Prev</button>
          <span style={{ fontSize:13, color:'#6b7280' }}>Page {page} of {pages} · {total} total</span>
          <button onClick={() => setPage(p=>Math.min(pages,p+1))} disabled={page===pages} style={btn('#f3f4f6','#374151',{ opacity:page===pages?0.4:1 })}>Next →</button>
        </div>
      )}

      {/* Detail modal */}
      {selected && <DetailModal req={selected} onClose={() => setSelected(null)} onUpdated={load}/>}

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

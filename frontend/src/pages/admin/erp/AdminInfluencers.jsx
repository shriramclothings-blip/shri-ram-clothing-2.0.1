import { useState, useEffect, useCallback } from 'react';
import { Users, Plus, Search, Eye, Edit2, Shield, ShieldOff, TrendingUp,
  ChevronDown, X, Check, AlertTriangle, ExternalLink, Filter, Trash2, Send, MessageSquare, Mail, RefreshCw } from 'lucide-react';
import api from '../../../utils/api';
import toast from 'react-hot-toast';
import { getBackendConfig } from '../../../config/apiConfig';

const STATUS_COLORS = {
  active:    { bg:'#dcfce7', color:'#15803d' },
  inactive:  { bg:'#f3f4f6', color:'#6b7280' },
  suspended: { bg:'#fee2e2', color:'#b91c1c' },
  pending:   { bg:'#fef9c3', color:'#854d0e' },
};
const FRAUD_COLORS = {
  normal:     { bg:'#dcfce7', color:'#15803d' },
  review:     { bg:'#fef9c3', color:'#854d0e' },
  suspicious: { bg:'#ffedd5', color:'#c2410c' },
  blocked:    { bg:'#fee2e2', color:'#b91c1c' },
};

const inp = { width:'100%', padding:'9px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', fontFamily:'inherit', color:'#111827', background:'#fff', boxSizing:'border-box' };
const btn = (bg='#1a1a18', color='#fff') => ({ display:'inline-flex', alignItems:'center', gap:6, padding:'9px 16px', borderRadius:9, border:'none', background:bg, color, fontSize:13, fontWeight:600, cursor:'pointer' });

function StatCard({ label, value, sub, color='#111827' }) {
  return (
    <div style={{ background:'#fff', border:'1px solid #f3f4f6', borderRadius:12, padding:'16px 20px' }}>
      <div style={{ fontSize:11, color:'#9ca3af', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:6 }}>{label}</div>
      <div style={{ fontSize:26, fontWeight:800, color, lineHeight:1 }}>{value}</div>
      {sub && <div style={{ fontSize:11, color:'#6b7280', marginTop:4 }}>{sub}</div>}
    </div>
  );
}

export default function AdminInfluencers() {
  const [influencers, setInfluencers] = useState([]);
  const [stats, setStats]   = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage]       = useState(1);
  const [total, setTotal]     = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [sendingDaily, setSendingDaily] = useState(false);
  const [selected, setSelected]     = useState(null); // influencer detail view
  const LIMIT = 20;

  const handleDailyUpdates = async () => {
    if (!window.confirm('Send Daily Commission & Performance Updates (WhatsApp + Email) to all opted-in active influencers now?')) return;
    setSendingDaily(true);
    try {
      const r = await api.post('/influencer/admin/send-daily-updates', { force: true });
      const s = r.data?.summary || {};
      toast.success(`Daily update dispatched to ${s.total || 0} influencers (Email: ${s.emailSent || 0}, WhatsApp: ${s.whatsappSent || 0})`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to dispatch daily updates');
    } finally { setSendingDaily(false); }
  };

  const handleQuickSendLink = async (inf) => {
    try {
      const r = await api.post(`/influencer/admin/influencers/${inf.id}/send-referral-link`, {});
      const d = r.data?.delivery || {};
      const via = [d.whatsapp?.sent && 'WhatsApp', d.email?.sent && 'Email'].filter(Boolean).join(' & ');
      toast.success(via ? `Personal referral link sent via ${via}` : 'Link ready & logged (check WhatsApp/Email connection)');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send referral link');
    }
  };

  const fetchInfluencers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      if (search)       params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      const r = await api.get(`/influencer/admin/influencers?${params}`);
      setInfluencers(r.data.influencers || []);
      setTotal(r.data.total || 0);
    } catch { toast.error('Failed to load influencers'); }
    finally { setLoading(false); }
  }, [page, search, statusFilter]);

  const fetchStats = useCallback(async () => {
    try { const r = await api.get('/influencer/admin/stats'); setStats(r.data); } catch {}
  }, []);

  useEffect(() => { fetchInfluencers(); fetchStats(); }, [fetchInfluencers, fetchStats]);

  const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
  const fmtINR = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 });

  const handleDelete = async (inf) => {
    const reason = window.prompt(
      `Delete influencer "${inf.display_name || inf.name}"?\n\nThis will:\n• Disable their account and all links\n• Preserve all financial records\n• Cannot be undone easily\n\nEnter reason:`
    );
    if (!reason || !reason.trim()) return;
    if (!window.confirm(`Are you sure you want to delete "${inf.display_name || inf.name}"? This action is irreversible.`)) return;
    try {
      await api.delete(`/influencer/admin/influencers/${inf.id}`, { data: { reason } });
      toast.success('Influencer deleted');
      fetchInfluencers();
      fetchStats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete influencer');
    }
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      {/* Header */}
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
        <div>
          <h2 style={{ fontSize:18, fontWeight:800, color:'#111827', margin:0 }}>Influencer Management</h2>
          <p style={{ fontSize:13, color:'#9ca3af', margin:'4px 0 0' }}>Manage influencer accounts, campaigns, links and payouts</p>
        </div>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          <button onClick={handleDailyUpdates} disabled={sendingDaily} style={btn('#f0fdf4','#15803d')}>
            <RefreshCw size={14} /> {sendingDaily ? 'Sending Daily…' : 'Send Daily Updates'}
          </button>
          <button onClick={() => setShowBroadcast(true)} style={btn('#eff6ff','#1d4ed8')}>
            <Send size={14} /> Broadcast Update
          </button>
          <button onClick={() => setShowCreate(true)} style={btn()}>
            <Plus size={14} /> Add Influencer
          </button>
        </div>
      </div>

      {/* Stats row */}
      {stats && (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))', gap:12 }}>
          <StatCard label="Active Influencers" value={fmt(stats.active_influencers)} />
          <StatCard label="Active Campaigns"   value={fmt(stats.active_campaigns)} />
          <StatCard label="Total Revenue"       value={fmtINR(stats.total_revenue)} color='#059669' />
          <StatCard label="Total Commission"    value={fmtINR(stats.total_commission)} color='#c9a96e' />
          <StatCard label="Pending Approval"    value={fmt(stats.pending_count)} color='#854d0e' />
          <StatCard label="Fraud Alerts"        value={fmt(stats.unreviewed_fraud)} color={Number(stats.unreviewed_fraud) > 0 ? '#b91c1c' : '#15803d'} />
        </div>
      )}

      {/* Filters */}
      <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
        <div style={{ position:'relative', flex:1, minWidth:200 }}>
          <Search size={14} color='#9ca3af' style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)' }} />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by name, email, username…"
            style={{ ...inp, paddingLeft:32 }} />
        </div>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
          style={{ ...inp, width:'auto', minWidth:130 }}>
          <option value="">All Status</option>
          {['active','inactive','suspended','pending'].map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
        </select>
      </div>

      {/* Table */}
      <div style={{ background:'#fff', borderRadius:14, border:'1px solid #f3f4f6', overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
            <thead>
              <tr style={{ background:'#f9fafb' }}>
                {['Influencer','Username','Commission','Status','Fraud','Clicks','Orders','Revenue',''].map(h => (
                  <th key={h} style={{ padding:'11px 16px', textAlign:'left', fontSize:11, fontWeight:700, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.06em', whiteSpace:'nowrap', borderBottom:'1px solid #f3f4f6' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? Array.from({length:5}).map((_,i) => (
                <tr key={i}><td colSpan={9} style={{ padding:'14px 16px' }}><div style={{ height:20, borderRadius:4, background:'#f3f4f6' }} /></td></tr>
              )) : influencers.length === 0 ? (
                <tr><td colSpan={9} style={{ padding:'48px 16px', textAlign:'center', color:'#9ca3af' }}>
                  <Users size={32} color='#e5e7eb' style={{ margin:'0 auto 8px', display:'block' }} />
                  No influencers found
                </td></tr>
              ) : influencers.map(inf => {
                const sc = STATUS_COLORS[inf.status] || STATUS_COLORS.inactive;
                const fc = FRAUD_COLORS[inf.fraud_status] || FRAUD_COLORS.normal;
                return (
                  <tr key={inf.id} style={{ borderBottom:'1px solid #f9fafb' }}
                    onMouseEnter={e => e.currentTarget.style.background='#fafafa'}
                    onMouseLeave={e => e.currentTarget.style.background='#fff'}>
                    <td style={{ padding:'12px 16px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <div style={{ width:34, height:34, borderRadius:8, background:'#f3f4f6', overflow:'hidden', flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:14, fontWeight:700, color:'#6b7280' }}>
                          {inf.profile_photo ? <img src={inf.profile_photo} alt="" style={{ width:'100%', height:'100%', objectFit:'cover' }} /> : (inf.display_name||inf.name||'?')[0]?.toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight:700, color:'#111827' }}>{inf.display_name || inf.name}</div>
                          <div style={{ fontSize:11, color:'#9ca3af' }}>{inf.email}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding:'12px 16px', color:'#374151' }}>@{inf.username || '—'}</td>
                    <td style={{ padding:'12px 16px', color:'#374151' }}>
                      {inf.commission_type === 'percentage' ? `${inf.commission_rate}%` : `₹${inf.commission_rate}`}
                    </td>
                    <td style={{ padding:'12px 16px' }}>
                      <span style={{ fontSize:11, fontWeight:700, padding:'3px 8px', borderRadius:100, background:sc.bg, color:sc.color }}>{inf.status}</span>
                    </td>
                    <td style={{ padding:'12px 16px' }}>
                      <span style={{ fontSize:11, fontWeight:700, padding:'3px 8px', borderRadius:100, background:fc.bg, color:fc.color }}>{inf.fraud_status}</span>
                    </td>
                    <td style={{ padding:'12px 16px', color:'#374151', fontWeight:600 }}>{fmt(inf.total_clicks)}</td>
                    <td style={{ padding:'12px 16px', color:'#374151', fontWeight:600 }}>{fmt(inf.total_orders)}</td>
                    <td style={{ padding:'12px 16px', color:'#059669', fontWeight:700 }}>{fmtINR(inf.total_revenue)}</td>
                    <td style={{ padding:'12px 16px' }}>
                      <div style={{ display:'flex', gap:6 }}>
                        <button onClick={() => handleQuickSendLink(inf)} title="Send Personal Referral Link (WhatsApp + Email)"
                          style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'6px 10px', borderRadius:7, border:'1.5px solid #86efac', background:'#f0fdf4', fontSize:12, fontWeight:600, cursor:'pointer', color:'#15803d' }}>
                          <Send size={12} /> Send Link
                        </button>
                        <button onClick={() => setSelected(inf)}
                          style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'6px 12px', borderRadius:7, border:'1.5px solid #e5e7eb', background:'#fff', fontSize:12, fontWeight:600, cursor:'pointer', color:'#374151' }}>
                          <Eye size={12} /> View
                        </button>
                        <button onClick={() => handleDelete(inf)}
                          title="Delete influencer"
                          style={{ width:30, height:30, borderRadius:7, border:'1.5px solid #fca5a5', background:'#fef2f2', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
                          <Trash2 size={12} color="#ef4444" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > LIMIT && (
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'12px 16px', borderTop:'1px solid #f3f4f6' }}>
            <span style={{ fontSize:12, color:'#9ca3af' }}>{total} influencers</span>
            <div style={{ display:'flex', gap:6 }}>
              <button disabled={page===1} onClick={() => setPage(p=>p-1)}
                style={{ padding:'6px 12px', borderRadius:7, border:'1px solid #e5e7eb', background:page===1?'#f9fafb':'#fff', fontSize:12, cursor:page===1?'default':'pointer', color:page===1?'#d1d5db':'#374151' }}>Prev</button>
              <button disabled={page*LIMIT>=total} onClick={() => setPage(p=>p+1)}
                style={{ padding:'6px 12px', borderRadius:7, border:'1px solid #e5e7eb', background:page*LIMIT>=total?'#f9fafb':'#fff', fontSize:12, cursor:page*LIMIT>=total?'default':'pointer', color:page*LIMIT>=total?'#d1d5db':'#374151' }}>Next</button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showCreate && <CreateInfluencerModal onClose={() => setShowCreate(false)} onDone={() => { setShowCreate(false); fetchInfluencers(); fetchStats(); }} />}
      {showBroadcast && <BroadcastUpdateModal onClose={() => setShowBroadcast(false)} />}
      {selected   && <InfluencerDetailModal influencer={selected} onClose={() => setSelected(null)} onDone={() => { setSelected(null); fetchInfluencers(); fetchStats(); }} />}
    </div>
  );
}

// ── Create Influencer Modal ────────────────────────────────────────────────
function CreateInfluencerModal({ onClose, onDone }) {
  const [form, setForm] = useState({
    name:'', email:'', phone:'', username:'', password:'', display_name:'',
    category:'', niche:'', location:'', promo_code:'',
    commission_type:'percentage', commission_rate:'10',
    status:'active', agreement_status:'pending',
    notes:'', daily_digest_enabled:'true', whatsapp_opt_in:'true',
  });
  const [socials, setSocials] = useState([{ platform:'instagram', handle:'', url:'' }]);
  const [submitting, setSubmitting] = useState(false);
  const [photo, setPhoto] = useState(null);

  const set = (k,v) => setForm(f => ({ ...f, [k]:v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.password) return toast.error('Name, email and password are required');
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k,v]) => fd.append(k, v));
      fd.append('social_profiles', JSON.stringify(socials.filter(s => s.handle)));
      if (photo) fd.append('profile_photo', photo);
      await api.post('/influencer/admin/influencers', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Influencer account created');
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create influencer');
    } finally { setSubmitting(false); }
  };

  const PLATFORMS = ['instagram','youtube','facebook','tiktok','twitter','snapchat','other'];

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.55)', zIndex:2000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width:'100%', maxWidth:720, background:'#fff', borderRadius:16, maxHeight:'90vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ padding:'18px 24px', borderBottom:'1px solid #f3f4f6', display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
          <div style={{ fontSize:16, fontWeight:700, color:'#111827' }}>Create Influencer Account</div>
          <button onClick={onClose} style={{ width:30, height:30, borderRadius:'50%', border:'none', background:'#f3f4f6', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}><X size={14} /></button>
        </div>
        <form onSubmit={handleSubmit} style={{ overflowY:'auto', flex:1, padding:'20px 24px', display:'flex', flexDirection:'column', gap:16 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            {[['Full Name *','name','text'],['Email *','email','email'],['Phone','phone','tel'],['Username','username','text'],['Password *','password','password'],['Display Name','display_name','text']].map(([lbl,key,type]) => (
              <div key={key}>
                <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>{lbl}</label>
                <input type={type} value={form[key]} onChange={e => set(key,e.target.value)} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', fontFamily:'inherit', boxSizing:'border-box' }} />
              </div>
            ))}
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:12 }}>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Commission Type</label>
              <select value={form.commission_type} onChange={e => set('commission_type',e.target.value)} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', fontFamily:'inherit', boxSizing:'border-box', background:'#fff' }}>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (₹)</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Commission Rate</label>
              <input type="number" step="0.01" min="0" value={form.commission_rate} onChange={e => set('commission_rate',e.target.value)} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', fontFamily:'inherit', boxSizing:'border-box' }} />
            </div>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Status</label>
              <select value={form.status} onChange={e => set('status',e.target.value)} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', fontFamily:'inherit', boxSizing:'border-box', background:'#fff' }}>
                {['active','inactive','pending'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            {[['Category','category'],['Niche','niche'],['Location','location'],['Promo Code (optional)','promo_code']].map(([lbl,key]) => (
              <div key={key}>
                <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>{lbl}</label>
                <input value={form[key]} onChange={e => set(key,e.target.value)} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', fontFamily:'inherit', boxSizing:'border-box' }} />
              </div>
            ))}
          </div>
          <div style={{ display:'flex', gap:18, flexWrap:'wrap', background:'#f9fafb', padding:'10px 14px', borderRadius:9 }}>
            <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, fontWeight:600, color:'#374151', cursor:'pointer' }}>
              <input type="checkbox" checked={form.whatsapp_opt_in === 'true'} onChange={e => set('whatsapp_opt_in', e.target.checked ? 'true' : 'false')} />
              Auto-send WhatsApp alerts & links
            </label>
            <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, fontWeight:600, color:'#374151', cursor:'pointer' }}>
              <input type="checkbox" checked={form.daily_digest_enabled === 'true'} onChange={e => set('daily_digest_enabled', e.target.checked ? 'true' : 'false')} />
              Enable Daily Commission Digest (8:30 PM IST)
            </label>
          </div>

          {/* Social profiles */}
          <div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <label style={{ fontSize:11, fontWeight:700, color:'#374151', textTransform:'uppercase', letterSpacing:'0.06em' }}>Social Profiles</label>
              <button type="button" onClick={() => setSocials(s => [...s, { platform:'instagram', handle:'', url:'' }])}
                style={{ fontSize:11, fontWeight:600, color:'#c9a96e', background:'none', border:'none', cursor:'pointer' }}>+ Add</button>
            </div>
            {socials.map((s, i) => (
              <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr auto', gap:8, marginBottom:8 }}>
                <select value={s.platform} onChange={e => setSocials(arr => arr.map((x,j) => j===i ? {...x,platform:e.target.value} : x))}
                  style={{ padding:'7px 10px', fontSize:12, border:'1.5px solid #e5e7eb', borderRadius:7, outline:'none', background:'#fff' }}>
                  {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
                <input placeholder="@handle" value={s.handle} onChange={e => setSocials(arr => arr.map((x,j) => j===i ? {...x,handle:e.target.value} : x))}
                  style={{ padding:'7px 10px', fontSize:12, border:'1.5px solid #e5e7eb', borderRadius:7, outline:'none' }} />
                <input placeholder="Profile URL" value={s.url} onChange={e => setSocials(arr => arr.map((x,j) => j===i ? {...x,url:e.target.value} : x))}
                  style={{ padding:'7px 10px', fontSize:12, border:'1.5px solid #e5e7eb', borderRadius:7, outline:'none' }} />
                <button type="button" onClick={() => setSocials(arr => arr.filter((_,j) => j!==i))}
                  style={{ width:30, height:30, borderRadius:7, border:'1px solid #fca5a5', background:'#fef2f2', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}><X size={12} color="#ef4444" /></button>
              </div>
            ))}
          </div>

          <div>
            <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Profile Photo</label>
            <input type="file" accept="image/*" onChange={e => setPhoto(e.target.files[0])} style={{ fontSize:12 }} />
          </div>

          <div style={{ display:'flex', gap:10, paddingTop:4 }}>
            <button type="submit" disabled={submitting} style={{ ...btn(), opacity:submitting?0.7:1 }}>
              {submitting ? 'Creating…' : 'Create Influencer'}
            </button>
            <button type="button" onClick={onClose} style={btn('#f3f4f6','#374151')}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Influencer Detail Modal ────────────────────────────────────────────────
function InfluencerDetailModal({ influencer, onClose, onDone }) {
  const [detail, setDetail] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [tab, setTab] = useState('overview');
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({});
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting]       = useState(false);
  const [hardDeleting, setHardDeleting] = useState(false);
  const [showHardDelete, setShowHardDelete] = useState(false);

  useEffect(() => {
    api.get(`/influencer/admin/influencers/${influencer.id}`).then(r => {
      setDetail(r.data);
      setForm({
        commission_type: r.data.commission_type,
        commission_rate: r.data.commission_rate,
        status: r.data.status,
        agreement_status: r.data.agreement_status || 'pending',
        promo_code: r.data.promo_code || '',
        phone: r.data.phone || '',
        daily_digest_enabled: r.data.daily_digest_enabled !== false,
        whatsapp_opt_in: r.data.whatsapp_opt_in !== false,
        notes: r.data.notes || '',
        admin_notes: r.data.admin_notes || '',
      });
    }).catch(() => {});
    api.get(`/influencer/admin/influencers/${influencer.id}/analytics?range=30d`).then(r => setAnalytics(r.data)).catch(() => {});
  }, [influencer.id]);

  const handleUpdate = async () => {
    if (!reason.trim()) return toast.error('Please provide a reason for this update');
    setSubmitting(true);
    try {
      await api.put(`/influencer/admin/influencers/${influencer.id}`, { ...form, reason });
      toast.success('Influencer updated');
      setEditMode(false); setReason('');
      onDone();
    } catch (err) { toast.error(err.response?.data?.message || 'Update failed'); }
    finally { setSubmitting(false); }
  };

  const handleDelete = async () => {
    const deleteReason = window.prompt(
      `Delete "${detail?.display_name || influencer.display_name}"?\n\nThis will disable their account & all links.\nFinancial records are preserved.\n\nEnter reason:`
    );
    if (!deleteReason || !deleteReason.trim()) return;
    if (!window.confirm('This is irreversible. Confirm delete?')) return;
    setDeleting(true);
    try {
      await api.delete(`/influencer/admin/influencers/${influencer.id}`, { data: { reason: deleteReason } });
      toast.success('Influencer deleted');
      onDone();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to delete'); }
    finally { setDeleting(false); }
  };

  const TABS = [
    { k:'overview', l:'Overview' },
    { k:'analytics', l:'Analytics' },
    { k:'links', l:'Links' },
    { k:'conversions', l:'Conversions' },
    { k:'communications', l:'WhatsApp & Email Hub' },
  ];
  const fmtINR = n => '₹' + Number(n||0).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 });
  const fmt = n => Number(n||0).toLocaleString('en-IN');

  return (
    <>
      <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.55)', zIndex:2000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }} onClick={onClose}>
        <div onClick={e => e.stopPropagation()} style={{ width:'100%', maxWidth:900, background:'#fff', borderRadius:16, maxHeight:'92vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }}>
          {/* Header */}
          <div style={{ padding:'16px 24px', borderBottom:'1px solid #f3f4f6', display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0, background:'#0f172a' }}>
            <div style={{ display:'flex', alignItems:'center', gap:12 }}>
              <div style={{ width:40, height:40, borderRadius:10, background:'rgba(201,169,110,0.2)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:16, fontWeight:800, color:'#c9a96e' }}>
                {(detail?.display_name || influencer.display_name || '?')[0]?.toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize:15, fontWeight:700, color:'#f1f5f9' }}>{detail?.display_name || influencer.display_name}</div>
                <div style={{ fontSize:11, color:'#64748b' }}>{detail?.email || influencer.email}</div>
              </div>
            </div>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              <button onClick={() => setEditMode(e => !e)} style={{ ...btn('#1e293b','#94a3b8'), padding:'6px 12px', fontSize:12 }}><Edit2 size={12} /> {editMode ? 'Cancel Edit' : 'Edit'}</button>
              <button onClick={handleDelete} disabled={deleting} style={{ ...btn('#7f1d1d','#fca5a5'), padding:'6px 12px', fontSize:12, opacity:deleting?0.6:1 }}>
                <Trash2 size={12} /> {deleting ? 'Deleting…' : 'Soft Delete'}
              </button>
              <button onClick={() => setShowHardDelete(true)} style={{ ...btn('#450a0a','#fca5a5'), padding:'6px 12px', fontSize:12, border:'1.5px solid #fca5a5' }}>
                <Trash2 size={12} /> Hard Delete
              </button>
              <button onClick={onClose} style={{ width:30, height:30, borderRadius:'50%', border:'none', background:'rgba(255,255,255,0.1)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}><X size={14} color="#94a3b8" /></button>
            </div>
          </div>

          {/* Tabs */}
          <div style={{ display:'flex', gap:0, borderBottom:'1px solid #f3f4f6', flexShrink:0 }}>
            {TABS.map(t => (
              <button key={t.k} onClick={() => setTab(t.k)}
                style={{ padding:'10px 18px', fontSize:13, fontWeight:tab===t.k?700:500, color:tab===t.k?'#c9a96e':'#6b7280', border:'none', background:'none', cursor:'pointer', borderBottom:tab===t.k?'2px solid #c9a96e':'2px solid transparent', marginBottom:-1 }}>
                {t.l}
              </button>
            ))}
          </div>

          {/* Body */}
          <div style={{ overflowY:'auto', flex:1, padding:'20px 24px' }}>
          {tab === 'overview' && (
            <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
              {/* KPI row */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10 }}>
                {[['Clicks', fmt(detail?.total_clicks), '#374151'], ['Orders', fmt(detail?.total_orders), '#374151'], ['Revenue', fmtINR(detail?.total_revenue), '#059669'], ['Commission', fmtINR(detail?.total_commission), '#c9a96e']].map(([l,v,c]) => (
                  <div key={l} style={{ background:'#f9fafb', borderRadius:10, padding:'12px 16px', textAlign:'center' }}>
                    <div style={{ fontSize:11, color:'#9ca3af', marginBottom:4, textTransform:'uppercase', letterSpacing:'0.06em' }}>{l}</div>
                    <div style={{ fontSize:20, fontWeight:800, color:c }}>{v}</div>
                  </div>
                ))}
              </div>

              {editMode ? (
                <div style={{ display:'flex', flexDirection:'column', gap:12, background:'#fffbf5', border:'1px solid #fde68a', borderRadius:12, padding:16 }}>
                  <div style={{ fontSize:13, fontWeight:700, color:'#92400e' }}>⚠️ Editing influencer — all changes are audit logged</div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                    <div>
                      <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Commission Type</label>
                      <select value={form.commission_type} onChange={e => setForm(f => ({...f,commission_type:e.target.value}))} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', background:'#fff', boxSizing:'border-box' }}>
                        <option value="percentage">Percentage (%)</option>
                        <option value="fixed">Fixed (₹)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Commission Rate</label>
                      <input type="number" step="0.01" value={form.commission_rate} onChange={e => setForm(f => ({...f,commission_rate:e.target.value}))} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', boxSizing:'border-box' }} />
                    </div>
                    <div>
                      <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Status</label>
                      <select value={form.status} onChange={e => setForm(f => ({...f,status:e.target.value}))} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', background:'#fff', boxSizing:'border-box' }}>
                        {['active','inactive','suspended','pending'].map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Phone / WhatsApp</label>
                      <input value={form.phone||''} onChange={e => setForm(f => ({...f,phone:e.target.value}))} placeholder="9198XXXXXXXX" style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', boxSizing:'border-box' }} />
                    </div>
                    <div>
                      <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Promo Code</label>
                      <input value={form.promo_code||''} onChange={e => setForm(f => ({...f,promo_code:e.target.value.toUpperCase()}))} placeholder="e.g. RAM10" style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', boxSizing:'border-box' }} />
                    </div>
                    <div>
                      <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Agreement Status</label>
                      <select value={form.agreement_status||'pending'} onChange={e => setForm(f => ({...f,agreement_status:e.target.value}))} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', background:'#fff', boxSizing:'border-box' }}>
                        {['pending','signed','expired','terminated'].map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ display:'flex', gap:16, flexWrap:'wrap' }}>
                    <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, fontWeight:600, color:'#374151', cursor:'pointer' }}>
                      <input type="checkbox" checked={form.whatsapp_opt_in !== false} onChange={e => setForm(f => ({...f,whatsapp_opt_in:e.target.checked}))} />
                      WhatsApp Notifications Enabled
                    </label>
                    <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, fontWeight:600, color:'#374151', cursor:'pointer' }}>
                      <input type="checkbox" checked={form.daily_digest_enabled !== false} onChange={e => setForm(f => ({...f,daily_digest_enabled:e.target.checked}))} />
                      Daily Digest Enabled (8:30 PM IST)
                    </label>
                  </div>
                  <div>
                    <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Admin Notes (internal)</label>
                    <textarea value={form.admin_notes} onChange={e => setForm(f => ({...f,admin_notes:e.target.value}))} rows={2} style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:8, outline:'none', boxSizing:'border-box', resize:'vertical' }} />
                  </div>
                  <div>
                    <label style={{ fontSize:11, fontWeight:700, color:'#b91c1c', display:'block', marginBottom:4 }}>Reason for change (required) *</label>
                    <input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Commission renegotiated per contract renewal" style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #fca5a5', borderRadius:8, outline:'none', boxSizing:'border-box' }} />
                  </div>
                  <button onClick={handleUpdate} disabled={submitting} style={{ ...btn(), alignSelf:'flex-start', opacity:submitting?0.7:1 }}>
                    {submitting ? 'Saving…' : 'Save Changes'}
                  </button>
                </div>
              ) : (
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                  {[['Phone / WhatsApp', detail?.phone], ['Promo Code', detail?.promo_code], ['Category', detail?.category], ['Niche', detail?.niche], ['Location', detail?.location], ['Commission', detail?.commission_type==='percentage'?`${detail?.commission_rate}%`:`₹${detail?.commission_rate}`], ['Agreement', detail?.agreement_status], ['Daily Digest', detail?.daily_digest_enabled === false ? 'Paused' : 'Enabled (8:30 PM IST)'], ['Contract Start', detail?.contract_start_date ? new Date(detail.contract_start_date).toLocaleDateString('en-IN') : '—'], ['Payment Method', detail?.payment_method || '—']].map(([k,v]) => (
                    <div key={k} style={{ background:'#f9fafb', borderRadius:9, padding:'10px 14px' }}>
                      <div style={{ fontSize:10, color:'#9ca3af', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:3 }}>{k}</div>
                      <div style={{ fontSize:13, fontWeight:600, color:'#374151' }}>{v || '—'}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Social profiles */}
              {detail?.social_profiles?.length > 0 && (
                <div>
                  <div style={{ fontSize:12, fontWeight:700, color:'#374151', marginBottom:8 }}>Social Profiles</div>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
                    {detail.social_profiles.filter(Boolean).map((sp,i) => (
                      <a key={i} href={sp.url||'#'} target="_blank" rel="noopener noreferrer"
                        style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'5px 12px', borderRadius:20, background:'#f3f4f6', fontSize:12, fontWeight:600, color:'#374151', textDecoration:'none' }}>
                        {sp.platform} · @{sp.handle}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'analytics' && analytics && (
            <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
              <SimpleLineChart data={analytics.daily_stats} />
              <div>
                <div style={{ fontSize:13, fontWeight:700, color:'#374151', marginBottom:8 }}>Top Links</div>
                {analytics.top_links?.map(l => (
                  <div key={l.id} style={{ display:'flex', justifyContent:'space-between', padding:'10px 0', borderBottom:'1px solid #f3f4f6' }}>
                    <span style={{ fontSize:13, color:'#374151', fontWeight:600 }}>{l.name}</span>
                    <span style={{ fontSize:12, color:'#6b7280' }}>{l.total_clicks} clicks · {l.total_orders} orders · ₹{Number(l.total_revenue).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'links' && <InfluencerLinksTab influencerId={influencer.id} />}
          {tab === 'conversions' && <InfluencerConversionsTab influencerId={influencer.id} />}
          {tab === 'communications' && <InfluencerCommunicationsTab influencerId={influencer.id} influencer={detail || influencer} />}
          </div>
        </div>
      </div>

      {showHardDelete && (
        <HardDeleteModal
          influencer={detail || influencer}
          onClose={() => setShowHardDelete(false)}
          onDone={() => { setShowHardDelete(false); onDone(); }}
        />
      )}
    </>
  );
}

function HardDeleteModal({ influencer, onClose, onDone }) {
  const [reason, setReason]         = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [deleting, setDeleting]     = useState(false);
  const name = influencer?.display_name || influencer?.name || '';

  const handleHardDelete = async (e) => {
    e.preventDefault();
    if (!reason.trim())       return toast.error('Reason is required');
    if (!confirmName.trim())  return toast.error('Please type the influencer name to confirm');
    setDeleting(true);
    try {
      await api.delete(`/influencer/admin/influencers/${influencer.id}/hard`, {
        data: { reason, confirm_name: confirmName }
      });
      toast.success(`"${name}" permanently deleted`);
      onDone();
    } catch (err) { toast.error(err.response?.data?.message || 'Hard delete failed'); }
    finally { setDeleting(false); }
  };

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.75)', zIndex:3000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
      onClick={onClose}>
      <div onClick={e => e.stopPropagation()}
        style={{ width:'100%', maxWidth:480, background:'#fff', borderRadius:16, overflow:'hidden', boxShadow:'0 25px 80px rgba(0,0,0,0.4)', border:'2px solid #fca5a5' }}>

        {/* Header */}
        <div style={{ background:'#450a0a', padding:'16px 20px', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:32, height:32, borderRadius:8, background:'rgba(252,165,165,0.2)', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <Trash2 size={16} color="#fca5a5" />
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:'#fef2f2' }}>Permanent Delete</div>
              <div style={{ fontSize:11, color:'#fca5a5' }}>This action cannot be undone</div>
            </div>
          </div>
          <button onClick={onClose} style={{ width:28, height:28, borderRadius:'50%', border:'none', background:'rgba(255,255,255,0.1)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <X size={13} color="#fca5a5" />
          </button>
        </div>

        {/* Warning */}
        <div style={{ background:'#fef2f2', padding:'14px 20px', borderBottom:'1px solid #fecaca' }}>
          <div style={{ fontSize:13, color:'#b91c1c', fontWeight:600, marginBottom:6 }}>⚠ The following will be permanently deleted:</div>
          <ul style={{ margin:0, paddingLeft:18, fontSize:12, color:'#991b1b', lineHeight:1.9 }}>
            <li>Influencer profile and user account</li>
            <li>All tracking links and click data</li>
            <li>All sessions and funnel events</li>
            <li>All commissions, adjustments and payouts</li>
            <li>All daily analytics stats</li>
            <li>Fraud events and social profiles</li>
          </ul>
          <div style={{ marginTop:8, fontSize:12, color:'#15803d', fontWeight:600 }}>✓ Order records are preserved (attribution columns nullified)</div>
        </div>

        {/* Form */}
        <form onSubmit={handleHardDelete} style={{ padding:'18px 20px', display:'flex', flexDirection:'column', gap:14 }}>
          <div>
            <label style={{ fontSize:11, fontWeight:700, color:'#b91c1c', display:'block', marginBottom:4 }}>Reason for permanent deletion *</label>
            <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} required
              placeholder="e.g. Fraudulent account — duplicate of existing influencer"
              style={{ width:'100%', padding:'8px 12px', fontSize:13, border:'1.5px solid #fca5a5', borderRadius:8, outline:'none', resize:'vertical', boxSizing:'border-box', fontFamily:'inherit' }} />
          </div>
          <div>
            <label style={{ fontSize:11, fontWeight:700, color:'#b91c1c', display:'block', marginBottom:4 }}>
              Type <strong>"{name}"</strong> to confirm *
            </label>
            <input value={confirmName} onChange={e => setConfirmName(e.target.value)} required
              placeholder={`Type: ${name}`}
              style={{ width:'100%', padding:'9px 12px', fontSize:13, border:'1.5px solid #fca5a5', borderRadius:8, outline:'none', boxSizing:'border-box', fontFamily:'inherit' }} />
            {confirmName.trim() && confirmName.trim().toLowerCase() !== name.trim().toLowerCase() && (
              <div style={{ fontSize:11, color:'#b91c1c', marginTop:4 }}>✗ Name doesn't match</div>
            )}
            {confirmName.trim() && confirmName.trim().toLowerCase() === name.trim().toLowerCase() && (
              <div style={{ fontSize:11, color:'#15803d', marginTop:4 }}>✓ Name confirmed</div>
            )}
          </div>
          <div style={{ display:'flex', gap:10, paddingTop:4 }}>
            <button type="submit"
              disabled={deleting || confirmName.trim().toLowerCase() !== name.trim().toLowerCase() || !reason.trim()}
              style={{ flex:1, padding:'10px 0', borderRadius:9, border:'none', background:'#b91c1c', color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer',
                opacity:(deleting || confirmName.trim().toLowerCase() !== name.trim().toLowerCase() || !reason.trim()) ? 0.4 : 1,
                transition:'opacity 0.15s' }}>
              {deleting ? 'Deleting permanently…' : '🗑 Permanently Delete'}
            </button>
            <button type="button" onClick={onClose}
              style={{ padding:'10px 18px', borderRadius:9, border:'none', background:'#f3f4f6', color:'#374151', fontSize:13, fontWeight:600, cursor:'pointer' }}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SimpleLineChart({ data = [] }) {
  if (!data.length) return <div style={{ padding:32, textAlign:'center', color:'#9ca3af', fontSize:13 }}>No analytics data for this period</div>;
  const maxClicks = Math.max(...data.map(d => Number(d.clicks||0)), 1);
  return (
    <div>
      <div style={{ fontSize:12, fontWeight:700, color:'#374151', marginBottom:8 }}>Clicks (Last 30 Days)</div>
      <div style={{ display:'flex', alignItems:'flex-end', gap:3, height:80 }}>
        {data.slice(-30).map((d, i) => {
          const h = Math.max(4, (Number(d.clicks||0) / maxClicks) * 72);
          return <div key={i} title={`${d.stat_date}: ${d.clicks} clicks`} style={{ flex:1, height:h, borderRadius:3, background:'#c9a96e', opacity:0.85, minWidth:4 }} />;
        })}
      </div>
    </div>
  );
}

function InfluencerLinksTab({ influencerId }) {
  const [links, setLinks] = useState([]);
  useEffect(() => { api.get(`/influencer/admin/links?influencer_id=${influencerId}`).then(r => setLinks(r.data.links||[])).catch(() => {}); }, [influencerId]);
  const BACKEND = getBackendConfig().url;
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
      {links.length === 0 ? <div style={{ padding:32, textAlign:'center', color:'#9ca3af', fontSize:13 }}>No links created yet</div> : links.map(l => (
        <div key={l.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 14px', background:'#f9fafb', borderRadius:10, gap:8 }}>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:'#111827' }}>{l.name}</div>
            <div style={{ fontSize:11, color:'#9ca3af', fontFamily:'monospace' }}>{BACKEND}/inf/r/{l.ref_code}</div>
          </div>
          <div style={{ display:'flex', gap:16, flexShrink:0 }}>
            <div style={{ textAlign:'center' }}><div style={{ fontSize:16, fontWeight:800, color:'#374151' }}>{l.total_clicks}</div><div style={{ fontSize:10, color:'#9ca3af' }}>Clicks</div></div>
            <div style={{ textAlign:'center' }}><div style={{ fontSize:16, fontWeight:800, color:'#059669' }}>₹{Number(l.total_revenue).toLocaleString('en-IN')}</div><div style={{ fontSize:10, color:'#9ca3af' }}>Revenue</div></div>
          </div>
        </div>
      ))}
    </div>
  );
}

function InfluencerConversionsTab({ influencerId }) {
  const [convs, setConvs] = useState([]);
  useEffect(() => { api.get(`/influencer/admin/conversions?influencer_id=${influencerId}`).then(r => setConvs(r.data.conversions||[])).catch(() => {}); }, [influencerId]);
  const STATUS_C = { pending:'#fef9c3', approved:'#dcfce7', paid:'#dbeafe', rejected:'#fee2e2', reversed:'#f3f4f6', cancelled:'#f3f4f6' };
  return (
    <div>
      {convs.length === 0 ? <div style={{ padding:32, textAlign:'center', color:'#9ca3af', fontSize:13 }}>No conversions yet</div> : (
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
          <thead><tr style={{ background:'#f9fafb' }}>{['Order','Revenue','Commission','Rate','Status','Date'].map(h => <th key={h} style={{ padding:'8px 12px', textAlign:'left', fontSize:11, fontWeight:700, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.05em', borderBottom:'1px solid #f3f4f6' }}>{h}</th>)}</tr></thead>
          <tbody>{convs.map(c => (
            <tr key={c.id} style={{ borderBottom:'1px solid #f9fafb' }}>
              <td style={{ padding:'10px 12px', fontWeight:600, color:'#111827' }}>#{c.order_ref}</td>
              <td style={{ padding:'10px 12px' }}>₹{Number(c.order_total).toLocaleString('en-IN')}</td>
              <td style={{ padding:'10px 12px', color:'#c9a96e', fontWeight:700 }}>₹{Number(c.commission_amount).toLocaleString('en-IN')}</td>
              <td style={{ padding:'10px 12px', color:'#6b7280' }}>{c.commission_type==='percentage'?`${c.commission_rate}%`:`₹${c.commission_rate}`}</td>
              <td style={{ padding:'10px 12px' }}><span style={{ fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:100, background:STATUS_C[c.status]||'#f3f4f6', color:'#374151' }}>{c.status}</span></td>
              <td style={{ padding:'10px 12px', color:'#6b7280', fontSize:12 }}>{new Date(c.created_at).toLocaleDateString('en-IN')}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}

function InfluencerCommunicationsTab({ influencerId, influencer }) {
  const [logs, setLogs] = useState([]);
  const [links, setLinks] = useState([]);
  const [selectedLinkId, setSelectedLinkId] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeLink, setIncludeLink] = useState(true);
  const [channels, setChannels] = useState({ email: true, whatsapp: true });
  const [busy, setBusy] = useState('');

  const loadData = useCallback(async () => {
    const [lRes, lnkRes] = await Promise.all([
      api.get(`/influencer/admin/influencers/${influencerId}/communications`).catch(() => ({ data: { logs: [] } })),
      api.get(`/influencer/admin/links?influencer_id=${influencerId}`).catch(() => ({ data: { links: [] } })),
    ]);
    setLogs(lRes.data?.logs || []);
    setLinks(lnkRes.data?.links || []);
  }, [influencerId]);

  useEffect(() => { loadData(); }, [loadData]);

  const activeChannels = Object.entries(channels).filter(([, v]) => v).map(([k]) => k);

  const sendReferral = async () => {
    if (!activeChannels.length) return toast.error('Select Email or WhatsApp');
    setBusy('link');
    try {
      const r = await api.post(`/influencer/admin/influencers/${influencerId}/send-referral-link`, {
        link_id: selectedLinkId || null,
        custom_note: linkNote,
        channels: activeChannels,
      });
      const d = r.data?.delivery || {};
      toast.success(`Referral link sent — Email: ${d.email?.sent ? '✓' : 'skipped'} · WhatsApp: ${d.whatsapp?.sent ? '✓' : (d.whatsapp?.error || 'skipped')}`);
      setLinkNote('');
      loadData();
    } catch (e) { toast.error(e.response?.data?.message || 'Failed'); }
    finally { setBusy(''); }
  };

  const sendDailyDigest = async () => {
    setBusy('daily');
    try {
      const r = await api.post(`/influencer/admin/influencers/${influencerId}/send-update`, { mode: 'daily_digest' });
      const d = r.data?.summary || {};
      toast.success(`Daily snapshot sent (Email: ${d.emailSent || 0}, WhatsApp: ${d.whatsappSent || 0})`);
      loadData();
    } catch (e) { toast.error(e.response?.data?.message || 'Failed'); }
    finally { setBusy(''); }
  };

  const sendCustom = async (e) => {
    e.preventDefault();
    if (!message.trim()) return toast.error('Enter message text');
    if (!activeChannels.length) return toast.error('Select Email or WhatsApp');
    setBusy('custom');
    try {
      const r = await api.post(`/influencer/admin/influencers/${influencerId}/send-update`, {
        mode: 'custom',
        subject: subject.trim() || 'Partner Update',
        message,
        include_referral_link: includeLink,
        link_id: selectedLinkId || null,
        channels: activeChannels,
      });
      const d = r.data?.delivery || {};
      toast.success(`Update dispatched — Email: ${d.email?.sent ? '✓' : 'skipped'} · WhatsApp: ${d.whatsapp?.sent ? '✓' : 'skipped'}`);
      setSubject('');
      setMessage('');
      loadData();
    } catch (e) { toast.error(e.response?.data?.message || 'Failed'); }
    finally { setBusy(''); }
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={{ display:'flex', gap:14, alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', background:'#f9fafb', padding:'10px 14px', borderRadius:10 }}>
        <div style={{ fontSize:12, color:'#374151' }}>
          <strong>Contact:</strong> {influencer?.email} · {influencer?.phone || 'No WhatsApp phone saved'}
        </div>
        <div style={{ display:'flex', gap:12 }}>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, fontWeight:600, cursor:'pointer' }}>
            <input type="checkbox" checked={channels.whatsapp} onChange={e => setChannels(c => ({...c, whatsapp: e.target.checked}))} />
            <MessageSquare size={12} color="#15803d"/> WhatsApp
          </label>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, fontWeight:600, cursor:'pointer' }}>
            <input type="checkbox" checked={channels.email} onChange={e => setChannels(c => ({...c, email: e.target.checked}))} />
            <Mail size={12} color="#1d4ed8"/> Email
          </label>
        </div>
      </div>

      {/* Quick Actions: Send Referral Link & Send Daily Summary */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
        <div style={{ border:'1px solid #d1fae5', background:'#f0fdf4', borderRadius:12, padding:14, display:'flex', flexDirection:'column', gap:8 }}>
          <div style={{ fontSize:13, fontWeight:700, color:'#065f46' }}>Send Personal / Referral Link</div>
          <select value={selectedLinkId} onChange={e => setSelectedLinkId(e.target.value)} style={inp}>
            <option value="">Auto (Primary / Create Personal Link)</option>
            {links.map(l => <option key={l.id} value={l.id}>{l.name} ({l.ref_code})</option>)}
          </select>
          <input value={linkNote} onChange={e => setLinkNote(e.target.value)} placeholder="Optional campaign / sharing tip…" style={inp} />
          <button onClick={sendReferral} disabled={busy==='link'} style={btn('#15803d','#fff')}>
            <Send size={13}/> {busy==='link' ? 'Sending Link…' : 'Send Link via WA + Email'}
          </button>
        </div>

        <div style={{ border:'1px solid #fde68a', background:'#fffbeb', borderRadius:12, padding:14, display:'flex', flexDirection:'column', justifyContent:'space-between', gap:8 }}>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:'#92400e' }}>Instant Daily Commission Update</div>
            <p style={{ fontSize:12, color:'#78350f', margin:'6px 0 0', lineHeight:1.45 }}>
              Dispatches today&apos;s clicks, attributed orders, commissions earned today, and withdrawable balance via WhatsApp &amp; Email.
            </p>
          </div>
          <button onClick={sendDailyDigest} disabled={busy==='daily'} style={btn('#b45309','#fff')}>
            <RefreshCw size={13}/> {busy==='daily' ? 'Sending…' : 'Send Daily Snapshot Now'}
          </button>
        </div>
      </div>

      {/* Custom WhatsApp + Email Composer */}
      <form onSubmit={sendCustom} style={{ border:'1px solid #e5e7eb', borderRadius:12, padding:14, display:'flex', flexDirection:'column', gap:10 }}>
        <div style={{ fontSize:13, fontWeight:700, color:'#111827' }}>Send Custom WhatsApp + Email Message</div>
        <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject / Headline (e.g. Festive Collection 15% Bonus!)" style={inp} />
        <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} placeholder="Write update message for this influencer…" style={{ ...inp, resize:'vertical' }} />
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:10 }}>
          <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, color:'#374151', cursor:'pointer' }}>
            <input type="checkbox" checked={includeLink} onChange={e => setIncludeLink(e.target.checked)} />
            Attach personal referral link in message
          </label>
          <button type="submit" disabled={busy==='custom'} style={btn()}>
            <Send size={13}/> {busy==='custom' ? 'Dispatching…' : 'Send Update'}
          </button>
        </div>
      </form>

      {/* Audit Log Table */}
      <div>
        <div style={{ fontSize:13, fontWeight:700, color:'#374151', marginBottom:8 }}>WhatsApp &amp; Email Communication Audit Log</div>
        {logs.length === 0 ? (
          <div style={{ padding:24, textAlign:'center', color:'#9ca3af', fontSize:12, background:'#f9fafb', borderRadius:10 }}>No communications logged yet</div>
        ) : (
          <div style={{ maxHeight:240, overflowY:'auto', border:'1px solid #f3f4f6', borderRadius:10 }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead><tr style={{ background:'#f9fafb' }}>{['Channel','Event','Recipient','Status','Details','Time'].map(h => <th key={h} style={{ padding:'8px 10px', textAlign:'left', fontSize:10, fontWeight:700, color:'#6b7280', textTransform:'uppercase' }}>{h}</th>)}</tr></thead>
              <tbody>
                {logs.map(l => (
                  <tr key={l.id} style={{ borderTop:'1px solid #f3f4f6' }}>
                    <td style={{ padding:'8px 10px', fontWeight:700, textTransform:'uppercase', color:l.channel==='whatsapp'?'#15803d':'#1d4ed8' }}>{l.channel}</td>
                    <td style={{ padding:'8px 10px' }}>{l.event_type}</td>
                    <td style={{ padding:'8px 10px', fontFamily:'monospace', fontSize:11 }}>{l.recipient}</td>
                    <td style={{ padding:'8px 10px' }}>
                      <span style={{ padding:'2px 7px', borderRadius:100, fontSize:10, fontWeight:700, background:l.status==='sent'?'#dcfce7':l.status==='skipped'?'#fef9c3':'#fee2e2', color:l.status==='sent'?'#15803d':l.status==='skipped'?'#854d0e':'#b91c1c' }}>{l.status}</span>
                    </td>
                    <td style={{ padding:'8px 10px', color:'#6b7280', maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={l.error_message || l.message_preview}>{l.error_message || l.subject || l.message_preview}</td>
                    <td style={{ padding:'8px 10px', color:'#9ca3af', whiteSpace:'nowrap' }}>{new Date(l.created_at).toLocaleString('en-IN')}</td>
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

function BroadcastUpdateModal({ onClose }) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [includeLink, setIncludeLink] = useState(true);
  const [channels, setChannels] = useState({ whatsapp: true, email: true });
  const [sending, setSending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!message.trim()) return toast.error('Message is required');
    const activeChannels = Object.entries(channels).filter(([,v]) => v).map(([k]) => k);
    if (!activeChannels.length) return toast.error('Select at least one channel');
    setSending(true);
    try {
      const r = await api.post('/influencer/admin/broadcast-update', {
        subject: subject.trim() || 'Partner Announcement',
        message,
        status_filter: statusFilter,
        include_referral_link: includeLink,
        channels: activeChannels,
      });
      toast.success(`Broadcast sent to ${r.data.total || 0} influencers (Email: ${r.data.emailSent || 0}, WhatsApp: ${r.data.whatsappSent || 0})`);
      onClose();
    } catch (e) { toast.error(e.response?.data?.message || 'Broadcast failed'); }
    finally { setSending(false); }
  };

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.55)', zIndex:2000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width:'100%', maxWidth:560, background:'#fff', borderRadius:16, overflow:'hidden', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ padding:'16px 22px', borderBottom:'1px solid #f3f4f6', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <div style={{ fontSize:15, fontWeight:700, color:'#111827' }}>Broadcast Influencer Update (WhatsApp + Email)</div>
          <button onClick={onClose} style={{ width:28, height:28, borderRadius:'50%', border:'none', background:'#f3f4f6', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}><X size={13}/></button>
        </div>
        <form onSubmit={submit} style={{ padding:'18px 22px', display:'flex', flexDirection:'column', gap:12 }}>
          <div>
            <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Audience</label>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={inp}>
              <option value="active">Active Influencers Only</option>
              <option value="">All Non-Deleted Influencers</option>
              <option value="pending">Pending Influencers</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Headline / Subject</label>
            <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. Festive Collection New Arrivals — Share & Earn!" style={inp} />
          </div>
          <div>
            <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Message *</label>
            <textarea value={message} onChange={e => setMessage(e.target.value)} rows={4} required placeholder="Enter campaign announcement or commission promo message…" style={{ ...inp, resize:'vertical' }} />
          </div>
          <div style={{ display:'flex', gap:16, flexWrap:'wrap', fontSize:12, fontWeight:600, color:'#374151' }}>
            <label style={{ display:'flex', alignItems:'center', gap:6, cursor:'pointer' }}><input type="checkbox" checked={channels.whatsapp} onChange={e => setChannels(c => ({...c,whatsapp:e.target.checked}))} /> WhatsApp</label>
            <label style={{ display:'flex', alignItems:'center', gap:6, cursor:'pointer' }}><input type="checkbox" checked={channels.email} onChange={e => setChannels(c => ({...c,email:e.target.checked}))} /> Email</label>
            <label style={{ display:'flex', alignItems:'center', gap:6, cursor:'pointer' }}><input type="checkbox" checked={includeLink} onChange={e => setIncludeLink(e.target.checked)} /> Include each influencer&apos;s personal link</label>
          </div>
          <div style={{ display:'flex', gap:10, paddingTop:4 }}>
            <button type="submit" disabled={sending} style={btn()}>{sending ? 'Broadcasting…' : 'Send Broadcast Now'}</button>
            <button type="button" onClick={onClose} style={btn('#f3f4f6','#374151')}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import {
  Wallet, CreditCard, Building2, QrCode, Upload, CheckCircle,
  Clock, XCircle, ArrowDownCircle, AlertCircle, Eye, EyeOff,
  Bitcoin, Smartphone, Globe, RefreshCw, Info, Send, ChevronRight,
} from 'lucide-react';
import api from '../../../utils/api';
import toast from 'react-hot-toast';

// ── Style helpers ────────────────────────────────────────────────────────────
const card  = (ex = {}) => ({ background:'#fff', border:'1px solid #f3f4f6', borderRadius:16, overflow:'hidden', ...ex });
const inp   = (ex = {}) => ({ width:'100%', padding:'10px 13px', fontSize:13, border:'1.5px solid #e5e7eb', borderRadius:9, outline:'none', fontFamily:'inherit', color:'#111827', background:'#fff', boxSizing:'border-box', transition:'border-color .15s', ...ex });
const lbl   = { display:'block', fontSize:12, fontWeight:600, color:'#374151', marginBottom:5 };
const secH  = { fontSize:13, fontWeight:700, color:'#111827', marginBottom:14, display:'flex', alignItems:'center', gap:7 };

// ── Payment methods catalog ──────────────────────────────────────────────────
const METHODS = [
  { key:'upi',           label:'UPI',           icon:Smartphone, color:'#7c3aed', bg:'#f5f3ff' },
  { key:'bank_transfer', label:'Bank Transfer',  icon:Building2,  color:'#1d4ed8', bg:'#eff6ff' },
  { key:'netbanking',    label:'Net Banking',    icon:Globe,      color:'#0369a1', bg:'#e0f2fe' },
  { key:'paypal',        label:'PayPal',         icon:CreditCard, color:'#003087', bg:'#eff6ff' },
  { key:'cashapp',       label:'Cash App',       icon:Wallet,     color:'#00a86b', bg:'#f0fdf4' },
  { key:'crypto',        label:'Crypto',         icon:Bitcoin,    color:'#f59e0b', bg:'#fffbeb' },
];

// ── Status config ────────────────────────────────────────────────────────────
const STATUS = {
  pending:    { bg:'#fef9c3', color:'#854d0e', Icon:Clock,           label:'Pending'    },
  approved:   { bg:'#dbeafe', color:'#1d4ed8', Icon:CheckCircle,     label:'Approved'   },
  processing: { bg:'#e0f2fe', color:'#0369a1', Icon:ArrowDownCircle, label:'Processing' },
  paid:       { bg:'#dcfce7', color:'#15803d', Icon:CheckCircle,     label:'Paid'       },
  rejected:   { bg:'#fee2e2', color:'#b91c1c', Icon:XCircle,         label:'Rejected'   },
  cancelled:  { bg:'#f3f4f6', color:'#6b7280', Icon:XCircle,         label:'Cancelled'  },
};

function Badge({ status }) {
  const s = STATUS[status] || STATUS.pending;
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 10px', borderRadius:100, fontSize:11, fontWeight:700, background:s.bg, color:s.color }}>
      <s.Icon size={11} /> {s.label}
    </span>
  );
}

const fmtINR  = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 });
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—';

// ═══════════════════════════════════════════════════════════════════════════
//  OVERVIEW TAB
// ═══════════════════════════════════════════════════════════════════════════
function OverviewTab({ financial, earned, available, pendingReqs, paidOut, requests, onRequestWithdraw }) {
  const methodInfo = METHODS.find(m => m.key === financial?.payment_method);

  const checks = [
    { label:'Payment method set',  ok: !!financial?.payment_method },
    { label:'UPI QR uploaded',     ok: !!financial?.upi_qr_url     },
    { label:'PAN / Tax added',     ok: !!financial?.tax_info?.pan  },
  ];

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {/* Account checklist */}
      <div style={card({ padding:20 })}>
        <div style={secH}><AlertCircle size={15} color="#c9a96e" /> Account Setup</div>
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          {checks.map(c => (
            <div key={c.label} style={{ display:'flex', alignItems:'center', gap:10 }}>
              <div style={{ width:20, height:20, borderRadius:'50%', background:c.ok?'#dcfce7':'#fee2e2', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                {c.ok ? <CheckCircle size={12} color="#15803d"/> : <XCircle size={12} color="#b91c1c"/>}
              </div>
              <span style={{ fontSize:13, color: c.ok ? '#374151' : '#6b7280', fontWeight: c.ok ? 500 : 400 }}>{c.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Payment method summary */}
      {methodInfo && (
        <div style={{ background:methodInfo.bg, border:`1px solid ${methodInfo.color}22`, borderRadius:14, padding:'16px 20px', display:'flex', alignItems:'center', gap:14 }}>
          <div style={{ width:44, height:44, borderRadius:12, background:'#fff', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <methodInfo.icon size={22} color={methodInfo.color} />
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:12, color:methodInfo.color, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:3 }}>Active Payment Method</div>
            <div style={{ fontSize:16, fontWeight:800, color:'#111827' }}>{methodInfo.label}</div>
            {financial?.payment_details?.upi_id   && <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>{financial.payment_details.upi_id}</div>}
            {financial?.payment_details?.account_number && <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>A/C ••••{financial.payment_details.account_number.slice(-4)}</div>}
            {financial?.payment_details?.email    && <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>{financial.payment_details.email}</div>}
            {financial?.payment_details?.cashtag  && <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>{financial.payment_details.cashtag}</div>}
            {financial?.payment_details?.currency && <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>{financial.payment_details.currency}</div>}
          </div>
        </div>
      )}

      {/* Withdraw CTA */}
      <button onClick={onRequestWithdraw}
        style={{ display:'flex', alignItems:'center', justifyContent:'space-between', width:'100%', padding:'18px 20px', borderRadius:14, border:'2px solid #c9a96e', background:'linear-gradient(135deg,#fffbf0,#fff7e6)', cursor:'pointer', textAlign:'left' }}>
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <div style={{ width:44, height:44, borderRadius:12, background:'#c9a96e', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <Send size={20} color="#fff"/>
          </div>
          <div>
            <div style={{ fontSize:14, fontWeight:700, color:'#111827' }}>Request Withdrawal</div>
            <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>Available: <strong style={{ color:'#15803d' }}>{fmtINR(available)}</strong></div>
          </div>
        </div>
        <ChevronRight size={18} color="#c9a96e"/>
      </button>

      {/* Recent history */}
      {requests.length > 0 && (
        <div style={card({ overflow:'hidden' })}>
          <div style={{ padding:'12px 20px', borderBottom:'1px solid #f3f4f6', fontSize:13, fontWeight:700, color:'#111827' }}>Recent Requests</div>
          {requests.slice(0,3).map((r,i) => {
            const mi = METHODS.find(m => m.key === r.payment_method);
            return (
              <div key={r.id} style={{ padding:'12px 20px', borderBottom: i<2?'1px solid #f9fafb':'none', display:'flex', alignItems:'center', gap:12 }}>
                <div style={{ width:34, height:34, borderRadius:9, background:mi?.bg||'#f3f4f6', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  {mi ? <mi.icon size={15} color={mi.color}/> : <Wallet size={15} color="#6b7280"/>}
                </div>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:14, fontWeight:700, color:'#111827' }}>{fmtINR(r.amount)}</div>
                  <div style={{ fontSize:11, color:'#9ca3af' }}>{fmtDate(r.created_at)}</div>
                </div>
                <Badge status={r.status}/>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ background:'#f0f9ff', border:'1px solid #bae6fd', borderRadius:12, padding:'13px 16px', fontSize:12, color:'#0369a1', display:'flex', gap:8 }}>
        <Info size={14} style={{ flexShrink:0, marginTop:1 }}/>
        Withdrawals are processed within 2–5 business days after admin approval. Minimum withdrawal is ₹100.
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  INLINE UPI QR — embedded inside the UPI payment method form
// ═══════════════════════════════════════════════════════════════════════════
function InlineUpiQr({ currentQr, onUpload }) {
  const [file,      setFile]      = useState(null);
  const [preview,   setPreview]   = useState(null);
  const [uploading, setUploading] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);

  const handleFile = e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Upload an image file (PNG/JPG)');
    if (f.size > 5 * 1024 * 1024)    return toast.error('Max file size is 5 MB');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('upi_qr', file);
      const res = await api.post('/influencer/me/upi-qr', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('UPI QR saved!');
      onUpload(res.data.upi_qr_url);
      setFile(null);
      setPreview(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const cancel = () => { setFile(null); setPreview(null); };

  return (
    <div style={{ border:'1.5px dashed #ddd6fe', borderRadius:12, padding:'16px', background:'#faf8ff' }}>
      {/* Header row */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
        <div style={{ display:'flex', alignItems:'center', gap:7 }}>
          <div style={{ width:28, height:28, borderRadius:8, background:'#f5f3ff', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <QrCode size={15} color="#7c3aed"/>
          </div>
          <div>
            <div style={{ fontSize:12, fontWeight:700, color:'#374151' }}>UPI QR Code</div>
            <div style={{ fontSize:11, color:'#9ca3af' }}>Admin scans this to send payments</div>
          </div>
        </div>
        {/* Status badge */}
        {currentQr && !preview && (
          <span style={{ display:'inline-flex', alignItems:'center', gap:4, fontSize:11, fontWeight:700, color:'#15803d', background:'#dcfce7', padding:'3px 10px', borderRadius:100 }}>
            <CheckCircle size={11}/> Active
          </span>
        )}
      </div>

      {/* Current QR preview (collapsible) */}
      {currentQr && !preview && (
        <div style={{ marginBottom:12 }}>
          <button onClick={() => setShowCurrent(s => !s)}
            style={{ display:'flex', alignItems:'center', gap:5, fontSize:11, color:'#7c3aed', background:'none', border:'none', cursor:'pointer', fontWeight:600, padding:0, marginBottom: showCurrent ? 10 : 0 }}>
            <QrCode size={12}/>
            {showCurrent ? 'Hide current QR' : 'View current QR'}
          </button>
          {showCurrent && (
            <div style={{ display:'flex', alignItems:'flex-start', gap:12 }}>
              <img
                src={currentQr}
                alt="Current UPI QR"
                style={{ width:110, height:110, objectFit:'contain', border:'2px solid #ddd6fe', borderRadius:10, background:'#fff', display:'block', flexShrink:0 }}
              />
              <div style={{ fontSize:11, color:'#6b7280', lineHeight:1.6, paddingTop:4 }}>
                This is your currently active QR code.<br/>
                Upload a new one below to replace it.<br/>
                Only the latest upload is used for payments.
              </div>
            </div>
          )}
        </div>
      )}

      {/* New upload preview */}
      {preview && (
        <div style={{ display:'flex', alignItems:'flex-start', gap:12, marginBottom:12, padding:'10px 12px', background:'#f5f3ff', borderRadius:10, border:'1px solid #ddd6fe' }}>
          <img
            src={preview}
            alt="New QR preview"
            style={{ width:90, height:90, objectFit:'contain', border:'2px solid #c4b5fd', borderRadius:9, background:'#fff', flexShrink:0 }}
          />
          <div style={{ flex:1 }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#5b21b6', marginBottom:4 }}>New QR ready to upload</div>
            <div style={{ fontSize:11, color:'#6b7280', marginBottom:10 }}>
              {file?.name} · {(file?.size / 1024).toFixed(0)} KB
            </div>
            <div style={{ display:'flex', gap:7 }}>
              <button
                onClick={handleUpload}
                disabled={uploading}
                style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', borderRadius:8, border:'none', background:'#7c3aed', color:'#fff', fontSize:12, fontWeight:700, cursor:'pointer', opacity:uploading?0.7:1 }}
              >
                {uploading
                  ? <><RefreshCw size={12} style={{ animation:'spin 1s linear infinite' }}/> Uploading…</>
                  : <><Upload size={12}/> Save QR</>
                }
              </button>
              <button onClick={cancel}
                style={{ padding:'7px 12px', borderRadius:8, border:'1px solid #ddd6fe', background:'#fff', fontSize:12, cursor:'pointer', color:'#6b7280' }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload trigger */}
      {!preview && (
        <label htmlFor="inline-upi-qr"
          style={{ display:'flex', alignItems:'center', gap:10, padding:'11px 14px', borderRadius:9, border:'1.5px solid #c4b5fd', background:'#fff', cursor:'pointer', transition:'background .15s' }}
          onMouseEnter={e => e.currentTarget.style.background='#f5f3ff'}
          onMouseLeave={e => e.currentTarget.style.background='#fff'}
        >
          <div style={{ width:34, height:34, borderRadius:9, background:'#f5f3ff', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <Upload size={16} color="#7c3aed"/>
          </div>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#5b21b6' }}>
              {currentQr ? 'Replace QR Code' : 'Upload QR Code'}
            </div>
            <div style={{ fontSize:11, color:'#9ca3af' }}>PNG or JPG · max 5 MB</div>
          </div>
          <span style={{ fontSize:11, fontWeight:700, color:'#7c3aed', background:'#f5f3ff', padding:'4px 10px', borderRadius:7, border:'1px solid #ddd6fe', flexShrink:0 }}>Browse</span>
          <input id="inline-upi-qr" type="file" accept="image/*" onChange={handleFile} style={{ display:'none' }}/>
        </label>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  PAYMENT METHOD TAB
// ═══════════════════════════════════════════════════════════════════════════
function PaymentMethodTab({ financial, onSave }) {  const [method,  setMethod]  = useState(financial?.payment_method || '');
  const [details, setDetails] = useState(financial?.payment_details || {});
  const [taxInfo, setTaxInfo] = useState(financial?.tax_info || {});
  const [saving,  setSaving]  = useState(false);
  const [masked,  setMasked]  = useState(true);

  useEffect(() => {
    setMethod(financial?.payment_method || '');
    setDetails(financial?.payment_details || {});
    setTaxInfo(financial?.tax_info || {});
  }, [financial]);

  const setD = (k, v) => setDetails(p => ({ ...p, [k]:v }));
  const setT = (k, v) => setTaxInfo(p => ({ ...p, [k]:v }));

  const mask = val => val ? (masked ? '•'.repeat(Math.min(val.length,8)) + val.slice(-3) : val) : '';

  const save = async () => {
    if (!method) return toast.error('Please select a payment method');
    setSaving(true);
    try {
      await api.put('/influencer/me/financial', { payment_method:method, payment_details:details, tax_info:taxInfo });
      toast.success('Payment details saved!');
      onSave({ payment_method:method, payment_details:details, tax_info:taxInfo });
    } catch (err) { toast.error(err.response?.data?.message || 'Save failed'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {/* Method selector */}
      <div style={card({ padding:20 })}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
          <div style={secH}><CreditCard size={15} color="#c9a96e"/> Choose Payment Method</div>
          <button onClick={() => setMasked(m=>!m)} style={{ display:'flex', alignItems:'center', gap:4, fontSize:11, color:'#9ca3af', background:'none', border:'none', cursor:'pointer', fontWeight:600 }}>
            {masked ? <Eye size={13}/> : <EyeOff size={13}/>} {masked ? 'Show' : 'Hide'}
          </button>
        </div>

        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(120px,1fr))', gap:8, marginBottom:20 }}>
          {METHODS.map(m => {
            const active = method === m.key;
            return (
              <button key={m.key} onClick={() => { setMethod(m.key); setDetails({}); }}
                style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:6, padding:'14px 8px', borderRadius:12, border:`2px solid ${active?m.color:'#e5e7eb'}`, background:active?m.bg:'#fff', cursor:'pointer', transition:'all .15s' }}>
                <div style={{ width:36, height:36, borderRadius:10, background:active?'#fff':'#f9fafb', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <m.icon size={18} color={active?m.color:'#9ca3af'}/>
                </div>
                <span style={{ fontSize:11, fontWeight:active?700:500, color:active?m.color:'#6b7280' }}>{m.label}</span>
                {active && <div style={{ width:6, height:6, borderRadius:'50%', background:m.color }}/>}
              </button>
            );
          })}
        </div>

        {/* Dynamic fields */}
        {method === 'upi' && (
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            <div>
              <label style={lbl}>UPI ID *</label>
              <input style={inp()} placeholder="yourname@upi" value={masked ? mask(details.upi_id) : (details.upi_id||'')} onChange={e => !masked && setD('upi_id',e.target.value)} onFocus={() => setMasked(false)} />
            </div>
            <div>
              <label style={lbl}>Registered Name</label>
              <input style={inp()} placeholder="Name linked to UPI" value={details.name||''} onChange={e => setD('name',e.target.value)} />
            </div>
            {/* Inline QR upload */}
            <InlineUpiQr
              currentQr={financial?.upi_qr_url}
              onUpload={(url) => onSave({ upi_qr_url: url })}
            />
          </div>
        )}

        {(method === 'bank_transfer' || method === 'netbanking') && (
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            <div style={{ gridColumn:'1/-1' }}>
              <label style={lbl}>Account Holder Name *</label>
              <input style={inp()} placeholder="Exactly as per bank" value={details.account_name||''} onChange={e => setD('account_name',e.target.value)} />
            </div>
            <div>
              <label style={lbl}>Account Number *</label>
              <input style={inp()} placeholder="XXXXXXXXXXXX" value={masked ? mask(details.account_number) : (details.account_number||'')} onChange={e => !masked && setD('account_number',e.target.value)} onFocus={() => setMasked(false)} />
            </div>
            <div>
              <label style={lbl}>IFSC Code *</label>
              <input style={inp()} placeholder="SBIN0001234" value={details.ifsc||''} onChange={e => setD('ifsc',e.target.value.toUpperCase())} />
            </div>
            <div>
              <label style={lbl}>Bank Name *</label>
              <input style={inp()} placeholder="State Bank of India" value={details.bank_name||''} onChange={e => setD('bank_name',e.target.value)} />
            </div>
            <div>
              <label style={lbl}>Branch (Optional)</label>
              <input style={inp()} placeholder="Branch name" value={details.branch||''} onChange={e => setD('branch',e.target.value)} />
            </div>
          </div>
        )}

        {method === 'paypal' && (
          <div>
            <label style={lbl}>PayPal Email *</label>
            <input style={inp()} type="email" placeholder="you@paypal.com" value={details.email||''} onChange={e => setD('email',e.target.value)} />
          </div>
        )}

        {method === 'cashapp' && (
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            <div>
              <label style={lbl}>Cash App $Cashtag *</label>
              <input style={inp()} placeholder="$yourcashtag" value={details.cashtag||''} onChange={e => setD('cashtag',e.target.value)} />
            </div>
            <div>
              <label style={lbl}>Registered Phone / Email</label>
              <input style={inp()} placeholder="Phone or email on Cash App" value={details.contact||''} onChange={e => setD('contact',e.target.value)} />
            </div>
          </div>
        )}

        {method === 'crypto' && (
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            <div>
              <label style={lbl}>Network / Coin *</label>
              <select style={inp()} value={details.currency||''} onChange={e => setD('currency',e.target.value)}>
                <option value="">— Select —</option>
                {['USDT (TRC20)','USDT (ERC20)','Bitcoin (BTC)','Ethereum (ETH)','BNB (BEP20)','Solana (SOL)','Polygon (MATIC)','Litecoin (LTC)'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={lbl}>Wallet Address *</label>
              <input style={inp()} placeholder="Your wallet address" value={masked ? mask(details.wallet_address) : (details.wallet_address||'')} onChange={e => !masked && setD('wallet_address',e.target.value)} onFocus={() => setMasked(false)} />
            </div>
            <div style={{ background:'#fffbeb', border:'1px solid #fde68a', borderRadius:9, padding:'10px 14px', fontSize:11, color:'#92400e', display:'flex', gap:7 }}>
              <Info size={13} style={{ flexShrink:0, marginTop:1 }}/>
              Crypto payments are irreversible. Triple-check your wallet address before saving.
            </div>
          </div>
        )}
      </div>

      {/* Tax / KYC info */}
      {method && (
        <div style={card({ padding:20 })}>
          <div style={secH}><AlertCircle size={15} color="#6b7280"/> Tax Information <span style={{ fontSize:11, color:'#9ca3af', fontWeight:400 }}>(Optional but recommended)</span></div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            <div>
              <label style={lbl}>PAN Number</label>
              <input style={inp()} placeholder="ABCDE1234F" maxLength={10} value={taxInfo.pan||''} onChange={e => setT('pan',e.target.value.toUpperCase())} />
            </div>
            <div>
              <label style={lbl}>GST Number</label>
              <input style={inp()} placeholder="22AAAAA0000A1Z5" value={taxInfo.gst||''} onChange={e => setT('gst',e.target.value.toUpperCase())} />
            </div>
            <div style={{ gridColumn:'1/-1' }}>
              <label style={lbl}>Business / Legal Name</label>
              <input style={inp()} placeholder="As per tax records" value={taxInfo.business_name||''} onChange={e => setT('business_name',e.target.value)} />
            </div>
          </div>
        </div>
      )}

      {method && (
        <button onClick={save} disabled={saving}
          style={{ padding:'12px 28px', borderRadius:11, border:'none', background:'#1a1a18', color:'#c9a96e', fontSize:14, fontWeight:700, cursor:'pointer', display:'flex', alignItems:'center', gap:8, opacity:saving?0.7:1 }}>
          {saving ? <><RefreshCw size={14} style={{ animation:'spin 1s linear infinite' }}/> Saving…</> : <><CheckCircle size={14}/> Save Payment Details</>}
        </button>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  UPI QR TAB
// ═══════════════════════════════════════════════════════════════════════════
function UpiQrTab({ currentQr, onUpload }) {
  const [file,       setFile]      = useState(null);
  const [preview,    setPreview]   = useState(null);
  const [uploading,  setUploading] = useState(false);

  const handleFile = e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Upload an image file (PNG/JPG)');
    if (f.size > 5*1024*1024)         return toast.error('Max file size is 5 MB');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('upi_qr', file);
      const res = await api.post('/influencer/me/upi-qr', fd, { headers:{ 'Content-Type':'multipart/form-data' } });
      toast.success('UPI QR saved!');
      onUpload(res.data.upi_qr_url);
      setFile(null); setPreview(null);
    } catch (err) { toast.error(err.response?.data?.message || 'Upload failed'); }
    finally { setUploading(false); }
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={card({ padding:20 })}>
        <div style={secH}><QrCode size={15} color="#7c3aed"/> UPI QR Code</div>
        <p style={{ fontSize:13, color:'#6b7280', marginBottom:20, lineHeight:1.7 }}>
          Upload your UPI QR code once. Admin will scan it to send payments directly to your UPI account.
          You can replace it anytime — only the latest QR is active.
        </p>

        <div style={{ display:'flex', gap:24, flexWrap:'wrap', alignItems:'flex-start' }}>
          {/* Current */}
          {currentQr && (
            <div style={{ textAlign:'center' }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#9ca3af', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8 }}>Current QR</div>
              <img src={currentQr} alt="UPI QR" style={{ width:140, height:140, objectFit:'contain', border:'2px solid #e5e7eb', borderRadius:14, background:'#f9fafb', display:'block' }}/>
              <div style={{ marginTop:6, fontSize:11, color:'#15803d', fontWeight:600 }}>✓ Active</div>
            </div>
          )}

          {/* Upload */}
          <div style={{ flex:1, minWidth:200 }}>
            <label htmlFor="qr-upload" style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:10, padding:'28px 16px', border:`2px dashed ${preview?'#7c3aed':'#d1d5db'}`, borderRadius:14, cursor:'pointer', background:preview?'#f5f3ff':'#fafafa', transition:'all .15s' }}>
              {preview
                ? <img src={preview} alt="preview" style={{ width:110, height:110, objectFit:'contain', borderRadius:10 }}/>
                : <>
                    <Upload size={30} color="#d1d5db"/>
                    <span style={{ fontSize:13, color:'#6b7280', textAlign:'center', lineHeight:1.5 }}>
                      Click to upload QR image<br/>
                      <span style={{ fontSize:11, color:'#9ca3af' }}>PNG or JPG, max 5 MB</span>
                    </span>
                  </>
              }
              <input id="qr-upload" type="file" accept="image/*" onChange={handleFile} style={{ display:'none' }}/>
            </label>
            {preview && (
              <div style={{ display:'flex', gap:8, marginTop:10 }}>
                <button onClick={handleUpload} disabled={uploading}
                  style={{ flex:1, padding:'10px 0', borderRadius:10, border:'none', background:'#7c3aed', color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:7, opacity:uploading?0.7:1 }}>
                  {uploading ? <><RefreshCw size={13} style={{ animation:'spin 1s linear infinite' }}/> Uploading…</> : <><Upload size={13}/> Save QR</>}
                </button>
                <button onClick={() => { setFile(null); setPreview(null); }}
                  style={{ padding:'10px 16px', borderRadius:10, border:'1.5px solid #e5e7eb', background:'#fff', fontSize:13, cursor:'pointer', color:'#6b7280' }}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ background:'#f5f3ff', border:'1px solid #ddd6fe', borderRadius:12, padding:'13px 16px', fontSize:12, color:'#5b21b6', display:'flex', gap:8 }}>
        <Info size={14} style={{ flexShrink:0, marginTop:1 }}/>
        Your QR image is stored securely. Only verified admin staff can view it to process payments.
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  WITHDRAWAL REQUEST TAB
// ═══════════════════════════════════════════════════════════════════════════
function WithdrawTab({ financial, available, onSuccess }) {
  const [amount,  setAmount]  = useState('');
  const [notes,   setNotes]   = useState('');
  const [loading, setLoading] = useState(false);

  const methodInfo = METHODS.find(m => m.key === financial?.payment_method);

  const submit = async e => {
    e.preventDefault();
    if (!financial?.payment_method) return toast.error('Set up your payment method in the "Payment Method" tab first');
    const amt = Number(amount);
    if (!amt || amt <= 0)         return toast.error('Enter a valid amount');
    if (amt < 100)                return toast.error('Minimum withdrawal is ₹100');
    if (amt > available)          return toast.error(`Maximum withdrawable: ${fmtINR(available)}`);
    setLoading(true);
    try {
      await api.post('/influencer/me/withdrawal-request', {
        amount: amt,
        payment_method:  financial.payment_method,
        payment_details: financial.payment_details || {},
        notes,
      });
      toast.success('Withdrawal request submitted! Admin will review it shortly.');
      setAmount(''); setNotes('');
      onSuccess();
    } catch (err) { toast.error(err.response?.data?.message || 'Submission failed'); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {/* Balance card */}
      <div style={{ background:'linear-gradient(135deg,#0f172a,#1e3a5f)', borderRadius:16, padding:'24px 24px 20px' }}>
        <div style={{ fontSize:12, color:'rgba(255,255,255,0.5)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:6 }}>Withdrawable Balance</div>
        <div style={{ fontSize:36, fontWeight:900, color:'#c9a96e', lineHeight:1 }}>{fmtINR(available)}</div>
        {methodInfo && (
          <div style={{ marginTop:12, display:'flex', alignItems:'center', gap:8 }}>
            <div style={{ width:28, height:28, borderRadius:7, background:'rgba(255,255,255,0.1)', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <methodInfo.icon size={15} color="#c9a96e"/>
            </div>
            <span style={{ fontSize:13, color:'rgba(255,255,255,0.7)' }}>Payout via <strong style={{ color:'#fff' }}>{methodInfo.label}</strong></span>
          </div>
        )}
      </div>

      {!financial?.payment_method && (
        <div style={{ background:'#fef9c3', border:'1px solid #fde68a', borderRadius:12, padding:'12px 16px', fontSize:13, color:'#92400e', display:'flex', gap:8 }}>
          <AlertCircle size={15} style={{ flexShrink:0, marginTop:1 }}/>
          You need to set up a payment method before requesting a withdrawal. Go to the <strong>Payment Method</strong> tab.
        </div>
      )}

      <div style={card({ padding:20 })}>
        <div style={secH}><Send size={15} color="#c9a96e"/> New Withdrawal Request</div>
        <form onSubmit={submit} style={{ display:'flex', flexDirection:'column', gap:14 }}>
          <div>
            <label style={lbl}>Amount (₹) *</label>
            <input style={inp()} type="number" min="100" step="0.01" max={available} placeholder={`Min ₹100 · Max ${fmtINR(available)}`} value={amount} onChange={e => setAmount(e.target.value)} required/>
            {/* Quick amounts */}
            <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:7 }}>
              {[500, 1000, 2000, 5000, 10000].filter(v => v <= available).map(v => (
                <button key={v} type="button" onClick={() => setAmount(String(v))}
                  style={{ padding:'4px 10px', borderRadius:7, border:'1px solid #e5e7eb', background:'#f9fafb', fontSize:11, cursor:'pointer', color:'#374151', fontWeight:500 }}>
                  {fmtINR(v)}
                </button>
              ))}
              {available >= 100 && (
                <button type="button" onClick={() => setAmount(String(Math.floor(available * 100)/100))}
                  style={{ padding:'4px 10px', borderRadius:7, border:'1px solid #c9a96e', background:'#fff7ed', fontSize:11, cursor:'pointer', color:'#c9a96e', fontWeight:700 }}>
                  Max
                </button>
              )}
            </div>
          </div>
          <div>
            <label style={lbl}>Note for Admin (optional)</label>
            <input style={inp()} placeholder="Any message for the admin…" value={notes} onChange={e => setNotes(e.target.value)} maxLength={200}/>
          </div>
          <button type="submit" disabled={loading || !financial?.payment_method || available < 100}
            style={{ padding:'12px 28px', borderRadius:11, border:'none', background:'#c9a96e', color:'#fff', fontSize:14, fontWeight:700, cursor:'pointer', display:'flex', alignItems:'center', gap:8, opacity:(loading||!financial?.payment_method||available<100)?0.6:1 }}>
            {loading ? <><RefreshCw size={14} style={{ animation:'spin 1s linear infinite' }}/> Submitting…</> : <><Send size={14}/> Submit Request</>}
          </button>
        </form>
      </div>

      <div style={{ background:'#f0f9ff', border:'1px solid #bae6fd', borderRadius:12, padding:'13px 16px', fontSize:12, color:'#0369a1', display:'flex', gap:8 }}>
        <Info size={14} style={{ flexShrink:0, marginTop:1 }}/>
        Requests are reviewed within 1–2 business days. Once approved, funds are transferred within 2–5 business days depending on your payment method.
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  HISTORY TAB
// ═══════════════════════════════════════════════════════════════════════════
function HistoryTab({ requests }) {
  const [filter, setFilter] = useState('all');

  const filtered = filter === 'all' ? requests : requests.filter(r => r.status === filter);

  if (!requests.length) return (
    <div style={{ ...card(), padding:'56px 20px', textAlign:'center' }}>
      <Wallet size={40} color="#e5e7eb" style={{ margin:'0 auto 14px', display:'block' }}/>
      <div style={{ fontSize:15, fontWeight:600, color:'#374151', marginBottom:4 }}>No withdrawal requests yet</div>
      <div style={{ fontSize:13, color:'#9ca3af' }}>Your history will appear here once you submit a request</div>
    </div>
  );

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      {/* Filter pills */}
      <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
        {['all','pending','approved','processing','paid','rejected'].map(s => (
          <button key={s} onClick={() => setFilter(s)}
            style={{ padding:'5px 12px', borderRadius:20, border:'none', fontSize:12, fontWeight:600, cursor:'pointer', background:filter===s?'#1a1a18':'#f3f4f6', color:filter===s?'#c9a96e':'#6b7280', transition:'all .15s' }}>
            {s.charAt(0).toUpperCase()+s.slice(1)}
            {s !== 'all' && <span style={{ marginLeft:5, fontSize:10, opacity:0.7 }}>({requests.filter(r=>r.status===s).length})</span>}
          </button>
        ))}
      </div>

      {filtered.length === 0 && (
        <div style={{ padding:'32px 20px', textAlign:'center', color:'#9ca3af', fontSize:13 }}>No requests with status "{filter}"</div>
      )}

      {filtered.map(r => {
        const mi = METHODS.find(m => m.key === r.payment_method);
        const paid_details = r.payment_details || {};
        return (
          <div key={r.id} style={{ background:'#fff', border:'1px solid #f3f4f6', borderRadius:14, overflow:'hidden' }}>
            <div style={{ padding:'14px 18px', display:'flex', alignItems:'flex-start', gap:12 }}>
              <div style={{ width:40, height:40, borderRadius:11, background:mi?.bg||'#f3f4f6', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                {mi ? <mi.icon size={18} color={mi.color}/> : <Wallet size={18} color="#6b7280"/>}
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:4 }}>
                  <span style={{ fontSize:16, fontWeight:800, color:'#111827' }}>{fmtINR(r.amount)}</span>
                  <Badge status={r.status}/>
                </div>
                <div style={{ fontSize:12, color:'#9ca3af', marginBottom: (r.notes||r.admin_note||r.transaction_ref)?6:0 }}>
                  {mi?.label || r.payment_method} · Requested {fmtDate(r.created_at)}
                  {paid_details.upi_id         && <> · {paid_details.upi_id}</>}
                  {paid_details.account_number && <> · A/C ••••{paid_details.account_number.slice(-4)}</>}
                </div>
                {r.notes && <div style={{ fontSize:12, color:'#6b7280', marginBottom:4 }}>Your note: {r.notes}</div>}
                {r.admin_note && (
                  <div style={{ fontSize:12, color:'#374151', background:'#f9fafb', border:'1px solid #e5e7eb', borderRadius:7, padding:'6px 10px', marginBottom:4 }}>
                    Admin note: {r.admin_note}
                  </div>
                )}
                {r.transaction_ref && (
                  <div style={{ fontSize:11, color:'#15803d', fontFamily:'monospace', fontWeight:600 }}>TXN: {r.transaction_ref}</div>
                )}
              </div>
              <div style={{ fontSize:11, color:'#9ca3af', flexShrink:0, textAlign:'right' }}>
                {fmtDate(r.created_at)}
                {r.updated_at && r.updated_at !== r.created_at && (
                  <div style={{ marginTop:3 }}>Updated: {fmtDate(r.updated_at)}</div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════════════════════
export default function InfluencerFinancials() {
  const [financial,  setFinancial]  = useState(null);
  const [requests,   setRequests]   = useState([]);
  const [dashboard,  setDashboard]  = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [activeTab,  setActiveTab]  = useState('overview');

  const TABS = [
    { key:'overview', label:'Overview'       },
    { key:'payment',  label:'Payment Method' },
    { key:'upi-qr',   label:'UPI QR Code'    },
    { key:'withdraw', label:'Withdraw'        },
    { key:'history',  label:'History'         },
  ];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [finRes, reqRes, dashRes] = await Promise.allSettled([
        api.get('/influencer/me/financial'),
        api.get('/influencer/me/withdrawal-requests'),
        api.get('/influencer/me/dashboard?range=90d'),
      ]);
      if (finRes.status  === 'fulfilled') {
        console.log('Financial API Response:', finRes.value.data);
        setFinancial(finRes.value.data);
      }
      if (reqRes.status  === 'fulfilled') setRequests(reqRes.value.data.requests || []);
      if (dashRes.status === 'fulfilled') {
        console.log('Dashboard (Financials) API Response:', dashRes.value.data);
        setDashboard(dashRes.value.data);
      }
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const earned      = Number(dashboard?.approved_commission || 0);
  const paidOut     = Number(dashboard?.total_paid_out || 0);
  const pendingWithdrawals = Number(dashboard?.pending_withdrawal || 0);
  const available   = Number(dashboard?.available_balance || 0);
  const withdrawable = Math.max(0, available - pendingWithdrawals);

  console.log('Financials Calculations:', {
    earned,
    paidOut,
    pendingWithdrawals,
    available,
    withdrawable,
    dashboard
  });

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      {/* Header */}
      <div>
        <h2 style={{ fontSize:18, fontWeight:800, color:'#111827', margin:0 }}>Financials & Withdrawals</h2>
        <p style={{ fontSize:13, color:'#9ca3af', margin:'4px 0 0' }}>Manage earnings, payment details, QR code and withdrawal requests</p>
      </div>

      {/* Summary cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))', gap:12 }}>
        {[
          { label:'Approved Commission', value:fmtINR(earned),              sub:'Total earnings',       color:'#1a1a18', bg:'#f9fafb',  br:'#e5e7eb' },
          { label:'Available Balance',   value:fmtINR(available),          sub:'Ready to withdraw',    color:'#15803d', bg:'#f0fdf4',  br:'#86efac' },
          { label:'Pending Withdrawal',  value:fmtINR(pendingWithdrawals), sub:'In review',            color:'#854d0e', bg:'#fffbf5',  br:'#fde68a' },
          { label:'Total Paid Out',      value:fmtINR(paidOut),            sub:'All time withdrawals', color:'#1d4ed8', bg:'#eff6ff',  br:'#bfdbfe' },
        ].map(c => (
          <div key={c.label} style={{ background:c.bg, border:`1px solid ${c.br}`, borderRadius:14, padding:'16px 18px' }}>
            <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:c.color, marginBottom:5, opacity:0.8 }}>{c.label}</div>
            <div style={{ fontSize:22, fontWeight:800, color:c.color, lineHeight:1 }}>{loading ? '—' : c.value}</div>
            <div style={{ fontSize:11, color:c.color, opacity:0.6, marginTop:4 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display:'flex', gap:4, background:'#fff', border:'1px solid #f3f4f6', borderRadius:12, padding:5, overflowX:'auto', WebkitOverflowScrolling:'touch' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            style={{ flex:'1 0 auto', padding:'9px 14px', borderRadius:9, border:'none', fontSize:12, fontWeight:600, whiteSpace:'nowrap', cursor:'pointer', transition:'all .15s', background:activeTab===t.key?'#1a1a18':'transparent', color:activeTab===t.key?'#c9a96e':'#6b7280', minHeight:38 }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <div style={{ padding:'56px 20px', textAlign:'center', color:'#9ca3af' }}>
          <RefreshCw size={24} style={{ margin:'0 auto 12px', display:'block', animation:'spin 1s linear infinite' }}/>
          Loading financial data…
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <OverviewTab
              financial={financial}
              earned={earned}
              available={withdrawable}
              pendingReqs={pendingWithdrawals}
              paidOut={paidOut}
              requests={requests}
              onRequestWithdraw={() => setActiveTab('withdraw')}
            />
          )}
          {activeTab === 'payment' && (
            <PaymentMethodTab
              financial={financial}
              onSave={updated => setFinancial(f => ({ ...f, ...updated }))}
            />
          )}
          {activeTab === 'upi-qr' && (
            <UpiQrTab
              currentQr={financial?.upi_qr_url}
              onUpload={url => setFinancial(f => ({ ...f, upi_qr_url: url }))}
            />
          )}
          {activeTab === 'withdraw' && (
            <WithdrawTab
              financial={financial}
              available={withdrawable}
              onSuccess={load}
            />
          )}
          {activeTab === 'history' && (
            <HistoryTab requests={requests}/>
          )}
        </>
      )}

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

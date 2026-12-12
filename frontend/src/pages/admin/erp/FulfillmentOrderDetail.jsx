/**
 * NOREN Fulfillment Order Detail
 * Full order data viewer: items, address, payment, stage timeline,
 * barcode/QR, activity log, COD collection, payment plan, mark-paid.
 */
import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../../utils/api';
import {
  ArrowLeft, RefreshCw, Package, Truck, CheckCircle, Clock,
  Banknote, CreditCard, FileText, ScanLine, QrCode, Send,
  Save, X, Calendar, MapPin, Phone, Mail, User, StickyNote,
  AlertTriangle, TrendingUp, CircleDollarSign,
} from 'lucide-react';
import toast from 'react-hot-toast';

const Rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STAGES = ['pending','packed','dispatched','shipped','out_for_delivery','delivered','returned','cancelled'];
const STAGE_COLORS = {
  pending:           '#f59e0b',
  packed:            '#a78bfa',
  dispatched:        '#38bdf8',
  shipped:           '#6366f1',
  out_for_delivery:  '#8b5cf6',
  delivered:         '#22c55e',
  returned:          '#f97316',
  cancelled:         '#ef4444',
};

export default function FulfillmentOrderDetail() {
  const { orderId } = useParams();
  const navigate   = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  // stage form
  const [stage, setStage]       = useState('packed');
  const [courier, setCourier]   = useState('');
  const [trackId, setTrackId]  = useState('');
  const [stageNote, setStageNote] = useState('');
  const [savingStage, setSavingStage] = useState(false);

  // COD form
  const [codAmount, setCodAmount]   = useState('');
  const [codMode, setCodMode]       = useState('cash');
  const [savingCod, setSavingCod]   = useState(false);

  // Mark paid form
  const [mpMethod, setMpMethod]   = useState('upi');
  const [mpAmount, setMpAmount]   = useState('');
  const [mpRef, setMpRef]         = useState('');
  const [mpStatus, setMpStatus]   = useState('confirmed');
  const [savingMp, setSavingMp]   = useState(false);

  // Payment plan form
  const [instalCount, setInstalCount] = useState(2);
  const [showPlanBuilder, setShowPlanBuilder] = useState(false);
  const [planDraft, setPlanDraft]   = useState([]);
  const [savingPlan, setSavingPlan] = useState(false);

  // Note form
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/fulfillment/orders/${orderId}`);
      setData(res.data);
      setCodAmount(res.data.cod ? String(res.data.cod.amount_expected) : String(res.data.order?.total || ''));
      setMpAmount(String(res.data.order?.total || ''));
      const plan = res.data.payment_plan || [];
      if (plan.length) setInstalCount(plan.length);
    } catch {
      toast.error('Failed to load order');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => { load(); }, [load]);

  // ── actions ──────────────────────────────────────────────────────────────
  const advanceStage = async (e) => {
    e.preventDefault();
    setSavingStage(true);
    try {
      await api.post(`/fulfillment/orders/${orderId}/stage`, {
        stage, notes: stageNote || undefined,
        courier: courier || undefined, tracking_id: trackId || undefined,
      });
      toast.success(`Moved to ${stage}`);
      setStageNote(''); setCourier(''); setTrackId('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSavingStage(false); }
  };

  const collectCOD = async (e) => {
    e.preventDefault();
    setSavingCod(true);
    try {
      const res = await api.post(`/fulfillment/cod/${orderId}/collect`, {
        amount_collected: Number(codAmount), collection_mode: codMode,
      });
      toast.success(`Collected ${Rs(res.data.amount_collected)} · Receipt ${res.data.receipt_number}`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSavingCod(false); }
  };

  const confirmCOD = async () => {
    try {
      await api.post(`/fulfillment/cod/${orderId}/confirm`, {});
      toast.success('COD confirmed — order marked paid');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    }
  };

  const markPaid = async (e) => {
    e.preventDefault();
    setSavingMp(true);
    try {
      await api.post(`/fulfillment/orders/${orderId}/mark-paid`, {
        payment_method: mpMethod, amount: Number(mpAmount),
        reference: mpRef || undefined, status: mpStatus,
      });
      toast.success(mpStatus === 'confirmed' ? 'Payment marked as paid' : 'Submitted for review');
      setMpRef(''); load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSavingMp(false); }
  };

  const buildPlanDraft = (count) => {
    const total = Number(data?.order?.total || 0);
    const per   = (total / count);
    const draft = [];
    for (let i = 0; i < count; i++) {
      const d = new Date(); d.setDate(d.getDate() + 15 * (i + 1));
      draft.push({
        instalment_no: i + 1,
        amount_due: i === count - 1
          ? Number((total - per * (count - 1)).toFixed(2))
          : Number(per.toFixed(2)),
        due_date: d.toISOString().slice(0, 10),
        notes: '',
      });
    }
    setPlanDraft(draft);
  };

  const savePlan = async () => {
    setSavingPlan(true);
    try {
      await api.post(`/fulfillment/orders/${orderId}/payment-plan`, { instalments: planDraft });
      toast.success('Payment plan saved');
      setShowPlanBuilder(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSavingPlan(false); }
  };

  const payInstalment = async (instNo, amtDue) => {
    const ref = prompt('Payment reference (UPI txn / cheque no):', '');
    if (ref === null) return;
    try {
      await api.patch(`/fulfillment/orders/${orderId}/payment-plan/${instNo}`, {
        amount_paid: amtDue, payment_ref: ref || undefined,
      });
      toast.success(`Instalment ${instNo} recorded`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    }
  };

  const addNote = async (e) => {
    e.preventDefault();
    setSavingNote(true);
    try {
      await api.post(`/fulfillment/orders/${orderId}/notes`, { notes: note });
      toast.success('Note added');
      setNote(''); load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSavingNote(false); }
  };

  if (loading) return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[...Array(5)].map((_, i) => <div key={i} className="skeleton" style={{ height: 110, borderRadius: 14 }} />)}
    </div>
  );

  if (!data || !data.order) return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 48 }}>
      <AlertTriangle size={36} color="#ef4444" />
      <p style={{ fontSize: 15, color: '#fca5a5', margin: 0 }}>Failed to load order details.</p>
      <button onClick={load} style={{ padding: '8px 20px', background: 'rgba(255,255,255,0.07)', border: 'none', borderRadius: 8, color: '#94a3b8', cursor: 'pointer', fontSize: 13 }}>
        Retry
      </button>
    </div>
  );

  const o    = data.order;
  const sum = data.summary;
  const isCOD = o.payment_method === 'cod';

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <button onClick={() => navigate(-1)} style={iconBtn('#64748b')}><ArrowLeft size={16} /></button>
        <div style={{ flex: 1 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#f1f5f9', margin: 0, fontFamily: 'monospace' }}>{o.order_id}</h2>
          <p style={{ fontSize: 12, color: '#64748b', margin: '3px 0 0' }}>
            {new Date(o.created_at).toLocaleString('en-IN')} · {sum.total_items} items · {sum.total_weight_g}g
          </p>
        </div>
        <Badge label={o.status} color="#38bdf8" />
        <Badge label={o.payment_method.toUpperCase()} color="#c9a96e" />
        <Badge label={o.payment_status} color={o.payment_status === 'paid' ? '#22c55e' : o.payment_status === 'partial' ? '#38bdf8' : '#f59e0b'} />
        {o.placed_by_ai && <Badge label="🤖 AI" color="#22c55e" />}
        <button onClick={load} style={iconBtn('#475569')}><RefreshCw size={15} /></button>
      </div>

      {/* Top row: customer + barcode/QR */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
        {/* Customer card */}
        <div style={card()}>
          <h3 style={cardTitle}><User size={15} color="#c9a96e" /> Customer</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            <InfoRow icon={MapPin} label="Ship To"  value={`${o.full_name}\n${o.address}${o.landmark ? ', ' + o.landmark : ''}\n${o.city}, ${o.state} ${o.pincode}`} />
            <InfoRow icon={Phone}    label="Mobile"  value={o.mobile} />
            <InfoRow icon={Mail}     label="Email"   value={o.email || '—'} />
            <InfoRow icon={User}     label="Account" value={data.order.customer_name || 'Guest'} />
          </div>
        </div>

        {/* Barcode + QR card */}
        <div style={card()}>
          <h3 style={cardTitle}><ScanLine size={15} color="#c9a96e" /> Barcode & QR</h3>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            {data.barcode && (
              <div style={{ textAlign: 'center', background: '#fff', padding: 8, borderRadius: 8 }}>
                <img src={data.barcode} alt="Barcode" style={{ height: 56, display: 'block' }} />
                <div style={{ fontSize: 9, color: '#334155', fontFamily: 'monospace' }}>{o.order_id}</div>
              </div>
            )}
            {data.qr && (
              <div style={{ textAlign: 'center' }}>
                <img src={data.qr} alt="QR" style={{ height: 80, borderRadius: 8 }} />
                <div style={{ fontSize: 10, color: '#475569', marginTop: 3 }}>Invoice QR</div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <a href={`${import.meta.env.VITE_API_URL || '/api'}/fulfillment/orders/${orderId}/barcode?type=code128`} target="_blank" rel="noreferrer" style={{ ...btnSm(), textDecoration: 'none' }}>
              <ScanLine size={12} /> Barcode
            </a>
            <a href={`${import.meta.env.VITE_API_URL || '/api'}/fulfillment/orders/${orderId}/barcode?type=qr`} target="_blank" rel="noreferrer" style={{ ...btnSm(), textDecoration: 'none' }}>
              <QrCode size={12} /> QR
            </a>
          </div>
        </div>
      </div>

      {/* Items table */}
      <div style={card()}>
        <h3 style={cardTitle}><Package size={15} color="#c9a96e" /> Items ({data.items.length})</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                {['Product','SKU','Size','Qty','Unit','Line Total'].map(h => <th key={h} style={th()}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.items.map((it, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  <td style={td()}>{it.title || `Product #${it.product_id}`}</td>
                  <td style={td()}><span style={{ fontFamily: 'monospace', fontSize: 11, color: '#475569' }}>{it.sku || '—'}</span></td>
                  <td style={td()}>{it.size || '—'}</td>
                  <td style={td()}>{it.quantity}</td>
                  <td style={td()}>{Rs(it.unit_price || it.price)}</td>
                  <td style={td()}><span style={{ color: '#c9a96e', fontWeight: 600 }}>{Rs(it.line_total || it.total)}</span></td>
                </tr>
              ))}
              <tr>
                <td colSpan={5} style={{ ...td(), textAlign: 'right', color: '#94a3b8', fontWeight: 600 }}>Subtotal</td>
                <td style={td()}><b style={{ color: '#f1f5f9' }}>{Rs(o.subtotal)}</b></td>
              </tr>
              {Number(o.discount_amount) > 0 && (
                <tr>
                  <td colSpan={5} style={{ ...td(), textAlign: 'right', color: '#94a3b8' }}>Discount {o.coupon_code ? `(${o.coupon_code})` : ''}</td>
                  <td style={td()}><span style={{ color: '#22c55e' }}>−{Rs(o.discount_amount)}</span></td>
                </tr>
              )}
              {Number(o.delivery_charge) > 0 && (
                <tr>
                  <td colSpan={5} style={{ ...td(), textAlign: 'right', color: '#94a3b8' }}>Delivery</td>
                  <td style={td()}>{Rs(o.delivery_charge)}</td>
                </tr>
              )}
              <tr>
                <td colSpan={5} style={{ ...td(), textAlign: 'right', color: '#f1f5f9', fontWeight: 800 }}>Total</td>
                <td style={td()}><span style={{ color: '#c9a96e', fontWeight: 800, fontSize: 15 }}>{Rs(o.total)}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Middle row: stage timeline + advance form */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Timeline */}
        <div style={card()}>
          <h3 style={cardTitle}><Truck size={15} color="#38bdf8" /> Fulfillment Timeline</h3>
          {data.stages.length === 0 ? (
            <div style={{ color: '#475569', fontSize: 13 }}>No stages recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {data.stages.map((s, i) => (
                <div key={i} style={{ display: 'flex', gap: 12 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ width: 12, height: 12, borderRadius: 99, background: STAGE_COLORS[s.stage] || '#475569', flexShrink: 0 }} />
                    {i < data.stages.length - 1 && <div style={{ width: 2, flex: 1, background: 'rgba(255,255,255,0.08)', minHeight: 24 }} />}
                  </div>
                  <div style={{ paddingBottom: 16 }}>
                    <div style={{ fontSize: 13, color: '#f1f5f9', fontWeight: 600, textTransform: 'capitalize' }}>{s.stage.replace(/_/g, ' ')}</div>
                    <div style={{ fontSize: 11, color: '#475569' }}>
                      {new Date(s.stage_at).toLocaleString('en-IN')}
                      {s.actor_name ? ` · by ${s.actor_name}` : ''}
                    </div>
                    {s.courier && <div style={{ fontSize: 11, color: '#38bdf8', marginTop: 2 }}>Courier: {s.courier} {s.tracking_id ? `· ${s.tracking_id}` : ''}</div>}
                    {s.notes && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{s.notes}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Advance stage form */}
        <div style={card()}>
          <h3 style={cardTitle}><TrendingUp size={15} color="#c9a96e" /> Advance Stage</h3>
          <form onSubmit={advanceStage} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <select value={stage} onChange={e => setStage(e.target.value)} style={inputStyle}>
              {STAGES.filter(s => s !== 'pending').map(s => <option key={s} value={s}>{s.replace(/_/g,' ')}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input  value={courier}  onChange={e => setCourier(e.target.value)}  placeholder="Courier (e.g. Delhivery)" style={inputStyle} />
              <input  value={trackId}  onChange={e => setTrackId(e.target.value)}  placeholder="Tracking ID" style={inputStyle} />
            </div>
            <textarea value={stageNote} onChange={e => setStageNote(e.target.value)} placeholder="Stage notes (optional)" rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
            <button type="submit" disabled={savingStage} style={{ ...btnPrimary(), opacity: savingStage ? 0.6 : 1 }}>
              <Send size={13} /> {savingStage ? 'Saving…' : `Move to ${stage.replace(/_/g,' ')}`}
            </button>
          </form>
        </div>
      </div>

      {/* COD section (only for COD orders) */}
      {isCOD && (
        <div style={card('rgba(245,158,11,0.06)')}>
          <h3 style={cardTitle}><Banknote size={15} color="#f59e0b" /> COD Collection</h3>
          {data.cod ? (
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, flex: 1 }}>
                <StatBox label="Expected"    value={Rs(data.cod.amount_expected)} color="#f1f5f9" />
                <StatBox label="Collected"   value={Rs(data.cod.amount_collected)} color="#22c55e" />
                <StatBox label="Shortfall"   value={Rs(data.cod.shortfall)} color={Number(data.cod.shortfall) > 0 ? '#ef4444' : '#22c55e'} />
                <StatBox label="Receipt"     value={data.cod.receipt_number || '—'} color="#c9a96e" small />
                <StatBox label="Mode"        value={String(data.cod.collection_mode || '—').toUpperCase()} color="#94a3b8" small />
                <StatBox label="Confirmed"   value={data.cod.is_confirmed ? 'YES' : 'NO'} color={data.cod.is_confirmed ? '#22c55e' : '#f59e0b'} small />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 220 }}>
                <form onSubmit={collectCOD} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input  value={codAmount} onChange={e => setCodAmount(e.target.value)} placeholder="Amount" style={inputStyle} />
                    <select value={codMode} onChange={e => setCodMode(e.target.value)} style={inputStyle}>
                      {['cash','upi','card','cheque','other'].map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <button type="submit" disabled={savingCod} style={{ ...btnPrimary('#f59e0b', '#0f172a'), opacity: savingCod ? 0.6 : 1 }}>
                    <Banknote size={13} /> {savingCod ? 'Recording…' : 'Record Collection'}
                  </button>
                </form>
                {!data.cod.is_confirmed && Number(data.cod.amount_collected) > 0 && (
                  <button onClick={confirmCOD} style={{ ...btnSm('#22c55e', '#0f172a'), width: '100%' }}>
                    <CheckCircle size={12} /> Confirm & Mark Paid
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#475569' }}>
              No collection record yet — it is created automatically when the order is dispatched.
            </div>
          )}
        </div>
      )}

      {/* Payment: mark paid + payment plan */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Mark paid */}
        <div style={card()}>
          <h3 style={cardTitle}><CircleDollarSign size={15} color="#22c55e" /> Mark Payment</h3>
          <form onSubmit={markPaid} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select value={mpMethod} onChange={e => setMpMethod(e.target.value)} style={inputStyle}>
                {['cash','upi','card','bank_transfer','cheque','cod','other'].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <select value={mpStatus} onChange={e => setMpStatus(e.target.value)} style={inputStyle}>
                <option value="confirmed">Confirmed (mark paid)</option>
                <option value="pending_review">Pending review</option>
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input value={mpAmount} onChange={e => setMpAmount(e.target.value)} placeholder="Amount" style={inputStyle} />
              <input value={mpRef}     onChange={e => setMpRef(e.target.value)} placeholder="Reference / Txn ID" style={inputStyle} />
            </div>
            <button type="submit" disabled={savingMp} style={{ ...btnPrimary('#22c55e', '#0f172a'), opacity: savingMp ? 0.6 : 1 }}>
              <CheckCircle size={13} /> {savingMp ? 'Saving…' : 'Mark Payment'}
            </button>
          </form>
          {data.confirmations.length > 0 && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Recent confirmations</div>
              {data.confirmations.slice(0, 3).map(c => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 7, fontSize: 12 }}>
                  <span style={{ color: '#94a3b8', textTransform: 'capitalize' }}>{c.payment_method} · {c.status}</span>
                  <span style={{ color: '#c9a96e', fontWeight: 600 }}>{Rs(c.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Payment plan */}
        <div style={card()}>
          <h3 style={cardTitle}><Calendar size={15} color="#6366f1" /> Payment Plan</h3>
          {data.payment_plan.length === 0 ? (
            <div style={{ fontSize: 13, color: '#475569' }}>
              No instalment plan.{' '}
              <button onClick={() => { buildPlanDraft(instalCount); setShowPlanBuilder(true); }}
                style={{ background: 'none', border: 'none', color: '#c9a96e', cursor: 'pointer', textDecoration: 'underline', fontSize: 13, padding: 0 }}>
                Create one
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {data.payment_plan.map(p => (
                <div key={p.instalment_no} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                  <div>
                    <div style={{ fontSize: 12, color: '#f1f5f9', fontWeight: 600 }}>
                      #{p.instalment_no} · {Rs(p.amount_due)}
                    </div>
                    <div style={{ fontSize: 10, color: p.status === 'overdue' ? '#ef4444' : '#475569' }}>
                      Due {new Date(p.due_date).toLocaleDateString('en-IN')} · {p.status}
                    </div>
                  </div>
                  {p.status !== 'paid' && p.status !== 'waived' && (
                    <button onClick={() => payInstalment(p.instalment_no, Number(p.amount_due) - Number(p.amount_paid))} style={btnSm()}>
                      <Banknote size={11} /> Record
                    </button>
                  )}
                  {p.status === 'paid' && <CheckCircle size={16} color="#22c55e" />}
                </div>
              ))}
            </div>
          )}

          {/* Plan builder */}
          {showPlanBuilder && (
            <div style={{ marginTop: 12, padding: 12, background: 'rgba(99,102,241,0.08)', borderRadius: 10, border: '1px solid rgba(99,102,241,0.2)' }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'center' }}>
                <select value={instalCount} onChange={e => { const c = Number(e.target.value); setInstalCount(c); buildPlanDraft(c); }} style={inputStyle}>
                  {[2,3,4,5,6].map(n => <option key={n} value={n}>{n} instalments</option>)}
                </select>
              </div>
              {planDraft.map((p, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '30px 1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <div style={{ fontSize: 12, color: '#475569', display: 'flex', alignItems: 'center' }}>#{p.instalment_no}</div>
                  <input type="number" value={p.amount_due}
                    onChange={e => setPlanDraft(d => d.map((x, j) => j === i ? { ...x, amount_due: Number(e.target.value) } : x))}
                    style={inputStyle} placeholder="Amount" />
                  <input type="date" value={p.due_date}
                    onChange={e => setPlanDraft(d => d.map((x, j) => j === i ? { ...x, due_date: e.target.value } : x))}
                    style={inputStyle} />
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button onClick={savePlan} disabled={savingPlan} style={{ ...btnPrimary('#6366f1', '#fff'), opacity: savingPlan ? 0.6 : 1 }}>
                  <Save size={12} /> {savingPlan ? 'Saving…' : 'Save Plan'}
                </button>
                <button onClick={() => setShowPlanBuilder(false)} style={btnSm('#475569')}>
                  <X size={12} /> Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Activity log + note form */}
      <div style={card()}>
        <h3 style={cardTitle}><StickyNote size={15} color="#a78bfa" /> Activity & Notes</h3>
        <form onSubmit={addNote} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Add an internal note…" style={{ ...inputStyle, flex: 1 }} />
          <button type="submit" disabled={savingNote} style={{ ...btnPrimary('#a78bfa', '#0f172a'), opacity: savingNote ? 0.6 : 1 }}>
            <FileText size={13} /> Add
          </button>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, maxHeight: 300, overflowY: 'auto' }}>
          {data.activity.length === 0 ? (
            <div style={{ color: '#475569', fontSize: 13 }}>No activity recorded.</div>
          ) : data.activity.slice().reverse().map((a, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
              <div style={{ fontSize: 10, color: '#475569', minWidth: 110, fontFamily: 'monospace' }}>
                {new Date(a.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </div>
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#c9a96e', textTransform: 'uppercase' }}>{a.event.replace(/_/g, ' ')}</span>
                {a.notes && <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 8 }}>{a.notes}</span>}
                <div style={{ fontSize: 10, color: '#475569', marginTop: 2 }}>{a.actor_name || 'system'}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── shared styles ────────────────────────────────────────────────────────────
const card = (bg) => ({ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '18px 20px', ...(bg ? { background: `linear-gradient(${bg}, #1e293b)` } : {}) });
const cardTitle = { fontSize: 13, fontWeight: 700, color: '#f1f5f9', margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 7 };
const inputStyle = { padding: '8px 12px', background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, color: '#f1f5f9', fontSize: 13, outline: 'none', boxSizing: 'border-box', width: '100%' };
const btnPrimary = (bg = '#c9a96e', color = '#0f172a') => ({ padding: '9px 16px', background: bg, border: 'none', borderRadius: 8, color, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 });
const btnSm = (bg = 'rgba(201,169,110,0.12)', color = '#c9a96e') => ({ padding: '6px 12px', background: bg, border: 'none', borderRadius: 7, color, fontSize: 11, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 });
const iconBtn = (color) => ({ padding: '8px 10px', background: 'rgba(255,255,255,0.07)', border: 'none', borderRadius: 8, color, cursor: 'pointer', display: 'flex', alignItems: 'center' });
const th = () => ({ padding: '9px 12px', textAlign: 'left', fontSize: 11, color: '#475569', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' });
const td = () => ({ padding: '9px 12px' });

function Badge({ label, color }) {
  return (
    <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700, background: `${color}22`, color, textTransform: 'capitalize' }}>
      {label}
    </span>
  );
}

function InfoRow({ icon: Icon, label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
        <Icon size={11} /> {label}
      </div>
      <div style={{ fontSize: 13, color: '#f1f5f9', whiteSpace: 'pre-line' }}>{value}</div>
    </div>
  );
}

function StatBox({ label, value, color, small }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 8, padding: '9px 12px' }}>
      <div style={{ fontSize: 9, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <div style={{ fontSize: small ? 12 : 15, fontWeight: 700, color, marginTop: 3 }}>{value}</div>
    </div>
  );
}

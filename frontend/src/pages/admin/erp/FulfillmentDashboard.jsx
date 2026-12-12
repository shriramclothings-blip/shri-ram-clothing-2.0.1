/**
 * NOREN Fulfillment Dashboard
 * Full KPI view: orders, revenue, COD, pipeline, overdue, daily flow chart,
 * top products, pending payment reviews.
 */
import { useState, useEffect, useCallback } from 'react';
import api from '../../../utils/api';
import {
  Package, TrendingUp, Truck, DollarSign, AlertTriangle,
  CheckCircle, Clock, RefreshCw, BarChart3, Eye,
  ShoppingBag, Banknote, CreditCard, ArrowUpRight,
  Calendar, Filter, Users, XCircle, RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';

const Rs = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const pct = (n) => Number(n || 0).toFixed(1) + '%';

const PERIODS = [
  { label: '7 days',  value: '7'  },
  { label: '30 days', value: '30' },
  { label: '90 days', value: '90' },
];

// ── tiny card component ──────────────────────────────────────────────────────
function KpiCard({ icon: Icon, label, value, sub, color = '#c9a96e', accent }) {
  return (
    <div style={{
      background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)',
      borderRadius: 14, padding: '18px 20px',
      display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{
          width: 38, height: 38, borderRadius: 10,
          background: `${color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={18} color={color} />
        </div>
        {accent && (
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 20,
            background: accent.bg, color: accent.text,
          }}>{accent.label}</span>
        )}
      </div>
      <div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#f1f5f9', lineHeight: 1.1 }}>{value}</div>
        <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{label}</div>
        {sub && <div style={{ fontSize: 11, color: color, marginTop: 3 }}>{sub}</div>}
      </div>
    </div>
  );
}

// ── pipeline stage bar ───────────────────────────────────────────────────────
function PipelineBar({ label, count, total, color }) {
  const pctW = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 12, color: '#94a3b8' }}>{label}</span>
        <span style={{ fontSize: 12, color: '#f1f5f9', fontWeight: 600 }}>{count} <span style={{ color: '#475569' }}>({pctW}%)</span></span>
      </div>
      <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 99 }}>
        <div style={{ height: '100%', width: `${pctW}%`, background: color, borderRadius: 99, transition: 'width 0.5s ease' }} />
      </div>
    </div>
  );
}

// ── daily flow sparkline (pure CSS bars) ─────────────────────────────────────
function SparkBars({ data }) {
  if (!data?.length) return <div style={{ color: '#475569', fontSize: 12 }}>No data</div>;
  const maxV = Math.max(...data.map(d => Number(d.order_count)));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 60 }}>
      {data.map((d, i) => {
        const h = maxV > 0 ? Math.max(4, Math.round((Number(d.order_count) / maxV) * 56)) : 4;
        return (
          <div key={i} title={`${d.day}: ${d.order_count} orders`}
            style={{
              flex: 1, maxWidth: 20, height: h, borderRadius: 3,
              background: 'linear-gradient(to top, #c9a96e, #f0c678)',
              cursor: 'default', transition: 'opacity 0.2s',
            }}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.7'}
            onMouseLeave={e => e.currentTarget.style.opacity = '1'}
          />
        );
      })}
    </div>
  );
}

export default function FulfillmentDashboard({ onNavigate }) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [period,  setPeriod]  = useState('30');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/fulfillment/dashboard?period=${period}`);
      setData(res.data);
    } catch (err) {
      toast.error('Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { load(); }, [load]);

  if (loading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 24 }}>
      {[...Array(4)].map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 90, borderRadius: 14 }} />
      ))}
    </div>
  );

  if (!data || !data.kpi) return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 48, color: '#475569' }}>
      <AlertTriangle size={36} color="#ef4444" />
      <p style={{ fontSize: 15, color: '#fca5a5', margin: 0 }}>Failed to load dashboard data.</p>
      <button onClick={load} style={{ padding: '8px 20px', background: 'rgba(255,255,255,0.07)', border: 'none', borderRadius: 8, color: '#94a3b8', cursor: 'pointer', fontSize: 13 }}>
        Retry
      </button>
    </div>
  );

  const kpi = data.kpi;
  const charts = data.charts;
  const pipeTotal = kpi.pipeline ? Object.values(kpi.pipeline).reduce((s, v) => s + v, 0) : 0;

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: '#f1f5f9', margin: 0 }}>Fulfillment Dashboard</h2>
          <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0 0' }}>
            {data?.generated_at} · {data?.period_days} day window
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {PERIODS.map(p => (
            <button key={p.value} onClick={() => setPeriod(p.value)}
              style={{
                padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12,
                background: period === p.value ? '#c9a96e' : 'rgba(255,255,255,0.07)',
                color: period === p.value ? '#0f172a' : '#94a3b8', fontWeight: 600,
              }}>{p.label}</button>
          ))}
          <button onClick={load} style={{ padding: '6px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.07)', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Orders KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
        <KpiCard icon={ShoppingBag} label="Total Orders"    value={kpi.orders.total}    color="#c9a96e" sub={`${kpi.orders.today} today`} />
        <KpiCard icon={CheckCircle} label="Delivered"       value={kpi.orders.delivered} color="#22c55e" sub={`${pct(kpi.orders.fulfillment_rate_pct)} rate`} />
        <KpiCard icon={Clock}       label="Pending"         value={kpi.orders.pending}   color="#f59e0b" />
        <KpiCard icon={RotateCcw}   label="Returned"        value={kpi.orders.returned}  color="#f97316" />
        <KpiCard icon={XCircle}     label="Cancelled"       value={kpi.orders.cancelled} color="#ef4444" />
        <KpiCard icon={TrendingUp}  label="Fulfilment Rate" value={pct(kpi.orders.fulfillment_rate_pct)} color="#6366f1" />
      </div>

      {/* Revenue Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
        <KpiCard icon={DollarSign}  label="Gross Revenue"       value={Rs(kpi.revenue.gross)}     color="#c9a96e" sub={`AOV ${Rs(kpi.revenue.avg_order_value)}`} />
        <KpiCard icon={CheckCircle} label="Collected Revenue"   value={Rs(kpi.revenue.collected)} color="#22c55e" sub={`${pct(kpi.revenue.collection_rate_pct)} collected`} />
        <KpiCard icon={Clock}       label="Pending Revenue"     value={Rs(kpi.revenue.pending)}   color="#f59e0b" />
        <KpiCard icon={Truck}       label="Delivery Charges"    value={Rs(kpi.revenue.total_delivery_charges)} color="#38bdf8" />
        <KpiCard icon={ArrowUpRight} label="Total Discounts"    value={Rs(kpi.revenue.total_discounts)} color="#a78bfa" />
      </div>

      {/* COD + Pipeline row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {/* COD Card */}
        <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '20px 22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Banknote size={16} color="#c9a96e" /> COD Collection
            </h3>
            <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 700 }}>
              {pct(kpi.cod.collection_rate_pct)} confirmed
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[
              { l: 'COD Orders',           v: kpi.cod.total_cod_orders,    c: '#94a3b8' },
              { l: 'Expected',             v: Rs(kpi.cod.expected),        c: '#f1f5f9' },
              { l: 'Collected',            v: Rs(kpi.cod.collected),       c: '#22c55e' },
              { l: 'Shortfall',            v: Rs(kpi.cod.shortfall),       c: '#ef4444' },
              { l: 'Confirmed',            v: kpi.cod.confirmed,           c: '#22c55e' },
              { l: 'Pending Confirmation', v: kpi.cod.pending_confirmation, c: '#f59e0b' },
            ].map(({ l, v, c }) => (
              <div key={l} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 8, padding: '10px 12px' }}>
                <div style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{l}</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: c, marginTop: 3 }}>{v}</div>
              </div>
            ))}
          </div>
          <button onClick={() => onNavigate?.('fulfillment-cod')}
            style={{ marginTop: 14, width: '100%', padding: '8px 0', background: 'rgba(201,169,110,0.12)', border: '1px solid rgba(201,169,110,0.25)', borderRadius: 8, color: '#c9a96e', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            Manage COD →
          </button>
        </div>

        {/* Pipeline Card */}
        <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '20px 22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Package size={16} color="#38bdf8" /> Fulfillment Pipeline
            </h3>
          </div>
          {[
            { label: 'Awaiting Packing',   count: kpi.pipeline.awaiting_packing,    color: '#f59e0b' },
            { label: 'Packing / Confirmed', count: kpi.pipeline.packing_in_progress, color: '#a78bfa' },
            { label: 'Dispatched',          count: kpi.pipeline.dispatched,          color: '#38bdf8' },
            { label: 'In Transit',          count: kpi.pipeline.in_transit,          color: '#6366f1' },
            { label: 'Delivered',           count: kpi.pipeline.delivered,           color: '#22c55e' },
            { label: 'Returned',            count: kpi.pipeline.returned,            color: '#f97316' },
          ].map(r => <PipelineBar key={r.label} {...r} total={pipeTotal} />)}
        </div>
      </div>

      {/* Daily Flow + Payment Methods */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 20 }}>
        {/* Daily sparkline */}
        <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '20px 22px' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={16} color="#c9a96e" /> Daily Order Flow
          </h3>
          <SparkBars data={charts?.daily_flow} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            {charts?.daily_flow?.length > 0 && (
              <>
                <span style={{ fontSize: 10, color: '#475569' }}>{charts.daily_flow[0]?.day}</span>
                <span style={{ fontSize: 10, color: '#475569' }}>{charts.daily_flow[charts.daily_flow.length - 1]?.day}</span>
              </>
            )}
          </div>
        </div>

        {/* Payment method breakdown */}
        <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '20px 22px' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <CreditCard size={16} color="#c9a96e" /> Payment Methods
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {charts?.payment_method_breakdown?.map(row => (
              <div key={row.payment_method} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#f1f5f9', fontWeight: 600, textTransform: 'capitalize' }}>{row.payment_method}</div>
                  <div style={{ fontSize: 10, color: '#475569' }}>{row.orders} orders</div>
                </div>
                <div style={{ fontSize: 13, color: '#c9a96e', fontWeight: 700 }}>{Rs(row.revenue)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Products + Overdue + Pending Reviews */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {/* Top Products */}
        <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '20px 22px' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={16} color="#c9a96e" /> Top Products
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {charts?.top_products?.map((p, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: '#f1f5f9', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                  <div style={{ fontSize: 10, color: '#475569' }}>{p.qty_sold} sold · {p.order_count} orders</div>
                </div>
                <div style={{ fontSize: 13, color: '#c9a96e', fontWeight: 700, marginLeft: 10 }}>{Rs(p.revenue)}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Overdue + Pending Payment Review */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Overdue instalments */}
          <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '18px 20px' }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={16} color="#ef4444" /> Overdue Payment Plans
            </h3>
            {kpi.payment_plans.overdue_count > 0 ? (
              <div>
                <div style={{ fontSize: 24, fontWeight: 800, color: '#ef4444' }}>{kpi.payment_plans.overdue_count}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>instalments overdue</div>
                <div style={{ fontSize: 13, color: '#f1f5f9', fontWeight: 600, marginTop: 4 }}>{Rs(kpi.payment_plans.overdue_amount)} outstanding</div>
                <button onClick={() => onNavigate?.('fulfillment-plans')}
                  style={{ marginTop: 10, padding: '6px 14px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                  View Overdue →
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#22c55e', fontSize: 13 }}>
                <CheckCircle size={16} /> All instalments on track
              </div>
            )}
          </div>

          {/* Pending payment reviews */}
          <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '18px 20px', flex: 1 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Eye size={16} color="#f59e0b" /> Pending Payment Reviews
            </h3>
            {data?.pending_payment_reviews?.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {data.pending_payment_reviews.slice(0, 4).map(r => (
                  <div key={r.id} style={{ padding: '7px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 11, color: '#f1f5f9', fontWeight: 500 }}>{r.order_id}</span>
                      <span style={{ fontSize: 11, color: '#c9a96e', fontWeight: 600 }}>{Rs(r.amount)}</span>
                    </div>
                    <div style={{ fontSize: 10, color: '#475569', textTransform: 'capitalize' }}>{r.payment_method} · {r.full_name}</div>
                  </div>
                ))}
                {data.pending_payment_reviews.length > 4 && (
                  <div style={{ fontSize: 11, color: '#475569', textAlign: 'center', marginTop: 4 }}>+{data.pending_payment_reviews.length - 4} more</div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#22c55e', fontSize: 13 }}>
                <CheckCircle size={16} /> No reviews pending
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

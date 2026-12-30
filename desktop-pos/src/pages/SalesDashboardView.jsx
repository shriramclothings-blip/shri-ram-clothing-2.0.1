import React, { useState, useEffect } from 'react';
import {
  ShoppingCart,
  ShoppingBag,
  Store,
  FileText,
  Package,
  RefreshCw,
  ArrowRight,
  CreditCard,
  Banknote,
  Smartphone,
  TrendingUp,
  Clock,
  Receipt,
  Users,
  Monitor,
  Keyboard,
  AlertTriangle,
} from 'lucide-react';
import { api, formatINR } from '../services/api';

export default function SalesDashboardView({
  dashboardKpis = {},
  products = [],
  onNavigate,
  onOpenShortcuts,
  onRefreshAll,
  notify,
}) {
  const [range, setRange] = useState('today');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadStats = async (selectedRange = range) => {
    setLoading(true);
    try {
      const r = await api.get('/pos/dashboard', { params: { range: selectedRange } });
      setData(r.data);
    } catch {
      notify?.('error', 'Could not refresh sales analytics (showing cached KPIs).');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats(range);
  }, [range]);

  const ov = data?.sales_overview || {};
  const pay = data?.payment_overview || {};
  const inv = data?.inventory_overview || {};

  const totalSales = ov.combined_revenue ?? dashboardKpis?.today_total_sales ?? 0;
  const onlineSales = ov.online_sales ?? dashboardKpis?.online_sales ?? 0;
  const posSales = ov.pos_sales ?? dashboardKpis?.pos_sales ?? 0;
  const posTx = ov.pos_transactions ?? dashboardKpis?.pos_transactions ?? 0;
  const totalProducts = inv.total_products ?? dashboardKpis?.total_products ?? products.length;
  const lowStock = inv.low_stock_variants ?? 0;
  const avgTx = ov.avg_transaction_value ?? (posTx > 0 ? posSales / posTx : 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header Bar */}
      <div
        className="card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          background: 'linear-gradient(135deg, #131519 0%, #1d2028 100%)',
          color: '#FFFFFF',
          border: '1px solid rgba(228,187,113,0.28)',
        }}
      >
        <div>
          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.16em', color: '#E4BB71', textTransform: 'uppercase' }}>
            Shri Ram Clothings · Live Command
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginTop: 2, letterSpacing: '-0.02em' }}>
            Sales Dashboard
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {[
            ['today', 'Today'],
            ['yesterday', 'Yesterday'],
            ['7d', '7 Days'],
            ['30d', '30 Days'],
            ['month', 'This Month'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRange(k)}
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                border: range === k ? '1px solid #E4BB71' : '1px solid rgba(255,255,255,0.16)',
                background: range === k ? '#E4BB71' : 'rgba(255,255,255,0.06)',
                color: range === k ? '#111317' : '#E5E7EB',
              }}
            >
              {lbl}
            </button>
          ))}
          <button
            type="button"
            onClick={() => { loadStats(range); onRefreshAll?.(); }}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.08)',
              color: '#FFFFFF',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('new_sale')}
            style={{
              padding: '8px 16px',
              borderRadius: 9,
              border: 'none',
              background: 'linear-gradient(135deg, #F6E2BA 0%, #E4BB71 100%)',
              color: '#111317',
              fontSize: 13,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <ShoppingCart size={15} /> Open Billing (F5) <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {/* 5 Clean Primary KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
        <DashKpi label="Total Revenue" value={formatINR(totalSales)} sub={`${posTx} in-store bills`} accent="#E4BB71" dark icon={TrendingUp} />
        <DashKpi label="In-Store POS Sales" value={formatINR(posSales)} sub={`Avg bill ${formatINR(avgTx)}`} accent="#16A34A" icon={Store} />
        <DashKpi label="Online Website Sales" value={formatINR(onlineSales)} sub={`${ov.online_orders || 0} web orders`} accent="#2563EB" icon={ShoppingBag} />
        <DashKpi label="POS Transactions" value={posTx} sub={`Discounts ${formatINR(ov.total_discounts || 0)}`} accent="#7C3AED" icon={FileText} />
        <DashKpi label="Catalog Products" value={totalProducts} sub={lowStock > 0 ? `${lowStock} low-stock variants` : 'Stock healthy'} accent={lowStock > 0 ? '#DC2626' : '#0EA5E9'} icon={lowStock > 0 ? AlertTriangle : Package} />
      </div>

      {/* Payment Breakdown + Quick Actions */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 14 }}>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800 }}>Payment Collection Breakdown</h3>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{range}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            <PayTile label="UPI Collected" value={formatINR(pay.upi || 0)} icon={Smartphone} color="#16A34A" />
            <PayTile label="Cash Collected" value={formatINR(pay.cash || 0)} icon={Banknote} color="#D97706" />
            <PayTile label="Card Payments" value={formatINR(pay.card || 0)} icon={CreditCard} color="#2563EB" />
            <PayTile label="Bank Transfer" value={formatINR(pay.bank_transfer || 0)} icon={Store} color="#7C3AED" />
            <PayTile label="Online / Other" value={formatINR(pay.other || 0)} icon={ShoppingBag} color="#0EA5E9" />
            <PayTile label="Refunds" value={formatINR(ov.total_refunds || 0)} icon={Receipt} color="#DC2626" />
          </div>
        </div>

        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ fontSize: 15, fontWeight: 800, marginBottom: 2 }}>Quick Operations</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <QuickTile icon={ShoppingCart} label="New Sale / Bill" sub="Shortcut: F5" onClick={() => onNavigate?.('new_sale')} highlight />
            <QuickTile icon={Receipt} label="Transactions" sub="Invoices & PDFs" onClick={() => onNavigate?.('transactions')} />
            <QuickTile icon={Users} label="Customers" sub="History & CRM" onClick={() => onNavigate?.('customers')} />
            <QuickTile icon={Monitor} label="Reports" sub="Daily & GST" onClick={() => onNavigate?.('reports')} />
            <QuickTile icon={Clock} label="Shifts & Cash" sub="Open / Close" onClick={() => onNavigate?.('cash_register')} />
            <QuickTile icon={Keyboard} label="All Shortcuts" sub="Press F1 anytime" onClick={() => onOpenShortcuts?.()} />
          </div>
        </div>
      </div>

      {/* Inventory & Recent Alert Strip */}
      <div className="card" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <InlineStat label="Available Units" value={inv.total_available_stock ?? '—'} />
          <InlineStat label="Low Stock Variants" value={lowStock} warn={lowStock > 0} />
          <InlineStat label="Pending Payments" value={formatINR(pay.pending || 0)} warn={Number(pay.pending || 0) > 0} />
          <InlineStat label="Net Discounts Given" value={formatINR(ov.total_discounts || 0)} />
        </div>
        <button type="button" className="btn btn-outline" onClick={() => onNavigate?.('inventory')}>
          Manage Inventory <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

function DashKpi({ label, value, sub, accent, dark, icon: Icon }) {
  return (
    <div
      className="card"
      style={{
        padding: 16,
        background: dark ? '#111317' : 'var(--bg-card)',
        color: dark ? '#FFFFFF' : 'var(--text-primary)',
        borderColor: dark ? 'rgba(228,187,113,0.35)' : 'var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: dark ? '#9CA3AF' : 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
        <div style={{ width: 32, height: 32, borderRadius: 9, background: `${accent}22`, color: accent, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={17} />
        </div>
      </div>
      <div style={{ fontSize: 25, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>{value}</div>
      <div style={{ fontSize: 11.5, color: dark ? '#E4BB71' : 'var(--text-muted)', fontWeight: 600 }}>{sub}</div>
    </div>
  );
}

function PayTile({ label, value, icon: Icon, color }) {
  return (
    <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 11, padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
        <Icon size={14} color={color} /> {label}
      </div>
      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6 }}>{value}</div>
    </div>
  );
}

function QuickTile({ icon: Icon, label, sub, onClick, highlight }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        textAlign: 'left',
        padding: '12px 13px',
        borderRadius: 11,
        border: highlight ? '1px solid #D9B061' : '1px solid var(--border-color)',
        background: highlight ? 'linear-gradient(135deg, #16181D 0%, #232730 100%)' : 'var(--bg-subtle)',
        color: highlight ? '#FFFFFF' : 'var(--text-primary)',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <Icon size={18} color={highlight ? '#E4BB71' : undefined} style={{ flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
        <div style={{ fontSize: 11, color: highlight ? '#E4BB71' : 'var(--text-muted)' }}>{sub}</div>
      </div>
    </button>
  );
}

function InlineStat({ label, value, warn }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 800, color: warn ? '#DC2626' : 'var(--text-primary)' }}>{value}</div>
    </div>
  );
}

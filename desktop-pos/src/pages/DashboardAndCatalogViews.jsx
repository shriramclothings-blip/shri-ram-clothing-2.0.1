import React, { useState, useEffect } from 'react';
import {
  FileText,
  Printer,
  Mail,
  MessageCircle,
  Search,
  RefreshCw,
  UserPlus,
  History,
  RotateCcw,
  AlertTriangle,
  Package,
  Store,
  ShoppingCart,
  Copy,
  Share2,
} from 'lucide-react';
import { api, formatINR, resolveImageUrl } from '../services/api';
import { buildThermalReceiptHtml } from '../services/receiptPrinter';
import { sendUnifiedInvoiceWhatsapp } from '../services/posWhatsappBridge';

export function DashboardView({ onNavigate, notify }) {
  const [range, setRange] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/pos/dashboard', {
        params: { range, start: customStart || undefined, end: customEnd || undefined },
      });
      setData(res.data);
    } catch (err) {
      notify('error', 'Failed to load central dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [range]);

  const ov = data?.sales_overview || {};
  const pay = data?.payment_overview || {};
  const inv = data?.inventory_overview || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Retail & Unified Business Dashboard</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Live combined metrics: Website Online + In-Store Desktop POS</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {[
            ['today', 'Today'],
            ['yesterday', 'Yesterday'],
            ['7d', 'Last 7 Days'],
            ['30d', 'Last 30 Days'],
            ['month', 'This Month'],
            ['prev_month', 'Prev Month'],
            ['custom', 'Custom'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              className={range === k ? 'btn btn-navy' : 'btn btn-outline'}
              style={{ padding: '6px 11px', fontSize: 12 }}
              onClick={() => setRange(k)}
            >
              {lbl}
            </button>
          ))}
          {range === 'custom' && (
            <>
              <input type="date" className="input" style={{ width: 138, height: 32 }} value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              <input type="date" className="input" style={{ width: 138, height: 32 }} value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              <button className="btn btn-blue" style={{ padding: '6px 10px', fontSize: 12 }} onClick={load}>
                Apply
              </button>
            </>
          )}
          <button className="btn btn-outline" style={{ padding: '6px 10px' }} onClick={load}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Sales Overview */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
        <StatBox title="Combined Business Revenue" value={formatINR(ov.combined_revenue)} sub={`${ov.online_orders || 0} online + ${ov.pos_transactions || 0} POS`} color="#0F2143" />
        <StatBox title="Online Website Sales" value={formatINR(ov.online_sales)} sub={`${ov.online_orders || 0} online orders`} color="#16A34A" />
        <StatBox title="In-Store POS Sales" value={formatINR(ov.pos_sales)} sub={`Avg Tx: ${formatINR(ov.avg_transaction_value)}`} color="#7C3AED" />
        <StatBox title="Discounts & Refunds" value={formatINR(ov.total_discounts)} sub={`Refunds: ${formatINR(ov.total_refunds)}`} color="#D97706" />
      </div>

      {/* Payment + Inventory */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Payment Collection Breakdown</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <MiniMetric label="Cash Collected" value={formatINR(pay.cash)} />
            <MiniMetric label="UPI Collected" value={formatINR(pay.upi)} />
            <MiniMetric label="Card Payments" value={formatINR(pay.card)} />
            <MiniMetric label="Bank Transfer" value={formatINR(pay.bank_transfer)} />
            <MiniMetric label="Online / Other" value={formatINR(pay.other)} />
            <MiniMetric label="Pending Payments" value={formatINR(pay.pending)} warn={Number(pay.pending) > 0} />
          </div>
        </div>

        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Central Inventory Overview</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            <MiniMetric label="Total Products" value={inv.total_products ?? 0} />
            <MiniMetric label="Available Stock" value={inv.total_available_stock ?? 0} />
            <MiniMetric label="Low Stock Variants" value={inv.low_stock_variants ?? 0} warn={Number(inv.low_stock_variants) > 0} />
            <MiniMetric label="Out of Stock" value={inv.out_of_stock_variants ?? 0} warn={Number(inv.out_of_stock_variants) > 0} />
          </div>
          <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={() => onNavigate('inventory')}>
              Inspect Stock Levels
            </button>
            <button className="btn btn-navy" style={{ fontSize: 12 }} onClick={() => onNavigate('new_sale')}>
              Open Billing Counter
            </button>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="card" style={{ padding: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Recent Store & Online Orders</h3>
        <table className="pos-table">
          <thead>
            <tr>
              <th>Order / Invoice</th>
              <th>Channel</th>
              <th>Customer</th>
              <th>Payment</th>
              <th>Date</th>
              <th style={{ textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recent_orders || []).map((o) => (
              <tr key={o.order_id}>
                <td><strong>{o.invoice_number || o.order_id}</strong></td>
                <td>
                  <span className={`badge ${o.sales_channel === 'POS' ? 'badge-purple' : 'badge-green'}`}>{o.sales_channel}</span>
                </td>
                <td>{o.full_name || 'Walk-in'}</td>
                <td style={{ textTransform: 'uppercase' }}>{o.payment_method}</td>
                <td>{new Date(o.created_at).toLocaleString('en-IN')}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(o.total)}</td>
              </tr>
            ))}
            {!loading && !(data?.recent_orders || []).length && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 20 }}>No transactions in selected date range.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OrdersView({ channelDefault = 'all', settings, deviceInfo, cashierName, notify }) {
  const [channel, setChannel] = useState(channelDefault);
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const res = await api.get('/pos/orders', { params: { channel, search: search.trim() || undefined, limit: 60 } });
      setOrders(res.data?.orders || []);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to fetch orders';
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setChannel(channelDefault);
  }, [channelDefault]);

  useEffect(() => {
    loadOrders();
  }, [channel]);

  const openCentralPdf = async (orderId) => {
    try {
      const res = await api.get(`/pos/invoices/${encodeURIComponent(orderId)}/pdf`, { responseType: 'arraybuffer' });
      const bytes = new Uint8Array(res.data);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      const base64 = btoa(binary);
      if (window.posDesktop) {
        await window.posDesktop.openPdfBase64({ base64, filename: `Invoice-${orderId}.pdf` });
      }
    } catch {
      notify('error', 'Failed to download PDF invoice.');
    }
  };

  const printThermal = async (o) => {
    const html = buildThermalReceiptHtml({
      sale: {
        bill_no: o.bill_no || o.invoice_number || o.order_id,
        created_at: o.created_at,
        customer_name: o.full_name,
        customer_phone: o.mobile,
        subtotal: o.subtotal,
        discount_amount: Number(o.discount_amount ?? o.discount ?? 0),
        tax_amount: 0,
        total: o.total,
        payment_method: o.payment_method,
        cashier_name: o.cashier_name || cashierName,
      },
      order: o,
      items: o.items || [],
      settings,
      deviceInfo,
      cashierName: o.cashier_name || cashierName,
    });
    if (window.posDesktop) {
      await window.posDesktop.previewHtml({ html, pageType: 'thermal80' });
    }
  };

  const resendEmail = async (orderId) => {
    try {
      await api.post(`/pos/invoices/${encodeURIComponent(orderId)}/email`);
      notify('success', `Invoice emailed for ${orderId}.`);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Email failed');
    }
  };

  const resendWhatsapp = async (orderId) => {
    try {
      const data = await sendUnifiedInvoiceWhatsapp({ orderId, whatsappMode: 'auto_fallback' });
      notify('success', data?.message || `WhatsApp invoice PDF sent for ${orderId}.`);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'WhatsApp failed';
      notify('error', msg);
      const waMe = err?.response?.data?.wa_me_url || err?.wa_me_url;
      if (waMe && window.confirm(`${msg}\n\nOpen message in Desktop/Web WhatsApp instead?`)) {
        if (window.posDesktop?.openExternal) window.posDesktop.openExternal(waMe);
        else window.open(waMe, '_blank');
      }
    }
  };

  return (
    <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800 }}>
          {channelDefault === 'POS' ? 'POS In-Store Transactions & Bills' : 'Unified Orders (Online Website + POS)'}
        </h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {['all', 'POS', 'WEBSITE'].map((ch) => (
            <button
              key={ch}
              className={channel === ch ? 'btn btn-navy' : 'btn btn-outline'}
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => setChannel(ch)}
            >
              {ch === 'all' ? 'All Channels' : ch === 'POS' ? 'In-Store POS' : 'Website Online'}
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadOrders();
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              style={{ width: 220, height: 32 }}
              placeholder="Search Invoice / Order / Mobile..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit" className="btn btn-blue" style={{ padding: '6px 12px' }}>
              <Search size={14} />
            </button>
          </form>
        </div>
      </div>

      <div className="table-wrap">
        <table className="pos-table">
          <thead>
            <tr>
              <th>Invoice / Order ID</th>
              <th>Channel</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Payment</th>
              <th>Cashier</th>
              <th style={{ textAlign: 'right' }}>Total</th>
              <th style={{ textAlign: 'right' }}>Invoice Actions</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.order_id}>
                <td>
                  <strong>{o.invoice_number || o.bill_no || o.order_id}</strong>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{o.order_id}</div>
                </td>
                <td>
                  <span className={`badge ${o.sales_channel === 'POS' ? 'badge-purple' : 'badge-green'}`}>
                    {o.sales_channel}
                  </span>
                </td>
                <td>
                  <div style={{ fontWeight: 600 }}>{o.full_name || 'Walk-in'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{o.mobile || o.email || ''}</div>
                </td>
                <td style={{ fontSize: 12 }}>
                  {(o.items || []).map((i) => `${i.title} (${i.color ? `${i.color} / ` : ''}${i.size || '-'}) ×${i.quantity}`).join(', ') || '—'}
                </td>
                <td style={{ textTransform: 'uppercase', fontSize: 12 }}>
                  {o.payment_method}
                  <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{o.payment_status}</div>
                </td>
                <td style={{ fontSize: 12 }}>
                  <div>{o.cashier_name || (o.sales_channel === 'WEBSITE' ? 'Online Checkout' : 'POS Staff')}</div>
                  {o.counter_name && (
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      {o.store_name ? `${o.store_name} · ` : ''}{o.counter_name}
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(o.total)}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <button className="btn btn-outline" style={{ padding: '4px 8px' }} title="Print 80mm Receipt" onClick={() => printThermal(o)}>
                      <Printer size={13} />
                    </button>
                    <button className="btn btn-outline" style={{ padding: '4px 8px' }} title="Open Central A4 PDF" onClick={() => openCentralPdf(o.order_id)}>
                      <FileText size={13} />
                    </button>
                    <button className="btn btn-outline" style={{ padding: '4px 8px' }} title="Resend Email" onClick={() => resendEmail(o.order_id)}>
                      <Mail size={13} />
                    </button>
                    <button className="btn btn-outline" style={{ padding: '4px 8px', color: '#16A34A' }} title="Send WhatsApp" onClick={() => resendWhatsapp(o.order_id)}>
                      <MessageCircle size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && !orders.length && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 24 }}>No matching orders found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ProductsView({ products, onRefresh }) {
  const [q, setQ] = useState('');
  const filtered = products.filter((p) => {
    const lc = q.trim().toLowerCase();
    if (!lc) return true;
    return (
      (p.title || '').toLowerCase().includes(lc) ||
      (p.product_code || '').toLowerCase().includes(lc) ||
      (p.sku || '').toLowerCase().includes(lc) ||
      (p.barcode || '').toLowerCase().includes(lc) ||
      (p.category || '').toLowerCase().includes(lc)
    );
  });

  return (
    <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 17, fontWeight: 800 }}>Central Product Catalogue ({filtered.length})</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            style={{ width: 290, height: 34 }}
            placeholder="Filter by name, 6-char Product ID, SKU, barcode..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="btn btn-outline" onClick={onRefresh}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="pos-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Product ID / SKU</th>
              <th>Category</th>
              <th>Size System</th>
              <th>Variants & Stock</th>
              <th style={{ textAlign: 'right' }}>Price</th>
              <th style={{ textAlign: 'right' }}>Share</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={resolveImageUrl(p.images?.[0] || p.thumbnail_url)}
                      alt=""
                      style={{ width: 38, height: 38, borderRadius: 6, objectFit: 'cover' }}
                    />
                    <div>
                      <div style={{ fontWeight: 700 }}>{p.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Total Stock: {p.total_stock} units</div>
                    </div>
                  </div>
                </td>
                <td style={{ fontSize: 12 }}>
                  {p.product_code && (
                    <div style={{ marginBottom: 3 }}>
                      <code
                        onClick={() => navigator.clipboard?.writeText(p.product_code)}
                        title="Click to copy 6-char Unique Product ID"
                        style={{ fontWeight: 800, letterSpacing: '0.06em', background: '#0F172A', color: '#FFFFFF', padding: '2px 7px', borderRadius: 5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        {p.product_code} <Copy size={10} />
                      </code>
                    </div>
                  )}
                  <div>{p.sku || '-'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.barcode || 'No barcode'}</div>
                </td>
                <td>{p.category}</td>
                <td>
                  <span className="badge badge-blue" style={{ textTransform: 'uppercase' }}>{p.size_type || 'letter'}</span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {(p.variants || []).map((v) => (
                      <span
                        key={v.id}
                        className={`badge ${v.is_available === false || Number(v.stock) <= 0 ? 'badge-red' : Number(v.stock) <= 3 ? 'badge-amber' : 'badge-green'}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 3, opacity: v.is_available === false ? 0.55 : 1 }}
                      >
                        {v.color && (
                          <span style={{ width: 7, height: 7, borderRadius: '50%', background: v.color_hex || '#111827', border: '1px solid rgba(0,0,0,0.2)' }} />
                        )}
                        {v.color ? `${v.color} / ` : ''}{v.size}: {v.is_available === false ? 'Off' : v.stock}
                      </span>
                    ))}
                  </div>
                </td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(p.discount_price || p.price)}</td>
                <td style={{ textAlign: 'right' }}>
                  <button
                    className="btn btn-outline"
                    style={{ padding: '4px 8px', color: '#16A34A', borderColor: '#BBF7D0' }}
                    title="Share product link with photo on WhatsApp"
                    onClick={() => {
                      const code = p.product_code || p.id;
                      const url = `https://shriramclothings.in/product/${code}`;
                      const priceVal = Number(p.discount_price || p.price || 0);
                      const msg = `${p.title} (ID: ${code})\nPrice: Rs.${priceVal.toLocaleString('en-IN')}\nShop now: ${url}`;
                      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                    }}
                  >
                    <Share2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryView({ products, onRefresh }) {
  const [filterMode, setFilterMode] = useState('all');

  const rows = [];
  for (const p of products) {
    for (const v of p.variants || []) {
      const stock = Number(v.stock || 0);
      if (filterMode === 'low' && !(stock > 0 && stock <= 5)) continue;
      if (filterMode === 'out' && stock > 0) continue;
      rows.push({ product: p, variant: v, stock });
    }
  }

  return (
    <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Real-Time Size & Variant Inventory</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Synchronized automatically with Website Online Sales & POS Billing</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className={filterMode === 'all' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setFilterMode('all')}>All Variants</button>
          <button className={filterMode === 'low' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setFilterMode('low')}>Low Stock (1–5)</button>
          <button className={filterMode === 'out' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setFilterMode('out')}>Out of Stock (0)</button>
          <button className="btn btn-outline" onClick={onRefresh}><RefreshCw size={14} /></button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="pos-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Variant SKU</th>
              <th>Barcode</th>
              <th>Size</th>
              <th>Color</th>
              <th style={{ textAlign: 'right' }}>Live Stock</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ product, variant, stock }) => (
              <tr key={variant.id}>
                <td><strong>{product.title}</strong></td>
                <td>{variant.sku || product.sku || '-'}</td>
                <td>{variant.barcode || product.barcode || '-'}</td>
                <td><span className="badge badge-slate">{variant.size}</span></td>
                <td>{variant.color || product.primary_color || '-'}</td>
                <td style={{ textAlign: 'right', fontWeight: 800 }}>{stock}</td>
                <td>
                  <span className={`badge ${stock <= 0 ? 'badge-red' : stock <= 5 ? 'badge-amber' : 'badge-green'}`}>
                    {stock <= 0 ? 'Out of Stock' : stock <= 5 ? 'Low Stock' : 'In Stock'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CustomersView({ notify }) {
  const [q, setQ] = useState('');
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [historyData, setHistoryData] = useState(null);

  const load = async (query = q) => {
    try {
      const res = await api.get('/pos/customers', { params: { q: query || undefined } });
      setCustomers(res.data?.customers || []);
    } catch {
      notify('error', 'Could not load customers');
    }
  };

  useEffect(() => {
    load('');
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      await api.post('/pos/customers', form);
      setForm({ name: '', phone: '', email: '' });
      notify('success', 'Customer registered in central database.');
      load('');
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Save failed');
    }
  };

  const viewHistory = async (id) => {
    try {
      const res = await api.get(`/pos/customers/${encodeURIComponent(id)}/history`);
      setHistoryData(res.data);
    } catch {
      notify('error', 'Failed to fetch history');
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 16, fontWeight: 800 }}>Central Customer Directory</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load();
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input className="input" style={{ width: 220, height: 32 }} placeholder="Search phone, email, name..." value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn btn-navy" style={{ padding: '6px 10px' }}><Search size={14} /></button>
          </form>
        </div>
        <table className="pos-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Phone</th>
              <th>Email</th>
              <th style={{ textAlign: 'right' }}>Total Spent</th>
              <th style={{ textAlign: 'right' }}>History</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong></td>
                <td>{c.phone || '-'}</td>
                <td>{c.email || '-'}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(c.total_spent || 0)}</td>
                <td style={{ textAlign: 'right' }}>
                  <button className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 11.5 }} onClick={() => viewHistory(c.id)}>
                    <History size={12} /> Orders
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
            <UserPlus size={15} style={{ marginRight: 6, verticalAlign: 'middle' }} /> Register New Customer
          </h3>
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input className="input" placeholder="Full Name *" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="input" placeholder="Phone (+91...)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <input className="input" type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <button type="submit" className="btn btn-navy">Save to Central Database</button>
          </form>
        </div>

        {historyData && (
          <div className="card" style={{ padding: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
              Orders for {historyData.customer?.name} ({historyData.orders?.length || 0})
            </h3>
            {(historyData.orders || []).map((o) => (
              <div key={o.order_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <div>
                  <strong>{o.invoice_number || o.order_id}</strong> · <span className="badge badge-slate">{o.sales_channel}</span>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{new Date(o.created_at).toLocaleDateString('en-IN')}</div>
                </div>
                <strong>{formatINR(o.total)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ReturnsView({ user, notify, onStockUpdated }) {
  const [query, setQuery] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [returnMap, setReturnMap] = useState({});
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [submitting, setSubmitting] = useState(false);

  const isManagerOrAdmin = ['super_admin', 'admin', 'manager'].includes(String(user?.role || '').toLowerCase());

  const handleLookup = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      const res = await api.get('/pos/returns/lookup', { params: { q: query.trim() } });
      setLookupResult(res.data);
      const init = {};
      for (const it of res.data?.items || []) {
        init[it.id] = { selected: false, qty: 1, condition: 'saleable' };
      }
      setReturnMap(init);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Invoice or Order not found');
      setLookupResult(null);
    }
  };

  const handleProcessReturn = async () => {
    const selectedItems = (lookupResult?.items || [])
      .filter((it) => returnMap[it.id]?.selected && Number(returnMap[it.id]?.qty) > 0)
      .map((it) => ({
        order_item_id: it.id,
        product_id: it.product_id,
        variant_id: it.variant_id,
        title: it.title,
        size: it.size,
        qty: Number(returnMap[it.id].qty),
        unit_price: Number(it.price),
        condition: returnMap[it.id].condition,
      }));

    if (!selectedItems.length) return notify('error', 'Select at least one product to return.');
    if (!reason.trim()) return notify('error', 'Enter a return/refund reason.');

    setSubmitting(true);
    try {
      const res = await api.post('/pos/returns', {
        order_id: lookupResult.order.order_id,
        items: selectedItems,
        reason: reason.trim(),
        refund_method: refundMethod,
      });
      notify('success', `Return #${res.data?.return_record?.return_no} processed! Refund: ${formatINR(res.data?.refund_amount)}`);
      setLookupResult(null);
      setQuery('');
      setReason('');
      onStockUpdated && onStockUpdated();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Return authorization failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Controlled Returns, Exchanges & Refunds</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Saleable items restock automatically to central variant inventory; damaged items are logged separately.
          </div>
        </div>
        {!isManagerOrAdmin && (
          <span className="badge badge-amber">
            <AlertTriangle size={12} /> Manager or Admin Approval Required for Refunds
          </span>
        )}
      </div>

      <form onSubmit={handleLookup} style={{ display: 'flex', gap: 8, maxWidth: 520 }}>
        <input
          className="input"
          placeholder="Enter Invoice Number (INV-...), Bill No, or Order ID..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="btn btn-navy">
          <Search size={14} /> Lookup Order
        </button>
      </form>

      {lookupResult && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ padding: 12, background: 'var(--bg-subtle)', borderRadius: 8, display: 'flex', gap: 24, fontSize: 13 }}>
            <div><strong>Order:</strong> {lookupResult.order.order_id}</div>
            <div><strong>Invoice:</strong> {lookupResult.order.invoice_number}</div>
            <div><strong>Customer:</strong> {lookupResult.order.full_name}</div>
            <div><strong>Channel:</strong> <span className="badge badge-purple">{lookupResult.order.sales_channel || 'WEBSITE'}</span></div>
            <div><strong>Original Total:</strong> {formatINR(lookupResult.order.total)}</div>
          </div>

          <table className="pos-table">
            <thead>
              <tr>
                <th>Return</th>
                <th>Product</th>
                <th>Size</th>
                <th>Purchased Qty</th>
                <th>Return Qty</th>
                <th>Condition</th>
                <th style={{ textAlign: 'right' }}>Unit Price</th>
              </tr>
            </thead>
            <tbody>
              {(lookupResult.items || []).map((it) => {
                const state = returnMap[it.id] || { selected: false, qty: 1, condition: 'saleable' };
                return (
                  <tr key={it.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={state.selected}
                        onChange={(e) => setReturnMap({ ...returnMap, [it.id]: { ...state, selected: e.target.checked } })}
                      />
                    </td>
                    <td><strong>{it.title}</strong></td>
                    <td>{it.color ? `${it.color} / ` : ''}{it.size || '-'}</td>
                    <td>{it.quantity}</td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={it.quantity}
                        className="input"
                        style={{ width: 68, height: 30 }}
                        value={state.qty}
                        onChange={(e) => setReturnMap({ ...returnMap, [it.id]: { ...state, qty: e.target.value } })}
                      />
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ width: 170, height: 30, padding: '2px 8px' }}
                        value={state.condition}
                        onChange={(e) => setReturnMap({ ...returnMap, [it.id]: { ...state, condition: e.target.value } })}
                      >
                        <option value="saleable">Saleable (Restock)</option>
                        <option value="damaged">Damaged (No Restock)</option>
                      </select>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(it.price)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 240 }}
              placeholder="Return / Exchange Reason (required)..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <select className="select" style={{ width: 170 }} value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
              <option value="cash">Refund via Cash</option>
              <option value="upi">Refund via UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="store_credit">Exchange / Store Credit</option>
            </select>
            <button
              type="button"
              disabled={!isManagerOrAdmin || submitting}
              className="btn btn-amber"
              onClick={handleProcessReturn}
            >
              <RotateCcw size={15} /> {submitting ? 'Processing...' : 'Authorize & Process Return'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatBox({ title, value, sub, color }) {
  return (
    <div className="card" style={{ padding: 14, borderLeft: `4px solid ${color}` }}>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{value}</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>{sub}</div>
    </div>
  );
}

function MiniMetric({ label, value, warn = false }) {
  return (
    <div style={{ padding: 10, background: 'var(--bg-subtle)', borderRadius: 8, border: warn ? '1px solid #FCA5A5' : '1px solid var(--border-color)' }}>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800, color: warn ? '#DC2626' : 'var(--text-primary)', marginTop: 2 }}>{value}</div>
    </div>
  );
}

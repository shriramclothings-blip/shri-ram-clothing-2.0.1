import React, { useState, useEffect } from 'react';
import {
  Wallet,
  Clock,
  BarChart3,
  Download,
  Users,
  Monitor,
  RefreshCw,
  Settings,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Plus,
  Server,
  Sun,
  Moon,
  FolderOpen,
  Store,
  MapPin,
  Save,
  Cloud,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { api, formatINR, getApiBaseUrl, setApiBaseUrl, DEFAULT_CLOUD_BACKEND, DEFAULT_LOCAL_BACKEND } from '../services/api';
import { vault } from '../services/vault';
import {
  getOfflineQueue,
  syncPendingOfflineQueue,
  removeOfflineQueueItem,
  clearSyncedFromQueue,
} from '../services/syncEngine';
import { buildThermalReceiptHtml } from '../services/receiptPrinter';
import DesktopEmployeeIdPortal from './DesktopEmployeeIdPortal';

export function PaymentsView({ notify }) {
  const [range, setRange] = useState('today');
  const [dashboard, setDashboard] = useState(null);
  const [orders, setOrders] = useState([]);

  const load = async () => {
    try {
      const [dRes, oRes] = await Promise.all([
        api.get('/pos/dashboard', { params: { range } }),
        api.get('/pos/orders', { params: { channel: 'POS', limit: 40 } }),
      ]);
      setDashboard(dRes.data);
      setOrders(oRes.data?.orders || []);
    } catch {
      notify('error', 'Failed to load payment records');
    }
  };

  useEffect(() => {
    load();
  }, [range]);

  const pay = dashboard?.payment_overview || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 17, fontWeight: 800 }}>Payments & Split Collection Ledger</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          {['today', '7d', '30d', 'month'].map((r) => (
            <button key={r} className={range === r ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setRange(r)}>
              {r.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 10 }}>
        <PayCard label="Cash" value={formatINR(pay.cash)} />
        <PayCard label="UPI" value={formatINR(pay.upi)} />
        <PayCard label="Card" value={formatINR(pay.card)} />
        <PayCard label="Bank Transfer" value={formatINR(pay.bank_transfer)} />
        <PayCard label="Other / Online" value={formatINR(pay.other)} />
        <PayCard label="Pending" value={formatINR(pay.pending)} warn={Number(pay.pending) > 0} />
      </div>

      <div className="card" style={{ padding: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Recent POS Payment Transactions</h3>
        <table className="pos-table">
          <thead>
            <tr>
              <th>Invoice / Bill</th>
              <th>Customer</th>
              <th>Method</th>
              <th>Reference / Split</th>
              <th>Status</th>
              <th>Date</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.order_id}>
                <td><strong>{o.invoice_number || o.bill_no || o.order_id}</strong></td>
                <td>{o.full_name || 'Walk-in'}</td>
                <td style={{ textTransform: 'uppercase', fontWeight: 600 }}>{o.payment_method}</td>
                <td style={{ fontSize: 12 }}>
                  {o.payment_reference || (o.split_payment ? JSON.stringify(o.split_payment) : '—')}
                </td>
                <td><span className={`badge ${o.payment_status === 'paid' ? 'badge-green' : 'badge-amber'}`}>{o.payment_status}</span></td>
                <td>{new Date(o.created_at).toLocaleString('en-IN')}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CashRegisterView({ settings, notify }) {
  const [summary, setSummary] = useState(null);
  const [moveType, setMoveType] = useState('deposit');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  const load = async () => {
    try {
      const res = await api.get('/pos/register/summary');
      setSummary(res.data);
    } catch {
      notify('error', 'Could not load cash register summary');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleMovement = async (e) => {
    e.preventDefault();
    if (!Number(amount)) return;
    try {
      await api.post('/pos/register/movement', {
        movement_type: moveType,
        amount: Number(amount),
        notes,
        shift_id: summary?.shift?.id || null,
      });
      setAmount('');
      setNotes('');
      notify('success', `Cash ${moveType} recorded.`);
      load();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to record movement');
    }
  };

  const sm = summary?.summary || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Cash Register & Drawer Reconciliation</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {summary?.shift ? `Active Shift #${summary.shift.id} (${summary.shift.cashier_name || 'Cashier'})` : 'No active shift open — open a shift under Shift Management'}
          </div>
        </div>
        <button
          className="btn btn-navy"
          onClick={async () => {
            if (window.posDesktop) {
              const r = await window.posDesktop.kickCashDrawer({ deviceName: settings?.thermal_printer || '' });
              notify('info', r.message);
            }
          }}
        >
          <Wallet size={15} /> Open Cash Drawer
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 10 }}>
        <PayCard label="Opening Balance" value={formatINR(sm.opening_balance)} />
        <PayCard label="Cash Sales (+)" value={formatINR(sm.cash_sales)} />
        <PayCard label="Deposits (+)" value={formatINR(sm.deposits)} />
        <PayCard label="Withdrawals (-)" value={formatINR(sm.withdrawals)} />
        <PayCard label="Cash Refunds (-)" value={formatINR(sm.cash_refunds)} />
        <PayCard label="Expected Cash" value={formatINR(sm.expected_cash)} highlight />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 14 }}>
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Record Cash In / Out Movement</h3>
          <form onSubmit={handleMovement} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <select className="select" value={moveType} onChange={(e) => setMoveType(e.target.value)}>
              <option value="deposit">Cash Deposit (Drawer In)</option>
              <option value="withdrawal">Cash Withdrawal / Expense (Drawer Out)</option>
            </select>
            <input type="number" className="input" placeholder="Amount (₹)" required min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <input className="input" placeholder="Remarks / Voucher Note..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="submit" className="btn btn-navy">Save Cash Movement</button>
          </form>
        </div>

        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Recent Cash Movements</h3>
          <table className="pos-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Cashier</th>
                <th>Notes</th>
                <th>Time</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(summary?.movements || []).map((m) => (
                <tr key={m.id}>
                  <td>
                    <span className={`badge ${['cash_sale', 'deposit', 'opening'].includes(m.movement_type) ? 'badge-green' : 'badge-red'}`}>
                      {m.movement_type}
                    </span>
                  </td>
                  <td>{m.actor_name || m.cashier_name || 'Staff'}</td>
                  <td>{m.reason || m.notes || '-'}</td>
                  <td>{new Date(m.created_at).toLocaleString('en-IN')}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(m.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ShiftManagementView({ notify }) {
  const [activeShift, setActiveShift] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [openingCash, setOpeningCash] = useState('5000');
  const [closingCash, setClosingCash] = useState('');
  const [notes, setNotes] = useState('');

  const load = async () => {
    try {
      const [aRes, lRes] = await Promise.all([api.get('/erp/pos/shift/active'), api.get('/erp/pos/shifts')]);
      setActiveShift(aRes.data?.shift || null);
      setShifts(lRes.data?.shifts || []);
    } catch {
      notify('error', 'Could not load shift data');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openShift = async (e) => {
    e.preventDefault();
    try {
      await api.post('/erp/pos/shift/open', { opening_cash: Number(openingCash || 0) });
      notify('success', 'POS Shift opened!');
      load();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Open shift failed');
    }
  };

  const closeShift = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/erp/pos/shift/close', { closing_cash: Number(closingCash || 0), notes });
      notify('success', `Shift closed. Variance: ${formatINR(res.data?.variance || 0)}`);
      setClosingCash('');
      setNotes('');
      load();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Close shift failed');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 16 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 10 }}>Cashier Shift Management</h2>
        {activeShift ? (
          <form onSubmit={closeShift} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-green">SHIFT ACTIVE since {new Date(activeShift.opened_at).toLocaleTimeString('en-IN')}</span>
            <span>Opening Cash: <strong>{formatINR(activeShift.opening_cash)}</strong></span>
            <input type="number" className="input" style={{ width: 170 }} required placeholder="Actual Closing Cash (₹)" value={closingCash} onChange={(e) => setClosingCash(e.target.value)} />
            <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Closing shift notes..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="submit" className="btn btn-amber">Close Shift & Reconcile</button>
          </form>
        ) : (
          <form onSubmit={openShift} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <input type="number" className="input" style={{ width: 190 }} required placeholder="Opening Cash Float (₹)" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} />
            <button type="submit" className="btn btn-navy"><Clock size={15} /> Open Counter Shift</button>
          </form>
        )}
      </div>

      <div className="card" style={{ padding: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Shift History & Closing Reports</h3>
        <table className="pos-table">
          <thead>
            <tr>
              <th>Shift ID</th>
              <th>Cashier</th>
              <th>Opened</th>
              <th>Closed</th>
              <th style={{ textAlign: 'right' }}>Opening Cash</th>
              <th style={{ textAlign: 'right' }}>Closing Cash</th>
              <th style={{ textAlign: 'right' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {shifts.map((s) => (
              <tr key={s.id}>
                <td>#{s.id}</td>
                <td>{s.cashier_name || 'Cashier'}</td>
                <td>{new Date(s.opened_at).toLocaleString('en-IN')}</td>
                <td>{s.closed_at ? new Date(s.closed_at).toLocaleString('en-IN') : 'Open'}</td>
                <td style={{ textAlign: 'right' }}>{formatINR(s.opening_cash)}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{s.closing_cash !== null ? formatINR(s.closing_cash) : '—'}</td>
                <td style={{ textAlign: 'right' }}><span className={`badge ${s.status === 'open' ? 'badge-green' : 'badge-slate'}`}>{s.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SalesReportsView({ notify }) {
  const [range, setRange] = useState('30d');
  const [report, setReport] = useState(null);

  const load = async () => {
    try {
      const res = await api.get('/pos/reports', { params: { range } });
      setReport(res.data);
    } catch {
      notify('error', 'Failed to load sales reports');
    }
  };

  useEffect(() => {
    load();
  }, [range]);

  const exportFile = async (format) => {
    try {
      const res = await api.get('/pos/reports/export', { params: { range, format }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shriramclothings-report-${range}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      notify('success', `Exported ${format.toUpperCase()} report.`);
    } catch {
      notify('error', 'Export failed');
    }
  };

  const sum = report?.summary || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Unified Business Sales Analytics & Export</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total Business Sales = Online Sales + In-Store POS Sales (Refund-Adjusted)</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            ['today', 'Daily'],
            ['7d', 'Weekly'],
            ['30d', 'Monthly'],
            ['365d', 'Yearly'],
          ].map(([k, l]) => (
            <button key={k} className={range === k ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setRange(k)}>
              {l}
            </button>
          ))}
          <button className="btn btn-green" onClick={() => exportFile('xlsx')}><Download size={14} /> Excel (.xlsx)</button>
          <button className="btn btn-blue" onClick={() => exportFile('csv')}><Download size={14} /> CSV</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
        <PayCard label="Gross Sales" value={formatINR(sum.gross_sales)} />
        <PayCard label="Discounts" value={formatINR(sum.total_discounts)} />
        <PayCard label="Net Sales" value={formatINR(sum.net_sales)} highlight />
        <PayCard label="Tax Collected" value={formatINR(sum.tax_collected)} />
        <PayCard label="Refunds" value={formatINR(sum.total_refunds)} warn={Number(sum.total_refunds) > 0} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Category-wise Sales</h3>
          <table className="pos-table">
            <thead><tr><th>Category</th><th>Qty</th><th style={{ textAlign: 'right' }}>Revenue</th></tr></thead>
            <tbody>
              {(report?.by_category || []).map((c, idx) => (
                <tr key={idx}><td>{c.category}</td><td>{c.units_sold}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(c.revenue)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Size-wise Performance</h3>
          <table className="pos-table">
            <thead><tr><th>Size</th><th>Units</th><th style={{ textAlign: 'right' }}>Revenue</th></tr></thead>
            <tbody>
              {(report?.by_size || []).map((s, idx) => (
                <tr key={idx}><td><span className="badge badge-slate">{s.size}</span></td><td>{s.units_sold}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(s.revenue)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Cashier / Staff Leaderboard</h3>
          <table className="pos-table">
            <thead><tr><th>Cashier</th><th>Bills</th><th style={{ textAlign: 'right' }}>Sales</th></tr></thead>
            <tbody>
              {(report?.by_cashier || []).map((c, idx) => (
                <tr key={idx}><td>{c.cashier_name}</td><td>{c.bills}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(c.revenue)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function EmployeesView({ notify, isOnline = true }) {
  const [tab, setTab] = useState('portal'); // portal | logs
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    api.get('/pos/activity-logs')
      .then((lRes) => setLogs(lRes.data?.logs || []))
      .catch(() => setLogs([]));
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Employee & ID Card Management</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Centralized Shri Ram Clothings Staff Registry, CR80 ID Card Studio & Privilege Verification
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className={tab === 'portal' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setTab('portal')}>
            Employees & ID Cards
          </button>
          <button type="button" className={tab === 'logs' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setTab('logs')}>
            Activity Audit Log
          </button>
        </div>
      </div>

      {tab === 'portal' ? (
        <DesktopEmployeeIdPortal notify={notify} isOnline={isOnline} />
      ) : (
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 15, fontWeight: 800, marginBottom: 10 }}>Employee Activity Audit Log</h3>
          <table className="pos-table">
            <thead><tr><th>Actor</th><th>Action</th><th>Channel</th><th>Time</th></tr></thead>
            <tbody>
              {logs.slice(0, 50).map((l) => (
                <tr key={l.id}>
                  <td>{l.actor_name || `User #${l.actor_id || '-'}`}</td>
                  <td><strong>{l.action}</strong></td>
                  <td>{l.channel || 'pos'}</td>
                  <td style={{ fontSize: 11.5 }}>{new Date(l.created_at).toLocaleString('en-IN')}</td>
                </tr>
              ))}
              {!logs.length && (
                <tr><td colSpan={4} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No activity logs recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function DevicesView({ appInfo, notify }) {
  const [devices, setDevices] = useState([]);
  const [deviceName, setDeviceName] = useState('');

  const load = async () => {
    try {
      const res = await api.get('/pos/enterprise/devices');
      setDevices(res.data?.devices || []);
    } catch {
      notify('error', 'Failed to fetch POS terminals');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const registerCurrentTerminal = async (e) => {
    e.preventDefault();
    try {
      const tel = appInfo?.telemetry || {};
      const res = await api.post('/pos/enterprise/devices/auto-register', {
        ...tel,
        installation_id: tel.installation_id || appInfo?.installation_id || appInfo?.fingerprint,
        device_name: deviceName.trim() || `${appInfo?.hostname || 'WIN'}-POS`,
      });
      setDeviceName('');
      notify('success', `Registered ${res.data?.device?.device_code || 'terminal'} with Central Server!`);
      load();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Registration failed');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Multi-Device POS Terminal Registry</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Protected Installation ID: <strong>{appInfo?.installation_id || appInfo?.fingerprint}</strong> · Host: {appInfo?.hostname || 'Windows'}
          </div>
        </div>
        <form onSubmit={registerCurrentTerminal} style={{ display: 'flex', gap: 8 }}>
          <input className="input" style={{ width: 230 }} placeholder="Counter Name (e.g. Counter 1)" value={deviceName} onChange={(e) => setDeviceName(e.target.value)} />
          <button type="submit" className="btn btn-navy"><Plus size={14} /> Sync / Register PC</button>
        </form>
      </div>

      <div className="card" style={{ padding: 14 }}>
        <table className="pos-table">
          <thead><tr><th>Device ID</th><th>Device Name</th><th>Store / Counter</th><th>OS / App Version</th><th>Status</th><th>Last Seen</th></tr></thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.id}>
                <td><code><strong>{d.device_code || `DEV-${d.id}`}</strong></code></td>
                <td><strong>{d.device_name}</strong></td>
                <td>{[d.store_name, d.counter_name].filter(Boolean).join(' · ') || 'Unassigned'}</td>
                <td style={{ fontSize: 12 }}>{d.os_name || 'Windows'} · v{d.app_version || '1.0.0'}</td>
                <td>
                  <span className={`badge ${d.status === 'active' ? 'badge-green' : d.status === 'pending' ? 'badge-amber' : 'badge-red'}`}>
                    {d.status}
                  </span>
                </td>
                <td>{d.last_seen_at ? new Date(d.last_seen_at).toLocaleString('en-IN') : 'Never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SynchronizationView({ isOnline, deviceFingerprint, notify, onAfterSync }) {
  const [localQueue, setLocalQueue] = useState([]);
  const [serverLogs, setServerLogs] = useState([]);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    const q = await getOfflineQueue();
    setLocalQueue(q);
    if (isOnline) {
      try {
        const res = await api.get('/pos/sync/queue');
        setServerLogs(res.data?.queue || []);
      } catch {}
    }
  };

  useEffect(() => {
    load();
  }, [isOnline]);

  const triggerSync = async () => {
    if (!isOnline) return notify('error', 'Still offline — reconnect to internet first.');
    setSyncing(true);
    try {
      const res = await syncPendingOfflineQueue(deviceFingerprint);
      notify('success', `Synced ${res.synced} transaction(s). Conflicts: ${res.conflicts}.`);
      await load();
      onAfterSync && onAfterSync();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Batch sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Offline Queue & Real-Time Synchronization</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Encrypted DPAPI Offline Vault · Stock Conflict Detection · Idempotent Central Replay
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={async () => { await clearSyncedFromQueue(); load(); }}>Clear Synced</button>
          <button className="btn btn-navy" disabled={syncing || !isOnline} onClick={triggerSync}>
            <RefreshCw size={14} /> {syncing ? 'Syncing...' : 'Sync Pending Queue Now'}
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Local Encrypted Offline Transaction Queue ({localQueue.length})</h3>
        <table className="pos-table">
          <thead><tr><th>Local ID</th><th>Timestamp</th><th>Items</th><th>Total</th><th>Status</th><th>Detail / Action</th></tr></thead>
          <tbody>
            {localQueue.map((q) => (
              <tr key={q.local_id}>
                <td><code>{q.local_id.slice(0, 12)}</code></td>
                <td>{new Date(q.client_created_at).toLocaleString('en-IN')}</td>
                <td>{(q.payload?.items || []).map((i) => `${i.title} (${i.size})×${i.qty}`).join(', ')}</td>
                <td style={{ fontWeight: 700 }}>{formatINR(q.payload?.expected_total)}</td>
                <td>
                  <span className={`badge ${q.status === 'synced' ? 'badge-green' : q.status === 'conflict' ? 'badge-red' : 'badge-amber'}`}>
                    {q.status}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11.5, color: q.status === 'conflict' ? '#DC2626' : 'var(--text-muted)' }}>
                      {q.error_message || q.bill_no || 'Ready'}
                    </span>
                    <button className="btn btn-outline" style={{ padding: '3px 7px' }} onClick={async () => { await removeOfflineQueueItem(q.local_id); load(); }}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!localQueue.length && (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: 18 }}>No pending offline bills on this terminal.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Central Server Sync Audit History</h3>
        <table className="pos-table">
          <thead><tr><th>Idempotency Key</th><th>Status</th><th>Central Order</th><th>Message</th></tr></thead>
          <tbody>
            {serverLogs.slice(0, 20).map((s) => (
              <tr key={s.id}>
                <td><code>{String(s.idempotency_key || '').slice(0, 16)}</code></td>
                <td><span className={`badge ${s.status === 'done' || s.status === 'synced' ? 'badge-green' : 'badge-red'}`}>{s.status}</span></td>
                <td>{s.server_ref || s.order_id || '-'}</td>
                <td style={{ fontSize: 12 }}>{s.last_error || s.error_message || 'OK'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsView({
  settings,
  setSettings,
  deviceInfo,
  setDeviceInfo,
  appInfo,
  theme,
  setTheme,
  updateState,
  setUpdateState,
  onSettingsSynced,
  notify,
}) {
  const [printers, setPrinters] = useState([]);
  const [backendInput, setBackendInput] = useState(settings?.backendUrl || getApiBaseUrl());
  const [localUpdateInfo, setLocalUpdateInfo] = useState(null);
  const [logsPreview, setLogsPreview] = useState('');
  const [recentReleases, setRecentReleases] = useState([]);
  const updateInfo = updateState || localUpdateInfo;
  const pushUpdateInfo = (val) => {
    setLocalUpdateInfo(val);
    if (setUpdateState) setUpdateState(val);
  };

  // Store & POS Counter Billing Address state
  const [stores, setStores] = useState(settings?.stores || []);
  const [counters, setCounters] = useState(settings?.counters || []);
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [selectedCounterId, setSelectedCounterId] = useState('');
  const [createNewCounter, setCreateNewCounter] = useState(false);
  const [bindTerminal, setBindTerminal] = useState(true);
  const [savingAddr, setSavingAddr] = useState(false);

  const [storeForm, setStoreForm] = useState({
    store_name: '',
    store_address: '',
    store_city: '',
    store_state: '',
    store_pincode: '',
    store_phone: '',
    store_email: '',
  });
  const [counterForm, setCounterForm] = useState({
    counter_code: '',
    counter_name: '',
    counter_billing_address: '',
    counter_city: '',
    counter_state: '',
    counter_pincode: '',
    counter_phone: '',
  });

  const hydrateStoreFields = (stList, stId) => {
    const st = stList.find((s) => String(s.id) === String(stId));
    if (!st) return;
    setStoreForm({
      store_name: st.name || '',
      store_address: st.address || '',
      store_city: st.city || '',
      store_state: st.state || '',
      store_pincode: st.pincode || '',
      store_phone: st.phone || '',
      store_email: st.email || '',
    });
  };

  const hydrateCounterFields = (ctList, ctId) => {
    const ct = ctList.find((c) => String(c.id) === String(ctId));
    if (!ct) {
      setCounterForm({
        counter_code: '',
        counter_name: '',
        counter_billing_address: '',
        counter_city: '',
        counter_state: '',
        counter_pincode: '',
        counter_phone: '',
      });
      return;
    }
    setCounterForm({
      counter_code: ct.counter_code || '',
      counter_name: ct.counter_name || '',
      counter_billing_address: ct.billing_address || '',
      counter_city: ct.city || '',
      counter_state: ct.state || '',
      counter_pincode: ct.pincode || '',
      counter_phone: ct.phone || '',
    });
  };

  useEffect(() => {
    if (window.posDesktop) {
      window.posDesktop.listPrinters().then(setPrinters).catch(() => {});
    }
    const unsubUpdate = window.posDesktop?.onUpdateStatus
      ? window.posDesktop.onUpdateStatus((payload) => pushUpdateInfo(payload))
      : null;
    api.get('/pos/enterprise/releases').then((res) => {
      if (res.data?.releases) setRecentReleases(res.data.releases.slice(0, 6));
    }).catch(() => {});
    api.get('/pos/settings').then((res) => {
      const stList = res.data?.stores || [];
      const ctList = res.data?.counters || [];
      const curDev = res.data?.current_device || deviceInfo || {};
      setStores(stList);
      setCounters(ctList);

      const initialStoreId = String(curDev.store_id || settings?.active_store_id || stList[0]?.id || '');
      const initialCounterId = String(
        curDev.counter_id ||
        settings?.active_counter_id ||
        ctList.find((c) => String(c.store_id) === initialStoreId)?.id ||
        ''
      );
      setSelectedStoreId(initialStoreId);
      setSelectedCounterId(initialCounterId);
      if (initialStoreId) hydrateStoreFields(stList, initialStoreId);
      if (initialCounterId) hydrateCounterFields(ctList, initialCounterId);
    }).catch(() => {});
    return () => { unsubUpdate && unsubUpdate(); };
  }, []);

  const updateField = async (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await vault.set('pos_settings', next);
    notify('success', 'POS setting saved.');
  };

  const handleSaveStoreCounterAddress = async (e) => {
    e.preventDefault();
    if (!selectedStoreId) return notify('error', 'Select a store first.');
    if (createNewCounter && (!counterForm.counter_code.trim() || !counterForm.counter_name.trim())) {
      return notify('error', 'Counter Code and Counter Name are required to create a billing counter.');
    }
    setSavingAddr(true);
    try {
      const res = await api.put('/pos/settings/billing-address', {
        store_id: Number(selectedStoreId),
        ...storeForm,
        counter_id: !createNewCounter && selectedCounterId ? Number(selectedCounterId) : null,
        create_counter: createNewCounter,
        ...counterForm,
        assign_to_this_device: bindTerminal,
      });

      const stList = res.data?.stores || [];
      const ctList = res.data?.counters || [];
      const curDev = res.data?.current_device;
      setStores(stList);
      setCounters(ctList);
      setCreateNewCounter(false);

      const nextCounterId = String(
        curDev?.counter_id ||
        (createNewCounter
          ? ctList.find((c) => c.counter_code === counterForm.counter_code.trim().toUpperCase() && String(c.store_id) === String(selectedStoreId))?.id
          : selectedCounterId) ||
        ''
      );
      setSelectedCounterId(nextCounterId);
      hydrateStoreFields(stList, selectedStoreId);
      if (nextCounterId) hydrateCounterFields(ctList, nextCounterId);

      if (curDev && setDeviceInfo) {
        setDeviceInfo((prev) => ({ ...(prev || {}), ...curDev }));
      }

      const activeCt = ctList.find((c) => String(c.id) === String(nextCounterId));
      const activeSt = stList.find((s) => String(s.id) === String(selectedStoreId));
      const formattedCounterAddr = [
        activeCt?.billing_address || activeSt?.address,
        activeCt?.city || activeSt?.city,
        (activeCt?.state || activeSt?.state) && (activeCt?.pincode || activeSt?.pincode)
          ? `${activeCt?.state || activeSt?.state} - ${activeCt?.pincode || activeSt?.pincode}`
          : (activeCt?.state || activeSt?.state || activeCt?.pincode || activeSt?.pincode),
      ].filter(Boolean).join(', ');

      const nextSettings = {
        ...settings,
        stores: stList,
        counters: ctList,
        current_device: curDev || settings?.current_device || null,
        active_store_id: Number(selectedStoreId),
        active_store_name: activeSt?.name || storeForm.store_name,
        active_counter_id: nextCounterId ? Number(nextCounterId) : null,
        active_counter_name: activeCt ? `${activeCt.counter_code} — ${activeCt.counter_name}` : settings?.active_counter_name,
        active_counter_billing_address: curDev?.effective_billing_address || formattedCounterAddr,
      };
      setSettings(nextSettings);
      await vault.set('pos_settings', nextSettings);
      onSettingsSynced && onSettingsSynced();
      notify('success', 'Store & Billing Counter addresses saved and synced to Customer Invoices.');
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to save billing address settings');
    } finally {
      setSavingAddr(false);
    }
  };

  const storeCounters = counters.filter((c) => !selectedStoreId || String(c.store_id) === String(selectedStoreId));

  const testPrint = async () => {
    if (!window.posDesktop) return;
    const html = buildThermalReceiptHtml({
      sale: {
        bill_no: 'TEST-PRINT-001',
        customer_name: 'Printer Test',
        subtotal: 999,
        tax_amount: 0,
        total: 999,
        payment_method: 'cash',
      },
      items: [{ title: 'Shri Ram Clothings Test Item', size: 'L', qty: 1, price: 999, line_total: 999 }],
      settings,
      deviceInfo,
      cashierName: 'System Test',
    });
    const res = await window.posDesktop.previewHtml({ html, pageType: 'thermal80' });
    if (res.success) notify('info', 'Print preview opened.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* STORE & POS BILLING COUNTER ADDRESS SETTINGS */}
      <form onSubmit={handleSaveStoreCounterAddress} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MapPin size={17} style={{ color: '#1D63EB' }} /> Store &amp; POS Billing Counter Address Settings
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Configure separate billing addresses for every Store and every POS Counter. Shown on Billing Counter &amp; Customer Invoices (PDF, Email &amp; Receipt).
            </div>
          </div>
          <button type="submit" disabled={savingAddr} className="btn btn-navy">
            <Save size={14} /> {savingAddr ? 'Saving...' : 'Save Store & Counter Address'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {/* LEFT: Store Address */}
          <div style={{ padding: 12, background: 'var(--bg-subtle)', borderRadius: 10, border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Store size={14} /> Store / Branch Details
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Select Store</label>
              <select
                className="select"
                value={selectedStoreId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedStoreId(id);
                  hydrateStoreFields(stores, id);
                  const firstCt = counters.find((c) => String(c.store_id) === String(id));
                  setSelectedCounterId(firstCt ? String(firstCt.id) : '');
                  hydrateCounterFields(counters, firstCt ? String(firstCt.id) : '');
                }}
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.store_code || `Store #${s.id}`})</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Store Name</label>
                <input className="input" value={storeForm.store_name} onChange={(e) => setStoreForm({ ...storeForm, store_name: e.target.value })} placeholder="Shri Ram Clothings - Main Store" />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Store Phone</label>
                <input className="input" value={storeForm.store_phone} onChange={(e) => setStoreForm({ ...storeForm, store_phone: e.target.value })} placeholder="+91 79846 26447" />
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Store Street / Shop Address</label>
              <input className="input" value={storeForm.store_address} onChange={(e) => setStoreForm({ ...storeForm, store_address: e.target.value })} placeholder="Shop No / Market / Street..." />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.8fr', gap: 8 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>City</label>
                <input className="input" value={storeForm.store_city} onChange={(e) => setStoreForm({ ...storeForm, store_city: e.target.value })} placeholder="Bharuch" />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>State</label>
                <input className="input" value={storeForm.store_state} onChange={(e) => setStoreForm({ ...storeForm, store_state: e.target.value })} placeholder="Gujarat" />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Pincode</label>
                <input className="input" value={storeForm.store_pincode} onChange={(e) => setStoreForm({ ...storeForm, store_pincode: e.target.value })} placeholder="392001" />
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Store Email</label>
              <input type="email" className="input" value={storeForm.store_email} onChange={(e) => setStoreForm({ ...storeForm, store_email: e.target.value })} placeholder="support@shriramclothings.in" />
            </div>
          </div>

          {/* RIGHT: Per-Counter Billing Address */}
          <div style={{ padding: 12, background: 'var(--bg-subtle)', borderRadius: 10, border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Monitor size={14} /> Billing Counter Address (Per Counter)
              </span>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '3px 8px', fontSize: 11 }}
                onClick={() => {
                  const next = !createNewCounter;
                  setCreateNewCounter(next);
                  if (next) {
                    setCounterForm({
                      counter_code: '',
                      counter_name: '',
                      counter_billing_address: storeForm.store_address || '',
                      counter_city: storeForm.store_city || '',
                      counter_state: storeForm.store_state || '',
                      counter_pincode: storeForm.store_pincode || '',
                      counter_phone: storeForm.store_phone || '',
                    });
                  } else if (selectedCounterId) {
                    hydrateCounterFields(counters, selectedCounterId);
                  }
                }}
              >
                {createNewCounter ? 'Select Existing Counter' : '+ New Billing Counter'}
              </button>
            </div>

            {!createNewCounter ? (
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Select POS Billing Counter</label>
                <select
                  className="select"
                  value={selectedCounterId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCounterId(id);
                    hydrateCounterFields(counters, id);
                  }}
                >
                  <option value="">-- Use Store Default Address Only --</option>
                  {storeCounters.map((c) => (
                    <option key={c.id} value={c.id}>{c.counter_code} — {c.counter_name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>New Counter Code *</label>
                  <input className="input" value={counterForm.counter_code} onChange={(e) => setCounterForm({ ...counterForm, counter_code: e.target.value })} placeholder="CTR-01" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Counter Name *</label>
                  <input className="input" value={counterForm.counter_name} onChange={(e) => setCounterForm({ ...counterForm, counter_name: e.target.value })} placeholder="Ground Floor Counter 1" />
                </div>
              </div>
            )}

            {!createNewCounter && selectedCounterId && (
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Counter Display Name</label>
                  <input className="input" value={counterForm.counter_name} onChange={(e) => setCounterForm({ ...counterForm, counter_name: e.target.value })} placeholder="Counter 01 - Menswear" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Counter Phone</label>
                  <input className="input" value={counterForm.counter_phone} onChange={(e) => setCounterForm({ ...counterForm, counter_phone: e.target.value })} placeholder="Counter contact number" />
                </div>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Counter-Specific Billing Address</label>
              <input
                className="input"
                value={counterForm.counter_billing_address}
                onChange={(e) => setCounterForm({ ...counterForm, counter_billing_address: e.target.value })}
                placeholder="Floor / Desk / Wing / Separate Counter Address..."
                disabled={!createNewCounter && !selectedCounterId}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.8fr', gap: 8 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Counter City</label>
                <input className="input" value={counterForm.counter_city} onChange={(e) => setCounterForm({ ...counterForm, counter_city: e.target.value })} placeholder="Bharuch" disabled={!createNewCounter && !selectedCounterId} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Counter State</label>
                <input className="input" value={counterForm.counter_state} onChange={(e) => setCounterForm({ ...counterForm, counter_state: e.target.value })} placeholder="Gujarat" disabled={!createNewCounter && !selectedCounterId} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Pincode</label>
                <input className="input" value={counterForm.counter_pincode} onChange={(e) => setCounterForm({ ...counterForm, counter_pincode: e.target.value })} placeholder="392001" disabled={!createNewCounter && !selectedCounterId} />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginTop: 2, cursor: 'pointer' }}>
              <input type="checkbox" checked={bindTerminal} onChange={(e) => setBindTerminal(e.target.checked)} />
              Assign this POS Terminal ({deviceInfo?.device_code || appInfo?.fingerprint || 'Current Device'}) to selected Store &amp; Billing Counter
            </label>
          </div>
        </div>
      </form>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 16, fontWeight: 800 }}>Hardware, Printers & Billing Configuration</h2>
        <div>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Default Thermal Receipt Printer</label>
          <select className="select" value={settings?.thermal_printer || ''} onChange={(e) => updateField({ thermal_printer: e.target.value })}>
            <option value="">Windows System Default Printer</option>
            {printers.map((p) => (
              <option key={p.name} value={p.name}>{p.displayName || p.name} ({p.status === 0 ? 'Ready' : 'Status ' + p.status})</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Receipt Paper Width</label>
            <select className="select" value={settings?.receipt_width || '80mm'} onChange={(e) => updateField({ receipt_width: e.target.value })}>
              <option value="80mm">80mm Thermal Roll</option>
              <option value="58mm">58mm Thermal Roll</option>
              <option value="a4">A4 Laser / Inkjet</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Print Copies</label>
            <input type="number" min={1} max={5} className="input" value={settings?.print_copies || 1} onChange={(e) => updateField({ print_copies: Number(e.target.value) })} />
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={Boolean(settings?.auto_print)} onChange={(e) => updateField({ auto_print: e.target.checked })} />
          Auto-print receipt on sale completion
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={Boolean(settings?.auto_open_drawer)} onChange={(e) => updateField({ auto_open_drawer: e.target.checked })} />
          Auto-kick cash drawer on cash sales
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={settings?.auto_email_invoice !== false} onChange={(e) => updateField({ auto_email_invoice: e.target.checked })} />
          Auto-email central PDF invoice when customer email is present
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={Boolean(settings?.auto_whatsapp_invoice)} onChange={(e) => updateField({ auto_whatsapp_invoice: e.target.checked })} />
          Auto-dispatch WhatsApp invoice when phone is provided
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-navy" onClick={testPrint}><Printer size={14} /> Test Print Preview</button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={async () => {
              if (window.posDesktop) {
                const r = await window.posDesktop.kickCashDrawer({ deviceName: settings?.thermal_printer || '' });
                notify('info', r.message);
              }
            }}
          >
            Test Cash Drawer Kick
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 16, fontWeight: 800 }}>Application, Theme &amp; Central Connection</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Theme Mode:</span>
          <button type="button" className={theme === 'light' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setTheme('light')}><Sun size={14} /> Light</button>
          <button type="button" className={theme === 'dark' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setTheme('dark')}><Moon size={14} /> Dark</button>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Central Website Backend URL</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="input" value={backendInput} onChange={(e) => setBackendInput(e.target.value)} />
            <button
              type="button"
              className="btn btn-navy"
              onClick={() => {
                setApiBaseUrl(backendInput);
                updateField({ backendUrl: backendInput });
              }}
            >
              <Server size={14} /> Save
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: 11, padding: '4px 10px' }}
              onClick={() => {
                setBackendInput(DEFAULT_CLOUD_BACKEND);
                setApiBaseUrl(DEFAULT_CLOUD_BACKEND);
                updateField({ backendUrl: DEFAULT_CLOUD_BACKEND });
              }}
            >
              Use Online Production Cloud
            </button>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: 11, padding: '4px 10px' }}
              onClick={() => {
                setBackendInput(DEFAULT_LOCAL_BACKEND);
                setApiBaseUrl(DEFAULT_LOCAL_BACKEND);
                updateField({ backendUrl: DEFAULT_LOCAL_BACKEND });
              }}
            >
              Use Localhost:5000
            </button>
          </div>
        </div>

        <div style={{ padding: 10, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <div><strong>Installed Version:</strong> v{appInfo?.version || '1.0.12'}</div>
          <div><strong>DPAPI Vault:</strong> {appInfo?.encryptionAvailable ? 'Enabled' : 'Fallback'}</div>
          <div style={{ gridColumn: '1 / -1' }}><strong>Terminal Fingerprint:</strong> {appInfo?.fingerprint || 'DESKTOP'}</div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={async () => {
              if (window.posDesktop) setLogsPreview(await window.posDesktop.readLogs());
            }}
          >
            View Desktop Logs
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => window.posDesktop && window.posDesktop.openLogsFolder()}
          >
            <FolderOpen size={14} /> Open Logs Folder
          </button>
        </div>

        {logsPreview && (
          <pre style={{ fontSize: 10.5, maxHeight: 140, overflow: 'auto', background: '#111317', color: '#E5E7EB', padding: 10, borderRadius: 8 }}>
            {logsPreview}
          </pre>
        )}
      </div>
      </div>

      {/* DEDICATED ONLINE SOFTWARE UPDATES & RELEASE CENTER SECTION */}
      <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cloud size={18} /> Software Updates &amp; Online Release Center (OTA)
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Direct online updates from Shri Ram Clothings Cloud ({String(backendInput || getApiBaseUrl()).replace(/\/api\/?$/i, '')}) · Works across every registered store terminal
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-navy"
              disabled={updateInfo?.status === 'checking' || updateInfo?.status === 'downloading'}
              onClick={async () => {
                const origin = String(backendInput || getApiBaseUrl()).replace(/\/api\/?$/i, '').replace(/\/+$/, '');
                pushUpdateInfo({ status: 'checking', origin, message: `Checking ${origin} for newer releases...` });
                try {
                  if (window.posDesktop?.checkUpdates) {
                    const res = await window.posDesktop.checkUpdates({ backendUrl: origin });
                    pushUpdateInfo(res);
                    if (res?.status === 'up_to_date') notify('info', `POS is up to date (v${appInfo?.version || '1.0.12'}).`);
                    if (res?.status === 'available') notify('success', `New POS release v${res.version} is available!`);
                  } else {
                    const r = await api.get('/pos-releases/latest');
                    const rel = r.data?.release;
                    pushUpdateInfo(
                      rel && rel.version !== (appInfo?.version || '1.0.12')
                        ? {
                            status: 'available',
                            version: rel.version,
                            releaseNumber: rel.release_number,
                            releaseNotes: rel.release_notes,
                            fileSizeBytes: Number(rel.file_size_bytes || 0),
                            downloadUrl: rel.setup_download_url,
                            origin,
                            message: `Update v${rel.version} is available online.`,
                          }
                        : { status: 'up_to_date', version: appInfo?.version || '1.0.12', origin, message: 'You are on the latest version.' }
                    );
                  }
                  const relRes = await api.get('/pos/enterprise/releases').catch(() => null);
                  if (relRes?.data?.releases) setRecentReleases(relRes.data.releases.slice(0, 5));
                } catch (err) {
                  pushUpdateInfo({ status: 'error', origin, message: err?.message || 'Unable to check updates online' });
                }
              }}
            >
              <RefreshCw size={14} /> {updateInfo?.status === 'checking' ? 'Checking Online...' : 'Check for Updates'}
            </button>

            {['available', 'portable_update_available'].includes(updateInfo?.status) && (
              <button
                type="button"
                className="btn btn-gold"
                onClick={async () => {
                  const origin = String(backendInput || getApiBaseUrl()).replace(/\/api\/?$/i, '').replace(/\/+$/, '');
                  if (window.posDesktop?.downloadUpdate) {
                    const r = await window.posDesktop.downloadUpdate({
                      backendUrl: origin,
                      version: updateInfo.version,
                      downloadUrl: updateInfo.downloadUrl,
                    });
                    if (r && r.ok === false && r.message) notify('error', r.message);
                  } else if (updateInfo.downloadUrl) {
                    window.open(updateInfo.downloadUrl, '_blank');
                  }
                }}
              >
                <Download size={14} /> Download Update (v{updateInfo.version})
              </button>
            )}

            {updateInfo?.status === 'downloaded' && (
              <button
                type="button"
                className="btn btn-green"
                onClick={() => window.posDesktop && window.posDesktop.installUpdate()}
              >
                <CheckCircle2 size={14} /> Update App &amp; Restart Now (v{updateInfo.version})
              </button>
            )}
          </div>
        </div>

        {/* Status Summary Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
          <div style={{ padding: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Current App Version</div>
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>v{appInfo?.version || '1.0.12'}</div>
          </div>
          <div style={{ padding: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Latest Server Release</div>
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
              {updateInfo?.version ? `v${updateInfo.version}` : 'Click Check'}
            </div>
          </div>
          <div style={{ padding: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Release ID</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{updateInfo?.releaseNumber || '—'}</div>
          </div>
          <div style={{ padding: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Update Status</div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 4, textTransform: 'capitalize', color: updateInfo?.status === 'error' ? '#DC2626' : updateInfo?.status === 'downloaded' ? '#16A34A' : 'var(--text-primary)' }}>
              {String(updateInfo?.status || 'idle').replace(/_/g, ' ')}
            </div>
          </div>
        </div>

        {/* Dynamic Status, Progress & Release Notes Panel */}
        {updateInfo && (
          <div
            style={{
              fontSize: 13,
              padding: 14,
              border: '1px solid var(--border-color)',
              background:
                updateInfo.status === 'downloaded'
                  ? '#DCFCE7'
                  : updateInfo.status === 'error'
                  ? '#FEE2E2'
                  : updateInfo.status === 'available'
                  ? '#FEF9EE'
                  : 'var(--bg-subtle)',
              color:
                updateInfo.status === 'downloaded'
                  ? '#166534'
                  : updateInfo.status === 'error'
                  ? '#991B1B'
                  : '#111317',
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontWeight: 700 }}>
                {updateInfo.message || 'Status updated.'}
              </div>
              {Number(updateInfo.fileSizeBytes || 0) > 0 && (
                <span className="badge badge-slate">
                  Installer Size: {(Number(updateInfo.fileSizeBytes) / (1024 * 1024)).toFixed(1)} MB
                </span>
              )}
            </div>

            {updateInfo.releaseNotes && ['available', 'downloaded', 'downloading'].includes(updateInfo.status) && (
              <div style={{ fontSize: 12, opacity: 0.9, whiteSpace: 'pre-wrap' }}>
                <strong>Release Notes:</strong> {String(updateInfo.releaseNotes)}
              </div>
            )}

            {updateInfo.status === 'downloading' && typeof updateInfo.percent === 'number' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ width: '100%', height: 8, background: 'rgba(0,0,0,0.1)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, updateInfo.percent)}%`, height: '100%', background: '#111317', transition: 'width 0.2s' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#4B5563' }}>
                  <span>
                    {updateInfo.total > 0
                      ? `${(Number(updateInfo.transferred || 0) / (1024 * 1024)).toFixed(1)} MB / ${(Number(updateInfo.total) / (1024 * 1024)).toFixed(1)} MB`
                      : 'Downloading...'}
                  </span>
                  <span>
                    {updateInfo.bytesPerSecond > 0
                      ? `${(updateInfo.bytesPerSecond / (1024 * 1024)).toFixed(2)} MB/s`
                      : `${updateInfo.percent}%`}
                  </span>
                </div>
              </div>
            )}

            {updateInfo.downloadUrl && ['available', 'portable_update_available'].includes(updateInfo.status) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                <button
                  type="button"
                  className="btn btn-gold"
                  style={{ fontSize: 12, padding: '6px 14px' }}
                  onClick={async () => {
                    const origin = String(backendInput || getApiBaseUrl()).replace(/\/api\/?$/i, '').replace(/\/+$/, '');
                    if (window.posDesktop?.downloadUpdate) {
                      await window.posDesktop.downloadUpdate({
                        backendUrl: origin,
                        version: updateInfo.version,
                        downloadUrl: updateInfo.downloadUrl,
                      });
                    }
                  }}
                >
                  <Download size={13} /> Download &amp; Prepare Update
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ fontSize: 12, padding: '6px 12px', background: '#FFFFFF' }}
                  onClick={() => {
                    if (window.posDesktop?.openExternal) window.posDesktop.openExternal(updateInfo.downloadUrl);
                    else window.open(updateInfo.downloadUrl, '_blank');
                  }}
                >
                  <ExternalLink size={13} /> Open Direct .EXE Download
                </button>
              </div>
            )}

            {updateInfo.status === 'downloaded' && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-green"
                  style={{ fontSize: 12.5, padding: '7px 16px' }}
                  onClick={() => window.posDesktop && window.posDesktop.installUpdate()}
                >
                  <ShieldCheck size={15} /> Update App &amp; Restart Now
                </button>
              </div>
            )}
          </div>
        )}

        {recentReleases.length > 0 && (
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--text-secondary)' }}>
              Recent Online POS Releases
            </div>
            <div className="table-wrap">
              <table className="pos-table">
                <thead>
                  <tr>
                    <th>Release</th>
                    <th>Version</th>
                    <th>Notes</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentReleases.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.release_number || `REL-${r.id}`}</strong></td>
                      <td>v{r.version}</td>
                      <td style={{ maxWidth: 340, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r.release_notes || 'POS Release'}
                      </td>
                      <td>
                        <span className={`badge ${r.is_active ? 'badge-green' : 'badge-slate'}`}>
                          {r.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PayCard({ label, value, warn = false, highlight = false }) {
  return (
    <div
      className="card"
      style={{
        padding: 12,
        border: highlight ? '2px solid #0F2143' : warn ? '1px solid #FCA5A5' : '1px solid var(--border-color)',
      }}
    >
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: warn ? '#DC2626' : 'var(--text-primary)', marginTop: 4 }}>{value}</div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  FileText, Printer, Download, Search, ScanLine, RefreshCw, PackageCheck,
  RotateCcw, BarChart3, Settings as SettingsIcon, History, X, CheckSquare,
  Square, Mail, Archive, Truck, AlertCircle, ShieldCheck, Ban, Eye,
  Plus, FileSpreadsheet, CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { OrderDocsService } from '../services/orderDocsService';
import InvoicePreviewModal from './InvoicePreviewModal';

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDateTime = (d) => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const WORKFLOW_STAGES = [
  'new_order', 'confirmed', 'payment_verified', 'invoice_generated',
  'processing', 'picking', 'packing', 'packing_verified',
  'label_generated', 'ready_for_dispatch', 'dispatched', 'in_transit',
  'out_for_delivery', 'delivered', 'cancelled',
];

const STAGE_LABEL = (s) => String(s || 'new_order').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const STAGE_BADGE = {
  new_order: 'bg-slate-100 text-slate-700',
  confirmed: 'bg-blue-100 text-blue-800',
  payment_verified: 'bg-indigo-100 text-indigo-800',
  invoice_generated: 'bg-violet-100 text-violet-800',
  processing: 'bg-sky-100 text-sky-800',
  picking: 'bg-cyan-100 text-cyan-800',
  packing: 'bg-amber-100 text-amber-800',
  packing_verified: 'bg-amber-200 text-amber-900',
  label_generated: 'bg-teal-100 text-teal-800',
  ready_for_dispatch: 'bg-lime-100 text-lime-800',
  dispatched: 'bg-orange-100 text-orange-800',
  in_transit: 'bg-orange-200 text-orange-900',
  out_for_delivery: 'bg-yellow-100 text-yellow-900',
  delivered: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-rose-100 text-rose-800',
  refunded: 'bg-purple-100 text-purple-800',
};

const DOC_LABEL = {
  tax_invoice: 'Tax Invoice',
  retail_invoice: 'Invoice',
  packing_slip: 'Packing Slip',
  shipping_label: 'Shipping Label',
  credit_note: 'Credit Note',
  debit_note: 'Debit Note',
  payment_receipt: 'Payment Receipt',
};

export default function OrderDocsCentre() {
  const [subTab, setSubTab] = useState('orders'); // orders | returns | reports | settings | audit
  const [loading, setLoading] = useState(false);

  // Dashboard & Orders
  const [kpis, setKpis] = useState({});
  const [orders, setOrders] = useState([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: '', stage: '', payment_status: '', invoice_status: '', from: '', to: '' });
  const [activeKpi, setActiveKpi] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkStage, setBulkStage] = useState('processing');
  const [scanInput, setScanInput] = useState('');

  // Detail Drawer & Invoice Preview
  const [detail, setDetail] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [stageForm, setStageForm] = useState({ to_stage: 'confirmed', courier_name: '', tracking_number: '', cod_collected_amount: '', payment_status: '', note: '' });
  const [creditForm, setCreditForm] = useState({ open: false, refund_amount: '', reason: '' });
  const [returnForm, setReturnForm] = useState({ open: false, request_type: 'return', reason: '', refund_amount: '' });

  // Returns
  const [returnsList, setReturnsList] = useState([]);

  // Reports
  const [reportType, setReportType] = useState('sales');
  const [reportDates, setReportDates] = useState({ from: '', to: '' });
  const [reportRows, setReportRows] = useState([]);

  // Invoice Settings
  const [settingsForm, setSettingsForm] = useState(null);
  const [termsText, setTermsText] = useState('');

  // Audit
  const [auditLogs, setAuditLogs] = useState([]);

  const loadDashboardAndOrders = useCallback(async (customFilters = filters, p = page) => {
    setLoading(true);
    try {
      const [dRes, oRes] = await Promise.all([
        OrderDocsService.getDashboard({ from: customFilters.from || undefined, to: customFilters.to || undefined }),
        OrderDocsService.getOrders({
          search: customFilters.search || undefined,
          stage: customFilters.stage || undefined,
          payment_status: customFilters.payment_status || undefined,
          invoice_status: customFilters.invoice_status || undefined,
          from: customFilters.from || undefined,
          to: customFilters.to || undefined,
          page: p,
          limit: 25,
        }),
      ]);
      setKpis(dRes.kpis || {});
      setOrders(oRes.orders || []);
      setTotalOrders(oRes.total || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Order & Docs Centre');
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  const loadOrderDetail = async (orderId) => {
    try {
      const res = await OrderDocsService.getOrderDetail(orderId);
      setDetail(res);
      setStageForm({
        to_stage: res.order.fulfillment_stage || 'new_order',
        courier_name: res.order.courier_name || '',
        tracking_number: res.order.tracking_number || '',
        cod_collected_amount: res.order.cod_collected_amount ?? '',
        payment_status: res.order.payment_status || 'pending',
        note: '',
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load order details');
    }
  };

  useEffect(() => {
    if (subTab === 'orders') loadDashboardAndOrders(filters, page);
    if (subTab === 'returns') {
      OrderDocsService.getReturns().then((r) => setReturnsList(r.returns || [])).catch(() => toast.error('Failed to load returns'));
    }
    if (subTab === 'settings') {
      OrderDocsService.getSettings().then((r) => {
        setSettingsForm(r.settings);
        setTermsText((r.settings?.terms_json || []).join('\n'));
      }).catch(() => toast.error('Failed to load invoice settings'));
    }
    if (subTab === 'audit') {
      OrderDocsService.getAuditLogs(120).then((r) => setAuditLogs(r.logs || [])).catch(() => toast.error('Failed to load audit logs'));
    }
  }, [subTab]);

  // All 15 clickable KPI cards
  const KPI_CARDS = [
    { key: 'total', label: 'Total Orders', val: kpis.total_orders ?? 0, apply: { stage: '', invoice_status: '' } },
    { key: 'new', label: 'New Orders', val: kpis.new_orders ?? 0, apply: { stage: 'new_order', invoice_status: '' } },
    { key: 'pend_conf', label: 'Pending Confirm', val: kpis.pending_confirmation ?? 0, apply: { stage: 'pending_confirmation', invoice_status: '' } },
    { key: 'confirmed', label: 'Confirmed', val: kpis.confirmed_orders ?? 0, apply: { stage: 'confirmed_group', invoice_status: '' } },
    { key: 'processing', label: 'Processing', val: kpis.processing_orders ?? 0, apply: { stage: 'processing_group', invoice_status: '' } },
    { key: 'pend_inv', label: 'Pending Invoices', val: kpis.pending_invoices ?? 0, apply: { stage: '', invoice_status: 'pending' }, tone: 'amber' },
    { key: 'inv_gen', label: 'Invoices Generated', val: kpis.invoices_generated ?? 0, apply: { stage: '', invoice_status: 'generated' }, tone: 'navy' },
    { key: 'pend_pack', label: 'Pending Packing', val: kpis.pending_packing ?? 0, apply: { stage: 'pending_packing', invoice_status: '' } },
    { key: 'ready', label: 'Ready to Dispatch', val: kpis.ready_for_dispatch ?? 0, apply: { stage: 'ready_group', invoice_status: '' } },
    { key: 'dispatched', label: 'Dispatched', val: kpis.dispatched_orders ?? 0, apply: { stage: 'dispatched', invoice_status: '' } },
    { key: 'transit', label: 'In-Transit', val: kpis.in_transit_orders ?? 0, apply: { stage: 'in_transit_group', invoice_status: '' } },
    { key: 'delivered', label: 'Delivered', val: kpis.delivered_orders ?? 0, apply: { stage: 'delivered', invoice_status: '' }, tone: 'emerald' },
    { key: 'cancelled', label: 'Cancelled', val: kpis.cancelled_orders ?? 0, apply: { stage: 'cancelled', invoice_status: '' }, tone: 'rose' },
    { key: 'returns', label: 'Return Requests', val: kpis.return_requests ?? 0, tab: 'returns', tone: 'amber' },
    { key: 'refunds', label: 'Refund Requests', val: kpis.refund_requests ?? 0, tab: 'returns', tone: 'purple' },
  ];

  const handleKpiClick = (card) => {
    if (card.tab) { setSubTab(card.tab); return; }
    setActiveKpi(card.key);
    const next = { ...filters, ...card.apply };
    setFilters(next);
    setPage(1);
    loadDashboardAndOrders(next, 1);
  };

  const handleScan = async (e) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    try {
      const res = await OrderDocsService.scanLookup(scanInput.trim());
      toast.success(`Found Order #${res.match.order_id}`);
      setScanInput('');
      await loadOrderDetail(res.match.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'No matching barcode/invoice found');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === orders.length) setSelectedIds([]);
    else setSelectedIds(orders.map((o) => o.id));
  };

  const handleBulkGenerate = async (docType) => {
    if (!selectedIds.length) return;
    if (!confirm(`Generate ${DOC_LABEL[docType] || docType} for ${selectedIds.length} selected order(s)?`)) return;
    try {
      const res = await OrderDocsService.bulkGenerate(selectedIds, docType);
      const okCount = res.results.filter((r) => r.ok).length;
      toast.success(`Processed ${okCount}/${res.processed} documents`);
      loadDashboardAndOrders(filters, page);
    } catch {
      toast.error('Bulk generation failed');
    }
  };

  const handleBulkZip = async (docType) => {
    if (!selectedIds.length) return;
    const t = toast.loading('Building ZIP archive...');
    try {
      await OrderDocsService.bulkDownloadZip(selectedIds, docType);
      toast.success('ZIP archive downloaded!', { id: t });
    } catch {
      toast.error('Failed to build ZIP archive', { id: t });
    }
  };

  const handleBulkStage = async () => {
    if (!selectedIds.length) return;
    if (!confirm(`Advance ${selectedIds.length} selected order(s) to "${STAGE_LABEL(bulkStage)}"?`)) return;
    try {
      const res = await OrderDocsService.bulkStage(selectedIds, bulkStage);
      toast.success(`Updated ${res.updated.length} order(s)` + (res.rejected.length ? ` · ${res.rejected.length} skipped (invalid transition)` : ''));
      setSelectedIds([]);
      loadDashboardAndOrders(filters, page);
    } catch {
      toast.error('Bulk stage update failed');
    }
  };

  const handleGenerateSingle = async (orderId, docType, opts = {}) => {
    try {
      const res = await OrderDocsService.generateDoc(orderId, { doc_type: docType, ...opts });
      toast.success(res.message);
      setPreviewDoc(res.document);
      if (detail?.order?.id === orderId) loadOrderDetail(orderId);
      loadDashboardAndOrders(filters, page);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Document generation failed');
    }
  };

  const handleQuickPreview = async (order) => {
    try {
      const res = await OrderDocsService.generateDoc(order.id, { doc_type: 'invoice' });
      setPreviewDoc(res.document);
      if (res.created) loadDashboardAndOrders(filters, page);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not open invoice');
    }
  };

  const handleUpdateStage = async (e) => {
    e.preventDefault();
    if (!detail?.order?.id) return;
    try {
      const res = await OrderDocsService.updateStage(detail.order.id, stageForm);
      toast.success(res.message + (res.auto_invoice ? ` · Auto-issued ${res.auto_invoice.doc_number}` : ''));
      await loadOrderDetail(detail.order.id);
      loadDashboardAndOrders(filters, page);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Stage update failed');
    }
  };

  const handleCancelDoc = async (docId) => {
    const reason = prompt('Reason for cancelling this document? (Issued financial docs are never deleted.)');
    if (!reason) return;
    try {
      const res = await OrderDocsService.cancelDoc(docId, reason);
      toast.success(res.message);
      if (detail?.order?.id) loadOrderDetail(detail.order.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel');
    }
  };

  const handleCreateReturn = async (e) => {
    e.preventDefault();
    try {
      await OrderDocsService.createReturn(detail.order.id, {
        request_type: returnForm.request_type,
        reason: returnForm.reason,
        refund_amount: returnForm.refund_amount || detail.order.total,
      });
      toast.success('Return / Refund request logged');
      setReturnForm({ open: false, request_type: 'return', reason: '', refund_amount: '' });
      loadOrderDetail(detail.order.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create return request');
    }
  };

  const handleReturnAction = async (retId, status, extra = {}) => {
    try {
      const res = await OrderDocsService.updateReturn(retId, { status, ...extra });
      toast.success(`Status updated to ${STAGE_LABEL(status)}` + (res.credit_note ? ` · Credit Note ${res.credit_note.doc_number} issued!` : ''));
      const r = await OrderDocsService.getReturns();
      setReturnsList(r.returns || []);
      if (res.credit_note) setPreviewDoc(res.credit_note);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const handleRunReport = async () => {
    try {
      const res = await OrderDocsService.getReport({ type: reportType, ...reportDates });
      setReportRows(res.rows || []);
      toast.success(`Loaded ${res.count} row(s)`);
    } catch {
      toast.error('Failed to load report');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...settingsForm,
        terms_json: termsText.split('\n').map((s) => s.trim()).filter(Boolean),
      };
      const res = await OrderDocsService.saveSettings(payload);
      setSettingsForm(res.settings);
      toast.success('Invoice configuration saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-[#ECE9F0]">
        <div className="flex flex-wrap gap-1">
          {[
            { id: 'orders', label: 'Orders & Invoices', Icon: FileText },
            { id: 'returns', label: 'Returns & Refunds', Icon: RotateCcw },
            { id: 'reports', label: 'Reports & Exports', Icon: BarChart3 },
            { id: 'settings', label: 'Invoice Settings', Icon: SettingsIcon },
            { id: 'audit', label: 'Audit Logs', Icon: History },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                subTab === id ? 'bg-[#0F2142] text-white shadow-sm' : 'text-[#4A4356] hover:bg-[#F3F4F6]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <div className="text-[11px] font-bold text-[#6B6478] pr-2">
          Gross Sales: <span className="text-[#0F2142] font-extrabold">{money(kpis.gross_sales)}</span>
        </div>
      </div>

      {/* ═══ TAB 1: DASHBOARD & ORDERS ══════════════════════════════════════ */}
      {subTab === 'orders' && (
        <div className="space-y-4">
          {/* 15 Clickable KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {KPI_CARDS.map((c) => {
              const active = activeKpi === c.key;
              const toneCls =
                c.tone === 'navy' ? 'border-[#0F2142]/25 bg-[#F2F5FA]' :
                c.tone === 'emerald' ? 'border-emerald-200 bg-emerald-50/60' :
                c.tone === 'amber' ? 'border-amber-200 bg-amber-50/60' :
                c.tone === 'rose' ? 'border-rose-200 bg-rose-50/60' :
                c.tone === 'purple' ? 'border-purple-200 bg-purple-50/60' :
                'border-[#ECE9F0] bg-white';
              return (
                <button
                  key={c.key}
                  onClick={() => handleKpiClick(c)}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer hover:shadow-md ${toneCls} ${active ? 'ring-2 ring-[#0F2142]' : ''}`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[#5B5566] truncate">{c.label}</p>
                  <p className="text-xl font-black text-[#0F2142] mt-0.5">{c.val}</p>
                </button>
              );
            })}
          </div>

          {/* Search, Barcode Scanner & Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-[#ECE9F0] p-4 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              <form
                onSubmit={(e) => { e.preventDefault(); setPage(1); loadDashboardAndOrders(filters, 1); }}
                className="lg:col-span-5 flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#8E8799] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    placeholder="Search Order ID, Invoice No, Customer, Phone, SKU, AWB..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#DCD7E5] text-xs outline-none focus:border-[#0F2142]"
                  />
                </div>
                <button type="submit" className="px-4 h-9 rounded-lg bg-[#0F2142] text-white text-xs font-bold cursor-pointer">Find</button>
              </form>

              <form onSubmit={handleScan} className="lg:col-span-4 flex gap-2">
                <div className="relative flex-1">
                  <ScanLine className="w-4 h-4 text-[#0F2142] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Scan USB Barcode / Invoice No + Enter"
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#0F2142]/40 bg-[#F4F6FA] text-xs font-medium outline-none focus:border-[#0F2142]"
                  />
                </div>
                <button type="submit" className="px-3 h-9 rounded-lg border border-[#0F2142] text-[#0F2142] text-xs font-bold cursor-pointer">Scan</button>
              </form>

              <div className="lg:col-span-3 flex gap-2 justify-end">
                <button
                  onClick={() => {
                    const reset = { search: '', stage: '', payment_status: '', invoice_status: '', from: '', to: '' };
                    setFilters(reset); setActiveKpi(''); setPage(1); loadDashboardAndOrders(reset, 1);
                  }}
                  className="px-3 h-9 rounded-lg border border-[#DCD7E5] text-xs font-bold text-[#4A4356] cursor-pointer"
                >
                  Reset
                </button>
                <button
                  onClick={() => loadDashboardAndOrders(filters, page)}
                  className="inline-flex items-center gap-1 px-3 h-9 rounded-lg border border-[#DCD7E5] text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <select value={filters.stage} onChange={(e) => { const n = { ...filters, stage: e.target.value }; setFilters(n); loadDashboardAndOrders(n, 1); }} className="h-8 px-2.5 rounded-lg border border-[#DCD7E5] bg-white">
                <option value="">All Fulfilment Stages</option>
                {WORKFLOW_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL(s)}</option>)}
              </select>
              <select value={filters.payment_status} onChange={(e) => { const n = { ...filters, payment_status: e.target.value }; setFilters(n); loadDashboardAndOrders(n, 1); }} className="h-8 px-2.5 rounded-lg border border-[#DCD7E5] bg-white">
                <option value="">All Payment Status</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="refunded">Refunded</option>
                <option value="failed">Failed</option>
              </select>
              <select value={filters.invoice_status} onChange={(e) => { const n = { ...filters, invoice_status: e.target.value }; setFilters(n); loadDashboardAndOrders(n, 1); }} className="h-8 px-2.5 rounded-lg border border-[#DCD7E5] bg-white">
                <option value="">All Invoice Status</option>
                <option value="generated">Invoice Generated</option>
                <option value="pending">Pending Invoice</option>
              </select>
              <input type="date" value={filters.from} onChange={(e) => { const n = { ...filters, from: e.target.value }; setFilters(n); loadDashboardAndOrders(n, 1); }} className="h-8 px-2.5 rounded-lg border border-[#DCD7E5]" />
              <input type="date" value={filters.to} onChange={(e) => { const n = { ...filters, to: e.target.value }; setFilters(n); loadDashboardAndOrders(n, 1); }} className="h-8 px-2.5 rounded-lg border border-[#DCD7E5]" />
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.length > 0 && (
            <div className="bg-[#0F2142] text-white rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs shadow-md">
              <span className="font-extrabold">{selectedIds.length} order(s) selected</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button onClick={() => handleBulkGenerate('invoice')} className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-bold cursor-pointer">Issue Invoices</button>
                <button onClick={() => handleBulkGenerate('packing_slip')} className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-bold cursor-pointer">Packing Slips</button>
                <button onClick={() => handleBulkZip('invoice')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 font-bold cursor-pointer"><Archive className="w-3.5 h-3.5" /> ZIP Invoices</button>
                <button onClick={() => handleBulkZip('shipping_label')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 font-bold cursor-pointer"><Truck className="w-3.5 h-3.5" /> ZIP Labels</button>
                <select value={bulkStage} onChange={(e) => setBulkStage(e.target.value)} className="h-7 px-2 rounded-lg text-slate-900 bg-white font-bold">
                  {WORKFLOW_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL(s)}</option>)}
                </select>
                <button onClick={handleBulkStage} className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-900 font-extrabold cursor-pointer">Move Stage</button>
              </div>
            </div>
          )}

          {/* Orders Data Table */}
          <div className="bg-white rounded-2xl border border-[#ECE9F0] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0F2142] text-white uppercase text-[10px] tracking-wide">
                <tr>
                  <th className="p-3 w-8">
                    <button onClick={toggleSelectAll} className="cursor-pointer" aria-label="Select all">
                      {orders.length > 0 && selectedIds.length === orders.length ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 opacity-70" />}
                    </button>
                  </th>
                  <th className="p-3">Order &amp; Date</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Invoice No.</th>
                  <th className="p-3">Amount &amp; Pay</th>
                  <th className="p-3">Fulfilment Stage</th>
                  <th className="p-3">Courier / AWB</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EEF5]">
                {orders.map((o) => {
                  const checked = selectedIds.includes(o.id);
                  return (
                    <tr key={o.id} className={`hover:bg-[#F7F9FC] ${checked ? 'bg-blue-50/50' : ''}`}>
                      <td className="p-3">
                        <button onClick={() => toggleSelect(o.id)} className="cursor-pointer">
                          {checked ? <CheckSquare className="w-4 h-4 text-[#0F2142]" /> : <Square className="w-4 h-4 text-slate-300" />}
                        </button>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <p className="font-extrabold text-[#0F2142]">#{o.order_id}</p>
                        <p className="text-[10px] text-[#787185]">{fmtDateTime(o.created_at)} · {o.item_count} item(s)</p>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-[#16131A]">{o.full_name}</p>
                        <p className="text-[10px] text-[#787185]">{o.mobile} · {o.city}, {o.state}</p>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {o.invoice_number ? (
                          <span className="font-bold text-[#0F2142]">{o.invoice_number}</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Pending</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <p className="font-extrabold">{money(o.total)}</p>
                        <p className="text-[10px] uppercase font-bold text-[#6B6478]">{o.payment_method} · <span className={o.payment_status === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>{o.payment_status}</span></p>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold ${STAGE_BADGE[o.fulfillment_stage] || 'bg-slate-100 text-slate-700'}`}>
                          {STAGE_LABEL(o.fulfillment_stage)}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap text-[10px] text-[#5B5566]">
                        {o.tracking_number ? (
                          <><p className="font-bold">{o.courier_name || 'Courier'}</p><p>{o.tracking_number}</p></>
                        ) : '—'}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap space-x-1">
                        <button onClick={() => handleQuickPreview(o)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F2142] text-white text-[10px] font-bold cursor-pointer" title="View / Issue Invoice">
                          <Printer className="w-3 h-3" /> Invoice
                        </button>
                        <button onClick={() => loadOrderDetail(o.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD7E5] hover:bg-slate-50 text-[#0F2142] text-[10px] font-bold cursor-pointer">
                          <Eye className="w-3 h-3" /> Manage ({o.doc_count || 0})
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!loading && orders.length === 0 && (
                  <tr><td colSpan={8} className="p-12 text-center text-[#6B6478]">No orders match the current filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {totalOrders > 25 && (
            <div className="flex items-center justify-between text-xs">
              <p className="text-[#6B6478]">Showing {orders.length} of {totalOrders} orders</p>
              <div className="flex gap-2">
                <button disabled={page <= 1} onClick={() => { setPage(page - 1); loadDashboardAndOrders(filters, page - 1); }} className="px-3 py-1 rounded-lg border disabled:opacity-40 cursor-pointer">Prev</button>
                <span className="px-2 py-1 font-bold">Page {page}</span>
                <button disabled={page * 25 >= totalOrders} onClick={() => { setPage(page + 1); loadDashboardAndOrders(filters, page + 1); }} className="px-3 py-1 rounded-lg border disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ TAB 2: RETURNS & REFUNDS ═══════════════════════════════════════ */}
      {subTab === 'returns' && (
        <div className="bg-white rounded-2xl border border-[#ECE9F0] overflow-x-auto">
          <div className="p-4 border-b border-[#ECE9F0] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-[#0F2142]">Returns, Inspections &amp; Credit Notes</h3>
              <p className="text-[11px] text-[#6B6478]">Processing a refund automatically issues a sequential Credit Note linked to the original invoice.</p>
            </div>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF8FC] uppercase text-[10px] text-[#5B5566]">
              <tr>
                <th className="p-3">Return No.</th>
                <th className="p-3">Order</th>
                <th className="p-3">Type / Reason</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Status</th>
                <th className="p-3">Credit Note</th>
                <th className="p-3 text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EEF5]">
              {returnsList.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-extrabold text-[#0F2142]">{r.return_number}</td>
                  <td className="p-3"><p className="font-bold">#{r.order_ref}</p><p className="text-[10px] text-[#6B6478]">{r.full_name}</p></td>
                  <td className="p-3"><p className="uppercase font-bold text-[10px]">{r.request_type}</p><p className="text-[#5B5566]">{r.reason}</p></td>
                  <td className="p-3 font-bold">{money(r.refund_amount)}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold uppercase">{STAGE_LABEL(r.status)}</span></td>
                  <td className="p-3 font-bold text-purple-700">{r.credit_note_number || '—'}</td>
                  <td className="p-3 text-right space-x-1 whitespace-nowrap">
                    {r.status === 'requested' && (
                      <>
                        <button onClick={() => handleReturnAction(r.id, 'approved')} className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer">Approve</button>
                        <button onClick={() => handleReturnAction(r.id, 'rejected')} className="px-2.5 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer">Reject</button>
                      </>
                    )}
                    {r.status === 'approved' && (
                      <button onClick={() => handleReturnAction(r.id, 'received')} className="px-2.5 py-1 rounded bg-blue-600 text-white text-[10px] font-bold cursor-pointer">Mark Received</button>
                    )}
                    {r.status === 'received' && (
                      <button onClick={() => handleReturnAction(r.id, 'inspected')} className="px-2.5 py-1 rounded bg-amber-500 text-white text-[10px] font-bold cursor-pointer">Mark Inspected</button>
                    )}
                    {['approved', 'received', 'inspected'].includes(r.status) && (
                      <button onClick={() => handleReturnAction(r.id, 'refund_processed')} className="px-2.5 py-1 rounded bg-[#0F2142] text-white text-[10px] font-bold cursor-pointer">Refund &amp; Credit Note</button>
                    )}
                  </td>
                </tr>
              ))}
              {returnsList.length === 0 && (
                <tr><td colSpan={7} className="p-10 text-center text-[#6B6478]">No return or refund requests yet. Create one inside any order&apos;s Manage drawer.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ═══ TAB 3: REPORTS & EXPORTS ═══════════════════════════════════════ */}
      {subTab === 'reports' && (
        <div className="bg-white rounded-2xl border border-[#ECE9F0] p-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#6B6478] mb-1">Report Type</label>
              <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="h-9 px-3 rounded-lg border border-[#DCD7E5] text-xs font-bold">
                <option value="sales">Sales &amp; Invoice Report</option>
                <option value="gst">GST / Tax Summary</option>
                <option value="cod">COD Reconciliation</option>
                <option value="returns">Returns &amp; Refunds</option>
                <option value="fulfillment">Fulfilment &amp; Dispatch Log</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#6B6478] mb-1">From Date</label>
              <input type="date" value={reportDates.from} onChange={(e) => setReportDates({ ...reportDates, from: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] text-xs" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#6B6478] mb-1">To Date</label>
              <input type="date" value={reportDates.to} onChange={(e) => setReportDates({ ...reportDates, to: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] text-xs" />
            </div>
            <button onClick={handleRunReport} className="h-9 px-4 rounded-lg bg-[#0F2142] text-white text-xs font-bold cursor-pointer">Preview Report</button>
            <button onClick={() => OrderDocsService.downloadReport(reportType, 'xlsx', reportDates)} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"><FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx)</button>
            <button onClick={() => OrderDocsService.downloadReport(reportType, 'csv', reportDates)} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-[#DCD7E5] text-xs font-bold cursor-pointer"><Download className="w-4 h-4" /> CSV</button>
          </div>

          {reportRows.length > 0 && (
            <div className="overflow-x-auto border border-[#ECE9F0] rounded-xl">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-[#FAF8FC] uppercase text-[10px]">
                  <tr>{Object.keys(reportRows[0]).map((k) => <th key={k} className="p-2.5 whitespace-nowrap">{k.replace(/_/g, ' ')}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-[#F1EEF5]">
                  {reportRows.slice(0, 50).map((row, idx) => (
                    <tr key={idx}>{Object.values(row).map((v, j) => <td key={j} className="p-2.5 whitespace-nowrap">{v === null || v === undefined ? '—' : String(v)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ═══ TAB 4: INVOICE CONFIGURATION ══════════════════════════════════ */}
      {subTab === 'settings' && settingsForm && (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-[#ECE9F0] p-6 max-w-3xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE9F0] pb-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0F2142]">Invoice &amp; Documentation Configuration</h3>
              <p className="text-xs text-[#6B6478]">Next sequential invoice: <strong>{settingsForm.invoice_prefix}/{settingsForm.financial_year}/{String(settingsForm.next_invoice_seq || 1).padStart(6, '0')}</strong></p>
            </div>
            <label className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#DCD7E5] bg-[#FAF8FC] cursor-pointer text-xs font-bold">
              <input
                type="checkbox"
                checked={Boolean(settingsForm.gst_enabled)}
                onChange={(e) => setSettingsForm({ ...settingsForm, gst_enabled: e.target.checked })}
                className="accent-[#0F2142] w-4 h-4"
              />
              <span>GST Tax Invoice Mode {settingsForm.gst_enabled ? '(ON)' : '(OFF — Retail Invoice)'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Business Name</span>
              <input value={settingsForm.business_name || ''} onChange={(e) => setSettingsForm({ ...settingsForm, business_name: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Tagline</span>
              <input value={settingsForm.tagline || ''} onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Support Phone</span>
              <input value={settingsForm.phone || ''} onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Support Email</span>
              <input value={settingsForm.email || ''} onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Website URL</span>
              <input value={settingsForm.website || ''} onChange={(e) => setSettingsForm({ ...settingsForm, website: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Invoice Accent Color</span>
              <input type="color" value={settingsForm.accent_color || '#0F2142'} onChange={(e) => setSettingsForm({ ...settingsForm, accent_color: e.target.value })} className="w-full h-9 p-1 rounded-lg border border-[#DCD7E5] cursor-pointer" />
            </label>
            <label className="space-y-1 sm:col-span-2"><span className="font-bold text-[#5B5566]">Registered Address</span>
              <input value={settingsForm.registered_address || ''} onChange={(e) => setSettingsForm({ ...settingsForm, registered_address: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>

            {settingsForm.gst_enabled && (
              <>
                <label className="space-y-1"><span className="font-bold text-[#5B5566]">GSTIN</span>
                  <input value={settingsForm.gstin || ''} onChange={(e) => setSettingsForm({ ...settingsForm, gstin: e.target.value })} placeholder="24XXXXXXXXXX1Z5" className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1"><span className="font-bold text-[#5B5566]">State Name</span>
                    <input value={settingsForm.state_name || ''} onChange={(e) => setSettingsForm({ ...settingsForm, state_name: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
                  </label>
                  <label className="space-y-1"><span className="font-bold text-[#5B5566]">State Code</span>
                    <input value={settingsForm.state_code || ''} onChange={(e) => setSettingsForm({ ...settingsForm, state_code: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
                  </label>
                </div>
              </>
            )}

            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Invoice Prefix</span>
              <input value={settingsForm.invoice_prefix || ''} onChange={(e) => setSettingsForm({ ...settingsForm, invoice_prefix: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5] uppercase" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Credit Note Prefix</span>
              <input value={settingsForm.credit_note_prefix || ''} onChange={(e) => setSettingsForm({ ...settingsForm, credit_note_prefix: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5] uppercase" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Financial Year</span>
              <input value={settingsForm.financial_year || ''} onChange={(e) => setSettingsForm({ ...settingsForm, financial_year: e.target.value })} placeholder="2026-27" className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Auto-Generate Invoice Stage</span>
              <select value={settingsForm.auto_generate_stage || 'confirmed'} onChange={(e) => setSettingsForm({ ...settingsForm, auto_generate_stage: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white">
                {['confirmed', 'payment_verified', 'processing', 'packing', 'dispatched'].map((s) => <option key={s} value={s}>{STAGE_LABEL(s)}</option>)}
              </select>
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Authorised Signatory Label</span>
              <input value={settingsForm.signatory_label || ''} onChange={(e) => setSettingsForm({ ...settingsForm, signatory_label: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1"><span className="font-bold text-[#5B5566]">Footer Greeting</span>
              <input value={settingsForm.footer_note || ''} onChange={(e) => setSettingsForm({ ...settingsForm, footer_note: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-[#DCD7E5]" />
            </label>
            <label className="space-y-1 sm:col-span-2"><span className="font-bold text-[#5B5566]">Terms &amp; Conditions (one line per bullet)</span>
              <textarea rows={4} value={termsText} onChange={(e) => setTermsText(e.target.value)} className="w-full p-3 rounded-lg border border-[#DCD7E5]" />
            </label>
          </div>

          <button type="submit" className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#0F2142] text-white text-xs font-bold cursor-pointer">
            <CheckCircle2 className="w-4 h-4" /> Save Invoice Configuration
          </button>
        </form>
      )}

      {/* ═══ TAB 5: AUDIT LOGS ═════════════════════════════════════════════ */}
      {subTab === 'audit' && (
        <div className="bg-white rounded-2xl border border-[#ECE9F0] overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF8FC] uppercase text-[10px] text-[#5B5566]">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Action</th>
                <th className="p-3">Order / Doc</th>
                <th className="p-3">Actor</th>
                <th className="p-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EEF5]">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="p-3 whitespace-nowrap text-[#6B6478]">{fmtDateTime(l.created_at)}</td>
                  <td className="p-3 font-extrabold uppercase text-[10px] text-[#0F2142]">{l.action.replace(/_/g, ' ')}</td>
                  <td className="p-3 whitespace-nowrap">{l.order_ref ? `#${l.order_ref}` : '—'} {l.doc_number ? `· ${l.doc_number}` : ''}</td>
                  <td className="p-3">{l.actor_name || 'System'}</td>
                  <td className="p-3 text-[#5B5566]">{l.details}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr><td colSpan={5} className="p-10 text-center text-[#6B6478]">No audit entries logged yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ═══ ORDER DOCUMENTATION & FULFILMENT DRAWER ═══════════════════════ */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex justify-end">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[#ECE9F0] pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#6B6478]">Order Documentation Centre</p>
                <h3 className="text-lg font-black text-[#0F2142]">Order #{detail.order.order_id}</h3>
                <p className="text-xs text-[#5B5566]">{detail.order.full_name} · {detail.order.mobile} · {money(detail.order.total)}</p>
              </div>
              <button onClick={() => setDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            {/* Quick Document Issuance Bar */}
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#0F2142]">Generate / View Documents</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => handleGenerateSingle(detail.order.id, 'invoice')} className="px-3 py-1.5 rounded-lg bg-[#0F2142] text-white text-xs font-bold cursor-pointer">Invoice</button>
                <button onClick={() => handleGenerateSingle(detail.order.id, 'invoice', { force_regenerate: true })} className="px-3 py-1.5 rounded-lg bg-[#0F2142]/10 text-[#0F2142] text-xs font-bold cursor-pointer">Regenerate Invoice (v+1)</button>
                <button onClick={() => handleGenerateSingle(detail.order.id, 'packing_slip')} className="px-3 py-1.5 rounded-lg border border-[#DCD7E5] text-xs font-bold cursor-pointer">Packing Slip</button>
                <button onClick={() => handleGenerateSingle(detail.order.id, 'shipping_label')} className="px-3 py-1.5 rounded-lg border border-[#DCD7E5] text-xs font-bold cursor-pointer">Shipping Label</button>
                <button onClick={() => handleGenerateSingle(detail.order.id, 'payment_receipt')} className="px-3 py-1.5 rounded-lg border border-[#DCD7E5] text-xs font-bold cursor-pointer">Payment Receipt</button>
                <button onClick={() => setCreditForm({ open: !creditForm.open, refund_amount: detail.order.total, reason: '' })} className="px-3 py-1.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-xs font-bold cursor-pointer">Credit Note</button>
                <button onClick={() => setReturnForm({ open: !returnForm.open, request_type: 'return', reason: '', refund_amount: detail.order.total })} className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer">+ Return Request</button>
              </div>
            </div>

            {/* Inline Credit Note Form */}
            {creditForm.open && (
              <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 space-y-2 text-xs">
                <p className="font-extrabold text-purple-900">Issue Credit Note</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="number" step="0.01" value={creditForm.refund_amount} onChange={(e) => setCreditForm({ ...creditForm, refund_amount: e.target.value })} placeholder="Credit Amount (₹)" className="h-9 px-3 rounded-lg border bg-white" />
                  <input value={creditForm.reason} onChange={(e) => setCreditForm({ ...creditForm, reason: e.target.value })} placeholder="Reason (e.g. Partial refund)" className="h-9 px-3 rounded-lg border bg-white" />
                </div>
                <button onClick={() => { handleGenerateSingle(detail.order.id, 'credit_note', { refund_amount: creditForm.refund_amount, reason: creditForm.reason }); setCreditForm({ open: false, refund_amount: '', reason: '' }); }} className="px-4 py-1.5 rounded-lg bg-purple-700 text-white font-bold cursor-pointer">Issue Credit Note</button>
              </div>
            )}

            {/* Inline Return Form */}
            {returnForm.open && (
              <form onSubmit={handleCreateReturn} className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <p className="font-extrabold text-amber-900">Log Return / Refund Request</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select value={returnForm.request_type} onChange={(e) => setReturnForm({ ...returnForm, request_type: e.target.value })} className="h-9 px-2 rounded-lg border bg-white">
                    <option value="return">Return</option>
                    <option value="refund">Refund</option>
                    <option value="replacement">Replacement</option>
                    <option value="exchange">Exchange</option>
                  </select>
                  <input type="number" step="0.01" value={returnForm.refund_amount} onChange={(e) => setReturnForm({ ...returnForm, refund_amount: e.target.value })} placeholder="Refund Amount" className="h-9 px-3 rounded-lg border bg-white" />
                  <input required value={returnForm.reason} onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })} placeholder="Customer reason..." className="h-9 px-3 rounded-lg border bg-white" />
                </div>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-amber-600 text-white font-bold cursor-pointer">Submit Request</button>
              </form>
            )}

            {/* 14-Stage Fulfilment Workflow Updater */}
            <form onSubmit={handleUpdateStage} className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-extrabold text-[#0F2142] uppercase tracking-wide flex items-center gap-1.5"><PackageCheck className="w-4 h-4" /> Update Fulfilment Stage &amp; Dispatch</p>
                <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${STAGE_BADGE[detail.order.fulfillment_stage] || 'bg-slate-200'}`}>
                  {STAGE_LABEL(detail.order.fulfillment_stage)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select value={stageForm.to_stage} onChange={(e) => setStageForm({ ...stageForm, to_stage: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white font-bold">
                  {WORKFLOW_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL(s)}</option>)}
                </select>
                <select value={stageForm.payment_status} onChange={(e) => setStageForm({ ...stageForm, payment_status: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
                  <option value="pending">Payment: Pending</option>
                  <option value="paid">Payment: Paid</option>
                  <option value="refunded">Payment: Refunded</option>
                  <option value="failed">Payment: Failed</option>
                </select>
                <input value={stageForm.courier_name} onChange={(e) => setStageForm({ ...stageForm, courier_name: e.target.value })} placeholder="Courier (e.g. Delhivery, BlueDart)" className="h-9 px-3 rounded-lg border bg-white" />
                <input value={stageForm.tracking_number} onChange={(e) => setStageForm({ ...stageForm, tracking_number: e.target.value })} placeholder="Real Tracking / AWB Number" className="h-9 px-3 rounded-lg border bg-white" />
                <input type="number" step="0.01" value={stageForm.cod_collected_amount} onChange={(e) => setStageForm({ ...stageForm, cod_collected_amount: e.target.value })} placeholder="COD Collected Amount (₹)" className="h-9 px-3 rounded-lg border bg-white" />
                <input value={stageForm.note} onChange={(e) => setStageForm({ ...stageForm, note: e.target.value })} placeholder="Internal note..." className="h-9 px-3 rounded-lg border bg-white" />
              </div>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#0F2142] text-white font-bold cursor-pointer">Save Fulfilment Update</button>
            </form>

            {/* Documents Timeline */}
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#0F2142]">Issued Document History ({detail.documents.length})</p>
              <div className="divide-y divide-[#F1EEF5] border border-[#ECE9F0] rounded-xl text-xs">
                {detail.documents.map((doc) => (
                  <div key={doc.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-extrabold text-[#0F2142]">
                        {DOC_LABEL[doc.doc_type] || doc.doc_type} · {doc.doc_number}
                        <span className={`ml-2 px-1.5 py-0.5 rounded text-[9px] uppercase ${doc.status === 'valid' ? 'bg-emerald-100 text-emerald-800' : doc.status === 'superseded' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>{doc.status}</span>
                      </p>
                      <p className="text-[10px] text-[#6B6478]">v{doc.version} · {fmtDateTime(doc.generated_at)} · {money(doc.grand_total)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => setPreviewDoc(doc)} className="px-2.5 py-1 rounded bg-[#0F2142] text-white text-[10px] font-bold cursor-pointer">Preview</button>
                      <button onClick={() => OrderDocsService.downloadPdf(doc.id, `${doc.doc_number.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`, doc.doc_type === 'shipping_label' ? 'thermal' : 'a4')} className="px-2.5 py-1 rounded border text-[10px] font-bold cursor-pointer">PDF</button>
                      {doc.status === 'valid' && (
                        <button onClick={() => handleCancelDoc(doc.id)} className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer" title="Cancel document"><Ban className="w-3.5 h-3.5" /></button>
                      )}
                    </div>
                  </div>
                ))}
                {detail.documents.length === 0 && (
                  <div className="p-6 text-center text-[#6B6478]">No documents issued yet. Click <strong>Invoice</strong> above to generate!</div>
                )}
              </div>
            </div>

            {/* Stage History */}
            {detail.stage_history?.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#0F2142]">Workflow History</p>
                <div className="space-y-1.5 text-xs">
                  {detail.stage_history.map((h) => (
                    <div key={h.id} className="p-2.5 rounded-lg bg-[#FAF8FC] border border-[#ECE9F0] flex items-center justify-between gap-2">
                      <span><strong>{STAGE_LABEL(h.from_stage)}</strong> → <strong className="text-[#0F2142]">{STAGE_LABEL(h.to_stage)}</strong> <span className="text-[#6B6478]">({h.note})</span></span>
                      <span className="text-[10px] text-[#787185] whitespace-nowrap">{fmtDateTime(h.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* A4 Print-Ready Invoice Preview Modal */}
      {previewDoc && (
        <InvoicePreviewModal
          doc={previewDoc}
          onClose={() => setPreviewDoc(null)}
          onEmailSent={() => { if (detail?.order?.id) loadOrderDetail(detail.order.id); }}
        />
      )}
    </div>
  );
}

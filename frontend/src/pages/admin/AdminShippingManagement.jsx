import { useState, useEffect, useCallback } from 'react';
import {
  Truck, Package, Printer, Eye, FileText, Layers, Settings, RefreshCw,
  CheckCircle2, AlertTriangle, Plus, Trash2, Copy, ShieldCheck, History,
  BarChart3, Warehouse, ExternalLink, RotateCcw, QrCode,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const card = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 };
const inp = { width: '100%', padding: '8px 10px', fontSize: 12.5, border: '1.5px solid #e5e7eb', borderRadius: 8, outline: 'none', color: '#111827', background: '#fff' };

const TABS = [
  { key: 'overview', label: 'Overview & Analytics' },
  { key: 'orders', label: 'Orders for Shipping' },
  { key: 'packages', label: 'Package Management' },
  { key: 'labels', label: 'Labels, Manual & Bulk Print' },
  { key: 'queue', label: 'Print Queue & History' },
  { key: 'printers', label: 'Printer Management' },
  { key: 'templates', label: 'Label Templates' },
  { key: 'config', label: 'Auto-Print, Couriers & Config' },
];

export default function AdminShippingManagement() {
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState(null);
  const [orders, setOrders] = useState([]);
  const [packages, setPackages] = useState([]);
  const [labels, setLabels] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [history, setHistory] = useState([]);
  const [printers, setPrinters] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [presets, setPresets] = useState([]);
  const [settings, setSettings] = useState(null);
  const [couriers, setCouriers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  // Filters & Selections
  const [orderSearch, setOrderSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState(new Set());
  const [selectedLabelIds, setSelectedLabelIds] = useState(new Set());
  const [activePreset, setActivePreset] = useState('standard_100x150');
  const [activeTemplate, setActiveTemplate] = useState('standard_ecommerce');
  const [activePrinterId, setActivePrinterId] = useState('');
  const [allowReprint, setAllowReprint] = useState(false);

  // Modals
  const [previewModal, setPreviewModal] = useState(null);
  const [pkgModalOrder, setPkgModalOrder] = useState(null);
  const [pkgForm, setPkgForm] = useState({ weight_kg: '0.5', length_cm: '25', width_cm: '20', height_cm: '6', box_type: 'Standard Box', notes: '' });
  const [editingTpl, setEditingTpl] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dR, oR, pkR, lbR, jR, hR, prR, tpR, preR, setR, cpR, whR] = await Promise.all([
        api.get('/shipping/dashboard'),
        api.get('/shipping/orders', { params: { limit: 40, search: orderSearch.trim() || undefined, fulfilment_stage: stageFilter || undefined } }),
        api.get('/shipping/packages', { params: { limit: 40 } }),
        api.get('/shipping/labels', { params: { limit: 40 } }),
        api.get('/shipping/print-jobs', { params: { limit: 50 } }),
        api.get('/shipping/print-history', { params: { limit: 50 } }),
        api.get('/shipping/printers'),
        api.get('/shipping/templates'),
        api.get('/shipping/presets'),
        api.get('/shipping/settings'),
        api.get('/shipment-portal/couriers').catch(() => ({ data: { data: [] } })),
        api.get('/shipment-portal/warehouses').catch(() => ({ data: { data: [] } })),
      ]);
      setDash(dR.data?.data || null);
      setOrders(oR.data?.orders || []);
      setPackages(pkR.data?.packages || []);
      setLabels(lbR.data?.labels || []);
      setJobs(jR.data?.jobs || []);
      setHistory(hR.data?.history || []);
      setPrinters(prR.data?.printers || []);
      setTemplates(tpR.data?.templates || []);
      setPresets(preR.data?.presets || []);
      setSettings(setR.data?.settings || null);
      setCouriers(cpR.data?.data || []);
      setWarehouses(whR.data?.data || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load shipping dashboard');
    } finally {
      setLoading(false);
    }
  }, [orderSearch, stageFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const downloadAuthenticatedPdf = async (urlPath, filename, body = null) => {
    try {
      const res = body
        ? await api.post(urlPath, body, { responseType: 'blob' })
        : await api.get(urlPath, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'PDF download failed');
    }
  };

  const handleVerifyOrder = async (orderId) => {
    try {
      await api.post(`/shipping/orders/${orderId}/verify`, { verification_status: 'verified' });
      toast.success('Order verified for warehouse picking');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Verification failed');
    }
  };

  const handleGenerateAndPrint = async (orderId, packageId = null, enqueue = false, mode = 'manual', templateOverride = null, presetOverride = null) => {
    const resolvedTpl = templateOverride || activeTemplate;
    const resolvedPre = presetOverride || (resolvedTpl === 'qr_only' && activePreset === 'standard_100x150' ? 'qr_square_75x75' : activePreset);
    try {
      const res = await api.post('/shipping/labels/generate', {
        order_id: orderId,
        package_id: packageId,
        preset_code: resolvedPre,
        template_key: resolvedTpl,
        enqueue_print: enqueue,
        printer_id: activePrinterId ? Number(activePrinterId) : null,
        print_mode: mode,
      });
      if (res.data?.overflow_warnings?.length) {
        toast(res.data.overflow_warnings[0], { icon: '⚠️' });
      }
      toast.success(enqueue ? `Label generated & sent to POS queue (${res.data.print_job?.job_code})` : `Generated label ${res.data.label?.label_code}`);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Label generation failed');
    }
  };

  const handlePreviewLabel = async (labelId) => {
    try {
      const res = await api.get(`/shipping/labels/${labelId}/render`);
      setPreviewModal(res.data);
    } catch {
      toast.error('Failed to render label preview');
    }
  };

  const handleEnqueueExistingLabel = async (labelId, mode = 'manual') => {
    try {
      const res = await api.post('/shipping/print-jobs/enqueue', {
        label_id: labelId,
        printer_id: activePrinterId ? Number(activePrinterId) : null,
        print_mode: mode,
      });
      toast.success(`Sent to Desktop POS queue (${res.data.job?.job_code})`);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to enqueue print');
    }
  };

  const handleBulkPrint = async (sourceType, templateOverride = null) => {
    const ids = sourceType === 'labels' ? Array.from(selectedLabelIds) : Array.from(selectedOrderIds);
    if (!ids.length) return toast.error('Select at least one record first');
    const resolvedTpl = templateOverride || activeTemplate;
    const resolvedPre = resolvedTpl === 'qr_only' && activePreset === 'standard_100x150' ? 'qr_square_75x75' : activePreset;
    try {
      const res = await api.post('/shipping/print-jobs/bulk-enqueue', {
        [sourceType === 'labels' ? 'label_ids' : 'order_ids']: ids,
        preset_code: resolvedPre,
        template_key: resolvedTpl,
        printer_id: activePrinterId ? Number(activePrinterId) : null,
        allow_reprint: allowReprint,
      });
      toast.success(`Batch queued: ${res.data.queued} job(s), ${res.data.failed} skipped/failed`);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Bulk print failed');
    }
  };

  const handleBulkPdf = (sourceType) => {
    const ids = sourceType === 'labels' ? Array.from(selectedLabelIds) : Array.from(selectedOrderIds);
    if (!ids.length) return toast.error('Select at least one record first');
    downloadAuthenticatedPdf(
      '/shipping/labels/bulk-pdf',
      `SRC-Labels-Batch-${Date.now()}.pdf`,
      { [sourceType === 'labels' ? 'label_ids' : 'order_ids']: ids, preset_code: activePreset }
    );
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    try {
      if (editingTpl.id) {
        await api.put(`/shipping/templates/${editingTpl.id}`, editingTpl);
        toast.success('Template updated (new version saved; historical labels preserved)');
      } else {
        await api.post('/shipping/templates', editingTpl);
        toast.success('Custom label template created');
      }
      setEditingTpl(null);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save template');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/shipping/settings', settings);
      toast.success('Shipping & automatic printing configuration saved');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save settings');
    }
  };

  const oStats = dash?.orders || {};
  const sStats = dash?.shipments || {};
  const pStats = dash?.packages || {};
  const lStats = dash?.labels || {};
  const qStats = dash?.print_queue || {};
  const prStats = dash?.printers || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* HEADER BAR */}
      <div style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#111827', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Truck size={20} /> Shipping Management, Labels &amp; POS Auto-Print Control
          </h2>
          <p style={{ fontSize: 12, color: '#6b7280', margin: '3px 0 0' }}>
            Centralized hub connecting Website Orders, Shipment Portal Fulfilment, and Desktop POS Thermal Printers
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select value={activeTemplate} onChange={(e) => setActiveTemplate(e.target.value)} style={{ ...inp, width: 210 }}>
            {templates.map((t) => <option key={t.id} value={t.template_key}>{t.name}</option>)}
          </select>
          <select value={activePreset} onChange={(e) => setActivePreset(e.target.value)} style={{ ...inp, width: 175 }}>
            {presets.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
          </select>
          <select value={activePrinterId} onChange={(e) => setActivePrinterId(e.target.value)} style={{ ...inp, width: 185 }}>
            <option value="">Auto-Select POS Printer</option>
            {printers.map((pr) => <option key={pr.id} value={pr.id}>{pr.printer_name} ({pr.status})</option>)}
          </select>
          <button type="button" onClick={loadAll} className="btn-orange" style={{ padding: '8px 14px', borderRadius: 8, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RefreshCw size={13} /> Sync
          </button>
        </div>
      </div>

      {/* MODULE TABS */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            style={{
              padding: '7px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: tab === t.key ? '1.5px solid #111827' : '1px solid #e5e7eb',
              background: tab === t.key ? '#111827' : '#fff',
              color: tab === t.key ? '#fff' : '#374151',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & ANALYTICS */}
      {tab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 10 }}>
            {[
              ['Total Shipments', sStats.total_shipments || 0],
              ['Pending Shipments', sStats.pending_shipments || 0],
              ['Awaiting Verification', oStats.pending_verification || 0],
              ['Awaiting Packing', (oStats.verified_orders || 0) + (oStats.picking_in_progress || 0)],
              ['Packages Ready for Label', pStats.packages_ready_for_labels || 0],
              ['Labels Pending Print', (lStats.labels_pending_print || 0) + (qStats.queue_pending || 0)],
              ['Labels Printed', lStats.labels_printed || 0],
              ['Ready for Dispatch', oStats.ready_for_dispatch || 0],
              ['Dispatched', oStats.dispatched || 0],
              ['In Transit', oStats.in_transit || 0],
              ['Delivered', oStats.delivered || 0],
              ['Failed Deliveries', oStats.failed_deliveries || 0],
              ['Returned', oStats.returned_orders || 0],
              ['POS Printers Online', `${prStats.online_printers || 0} / ${prStats.total_printers || 0}`],
            ].map(([label, val]) => (
              <div key={label} style={card}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#111827', marginTop: 4 }}>{val}</div>
              </div>
            ))}
          </div>

          <div style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 14 }}>Recent Print Jobs Across Website, Shipment Portal &amp; Desktop POS</strong>
              <button type="button" onClick={() => setTab('queue')} style={{ fontSize: 12, fontWeight: 600, color: '#b45309', background: 'none', border: 'none', cursor: 'pointer' }}>Open Full Queue →</button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                  <th style={{ padding: '8px 10px' }}>Job Code</th>
                  <th style={{ padding: '8px 10px' }}>Order / Package</th>
                  <th style={{ padding: '8px 10px' }}>Label</th>
                  <th style={{ padding: '8px 10px' }}>Mode</th>
                  <th style={{ padding: '8px 10px' }}>Printer</th>
                  <th style={{ padding: '8px 10px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {(dash?.recent_jobs || []).map((j) => (
                  <tr key={j.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{j.job_code}</td>
                    <td style={{ padding: '8px 10px' }}>{j.order_code || j.order_id} {j.package_code ? `(${j.package_code})` : ''}</td>
                    <td style={{ padding: '8px 10px' }}>{j.label_code} · {Number(j.width_mm)}×{Number(j.height_mm)}mm</td>
                    <td style={{ padding: '8px 10px', textTransform: 'uppercase', fontWeight: 700 }}>{j.print_mode}</td>
                    <td style={{ padding: '8px 10px' }}>{j.printer_name || j.device_code || 'Pending POS'}</td>
                    <td style={{ padding: '8px 10px', fontWeight: 700, color: j.status === 'printed' ? '#15803d' : j.status === 'failed' ? '#b91c1c' : '#b45309' }}>{j.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ORDERS FOR SHIPPING */}
      {tab === 'orders' && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Search order ID, invoice, name, PIN..." style={{ ...inp, width: 240 }} />
              <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} style={{ ...inp, width: 175 }}>
                <option value="">All Stages</option>
                {['order_received', 'pending_verification', 'verified', 'picking_in_progress', 'packed', 'label_generated', 'printing_pending', 'label_printed', 'ready_for_dispatch', 'dispatched', 'in_transit', 'delivered', 'delivery_failed', 'returned', 'cancelled'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                <input type="checkbox" checked={allowReprint} onChange={(e) => setAllowReprint(e.target.checked)} /> Allow Reprint
              </label>
            </div>
            {selectedOrderIds.size > 0 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-orange" style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12 }} onClick={() => handleBulkPrint('orders')}>
                  <Layers size={13} /> Print Selected ({selectedOrderIds.size})
                </button>
                <button type="button" style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12, border: '1px solid #059669', background: '#ecfdf5', color: '#065f46', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => handleBulkPrint('orders', 'qr_only')}>
                  <QrCode size={13} /> QR-Only Print ({selectedOrderIds.size})
                </button>
                <button type="button" style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }} onClick={() => handleBulkPdf('orders')}>
                  <FileText size={13} /> Batch PDF ({selectedOrderIds.size})
                </button>
              </div>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                  <th style={{ padding: '9px 10px' }}>
                    <input type="checkbox" checked={orders.length > 0 && selectedOrderIds.size === orders.length} onChange={() => setSelectedOrderIds(selectedOrderIds.size === orders.length ? new Set() : new Set(orders.map((o) => o.id)))} />
                  </th>
                  <th style={{ padding: '9px 10px' }}>Order / Invoice</th>
                  <th style={{ padding: '9px 10px' }}>Customer &amp; PIN</th>
                  <th style={{ padding: '9px 10px' }}>Stage / Verify</th>
                  <th style={{ padding: '9px 10px' }}>Packages / AWB</th>
                  <th style={{ padding: '9px 10px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '9px 10px' }}>
                      <input type="checkbox" checked={selectedOrderIds.has(o.id)} onChange={() => setSelectedOrderIds((prev) => { const n = new Set(prev); n.has(o.id) ? n.delete(o.id) : n.add(o.id); return n; })} />
                    </td>
                    <td style={{ padding: '9px 10px' }}>
                      <div style={{ fontWeight: 700 }}>{o.order_id}</div>
                      <div style={{ fontSize: 11, color: '#6b7280' }}>{o.invoice_number || 'Pending'} · ₹{Number(o.total || 0).toLocaleString('en-IN')} ({String(o.payment_method).toUpperCase()})</div>
                    </td>
                    <td style={{ padding: '9px 10px' }}>
                      <div style={{ fontWeight: 600 }}>{o.full_name}</div>
                      <div style={{ fontSize: 11, color: '#6b7280' }}>{o.city}, {o.pincode} · {o.mobile}</div>
                    </td>
                    <td style={{ padding: '9px 10px' }}>
                      <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: '#f3f4f6' }}>{o.fulfilment_stage}</span>
                      <div style={{ fontSize: 11, color: o.verification_status === 'verified' ? '#15803d' : '#b45309', marginTop: 2 }}>Verify: {o.verification_status}</div>
                    </td>
                    <td style={{ padding: '9px 10px', fontSize: 11.5 }}>
                      <div>{o.package_count || 0} pkg(s)</div>
                      <div style={{ color: '#6b7280' }}>AWB: {o.awb_number || o.tracking_id || 'Pending'}</div>
                    </td>
                    <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {o.verification_status !== 'verified' && (
                          <button type="button" onClick={() => handleVerifyOrder(o.id)} style={{ padding: '4px 8px', fontSize: 11, fontWeight: 700, borderRadius: 6, border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d', cursor: 'pointer' }}>
                            Verify
                          </button>
                        )}
                        <button type="button" onClick={() => setPkgModalOrder(o)} style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
                          + Pkg
                        </button>
                        {o.latest_label && (
                          <button type="button" onClick={() => handlePreviewLabel(o.latest_label.id)} style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
                            Preview
                          </button>
                        )}
                        <button type="button" onClick={() => handleGenerateAndPrint(o.id, o.packages?.[0]?.id || null, true, o.latest_label?.status === 'printed' ? 'reprint' : 'manual')} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, border: 'none', background: '#111827', color: '#fff', cursor: 'pointer' }}>
                          Print POS
                        </button>
                        <button type="button" onClick={() => handleGenerateAndPrint(o.id, o.packages?.[0]?.id || null, true, 'manual', 'qr_only')} title="Print Only QR Code (Full Customer & Shipping Data)" style={{ padding: '4px 9px', fontSize: 11, fontWeight: 700, borderRadius: 6, border: '1px solid #059669', background: '#ecfdf5', color: '#065f46', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <QrCode size={11} /> QR Only
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PACKAGES */}
      {tab === 'packages' && (
        <div style={card}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                <th style={{ padding: '9px 10px' }}>Package Code</th>
                <th style={{ padding: '9px 10px' }}>Order / Customer</th>
                <th style={{ padding: '9px 10px' }}>Dimensions &amp; Weight</th>
                <th style={{ padding: '9px 10px' }}>Items</th>
                <th style={{ padding: '9px 10px' }}>Status / Label</th>
                <th style={{ padding: '9px 10px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {packages.map((p) => (
                <tr key={p.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontWeight: 700 }}>{p.package_code}<div style={{ fontSize: 11, color: '#6b7280' }}>Pkg {p.package_number} of {p.total_packages}</div></td>
                  <td style={{ padding: '9px 10px' }}>{p.order_code}<div style={{ fontSize: 11, color: '#6b7280' }}>{p.customer_name} ({p.pincode})</div></td>
                  <td style={{ padding: '9px 10px' }}>{p.weight_kg || '?'} kg · {p.length_cm || '?'}×{p.width_cm || '?'}×{p.height_cm || '?'} cm</td>
                  <td style={{ padding: '9px 10px' }}>{p.line_count} line(s) · {p.unit_count} unit(s)</td>
                  <td style={{ padding: '9px 10px' }}>{p.status} / <strong>{p.label_status}</strong></td>
                  <td style={{ padding: '9px 10px', display: 'flex', gap: 6 }}>
                    <button type="button" onClick={() => handleGenerateAndPrint(p.order_id, p.id, false)} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Generate Label</button>
                    <button type="button" onClick={() => handleGenerateAndPrint(p.order_id, p.id, true)} style={{ padding: '4px 8px', fontSize: 11, fontWeight: 700, borderRadius: 6, border: 'none', background: '#111827', color: '#fff', cursor: 'pointer' }}>Print on POS</button>
                    <button type="button" onClick={() => handleGenerateAndPrint(p.order_id, p.id, true, 'manual', 'qr_only')} style={{ padding: '4px 8px', fontSize: 11, fontWeight: 700, borderRadius: 6, border: '1px solid #059669', background: '#ecfdf5', color: '#065f46', cursor: 'pointer' }}>QR Only</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: LABELS, MANUAL & BULK PRINTING */}
      {tab === 'labels' && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <strong style={{ fontSize: 14 }}>Generated 4-Code Shipping Labels ({labels.length})</strong>
              <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={allowReprint} onChange={(e) => setAllowReprint(e.target.checked)} /> Allow Reprint
              </label>
            </div>
            {selectedLabelIds.size > 0 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-orange" style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12 }} onClick={() => handleBulkPrint('labels')}>
                  Print Selected ({selectedLabelIds.size})
                </button>
                <button type="button" style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }} onClick={() => handleBulkPdf('labels')}>
                  Download Batch PDF ({selectedLabelIds.size})
                </button>
              </div>
            )}
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                <th style={{ padding: '9px 10px' }}><input type="checkbox" checked={labels.length > 0 && selectedLabelIds.size === labels.length} onChange={() => setSelectedLabelIds(selectedLabelIds.size === labels.length ? new Set() : new Set(labels.map((l) => l.id)))} /></th>
                <th style={{ padding: '9px 10px' }}>Label Code</th>
                <th style={{ padding: '9px 10px' }}>Order / Package</th>
                <th style={{ padding: '9px 10px' }}>Size &amp; Template</th>
                <th style={{ padding: '9px 10px' }}>Status / Prints</th>
                <th style={{ padding: '9px 10px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {labels.map((l) => (
                <tr key={l.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '9px 10px' }}><input type="checkbox" checked={selectedLabelIds.has(l.id)} onChange={() => setSelectedLabelIds((prev) => { const n = new Set(prev); n.has(l.id) ? n.delete(l.id) : n.add(l.id); return n; })} /></td>
                  <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontWeight: 700 }}>{l.label_code}</td>
                  <td style={{ padding: '9px 10px' }}>{l.order_code} · {l.customer_name} {l.package_code ? `(${l.package_code})` : ''}</td>
                  <td style={{ padding: '9px 10px' }}>{Number(l.width_mm)} × {Number(l.height_mm)} mm ({l.orientation}) · {l.template_name || l.preset_code}</td>
                  <td style={{ padding: '9px 10px' }}><strong>{l.status}</strong> · {l.print_count} print(s)</td>
                  <td style={{ padding: '9px 10px', display: 'flex', gap: 6 }}>
                    <button type="button" onClick={() => handlePreviewLabel(l.id)} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}><Eye size={11} /> Preview</button>
                    <button type="button" onClick={() => downloadAuthenticatedPdf(`/shipping/labels/${l.id}/pdf`, `${l.label_code}.pdf`)} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}><FileText size={11} /> PDF</button>
                    <button type="button" onClick={() => handleEnqueueExistingLabel(l.id, l.print_count > 0 ? 'reprint' : 'manual')} style={{ padding: '4px 9px', fontSize: 11, fontWeight: 700, borderRadius: 6, border: 'none', background: '#111827', color: '#fff', cursor: 'pointer' }}>{l.print_count > 0 ? 'Reprint' : 'Print POS'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: PRINT QUEUE & HISTORY */}
      {tab === 'queue' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={card}>
            <strong style={{ fontSize: 14, display: 'block', marginBottom: 10 }}>Active &amp; Historical Print Jobs</strong>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                  <th style={{ padding: '8px 10px' }}>Job Code</th>
                  <th style={{ padding: '8px 10px' }}>Order / Label</th>
                  <th style={{ padding: '8px 10px' }}>Mode</th>
                  <th style={{ padding: '8px 10px' }}>POS / Printer</th>
                  <th style={{ padding: '8px 10px' }}>Status / Confirmation</th>
                  <th style={{ padding: '8px 10px' }}>Retry</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{j.job_code}</td>
                    <td style={{ padding: '8px 10px' }}>{j.order_code} · {j.label_code}</td>
                    <td style={{ padding: '8px 10px', textTransform: 'uppercase' }}>{j.print_mode}</td>
                    <td style={{ padding: '8px 10px' }}>{j.device_code || 'Any'} · {j.printer_name || 'Auto'}</td>
                    <td style={{ padding: '8px 10px' }}>
                      <strong style={{ color: j.status === 'printed' ? '#15803d' : j.status === 'failed' ? '#b91c1c' : '#b45309' }}>{j.status}</strong> ({j.confirmation_level})
                      {j.error_message && <div style={{ fontSize: 11, color: '#b91c1c' }}>{j.error_message}</div>}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      {j.status === 'failed' && (
                        <button type="button" onClick={async () => { await api.post(`/shipping/print-jobs/${j.id}/retry`); toast.success('Re-queued'); loadAll(); }} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
                          <RotateCcw size={11} /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={card}>
            <strong style={{ fontSize: 14, display: 'block', marginBottom: 10 }}>Print History Audit Trail</strong>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                  <th style={{ padding: '8px 10px' }}>Timestamp</th>
                  <th style={{ padding: '8px 10px' }}>Job</th>
                  <th style={{ padding: '8px 10px' }}>Order / Label</th>
                  <th style={{ padding: '8px 10px' }}>Status</th>
                  <th style={{ padding: '8px 10px' }}>Printer</th>
                  <th style={{ padding: '8px 10px' }}>Detail</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '8px 10px' }}>{new Date(h.created_at).toLocaleString()}</td>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{h.job_code || `#${h.job_id}`}</td>
                    <td style={{ padding: '8px 10px' }}>{h.order_code || '-'} · {h.label_code || '-'}</td>
                    <td style={{ padding: '8px 10px', fontWeight: 700 }}>{h.status}</td>
                    <td style={{ padding: '8px 10px' }}>{h.printer_name || '-'}</td>
                    <td style={{ padding: '8px 10px' }}>{h.error_message || h.detail || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: PRINTER MANAGEMENT */}
      {tab === 'printers' && (
        <div style={card}>
          <div style={{ marginBottom: 12 }}>
            <strong style={{ fontSize: 14 }}>Registered POS Thermal &amp; Document Printers</strong>
            <p style={{ fontSize: 12, color: '#6b7280', margin: '3px 0 0' }}>Detected automatically by connected Shri Ram Clothings Desktop POS terminals. Open Shipping &amp; Labels -&gt; Printers inside POS to detect new USB/Network printers.</p>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                <th style={{ padding: '9px 10px' }}>Printer Name</th>
                <th style={{ padding: '9px 10px' }}>POS Device</th>
                <th style={{ padding: '9px 10px' }}>Supported Presets</th>
                <th style={{ padding: '9px 10px' }}>Margins / Gap / Density</th>
                <th style={{ padding: '9px 10px' }}>Status</th>
                <th style={{ padding: '9px 10px' }}>Controls</th>
              </tr>
            </thead>
            <tbody>
              {printers.map((pr) => (
                <tr key={pr.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '9px 10px', fontWeight: 700 }}>{pr.printer_name} {pr.is_default && <span style={{ fontSize: 10, background: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: 999 }}>DEFAULT</span>}</td>
                  <td style={{ padding: '9px 10px' }}>{pr.device_code} ({pr.device_name || pr.hostname || '-'})</td>
                  <td style={{ padding: '9px 10px', fontSize: 11 }}>{(pr.supported_presets || []).join(', ')}</td>
                  <td style={{ padding: '9px 10px', fontSize: 11.5 }}>{Number(pr.margin_mm)}mm / {Number(pr.gap_mm)}mm / Density {pr.print_density}</td>
                  <td style={{ padding: '9px 10px', fontWeight: 700, color: pr.status === 'online' ? '#15803d' : '#b91c1c' }}>{pr.status}</td>
                  <td style={{ padding: '9px 10px', display: 'flex', gap: 6 }}>
                    <button type="button" onClick={async () => { await api.put(`/shipping/printers/${pr.id}`, { is_default: true }); toast.success('Updated default printer'); loadAll(); }} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Set Default</button>
                    <button type="button" onClick={async () => { await api.put(`/shipping/printers/${pr.id}`, { auto_print_enabled: !pr.auto_print_enabled }); toast.success('Toggled auto-print'); loadAll(); }} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>{pr.auto_print_enabled ? 'Disable Auto' : 'Enable Auto'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 7: LABEL TEMPLATES */}
      {tab === 'templates' && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: 14 }}>Versioned Shipping Label Templates (Templates A–E + Custom)</strong>
              <p style={{ fontSize: 12, color: '#6b7280', margin: '2px 0 0' }}>Editing a template bumps its version automatically; historical generated labels retain their original template snapshot.</p>
            </div>
            <button type="button" className="btn-orange" style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12 }} onClick={() => setEditingTpl({ name: '', template_type: 'large', preset_code: 'standard_100x150', width_mm: 100, height_mm: 150, orientation: 'portrait', margin_mm: 3, gap_mm: 2, print_density: 8, config: { showLogo: true, showSender: true, showReturnAddress: true, showCustomerPhone: true, showFourCodes: true } })}>
              <Plus size={13} /> New Custom Template
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {templates.map((t) => (
              <div key={t.id} style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13 }}>{t.name}</strong>
                  <span style={{ fontSize: 10.5, fontFamily: 'monospace', background: '#f3f4f6', padding: '2px 6px', borderRadius: 4 }}>v{t.version}</span>
                </div>
                <div style={{ fontSize: 11.5, color: '#4b5563' }}>{Number(t.width_mm)} × {Number(t.height_mm)} mm · {t.orientation} · {t.template_type === 'mini' ? '1 QR Code Only' : '4 Codes (2 Barcodes + 2 QR)'}</div>
                <div style={{ fontSize: 11.5, color: '#6b7280', flex: 1 }}>{t.description}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <button type="button" onClick={() => setEditingTpl({ ...t })} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 600, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Edit</button>
                  <button type="button" onClick={() => setEditingTpl({ ...t, id: undefined, template_key: undefined, name: `${t.name} (Copy)`, is_system: false, is_default: false })} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 600, borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}><Copy size={11} /> Duplicate</button>
                  {!t.is_system && (
                    <button type="button" onClick={async () => { await api.delete(`/shipping/templates/${t.id}`); toast.success('Deleted template'); loadAll(); }} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 6, border: 'none', background: '#fef2f2', color: '#b91c1c', cursor: 'pointer' }}><Trash2 size={11} /></button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 8: AUTO-PRINT SETTINGS, COURIERS & WAREHOUSES */}
      {tab === 'config' && settings && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14 }}>
          <form onSubmit={handleSaveSettings} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 14 }}>Automatic Printing &amp; Label Engine Rules</strong>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 }}>
              <input type="checkbox" checked={Boolean(settings.auto_print_enabled)} onChange={(e) => setSettings((s) => ({ ...s, auto_print_enabled: e.target.checked }))} />
              Enable Automatic Shipping Label Printing via Desktop POS
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input type="checkbox" checked={Boolean(settings.require_complete_info)} onChange={(e) => setSettings((s) => ({ ...s, require_complete_info: e.target.checked }))} />
              Block Auto-Print if customer address / PIN / phone is incomplete
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input type="checkbox" checked={Boolean(settings.auto_recommend_size)} onChange={(e) => setSettings((s) => ({ ...s, auto_recommend_size: e.target.checked }))} />
              Auto-recommend physical label size by parcel dimensions &amp; items
            </label>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#4b5563' }}>Automatic Print Trigger Event</label>
              <select value={settings.auto_print_trigger || 'package_packed'} onChange={(e) => setSettings((s) => ({ ...s, auto_print_trigger: e.target.value }))} style={inp}>
                <option value="package_packed">Package is Packed &amp; Verified (Recommended Default)</option>
                <option value="order_received">Order Received</option>
                <option value="order_verified">Order Verified</option>
                <option value="package_created">Package Created</option>
                <option value="shipment_created">Shipment Created</option>
                <option value="awb_assigned">AWB Assigned</option>
                <option value="ready_for_dispatch">Ready for Dispatch</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#4b5563' }}>Default Label Size Preset</label>
              <select value={settings.default_preset || 'standard_100x150'} onChange={(e) => setSettings((s) => ({ ...s, default_preset: e.target.value }))} style={inp}>
                {presets.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#4b5563' }}>Sender Name on Labels</label>
              <input value={settings.sender_name || ''} onChange={(e) => setSettings((s) => ({ ...s, sender_name: e.target.value }))} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#4b5563' }}>Warehouse Address</label>
              <textarea rows={2} value={settings.warehouse_address || ''} onChange={(e) => setSettings((s) => ({ ...s, warehouse_address: e.target.value }))} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#4b5563' }}>Return Address</label>
              <textarea rows={2} value={settings.return_address || ''} onChange={(e) => setSettings((s) => ({ ...s, return_address: e.target.value }))} style={inp} />
            </div>
            <button type="submit" className="btn-orange" style={{ padding: '9px 16px', borderRadius: 8, fontSize: 13 }}>Save Shipping Settings</button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={card}>
              <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>Courier Partners ({couriers.length})</strong>
              {couriers.map((c) => (
                <div key={c.id} style={{ padding: '6px 0', borderTop: '1px solid #f3f4f6', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}>
                  <span><strong>{c.display_name || c.name}</strong> ({c.integration_type})</span>
                  <span>{c.total_shipments || 0} shipments · {c.is_active ? 'Active' : 'Paused'}</span>
                </div>
              ))}
            </div>
            <div style={card}>
              <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>Registered Warehouses ({warehouses.length})</strong>
              {warehouses.map((w) => (
                <div key={w.id} style={{ padding: '6px 0', borderTop: '1px solid #f3f4f6', fontSize: 12 }}>
                  <strong>{w.name}</strong> — {w.city}, {w.state} {w.pincode}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CREATE PACKAGE MODAL */}
      {pkgModalOrder && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setPkgModalOrder(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.post(`/shipping/orders/${pkgModalOrder.id}/packages`, { ...pkgForm, mark_packed: true, generate_label: true, preset_code: activePreset });
                toast.success('Package created & packed');
                setPkgModalOrder(null);
                loadAll();
              } catch (err) {
                toast.error(err?.response?.data?.message || 'Failed');
              }
            }}
            style={{ background: '#fff', borderRadius: 14, padding: 20, width: 420, display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <strong style={{ fontSize: 15 }}>Create Package for {pkgModalOrder.order_id}</strong>
            <input type="number" step="0.01" value={pkgForm.weight_kg} onChange={(e) => setPkgForm((p) => ({ ...p, weight_kg: e.target.value }))} placeholder="Weight (kg)" style={inp} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <input type="number" value={pkgForm.length_cm} onChange={(e) => setPkgForm((p) => ({ ...p, length_cm: e.target.value }))} placeholder="L (cm)" style={inp} />
              <input type="number" value={pkgForm.width_cm} onChange={(e) => setPkgForm((p) => ({ ...p, width_cm: e.target.value }))} placeholder="W (cm)" style={inp} />
              <input type="number" value={pkgForm.height_cm} onChange={(e) => setPkgForm((p) => ({ ...p, height_cm: e.target.value }))} placeholder="H (cm)" style={inp} />
            </div>
            <input value={pkgForm.box_type} onChange={(e) => setPkgForm((p) => ({ ...p, box_type: e.target.value }))} placeholder="Box / Polybag type" style={inp} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setPkgModalOrder(null)} style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff' }}>Cancel</button>
              <button type="submit" className="btn-orange" style={{ padding: '7px 14px', borderRadius: 8 }}>Create &amp; Generate Label</button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT/CREATE TEMPLATE MODAL */}
      {editingTpl && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setEditingTpl(null)}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={handleSaveTemplate} style={{ background: '#fff', borderRadius: 14, padding: 20, width: 480, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>{editingTpl.id ? 'Edit Label Template' : 'Create Custom Label Template'}</strong>
            <input required value={editingTpl.name} onChange={(e) => setEditingTpl((t) => ({ ...t, name: e.target.value }))} placeholder="Template Name *" style={inp} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select value={editingTpl.template_type} onChange={(e) => setEditingTpl((t) => ({ ...t, template_type: e.target.value }))} style={inp}>
                <option value="large">Large 4-Code Label</option>
                <option value="mini">Mini 50×25 1-QR Label</option>
              </select>
              <select value={editingTpl.orientation} onChange={(e) => setEditingTpl((t) => ({ ...t, orientation: e.target.value }))} style={inp}>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
              <input type="number" step="0.5" value={editingTpl.width_mm} onChange={(e) => setEditingTpl((t) => ({ ...t, width_mm: e.target.value }))} placeholder="Width (mm)" style={inp} />
              <input type="number" step="0.5" value={editingTpl.height_mm} onChange={(e) => setEditingTpl((t) => ({ ...t, height_mm: e.target.value }))} placeholder="Height (mm)" style={inp} />
              <input type="number" step="0.5" value={editingTpl.margin_mm} onChange={(e) => setEditingTpl((t) => ({ ...t, margin_mm: e.target.value }))} placeholder="Margin (mm)" style={inp} />
              <input type="number" value={editingTpl.print_density} onChange={(e) => setEditingTpl((t) => ({ ...t, print_density: e.target.value }))} placeholder="Density" style={inp} />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setEditingTpl(null)} style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff' }}>Cancel</button>
              <button type="submit" className="btn-orange" style={{ padding: '7px 14px', borderRadius: 8 }}>Save Template</button>
            </div>
          </form>
        </div>
      )}

      {/* LIVE LABEL PREVIEW MODAL */}
      {previewModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setPreviewModal(null)}>
          <div style={{ background: '#fff', borderRadius: 14, padding: 18, maxWidth: 740, width: '100%', maxHeight: '90vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: 15 }}>Physical Millimetre Preview — {previewModal.label?.label_code}</strong>
                <div style={{ fontSize: 12, color: '#6b7280' }}>{previewModal.dims?.width_mm} × {previewModal.dims?.height_mm} mm ({previewModal.dims?.orientation})</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => downloadAuthenticatedPdf(`/shipping/labels/${previewModal.label.id}/pdf`, `${previewModal.label.label_code}.pdf`)} style={{ padding: '6px 12px', fontSize: 12, borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Download PDF</button>
                <button type="button" onClick={() => handleEnqueueExistingLabel(previewModal.label.id, 'manual')} className="btn-orange" style={{ padding: '6px 12px', fontSize: 12, borderRadius: 8 }}>Print via Desktop POS</button>
                <button type="button" onClick={() => setPreviewModal(null)} style={{ padding: '6px 12px', fontSize: 12, borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Close</button>
              </div>
            </div>
            {previewModal.overflow_warnings?.length > 0 && (
              <div style={{ background: '#fef3c7', border: '1px solid #fde68a', padding: '8px 12px', borderRadius: 8, fontSize: 12, color: '#92400e' }}>
                <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                {previewModal.overflow_warnings.join(' ')}
              </div>
            )}
            <iframe title="Shipping Label Preview" srcDoc={previewModal.html} style={{ width: '100%', minHeight: 540, border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff' }} />
          </div>
        </div>
      )}
    </div>
  );
}

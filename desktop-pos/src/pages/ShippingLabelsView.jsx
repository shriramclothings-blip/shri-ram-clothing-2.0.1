import React, { useState, useEffect, useCallback } from 'react';
import {
  Printer,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Eye,
  FileText,
  Layers,
  AlertTriangle,
  History,
  Settings2,
  Play,
  RotateCcw,
  QrCode,
} from 'lucide-react';
import { api, formatINR } from '../services/api';
import {
  detectLocalWindowsPrinters,
  syncPosPrintersToBackend,
  getPrintAgentPrefs,
  savePrintAgentPrefs,
  executeLocalPrintJob,
  flushPendingPrintAcks,
  getPendingPrintAcks,
} from '../services/shippingPrintAgent';

export default function ShippingLabelsView({ deviceInfo, notify }) {
  const [tab, setTab] = useState('queue'); // queue | orders | printers | history
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [presets, setPresets] = useState([]);
  const [serverPrinters, setServerPrinters] = useState([]);
  const [localPrinters, setLocalPrinters] = useState([]);
  const [history, setHistory] = useState([]);
  const [offlineAcks, setOfflineAcks] = useState([]);
  const [prefs, setPrefs] = useState({ autoPrintEnabled: true, silentPrint: true, defaultPrinterName: '' });

  const [selectedOrderIds, setSelectedOrderIds] = useState(new Set());
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('standard_ecommerce');
  const [selectedPresetCode, setSelectedPresetCode] = useState('standard_100x150');
  const [selectedPrinterName, setSelectedPrinterName] = useState('');
  const [allowReprint, setAllowReprint] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [previewModal, setPreviewModal] = useState(null);
  const [orderSearch, setOrderSearch] = useState('');

  const deviceCode = deviceInfo?.device_code || null;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsRes, ordRes, tplRes, preRes, prtRes, histRes, winPrinters, agentPrefs, pendAcks] = await Promise.all([
        api.get('/shipping/print-jobs', { params: { limit: 60 } }),
        api.get('/shipping/orders', { params: { limit: 40, search: orderSearch.trim() || undefined } }),
        api.get('/shipping/templates'),
        api.get('/shipping/presets'),
        api.get('/shipping/printers'),
        api.get('/shipping/print-history', { params: { limit: 50 } }),
        detectLocalWindowsPrinters(),
        getPrintAgentPrefs(),
        getPendingPrintAcks(),
      ]);
      setJobs(jobsRes.data?.jobs || []);
      setOrders(ordRes.data?.orders || []);
      setTemplates(tplRes.data?.templates || []);
      setPresets(preRes.data?.presets || []);
      setServerPrinters(prtRes.data?.printers || []);
      setLocalPrinters(winPrinters);
      setHistory(histRes.data?.history || []);
      setOfflineAcks(pendAcks);
      setPrefs(agentPrefs);
      if (!selectedPrinterName && (agentPrefs.defaultPrinterName || winPrinters[0]?.name)) {
        setSelectedPrinterName(agentPrefs.defaultPrinterName || winPrinters.find((p) => p.isDefault)?.name || winPrinters[0]?.name || '');
      }
    } catch (err) {
      notify?.('error', err?.response?.data?.message || 'Failed to load shipping label queue');
    } finally {
      setLoading(false);
    }
  }, [orderSearch, notify, selectedPrinterName]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSyncPrinters = async () => {
    const synced = await syncPosPrintersToBackend(deviceCode);
    const local = await detectLocalWindowsPrinters();
    setLocalPrinters(local);
    notify?.('success', `Detected ${local.length} Windows printer(s); synced ${synced.length} profile(s) with backend.`);
    loadAll();
  };

  const togglePref = async (key, val) => {
    const next = await savePrintAgentPrefs({ [key]: val });
    setPrefs(next);
    notify?.('info', 'Local POS print agent preferences updated.');
  };

  const handlePrintJobNow = async (job) => {
    const out = await executeLocalPrintJob(job, {
      silent: prefs.silentPrint !== false,
      explicitDeviceName: selectedPrinterName || job.printer_name || '',
    });
    if (out.ok) notify?.('success', `Printed ${job.job_code} on ${out.printer_name}`);
    else if (!out.skipped) notify?.('error', out.error || 'Failed to print job');
    loadAll();
  };

  const handleRetryJob = async (job) => {
    try {
      await api.post(`/shipping/print-jobs/${job.id}/retry`);
      notify?.('success', `Re-queued job ${job.job_code}`);
      loadAll();
    } catch (err) {
      notify?.('error', err?.response?.data?.message || 'Retry failed');
    }
  };

  const generateAndPreviewOrder = async (order) => {
    try {
      let labelId = order.latest_label?.id;
      if (!labelId || selectedTemplateKey) {
        const res = await api.post('/shipping/labels/generate', {
          order_id: order.id,
          package_id: order.packages?.[0]?.id || null,
          template_key: selectedTemplateKey,
          preset_code: selectedPresetCode,
        });
        labelId = res.data?.label?.id;
      }
      const ren = await api.get(`/shipping/labels/${labelId}/render`);
      setPreviewModal({
        label: ren.data?.label,
        dims: ren.data?.dims,
        html: ren.data?.html,
        warnings: ren.data?.overflow_warnings || [],
      });
      loadAll();
    } catch (err) {
      notify?.('error', err?.response?.data?.message || 'Failed to generate label preview');
    }
  };

  const handleDirectPrintOrder = async (order, mode = 'manual', templateOverride = null, presetOverride = null) => {
    try {
      const res = await api.post('/shipping/labels/generate', {
        order_id: order.id,
        package_id: order.packages?.[0]?.id || null,
        template_key: templateOverride || selectedTemplateKey,
        preset_code: presetOverride || (templateOverride === 'qr_only' && selectedPresetCode === 'standard_100x150' ? 'qr_square_75x75' : selectedPresetCode),
        enqueue_print: true,
        device_code: deviceCode || undefined,
        print_mode: mode,
      });
      const job = res.data?.print_job;
      if (job) {
        const out = await executeLocalPrintJob(job, {
          silent: prefs.silentPrint !== false,
          explicitDeviceName: selectedPrinterName || '',
        });
        if (out.ok) notify?.('success', `Label printed for Order ${order.order_id} on ${out.printer_name}`);
        else notify?.('error', out.error || 'Queued on server; local print failed');
      }
      loadAll();
    } catch (err) {
      notify?.('error', err?.response?.data?.message || 'Failed to print shipping label');
    }
  };

  const handleOpenOrderPdf = async (order) => {
    try {
      let labelId = order.latest_label?.id;
      if (!labelId) {
        const res = await api.post('/shipping/labels/generate', {
          order_id: order.id,
          package_id: order.packages?.[0]?.id || null,
          template_key: selectedTemplateKey,
          preset_code: selectedPresetCode,
        });
        labelId = res.data?.label?.id;
      }
      const pdfRes = await api.get(`/shipping/labels/${labelId}/pdf`, { responseType: 'arraybuffer' });
      const bytes = new Uint8Array(pdfRes.data);
      let bin = '';
      for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
      if (window.posDesktop?.openPdfBase64) {
        await window.posDesktop.openPdfBase64({ base64: btoa(bin), filename: `Shipping-Label-${order.order_id}.pdf` });
      }
    } catch (err) {
      notify?.('error', err?.response?.data?.message || 'Failed to open label PDF');
    }
  };

  const handleBulkPrintSelected = async (templateOverride = null) => {
    if (!selectedOrderIds.size) return notify?.('error', 'Select at least one order first');
    setBatchBusy(true);
    try {
      const bulkRes = await api.post('/shipping/print-jobs/bulk-enqueue', {
        order_ids: Array.from(selectedOrderIds),
        preset_code: templateOverride === 'qr_only' && selectedPresetCode === 'standard_100x150' ? 'qr_square_75x75' : selectedPresetCode,
        template_key: templateOverride || selectedTemplateKey,
        device_code: deviceCode || undefined,
        allow_reprint: allowReprint,
      });
      const queuedJobs = (bulkRes.data?.results || []).filter((r) => r.success && r.job_id);
      if (queuedJobs.length) {
        const pendRes = await api.get('/shipping/print-jobs/pending-for-device', {
          params: { device_code: deviceCode || undefined, include_unassigned: true },
        });
        const jobIdsSet = new Set(queuedJobs.map((q) => Number(q.job_id)));
        const toPrint = (pendRes.data?.jobs || []).filter((j) => jobIdsSet.has(Number(j.id)));
        let ok = 0;
        let fail = 0;
        for (const j of toPrint) {
          const out = await executeLocalPrintJob(j, { silent: true, explicitDeviceName: selectedPrinterName || '' });
          if (out.ok) ok++;
          else if (!out.skipped) fail++;
        }
        notify?.(fail ? 'info' : 'success', `Batch complete: ${ok} printed, ${fail} failed (${bulkRes.data?.failed || 0} skipped).`);
      } else {
        notify?.('info', `No new print jobs queued (${bulkRes.data?.failed || 0} skipped/already printed).`);
      }
      loadAll();
    } catch (err) {
      notify?.('error', err?.response?.data?.message || 'Bulk print failed');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleFlushAcks = async () => {
    const out = await flushPendingPrintAcks();
    notify?.('success', `Synchronized ${out.flushed} offline print confirmation(s); ${out.remaining} remaining.`);
    loadAll();
  };

  const pendingCount = jobs.filter((j) => ['pending', 'queued', 'processing'].includes(j.status)).length;
  const failedCount = jobs.filter((j) => j.status === 'failed').length;

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header Bar */}
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Printer size={18} /> Shipping Labels &amp; Connected POS Print Agent
          </h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Terminal: <strong>{deviceCode || 'UNREGISTERED'}</strong> · Windows Printers Detected: <strong>{localPrinters.length}</strong> · Pending Jobs: <strong>{pendingCount}</strong> · Failed: <strong style={{ color: failedCount ? '#DC2626' : 'inherit' }}>{failedCount}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, background: 'var(--bg-subtle)', padding: '6px 10px', borderRadius: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={prefs.autoPrintEnabled !== false} onChange={(e) => togglePref('autoPrintEnabled', e.target.checked)} />
            Auto-Print Agent
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, background: 'var(--bg-subtle)', padding: '6px 10px', borderRadius: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={prefs.silentPrint !== false} onChange={(e) => togglePref('silentPrint', e.target.checked)} />
            Silent Thermal Mode
          </label>
          {offlineAcks.length > 0 && (
            <button type="button" className="btn btn-amber" style={{ fontSize: 12, padding: '6px 10px' }} onClick={handleFlushAcks}>
              Sync {offlineAcks.length} Offline ACK(s)
            </button>
          )}
          <button type="button" className="btn btn-outline" style={{ fontSize: 12 }} onClick={loadAll}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[
          { key: 'queue', label: `Print Queue (${jobs.length})` },
          { key: 'orders', label: `Manual & Bulk Shipping Print (${orders.length})` },
          { key: 'printers', label: `Printers & Profiles (${localPrinters.length})` },
          { key: 'history', label: `Print History & Logs (${history.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={tab === t.key ? 'btn btn-navy' : 'btn btn-outline'}
            style={{ fontSize: 12.5, padding: '7px 14px' }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PRINT QUEUE */}
      {tab === 'queue' && (
        <div className="card" style={{ padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <strong style={{ fontSize: 14 }}>Centralized Print Queue (Website + Shipment Portal + POS)</strong>
            <select
              className="select"
              style={{ width: 240, height: 32, fontSize: 12 }}
              value={selectedPrinterName}
              onChange={(e) => {
                setSelectedPrinterName(e.target.value);
                savePrintAgentPrefs({ defaultPrinterName: e.target.value });
              }}
            >
              <option value="">Auto-Select Default Printer</option>
              {localPrinters.map((p) => (
                <option key={p.name} value={p.name}>{p.displayName || p.name} {p.isDefault ? '(Windows Default)' : ''}</option>
              ))}
            </select>
          </div>
          <div className="table-wrap">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Job Code</th>
                  <th>Order / Package</th>
                  <th>Label / Size</th>
                  <th>Mode</th>
                  <th>Target Printer / Device</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td><code>{j.job_code}</code></td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{j.order_code || `#${j.order_id}`}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{j.customer_name} {j.package_code ? `· ${j.package_code}` : ''}</div>
                    </td>
                    <td>
                      <div>{j.label_code}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{Number(j.width_mm)} × {Number(j.height_mm)} mm ({j.orientation})</div>
                    </td>
                    <td><span className="badge badge-blue" style={{ textTransform: 'uppercase' }}>{j.print_mode}</span></td>
                    <td style={{ fontSize: 12 }}>{j.printer_name || selectedPrinterName || 'Any Online POS Printer'}<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{j.device_code || 'Unassigned Pool'}</div></td>
                    <td>
                      <span className={`badge ${j.status === 'printed' ? 'badge-green' : j.status === 'failed' ? 'badge-red' : 'badge-amber'}`}>
                        {j.status}
                      </span>
                      {j.error_message && <div style={{ fontSize: 11, color: '#DC2626', maxWidth: 200 }}>{j.error_message}</div>}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {['pending', 'queued', 'failed'].includes(j.status) && (
                          <button type="button" className="btn btn-navy" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => handlePrintJobNow(j)}>
                            <Play size={11} /> Print Now
                          </button>
                        )}
                        {j.status === 'failed' && (
                          <button type="button" className="btn btn-outline" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => handleRetryJob(j)}>
                            <RotateCcw size={11} /> Re-queue
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && jobs.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24 }}>No print jobs queued yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: MANUAL & BULK PRINTING */}
      {tab === 'orders' && (
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                style={{ width: 220, height: 34 }}
                placeholder="Search order ID, name, PIN, AWB..."
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
              />
              <select className="select" style={{ height: 34, fontSize: 12 }} value={selectedTemplateKey} onChange={(e) => setSelectedTemplateKey(e.target.value)}>
                {templates.map((t) => <option key={t.id} value={t.template_key}>{t.name}</option>)}
              </select>
              <select className="select" style={{ height: 34, fontSize: 12 }} value={selectedPresetCode} onChange={(e) => setSelectedPresetCode(e.target.value)}>
                {presets.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <input type="checkbox" checked={allowReprint} onChange={(e) => setAllowReprint(e.target.checked)} />
                Allow Reprint
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" disabled={batchBusy || !selectedOrderIds.size} className="btn btn-navy" style={{ fontSize: 12 }} onClick={() => handleBulkPrintSelected()}>
                <Layers size={13} /> {batchBusy ? 'Printing Batch...' : `Bulk Print Selected (${selectedOrderIds.size})`}
              </button>
              <button type="button" disabled={batchBusy || !selectedOrderIds.size} className="btn btn-outline" style={{ fontSize: 12, borderColor: '#059669', color: '#059669' }} onClick={() => handleBulkPrintSelected('qr_only')}>
                <QrCode size={13} /> Bulk QR-Only ({selectedOrderIds.size})
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="pos-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      checked={orders.length > 0 && selectedOrderIds.size === orders.length}
                      onChange={() => setSelectedOrderIds(selectedOrderIds.size === orders.length ? new Set() : new Set(orders.map((o) => o.id)))}
                    />
                  </th>
                  <th>Order / Invoice</th>
                  <th>Customer / Destination</th>
                  <th>Packages &amp; Stage</th>
                  <th>Label Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedOrderIds.has(o.id)}
                        onChange={() => {
                          setSelectedOrderIds((prev) => {
                            const next = new Set(prev);
                            next.has(o.id) ? next.delete(o.id) : next.add(o.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{o.order_id}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{o.invoice_number || 'Pending Invoice'} · {formatINR(o.total)}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{o.full_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{o.city}, {o.state} — {o.pincode} · {o.mobile}</div>
                    </td>
                    <td>
                      <span className="badge badge-slate">{o.fulfilment_stage}</span>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{o.package_count || 0} pkg(s) · AWB: {o.awb_number || 'Pending'}</div>
                    </td>
                    <td>
                      {o.latest_label ? (
                        <div>
                          <span className={`badge ${o.latest_label.status === 'printed' ? 'badge-green' : 'badge-amber'}`}>{o.latest_label.status}</span>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{o.latest_label.label_code} ({o.latest_label.print_count} prints)</div>
                        </div>
                      ) : (
                        <span className="badge badge-slate">Not Generated</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 5 }}>
                        <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => generateAndPreviewOrder(o)}>
                          <Eye size={12} /> Preview
                        </button>
                        <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => handleOpenOrderPdf(o)}>
                          <FileText size={12} /> PDF
                        </button>
                        <button type="button" className="btn btn-navy" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => handleDirectPrintOrder(o, o.latest_label?.status === 'printed' ? 'reprint' : 'manual')}>
                          <Printer size={12} /> {o.latest_label?.status === 'printed' ? 'Reprint' : 'Print'}
                        </button>
                        <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11.5, borderColor: '#059669', color: '#059669' }} title="Print Only QR Code (carries full shipping & customer details)" onClick={() => handleDirectPrintOrder(o, 'manual', 'qr_only')}>
                          <QrCode size={12} /> QR Only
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

      {/* TAB 3: PRINTERS & PROFILES */}
      {tab === 'printers' && (
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <strong style={{ fontSize: 14 }}><Settings2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Connected Windows Printers &amp; Label Profiles</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Assign shipping thermal printers (100×150, 50×25) and sync capabilities with Website Admin &amp; Shipment Portal.</div>
            </div>
            <button type="button" className="btn btn-navy" style={{ fontSize: 12 }} onClick={handleSyncPrinters}>
              <RefreshCw size={13} /> Detect &amp; Sync Printers
            </button>
          </div>

          <div className="table-wrap">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Printer Name</th>
                  <th>Driver / Description</th>
                  <th>POS Device</th>
                  <th>Supported Presets</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {serverPrinters.map((pr) => (
                  <tr key={pr.id}>
                    <td><strong>{pr.printer_name}</strong>{pr.is_default && <span className="badge badge-green" style={{ marginLeft: 6 }}>DEFAULT</span>}</td>
                    <td style={{ fontSize: 11.5 }}>{pr.driver_name || 'Standard Spooler'}</td>
                    <td style={{ fontSize: 11.5 }}>{pr.device_code || '-'}</td>
                    <td style={{ fontSize: 11 }}>{(pr.supported_presets || []).join(', ')}</td>
                    <td><span className={`badge ${pr.status === 'online' ? 'badge-green' : 'badge-red'}`}>{pr.status}</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: '4px 9px', fontSize: 11.5 }}
                        onClick={async () => {
                          await api.put(`/shipping/printers/${pr.id}`, { is_default: true });
                          savePrintAgentPrefs({ defaultPrinterName: pr.printer_name });
                          setSelectedPrinterName(pr.printer_name);
                          notify?.('success', `Set "${pr.printer_name}" as central default shipping printer`);
                          loadAll();
                        }}
                      >
                        Set Default
                      </button>
                    </td>
                  </tr>
                ))}
                {localPrinters.filter((lp) => !serverPrinters.some((sp) => sp.printer_name === lp.name)).map((lp) => (
                  <tr key={lp.name}>
                    <td><strong>{lp.name}</strong></td>
                    <td style={{ fontSize: 11.5 }}>{lp.description || lp.displayName}</td>
                    <td style={{ fontSize: 11.5 }}>{deviceCode || 'Local PC'}</td>
                    <td style={{ fontSize: 11 }}>Not synced yet</td>
                    <td><span className="badge badge-amber">detected</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <button type="button" className="btn btn-navy" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={handleSyncPrinters}>Sync Now</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PRINT HISTORY */}
      {tab === 'history' && (
        <div className="card" style={{ padding: 14 }}>
          <strong style={{ fontSize: 14, display: 'block', marginBottom: 10 }}><History size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Synchronized Print History Ledger</strong>
          <div className="table-wrap">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Job</th>
                  <th>Order / Label</th>
                  <th>Mode</th>
                  <th>Status / Confirmation</th>
                  <th>Printer</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td style={{ fontSize: 11 }}>{new Date(h.created_at).toLocaleString('en-IN')}</td>
                    <td><code>{h.job_code || `#${h.job_id}`}</code></td>
                    <td style={{ fontSize: 11.5 }}>{h.order_code || '-'} · {h.label_code || '-'}</td>
                    <td><span className="badge badge-slate">{h.print_mode}</span></td>
                    <td>
                      <span className={`badge ${h.status === 'printed' ? 'badge-green' : h.status === 'failed' ? 'badge-red' : 'badge-amber'}`}>{h.status}</span>
                      {h.confirmation_level && <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{h.confirmation_level}</div>}
                    </td>
                    <td style={{ fontSize: 11.5 }}>{h.printer_name || '-'}</td>
                    <td style={{ fontSize: 11.5 }}>{h.error_message || h.detail || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LIVE LABEL PREVIEW MODAL (EXACT MILLIMETRES) */}
      {previewModal && (
        <div className="modal-backdrop" onClick={() => setPreviewModal(null)}>
          <div className="modal-panel" style={{ width: 680, maxHeight: '90vh', overflow: 'auto', padding: 18 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 800 }}>Millimetre Label Preview — {previewModal.label?.label_code}</h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Physical Size: {previewModal.dims?.width_mm} × {previewModal.dims?.height_mm} mm ({previewModal.dims?.orientation})
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-navy"
                  style={{ fontSize: 12 }}
                  onClick={async () => {
                    if (!window.posDesktop?.printHtml) return;
                    const res = await window.posDesktop.printHtml({
                      html: previewModal.html,
                      deviceName: selectedPrinterName || '',
                      silent: false,
                      pageType: 'shipping-label',
                      labelWidthMm: previewModal.dims?.width_mm || 100,
                      labelHeightMm: previewModal.dims?.height_mm || 150,
                    });
                    if (res?.success) notify?.('success', 'Label sent to Windows printer');
                    else notify?.('error', res?.error || 'Print failed');
                  }}
                >
                  <Printer size={13} /> Print Label
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setPreviewModal(null)}>Close</button>
              </div>
            </div>

            {previewModal.warnings?.length > 0 && (
              <div style={{ background: '#FEF3C7', border: '1px solid #FDE68A', padding: '8px 12px', borderRadius: 8, marginBottom: 10, fontSize: 12, color: '#92400E', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={15} /> {previewModal.warnings.join(' ')}
              </div>
            )}

            <div style={{ background: '#E5E7EB', padding: 16, borderRadius: 10, display: 'flex', justifyContent: 'center' }}>
              <iframe
                title="Shipping Label Preview"
                srcDoc={previewModal.html}
                style={{ width: '100%', minHeight: 520, border: 'none', background: '#fff', borderRadius: 6 }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

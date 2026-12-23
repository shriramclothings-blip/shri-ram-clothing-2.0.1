import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import DashboardLayout from '../components/layout/DashboardLayout';
import { shippingWorkflowService } from '../services/shippingWorkflow.service';
import { STORAGE_KEYS } from '../config/constants';
import toast from 'react-hot-toast';
import {
  Package, CheckCircle2, ScanBarcode, Printer, Eye, FileText,
  Truck, AlertTriangle, RefreshCw, Layers, ShieldCheck, Box, QrCode,
} from 'lucide-react';

const STAGE_TABS = [
  { key: '', label: 'All Orders' },
  { key: 'order_received', label: 'Incoming' },
  { key: 'pending_verification', label: 'Pending Verification' },
  { key: 'verified', label: 'Verified' },
  { key: 'picking_in_progress', label: 'Picking' },
  { key: 'packing_in_progress', label: 'Packing' },
  { key: 'packed', label: 'Packed' },
  { key: 'label_generated', label: 'Label Generated' },
  { key: 'printing_pending', label: 'Printing Pending' },
  { key: 'label_printed', label: 'Label Printed' },
  { key: 'ready_for_dispatch', label: 'Ready Dispatch' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'delivery_failed', label: 'Failed' },
  { key: 'returned', label: 'Returned' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function FulfilmentWorkflowPage() {
  const [searchParams] = useSearchParams();
  const [dash, setDash] = useState(null);
  const [orders, setOrders] = useState([]);
  const [stageFilter, setStageFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState(null); // detail payload
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [presets, setPresets] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [printers, setPrinters] = useState([]);
  const [chosenPreset, setChosenPreset] = useState('standard_100x150');
  const [chosenTemplate, setChosenTemplate] = useState('standard_ecommerce');
  const [chosenPrinterId, setChosenPrinterId] = useState('');
  const [recommendation, setRecommendation] = useState(null);

  const [scanInput, setScanInput] = useState('');
  const [pkgForm, setPkgForm] = useState({ weight_kg: '0.5', length_cm: '25', width_cm: '20', height_cm: '6', box_type: 'Polybag / Box', notes: '' });
  const [pkgSelectedItems, setPkgSelectedItems] = useState({});
  const [dispatchTracking, setDispatchTracking] = useState('');
  const [dispatchCourier, setDispatchCourier] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [verifyNotes, setVerifyNotes] = useState('');
  const scanRef = useRef(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, oRes, pRes, tRes, prRes] = await Promise.all([
        shippingWorkflowService.getDashboard(),
        shippingWorkflowService.listOrders({ fulfilment_stage: stageFilter || undefined, search: search.trim() || undefined, limit: 40 }),
        shippingWorkflowService.listPresets(),
        shippingWorkflowService.listTemplates(),
        shippingWorkflowService.listPrinters(),
      ]);
      if (dRes.data?.data) setDash(dRes.data.data);
      setOrders(oRes.data?.orders || []);
      setPresets(pRes.data?.presets || []);
      setTemplates(tRes.data?.templates || []);
      setPrinters(prRes.data?.printers || []);
    } finally {
      setLoading(false);
    }
  }, [stageFilter, search]);

  const openOrder = useCallback(async (orderId) => {
    const res = await shippingWorkflowService.getOrderDetail(orderId);
    if (res.error) return toast.error(res.error.message || 'Failed to load order workspace');
    const detail = res.data?.data;
    setSelectedOrder(detail);
    setDispatchTracking(detail?.shipment?.tracking_number || detail?.order?.tracking_id || '');
    setDispatchCourier(detail?.shipment?.courier_name || detail?.order?.courier_name || '');
    const initItems = {};
    (detail?.items || []).forEach((it) => { initItems[it.id] = true; });
    setPkgSelectedItems(initItems);

    const recRes = await shippingWorkflowService.recommendLabelSize({
      order_id: detail?.order?.id,
      package_id: detail?.packages?.[0]?.id || null,
      printer_id: chosenPrinterId ? Number(chosenPrinterId) : null,
    });
    if (recRes.data) setRecommendation(recRes.data);
  }, [chosenPrinterId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    const initOrder = searchParams.get('order');
    if (initOrder) openOrder(initOrder);
  }, [searchParams, openOrder]);

  // Real-time Socket.IO sync across Website, Shipment Portal & Desktop POS
  useEffect(() => {
    const baseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    const socket = io(baseUrl, { auth: { token }, transports: ['websocket', 'polling'] });
    const refreshBoth = () => {
      loadList();
      if (selectedOrder?.order?.id) openOrder(selectedOrder.order.id);
    };
    ['shipping:order_received', 'shipping:order_verified', 'shipping:picking_updated', 'shipping:package_updated', 'shipping:label_generated', 'shipping:print_job_updated', 'shipping:dispatch_updated']
      .forEach((ev) => socket.on(ev, refreshBoth));
    return () => socket.disconnect();
  }, [loadList, openOrder, selectedOrder?.order?.id]);

  const handleVerify = async (status) => {
    const res = await shippingWorkflowService.verifyOrder(selectedOrder.order.id, {
      verification_status: status,
      verification_notes: verifyNotes,
    });
    if (res.error) return toast.error(res.error.message || 'Verification failed');
    toast.success(`Order ${selectedOrder.order.order_id} marked "${status}"`);
    await openOrder(selectedOrder.order.id);
    loadList();
  };

  const handleScanBarcode = async (e) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    const res = await shippingWorkflowService.scanPickingItem(selectedOrder.order.id, { scanned_code: scanInput.trim(), qty: 1 });
    if (res.error) {
      toast.error(res.error.message || 'Wrong product scanned!', { duration: 5000 });
    } else {
      toast.success(`Verified & picked: ${res.data.matched_item?.expected_title} (${res.data.matched_item?.expected_color || ''} ${res.data.matched_item?.expected_size || ''})`);
      setScanInput('');
      await openOrder(selectedOrder.order.id);
      loadList();
    }
    scanRef.current?.focus();
  };

  const handleManualPickRow = async (pk) => {
    const res = await shippingWorkflowService.scanPickingItem(selectedOrder.order.id, {
      order_item_id: pk.order_item_id,
      scanned_code: pk.expected_barcode || pk.expected_sku || 'STAFF-VERIFIED',
      qty: 1,
    });
    if (res.error) return toast.error(res.error.message || 'Pick failed');
    toast.success(`Picked ${pk.expected_title}`);
    await openOrder(selectedOrder.order.id);
  };

  const handleCreatePackage = async (e) => {
    e.preventDefault();
    const chosenItems = (selectedOrder.items || [])
      .filter((it) => pkgSelectedItems[it.id])
      .map((it) => ({ order_item_id: it.id, packed_qty: it.quantity, scan_verified: true }));
    if (!chosenItems.length) return toast.error('Select at least one product for this package');

    const res = await shippingWorkflowService.createPackage(selectedOrder.order.id, {
      ...pkgForm,
      items: chosenItems,
      mark_packed: true,
      generate_label: true,
      preset_code: chosenPreset,
      template_key: chosenTemplate,
    });
    if (res.error) return toast.error(res.error.message || 'Failed to create package');
    toast.success(`Created & packed ${res.data.package?.package_code} + generated shipping label`);
    await openOrder(selectedOrder.order.id);
    loadList();
  };

  const handleGenerateLabel = async ({ enqueuePrint = false, packageId = null, printMode = 'manual', templateOverride = null } = {}) => {
    const tpl = templateOverride || chosenTemplate;
    const pre = tpl === 'qr_only' && chosenPreset === 'standard_100x150' ? 'qr_square_75x75' : chosenPreset;
    const res = await shippingWorkflowService.generateLabel({
      order_id: selectedOrder.order.id,
      package_id: packageId || selectedOrder.packages?.[0]?.id || null,
      preset_code: pre,
      template_key: tpl,
      enqueue_print: enqueuePrint,
      printer_id: chosenPrinterId ? Number(chosenPrinterId) : null,
      print_mode: printMode,
    });
    if (res.error) return toast.error(res.error.message || 'Label generation failed');
    if (res.data?.overflow_warnings?.length) {
      toast(res.data.overflow_warnings[0], { icon: '⚠️', duration: 5000 });
    }
    toast.success(enqueuePrint ? `Label generated & sent to POS Print Queue (${res.data.print_job?.job_code})` : `Generated 4-code label ${res.data.label?.label_code}`);
    await openOrder(selectedOrder.order.id);
    loadList();
  };

  const handlePreviewLabel = async (labelId) => {
    const res = await shippingWorkflowService.renderLabel(labelId);
    if (res.error) return toast.error(res.error.message || 'Failed to render label preview');
    setPreviewData(res.data);
  };

  const handlePrintExistingLabel = async (labelId, mode = 'manual') => {
    const res = await shippingWorkflowService.enqueuePrintJob({
      label_id: labelId,
      printer_id: chosenPrinterId ? Number(chosenPrinterId) : null,
      print_mode: mode,
    });
    if (res.error) return toast.error(res.error.message || 'Print enqueue failed');
    toast.success(`Sent to Desktop POS Print Queue (${res.data.job?.job_code})`);
    await openOrder(selectedOrder.order.id);
    loadList();
  };

  const handleDispatchStage = async (stage) => {
    const res = await shippingWorkflowService.dispatchOrder(selectedOrder.order.id, {
      stage,
      tracking_number: dispatchTracking.trim() || null,
      courier_name: dispatchCourier.trim() || null,
    });
    if (res.error) return toast.error(res.error.message || 'Failed to update dispatch stage');
    toast.success(`Order moved to "${stage}"`);
    await openOrder(selectedOrder.order.id);
    loadList();
  };

  const handleBulkPrint = async (templateOverride = null) => {
    if (!selectedIds.size) return toast.error('Select at least one order');
    const tpl = templateOverride || chosenTemplate;
    const pre = tpl === 'qr_only' && chosenPreset === 'standard_100x150' ? 'qr_square_75x75' : chosenPreset;
    const res = await shippingWorkflowService.bulkEnqueuePrintJobs({
      order_ids: Array.from(selectedIds),
      preset_code: pre,
      template_key: tpl,
      printer_id: chosenPrinterId ? Number(chosenPrinterId) : null,
    });
    if (res.error) return toast.error(res.error.message || 'Bulk print failed');
    toast.success(`Queued ${res.data.queued} label(s) for Desktop POS printing (${res.data.failed} skipped)`);
    loadList();
  };

  const handleBulkPdf = async () => {
    if (!selectedIds.size) return toast.error('Select at least one order');
    try {
      await shippingWorkflowService.downloadBulkPdf({ order_ids: Array.from(selectedIds), preset_code: chosenPreset });
      toast.success('Downloaded batch shipping label PDF');
    } catch (e) {
      toast.error(e.message || 'Bulk PDF failed');
    }
  };

  const ordStats = dash?.orders || {};

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 max-w-[1650px] mx-auto space-y-5">
        {/* Title & Global Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-950">Warehouse Fulfilment, Picking, Multi-Package &amp; 4-Code Label Workstation</h1>
            <p className="text-sm text-gray-500">Centralized Order Verification -&gt; Barcode Picking -&gt; Multi-Package Packing -&gt; Desktop POS Automatic &amp; Batch Printing</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="form-select !w-auto text-xs" value={chosenTemplate} onChange={(e) => setChosenTemplate(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.template_key}>{t.name}</option>)}
            </select>
            <select className="form-select !w-auto text-xs" value={chosenPreset} onChange={(e) => setChosenPreset(e.target.value)}>
              {presets.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
            </select>
            <select className="form-select !w-auto text-xs" value={chosenPrinterId} onChange={(e) => setChosenPrinterId(e.target.value)}>
              <option value="">Auto POS Printer</option>
              {printers.map((pr) => <option key={pr.id} value={pr.id}>{pr.printer_name} ({pr.status})</option>)}
            </select>
            <button type="button" onClick={loadList} className="btn btn-secondary btn-sm">
              <RefreshCw className="w-4 h-4" /> Sync
            </button>
          </div>
        </div>

        {/* Live KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {[
            ['Incoming', ordStats.incoming_orders || 0],
            ['Pending Verify', ordStats.pending_verification || 0],
            ['Verified', ordStats.verified_orders || 0],
            ['Picking', ordStats.picking_in_progress || 0],
            ['Packing', (ordStats.packing_in_progress || 0) + (ordStats.packed_orders || 0)],
            ['Label Printed', ordStats.label_printed || 0],
            ['Ready Dispatch', ordStats.ready_for_dispatch || 0],
            ['Printers Online', dash?.printers?.online_printers || 0],
          ].map(([lbl, val]) => (
            <div key={lbl} className="bg-white border border-gray-200 rounded-xl p-3">
              <div className="text-[11px] font-semibold text-gray-500 uppercase">{lbl}</div>
              <div className="text-xl font-extrabold text-zinc-900 mt-1">{val}</div>
            </div>
          ))}
        </div>

        {/* Stage Filter Bar */}
        <div className="flex flex-wrap gap-1.5">
          {STAGE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStageFilter(t.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                stageFilter === t.key ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* LEFT: ORDERS QUEUE */}
          <div className="xl:col-span-5 bg-white border border-gray-200 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <input
                className="form-input flex-1 text-sm"
                placeholder="Search Order, Invoice, Phone, PIN, AWB..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {selectedIds.size > 0 && (
                <div className="flex gap-1.5 flex-wrap">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleBulkPrint()}>
                    <Layers className="w-3.5 h-3.5" /> Print ({selectedIds.size})
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm !text-emerald-700 !border-emerald-400" onClick={() => handleBulkPrint('qr_only')}>
                    <QrCode className="w-3.5 h-3.5" /> QR-Only ({selectedIds.size})
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleBulkPdf}>
                    <FileText className="w-3.5 h-3.5" /> Batch PDF
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-gray-500">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={orders.length > 0 && selectedIds.size === orders.length}
                  onChange={() => setSelectedIds(selectedIds.size === orders.length ? new Set() : new Set(orders.map((o) => o.id)))}
                />
                Select All Visible ({orders.length})
              </label>
              {selectedIds.size > 0 && (
                <button type="button" className="text-red-600 font-semibold" onClick={() => setSelectedIds(new Set())}>Deselect All</button>
              )}
            </div>

            <div className="divide-y divide-gray-100 max-h-[700px] overflow-y-auto">
              {loading && !orders.length ? (
                <div className="p-8 text-center text-sm text-gray-500">Synchronizing centralized orders...</div>
              ) : orders.map((o) => {
                const active = selectedOrder?.order?.id === o.id;
                return (
                  <div
                    key={o.id}
                    onClick={() => openOrder(o.id)}
                    className={`p-3 cursor-pointer rounded-xl transition flex items-start gap-3 ${active ? 'bg-amber-50/70 border border-amber-300' : 'hover:bg-gray-50'}`}
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selectedIds.has(o.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => setSelectedIds((prev) => {
                        const n = new Set(prev);
                        n.has(o.id) ? n.delete(o.id) : n.add(o.id);
                        return n;
                      })}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-zinc-900 font-mono">{o.order_id}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 text-zinc-800">{o.fulfilment_stage}</span>
                      </div>
                      <div className="text-xs text-gray-700 font-medium mt-0.5">{o.full_name} · {o.city}, {o.pincode}</div>
                      <div className="flex flex-wrap gap-2 mt-1 text-[11px] text-gray-500">
                        <span>{o.item_count} items ({o.unit_count} pcs)</span>
                        <span>· {o.package_count || 0} pkg(s)</span>
                        <span>· {String(o.payment_method || '').toUpperCase()} ₹{Number(o.total || 0).toLocaleString('en-IN')}</span>
                        {o.latest_label && <span className="text-emerald-700 font-semibold">· Label: {o.latest_label.status}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: FULFILMENT STEP-BY-STEP WORKBENCH */}
          <div className="xl:col-span-7 space-y-4">
            {!selectedOrder ? (
              <div className="bg-white border border-dashed border-gray-300 rounded-2xl p-12 text-center text-gray-500">
                <Package className="w-10 h-10 mx-auto mb-3 text-gray-400" />
                <div className="font-semibold text-zinc-800">Select any order on the left to open the Warehouse Fulfilment Workbench</div>
                <div className="text-xs mt-1">Verify customer &amp; stock -&gt; Barcode Pick -&gt; Create Multi-Packages -&gt; Generate 4-Code Label -&gt; Print on Desktop POS -&gt; Dispatch</div>
              </div>
            ) : (
              <>
                {/* STEP 2: VERIFICATION CARD */}
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-amber-700">Step 1–2 · Order &amp; Address Verification</div>
                      <h2 className="text-lg font-extrabold font-mono text-zinc-900">{selectedOrder.order.order_id} · Invoice: {selectedOrder.order.invoice_number || 'Pending'}</h2>
                    </div>
                    <div className="flex gap-2">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${selectedOrder.order.verification_status === 'verified' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        Verification: {selectedOrder.order.verification_status}
                      </span>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 text-xs bg-gray-50 p-3 rounded-xl">
                    <div>
                      <div className="font-bold text-gray-500">CONSIGNEE &amp; ADDRESS</div>
                      <div className="font-bold text-zinc-900 mt-0.5">{selectedOrder.order.full_name} ({selectedOrder.order.mobile})</div>
                      <div className="text-gray-700">{selectedOrder.order.address}, {selectedOrder.order.city}, {selectedOrder.order.state} — <strong>{selectedOrder.order.pincode}</strong></div>
                    </div>
                    <div>
                      <div className="font-bold text-gray-500">PAYMENT &amp; SHIPMENT</div>
                      <div className="mt-0.5">Method: <strong className="uppercase">{selectedOrder.order.payment_method}</strong> ({selectedOrder.order.payment_status}) · Total: <strong>₹{Number(selectedOrder.order.total || 0).toLocaleString('en-IN')}</strong></div>
                      <div>Courier: <strong>{selectedOrder.shipment?.courier_name || selectedOrder.order.courier_name || 'Pending Assignment'}</strong> · AWB: <strong>{selectedOrder.shipment?.tracking_number || selectedOrder.order.tracking_id || 'Pending'}</strong></div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 items-center">
                    <input className="form-input flex-1 text-xs" placeholder="Verification / handling notes..." value={verifyNotes} onChange={(e) => setVerifyNotes(e.target.value)} />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleVerify('verified')}>
                      <ShieldCheck className="w-4 h-4" /> Verify Order
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleVerify('on_hold')}>Hold</button>
                  </div>
                </div>

                {/* STEP 3: PICKING WITH BARCODE SCAN VERIFICATION */}
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-amber-700">Step 3 · Warehouse Picking &amp; Barcode Verification</div>
                      <div className="text-xs text-gray-500">Scan exact product SKU or EAN-13 barcode. Wrong SKUs/colours/sizes are blocked automatically.</div>
                    </div>
                    <form onSubmit={handleScanBarcode} className="flex gap-2">
                      <input
                        ref={scanRef}
                        className="form-input text-xs w-56 font-mono"
                        placeholder="Scan Barcode / SKU & Enter..."
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                      />
                      <button type="submit" className="btn btn-primary btn-sm"><ScanBarcode className="w-4 h-4" /> Verify Scan</button>
                    </form>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 text-left text-gray-500">
                          <th className="p-2">Product</th>
                          <th className="p-2">Colour / Size</th>
                          <th className="p-2">SKU / Barcode</th>
                          <th className="p-2">Picked / Qty</th>
                          <th className="p-2">Status</th>
                          <th className="p-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {(selectedOrder.picking_items || []).map((pk) => {
                          const done = Number(pk.picked_qty) >= Number(pk.ordered_qty);
                          return (
                            <tr key={pk.id}>
                              <td className="p-2 font-semibold">{pk.expected_title}</td>
                              <td className="p-2">{[pk.expected_color, pk.expected_size].filter(Boolean).join(' / ') || '-'}</td>
                              <td className="p-2 font-mono">{pk.expected_sku || '-'} · {pk.expected_barcode || '-'}</td>
                              <td className="p-2 font-bold">{pk.picked_qty} / {pk.ordered_qty}</td>
                              <td className="p-2">
                                <span className={`px-2 py-0.5 rounded-full font-bold ${done ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                                  {pk.status}
                                </span>
                                {pk.mismatch_count > 0 && <div className="text-[10px] text-red-600">{pk.mismatch_count} mismatch(es)</div>}
                              </td>
                              <td className="p-2 text-right">
                                {!done && (
                                  <button type="button" className="btn btn-secondary btn-sm text-[11px]" onClick={() => handleManualPickRow(pk)}>Pick +1</button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* STEP 4: MULTI-PACKAGE PACKING */}
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-amber-700">Step 4 · Multi-Package Creation &amp; Dimensions</div>
                      <div className="text-xs text-gray-500">Create 1 or more packages for this order, record parcel weight/dimensions, and auto-generate labels.</div>
                    </div>
                    {recommendation && (
                      <span className="text-[11px] bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full font-semibold">
                        Smart Recommendation: {recommendation.recommended_preset}
                      </span>
                    )}
                  </div>

                  <form onSubmit={handleCreatePackage} className="bg-gray-50 p-3 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap gap-2 text-xs">
                      {(selectedOrder.items || []).map((it) => (
                        <label key={it.id} className="inline-flex items-center gap-1.5 bg-white border border-gray-200 px-2.5 py-1 rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(pkgSelectedItems[it.id])}
                            onChange={(e) => setPkgSelectedItems((p) => ({ ...p, [it.id]: e.target.checked }))}
                          />
                          <span>{it.title} ({[it.color, it.size].filter(Boolean).join('/')}) ×{it.quantity}</span>
                        </label>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                      <input type="number" step="0.01" className="form-input text-xs" placeholder="Weight (kg)" value={pkgForm.weight_kg} onChange={(e) => setPkgForm((p) => ({ ...p, weight_kg: e.target.value }))} />
                      <input type="number" step="0.1" className="form-input text-xs" placeholder="Length (cm)" value={pkgForm.length_cm} onChange={(e) => setPkgForm((p) => ({ ...p, length_cm: e.target.value }))} />
                      <input type="number" step="0.1" className="form-input text-xs" placeholder="Width (cm)" value={pkgForm.width_cm} onChange={(e) => setPkgForm((p) => ({ ...p, width_cm: e.target.value }))} />
                      <input type="number" step="0.1" className="form-input text-xs" placeholder="Height (cm)" value={pkgForm.height_cm} onChange={(e) => setPkgForm((p) => ({ ...p, height_cm: e.target.value }))} />
                      <input className="form-input text-xs" placeholder="Box / Polybag" value={pkgForm.box_type} onChange={(e) => setPkgForm((p) => ({ ...p, box_type: e.target.value }))} />
                      <button type="submit" className="btn btn-primary btn-sm"><Box className="w-3.5 h-3.5" /> Create &amp; Pack Pkg</button>
                    </div>
                  </form>

                  {(selectedOrder.packages || []).length > 0 && (
                    <div className="space-y-2">
                      {selectedOrder.packages.map((pkg) => (
                        <div key={pkg.id} className="border border-gray-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <strong className="font-mono">{pkg.package_code}</strong> · Package {pkg.package_number} of {pkg.total_packages} · {pkg.weight_kg || '?'} kg ({pkg.length_cm || '?'}×{pkg.width_cm || '?'}×{pkg.height_cm || '?'} cm)
                            <div className="text-gray-500">Status: <strong>{pkg.status}</strong> · Label: <strong>{pkg.label_status}</strong></div>
                          </div>
                          <div className="flex gap-1.5">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleGenerateLabel({ packageId: pkg.id })}>
                              Generate Label
                            </button>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleGenerateLabel({ packageId: pkg.id, enqueuePrint: true })}>
                              <Printer className="w-3.5 h-3.5" /> Generate &amp; POS Print
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* STEP 5–8: GENERATED LABELS, POS PRINTING & DISPATCH */}
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-amber-700">Step 5–8 · 4-Code Shipping Labels, POS Print &amp; Dispatch</div>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleGenerateLabel({ enqueuePrint: false })}>Generate Label</button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleGenerateLabel({ enqueuePrint: true })}><Printer className="w-3.5 h-3.5" /> Send to POS Printer</button>
                      <button type="button" className="btn btn-secondary btn-sm !text-emerald-700 !border-emerald-400" onClick={() => handleGenerateLabel({ enqueuePrint: true, templateOverride: 'qr_only' })}><QrCode className="w-3.5 h-3.5" /> Print Only QR on POS</button>
                    </div>
                  </div>

                  {(selectedOrder.labels || []).map((lbl) => (
                    <div key={lbl.id} className="border border-gray-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <strong className="font-mono">{lbl.label_code}</strong> · {lbl.width_mm}×{lbl.height_mm} mm · {lbl.template_name || lbl.preset_code}
                        <div className="text-gray-500">Status: <strong>{lbl.status}</strong> · Printed {lbl.print_count} time(s) · AWB: {lbl.awb_number || 'Pending'}</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handlePreviewLabel(lbl.id)}><Eye className="w-3.5 h-3.5" /> Preview</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => shippingWorkflowService.downloadLabelPdf(lbl.id, `${lbl.label_code}.pdf`)}><FileText className="w-3.5 h-3.5" /> PDF</button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handlePrintExistingLabel(lbl.id, lbl.print_count > 0 ? 'reprint' : 'manual')}>
                          <Printer className="w-3.5 h-3.5" /> {lbl.print_count > 0 ? 'Reprint' : 'Print'}
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="border-t border-gray-200 pt-3 flex flex-wrap gap-2 items-center">
                    <input className="form-input text-xs w-44" placeholder="Courier Name" value={dispatchCourier} onChange={(e) => setDispatchCourier(e.target.value)} />
                    <input className="form-input text-xs w-48 font-mono" placeholder="Actual AWB / Tracking #" value={dispatchTracking} onChange={(e) => setDispatchTracking(e.target.value)} />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDispatchStage('ready_for_dispatch')}>Mark Ready for Dispatch</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleDispatchStage('dispatched')}><Truck className="w-3.5 h-3.5" /> Mark Dispatched</button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* LIVE MILLIMETRE LABEL PREVIEW MODAL */}
        {previewData && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewData(null)}>
            <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-auto p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base">Shipping Label Preview — {previewData.label?.label_code}</h3>
                  <p className="text-xs text-gray-500">Physical dimensions: {previewData.dims?.width_mm} × {previewData.dims?.height_mm} mm ({previewData.dims?.orientation})</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => shippingWorkflowService.downloadLabelPdf(previewData.label.id, `${previewData.label.label_code}.pdf`)}>Download PDF</button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handlePrintExistingLabel(previewData.label.id, 'manual')}>Send to Desktop POS</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewData(null)}>Close</button>
                </div>
              </div>
              {previewData.overflow_warnings?.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 text-amber-900 p-2.5 rounded-lg text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {previewData.overflow_warnings.join(' ')}
                </div>
              )}
              <iframe title="Label Preview" srcDoc={previewData.html} className="w-full min-h-[540px] border border-gray-200 rounded-lg bg-white" />
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

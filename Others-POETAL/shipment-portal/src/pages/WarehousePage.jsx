import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import { warehouseService } from '../services/warehouse.service';
import StatusBadge from '../components/common/StatusBadge';
import toast from 'react-hot-toast';
import { Warehouse, PackageCheck, Send, PlayCircle, CheckCircle, X } from 'lucide-react';

const INITIAL_PACKING_FORM = {
  actual_weight: '',
  length: '',
  width: '',
  height: '',
  quality_check_passed: true,
  packing_notes: '',
  box_type: '',
};

const WarehousePage = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [queues, setQueues] = useState(null);
  const [pending, setPending] = useState([]);
  const [ready, setReady] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [completingId, setCompletingId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [packingForm, setPackingForm] = useState(INITIAL_PACKING_FORM);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await warehouseService.getDashboard(
        warehouseId ? { warehouse_id: warehouseId } : {}
      );
      if (error) {
        toast.error(error.message || 'Failed to load warehouse data');
        return;
      }
      setQueues(data?.data?.queues);
      setPending(data?.data?.pending || []);
      setReady(data?.data?.ready_for_dispatch || []);
    } finally {
      setLoading(false);
    }
  }, [warehouseId]);

  useEffect(() => {
    warehouseService.getWarehouses().then(({ data }) => {
      setWarehouses(data?.data || []);
    });
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!completingId) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setCompletingId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [completingId]);

  const handleStartPacking = async (shipmentId) => {
    const { error } = await warehouseService.startPacking(shipmentId);
    if (error) {
      toast.error(error.message || 'Failed to start packing');
      return;
    }
    toast.success('Packing started');
    fetchData();
  };

  const openCompleteModal = (shipment) => {
    setPackingForm({
      ...INITIAL_PACKING_FORM,
      actual_weight: shipment.weight || '',
      length: shipment.length || '',
      width: shipment.width || '',
      height: shipment.height || '',
    });
    setCompletingId(shipment.id);
  };

  const handleCompletePacking = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { error } = await warehouseService.completePacking(completingId, {
        ...packingForm,
        quality_check_notes: packingForm.packing_notes,
        actual_weight: packingForm.actual_weight ? parseFloat(packingForm.actual_weight) : null,
        length: packingForm.length ? parseFloat(packingForm.length) : null,
        width: packingForm.width ? parseFloat(packingForm.width) : null,
        height: packingForm.height ? parseFloat(packingForm.height) : null,
      });
      if (error) {
        toast.error(error.message || 'Failed to complete packing');
        return;
      }
      toast.success('Packing complete — ready for dispatch');
      setCompletingId(null);
      setPackingForm(INITIAL_PACKING_FORM);
      fetchData();
    } finally {
      setSubmitting(false);
    }
  };

  const queueCards = [
    {
      label: 'Pending Picking',
      value: queues?.pending_picking,
      icon: Warehouse,
      iconBg: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Packing In Progress',
      value: queues?.packing_in_progress,
      icon: PackageCheck,
      iconBg: 'bg-zinc-100 text-zinc-800',
    },
    {
      label: 'Ready for Dispatch',
      value: queues?.ready_for_dispatch,
      icon: Send,
      iconBg: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Dispatched',
      value: queues?.dispatched,
      icon: CheckCircle,
      iconBg: 'bg-emerald-50 text-emerald-600',
    },
  ];

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Warehouse &amp; Packing</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Picking, packing, quality check, and dispatch queues
            </p>
          </div>
          <select
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="form-select !w-auto min-w-[180px]"
            aria-label="Filter by warehouse"
          >
            <option value="">All Warehouses</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="text-center py-16">
            <div className="spinner w-10 h-10 mx-auto mb-4"></div>
            <p className="text-sm text-gray-500">Loading warehouse queues...</p>
          </div>
        ) : (
          <>
            {/* Queue Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              {queueCards.map((q) => (
                <div key={q.label} className="stat-card">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="stat-card-label">{q.label}</p>
                      <p className="stat-card-value mt-1">{q.value || 0}</p>
                    </div>
                    <div className={`w-11 h-11 rounded-full flex items-center justify-center ${q.iconBg}`}>
                      <q.icon className="w-5 h-5" />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Pending Packing */}
              <div className="card">
                <div className="card-header">
                  <h3 className="font-semibold text-sm">Packing Queue ({pending.length})</h3>
                </div>
                <div className="card-body p-0">
                  {pending.length === 0 ? (
                    <p className="text-gray-500 text-center py-10 text-sm">No pending shipments in queue</p>
                  ) : (
                    <div className="divide-y divide-gray-100 max-h-[420px] overflow-y-auto">
                      {pending.map((s) => (
                        <div key={s.id} className="p-4 flex items-center justify-between gap-4 hover:bg-gray-50/70 transition-colors">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/shipments/${s.id}`)}
                              className="font-mono text-sm font-semibold text-zinc-900 hover:underline"
                            >
                              {s.shipment_id}
                            </button>
                            <p className="text-xs text-gray-500 truncate mt-0.5">
                              {s.customer_name} • {s.city} • {s.item_count} item(s)
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <StatusBadge status={s.status} />
                              {s.priority && s.priority !== 'normal' && (
                                <span
                                  className={`badge ${
                                    s.priority === 'urgent' ? 'badge-danger' : 'badge-warning'
                                  }`}
                                >
                                  {s.priority}
                                </span>
                              )}
                            </div>
                          </div>
                          {s.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => handleStartPacking(s.id)}
                              className="btn btn-primary btn-sm"
                            >
                              <PlayCircle className="w-3.5 h-3.5" />
                              Start Packing
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openCompleteModal(s)}
                              className="btn btn-success btn-sm"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              Complete
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Ready for Dispatch */}
              <div className="card">
                <div className="card-header flex items-center justify-between">
                  <h3 className="font-semibold text-sm">Ready for Dispatch ({ready.length})</h3>
                  <button
                    type="button"
                    onClick={() => navigate('/dispatch')}
                    className="btn btn-primary btn-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Create Manifest
                  </button>
                </div>
                <div className="card-body p-0">
                  {ready.length === 0 ? (
                    <p className="text-gray-500 text-center py-10 text-sm">No shipments ready for dispatch</p>
                  ) : (
                    <div className="divide-y divide-gray-100 max-h-[420px] overflow-y-auto">
                      {ready.map((s) => (
                        <div key={s.id} className="p-4 flex items-center justify-between gap-4 hover:bg-gray-50/70 transition-colors">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/shipments/${s.id}`)}
                              className="font-mono text-sm font-semibold text-zinc-900 hover:underline"
                            >
                              {s.shipment_id}
                            </button>
                            <p className="text-xs text-gray-600 truncate mt-0.5">
                              {s.customer_name} • {s.city}
                            </p>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                              {s.courier_name || 'No courier'} • AWB: {s.tracking_number || '—'}
                            </p>
                          </div>
                          <StatusBadge status={s.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Complete Packing Modal */}
        {completingId && (
          <div className="modal">
            <div className="modal-backdrop" onClick={() => setCompletingId(null)} />
            <div className="modal-content m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm">Complete Packing</h3>
                <button
                  type="button"
                  onClick={() => setCompletingId(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCompletePacking} className="card-body">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="form-group">
                    <label className="form-label">Actual Weight (kg) *</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={packingForm.actual_weight}
                      onChange={(e) => setPackingForm({ ...packingForm, actual_weight: e.target.value })}
                      className="form-input"
                      placeholder="0.5"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Box Type</label>
                    <input
                      type="text"
                      value={packingForm.box_type}
                      onChange={(e) => setPackingForm({ ...packingForm, box_type: e.target.value })}
                      className="form-input"
                      placeholder="Poly bag / Box-M"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Length (cm)</label>
                    <input
                      type="number"
                      value={packingForm.length}
                      onChange={(e) => setPackingForm({ ...packingForm, length: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Width (cm)</label>
                    <input
                      type="number"
                      value={packingForm.width}
                      onChange={(e) => setPackingForm({ ...packingForm, width: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Height (cm)</label>
                    <input
                      type="number"
                      value={packingForm.height}
                      onChange={(e) => setPackingForm({ ...packingForm, height: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Quality Check</label>
                    <select
                      value={String(packingForm.quality_check_passed)}
                      onChange={(e) =>
                        setPackingForm({ ...packingForm, quality_check_passed: e.target.value === 'true' })
                      }
                      className="form-select"
                    >
                      <option value="true">Passed</option>
                      <option value="false">Failed</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Packing Notes</label>
                  <textarea
                    value={packingForm.packing_notes}
                    onChange={(e) => setPackingForm({ ...packingForm, packing_notes: e.target.value })}
                    className="form-textarea"
                    rows="2"
                    placeholder="Optional notes"
                  />
                </div>
                <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                  <button type="button" onClick={() => setCompletingId(null)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={submitting} className="btn btn-success">
                    {submitting ? 'Saving...' : 'Confirm Packing Complete'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default WarehousePage;

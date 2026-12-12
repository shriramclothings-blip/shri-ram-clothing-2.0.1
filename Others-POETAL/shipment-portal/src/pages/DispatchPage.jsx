import React, { useState, useEffect, useCallback } from 'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import { warehouseService } from '../services/warehouse.service';
import { courierService } from '../services/courier.service';
import { shipmentService } from '../services/shipment.service';
import StatusBadge from '../components/common/StatusBadge';
import toast from 'react-hot-toast';
import { Send, FileText, CheckCircle, Printer, X } from 'lucide-react';

const INITIAL_FORM = {
  courier_partner_id: '',
  pickup_date: '',
  pickup_time_slot: '',
  dispatch_notes: '',
};

const DispatchPage = () => {
  const [manifests, setManifests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [couriers, setCouriers] = useState([]);
  const [readyShipments, setReadyShipments] = useState([]);
  const [selected, setSelected] = useState([]);
  const [confirming, setConfirming] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const fetchManifests = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await warehouseService.getManifests({ limit: 50 });
      if (!error) setManifests(data?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchManifests();
  }, [fetchManifests]);

  useEffect(() => {
    if (!showCreate) return;
    setSelected([]);
    setForm(INITIAL_FORM);
    courierService.getCouriers({ active: 'true' }).then(({ data }) =>
      setCouriers(data?.data || [])
    );
    shipmentService.getShipments({ status: 'ready_for_dispatch', limit: 100 }).then(({ data }) => {
      setReadyShipments(data?.data?.shipments || []);
    });
  }, [showCreate]);

  useEffect(() => {
    if (!showCreate && !confirming) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowCreate(false);
        setConfirming(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCreate, confirming]);

  const toggleShipment = (id) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const toggleAllShipments = () => {
    if (selected.length === readyShipments.length) {
      setSelected([]);
    } else {
      setSelected(readyShipments.map((s) => s.id));
    }
  };

  const handleCreateManifest = async (e) => {
    e.preventDefault();
    if (!form.courier_partner_id) return toast.error('Select a courier');
    if (selected.length === 0) return toast.error('Select at least one shipment');

    setCreating(true);
    try {
      const { data, error } = await warehouseService.createManifest({
        courier_partner_id: parseInt(form.courier_partner_id),
        shipment_ids: selected,
        pickup_date: form.pickup_date || null,
        pickup_time_slot: form.pickup_time_slot || null,
        dispatch_notes: form.dispatch_notes,
      });
      if (error) {
        toast.error(error.message || 'Failed to create manifest');
        return;
      }
      toast.success(data.message || 'Manifest created');
      setShowCreate(false);
      setSelected([]);
      fetchManifests();
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmPickup = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const { error } = await warehouseService.confirmPickup(confirming.id, {
      pickup_person_name: formData.get('pickup_person_name'),
      handover_confirmed: true,
    });
    if (error) {
      toast.error(error.message || 'Failed to confirm pickup');
      return;
    }
    toast.success('Pickup confirmed — shipments handed over');
    setConfirming(null);
    fetchManifests();
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Dispatch</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Dispatch manifests and courier handovers
            </p>
          </div>
          <button type="button" onClick={() => setShowCreate(true)} className="btn btn-primary">
            <Send className="w-4 h-4" />
            Create Manifest
          </button>
        </div>

        {loading ? (
          <div className="text-center py-16">
            <div className="spinner w-10 h-10 mx-auto mb-4"></div>
            <p className="text-sm text-gray-500">Loading manifests...</p>
          </div>
        ) : manifests.length === 0 ? (
          <div className="card">
            <div className="card-body text-center py-12">
              <FileText className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">
                No manifests yet. Create one from ready-for-dispatch shipments.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {manifests.map((m) => (
              <div key={m.id} className="card hover:shadow-card-hover transition-shadow">
                <div className="card-body">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-mono font-semibold text-sm text-zinc-900">{m.manifest_id}</p>
                      <p className="text-xs sm:text-sm text-gray-600 mt-0.5">
                        {m.courier_name} • {m.total_shipments} shipments • {m.total_packages} packages
                        {m.total_cod_amount > 0 && ` • COD ₹${m.total_cod_amount}`}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-1">
                        Created {new Date(m.created_at).toLocaleDateString('en-IN')} by{' '}
                        {m.created_by_name || 'Staff'}
                        {m.pickup_person_name && ` • Picked up by: ${m.pickup_person_name}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusBadge status={m.status} />
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="btn btn-secondary btn-sm no-print"
                        title="Print manifest"
                        aria-label={`Print manifest ${m.manifest_id}`}
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {['ready', 'scheduled'].includes(m.status) && (
                        <button
                          type="button"
                          onClick={() => setConfirming(m)}
                          className="btn btn-success btn-sm no-print"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          Confirm Pickup
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create Manifest Modal */}
        {showCreate && (
          <div className="modal no-print">
            <div className="modal-backdrop" onClick={() => setShowCreate(false)} />
            <div className="modal-content m-4 max-w-3xl">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm">Create Dispatch Manifest</h3>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateManifest} className="card-body">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
                  <div className="form-group mb-0">
                    <label className="form-label">Courier Partner *</label>
                    <select
                      required
                      value={form.courier_partner_id}
                      onChange={(e) => setForm({ ...form, courier_partner_id: e.target.value })}
                      className="form-select"
                    >
                      <option value="">Select courier...</option>
                      {couriers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.display_name || c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group mb-0">
                    <label className="form-label">Pickup Date</label>
                    <input
                      type="date"
                      value={form.pickup_date}
                      onChange={(e) => setForm({ ...form, pickup_date: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group mb-0">
                    <label className="form-label">Time Slot</label>
                    <select
                      value={form.pickup_time_slot}
                      onChange={(e) => setForm({ ...form, pickup_time_slot: e.target.value })}
                      className="form-select"
                    >
                      <option value="">Select slot...</option>
                      <option value="morning">Morning (9 AM - 12 PM)</option>
                      <option value="afternoon">Afternoon (12 PM - 4 PM)</option>
                      <option value="evening">Evening (4 PM - 8 PM)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="form-label mb-0">
                      Select Shipments ({selected.length} selected)
                    </label>
                    {readyShipments.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleAllShipments}
                        className="text-xs font-medium text-zinc-700 hover:text-zinc-950 underline"
                      >
                        {selected.length === readyShipments.length ? 'Clear all' : 'Select all'}
                      </button>
                    )}
                  </div>
                  <div className="border border-gray-200 rounded-xl max-h-64 overflow-y-auto divide-y divide-gray-100">
                    {readyShipments.length === 0 ? (
                      <p className="text-gray-500 text-center py-6 text-sm">
                        No shipments in 'Ready for Dispatch' status. Complete packing first.
                      </p>
                    ) : (
                      readyShipments.map((s) => (
                        <label
                          key={s.id}
                          className="flex items-center gap-3 p-3 hover:bg-gray-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            className="form-checkbox"
                            checked={selected.includes(s.id)}
                            onChange={() => toggleShipment(s.id)}
                          />
                          <div className="flex-1 text-xs sm:text-sm min-w-0">
                            <span className="font-mono font-semibold text-zinc-900">{s.shipment_id}</span>
                            <span className="text-gray-500 ml-2">
                              {s.customer_name} • {s.courier_name || 'Unassigned'} • AWB {s.tracking_number || '—'}
                            </span>
                          </div>
                        </label>
                      ))
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Dispatch Notes</label>
                  <textarea
                    value={form.dispatch_notes}
                    onChange={(e) => setForm({ ...form, dispatch_notes: e.target.value })}
                    className="form-textarea"
                    rows="2"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                  <button type="button" onClick={() => setShowCreate(false)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={creating} className="btn btn-primary">
                    {creating ? 'Creating...' : `Create Manifest (${selected.length})`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Confirm Pickup Modal */}
        {confirming && (
          <div className="modal no-print">
            <div className="modal-backdrop" onClick={() => setConfirming(null)} />
            <div className="modal-content max-w-md m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm">Confirm Courier Pickup</h3>
                <button
                  type="button"
                  onClick={() => setConfirming(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleConfirmPickup} className="card-body">
                <div className="mb-4 p-4 bg-[#f7f8fa] border border-gray-200/80 rounded-xl text-xs">
                  <p className="font-mono font-semibold text-zinc-900">{confirming.manifest_id}</p>
                  <p className="text-gray-600 mt-1">
                    {confirming.total_shipments} shipments • {confirming.total_packages} packages •{' '}
                    {confirming.courier_name}
                  </p>
                </div>
                <div className="form-group">
                  <label className="form-label">Courier Pickup Person Name *</label>
                  <input
                    type="text"
                    name="pickup_person_name"
                    required
                    className="form-input"
                    placeholder="Name of the person collecting packages"
                  />
                </div>
                <p className="text-xs text-gray-500 mb-4">
                  Confirming will mark all {confirming.total_shipments} shipments as Picked Up. This
                  action is recorded in the audit log.
                </p>
                <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
                  <button type="button" onClick={() => setConfirming(null)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-success">
                    <CheckCircle className="w-4 h-4" />
                    Confirm Handover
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

export default DispatchPage;

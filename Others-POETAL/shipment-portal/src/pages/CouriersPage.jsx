import React, { useState, useEffect, useCallback } from 'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import { courierService } from '../services/courier.service';
import toast from 'react-hot-toast';
import { Plus, Truck, Pencil, ToggleLeft, ToggleRight, CheckCircle, XCircle, X } from 'lucide-react';

const CouriersPage = () => {
  const [couriers, setCouriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    display_name: '',
    integration_type: 'manual',
    is_cod_available: true,
    is_prepaid_available: true,
    base_rate: '',
    rate_per_kg: '',
    cod_charges_flat: '',
    avg_delivery_days: '',
    support_phone: '',
    contact_person: '',
  });

  const fetchCouriers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await courierService.getCouriers();
      if (error) {
        toast.error(error.message || 'Failed to load couriers');
        return;
      }
      setCouriers(data?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCouriers();
  }, [fetchCouriers]);

  useEffect(() => {
    if (!showForm) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowForm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showForm]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      display_name: '',
      integration_type: 'manual',
      is_cod_available: true,
      is_prepaid_available: true,
      base_rate: '',
      rate_per_kg: '',
      cod_charges_flat: '',
      avg_delivery_days: '',
      support_phone: '',
      contact_person: '',
    });
    setShowForm(true);
  };

  const openEdit = (courier) => {
    setEditing(courier);
    setForm({
      name: courier.name,
      display_name: courier.display_name || '',
      integration_type: courier.integration_type || 'manual',
      is_cod_available: courier.is_cod_available,
      is_prepaid_available: courier.is_prepaid_available,
      base_rate: courier.base_rate || '',
      rate_per_kg: courier.rate_per_kg || '',
      cod_charges_flat: courier.cod_charges_flat || '',
      avg_delivery_days: courier.avg_delivery_days || '',
      support_phone: courier.support_phone || '',
      contact_person: courier.contact_person || '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        base_rate: form.base_rate ? parseFloat(form.base_rate) : null,
        rate_per_kg: form.rate_per_kg ? parseFloat(form.rate_per_kg) : null,
        cod_charges_flat: form.cod_charges_flat ? parseFloat(form.cod_charges_flat) : null,
        avg_delivery_days: form.avg_delivery_days ? parseInt(form.avg_delivery_days) : null,
      };

      const { error } = editing
        ? await courierService.updateCourier(editing.id, payload)
        : await courierService.createCourier(payload);

      if (error) {
        toast.error(error.message || 'Failed to save courier');
        return;
      }

      toast.success(editing ? 'Courier updated' : 'Courier created');
      setShowForm(false);
      fetchCouriers();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (courier) => {
    const { error } = await courierService.updateCourier(courier.id, {
      is_active: !courier.is_active,
    });
    if (error) {
      toast.error(error.message || 'Failed to update courier');
      return;
    }
    toast.success(`${courier.name} ${courier.is_active ? 'deactivated' : 'activated'}`);
    fetchCouriers();
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Courier Partners</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Manage courier partners, rates, and integrations
            </p>
          </div>
          <button type="button" onClick={openCreate} className="btn btn-primary">
            <Plus className="w-4 h-4" />
            Add Courier
          </button>
        </div>

        {/* Couriers Grid */}
        {loading ? (
          <div className="text-center py-16">
            <div className="spinner w-10 h-10 mx-auto mb-4"></div>
            <p className="text-sm text-gray-500">Loading couriers...</p>
          </div>
        ) : couriers.length === 0 ? (
          <div className="card">
            <div className="card-body text-center py-12">
              <Truck className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No courier partners configured yet.</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {couriers.map((courier) => (
              <div key={courier.id} className="card hover:shadow-card-hover transition-shadow">
                <div className="card-body">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-zinc-100 flex items-center justify-center flex-shrink-0">
                        <Truck className="w-5 h-5 text-zinc-800" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-zinc-900 truncate">
                          {courier.display_name || courier.name}
                        </h3>
                        <p className="text-[11px] text-gray-500 uppercase tracking-wide">
                          {courier.integration_type} integration
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleActive(courier)}
                      title={courier.is_active ? 'Deactivate' : 'Activate'}
                      aria-label={`${courier.is_active ? 'Deactivate' : 'Activate'} ${courier.name}`}
                    >
                      {courier.is_active ? (
                        <ToggleRight className="w-8 h-8 text-emerald-500" />
                      ) : (
                        <ToggleLeft className="w-8 h-8 text-gray-300" />
                      )}
                    </button>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500">COD</span>
                      {courier.is_cod_available ? (
                        <span className="badge badge-success">
                          <CheckCircle className="w-3 h-3 mr-1" />
                          Available
                        </span>
                      ) : (
                        <span className="badge badge-danger">
                          <XCircle className="w-3 h-3 mr-1" />
                          Not Available
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500">Prepaid</span>
                      {courier.is_prepaid_available ? (
                        <span className="badge badge-success">
                          <CheckCircle className="w-3 h-3 mr-1" />
                          Available
                        </span>
                      ) : (
                        <span className="badge badge-danger">
                          <XCircle className="w-3 h-3 mr-1" />
                          Not Available
                        </span>
                      )}
                    </div>
                    {(courier.base_rate || courier.rate_per_kg) && (
                      <div className="flex justify-between pt-1 border-t border-gray-100">
                        <span className="text-gray-500">Rates</span>
                        <span className="font-medium text-zinc-900 tabular-nums">
                          {courier.base_rate ? `₹${courier.base_rate} base` : ''}
                          {courier.base_rate && courier.rate_per_kg ? ' • ' : ''}
                          {courier.rate_per_kg ? `₹${courier.rate_per_kg}/kg` : ''}
                        </span>
                      </div>
                    )}
                    {courier.avg_delivery_days && (
                      <div className="flex justify-between">
                        <span className="text-gray-500">Avg. Delivery</span>
                        <span className="font-medium text-zinc-900">{courier.avg_delivery_days} days</span>
                      </div>
                    )}
                    {courier.support_phone && (
                      <div className="flex justify-between">
                        <span className="text-gray-500">Support</span>
                        <span className="text-zinc-800">{courier.support_phone}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 mt-5 pt-4 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => openEdit(courier)}
                      className="btn btn-secondary btn-sm flex-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit Partner
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create/Edit Modal */}
        {showForm && (
          <div className="modal">
            <div className="modal-backdrop" onClick={() => setShowForm(false)} />
            <div className="modal-content m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm">
                  {editing ? 'Edit Courier Partner' : 'Add Courier Partner'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="card-body">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="form-group">
                    <label className="form-label">Courier Name *</label>
                    <input
                      type="text"
                      required
                      disabled={!!editing}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="form-input"
                      placeholder="e.g. Shadowfax"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Display Name</label>
                    <input
                      type="text"
                      value={form.display_name}
                      onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                      className="form-input"
                      placeholder="e.g. Shadowfax Logistics"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Integration Type</label>
                    <select
                      value={form.integration_type}
                      onChange={(e) => setForm({ ...form, integration_type: e.target.value })}
                      className="form-select"
                    >
                      <option value="manual">Manual</option>
                      <option value="api">API</option>
                      <option value="webhook">Webhook</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Avg. Delivery Days</label>
                    <input
                      type="number"
                      value={form.avg_delivery_days}
                      onChange={(e) => setForm({ ...form, avg_delivery_days: e.target.value })}
                      className="form-input"
                      placeholder="4"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Base Rate (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.base_rate}
                      onChange={(e) => setForm({ ...form, base_rate: e.target.value })}
                      className="form-input"
                      placeholder="35"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Rate per Kg (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.rate_per_kg}
                      onChange={(e) => setForm({ ...form, rate_per_kg: e.target.value })}
                      className="form-input"
                      placeholder="25"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">COD Charges (₹ flat)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.cod_charges_flat}
                      onChange={(e) => setForm({ ...form, cod_charges_flat: e.target.value })}
                      className="form-input"
                      placeholder="35"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Support Phone</label>
                    <input
                      type="text"
                      value={form.support_phone}
                      onChange={(e) => setForm({ ...form, support_phone: e.target.value })}
                      className="form-input"
                      placeholder="1800-XXX-XXXX"
                    />
                  </div>
                  <div className="form-group md:col-span-2">
                    <label className="form-label">Contact Person</label>
                    <input
                      type="text"
                      value={form.contact_person}
                      onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                      className="form-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mt-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="form-checkbox"
                      checked={form.is_cod_available}
                      onChange={(e) => setForm({ ...form, is_cod_available: e.target.checked })}
                    />
                    <span className="text-sm text-zinc-700">COD Available</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="form-checkbox"
                      checked={form.is_prepaid_available}
                      onChange={(e) => setForm({ ...form, is_prepaid_available: e.target.checked })}
                    />
                    <span className="text-sm text-zinc-700">Prepaid Available</span>
                  </label>
                </div>

                <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
                  <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="btn btn-primary">
                    {saving ? 'Saving...' : editing ? 'Update Courier' : 'Create Courier'}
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

export default CouriersPage;

import React, { useState, useEffect } from 'react';
import { courierService } from '../../services/courier.service';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';

const ManualBookingModal = ({ shipment, onClose, onBooked }) => {
  const [couriers, setCouriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    courier_partner_id: '',
    courier_service: '',
    tracking_number: '',
    weight: shipment.weight || '',
    length: shipment.length || '',
    width: shipment.width || '',
    height: shipment.height || '',
    shipping_charges: '',
    estimated_delivery_date: '',
    number_of_packages: 1,
  });

  useEffect(() => {
    fetchCouriers();
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const fetchCouriers = async () => {
    try {
      const { data, error } = await courierService.getCouriers({ active: 'true' });
      if (!error) setCouriers(data?.data || []);
    } finally {
      setLoading(false);
    }
  };

  const generateAWB = () => {
    const now = new Date();
    const dateStr = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const random = Math.floor(100000 + Math.random() * 900000);
    setForm({ ...form, tracking_number: `NRN${dateStr}${random}` });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.courier_partner_id) return toast.error('Select a courier partner');
    if (!form.tracking_number) return toast.error('Enter or generate an AWB number');

    setSubmitting(true);
    try {
      const { data, error } = await courierService.manualBooking({
        shipment_id: shipment.id,
        courier_partner_id: parseInt(form.courier_partner_id),
        courier_service: form.courier_service,
        tracking_number: form.tracking_number,
        weight: form.weight ? parseFloat(form.weight) : null,
        length: form.length ? parseFloat(form.length) : null,
        width: form.width ? parseFloat(form.width) : null,
        height: form.height ? parseFloat(form.height) : null,
        shipping_charges: form.shipping_charges ? parseFloat(form.shipping_charges) : null,
        estimated_delivery_date: form.estimated_delivery_date || null,
        number_of_packages: parseInt(form.number_of_packages) || 1,
      });

      if (error) {
        toast.error(error.message || 'Booking failed');
        return;
      }

      toast.success('Shipment booked successfully!');
      onBooked?.(data.data);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal">
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-content m-4">
        <div className="card-header flex items-center justify-between">
          <h3 className="font-semibold text-base">Manual Courier Booking — {shipment.shipment_id}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100 transition-colors"
            aria-label="Close booking modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="card-body">
          {/* Order summary */}
          <div className="mb-5 p-4 bg-[#f7f8fa] border border-gray-200/80 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-gray-500">Customer</p>
              <p className="font-semibold text-zinc-900 mt-0.5">{shipment.customer_name}</p>
            </div>
            <div>
              <p className="text-gray-500">Payment</p>
              <p className="font-semibold text-zinc-900 mt-0.5">
                {shipment.payment_method?.toUpperCase()}
                {shipment.payment_method === 'cod' && ` — ₹${shipment.cod_amount}`}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Destination</p>
              <p className="font-semibold text-zinc-900 mt-0.5">{shipment.city}, {shipment.state} — {shipment.pincode}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="form-group">
              <label className="form-label">Courier Partner *</label>
              <select
                required
                value={form.courier_partner_id}
                onChange={(e) => setForm({ ...form, courier_partner_id: e.target.value })}
                className="form-select"
                disabled={loading}
              >
                <option value="">Select courier...</option>
                {couriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.display_name || c.name} {c.is_cod_available ? '(COD ✓)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Courier Service</label>
              <input
                type="text"
                value={form.courier_service}
                onChange={(e) => setForm({ ...form, courier_service: e.target.value })}
                className="form-input"
                placeholder="e.g. Surface / Express"
              />
            </div>

            <div className="form-group md:col-span-2">
              <label className="form-label">AWB / Tracking Number *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={form.tracking_number}
                  onChange={(e) => setForm({ ...form, tracking_number: e.target.value })}
                  className="form-input flex-1 font-mono"
                  placeholder="Enter AWB or generate"
                />
                <button type="button" onClick={generateAWB} className="btn btn-secondary">
                  Generate
                </button>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Weight (kg)</label>
              <input
                type="number" step="0.1"
                value={form.weight}
                onChange={(e) => setForm({ ...form, weight: e.target.value })}
                className="form-input"
                placeholder="0.5"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Packages</label>
              <input
                type="number" min="1"
                value={form.number_of_packages}
                onChange={(e) => setForm({ ...form, number_of_packages: e.target.value })}
                className="form-input"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Length (cm)</label>
              <input
                type="number"
                value={form.length}
                onChange={(e) => setForm({ ...form, length: e.target.value })}
                className="form-input" placeholder="20"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Width (cm)</label>
              <input
                type="number"
                value={form.width}
                onChange={(e) => setForm({ ...form, width: e.target.value })}
                className="form-input" placeholder="15"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Height (cm)</label>
              <input
                type="number"
                value={form.height}
                onChange={(e) => setForm({ ...form, height: e.target.value })}
                className="form-input" placeholder="10"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Shipping Charges (₹)</label>
              <input
                type="number" step="0.01"
                value={form.shipping_charges}
                onChange={(e) => setForm({ ...form, shipping_charges: e.target.value })}
                className="form-input" placeholder="45"
              />
            </div>
            <div className="form-group md:col-span-2">
              <label className="form-label">Estimated Delivery Date</label>
              <input
                type="date"
                value={form.estimated_delivery_date}
                onChange={(e) => setForm({ ...form, estimated_delivery_date: e.target.value })}
                className="form-input"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-100">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn btn-primary">
              {submitting ? 'Booking...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ManualBookingModal;

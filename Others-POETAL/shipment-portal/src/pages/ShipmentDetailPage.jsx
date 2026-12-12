import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import StatusBadge from '../components/common/StatusBadge';
import ManualBookingModal from '../components/shipments/ManualBookingModal';
import { shipmentService } from '../services/shipment.service';
import { courierService } from '../services/courier.service';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Truck,
  MapPin,
  Package,
  CheckCircle2,
  Circle,
  User,
  CreditCard,
  FileText,
  XCircle,
  X,
} from 'lucide-react';

const ShipmentDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [shipment, setShipment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showBooking, setShowBooking] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showCancel, setShowCancel] = useState(false);

  useEffect(() => {
    fetchShipment();
  }, [id]);

  const fetchShipment = async () => {
    setLoading(true);
    try {
      const { data, error } = await shipmentService.getShipmentDetails(id);
      if (error) {
        toast.error(error.message || 'Shipment not found');
        navigate('/shipments');
        return;
      }
      setShipment(data?.data);
    } catch {
      toast.error('Failed to load shipment');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="p-6 flex items-center justify-center min-h-96">
          <div className="text-center">
            <div className="spinner w-10 h-10 mx-auto mb-4"></div>
            <p className="text-sm text-gray-500">Loading shipment details...</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!shipment) return null;

  const formatCurrency = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN')}`;
  const formatDate = (d) =>
    d
      ? new Date(d).toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '-';

  const trackingEvents = shipment.tracking_events || [];
  const auditLogs = shipment.audit_logs || [];
  const items = shipment.items || [];

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => navigate('/shipments')}
              className="btn btn-secondary btn-sm"
              aria-label="Back to shipments"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-zinc-950 font-mono">
                {shipment.shipment_id}
              </h1>
              <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
                Order <span className="font-semibold text-zinc-800">{shipment.order_id}</span> • Created{' '}
                {formatDate(shipment.created_at)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusBadge status={shipment.status} />
            {!shipment.tracking_number && !['cancelled', 'delivered'].includes(shipment.status) && (
              <button type="button" onClick={() => setShowBooking(true)} className="btn btn-primary btn-sm">
                <Truck className="w-4 h-4" />
                Book Courier
              </button>
            )}
            {!['cancelled', 'delivered'].includes(shipment.status) && (
              <button type="button" onClick={() => setShowStatusModal(true)} className="btn btn-secondary btn-sm">
                Update Status
              </button>
            )}
            {!['cancelled', 'delivered'].includes(shipment.status) && (
              <button
                type="button"
                onClick={() => setShowCancel(true)}
                className="btn btn-danger btn-sm"
                title="Cancel Shipment"
                aria-label="Cancel Shipment"
              >
                <XCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Cancel</span>
              </button>
            )}
          </div>
        </div>

        {/* Manual Booking Modal */}
        {showBooking && (
          <ManualBookingModal
            shipment={shipment}
            onClose={() => setShowBooking(false)}
            onBooked={() => fetchShipment()}
          />
        )}

        {/* Status Update Modal */}
        {showStatusModal && (
          <StatusUpdateModal
            shipment={shipment}
            onClose={() => setShowStatusModal(false)}
            onUpdated={() => fetchShipment()}
          />
        )}

        {/* Cancel Confirm Modal */}
        {showCancel && (
          <div className="modal">
            <div className="modal-backdrop" onClick={() => setShowCancel(false)} />
            <div className="modal-content max-w-md m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-rose-600 text-sm">Cancel Shipment</h3>
                <button
                  type="button"
                  onClick={() => setShowCancel(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="card-body">
                <p className="text-sm text-gray-600 mb-4">
                  Are you sure you want to cancel shipment{' '}
                  <strong className="text-zinc-900">{shipment.shipment_id}</strong>? This action will
                  be recorded in the audit log.
                </p>
                <CancelForm
                  onSubmit={async (reason) => {
                    const { error } = await courierService.cancelShipment(shipment.id, { reason });
                    if (error) {
                      toast.error(error.message || 'Failed to cancel');
                      return;
                    }
                    toast.success('Shipment cancelled');
                    setShowCancel(false);
                    fetchShipment();
                  }}
                  onCancel={() => setShowCancel(false)}
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Main column */}
          <div className="lg:col-span-2 space-y-5">
            {/* Tracking Timeline */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-zinc-700" /> Tracking Timeline
                </h3>
              </div>
              <div className="card-body">
                {trackingEvents.length === 0 ? (
                  <p className="text-gray-500 text-center py-6 text-sm">
                    No tracking events yet. Events will appear as the shipment progresses.
                  </p>
                ) : (
                  <div className="relative">
                    <div className="absolute left-[15px] top-2 bottom-2 w-0.5 bg-gray-200"></div>
                    <div className="space-y-6">
                      {trackingEvents.map((event, i) => (
                        <div key={event.id} className="relative flex gap-4">
                          <div className="relative z-10 flex-shrink-0">
                            {i === 0 ? (
                              <CheckCircle2 className="w-8 h-8 text-emerald-600 bg-white rounded-full" />
                            ) : (
                              <Circle className="w-8 h-8 text-gray-300 bg-white rounded-full" />
                            )}
                          </div>
                          <div className="pt-1">
                            <p className="font-semibold text-sm text-zinc-900 capitalize">
                              {String(event.status || '').replace(/_/g, ' ')}
                            </p>
                            {event.description && (
                              <p className="text-xs text-gray-600 mt-0.5">{event.description}</p>
                            )}
                            <p className="text-xs text-gray-400 mt-1">
                              {formatDate(event.event_timestamp)}
                              {event.location && ` • ${event.location}`}
                              {event.city && `, ${event.city}`}
                            </p>
                            {event.event_source && (
                              <span className="badge badge-gray mt-2">
                                {event.event_source.replace(/_/g, ' ')}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Items */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Package className="w-4 h-4 text-zinc-700" /> Shipment Items
                </h3>
              </div>
              <div className="card-body p-0">
                {items.length > 0 ? (
                  <div className="table-container border-0 rounded-none">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>SKU</th>
                          <th>Qty</th>
                          <th>Price</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => (
                          <tr key={item.id}>
                            <td className="font-medium text-zinc-900">{item.product_title || '-'}</td>
                            <td className="font-mono text-xs">{item.product_sku || '-'}</td>
                            <td className="tabular-nums">{item.quantity}</td>
                            <td className="tabular-nums">{formatCurrency(item.unit_price)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-gray-500 text-center py-8 text-sm">No items recorded</p>
                )}
              </div>
            </div>

            {/* Audit Logs */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-zinc-700" /> Activity Log
                </h3>
              </div>
              <div className="card-body p-0">
                {auditLogs.length > 0 ? (
                  <div className="table-container border-0 rounded-none">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Action</th>
                          <th>By</th>
                          <th>Details</th>
                          <th>When</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td>
                              <span className="badge badge-primary">{log.action_type}</span>
                            </td>
                            <td>{log.performed_by_name || 'System'}</td>
                            <td className="text-xs">{log.change_summary || '-'}</td>
                            <td className="text-xs text-gray-500 whitespace-nowrap">
                              {formatDate(log.created_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-gray-500 text-center py-8 text-sm">No activity recorded yet</p>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-5">
            {/* Courier Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Truck className="w-4 h-4 text-zinc-700" /> Courier
                </h3>
              </div>
              <div className="card-body space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Courier</span>
                  <span className="font-medium text-zinc-900">{shipment.courier_name || 'Not booked'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Service</span>
                  <span>{shipment.courier_service || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">AWB Number</span>
                  <span className="font-mono text-zinc-900">{shipment.tracking_number || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Shipping Method</span>
                  <span className="capitalize">{shipment.shipment_method || 'standard'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Est. Delivery</span>
                  <span>{shipment.estimated_delivery_date || '—'}</span>
                </div>
              </div>
            </div>

            {/* Package Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Package className="w-4 h-4 text-zinc-700" /> Package
                </h3>
              </div>
              <div className="card-body space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Weight</span>
                  <span>{shipment.weight ? `${shipment.weight} kg` : '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Dimensions</span>
                  <span>
                    {shipment.length
                      ? `${shipment.length} × ${shipment.width} × ${shipment.height} cm`
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Packages</span>
                  <span>{shipment.number_of_packages || 1}</span>
                </div>
              </div>
            </div>

            {/* Payment Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-zinc-700" /> Payment
                </h3>
              </div>
              <div className="card-body space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Type</span>
                  <span className={`badge ${shipment.payment_method === 'cod' ? 'badge-warning' : 'badge-success'}`}>
                    {shipment.payment_method?.toUpperCase()}
                  </span>
                </div>
                {shipment.payment_method === 'cod' && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">COD Amount</span>
                    <span className="font-semibold text-zinc-900 tabular-nums">{formatCurrency(shipment.cod_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-500">Shipping Charges</span>
                  <span className="tabular-nums">{formatCurrency(shipment.shipping_charges)}</span>
                </div>
              </div>
            </div>

            {/* Delivery Address */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-zinc-700" /> Delivery Address
                </h3>
              </div>
              <div className="card-body text-sm space-y-1">
                <p className="font-medium text-zinc-900">{shipment.customer_name}</p>
                <p className="text-gray-600">{shipment.customer_phone}</p>
                <p className="text-gray-600 pt-1">{shipment.address}</p>
                <p className="text-gray-600">
                  {shipment.city}, {shipment.state} — {shipment.pincode}
                </p>
              </div>
            </div>

            {/* Assigned Staff */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <User className="w-4 h-4 text-zinc-700" /> Assigned Staff
                </h3>
              </div>
              <div className="card-body space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Packer</span>
                  <span>{shipment.packer_name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Dispatcher</span>
                  <span>{shipment.dispatcher_name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Delivery Person</span>
                  <span>{shipment.delivery_person_name || '—'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

// ─── Status Update Modal ───────────────────────────────────────────────────────
const STATUS_OPTIONS = [
  'processing',
  'ready_for_dispatch',
  'manifested',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'delivery_attempted',
  'delivery_failed',
  'rto_initiated',
  'rto_delivered',
  'returned',
];

const StatusUpdateModal = ({ shipment, onClose, onUpdated }) => {
  const [form, setForm] = useState({
    status: '',
    location: '',
    description: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.status) return toast.error('Select a status');

    setSubmitting(true);
    try {
      const { error } = await courierService.updateShipmentStatus(shipment.id, form);
      if (error) {
        toast.error(error.message || 'Failed to update status');
        return;
      }
      toast.success('Status updated');
      onUpdated?.();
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
          <h3 className="font-semibold text-sm">Update Status — {shipment.shipment_id}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
            aria-label="Close status modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="card-body">
          <div className="form-group">
            <label className="form-label">New Status *</label>
            <select
              required
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="form-select"
            >
              <option value="">Select status...</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="form-group">
              <label className="form-label">Location / Hub</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="form-input"
                placeholder="e.g. Delhi Sort Facility"
              />
            </div>
            <div className="form-group">
              <label className="form-label">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="form-input"
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Description / Remarks</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="form-textarea"
              rows="2"
              placeholder="Optional remarks for this status update"
            />
          </div>
          <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-100">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn btn-primary">
              {submitting ? 'Updating...' : 'Update Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ─── Cancel Form ───────────────────────────────────────────────────────────────
const CancelForm = ({ onSubmit, onCancel }) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    await onSubmit(reason);
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-group">
        <label className="form-label">Cancellation Reason *</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="form-textarea"
          rows="2"
          placeholder="Reason for cancellation..."
          required
        />
      </div>
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          Keep Shipment
        </button>
        <button type="submit" disabled={submitting} className="btn btn-danger">
          {submitting ? 'Cancelling...' : 'Confirm Cancellation'}
        </button>
      </div>
    </form>
  );
};

export default ShipmentDetailPage;

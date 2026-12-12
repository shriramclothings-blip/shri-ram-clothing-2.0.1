import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import { shipmentService } from '../services/shipment.service';
import toast from 'react-hot-toast';
import { ArrowLeft, CheckCircle, Search, X } from 'lucide-react';

const CreateShipmentPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedOrderId = searchParams.get('order_id');

  const [step, setStep] = useState(1);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    warehouse_id: '',
    courier_partner_id: '',
    shipment_method: 'standard',
    weight: '',
    length: '',
    width: '',
    height: '',
    special_instructions: '',
  });

  useEffect(() => {
    fetchAvailableOrders();
  }, []);

  const fetchAvailableOrders = async () => {
    setOrdersLoading(true);
    try {
      const { data, error } = await shipmentService.getOrders({ limit: 50 });
      if (!error) {
        const available = (data?.data?.orders || []).filter(
          (o) => !o.shipment_number && !['cancelled', 'delivered'].includes(o.status)
        );
        setOrders(available);

        if (preselectedOrderId) {
          const preselected = available.find((o) => String(o.id) === preselectedOrderId);
          if (preselected) {
            setSelectedOrder(preselected);
            setStep(2);
          }
        }
      }
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleSelectOrder = (order) => {
    setSelectedOrder(order);
    setStep(2);
  };

  const handleFormChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async () => {
    if (!selectedOrder) return;

    setSubmitting(true);
    try {
      const { data, error } = await shipmentService.createShipment({
        order_id: selectedOrder.id,
        warehouse_id: form.warehouse_id ? parseInt(form.warehouse_id) : null,
        courier_partner_id: form.courier_partner_id ? parseInt(form.courier_partner_id) : null,
        shipment_method: form.shipment_method,
        weight: form.weight ? parseFloat(form.weight) : null,
        length: form.length ? parseFloat(form.length) : null,
        width: form.width ? parseFloat(form.width) : null,
        height: form.height ? parseFloat(form.height) : null,
        special_instructions: form.special_instructions,
        items: (selectedOrder.items || []).map((item) => ({
          order_item_id: item.id,
          product_title: item.title,
          quantity: item.quantity,
          unit_price: parseFloat(item.price),
          total_price: parseFloat(item.price) * item.quantity,
        })),
      });

      if (error) {
        toast.error(error.message || 'Failed to create shipment');
        return;
      }

      toast.success('Shipment created successfully!');
      navigate(`/shipments/${data.data.id}`);
    } catch {
      toast.error('Failed to create shipment');
    } finally {
      setSubmitting(false);
    }
  };

  const formatCurrency = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN')}`;

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate('/shipments')}
            className="btn btn-secondary btn-sm"
            aria-label="Back to shipments"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Create Shipment</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">Step {step} of 3</p>
          </div>
        </div>

        {/* Progress */}
        <div className="mb-7 flex items-center gap-2">
          <div className={`flex items-center gap-2 ${step >= 1 ? 'text-zinc-900 font-medium' : 'text-gray-400'}`}>
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${
                step >= 1 ? 'bg-zinc-900 text-white' : 'bg-gray-200 text-gray-500'
              }`}
            >
              1
            </span>
            <span className="text-xs sm:text-sm hidden sm:inline">Select Order</span>
          </div>
          <div className={`flex-1 h-0.5 ${step >= 2 ? 'bg-zinc-900' : 'bg-gray-200'}`}></div>
          <div className={`flex items-center gap-2 ${step >= 2 ? 'text-zinc-900 font-medium' : 'text-gray-400'}`}>
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${
                step >= 2 ? 'bg-zinc-900 text-white' : 'bg-gray-200 text-gray-500'
              }`}
            >
              2
            </span>
            <span className="text-xs sm:text-sm hidden sm:inline">Shipment Details</span>
          </div>
          <div className={`flex-1 h-0.5 ${step >= 3 ? 'bg-zinc-900' : 'bg-gray-200'}`}></div>
          <div className={`flex items-center gap-2 ${step >= 3 ? 'text-zinc-900 font-medium' : 'text-gray-400'}`}>
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${
                step >= 3 ? 'bg-zinc-900 text-white' : 'bg-gray-200 text-gray-500'
              }`}
            >
              3
            </span>
            <span className="text-xs sm:text-sm hidden sm:inline">Review</span>
          </div>
        </div>

        {/* Step 1: Select Order */}
        {step === 1 && (
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-sm">Select an Order</h3>
            </div>
            <div className="card-body">
              <div className="relative mb-4">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search orders by ID, customer, or phone..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="form-input pl-10 pr-9"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-zinc-700"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {ordersLoading ? (
                <div className="text-center py-8">
                  <div className="spinner mx-auto mb-3"></div>
                  <p className="text-sm text-gray-500">Loading orders...</p>
                </div>
              ) : orders.length === 0 ? (
                <p className="text-gray-500 text-center py-8 text-sm">
                  No orders available for shipment. All orders already have shipments or are cancelled.
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {orders
                    .filter(
                      (o) =>
                        !search ||
                        o.order_id?.toLowerCase().includes(search.toLowerCase()) ||
                        o.full_name?.toLowerCase().includes(search.toLowerCase()) ||
                        o.mobile?.includes(search)
                    )
                    .map((order) => (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => handleSelectOrder(order)}
                        className="w-full text-left p-4 border border-gray-200 rounded-xl hover:border-zinc-900 hover:bg-gray-50/70 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-semibold text-sm text-zinc-900">{order.order_id}</p>
                            <p className="text-xs text-gray-500 mt-0.5">
                              {order.full_name} • {order.mobile}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold text-sm text-zinc-900 tabular-nums">
                              {formatCurrency(order.total)}
                            </p>
                            <p className="text-[11px] text-gray-500 uppercase">
                              {order.payment_status === 'paid' ? 'Prepaid' : 'COD'}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 2: Shipment Details */}
        {step === 2 && selectedOrder && (
          <div className="card">
            <div className="card-header flex items-center justify-between">
              <h3 className="font-semibold text-sm">Shipment Details</h3>
              <button type="button" onClick={() => setStep(1)} className="btn btn-secondary btn-sm">
                Change Order
              </button>
            </div>
            <div className="card-body">
              <div className="mb-5 p-4 bg-[#f7f8fa] border border-gray-200/80 rounded-xl">
                <p className="font-semibold text-sm text-zinc-900">{selectedOrder.order_id}</p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {selectedOrder.full_name} • {formatCurrency(selectedOrder.total)} •{' '}
                  {selectedOrder.payment_status === 'paid' ? 'Prepaid' : 'COD'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label">Shipment Method</label>
                  <select
                    name="shipment_method"
                    value={form.shipment_method}
                    onChange={handleFormChange}
                    className="form-select"
                  >
                    <option value="standard">Standard</option>
                    <option value="express">Express</option>
                    <option value="same_day">Same Day</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    name="weight"
                    value={form.weight}
                    onChange={handleFormChange}
                    className="form-input"
                    placeholder="0.5"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Length (cm)</label>
                  <input
                    type="number"
                    name="length"
                    value={form.length}
                    onChange={handleFormChange}
                    className="form-input"
                    placeholder="20"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Width (cm)</label>
                  <input
                    type="number"
                    name="width"
                    value={form.width}
                    onChange={handleFormChange}
                    className="form-input"
                    placeholder="15"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Height (cm)</label>
                  <input
                    type="number"
                    name="height"
                    value={form.height}
                    onChange={handleFormChange}
                    className="form-input"
                    placeholder="10"
                  />
                </div>
                <div className="form-group md:col-span-2">
                  <label className="form-label">Special Instructions</label>
                  <textarea
                    name="special_instructions"
                    value={form.special_instructions}
                    onChange={handleFormChange}
                    className="form-textarea"
                    rows="3"
                    placeholder="Any special handling instructions..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-100">
                <button type="button" onClick={() => setStep(1)} className="btn btn-secondary">
                  Back
                </button>
                <button type="button" onClick={() => setStep(3)} className="btn btn-primary">
                  Review Shipment
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Review */}
        {step === 3 && selectedOrder && (
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-sm">Review &amp; Create</h3>
            </div>
            <div className="card-body">
              <div className="space-y-3.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Order</span>
                  <span className="font-semibold text-zinc-900">{selectedOrder.order_id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Customer</span>
                  <span className="text-zinc-900">{selectedOrder.full_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Amount</span>
                  <span className="font-semibold text-zinc-900 tabular-nums">{formatCurrency(selectedOrder.total)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Payment</span>
                  <span>{selectedOrder.payment_status === 'paid' ? 'Prepaid' : 'COD'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Method</span>
                  <span className="capitalize">{form.shipment_method.replace(/_/g, ' ')}</span>
                </div>
                {form.weight && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Weight</span>
                    <span>{form.weight} kg</span>
                  </div>
                )}
                {form.length && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Dimensions</span>
                    <span>
                      {form.length} × {form.width} × {form.height} cm
                    </span>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
                <button type="button" onClick={() => setStep(2)} className="btn btn-secondary">
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="btn btn-primary"
                >
                  {submitting ? (
                    <>
                      <div className="spinner border-white/30 border-t-white w-4 h-4"></div>
                      Creating...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      Create Shipment
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default CreateShipmentPage;

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import StatusBadge from '../components/common/StatusBadge';
import { shipmentService } from '../services/shipment.service';
import toast from 'react-hot-toast';
import { ArrowLeft, Truck, User, MapPin, CreditCard, Package } from 'lucide-react';

const OrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOrder();
  }, [id]);

  const fetchOrder = async () => {
    setLoading(true);
    try {
      const { data, error } = await shipmentService.getOrderDetails(id);
      if (error) {
        toast.error(error.message || 'Order not found');
        navigate('/orders');
        return;
      }
      setOrder(data?.data);
    } catch {
      toast.error('Failed to load order');
      navigate('/orders');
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
            <p className="text-sm text-gray-500">Loading order details...</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!order) return null;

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

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="btn btn-secondary btn-sm"
              aria-label="Back to orders"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Order {order.order_id}</h1>
              <p className="text-gray-500 text-xs sm:text-sm mt-0.5">Placed on {formatDate(order.created_at)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusBadge status={order.status} />
            <StatusBadge status={order.payment_status} />
            {!order.shipment_number && order.status !== 'cancelled' && (
              <Link to={`/shipments/create?order_id=${order.id}`} className="btn btn-primary btn-sm">
                <Truck className="w-4 h-4" />
                Create Shipment
              </Link>
            )}
            <Link to={`/fulfilment?order=${order.id}`} className="btn btn-secondary btn-sm">
              <Package className="w-4 h-4" />
              Pick, Pack &amp; Labels
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-5">
            {/* Items Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Package className="w-4 h-4 text-zinc-700" /> Order Items
                </h3>
              </div>
              <div className="card-body p-0">
                {order.items && order.items.length > 0 ? (
                  <div className="table-container border-0 rounded-none">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Size</th>
                          <th>Qty</th>
                          <th>Price</th>
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.items.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <div className="flex items-center gap-3">
                                {item.image_url ? (
                                  <img src={item.image_url} alt={item.title} className="w-10 h-10 rounded-lg object-cover border border-gray-200" />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
                                    <Package className="w-4 h-4 text-gray-400" />
                                  </div>
                                )}
                                <span className="font-medium text-zinc-900">{item.title}</span>
                              </div>
                            </td>
                            <td>{item.size || '-'}</td>
                            <td className="tabular-nums">{item.quantity}</td>
                            <td className="tabular-nums">{formatCurrency(item.price)}</td>
                            <td className="font-semibold text-zinc-900 tabular-nums">
                              {formatCurrency(item.price * item.quantity)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-gray-500 text-center py-8 text-sm">No items found</p>
                )}
              </div>
              <div className="card-footer">
                <div className="flex justify-end">
                  <div className="w-64 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Subtotal</span>
                      <span className="tabular-nums">{formatCurrency(order.subtotal)}</span>
                    </div>
                    {parseFloat(order.discount_amount) > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>Discount</span>
                        <span className="tabular-nums">-{formatCurrency(order.discount_amount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-zinc-950 text-base border-t border-gray-200 pt-2">
                      <span>Total</span>
                      <span className="tabular-nums">{formatCurrency(order.total)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Shipment Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Truck className="w-4 h-4 text-zinc-700" /> Shipment Information
                </h3>
              </div>
              <div className="card-body">
                {order.shipment_number ? (
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Shipment ID</span>
                      <span className="font-mono font-semibold text-zinc-900">{order.shipment_number}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Status</span>
                      <StatusBadge status={order.shipment_status} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Courier</span>
                      <span className="font-medium text-zinc-900">{order.courier_name || 'Not booked'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Tracking</span>
                      <span className="font-mono text-zinc-900">{order.tracking_number || '—'}</span>
                    </div>
                    <Link
                      to={`/shipments/${order.shipment_id}`}
                      className="btn btn-primary w-full mt-4"
                    >
                      View Shipment Details
                    </Link>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <p className="text-gray-500 text-sm mb-4">No shipment created for this order yet.</p>
                    <Link to={`/shipments/create?order_id=${order.id}`} className="btn btn-primary">
                      <Truck className="w-4 h-4" />
                      Create Shipment
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {order.notes && (
              <div className="card">
                <div className="card-header">
                  <h3 className="font-semibold text-sm">Customer Instructions</h3>
                </div>
                <div className="card-body">
                  <p className="text-sm text-zinc-700 whitespace-pre-wrap">{order.notes}</p>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-5">
            {/* Customer Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <User className="w-4 h-4 text-zinc-700" /> Customer
                </h3>
              </div>
              <div className="card-body space-y-3 text-sm">
                <div>
                  <p className="text-xs text-gray-500">Name</p>
                  <p className="font-medium text-zinc-900">{order.full_name}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Phone</p>
                  <a href={`tel:${order.mobile}`} className="font-medium text-zinc-900 hover:underline">{order.mobile}</a>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Email</p>
                  <a href={`mailto:${order.email}`} className="font-medium text-zinc-900 hover:underline break-all">{order.email}</a>
                </div>
              </div>
            </div>

            {/* Shipping Address Card */}
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-zinc-700" /> Shipping Address
                </h3>
              </div>
              <div className="card-body text-sm space-y-1">
                <p className="font-medium text-zinc-900">{order.full_name}</p>
                <p className="text-gray-600">{order.address}</p>
                <p className="text-gray-600">
                  {order.city}, {order.state} — {order.pincode}
                </p>
                {order.landmark && (
                  <p className="text-xs text-gray-500 pt-1">Landmark: {order.landmark}</p>
                )}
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
                  <span className="text-gray-500">Method</span>
                  <span className="font-semibold uppercase text-zinc-900">{order.payment_method || 'COD'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Status</span>
                  <StatusBadge status={order.payment_status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Amount</span>
                  <span className="font-semibold text-zinc-900 tabular-nums">{formatCurrency(order.total)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default OrderDetailPage;

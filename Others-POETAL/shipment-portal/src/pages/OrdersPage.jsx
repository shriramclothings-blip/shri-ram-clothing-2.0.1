import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import DataTable from '../components/common/DataTable';
import StatusBadge from '../components/common/StatusBadge';
import { shipmentService } from '../services/shipment.service';
import toast from 'react-hot-toast';
import { Truck } from 'lucide-react';

const OrdersPage = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const isFirstRender = useRef(true);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await shipmentService.getOrders({
        page,
        limit: 20,
        status: statusFilter || undefined,
        search: search || undefined,
      });

      if (error) {
        toast.error(error.message || 'Failed to load orders');
        setOrders([]);
        return;
      }

      setOrders(data?.data?.orders || []);
      setPagination(data?.data?.pagination || null);
    } catch {
      toast.error('Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 450);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const formatCurrency = (value) => `₹${parseFloat(value || 0).toLocaleString('en-IN')}`;

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const columns = [
    {
      key: 'order_id',
      label: 'Order ID',
      render: (row) => (
        <div>
          <span className="font-semibold text-zinc-900">{row.order_id}</span>
          {row.item_count && (
            <p className="text-xs text-gray-500">{row.item_count} item(s)</p>
          )}
        </div>
      ),
    },
    {
      key: 'full_name',
      label: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-zinc-900">{row.full_name}</p>
          <p className="text-xs text-gray-500">{row.mobile}</p>
        </div>
      ),
    },
    {
      key: 'total',
      label: 'Amount',
      render: (row) => (
        <div>
          <p className="font-semibold text-zinc-900 tabular-nums">{formatCurrency(row.total)}</p>
          <p className="text-[11px] text-gray-500 uppercase">
            {row.payment_method === 'cod' || row.payment_status !== 'paid' ? 'COD' : 'Prepaid'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Order Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'payment_status',
      label: 'Payment',
      render: (row) => <StatusBadge status={row.payment_status} />,
    },
    {
      key: 'shipment_status',
      label: 'Shipment',
      render: (row) =>
        row.shipment_number ? (
          <div className="space-y-1">
            <p className="text-xs font-mono text-zinc-700">{row.shipment_number}</p>
            <StatusBadge status={row.shipment_status} />
          </div>
        ) : (
          <span className="badge badge-gray">No Shipment</span>
        ),
    },
    {
      key: 'created_at',
      label: 'Date',
      render: (row) => <span className="whitespace-nowrap text-xs text-gray-500">{formatDate(row.created_at)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (row) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/orders/${row.id}`);
            }}
            className="btn btn-secondary btn-sm"
          >
            View
          </button>
          {!row.shipment_number && row.status !== 'cancelled' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/shipments/create?order_id=${row.id}`);
              }}
              className="btn btn-primary btn-sm"
            >
              <Truck className="w-3.5 h-3.5" />
              Ship
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Orders</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Orders synchronized from the Shri Ram Clothings storefront
            </p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="form-select !w-auto min-w-[160px]"
              aria-label="Filter orders by status"
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {/* Orders Table */}
        <div className="card">
          <div className="card-body">
            <DataTable
              columns={columns}
              data={orders}
              loading={loading}
              pagination={pagination}
              onPageChange={setPage}
              searchValue={searchInput}
              onSearch={(value) => setSearchInput(value)}
              searchPlaceholder="Search by order ID, customer name, phone..."
              onRowClick={(row) => navigate(`/orders/${row.id}`)}
              emptyMessage="No orders found. New orders will appear here automatically."
            />
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default OrdersPage;

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import DataTable from '../components/common/DataTable';
import StatusBadge from '../components/common/StatusBadge';
import { shipmentService } from '../services/shipment.service';
import toast from 'react-hot-toast';
import { Plus } from 'lucide-react';

const ShipmentsPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialStatus = searchParams.get('status') || '';

  const [shipments, setShipments] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const isFirstRender = useRef(true);

  const fetchShipments = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await shipmentService.getShipments({
        page,
        limit: 20,
        status: statusFilter || undefined,
        search: search || undefined,
      });
      if (error) {
        toast.error(error.message || 'Failed to load shipments');
        return;
      }
      setShipments(data?.data?.shipments || []);
      setPagination(data?.data?.pagination || null);
    } catch {
      toast.error('Failed to load shipments');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search]);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  // Sync status filter when URL query changes and reset to page 1
  useEffect(() => {
    const urlStatus = searchParams.get('status') || '';
    setStatusFilter((current) => {
      if (current !== urlStatus) {
        setPage(1);
        return urlStatus;
      }
      return current;
    });
  }, [searchParams]);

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

  const formatCurrency = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN')}`;
  const formatDate = (d) =>
    d
      ? new Date(d).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : '-';

  const columns = [
    {
      key: 'shipment_id',
      label: 'Shipment ID',
      render: (row) => (
        <div>
          <span className="font-mono font-semibold text-zinc-900">{row.shipment_id}</span>
          <p className="text-xs text-gray-500">Order: {row.order_id}</p>
        </div>
      ),
    },
    {
      key: 'customer_name',
      label: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-zinc-900">{row.customer_name}</p>
          <p className="text-xs text-gray-500">{row.customer_phone}</p>
        </div>
      ),
    },
    {
      key: 'courier_name',
      label: 'Courier',
      render: (row) =>
        row.courier_name ? (
          <span className="font-medium text-zinc-800">{row.courier_name}</span>
        ) : (
          <span className="text-gray-400 text-xs">Not booked</span>
        ),
    },
    {
      key: 'tracking_number',
      label: 'AWB / Tracking',
      render: (row) => (
        <span className="font-mono text-xs text-zinc-700">{row.tracking_number || '—'}</span>
      ),
    },
    {
      key: 'payment_method',
      label: 'Payment',
      render: (row) => (
        <div>
          <span className={`badge ${row.payment_method === 'cod' ? 'badge-warning' : 'badge-success'}`}>
            {row.payment_method?.toUpperCase()}
          </span>
          {row.payment_method === 'cod' && (
            <p className="text-xs text-gray-500 mt-1 tabular-nums">{formatCurrency(row.cod_amount)}</p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'created_at',
      label: 'Created',
      render: (row) => <span className="text-xs text-gray-500 whitespace-nowrap">{formatDate(row.created_at)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/shipments/${row.id}`);
          }}
          className="btn btn-secondary btn-sm"
        >
          View
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Shipments</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">Manage and track all shipments</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="form-select !w-auto min-w-[170px]"
              aria-label="Filter shipments by status"
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="ready_for_dispatch">Ready for Dispatch</option>
              <option value="in_transit">In Transit</option>
              <option value="out_for_delivery">Out for Delivery</option>
              <option value="delivered">Delivered</option>
              <option value="delivery_failed">Delivery Failed</option>
              <option value="rto_initiated">RTO</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button
              type="button"
              onClick={() => navigate('/shipments/create')}
              className="btn btn-primary"
            >
              <Plus className="w-4 h-4" />
              New Shipment
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-body">
            <DataTable
              columns={columns}
              data={shipments}
              loading={loading}
              pagination={pagination}
              onPageChange={setPage}
              searchValue={searchInput}
              onSearch={(v) => setSearchInput(v)}
              searchPlaceholder="Search shipment ID, AWB, order, customer..."
              onRowClick={(row) => navigate(`/shipments/${row.id}`)}
              emptyMessage="No shipments yet. Create a shipment from an order."
            />
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default ShipmentsPage;

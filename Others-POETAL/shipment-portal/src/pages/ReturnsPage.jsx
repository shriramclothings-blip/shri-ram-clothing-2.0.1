import React, { useState, useEffect, useCallback, useRef } from 'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import DataTable from '../components/common/DataTable';
import StatusBadge from '../components/common/StatusBadge';
import { portalService } from '../services/portal.service';
import toast from 'react-hot-toast';
import { RotateCcw, ThumbsUp, ThumbsDown, PackagePlus, X } from 'lucide-react';

const ReturnsPage = () => {
  const [returns, setReturns] = useState([]);
  const [rtos, setRtos] = useState([]);
  const [tab, setTab] = useState('returns');
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [rtoSearch, setRtoSearch] = useState('');
  const [receiving, setReceiving] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const isFirstRender = useRef(true);

  const fetchReturns = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await portalService.getReturns({
        page,
        limit: 20,
        search: search || undefined,
      });
      if (!error) {
        setReturns(data?.data?.returns || []);
        setPagination(data?.data?.pagination || null);
      }
      const rtoData = await portalService.getRTOs();
      if (!rtoData.error) setRtos(rtoData.data?.data?.rtos || rtoData.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchReturns();
  }, [fetchReturns]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 450);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!receiving && !rejecting) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setReceiving(null);
        setRejecting(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [receiving, rejecting]);

  const handleApprove = async (ret, approve, rejection_reason) => {
    const { error } = await portalService.approveReturn(ret.id, { approve, rejection_reason });
    if (error) return toast.error(error.message || 'Action failed');
    toast.success(approve ? 'Return approved' : 'Return rejected');
    fetchReturns();
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectionReason.trim()) {
      toast.error('Please enter a rejection reason');
      return;
    }
    setRejectSubmitting(true);
    try {
      await handleApprove(rejecting, false, rejectionReason.trim());
      setRejecting(null);
      setRejectionReason('');
    } finally {
      setRejectSubmitting(false);
    }
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const { error } = await portalService.receiveReturn(receiving.id, {
      actual_condition: formData.get('actual_condition'),
      condition_notes: formData.get('condition_notes'),
      restock: formData.get('restock') === 'on',
    });
    if (error) return toast.error(error.message || 'Failed to receive');
    toast.success('Return received');
    setReceiving(null);
    fetchReturns();
  };

  const filteredRtos = React.useMemo(() => {
    if (!rtoSearch.trim()) return rtos;
    const q = rtoSearch.toLowerCase();
    return rtos.filter(
      (r) =>
        r.rto_id?.toLowerCase().includes(q) ||
        r.shipment_id?.toLowerCase().includes(q) ||
        r.customer_name?.toLowerCase().includes(q) ||
        r.rto_reason?.toLowerCase().includes(q)
    );
  }, [rtos, rtoSearch]);

  const returnColumns = [
    {
      key: 'return_id',
      label: 'Return ID',
      render: (r) => <span className="font-mono font-semibold text-zinc-900">{r.return_id}</span>,
    },
    {
      key: 'customer_name',
      label: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-zinc-900">{r.customer_name}</p>
          <p className="text-xs text-gray-500">Order: {r.order_id}</p>
        </div>
      ),
    },
    { key: 'return_reason', label: 'Reason' },
    {
      key: 'return_type',
      label: 'Type',
      render: (r) => <span className="badge badge-gray capitalize">{r.return_type}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => (
        <div>
          <StatusBadge status={r.approval_status} />
          <p className="text-[11px] text-gray-500 mt-1 capitalize">{r.status?.replace(/_/g, ' ')}</p>
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'Requested',
      render: (r) => (
        <span className="text-xs text-gray-500 whitespace-nowrap">
          {new Date(r.created_at).toLocaleDateString('en-IN')}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (r) => (
        <div className="flex gap-2">
          {r.status === 'initiated' && (
            <>
              <button
                type="button"
                onClick={() => handleApprove(r, true)}
                className="btn btn-success btn-sm"
              >
                <ThumbsUp className="w-3 h-3" /> Approve
              </button>
              <button
                type="button"
                onClick={() => {
                  setRejectionReason('');
                  setRejecting(r);
                }}
                className="btn btn-danger btn-sm"
                title="Reject return"
                aria-label={`Reject return ${r.return_id}`}
              >
                <ThumbsDown className="w-3 h-3" />
              </button>
            </>
          )}
          {['approved', 'picked_up', 'in_transit'].includes(r.status) && (
            <button
              type="button"
              onClick={() => setReceiving(r)}
              className="btn btn-primary btn-sm"
            >
              <PackagePlus className="w-3 h-3" /> Receive
            </button>
          )}
        </div>
      ),
    },
  ];

  const rtoColumns = [
    { key: 'rto_id', label: 'RTO ID', render: (r) => <span className="font-mono font-semibold text-zinc-900">{r.rto_id}</span> },
    { key: 'shipment_id', label: 'Shipment', render: (r) => <span className="font-mono text-xs">{r.shipment_id}</span> },
    { key: 'customer_name', label: 'Customer' },
    { key: 'rto_reason', label: 'Reason' },
    { key: 'rto_status', label: 'Status', render: (r) => <StatusBadge status={r.rto_status} /> },
    {
      key: 'resolution_status',
      label: 'Resolution',
      render: (r) => <span className="badge badge-warning capitalize">{r.resolution_status}</span>,
    },
  ];

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950 flex items-center gap-2">
              <RotateCcw className="w-5 h-5" /> Returns &amp; RTO
            </h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Customer returns and return-to-origin shipments
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('returns')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                tab === 'returns'
                  ? 'bg-zinc-900 text-white shadow-sm'
                  : 'bg-white text-zinc-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              Returns ({returns.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('rto')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                tab === 'rto'
                  ? 'bg-zinc-900 text-white shadow-sm'
                  : 'bg-white text-zinc-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              RTO ({rtos.length})
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-body">
            {tab === 'returns' ? (
              <DataTable
                columns={returnColumns}
                data={returns}
                loading={loading}
                pagination={pagination}
                onPageChange={setPage}
                searchValue={searchInput}
                onSearch={(v) => setSearchInput(v)}
                searchPlaceholder="Search returns..."
                emptyMessage="No return requests"
              />
            ) : (
              <DataTable
                columns={rtoColumns}
                data={filteredRtos}
                loading={loading}
                searchValue={rtoSearch}
                onSearch={(v) => setRtoSearch(v)}
                searchPlaceholder="Search RTO ID, shipment, customer..."
                emptyMessage="No RTO shipments"
              />
            )}
          </div>
        </div>

        {/* Reject Return Modal */}
        {rejecting && (
          <div className="modal">
            <div className="modal-backdrop" onClick={() => setRejecting(null)} />
            <div className="modal-content max-w-md m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm text-rose-600">
                  Reject Return — {rejecting.return_id}
                </h3>
                <button
                  type="button"
                  onClick={() => setRejecting(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleRejectSubmit} className="card-body">
                <div className="form-group">
                  <label className="form-label">Rejection Reason *</label>
                  <textarea
                    required
                    rows="3"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    className="form-textarea"
                    placeholder="Provide a clear reason for rejecting this return request..."
                    autoFocus
                  />
                </div>
                <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setRejecting(null)}
                    className="btn btn-secondary"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={rejectSubmitting} className="btn btn-danger">
                    {rejectSubmitting ? 'Rejecting...' : 'Confirm Rejection'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Receive Return Modal */}
        {receiving && (
          <div className="modal">
            <div className="modal-backdrop" onClick={() => setReceiving(null)} />
            <div className="modal-content max-w-md m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm">Receive Return — {receiving.return_id}</h3>
                <button
                  type="button"
                  onClick={() => setReceiving(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleReceive} className="card-body">
                <div className="form-group">
                  <label className="form-label">Product Condition *</label>
                  <select name="actual_condition" required className="form-select" defaultValue="good">
                    <option value="good">Good — Resellable</option>
                    <option value="damaged">Damaged</option>
                    <option value="used">Used / Worn</option>
                    <option value="wrong_product">Wrong Product</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Condition Notes</label>
                  <textarea name="condition_notes" className="form-textarea" rows="2" />
                </div>
                <label className="flex items-center gap-2 mb-4 cursor-pointer">
                  <input type="checkbox" name="restock" className="form-checkbox" defaultChecked />
                  <span className="text-sm text-zinc-700">Restock inventory (if good condition)</span>
                </label>
                <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
                  <button type="button" onClick={() => setReceiving(null)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Confirm Receipt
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

export default ReturnsPage;

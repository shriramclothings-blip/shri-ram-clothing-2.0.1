import React from 'react';

const STATUS_STYLES = {
  // Order statuses
  pending: { pill: 'bg-amber-50 text-amber-700 border-amber-200/70', dot: 'bg-amber-500' },
  confirmed: { pill: 'bg-sky-50 text-sky-700 border-sky-200/70', dot: 'bg-sky-500' },
  processing: { pill: 'bg-amber-50 text-amber-700 border-amber-200/70', dot: 'bg-amber-500' },
  shipped: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', dot: 'bg-emerald-500' },
  packed: { pill: 'bg-sky-50 text-sky-700 border-sky-200/70', dot: 'bg-sky-500' },
  dispatched: { pill: 'bg-blue-50 text-blue-700 border-blue-200/70', dot: 'bg-blue-500' },
  delivered: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', dot: 'bg-emerald-500' },
  cancelled: { pill: 'bg-rose-50 text-rose-700 border-rose-200/70', dot: 'bg-rose-500' },
  refunded: { pill: 'bg-gray-100 text-gray-700 border-gray-200/70', dot: 'bg-gray-500' },
  paid: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', dot: 'bg-emerald-500' },
  failed: { pill: 'bg-rose-50 text-rose-700 border-rose-200/70', dot: 'bg-rose-500' },
  approved: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', dot: 'bg-emerald-500' },
  rejected: { pill: 'bg-rose-50 text-rose-700 border-rose-200/70', dot: 'bg-rose-500' },

  // Shipment statuses
  ready_for_dispatch: { pill: 'bg-indigo-50 text-indigo-700 border-indigo-200/70', dot: 'bg-indigo-500' },
  manifested: { pill: 'bg-indigo-50 text-indigo-700 border-indigo-200/70', dot: 'bg-indigo-500' },
  picked_up: { pill: 'bg-cyan-50 text-cyan-700 border-cyan-200/70', dot: 'bg-cyan-500' },
  in_transit: { pill: 'bg-blue-50 text-blue-700 border-blue-200/70', dot: 'bg-blue-500' },
  out_for_delivery: { pill: 'bg-amber-50 text-amber-700 border-amber-200/70', dot: 'bg-amber-500' },
  delivery_attempted: { pill: 'bg-orange-50 text-orange-700 border-orange-200/70', dot: 'bg-orange-500' },
  delivery_failed: { pill: 'bg-rose-50 text-rose-700 border-rose-200/70', dot: 'bg-rose-500' },
  rto_initiated: { pill: 'bg-orange-50 text-orange-700 border-orange-200/70', dot: 'bg-orange-500' },
  rto_in_transit: { pill: 'bg-orange-50 text-orange-700 border-orange-200/70', dot: 'bg-orange-500' },
  rto_delivered: { pill: 'bg-rose-50 text-rose-700 border-rose-200/70', dot: 'bg-rose-500' },
  returned: { pill: 'bg-orange-50 text-orange-700 border-orange-200/70', dot: 'bg-orange-500' },
  ready: { pill: 'bg-sky-50 text-sky-700 border-sky-200/70', dot: 'bg-sky-500' },
  scheduled: { pill: 'bg-amber-50 text-amber-700 border-amber-200/70', dot: 'bg-amber-500' },
  completed: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', dot: 'bg-emerald-500' },
};

const LABELS = {
  ready_for_dispatch: 'Ready for Dispatch',
  in_transit: 'In Transit',
  out_for_delivery: 'Out for Delivery',
  delivery_attempted: 'Delivery Attempted',
  delivery_failed: 'Delivery Failed',
  rto_initiated: 'RTO Initiated',
  rto_in_transit: 'RTO In Transit',
  rto_delivered: 'RTO Delivered',
  picked_up: 'Picked Up',
};

const StatusBadge = ({ status, withDot = true }) => {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200/70">
        {withDot && <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />}
        None
      </span>
    );
  }

  const key = String(status).toLowerCase();
  const style = STATUS_STYLES[key] || {
    pill: 'bg-gray-100 text-gray-700 border-gray-200/70',
    dot: 'bg-gray-500',
  };
  const label =
    LABELS[key] ||
    String(status)
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${style.pill}`}
    >
      {withDot && <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />}
      {label}
    </span>
  );
};

export default StatusBadge;

import React, { useState, useEffect } from 'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import { portalService } from '../services/portal.service';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

const RANGES = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
];

const ReportsPage = () => {
  const [tab, setTab] = useState('shipments');
  const [range, setRange] = useState('last_30_days');
  const [loading, setLoading] = useState(true);
  const [shipmentReport, setShipmentReport] = useState(null);
  const [courierReport, setCourierReport] = useState(null);
  const [codReport, setCodReport] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetchReport();
  }, [tab, range]);

  const fetchReport = async () => {
    setLoading(true);
    try {
      if (tab === 'shipments') {
        const { data, error } = await portalService.getShipmentReport({ range });
        if (!error) setShipmentReport(data?.data || null);
        else toast.error(error.message || 'Failed to load report');
      } else if (tab === 'couriers') {
        const { data, error } = await portalService.getCourierPerformance({ range });
        if (!error) setCourierReport(data?.data || null);
        else toast.error(error.message || 'Failed to load report');
      } else if (tab === 'cod') {
        const { data, error } = await portalService.getCODReport({ range });
        if (!error) setCodReport(data?.data || null);
        else toast.error(error.message || 'Failed to load report');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async (type) => {
    setExporting(true);
    try {
      const { error } = await portalService.exportReport(type, range);
      if (error) toast.error(error.message || 'Export failed');
      else toast.success('Report downloaded');
    } finally {
      setExporting(false);
    }
  };

  const currency = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN')}`;

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Reports</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Operational analytics and reconciliation exports
            </p>
          </div>
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="form-select !w-auto min-w-[160px]"
            aria-label="Report date range"
          >
            {RANGES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          {[
            { id: 'shipments', label: 'Shipments' },
            { id: 'couriers', label: 'Courier Performance' },
            { id: 'cod', label: 'COD Reconciliation' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                tab === t.id
                  ? 'bg-zinc-900 text-white shadow-sm'
                  : 'bg-white text-zinc-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleExport(tab)}
            disabled={exporting}
            className="btn btn-primary btn-sm sm:ml-auto"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>

        {loading ? (
          <div className="text-center py-16">
            <div className="spinner w-10 h-10 mx-auto mb-4"></div>
            <p className="text-sm text-gray-500">Generating report...</p>
          </div>
        ) : (
          <>
            {/* Shipments */}
            {tab === 'shipments' &&
              (shipmentReport ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Shipments', value: shipmentReport.summary?.total || 0 },
                      { label: 'Delivered', value: shipmentReport.summary?.delivered || 0 },
                      { label: 'RTO', value: shipmentReport.summary?.rto || 0 },
                      {
                        label: 'Shipping Charges',
                        value: currency(shipmentReport.summary?.shipping_charges),
                      },
                    ].map((s) => (
                      <div key={s.label} className="stat-card">
                        <p className="stat-card-label">{s.label}</p>
                        <p className="stat-card-value mt-1">{s.value}</p>
                      </div>
                    ))}
                  </div>

                  {shipmentReport.daily?.length > 0 && (
                    <div className="card p-5">
                      <h3 className="font-semibold text-sm mb-4">Shipment Volume Trend</h3>
                      <div className="h-60 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={shipmentReport.daily.map((d) => ({
                              date: new Date(d.date).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                              }),
                              shipments: Number(d.shipments || 0),
                              delivered: Number(d.delivered || 0),
                            }))}
                            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f1f4" />
                            <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} allowDecimals={false} />
                            <Tooltip />
                            <Area type="monotone" dataKey="shipments" name="Shipments" stroke="#9ca3af" fill="#f3f4f6" strokeWidth={2} />
                            <Area type="monotone" dataKey="delivered" name="Delivered" stroke="#18181b" fill="#e4e4e7" strokeWidth={2} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  <div className="card">
                    <div className="card-header">
                      <h3 className="font-semibold text-sm">Daily Breakdown</h3>
                    </div>
                    <div className="card-body p-0">
                      {shipmentReport.daily?.length > 0 ? (
                        <div className="table-container border-0 rounded-none">
                          <table className="table">
                            <thead>
                              <tr>
                                <th>Date</th>
                                <th>Shipments</th>
                                <th>Delivered</th>
                                <th>Success Rate</th>
                              </tr>
                            </thead>
                            <tbody>
                              {shipmentReport.daily.map((d) => (
                                <tr key={d.date}>
                                  <td>{new Date(d.date).toLocaleDateString('en-IN')}</td>
                                  <td className="tabular-nums">{d.shipments}</td>
                                  <td className="tabular-nums">{d.delivered}</td>
                                  <td className="tabular-nums font-medium">
                                    {d.shipments > 0
                                      ? ((d.delivered / d.shipments) * 100).toFixed(1) + '%'
                                      : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-gray-500 text-center py-8 text-sm">
                          No shipments in this period
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="card">
                  <div className="card-body text-center py-8 text-sm text-gray-500">
                    No data available
                  </div>
                </div>
              ))}

            {/* Courier Performance */}
            {tab === 'couriers' &&
              (courierReport?.performance?.length > 0 ? (
                <div className="space-y-5">
                  <div className="card p-5">
                    <h3 className="font-semibold text-sm mb-4">Courier Success Rate (%)</h3>
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={courierReport.performance.map((c) => ({
                            courier: c.courier,
                            rate: parseFloat(c.success_rate || 0),
                          }))}
                          margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f1f4" />
                          <XAxis dataKey="courier" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                          <Tooltip formatter={(v) => [`${v}%`, 'Success Rate']} />
                          <Bar dataKey="rate" fill="#18181b" radius={[8, 8, 0, 0]} maxBarSize={48} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-body p-0">
                      <div className="table-container border-0 rounded-none">
                        <table className="table">
                          <thead>
                            <tr>
                              <th>Courier</th>
                              <th>Total</th>
                              <th>Delivered</th>
                              <th>RTO</th>
                              <th>Failed</th>
                              <th>Avg Days</th>
                              <th>Success Rate</th>
                              <th>Charges</th>
                            </tr>
                          </thead>
                          <tbody>
                            {courierReport.performance.map((c) => (
                              <tr key={c.courier}>
                                <td className="font-medium text-zinc-900">{c.courier}</td>
                                <td className="tabular-nums">{c.total_shipments}</td>
                                <td className="text-emerald-600 tabular-nums">{c.delivered}</td>
                                <td className="text-amber-600 tabular-nums">{c.rto}</td>
                                <td className="text-rose-600 tabular-nums">{c.failed}</td>
                                <td className="tabular-nums">{c.avg_delivery_days ?? '—'}</td>
                                <td>
                                  <span
                                    className={`badge ${
                                      parseFloat(c.success_rate) >= 90
                                        ? 'badge-success'
                                        : parseFloat(c.success_rate) >= 70
                                        ? 'badge-warning'
                                        : 'badge-danger'
                                    }`}
                                  >
                                    {c.success_rate ?? '—'}%
                                  </span>
                                </td>
                                <td className="tabular-nums">{currency(c.total_charges)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="card">
                  <div className="card-body text-center py-8 text-sm text-gray-500">
                    No courier data for this period
                  </div>
                </div>
              ))}

            {/* COD Reconciliation */}
            {tab === 'cod' &&
              (codReport ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'COD Shipments', value: codReport.totals?.cod_shipments || 0 },
                      { label: 'Total COD Value', value: currency(codReport.totals?.total_cod) },
                      { label: 'Collected', value: currency(codReport.totals?.collected) },
                      { label: 'Pending', value: currency(codReport.totals?.pending) },
                    ].map((s) => (
                      <div key={s.label} className="stat-card">
                        <p className="stat-card-label">{s.label}</p>
                        <p className="stat-card-value mt-1">{s.value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="card">
                    <div className="card-body p-0">
                      {codReport.shipments?.length > 0 ? (
                        <div className="table-container border-0 rounded-none">
                          <table className="table">
                            <thead>
                              <tr>
                                <th>Shipment</th>
                                <th>Order</th>
                                <th>Customer</th>
                                <th>Courier</th>
                                <th>COD</th>
                                <th>Status</th>
                                <th>Remittance</th>
                              </tr>
                            </thead>
                            <tbody>
                              {codReport.shipments.map((s) => (
                                <tr key={s.shipment_id}>
                                  <td className="font-mono text-xs font-semibold text-zinc-900">
                                    {s.shipment_id}
                                  </td>
                                  <td>{s.order_id}</td>
                                  <td>{s.customer}</td>
                                  <td>{s.courier}</td>
                                  <td className="font-semibold tabular-nums">{currency(s.cod_amount)}</td>
                                  <td className="capitalize text-xs">{s.status?.replace(/_/g, ' ')}</td>
                                  <td>
                                    <span
                                      className={`badge ${
                                        s.remittance_status === 'collected'
                                          ? 'badge-success'
                                          : s.remittance_status === 'returned'
                                          ? 'badge-warning'
                                          : 'badge-gray'
                                      }`}
                                    >
                                      {s.remittance_status}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-gray-500 text-center py-8 text-sm">
                          No COD shipments in this period
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="card">
                  <div className="card-body text-center py-8 text-sm text-gray-500">
                    No COD data available
                  </div>
                </div>
              ))}
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ReportsPage;

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../components/layout/DashboardLayout';
import StatusBadge from '../components/common/StatusBadge';
import { shipmentService } from '../services/shipment.service';
import { portalService } from '../services/portal.service';
import toast from 'react-hot-toast';
import {
  ShoppingBag,
  Truck,
  CheckCircle2,
  Clock,
  AlertTriangle,
  MoreVertical,
  BarChart2,
  ShoppingCart,
  Calendar,
  ArrowRight,
  Search,
  FileText,
  Package,
  RotateCcw,
  RefreshCw,
  X,
  IndianRupee,
  Timer,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  LabelList,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

const RANGE_PILLS = [
  { id: 'today', label: 'Today' },
  { id: 'last_7_days', label: '7 Days' },
  { id: 'last_30_days', label: '30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'custom', label: 'Custom Range' },
];

const COURIER_BAR_COLORS = ['#18181b', '#71717a', '#cbd5e1', '#e7d3c1', '#a8a29e'];
const DONUT_COLORS = ['#18181b', '#52525b', '#94a3b8', '#cbd5e1', '#71717a', '#27272a'];

const DashboardPage = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [recentShipments, setRecentShipments] = useState([]);
  const [dailySeries, setDailySeries] = useState([]);
  const [courierPerf, setCourierPerf] = useState([]);

  const [dateRange, setDateRange] = useState('last_30_days');
  const [chartRange, setChartRange] = useState('this_month');
  const [courierRange, setCourierRange] = useState('this_month');
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [customDates, setCustomDates] = useState({ startDate: '', endDate: '' });
  const [openMenuIdx, setOpenMenuIdx] = useState(null);

  // Quick tracking lookup modal
  const [showTrackingModal, setShowTrackingModal] = useState(false);
  const [trackInput, setTrackInput] = useState('');
  const [trackResults, setTrackResults] = useState(null);
  const [trackSearching, setTrackSearching] = useState(false);

  const fetchAllDashboardData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const statsParams =
        dateRange === 'custom' && customDates.startDate && customDates.endDate
          ? { dateRange: 'custom', startDate: customDates.startDate, endDate: customDates.endDate }
          : { dateRange };

      const [statsRes, ordersRes, shipmentsRes, reportRes, courierRes] = await Promise.all([
        shipmentService.getDashboardStats(statsParams),
        shipmentService.getOrders({ limit: 5, page: 1 }),
        shipmentService.getShipments({ limit: 6, page: 1 }),
        portalService.getShipmentReport({ range: chartRange }),
        portalService.getCourierPerformance({ range: courierRange }),
      ]);

      if (statsRes.error) {
        toast.error(statsRes.error.message || 'Failed to load dashboard stats');
      } else {
        setStats(statsRes.data?.data || null);
      }

      if (!ordersRes.error) {
        setRecentOrders(ordersRes.data?.data?.orders || []);
      }
      if (!shipmentsRes.error) {
        setRecentShipments(shipmentsRes.data?.data?.shipments || []);
      }
      if (!reportRes.error) {
        setDailySeries(reportRes.data?.data?.daily || []);
      }
      if (!courierRes.error) {
        setCourierPerf(courierRes.data?.data?.performance || []);
      }
    } catch (err) {
      console.error('Dashboard load error:', err);
      toast.error('Failed to load dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dateRange, customDates.startDate, customDates.endDate, chartRange, courierRange]);

  useEffect(() => {
    if (dateRange === 'custom' && (!customDates.startDate || !customDates.endDate)) {
      return;
    }
    fetchAllDashboardData(false);
  }, [fetchAllDashboardData, dateRange, customDates.startDate, customDates.endDate]);

  // Close KPI 3-dot menu on outside click
  useEffect(() => {
    const handler = () => setOpenMenuIdx(null);
    if (openMenuIdx !== null) {
      window.addEventListener('click', handler);
      return () => window.removeEventListener('click', handler);
    }
  }, [openMenuIdx]);

  const handleTrackingSearch = async (e) => {
    e.preventDefault();
    if (!trackInput.trim()) return;
    setTrackSearching(true);
    try {
      const { data } = await portalService.search(trackInput.trim());
      setTrackResults(data?.data || { orders: [], shipments: [] });
    } finally {
      setTrackSearching(false);
    }
  };

  const formatCurrency = (v) => `₹${parseFloat(v || 0).toLocaleString('en-IN')}`;
  const formatCompact = (n) => {
    const num = Number(n || 0);
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return String(num);
  };

  // Build KPI sparkline arrays from daily series (or gentle proportional curve if empty)
  const buildSparkline = (baseVal, key) => {
    if (dailySeries.length >= 3) {
      return dailySeries.slice(-10).map((d, i) => ({
        idx: i,
        val: Number(d[key] ?? d.shipments ?? 0),
      }));
    }
    const v = Math.max(1, Number(baseVal || 0));
    const weights = [0.45, 0.52, 0.49, 0.63, 0.6, 0.75, 0.72, 0.88, 0.94, 1];
    return weights.map((w, i) => ({ idx: i, val: Math.round(v * w) }));
  };

  const shipmentsStats = stats?.shipments || {};
  const ordersStats = stats?.orders || {};
  const operationalStats = stats?.operational || {};
  const financialStats = stats?.financial || {};

  const totalOrdersCount = ordersStats.total ?? shipmentsStats.total ?? 0;
  const shippedCount = (shipmentsStats.in_transit || 0) + (shipmentsStats.out_for_delivery || 0) + (shipmentsStats.delivered || 0) || (shipmentsStats.total || 0);
  const deliveredCount = shipmentsStats.delivered || 0;
  const pendingCount = (shipmentsStats.pending || 0) + (ordersStats.awaiting_shipment || 0);
  const failedCount = shipmentsStats.delivery_failed || 0;
  const successRate = Number(operationalStats.delivery_success_rate || 0);

  const kpiCards = [
    {
      label: 'Total Orders',
      value: totalOrdersCount,
      sub: `${shipmentsStats.total || 0} shipments`,
      trendPositive: true,
      icon: ShoppingBag,
      iconBg: 'bg-zinc-100',
      iconColor: 'text-zinc-800',
      stroke: '#3f3f46',
      gradId: 'kpi-total',
      sparkData: buildSparkline(totalOrdersCount, 'shipments'),
      route: '/orders',
    },
    {
      label: 'Shipped Orders',
      value: shippedCount,
      sub: `${shipmentsStats.in_transit || 0} in transit`,
      trendPositive: true,
      icon: Truck,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-700',
      stroke: '#52525b',
      gradId: 'kpi-shipped',
      sparkData: buildSparkline(shippedCount, 'shipments'),
      route: '/shipments?status=in_transit',
    },
    {
      label: 'Delivered',
      value: deliveredCount,
      sub: `${successRate.toFixed(1)}% rate`,
      trendPositive: true,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-600',
      stroke: '#10b981',
      gradId: 'kpi-delivered',
      sparkData: buildSparkline(deliveredCount, 'delivered'),
      route: '/shipments?status=delivered',
    },
    {
      label: 'Pending Dispatch',
      value: pendingCount,
      sub: `${ordersStats.awaiting_shipment || 0} awaiting`,
      trendPositive: false,
      icon: Clock,
      iconBg: 'bg-amber-50',
      iconColor: 'text-amber-600',
      stroke: '#f59e0b',
      gradId: 'kpi-pending',
      sparkData: buildSparkline(pendingCount, 'shipments'),
      route: '/warehouse',
    },
    {
      label: 'Delivery Failed',
      value: failedCount,
      sub: `${operationalStats.delayed_shipments || 0} delayed`,
      trendPositive: false,
      icon: AlertTriangle,
      iconBg: 'bg-rose-50',
      iconColor: 'text-rose-600',
      stroke: '#ef4444',
      gradId: 'kpi-failed',
      sparkData: buildSparkline(failedCount, 'shipments'),
      route: '/returns',
    },
  ];

  // Shipment Overview Chart Data
  const overviewChartData = dailySeries.map((d) => ({
    label: new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    shipped: Number(d.shipments || 0),
    delivered: Number(d.delivered || 0),
  }));

  // Courier Performance Chart Data
  const rawCouriers =
    courierPerf.length > 0
      ? courierPerf
      : (stats?.courier_performance || []).map((c) => ({
          courier: c.courier_name || 'Manual',
          total_shipments: Number(c.total_shipments || 0),
          delivered: Number(c.delivered || 0),
          success_rate:
            c.total_shipments > 0
              ? ((Number(c.delivered || 0) / Number(c.total_shipments)) * 100).toFixed(1)
              : 0,
        }));

  const courierChartData = rawCouriers.slice(0, 5).map((c) => ({
    name: c.courier || c.courier_name || 'Manual',
    rate: Number(parseFloat(c.success_rate ?? 0).toFixed(1)),
    total: Number(c.total_shipments || 0),
    delivered: Number(c.delivered || 0),
  }));

  // Shipment Status Distribution Donut Data
  const statusItems = [
    { name: 'Delivered', value: Number(shipmentsStats.delivered || 0) },
    { name: 'In Transit', value: Number(shipmentsStats.in_transit || 0) },
    { name: 'Out for Delivery', value: Number(shipmentsStats.out_for_delivery || 0) },
    { name: 'Pending', value: Number(shipmentsStats.pending || 0) },
    { name: 'Failed', value: Number(shipmentsStats.delivery_failed || 0) },
    { name: 'RTO', value: Number(shipmentsStats.rto || shipmentsStats.rto_initiated || 0) },
  ];
  const totalDistCount = statusItems.reduce((acc, s) => acc + s.value, 0);
  const nonZeroStatus = statusItems.filter((s) => s.value > 0);
  const donutData = nonZeroStatus.length > 0 ? nonZeroStatus : [{ name: 'No Data', value: 1 }];

  // Live Activity Feed items from recent shipments
  const activityFeed = recentShipments.slice(0, 5).map((s) => {
    const st = (s.status || '').toLowerCase();
    let Icon = Truck;
    let iconBg = 'bg-zinc-100 text-zinc-700';
    if (st === 'delivered') {
      Icon = CheckCircle2;
      iconBg = 'bg-emerald-50 text-emerald-600';
    } else if (st === 'pending' || st === 'processing') {
      Icon = Package;
      iconBg = 'bg-amber-50 text-amber-600';
    } else if (st.includes('fail') || st === 'cancelled') {
      Icon = AlertTriangle;
      iconBg = 'bg-rose-50 text-rose-600';
    } else if (st.includes('rto') || st === 'returned') {
      Icon = RotateCcw;
      iconBg = 'bg-orange-50 text-orange-600';
    }

    const diffMins = Math.max(
      1,
      Math.floor((Date.now() - new Date(s.updated_at || s.created_at || Date.now()).getTime()) / 60000)
    );
    const timeAgo =
      diffMins < 60
        ? `${diffMins} min ago`
        : diffMins < 1440
        ? `${Math.floor(diffMins / 60)}h ago`
        : `${Math.floor(diffMins / 1440)}d ago`;

    return {
      id: s.id,
      title: `Shipment #${s.shipment_id} ${st.replace(/_/g, ' ') || 'updated'}`,
      meta: `${timeAgo}${s.city ? ` • ${s.city}` : ''}`,
      Icon,
      iconBg,
      to: `/shipments/${s.id}`,
    };
  });

  if (loading) {
    return (
      <DashboardLayout>
        <div className="p-5 sm:p-6 lg:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="h-7 w-72 skeleton rounded-lg" />
              <div className="h-4 w-56 skeleton rounded-lg" />
            </div>
            <div className="h-9 w-80 skeleton rounded-full" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="stat-card h-36 skeleton" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 card h-72 skeleton" />
            <div className="lg:col-span-4 card h-72 skeleton" />
            <div className="lg:col-span-3 card h-72 skeleton" />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 space-y-5 max-w-[1600px] mx-auto">
        {/* ── Page Header & Date Filter Pills ─────────────────────────────────── */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950 tracking-tight">
              Shipment Management Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Track, manage and deliver with excellence
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {RANGE_PILLS.map((pill) => {
              const isActive = dateRange === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    if (pill.id === 'custom') {
                      setDateRange('custom');
                      setShowCustomPicker(true);
                    } else {
                      setShowCustomPicker(false);
                      setDateRange(pill.id);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-zinc-900 text-white shadow-sm'
                      : 'bg-white text-zinc-700 border border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {pill.id === 'custom' && <Calendar className="w-3.5 h-3.5" />}
                  {pill.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => fetchAllDashboardData(true)}
              disabled={refreshing}
              className="p-2 rounded-full bg-white border border-gray-200 hover:bg-gray-50 text-zinc-600 transition-colors"
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Custom Date Range Inline Bar */}
        {showCustomPicker && (
          <div className="card p-4 flex flex-wrap items-end gap-3 animate-slideIn">
            <div>
              <label className="form-label">Start Date</label>
              <input
                type="date"
                value={customDates.startDate}
                onChange={(e) => setCustomDates((d) => ({ ...d, startDate: e.target.value }))}
                className="form-input w-44"
              />
            </div>
            <div>
              <label className="form-label">End Date</label>
              <input
                type="date"
                value={customDates.endDate}
                onChange={(e) => setCustomDates((d) => ({ ...d, endDate: e.target.value }))}
                className="form-input w-44"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!customDates.startDate || !customDates.endDate) {
                  toast.error('Please select both start and end dates');
                  return;
                }
                fetchAllDashboardData(true);
              }}
              className="btn btn-primary btn-sm"
            >
              Apply Range
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCustomPicker(false);
                setDateRange('last_30_days');
              }}
              className="btn btn-secondary btn-sm"
            >
              Cancel
            </button>
          </div>
        )}

        {/* ── Row 1: 5 KPI Sparkline Cards ────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {kpiCards.map((kpi, idx) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className="stat-card relative flex flex-col justify-between pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full ${kpi.iconBg} flex items-center justify-center flex-shrink-0`}>
                      <Icon className={`w-[18px] h-[18px] ${kpi.iconColor}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-gray-500 truncate">{kpi.label}</p>
                      <div className="flex items-baseline gap-2 mt-0.5 flex-wrap">
                        <span className="stat-card-value">{Number(kpi.value).toLocaleString('en-IN')}</span>
                        <span
                          className={`text-[11px] font-medium ${
                            kpi.trendPositive ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {kpi.sub}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 3-dot Menu */}
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setOpenMenuIdx(openMenuIdx === idx ? null : idx)}
                      className="p-1 rounded-lg text-gray-400 hover:text-zinc-700 hover:bg-gray-100 transition-colors"
                      aria-label={`${kpi.label} options`}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    {openMenuIdx === idx && (
                      <div className="absolute right-0 mt-1 w-36 bg-white rounded-xl shadow-lg border border-gray-200 py-1 z-20 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuIdx(null);
                            navigate(kpi.route);
                          }}
                          className="w-full px-3 py-1.5 text-left text-zinc-700 hover:bg-gray-50"
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuIdx(null);
                            fetchAllDashboardData(true);
                          }}
                          className="w-full px-3 py-1.5 text-left text-zinc-700 hover:bg-gray-50"
                        >
                          Refresh Data
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sparkline */}
                <div className="h-10 mt-2 -mx-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={kpi.sparkData} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                      <defs>
                        <linearGradient id={kpi.gradId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={kpi.stroke} stopOpacity={0.18} />
                          <stop offset="95%" stopColor={kpi.stroke} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="val"
                        stroke={kpi.stroke}
                        strokeWidth={1.75}
                        fill={`url(#${kpi.gradId})`}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Row 2: Shipment Overview + Courier Performance + Live Activity Feed ─ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Shipment Overview Chart */}
          <div className="lg:col-span-5 card p-5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-zinc-700" />
                <h2 className="text-sm font-semibold text-zinc-900">Shipment Overview</h2>
              </div>
              <select
                value={chartRange}
                onChange={(e) => setChartRange(e.target.value)}
                className="form-select !w-auto !py-1 !px-3 !pr-7 !text-xs !rounded-lg"
                aria-label="Shipment overview range"
              >
                <option value="this_month">This Month</option>
                <option value="last_30_days">Last 30 Days</option>
                <option value="last_7_days">Last 7 Days</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-4 text-xs text-gray-500 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zinc-900" /> Delivered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zinc-400" /> Shipped
              </span>
            </div>

            <div className="h-[220px] w-full">
              {overviewChartData.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-gray-400 text-xs">
                  <BarChart2 className="w-8 h-8 mb-2 opacity-40" />
                  No shipment volume data for this period
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overviewChartData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="ovShipped" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#9ca3af" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#9ca3af" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="ovDelivered" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#18181b" stopOpacity={0.14} />
                        <stop offset="95%" stopColor="#18181b" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f1f4" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#6b7280' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#6b7280' }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        borderRadius: '12px',
                        border: '1px solid #e5e7eb',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="shipped"
                      name="Shipped"
                      stroke="#9ca3af"
                      strokeWidth={2}
                      fill="url(#ovShipped)"
                      dot={{ r: 2.5, fill: '#9ca3af' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="delivered"
                      name="Delivered"
                      stroke="#18181b"
                      strokeWidth={2.2}
                      fill="url(#ovDelivered)"
                      dot={{ r: 3, fill: '#18181b' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Courier Performance Bar Chart */}
          <div className="lg:col-span-4 card p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-zinc-700" />
                <h2 className="text-sm font-semibold text-zinc-900">Courier Performance</h2>
              </div>
              <select
                value={courierRange}
                onChange={(e) => setCourierRange(e.target.value)}
                className="form-select !w-auto !py-1 !px-3 !pr-7 !text-xs !rounded-lg"
                aria-label="Courier performance range"
              >
                <option value="this_month">This Month</option>
                <option value="last_30_days">Last 30 Days</option>
                <option value="last_7_days">Last 7 Days</option>
              </select>
            </div>

            <div className="h-[240px] w-full">
              {courierChartData.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-gray-400 text-xs">
                  <Truck className="w-8 h-8 mb-2 opacity-40" />
                  No courier performance records yet
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={courierChartData}
                    margin={{ top: 22, right: 6, left: 6, bottom: 0 }}
                    barCategoryGap="22%"
                  >
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#6b7280' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis hide domain={[0, 108]} />
                    <Tooltip
                      formatter={(val) => [`${val}%`, 'Success Rate']}
                      contentStyle={{
                        backgroundColor: '#fff',
                        borderRadius: '12px',
                        border: '1px solid #e5e7eb',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="rate" radius={[8, 8, 0, 0]} maxBarSize={44}>
                      {courierChartData.map((_, i) => (
                        <Cell key={i} fill={COURIER_BAR_COLORS[i % COURIER_BAR_COLORS.length]} />
                      ))}
                      <LabelList
                        dataKey="rate"
                        position="top"
                        formatter={(v) => `${v}%`}
                        style={{ fontSize: '11px', fontWeight: 600, fill: '#18181b' }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Live Activity Feed */}
          <div className="lg:col-span-3 card p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-zinc-900">Live Activity Feed</h2>
              <button
                type="button"
                onClick={() => navigate('/shipments')}
                className="text-xs font-medium text-gray-500 hover:text-zinc-900 inline-flex items-center gap-1 transition-colors"
              >
                View All <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {activityFeed.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 text-xs text-gray-400">
                <Clock className="w-7 h-7 mb-2 opacity-40" />
                No recent shipment activity
              </div>
            ) : (
              <div className="space-y-3.5 flex-1">
                {activityFeed.map((item) => {
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.to)}
                      className="w-full flex items-start gap-3 text-left group hover:bg-gray-50 -mx-2 px-2 py-1.5 rounded-xl transition-colors"
                    >
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${item.iconBg}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-zinc-900 group-hover:underline truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5 truncate">{item.meta}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Row 3: Recent Orders + Status Distribution + Quick Actions ───────── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Recent Orders */}
          <div className="lg:col-span-5 card p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-zinc-700" />
                <h2 className="text-sm font-semibold text-zinc-900">Recent Orders</h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/orders')}
                className="text-xs font-medium text-gray-500 hover:text-zinc-900 inline-flex items-center gap-1 transition-colors"
              >
                View All <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {recentOrders.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 text-xs text-gray-400">
                <Package className="w-7 h-7 mb-2 opacity-40" />
                No recent orders found
              </div>
            ) : (
              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-gray-100 text-gray-400 font-medium">
                      <th className="py-2 pr-3 font-medium">Order ID</th>
                      <th className="py-2 px-2 font-medium">Customer</th>
                      <th className="py-2 px-2 font-medium">Amount</th>
                      <th className="py-2 px-2 font-medium">Status</th>
                      <th className="py-2 pl-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {recentOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-2.5 pr-3 font-semibold text-zinc-900 whitespace-nowrap">
                          {o.order_id}
                        </td>
                        <td className="py-2.5 px-2 text-zinc-700 truncate max-w-[120px]">
                          {o.full_name}
                        </td>
                        <td className="py-2.5 px-2 font-medium text-zinc-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(o.total)}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <StatusBadge status={o.shipment_status || o.status} withDot />
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(o.shipment_id ? `/shipments/${o.shipment_id}` : `/orders/${o.id}`)
                            }
                            className="px-3 py-1 rounded-lg border border-gray-200 bg-white hover:bg-zinc-900 hover:text-white hover:border-zinc-900 text-zinc-700 text-[11px] font-medium transition-colors"
                          >
                            Track
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Shipment Status Distribution */}
          <div className="lg:col-span-4 card p-5 flex flex-col">
            <div className="flex items-center gap-2 mb-3">
              <BarChart2 className="w-4 h-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">Shipment Status Distribution</h2>
            </div>

            <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-44 h-44 flex-shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={74}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {donutData.map((_, i) => (
                        <Cell
                          key={i}
                          fill={nonZeroStatus.length > 0 ? DONUT_COLORS[i % DONUT_COLORS.length] : '#e5e7eb'}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        borderRadius: '10px',
                        border: '1px solid #e5e7eb',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-lg font-bold text-zinc-950 tabular-nums">
                    {formatCompact(totalDistCount)}
                  </span>
                  <span className="text-[11px] text-gray-400">Total</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2 text-xs">
                {statusItems.map((item, i) => {
                  const pct =
                    totalDistCount > 0 ? ((item.value / totalDistCount) * 100).toFixed(1) : '0.0';
                  return (
                    <div key={item.name} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-zinc-700 truncate">
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ backgroundColor: DONUT_COLORS[i % DONUT_COLORS.length] }}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-semibold text-zinc-900 tabular-nums">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="lg:col-span-3 card p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-zinc-900">Quick Actions</h2>
              <button
                type="button"
                onClick={() => navigate('/shipments')}
                className="text-xs font-medium text-gray-500 hover:text-zinc-900 inline-flex items-center gap-1 transition-colors"
              >
                View All <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 flex-1">
              <button
                type="button"
                onClick={() => navigate('/shipments/create')}
                className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-[#f7f8fa] hover:bg-white border border-gray-200/80 hover:border-zinc-900 transition-all text-center group"
              >
                <Truck className="w-5 h-5 text-zinc-700 group-hover:scale-105 transition-transform" />
                <span className="text-xs font-medium text-zinc-800">Book Shipment</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/shipments')}
                className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-[#f7f8fa] hover:bg-white border border-gray-200/80 hover:border-zinc-900 transition-all text-center group"
              >
                <Package className="w-5 h-5 text-zinc-700 group-hover:scale-105 transition-transform" />
                <span className="text-xs font-medium text-zinc-800">Manage Shipments</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackInput('');
                  setTrackResults(null);
                  setShowTrackingModal(true);
                }}
                className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-[#f7f8fa] hover:bg-white border border-gray-200/80 hover:border-zinc-900 transition-all text-center group"
              >
                <Search className="w-5 h-5 text-zinc-700 group-hover:scale-105 transition-transform" />
                <span className="text-xs font-medium text-zinc-800">Check Tracking</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/dispatch')}
                className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-[#f7f8fa] hover:bg-white border border-gray-200/80 hover:border-zinc-900 transition-all text-center group"
              >
                <FileText className="w-5 h-5 text-zinc-700 group-hover:scale-105 transition-transform" />
                <span className="text-xs font-medium text-zinc-800">Generate Manifest</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Financial & Operational Summary Strip (preserves all original metrics) ─ */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-gray-500">COD Collected</p>
              <p className="text-base font-bold text-emerald-600 tabular-nums mt-0.5">
                {formatCurrency(financialStats.cod_collected)}
              </p>
            </div>
            <IndianRupee className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="card px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-gray-500">COD Pending</p>
              <p className="text-base font-bold text-amber-600 tabular-nums mt-0.5">
                {formatCurrency(financialStats.cod_pending)}
              </p>
            </div>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="card px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-gray-500">Shipping Costs</p>
              <p className="text-base font-bold text-zinc-900 tabular-nums mt-0.5">
                {formatCurrency(financialStats.total_shipping_cost)}
              </p>
            </div>
            <Truck className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="card px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-gray-500">Avg. Delivery Time</p>
              <p className="text-base font-bold text-zinc-900 tabular-nums mt-0.5">
                {(operationalStats.avg_delivery_days || 0).toFixed(1)} days
              </p>
            </div>
            <Timer className="w-4 h-4 text-zinc-400" />
          </div>
        </div>
      </div>

      {/* ── Quick Tracking Modal ─────────────────────────────────────────────── */}
      {showTrackingModal && (
        <div className="modal">
          <div className="modal-backdrop" onClick={() => setShowTrackingModal(false)} />
          <div className="modal-content max-w-lg m-4">
            <div className="card-header flex items-center justify-between">
              <h3 className="font-semibold text-sm">Check Shipment / Order Tracking</h3>
              <button
                type="button"
                onClick={() => setShowTrackingModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-zinc-700 hover:bg-gray-100"
                aria-label="Close tracking modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="card-body">
              <form onSubmit={handleTrackingSearch} className="flex gap-2 mb-4">
                <input
                  type="text"
                  autoFocus
                  value={trackInput}
                  onChange={(e) => setTrackInput(e.target.value)}
                  placeholder="Enter Order ID, Shipment ID, or AWB..."
                  className="form-input flex-1"
                />
                <button type="submit" disabled={trackSearching} className="btn btn-primary">
                  {trackSearching ? 'Searching...' : 'Search'}
                </button>
              </form>

              {trackResults && (
                <div className="space-y-3 max-h-64 overflow-y-auto">
                  {trackResults.shipments?.length === 0 && trackResults.orders?.length === 0 ? (
                    <p className="text-center text-sm text-gray-500 py-6">
                      No matching orders or shipments found.
                    </p>
                  ) : (
                    <>
                      {trackResults.shipments?.map((s) => (
                        <button
                          key={`ts-${s.id}`}
                          type="button"
                          onClick={() => {
                            setShowTrackingModal(false);
                            navigate(`/shipments/${s.id}`);
                          }}
                          className="w-full p-3 rounded-xl border border-gray-200 hover:border-zinc-900 flex items-center justify-between text-left transition-colors"
                        >
                          <div>
                            <p className="font-mono text-sm font-semibold text-zinc-900">{s.shipment_id}</p>
                            <p className="text-xs text-gray-500">
                              Order {s.order_id} • AWB: {s.tracking_number || 'Pending'}
                            </p>
                          </div>
                          <StatusBadge status={s.status} withDot />
                        </button>
                      ))}
                      {trackResults.orders?.map((o) => (
                        <button
                          key={`to-${o.id}`}
                          type="button"
                          onClick={() => {
                            setShowTrackingModal(false);
                            navigate(`/orders/${o.id}`);
                          }}
                          className="w-full p-3 rounded-xl border border-gray-200 hover:border-zinc-900 flex items-center justify-between text-left transition-colors"
                        >
                          <div>
                            <p className="text-sm font-semibold text-zinc-900">{o.order_id}</p>
                            <p className="text-xs text-gray-500">{o.full_name} • {o.mobile}</p>
                          </div>
                          <StatusBadge status={o.status} withDot />
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};

export default DashboardPage;

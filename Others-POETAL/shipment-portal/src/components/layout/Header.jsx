import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Bell,
  Menu,
  X,
  Package,
  Truck,
  ChevronDown,
  Settings,
  LogOut,
  LayoutDashboard,
  CheckCheck,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { portalService } from '../../services/portal.service';
import { shipmentService } from '../../services/shipment.service';

const Header = ({ sidebarOpen, toggleSidebar }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState(null);
  const [showResults, setShowResults] = useState(false);
  const [searching, setSearching] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const searchRef = useRef(null);
  const inputRef = useRef(null);
  const mobileInputRef = useRef(null);

  // Notifications popover state
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef(null);

  // User dropdown state
  const [showUserMenu, setShowUserMenu] = useState(false);
  const userMenuRef = useRef(null);

  // Online status
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Ctrl+K / Cmd+K shortcut to focus search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setMobileSearchOpen(true);
          setTimeout(() => mobileInputRef.current?.focus(), 60);
        } else {
          inputRef.current?.focus();
        }
      } else if (e.key === 'Escape') {
        setShowResults(false);
        setShowNotifications(false);
        setShowUserMenu(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Load recent operational notifications
  useEffect(() => {
    let active = true;
    const loadAlerts = async () => {
      setNotifLoading(true);
      try {
        const [shipRes, ordRes] = await Promise.all([
          shipmentService.getShipments({ limit: 5 }),
          shipmentService.getOrders({ limit: 5 }),
        ]);
        if (!active) return;

        const items = [];
        (shipRes.data?.data?.shipments || []).forEach((s) => {
          items.push({
            id: `s-${s.id}`,
            title: `Shipment ${s.shipment_id} • ${String(s.status || '').replace(/_/g, ' ')}`,
            subtitle: `${s.customer_name || 'Customer'}${s.courier_name ? ` • ${s.courier_name}` : ''}`,
            time: s.updated_at || s.created_at,
            to: `/shipments/${s.id}`,
            type: 'shipment',
          });
        });
        (ordRes.data?.data?.orders || [])
          .filter((o) => !o.shipment_number && o.status !== 'cancelled')
          .slice(0, 4)
          .forEach((o) => {
            items.push({
              id: `o-${o.id}`,
              title: `Order ${o.order_id} awaiting shipment`,
              subtitle: `${o.full_name || 'Customer'} • ₹${parseFloat(o.total || 0).toLocaleString('en-IN')}`,
              time: o.created_at,
              to: `/orders/${o.id}`,
              type: 'order',
            });
          });

        items.sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));
        const sliced = items.slice(0, 8);
        setNotifications(sliced);
        setUnreadCount(sliced.length);
      } catch {
        // Ignore silent notification fetch failures
      } finally {
        if (active) setNotifLoading(false);
      }
    };
    loadAlerts();
    return () => {
      active = false;
    };
  }, []);

  // Debounced search
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const { data } = await portalService.search(searchQuery.trim());
      setResults(data?.data || { orders: [], shipments: [] });
      setShowResults(true);
      setSearching(false);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close popovers on outside click
  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowResults(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const goTo = (path) => {
    setShowResults(false);
    setMobileSearchOpen(false);
    setSearchQuery('');
    navigate(path);
  };

  const formatTimeAgo = (d) => {
    if (!d) return '';
    const diffMins = Math.max(1, Math.floor((Date.now() - new Date(d).getTime()) / 60000));
    if (diffMins < 60) return `${diffMins}m ago`;
    const hours = Math.floor(diffMins / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const renderSearchDropdown = () => {
    if (!showResults || !results) return null;
    const orders = results.orders || [];
    const shipments = results.shipments || [];

    return (
      <div className="absolute top-full left-0 mt-2 w-full bg-white rounded-2xl shadow-xl border border-gray-200 z-50 max-h-96 overflow-y-auto animate-slideIn">
        {orders.length === 0 && shipments.length === 0 ? (
          <p className="text-gray-500 text-center py-8 text-sm">
            No orders or shipments found for "{searchQuery}"
          </p>
        ) : (
          <div className="py-2">
            {orders.length > 0 && (
              <div className="px-3 py-2">
                <p className="px-2 text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Package className="w-3 h-3" /> Orders
                </p>
                {orders.map((o) => (
                  <button
                    key={`o-${o.id}`}
                    type="button"
                    onClick={() => goTo(`/orders/${o.id}`)}
                    className="w-full flex items-center justify-between px-2.5 py-2 hover:bg-gray-50 rounded-xl text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-zinc-900 truncate">{o.order_id}</p>
                      <p className="text-xs text-gray-500 truncate">{o.full_name} • {o.mobile}</p>
                    </div>
                    <span className="text-sm font-semibold text-zinc-900 ml-3 tabular-nums">
                      ₹{parseFloat(o.total || 0).toLocaleString('en-IN')}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {shipments.length > 0 && (
              <div className="px-3 py-2 border-t border-gray-100">
                <p className="px-2 text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Truck className="w-3 h-3" /> Shipments
                </p>
                {shipments.map((s) => (
                  <button
                    key={`s-${s.id}`}
                    type="button"
                    onClick={() => goTo(`/shipments/${s.id}`)}
                    className="w-full flex items-center justify-between px-2.5 py-2 hover:bg-gray-50 rounded-xl text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm font-mono text-zinc-900 truncate">{s.shipment_id}</p>
                      <p className="text-xs text-gray-500 truncate">
                        {s.order_id} • {s.full_name || s.customer_name}
                      </p>
                    </div>
                    {s.tracking_number && (
                      <span className="text-xs text-gray-500 font-mono ml-3 bg-gray-100 px-2 py-0.5 rounded-md">
                        {s.tracking_number}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-[#e8eaee] h-16 no-print">
      <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Left Section: Mobile Toggle + Search */}
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <button
            type="button"
            onClick={toggleSidebar}
            className="lg:hidden p-2 hover:bg-gray-100 rounded-xl transition-colors text-zinc-700"
            aria-label="Toggle sidebar"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Desktop Search Bar matching reference */}
          <form
            onSubmit={(e) => e.preventDefault()}
            className="flex-1 max-w-md hidden md:block relative"
            ref={searchRef}
          >
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => results && setShowResults(true)}
                placeholder="Search orders, shipments, tracking..."
                className="w-full bg-[#f4f5f7] hover:bg-[#eff1f4] focus:bg-white text-sm text-zinc-900 placeholder:text-gray-400 pl-10 pr-24 py-2 rounded-xl border border-gray-200/80 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 transition-all"
              />
              <div className="absolute right-2.5 flex items-center gap-1.5">
                {searching && <Loader2 className="w-3.5 h-3.5 text-gray-400 animate-spin" />}
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setResults(null);
                      setShowResults(false);
                    }}
                    className="p-1 text-gray-400 hover:text-zinc-700 rounded"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="text-[11px] font-medium text-gray-400 bg-white border border-gray-200 rounded-md px-1.5 py-0.5 select-none">
                    Ctrl + K
                  </kbd>
                )}
              </div>
            </div>
            {renderSearchDropdown()}
          </form>
        </div>

        {/* Right Section */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Mobile Search Toggle */}
          <button
            type="button"
            onClick={() => {
              setMobileSearchOpen((v) => !v);
              setTimeout(() => mobileInputRef.current?.focus(), 60);
            }}
            className="md:hidden p-2 hover:bg-gray-100 rounded-xl transition-colors text-zinc-700"
            aria-label="Search"
          >
            <Search className="w-5 h-5" />
          </button>

          {/* Notifications Bell + Popover */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setShowNotifications((v) => !v)}
              className="relative p-2 hover:bg-gray-100 rounded-xl transition-colors text-zinc-700"
              aria-label="Notifications"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-gray-200 z-50 overflow-hidden animate-slideIn">
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-zinc-900">Notifications</h4>
                    <p className="text-[11px] text-gray-500">Recent shipment &amp; order updates</p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setUnreadCount(0)}
                      className="text-xs font-medium text-zinc-600 hover:text-zinc-900 inline-flex items-center gap-1"
                    >
                      <CheckCheck className="w-3.5 h-3.5" /> Mark read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                  {notifLoading ? (
                    <div className="py-8 text-center text-xs text-gray-500">Loading updates...</div>
                  ) : notifications.length === 0 ? (
                    <div className="py-8 text-center text-xs text-gray-500">No recent updates</div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setShowNotifications(false);
                          navigate(n.to);
                        }}
                        className="w-full px-4 py-3 hover:bg-gray-50 text-left flex items-start gap-3 transition-colors"
                      >
                        <div className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                          {n.type === 'order' ? (
                            <Package className="w-4 h-4 text-zinc-700" />
                          ) : (
                            <Truck className="w-4 h-4 text-zinc-700" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 truncate capitalize">{n.title}</p>
                          <p className="text-[11px] text-gray-500 truncate mt-0.5">{n.subtitle}</p>
                        </div>
                        <span className="text-[11px] text-gray-400 whitespace-nowrap">
                          {formatTimeAgo(n.time)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
                <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      navigate('/shipments');
                    }}
                    className="text-xs font-medium text-zinc-700 hover:text-zinc-950"
                  >
                    View all shipments →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Online Status Pill (matching reference) */}
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200 text-xs font-medium text-zinc-700 shadow-sm">
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </div>

          {/* User Profile Dropdown */}
          <div className="relative pl-2 sm:pl-3 border-l border-gray-200" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setShowUserMenu((v) => !v)}
              className="flex items-center gap-2.5 py-1 px-1.5 rounded-xl hover:bg-gray-50 transition-colors text-left"
              aria-label="User menu"
            >
              <div className="w-9 h-9 rounded-full bg-zinc-900 text-white flex items-center justify-center flex-shrink-0 text-sm font-semibold">
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-sm font-semibold text-zinc-900 max-w-[130px] truncate">
                  {user?.name || 'User'}
                </p>
                <p className="text-[11px] text-gray-500 capitalize">
                  {user?.role?.replace(/_/g, ' ') || 'Staff'}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400 hidden sm:block" />
            </button>

            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-gray-200 z-50 py-1.5 animate-slideIn">
                <div className="px-4 py-2.5 border-b border-gray-100">
                  <p className="text-sm font-semibold text-zinc-900 truncate">{user?.name || 'User'}</p>
                  <p className="text-xs text-gray-500 truncate">{user?.email || ''}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    navigate('/dashboard');
                  }}
                  className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 hover:bg-gray-50 flex items-center gap-2.5"
                >
                  <LayoutDashboard className="w-4 h-4 text-gray-400" /> Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    navigate('/settings');
                  }}
                  className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 hover:bg-gray-50 flex items-center gap-2.5"
                >
                  <Settings className="w-4 h-4 text-gray-400" /> Profile &amp; Settings
                </button>
                <div className="my-1 border-t border-gray-100" />
                <button
                  type="button"
                  onClick={logout}
                  className="w-full px-4 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2.5"
                >
                  <LogOut className="w-4 h-4" /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Search Bar Overlay */}
      {mobileSearchOpen && (
        <div className="md:hidden px-4 py-3 bg-white border-b border-gray-200 shadow-lg relative" ref={searchRef}>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
            <input
              ref={mobileInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order ID, AWB, customer..."
              className="form-input pl-9 pr-9"
            />
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen(false);
                setShowResults(false);
              }}
              className="absolute right-2.5 p-1 text-gray-400 hover:text-zinc-700"
              aria-label="Close search"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderSearchDropdown()}
        </div>
      )}
    </header>
  );
};

export default Header;

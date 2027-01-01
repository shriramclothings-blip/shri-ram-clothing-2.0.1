import React, { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  ShoppingCart,
  LayoutDashboard,
  Receipt,
  ClipboardList,
  Shirt,
  Boxes,
  Users,
  RotateCcw,
  CreditCard,
  Wallet,
  Clock,
  BarChart3,
  UserCheck,
  Monitor,
  RefreshCw,
  Settings,
  LogOut,
  Menu,
  Search,
  Barcode,
  Bell,
  WifiOff,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Maximize2,
  Minimize2,
  MessageCircle,
  Printer,
  Keyboard,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  api,
  initApiFromVault,
  getApiBaseUrl,
  setAuthToken,
  setUnauthorizedHandler,
  setDeviceBlockedHandler,
  setCredentialHealHandler,
} from './services/api';
import { vault } from './services/vault';
import { ensureDeviceRegistered, rebindDeviceCredential, sendDeviceHeartbeat } from './services/deviceManager';
import {
  cacheCatalogSnapshot,
  getCachedCatalogSnapshot,
  getOfflineQueue,
  syncPendingOfflineQueue,
} from './services/syncEngine';
import {
  syncPosPrintersToBackend,
  pollAndAutoPrintShippingJobs,
  flushPendingPrintAcks,
} from './services/shippingPrintAgent';
import SafePageBoundary from './components/SafePageBoundary';
import LoginScreen from './pages/LoginScreen';
import NewSalePage from './pages/NewSalePage';
import ProductManagementView from './pages/ProductManagementView';
import InventoryControlView from './pages/InventoryControlView';
import BarcodeLabelStudio from './pages/BarcodeLabelStudio';
import ShippingLabelsView from './pages/ShippingLabelsView';
import {
  DashboardView,
  OrdersView,
  CustomersView,
  ReturnsView,
} from './pages/DashboardAndCatalogViews';
import {
  PaymentsView,
  CashRegisterView,
  ShiftManagementView,
  SalesReportsView,
  EmployeesView,
  DevicesView,
  SynchronizationView,
  SettingsView,
} from './pages/OperationsAndAdminViews';
import {
  getLastCfdState,
  pushCfdState,
} from './services/cfdBridge';
import SalesDashboardView from './pages/SalesDashboardView';
import WhatsAppPosView from './pages/WhatsAppPosView';

const POS_SHORTCUTS = [
  { group: 'System & Display', items: [
    ['Ctrl + R', 'Refresh Entire App & All Customer Displays'],
    ['F1', 'Open / Close This Shortcuts Guide'],
    ['Ctrl + D', 'Toggle Customer Facing Display Dock'],
    ['Esc', 'Close Active Modal / Overlay'],
  ]},
  { group: 'Navigation', items: [
    ['F5', 'Open New Sale / Billing Screen'],
    ['F6', 'Open Dedicated Sales Dashboard'],
    ['F2', 'Focus Barcode / Product Search'],
    ['F3', 'Focus Customer Search'],
  ]},
  { group: 'Billing & Cart', items: [
    ['F4', 'Hold Current Bill'],
    ['Ctrl + B', 'Resume Held Bills Drawer'],
    ['Ctrl + Shift + C', 'Clear Current Cart'],
    ['F9 / Ctrl + Enter', 'Complete Sale & Generate Bill'],
    ['F10 / Ctrl + P', 'Print Last / Current Invoice'],
  ]},
  { group: 'Payments', items: [
    ['F7 / Alt + 1', 'Select Cash Payment'],
    ['F8 / Alt + 2', 'Open Live UPI QR (YouPI-PG)'],
    ['Alt + 3', 'Select Card Payment'],
    ['Alt + 4', 'Select Bank Transfer'],
    ['Alt + 5', 'Select Split Payment'],
    ['Ctrl + Shift + U', 'Manual UPI "Payment OK" Confirm'],
  ]},
];

const NAV_ITEMS = [
  { id: 'new_sale', label: 'New Sale (F5)', icon: ShoppingCart, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier', 'employee'] },
  { id: 'sales_dashboard', label: 'Sales Dashboard (F6)', icon: TrendingUp, roles: ['all'] },
  { id: 'dashboard', label: 'Business Overview', icon: LayoutDashboard, roles: ['all'] },
  { id: 'transactions', label: 'Transactions', icon: Receipt, roles: ['all'] },
  { id: 'orders', label: 'Orders', icon: ClipboardList, roles: ['all'] },
  { id: 'products', label: 'Products & Upload', icon: Shirt, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager'] },
  { id: 'inventory', label: 'Inventory Control', icon: Boxes, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager', 'auditor'] },
  { id: 'barcode_studio', label: 'Barcode & QR Print', icon: Barcode, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager', 'cashier', 'employee'] },
  { id: 'shipping_labels', label: 'Shipping & Labels', icon: Printer, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager', 'cashier', 'employee'] },
  { id: 'customers', label: 'Customers', icon: Users, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier', 'employee'] },
  { id: 'returns', label: 'Returns & Exchanges', icon: RotateCcw, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier'] },
  { id: 'payments', label: 'Payments', icon: CreditCard, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier', 'auditor'] },
  { id: 'cash_register', label: 'Cash Register', icon: Wallet, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier'] },
  { id: 'shifts', label: 'Shift Management', icon: Clock, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier'] },
  { id: 'reports', label: 'Sales Reports', icon: BarChart3, roles: ['all'] },
  { id: 'employees', label: 'Employees & IDs', icon: UserCheck, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'] },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'cashier', 'employee'] },
  { id: 'devices', label: 'Devices', icon: Monitor, roles: ['super_admin', 'admin', 'business_owner', 'store_admin'] },
  { id: 'sync', label: 'Synchronization', icon: RefreshCw, roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'] },
  { id: 'settings', label: 'Settings', icon: Settings, roles: ['all'] },
];

export default function App() {
  const [booted, setBooted] = useState(false);
  const [auth, setAuth] = useState(null);
  const [appInfo, setAppInfo] = useState(null);
  const [deviceInfo, setDeviceInfo] = useState(null);
  const [deviceBlocked, setDeviceBlocked] = useState(null);
  const [settings, setSettings] = useState({});
  const [theme, setTheme] = useState('light');
  const [activeNav, setActiveNav] = useState('new_sale');
  const [barcodeFocusId, setBarcodeFocusId] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [products, setProducts] = useState([]);
  const [dashboardKpis, setDashboardKpis] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [barcodeTrigger, setBarcodeTrigger] = useState(0);
  const [clockStr, setClockStr] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [toast, setToast] = useState(null);
  const [updateBanner, setUpdateBanner] = useState(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);

  const socketRef = useRef(null);
  const searchInputRef = useRef(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message, id: Date.now() });
    setNotifications((prev) => [{ id: Date.now(), type, message, time: new Date().toLocaleTimeString('en-IN') }, ...prev].slice(0, 25));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply light/dark theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Live clock
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const datePart = now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
      const timePart = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      setClockStr(`${datePart}   ${timePart}`);
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, []);

  // Boot from encrypted vault & auto-register this POS terminal installation
  useEffect(() => {
    (async () => {
      const [{ auth: savedAuth, settings: savedSettings, device: savedDevice }, info] = await Promise.all([
        initApiFromVault(),
        window.posDesktop ? window.posDesktop.getAppInfo() : Promise.resolve({ version: '1.0.4', fingerprint: 'BROWSER-DEV' }),
      ]);
      setAppInfo(info);
      setSettings(savedSettings || {});
      if (savedDevice) setDeviceInfo(savedDevice);
      if (savedSettings?.theme) setTheme(savedSettings.theme);
      if (savedAuth?.token && savedAuth?.user) setAuth(savedAuth);

      const registered = await ensureDeviceRegistered(info);
      setDeviceInfo(registered);
      if (['revoked', 'suspended', 'rejected'].includes(registered?.status)) {
        setDeviceBlocked({ code: `DEVICE_${registered.status.toUpperCase()}`, message: `Terminal ${registered.device_code || ''} is ${registered.status} by Administrator.` });
      } else if (registered?.status === 'pending') {
        setDeviceBlocked({ code: 'DEVICE_PENDING_APPROVAL', message: `Terminal ${registered.device_code || ''} is registered and awaiting Administrator approval in Website Admin -> Registered Devices.` });
      } else {
        setDeviceBlocked(null);
      }

      const q = await getOfflineQueue();
      setPendingOfflineCount(q.filter((x) => x.status === 'pending' || x.status === 'conflict').length);
      setBooted(true);
    })();
  }, []);

  const handleLogout = useCallback(async () => {
    setAuthToken(null);
    await vault.del('pos_auth');
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setAuth(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => handleLogout);
    setDeviceBlockedHandler((block) => setDeviceBlocked(block));
    setCredentialHealHandler(async () => {
      const healed = await rebindDeviceCredential(appInfo);
      if (healed && ['active', 'approved'].includes(healed.status)) {
        setDeviceInfo(healed);
        setDeviceBlocked(null);
      }
      return healed;
    });
  }, [handleLogout, appInfo]);

  // Listen to Electron auto-updater events & auto-check online on startup
  useEffect(() => {
    if (!window.posDesktop?.onUpdateStatus) return;
    const unsub = window.posDesktop.onUpdateStatus((payload) => {
      if (!payload) return;
      setUpdateBanner(payload);
      if (['available', 'downloading', 'downloaded'].includes(payload.status)) {
        setUpdateBannerDismissed(false);
      }
      if (payload.status === 'downloaded') {
        notify('success', `POS Update v${payload.version} is ready! Click Update App & Restart Now.`);
      }
    });
    if (appInfo?.isPackaged) {
      const t = setTimeout(() => {
        window.posDesktop.checkUpdates({ backendUrl: settings?.backendUrl || getApiBaseUrl() }).catch(() => {});
      }, 3500);
      return () => { unsub && unsub(); clearTimeout(t); };
    }
    return () => { unsub && unsub(); };
  }, [appInfo?.isPackaged, settings?.backendUrl, notify]);

  // Fetch central catalog & KPIs
  const refreshCentralData = useCallback(async () => {
    if (!auth?.token) return;
    try {
      const [catRes, dashRes, setRes] = await Promise.all([
        api.get('/pos/catalog'),
        api.get('/pos/dashboard', { params: { range: 'today' } }),
        api.get('/pos/settings').catch(() => ({ data: null })),
      ]);
      const prods = catRes.data?.products || [];
      setProducts(prods);
      cacheCatalogSnapshot(prods);
      setDashboardKpis({
        ...(dashRes.data?.sales_overview || {}),
        total_products: dashRes.data?.inventory_overview?.total_products ?? prods.length,
      });
      if (setRes.data) {
        setSettings((prev) => {
          const curDev = setRes.data.current_device;
          const fbStore = setRes.data.stores?.[0];
          const fbCounter = setRes.data.counters?.find((c) => c.id === (curDev?.counter_id || prev.active_counter_id));
          return {
            ...prev,
            company: setRes.data.company || prev.company,
            stores: setRes.data.stores || prev.stores || [],
            counters: setRes.data.counters || prev.counters || [],
            current_device: curDev || prev.current_device || null,
            active_store_id: curDev?.store_id || prev.active_store_id || fbStore?.id || null,
            active_store_name: curDev?.store_name || prev.active_store_name || fbStore?.name || null,
            active_counter_id: curDev?.counter_id || prev.active_counter_id || fbCounter?.id || null,
            active_counter_name:
              (curDev?.counter_name ? (curDev.counter_code ? `${curDev.counter_code} — ${curDev.counter_name}` : curDev.counter_name) : null) ||
              prev.active_counter_name ||
              (fbCounter ? `${fbCounter.counter_code} — ${fbCounter.counter_name}` : null),
            active_counter_billing_address:
              curDev?.effective_billing_address ||
              prev.active_counter_billing_address ||
              fbCounter?.billing_address ||
              fbStore?.address ||
              null,
          };
        });
        if (setRes.data.current_device) {
          setDeviceInfo((prev) => ({ ...(prev || {}), ...setRes.data.current_device }));
        }
      }
      setIsOnline(true);
    } catch (err) {
      if (!err.response) {
        setIsOnline(false);
        const snap = await getCachedCatalogSnapshot();
        if (snap?.products?.length) setProducts(snap.products);
      }
    }
    const q = await getOfflineQueue();
    setPendingOfflineCount(q.filter((x) => x.status === 'pending' || x.status === 'conflict').length);
  }, [auth]);

  useEffect(() => {
    if (auth?.token) {
      refreshCentralData();
    }
  }, [auth, refreshCentralData]);

  useEffect(() => {
    if (!auth?.token || !deviceInfo?.device_code) return;
    syncPosPrintersToBackend(deviceInfo.device_code).catch(() => {});
    flushPendingPrintAcks().catch(() => {});
    pollAndAutoPrintShippingJobs({ deviceCode: deviceInfo.device_code, notify }).catch(() => {});
  }, [auth?.token, deviceInfo?.device_code, notify]);

  // Real-time Socket.IO connection for instantaneous stock sync
  useEffect(() => {
    if (!auth?.token) return;
    const baseUrl = getApiBaseUrl();
    const socket = io(baseUrl, {
      auth: { token: auth.token },
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsOnline(true);
    });

    socket.on('stock:updated', (ev) => {
      refreshCentralData();
      if (ev?.source === 'WEBSITE') {
        notify('info', `Online order #${ev.order_id} updated live inventory.`);
      }
    });

    socket.on('order:created', () => {
      refreshCentralData();
    });

    socket.on('pos:sale_completed', () => {
      refreshCentralData();
    });

    socket.on('product:updated', () => {
      refreshCentralData();
    });

    socket.on('device:force_sync', (ev) => {
      if (!ev?.device_code || ev.device_code === deviceInfo?.device_code) {
        refreshCentralData();
        notify('info', 'Central administrator triggered forced synchronization.');
      }
    });

    socket.on('device:update_required', (ev) => {
      if (!ev?.device_id || ev.device_id === deviceInfo?.id) {
        notify('info', `Update v${ev.version} published! Opening online update check...`);
        window.posDesktop?.checkUpdates?.({ backendUrl: settings?.backendUrl || getApiBaseUrl() }).catch(() => {});
      }
    });

    socket.on('pos:release_published', (ev) => {
      if (ev?.version) {
        window.posDesktop?.checkUpdates?.({ backendUrl: settings?.backendUrl || getApiBaseUrl() }).catch(() => {});
      }
    });

    socket.on('shipping:print_job_created', (ev) => {
      if (!ev?.device_code || !deviceInfo?.device_code || ev.device_code === deviceInfo.device_code) {
        pollAndAutoPrintShippingJobs({ deviceCode: deviceInfo?.device_code, notify }).catch(() => {});
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [auth, refreshCentralData, notify, deviceInfo]);

  // Periodic connectivity, telemetry heartbeat & auto-sync check when reconnected
  useEffect(() => {
    if (!auth?.token) return;
    const checkConnection = async () => {
      try {
        await api.get('/health', { timeout: 5000 });
        setIsOnline(true);
        const hb = await sendDeviceHeartbeat(appInfo).catch(() => null);
        if (hb) {
          setDeviceInfo(hb);
          if (['active', 'approved'].includes(hb.status)) setDeviceBlocked(null);
          else setDeviceBlocked({ code: `DEVICE_${hb.status.toUpperCase()}`, message: `Terminal ${hb.device_code || ''} status: ${hb.status}` });
        }
        const devCode = hb?.device_code || deviceInfo?.device_code || null;
        if (devCode) {
          syncPosPrintersToBackend(devCode).catch(() => {});
        }
        flushPendingPrintAcks().catch(() => {});
        pollAndAutoPrintShippingJobs({ deviceCode: devCode, notify }).catch(() => {});
        const q = await getOfflineQueue();
        const pending = q.filter((x) => x.status === 'pending');
        if (pending.length > 0) {
          const res = await syncPendingOfflineQueue(appInfo?.fingerprint);
          if (res.synced > 0) notify('success', `Reconnected! Auto-synced ${res.synced} offline POS sale(s).`);
          if (res.conflicts > 0) notify('error', `${res.conflicts} offline sale(s) had stock conflicts — review in Synchronization.`);
          refreshCentralData();
        }
      } catch {
        setIsOnline(false);
      }
    };

    const onOnline = () => checkConnection();
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const interval = setInterval(checkConnection, 45000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearInterval(interval);
    };
  }, [auth, appInfo, notify, refreshCentralData]);

  const handleGlobalRefresh = useCallback(async () => {
    setIsRefreshingAll(true);
    try {
      await refreshCentralData();
      // Broadcast reload signal to ALL connected Customer Displays (HDMI/USB/Web tabs)
      const prev = (await getLastCfdState().catch(() => null)) || {};
      pushCfdState({ ...prev, forceRefreshAt: Date.now() });
      notify('success', 'Refreshed POS & all connected Customer Displays!');
    } catch {
      notify('error', 'Refresh completed with offline cached data.');
    } finally {
      setTimeout(() => setIsRefreshingAll(false), 500);
    }
  }, [refreshCentralData, notify]);

  // Global App Shortcuts (Ctrl+R full refresh, F1 shortcuts guide, F5/F6 nav, Esc close modal)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleGlobalRefresh();
        return;
      }
      if (e.key === 'F1') {
        e.preventDefault();
        setShowShortcutsModal((o) => !o);
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        setActiveNav('new_sale');
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        setActiveNav('sales_dashboard');
        return;
      }
      if (e.key === 'Escape') {
        setShowShortcutsModal(false);
        setShowNotifPanel(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleGlobalRefresh]);

  if (!booted) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', background: '#131519', color: '#fff' }}>
        <img src="./logo-light.png" alt="Shri Ram Clothings" style={{ height: 48, objectFit: 'contain' }} />
        <div style={{ fontSize: 13, fontWeight: 600, color: '#E4BB71', letterSpacing: '0.08em' }}>
          LOADING SHRI RAM CLOTHINGS POS v{appInfo?.version || '1.0.8'}...
        </div>
      </div>
    );
  }

  if (!auth?.token) {
    return (
      <LoginScreen
        initialBackendUrl={settings?.backendUrl || getApiBaseUrl()}
        appInfo={appInfo}
        onLoginSuccess={async (data) => {
          setAuth(data);
          // Immediately reconcile & self-heal terminal credential against the active DB after login
          const synced = await ensureDeviceRegistered(appInfo, { rebindKey: false }).catch(() => null);
          if (synced) {
            setDeviceInfo(synced);
            if (['active', 'approved'].includes(synced.status)) {
              setDeviceBlocked(null);
            }
          }
        }}
      />
    );
  }

  const userRole = String(auth.user?.role || 'cashier').toLowerCase();
  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes('all') || item.roles.includes(userRole));
  const userInitials = String(auth.user?.name || 'SR')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SR';

  const handleToggleFullscreen = async () => {
    try {
      if (window.posDesktop?.toggleFullscreen) {
        const next = await window.posDesktop.toggleFullscreen();
        setIsFullscreen(Boolean(next));
      } else if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch (_) {}
  };

  return (
    <div className="pos-shell">
      {/* LEFT OBSIDIAN SATIN SIDEBAR */}
      <aside className={`pos-sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div
          style={{
            padding: sidebarCollapsed ? '16px 10px' : '20px 16px 16px',
            borderBottom: '1px solid rgba(255,255,255,0.07)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <img
            src="./logo-light.png"
            alt="Shri Ram Clothings"
            style={{
              height: sidebarCollapsed ? 30 : 40,
              width: sidebarCollapsed ? 36 : 'auto',
              maxWidth: '100%',
              objectFit: 'contain',
            }}
          />
          {!sidebarCollapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  color: '#E4BB71',
                  background: 'rgba(228, 187, 113, 0.12)',
                  border: '1px solid rgba(228, 187, 113, 0.25)',
                  padding: '2px 8px',
                  borderRadius: 999,
                }}
              >
                RETAIL POS · v{appInfo?.version || '1.0.4'}
              </span>
            </div>
          )}
        </div>

        <nav style={{ flex: 1, overflowY: 'auto', padding: '12px 10px', display: 'flex', flexDirection: 'column', gap: 3 }}>
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                title={item.label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                  gap: 11,
                  padding: sidebarCollapsed ? '9px' : '9px 12px',
                  borderRadius: 10,
                  border: active ? '1px solid rgba(255,255,255,0.12)' : '1px solid transparent',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  background: active ? '#262932' : 'transparent',
                  color: active ? '#FFFFFF' : '#9CA3AF',
                  textAlign: 'left',
                  whiteSpace: 'nowrap',
                  transition: 'background-color 0.15s, color 0.15s',
                }}
              >
                <Icon size={16} style={{ flexShrink: 0, color: active ? '#FFFFFF' : '#9CA3AF' }} />
                {!sidebarCollapsed && <span>{item.label}</span>}
                {!sidebarCollapsed && item.id === 'sync' && pendingOfflineCount > 0 && (
                  <span className="badge badge-amber" style={{ marginLeft: 'auto' }}>{pendingOfflineCount}</span>
                )}
                {!sidebarCollapsed && item.id === 'settings' && ['available', 'downloading', 'downloaded'].includes(updateBanner?.status) && (
                  <span
                    className="badge badge-amber"
                    style={{ marginLeft: 'auto', fontSize: 10, padding: '1px 7px' }}
                  >
                    {updateBanner.status === 'downloaded' ? 'Install' : 'Update'}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Cashier Profile & Logout */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', padding: '12px 10px' }}>
          {!sidebarCollapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, padding: '0 4px' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 999,
                  background: '#262932',
                  border: '1px solid rgba(255,255,255,0.14)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#FFFFFF',
                  flexShrink: 0,
                }}
              >
                {userInitials}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#FFFFFF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {auth.user?.name}
                </div>
                <div style={{ fontSize: 11, color: '#9CA3AF', textTransform: 'capitalize' }}>
                  {String(auth.user?.role || '').replace('_', ' ')}
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
              gap: 9,
              padding: '9px 12px',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 10,
              color: '#E5E7EB',
              cursor: 'pointer',
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            <LogOut size={15} />
            {!sidebarCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* RIGHT WORKSPACE */}
      <div className="pos-main">
        {/* TOP HEADER */}
        <header className="pos-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: 8, borderRadius: 10 }}
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title="Toggle Sidebar"
            >
              <Menu size={16} />
            </button>
            <div style={{ position: 'relative', flex: 1, maxWidth: 520 }}>
              <Search size={16} style={{ position: 'absolute', left: 14, top: 12, color: '#6B7280' }} />
              <input
                ref={searchInputRef}
                className="input"
                style={{
                  paddingLeft: 40,
                  paddingRight: 46,
                  height: 40,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  fontSize: 13,
                }}
                placeholder="Search products by name, SKU or barcode..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                type="button"
                onClick={() => {
                  setActiveNav('new_sale');
                  setBarcodeTrigger((n) => n + 1);
                }}
                title="Focus Barcode Input (F2)"
                style={{
                  position: 'absolute',
                  right: 7,
                  top: 6,
                  padding: '5px 7px',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-card)',
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <Barcode size={15} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {(deviceInfo?.counter_name || settings?.active_counter_name || deviceInfo?.store_name || settings?.active_store_name) && (
              <button
                type="button"
                className="badge badge-slate"
                style={{ cursor: 'pointer', padding: '5px 10px' }}
                onClick={() => setActiveNav('settings')}
                title={settings?.active_counter_billing_address || 'Configure Store & Billing Counter Address'}
              >
                {deviceInfo?.store_name || settings?.active_store_name || 'Store'} · {deviceInfo?.counter_name || settings?.active_counter_name || 'Counter'}
              </button>
            )}
            {deviceInfo?.device_code && (
              <span
                className={`badge ${['active', 'approved'].includes(deviceInfo.status) ? 'badge-slate' : 'badge-amber'}`}
                title={`Installation UUID: ${deviceInfo.installation_id || ''}`}
              >
                {deviceInfo.device_code}
              </span>
            )}
            {pendingOfflineCount > 0 && (
              <button
                type="button"
                className="badge badge-amber"
                style={{ cursor: 'pointer', border: 'none', padding: '5px 10px' }}
                onClick={() => setActiveNav('sync')}
              >
                {pendingOfflineCount} Queued
              </button>
            )}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
              {isOnline ? (
                <>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: '#22C55E', display: 'inline-block' }} />
                  <span style={{ color: 'var(--text-primary)' }}>Connected</span>
                </>
              ) : (
                <>
                  <WifiOff size={14} style={{ color: '#DC2626' }} />
                  <span style={{ color: '#DC2626' }}>Offline Mode</span>
                </>
              )}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500, whiteSpace: 'nowrap' }}>
              <Calendar size={14} style={{ color: '#6B7280' }} />
              <span>{clockStr}</span>
            </div>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: 8, borderRadius: 10, position: 'relative' }}
                onClick={() => setShowNotifPanel(!showNotifPanel)}
                title="Notifications"
              >
                <Bell size={16} />
                {notifications.length > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -4,
                      minWidth: 17,
                      height: 17,
                      borderRadius: 999,
                      background: '#EF4444',
                      color: '#FFFFFF',
                      fontSize: 10,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                      border: '2px solid var(--bg-card)',
                    }}
                  >
                    {notifications.length > 9 ? '9+' : notifications.length}
                  </span>
                )}
              </button>
              {showNotifPanel && (
                <div
                  className="card"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 44,
                    width: 320,
                    maxHeight: 340,
                    overflowY: 'auto',
                    zIndex: 90,
                    padding: 12,
                    boxShadow: '0 14px 36px rgba(0,0,0,0.2)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>POS Activity Notifications</div>
                  {notifications.map((n) => (
                    <div key={n.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border-color)', fontSize: 12 }}>
                      <div>{n.message}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{n.time}</div>
                    </div>
                  ))}
                  {!notifications.length && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No notifications yet.</div>}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '6px 10px', borderRadius: 10, fontSize: 12, fontWeight: 700 }}
              onClick={handleGlobalRefresh}
              title="Refresh POS & All Customer Displays (Ctrl+R)"
            >
              <RefreshCw size={14} style={{ animation: isRefreshingAll ? 'spin 0.8s linear infinite' : 'none' }} />
              <span style={{ whiteSpace: 'nowrap' }}>Refresh</span>
            </button>

            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '6px 10px', borderRadius: 10, fontSize: 12, fontWeight: 700, borderColor: '#D9B061' }}
              onClick={() => setShowShortcutsModal(true)}
              title="View All Keyboard Shortcuts (F1)"
            >
              <Keyboard size={14} color="#B45309" />
              <span style={{ whiteSpace: 'nowrap' }}>Shortcuts</span>
            </button>

            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: 8, borderRadius: 10 }}
              onClick={handleToggleFullscreen}
              title="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </header>

        {/* TOAST BANNER */}
        {toast && (
          <div
            style={{
              position: 'fixed',
              bottom: 20,
              right: 20,
              zIndex: 2000,
              background: toast.type === 'error' ? '#DC2626' : toast.type === 'success' ? '#16A34A' : '#0F2143',
              color: '#FFFFFF',
              padding: '10px 16px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              boxShadow: '0 14px 32px rgba(0,0,0,0.28)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {toast.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{toast.message}</span>
          </div>
        )}

        {/* ONLINE AUTO-UPDATE DOWNLOAD / RESTART TO INSTALL BANNER */}
        {!updateBannerDismissed && updateBanner && ['available', 'downloading', 'downloaded'].includes(updateBanner.status) && (
          <div
            style={{
              background: updateBanner.status === 'downloaded'
                ? '#DCFCE7'
                : updateBanner.status === 'available'
                ? '#FEF9EE'
                : '#F3F4F6',
              color: updateBanner.status === 'downloaded' ? '#166534' : '#111317',
              borderBottom: '1px solid rgba(0,0,0,0.08)',
              padding: '8px 18px',
              fontSize: 12.5,
              fontWeight: 700,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
              <span>
                {updateBanner.status === 'downloaded'
                  ? `Shri Ram Clothings POS v${updateBanner.version} downloaded & verified!`
                  : updateBanner.status === 'available'
                  ? `New Update Available: v${updateBanner.version}${updateBanner.releaseNumber ? ` (${updateBanner.releaseNumber})` : ''}`
                  : updateBanner.message || `Downloading v${updateBanner.version || ''} (${updateBanner.percent || 0}%)...`}
              </span>
              {updateBanner.status === 'downloading' && typeof updateBanner.percent === 'number' && (
                <div style={{ width: 160, height: 6, background: 'rgba(0,0,0,0.12)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, updateBanner.percent)}%`, height: '100%', background: '#111317', transition: 'width 0.2s' }} />
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {updateBanner.status === 'available' && (
                <button
                  type="button"
                  className="btn btn-gold"
                  style={{ padding: '4px 12px', fontSize: 12 }}
                  onClick={() => window.posDesktop?.downloadUpdate?.({
                    backendUrl: settings?.backendUrl || getApiBaseUrl(),
                    version: updateBanner.version,
                    downloadUrl: updateBanner.downloadUrl,
                  })}
                >
                  Download Update
                </button>
              )}
              {updateBanner.status === 'downloaded' && (
                <button
                  type="button"
                  className="btn btn-green"
                  style={{ padding: '4px 12px', fontSize: 12 }}
                  onClick={() => window.posDesktop?.installUpdate()}
                >
                  Update App &amp; Restart Now
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '3px 9px', fontSize: 11.5 }}
                onClick={() => setActiveNav('settings')}
              >
                Update Settings
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '3px 8px', fontSize: 11 }}
                onClick={() => setUpdateBannerDismissed(true)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* DEVICE APPROVAL / REVOCATION GUARD BANNER */}
        {deviceBlocked && (
          <div
            style={{
              background: deviceBlocked.code === 'DEVICE_PENDING_APPROVAL' ? '#FEF3C7' : '#FEE2E2',
              color: deviceBlocked.code === 'DEVICE_PENDING_APPROVAL' ? '#92400E' : '#991B1B',
              borderBottom: '1px solid rgba(0,0,0,0.1)',
              padding: '8px 18px',
              fontSize: 12.5,
              fontWeight: 700,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>{deviceBlocked.message}</span>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={async () => {
                if (deviceBlocked.code === 'DEVICE_CREDENTIAL_INVALID') {
                  const healed = await rebindDeviceCredential(appInfo).catch(() => null);
                  if (healed && ['active', 'approved'].includes(healed.status)) {
                    setDeviceInfo(healed);
                    setDeviceBlocked(null);
                    refreshCentralData();
                    notify('success', 'Terminal credential re-synced & unlocked!');
                    return;
                  }
                }
                const updated = await sendDeviceHeartbeat(appInfo).catch(() => null);
                if (updated && ['active', 'approved'].includes(updated.status)) {
                  setDeviceInfo(updated);
                  setDeviceBlocked(null);
                  refreshCentralData();
                  notify('success', 'Terminal approved & unlocked!');
                } else {
                  notify('info', `Current status: ${updated?.status || 'still pending/blocked'}`);
                }
              }}
            >
              {deviceBlocked.code === 'DEVICE_CREDENTIAL_INVALID' ? 'Re-sync Terminal & Unlock' : 'Re-check Approval Status'}
            </button>
          </div>
        )}

        {/* PAGE CONTENT */}
        <main className="pos-content">
          <SafePageBoundary key={activeNav}>
          {activeNav === 'new_sale' && (
            <NewSalePage
              user={auth.user}
              isOnline={isOnline}
              settings={settings}
              deviceInfo={deviceInfo}
              deviceFingerprint={appInfo?.fingerprint}
              products={products}
              dashboardKpis={dashboardKpis}
              searchQuery={searchQuery}
              barcodeTrigger={barcodeTrigger}
              onSaleCompleted={() => refreshCentralData()}
              onNavigate={setActiveNav}
              notify={notify}
            />
          )}
          {activeNav === 'sales_dashboard' && (
            <SalesDashboardView
              dashboardKpis={dashboardKpis}
              products={products}
              onNavigate={setActiveNav}
              onOpenShortcuts={() => setShowShortcutsModal(true)}
              onRefreshAll={handleGlobalRefresh}
              notify={notify}
            />
          )}
          {activeNav === 'dashboard' && <DashboardView onNavigate={setActiveNav} notify={notify} />}
          {activeNav === 'transactions' && (
            <OrdersView channelDefault="POS" settings={settings} deviceInfo={deviceInfo} cashierName={auth.user?.name} notify={notify} />
          )}
          {activeNav === 'orders' && (
            <OrdersView channelDefault="all" settings={settings} deviceInfo={deviceInfo} cashierName={auth.user?.name} notify={notify} />
          )}
          {activeNav === 'products' && (
            <ProductManagementView
              user={auth.user}
              notify={notify}
              onCatalogChanged={refreshCentralData}
              onOpenBarcodeStudio={(productId) => {
                setBarcodeFocusId(productId);
                setActiveNav('barcode_studio');
              }}
            />
          )}
          {activeNav === 'inventory' && (
            <InventoryControlView user={auth.user} products={products} notify={notify} onStockUpdated={refreshCentralData} />
          )}
          {activeNav === 'barcode_studio' && (
            <BarcodeLabelStudio
              user={auth.user}
              notify={notify}
              settings={settings}
              focusProductId={barcodeFocusId}
              onCatalogChanged={refreshCentralData}
            />
          )}
          {activeNav === 'shipping_labels' && (
            <ShippingLabelsView
              user={auth.user}
              deviceInfo={deviceInfo}
              notify={notify}
            />
          )}
          {activeNav === 'customers' && <CustomersView notify={notify} />}
          {activeNav === 'returns' && (
            <ReturnsView user={auth.user} notify={notify} onStockUpdated={refreshCentralData} />
          )}
          {activeNav === 'payments' && <PaymentsView notify={notify} />}
          {activeNav === 'cash_register' && <CashRegisterView settings={settings} notify={notify} />}
          {activeNav === 'shifts' && <ShiftManagementView notify={notify} />}
          {activeNav === 'reports' && <SalesReportsView notify={notify} />}
          {activeNav === 'employees' && <EmployeesView notify={notify} isOnline={isOnline} />}
          {activeNav === 'whatsapp' && <WhatsAppPosView deviceInfo={deviceInfo} notify={notify} />}
          {activeNav === 'devices' && <DevicesView appInfo={appInfo} notify={notify} />}
          {activeNav === 'sync' && (
            <SynchronizationView
              isOnline={isOnline}
              deviceFingerprint={appInfo?.fingerprint}
              notify={notify}
              onAfterSync={refreshCentralData}
            />
          )}
          {activeNav === 'settings' && (
            <SettingsView
              settings={settings}
              setSettings={setSettings}
              deviceInfo={deviceInfo}
              setDeviceInfo={setDeviceInfo}
              appInfo={appInfo}
              theme={theme}
              setTheme={(t) => {
                setTheme(t);
                vault.set('pos_settings', { ...settings, theme: t });
              }}
              updateState={updateBanner}
              setUpdateState={setUpdateBanner}
              onSettingsSynced={refreshCentralData}
              notify={notify}
            />
          )}
          </SafePageBoundary>
        </main>
      </div>

      {/* KEYBOARD SHORTCUTS GUIDE MODAL (F1) */}
      {showShortcutsModal && (
        <div className="modal-backdrop" onClick={() => setShowShortcutsModal(false)}>
          <div className="modal-panel" style={{ width: '100%', maxWidth: 680, padding: 22 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 19, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Keyboard size={20} color="#B45309" /> POS Keyboard Shortcuts
                </h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Press F1 anytime to open or close this guide</div>
              </div>
              <button type="button" className="btn btn-outline" style={{ padding: 6 }} onClick={() => setShowShortcutsModal(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
              {POS_SHORTCUTS.map((sec) => (
                <div key={sec.group} style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 12, padding: 12 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#B45309', marginBottom: 8 }}>
                    {sec.group}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {sec.items.map(([keys, desc]) => (
                      <div key={keys} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
                        <span style={{ color: 'var(--text-secondary)' }}>{desc}</span>
                        <kbd style={{ background: '#111317', color: '#E4BB71', padding: '2px 7px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
                          {keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

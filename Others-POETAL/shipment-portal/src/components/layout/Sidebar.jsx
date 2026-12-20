import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { APP_VERSION } from '../../config/constants';
import {
  LayoutDashboard,
  ShoppingCart,
  Truck,
  Warehouse,
  Send,
  MapPin,
  RotateCcw,
  Users,
  BarChart2,
  Settings,
  LogOut,
  ChevronRight,
  Sparkles,
  ArrowRight,
  X,
  Box,
} from 'lucide-react';

const Sidebar = ({ isOpen, onClose, onOpenAI }) => {
  const { logout, hasPermission } = useAuth();
  const location = useLocation();

  const navigation = [
    {
      name: 'Dashboard',
      href: '/dashboard',
      icon: LayoutDashboard,
      permission: null,
    },
    {
      name: 'Orders',
      href: '/orders',
      icon: ShoppingCart,
      permission: null,
    },
    {
      name: 'Fulfilment & Labels',
      href: '/fulfilment',
      icon: Box,
      permission: null,
    },
    {
      name: 'Shipments',
      href: '/shipments',
      icon: Truck,
      permission: null,
      children: [
        { name: 'All Shipments', href: '/shipments' },
        { name: 'Create Shipment', href: '/shipments/create' },
        { name: 'Pending', href: '/shipments?status=pending' },
        { name: 'In Transit', href: '/shipments?status=in_transit' },
        { name: 'Delivered', href: '/shipments?status=delivered' },
      ],
    },
    {
      name: 'Courier Partners',
      href: '/couriers',
      icon: Send,
      permission: null,
    },
    {
      name: 'Warehouse & Packing',
      href: '/warehouse',
      icon: Warehouse,
      permission: null,
    },
    {
      name: 'Dispatch',
      href: '/dispatch',
      icon: MapPin,
      permission: null,
    },
    {
      name: 'Returns & RTO',
      href: '/returns',
      icon: RotateCcw,
      permission: null,
    },
    {
      name: 'Staff',
      href: '/staff',
      icon: Users,
      permission: null,
    },
    {
      name: 'Reports',
      href: '/reports',
      icon: BarChart2,
      permission: null,
    },
    {
      name: 'Settings',
      href: '/settings',
      icon: Settings,
      permission: null,
    },
  ];

  const filteredNavigation = navigation.filter((item) => {
    if (!item.permission) return true;
    return hasPermission(item.permission);
  });

  const isExactHrefActive = (href) => {
    const [path, query] = href.split('?');
    if (query) {
      return location.pathname === path && location.search === `?${query}`;
    }
    if (path === '/shipments') {
      return location.pathname === '/shipments' && !location.search;
    }
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  return (
    <aside
      className={`sidebar no-print ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      } lg:translate-x-0 transition-transform duration-300 ease-in-out`}
    >
      {/* Brand Header */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between border-b border-[#1e2025]">
        <div>
          <h1 className="text-[17px] font-extrabold tracking-tight text-white leading-tight">
            Shri Ram Clothings
          </h1>
          <p className="text-[11px] text-zinc-400 mt-0.5 font-medium">
            Shipment Portal
          </p>
        </div>
        <button
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav sidebar-scroll flex-1">
        {filteredNavigation.map((item) => (
          <NavItem
            key={item.name}
            item={item}
            onClose={onClose}
            isExactHrefActive={isExactHrefActive}
          />
        ))}
      </nav>

      {/* Shri Ram Clothings AI Assistant Card */}
      <div className="px-3 pb-3 pt-2">
        <div className="bg-[#1b1c20] border border-[#272930] rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-1.5">
            <div className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-xs font-semibold text-white">Logistics AI Assistant</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed mb-3">
            Ask anything about shipments, orders &amp; more...
          </p>
          <button
            type="button"
            onClick={() => {
              onOpenAI?.();
              onClose?.();
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#262830] hover:bg-[#31343e] text-white text-xs font-medium border border-[#343741] transition-colors"
          >
            <span>Open Chat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Footer Version & Logout */}
      <div className="px-4 py-3 border-t border-[#1e2025] flex items-center justify-between text-xs text-zinc-500">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 text-zinc-400" />
          <span className="font-semibold text-zinc-300 tracking-tight">Shri Ram Clothings</span>
          <span className="text-[11px] text-zinc-500">v{APP_VERSION}</span>
        </div>
        <button
          onClick={logout}
          className="inline-flex items-center gap-1 text-zinc-400 hover:text-rose-400 transition-colors py-1 px-2 rounded-lg hover:bg-white/5"
          title="Logout"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="text-[11px]">Logout</span>
        </button>
      </div>
    </aside>
  );
};

const NavItem = ({ item, onClose, isExactHrefActive }) => {
  const location = useLocation();
  const hasActiveChild = item.children?.some((c) => isExactHrefActive(c.href)) ||
    (item.href === '/shipments' && location.pathname.startsWith('/shipments'));

  const [expanded, setExpanded] = useState(hasActiveChild);

  useEffect(() => {
    if (hasActiveChild) setExpanded(true);
  }, [hasActiveChild]);

  if (item.children) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className={`sidebar-link w-full justify-between ${
            hasActiveChild && !expanded ? 'sidebar-link-active' : ''
          }`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <item.icon className="w-[17px] h-[17px] flex-shrink-0" />
            <span className="truncate">{item.name}</span>
          </span>
          <ChevronRight
            className={`w-3.5 h-3.5 flex-shrink-0 transition-transform duration-150 ${
              expanded ? 'rotate-90' : ''
            }`}
          />
        </button>
        {expanded && (
          <div className="ml-4 pl-3 border-l border-zinc-800 space-y-0.5 mt-1 mb-1">
            {item.children.map((child) => {
              const active = isExactHrefActive(child.href);
              return (
                <NavLink
                  key={child.name}
                  to={child.href}
                  onClick={onClose}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    active
                      ? 'bg-white text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="truncate">{child.name}</span>
                </NavLink>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <NavLink
      to={item.href}
      onClick={onClose}
      className={({ isActive }) =>
        `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
      }
    >
      <item.icon className="w-[17px] h-[17px] flex-shrink-0" />
      <span className="flex-1 truncate">{item.name}</span>
    </NavLink>
  );
};

export default Sidebar;

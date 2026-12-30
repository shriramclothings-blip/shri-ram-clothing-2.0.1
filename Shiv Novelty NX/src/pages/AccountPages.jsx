import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package, Truck, Heart, User as UserIcon, MapPin, Bell, Plus, Trash2,
  ArrowRight, Search, CheckCircle2, LogOut, Headphones,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { OrderService, UserService } from '../services';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { formatINR } from '../api/client';
import ProductCard from '../components/ProductCard';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs, EmptyState, StatusBadge } from '../components/UI';

function AccountShell({ title, active, children }) {
  const { user, isAdmin, logout } = useAuth();
  const nav = [
    { key: 'profile', label: 'Account Overview', to: '/profile', Icon: UserIcon },
    { key: 'orders', label: 'My Orders', to: '/orders', Icon: Package },
    { key: 'track', label: 'Track Order', to: '/track-order', Icon: Truck },
    { key: 'wishlist', label: 'Wishlist', to: '/wishlist', Icon: Heart },
    { key: 'support', label: 'Help & Support', to: '/contact', Icon: Headphones },
  ];

  return (
    <main className="snnx-container py-6 md:py-8">
      <Breadcrumbs items={[{ label: 'Account', to: '/profile' }, { label: title }]} />
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-7 items-start">
        <aside className="rounded-xl border border-[#E8E4EE] bg-white p-3 lg:sticky lg:top-[128px]">
          {user && (
            <div className="px-3 py-3 mb-2 border-b border-[#F1EEF5]">
              <p className="text-sm font-extrabold text-[#141218] truncate">{user.name}</p>
              <p className="text-[11px] text-[#665F73] truncate">{user.email}</p>
            </div>
          )}
          <nav className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
            {nav.map(({ key, label, to, Icon }) => (
              <Link
                key={key}
                to={to}
                className={`inline-flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold shrink-0 transition-colors ${
                  active === key ? 'bg-[#2D0A4E] text-white' : 'text-[#3D3747] hover:bg-[#F7F6F9]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </Link>
            ))}
            {isAdmin && (
              <Link to="/admin" className="inline-flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-[#2D0A4E] bg-[#F8F5FC] shrink-0">
                Business Management
              </Link>
            )}
            {user && (
              <button onClick={logout} className="inline-flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer lg:mt-2 lg:border-t lg:border-[#F1EEF5] lg:pt-3">
                <LogOut className="w-4 h-4 shrink-0" /> Sign Out
              </button>
            )}
          </nav>
        </aside>
        <div className="min-w-0 space-y-5">{children}</div>
      </div>
    </main>
  );
}

export function Orders() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    OrderService.getMyOrders()
      .then((d) => setOrders(Array.isArray(d) ? d : []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) return (
    <main className="snnx-container py-16">
      <EmptyState Icon={Package} title="My Orders" description="Sign in to view your order history and itemized bills." primaryLabel="Sign In" primaryTo="/login" />
    </main>
  );

  const visible = orders.filter((o) => {
    if (filter !== 'all' && o.status !== filter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return String(o.order_id || '').toLowerCase().includes(q) ||
        (o.items || []).some((it) => String(it.title || '').toLowerCase().includes(q));
    }
    return true;
  });

  return (
    <AccountShell title="My Orders" active="orders">
      <SeoHead title="My Orders" />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#141218]">My Orders</h1>
          <p className="text-xs text-[#665F73]">{orders.length} total order{orders.length === 1 ? '' : 's'}</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#8F879C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order ID or item..." className="snnx-input !h-9 !pl-9 !text-xs" />
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {['all', 'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map((st) => (
          <button
            key={st}
            onClick={() => setFilter(st)}
            className={`px-3 py-1.5 rounded-md text-xs font-bold capitalize shrink-0 cursor-pointer border ${
              filter === st ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white' : 'bg-white border-[#E8E4EE] text-[#3D3747] hover:border-[#2D0A4E]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {loading ? <div className="snnx-spinner mx-auto my-12" /> : visible.length === 0 ? (
        <EmptyState Icon={Package} title="No matching orders" description="Orders you place will appear here with live tracking and printable bills." primaryLabel="Start Shopping" primaryTo="/shop" />
      ) : (
        <div className="space-y-3.5">
          {visible.map((o) => (
            <Link
              key={o.id}
              to={`/order/${o.order_id || o.id}`}
              className="block rounded-xl border border-[#E8E4EE] hover:border-[#2D0A4E]/40 bg-white p-5 transition-all hover:shadow-[0_6px_20px_rgba(45,10,78,0.07)] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1EEF5]">
                <div>
                  <p className="text-sm font-extrabold text-[#141218]">Order #{o.order_id}</p>
                  <p className="text-xs text-[#665F73]">{new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                </div>
                <div className="flex items-center gap-2.5">
                  <StatusBadge status={o.status} />
                  <span className="text-sm font-extrabold text-[#141218] tabular-nums">{formatINR(o.total)}</span>
                  <ArrowRight className="w-4 h-4 text-[#2D0A4E]" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#3D3747]">
                {(o.items || []).slice(0, 4).map((it, i) => (
                  <div key={i} className="flex justify-between bg-[#F7F6F9] px-3 py-2 rounded-lg">
                    <span className="truncate font-medium">{it.title} × {it.quantity}</span>
                    <span className="font-bold shrink-0 ml-2 tabular-nums">{formatINR(it.price * it.quantity)}</span>
                  </div>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </AccountShell>
  );
}

export function TrackOrder() {
  const { config } = useTenant();
  const [token, setToken] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const steps = ['Order Placed', 'Confirmed', 'Packed', 'Shipped', 'Delivered'];
  const statusMap = { pending: 0, confirmed: 1, processing: 2, shipped: 3, delivered: 4 };

  const handleTrack = async (e) => {
    e.preventDefault();
    if (!token.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const data = await OrderService.trackPublic(token.trim());
      setResult(data);
    } catch {
      toast.error('Tracking link or order token not found');
    } finally {
      setLoading(false);
    }
  };

  const curStatus = String(result?.order?.status || result?.status || 'pending').toLowerCase();
  const curIdx = statusMap[curStatus] ?? 0;

  return (
    <main className="snnx-container py-10">
      <SeoHead title="Track Your Order" />
      <Breadcrumbs items={[{ label: 'Track Order' }]} />
      <div className="rounded-2xl border border-[#E8E4EE] bg-[#F8F5FC] p-6 sm:p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-[#2D0A4E] text-white flex items-center justify-center mx-auto">
          <Truck className="w-6 h-6" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218]">Track Your Order</h1>
        <p className="text-xs sm:text-sm text-[#665F73] max-w-lg mx-auto">
          Enter your {config.shortName} tracking token from your confirmation email or message for real-time updates.
        </p>
        <form onSubmit={handleTrack} className="max-w-xl mx-auto flex flex-col sm:flex-row gap-2.5 pt-2">
          <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Enter tracking token" className="snnx-input flex-1 !h-11" />
          <button type="submit" disabled={loading} className="snnx-btn-primary !h-11 !px-7">
            {loading ? 'Checking...' : 'Track Order'}
          </button>
        </form>
      </div>

      {result && (
        <div className="mt-6 p-6 rounded-xl border border-[#E8E4EE] bg-white space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#F1EEF5]">
            <p className="text-lg font-extrabold text-[#141218]">Order #{result.order?.order_id || result.order_id}</p>
            <StatusBadge status={curStatus} />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {steps.map((lbl, idx) => (
              <div key={lbl} className="flex flex-col items-center text-center gap-1.5">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center ${idx <= curIdx ? 'bg-[#2D0A4E] text-white' : 'bg-[#F2F0F5] text-[#8F879C]'}`}>
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <span className={`text-[10px] sm:text-xs font-bold ${idx <= curIdx ? 'text-[#2D0A4E]' : 'text-[#8F879C]'}`}>{lbl}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}

export function Wishlist() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    UserService.getWishlist()
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) return (
    <main className="snnx-container py-16">
      <EmptyState Icon={Heart} title="My Wishlist" description="Sign in to view and manage your saved favorites." primaryLabel="Sign In" primaryTo="/login" />
    </main>
  );

  return (
    <AccountShell title="Wishlist" active="wishlist">
      <SeoHead title="My Wishlist" />
      <h1 className="text-2xl font-extrabold text-[#141218]">My Wishlist ({items.length})</h1>
      {loading ? <div className="snnx-spinner mx-auto my-12" /> : items.length === 0 ? (
        <EmptyState Icon={Heart} title="Your wishlist is empty" description="Tap the heart icon on any product to save it for later." primaryLabel="Explore Products" primaryTo="/shop" />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {items.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </AccountShell>
  );
}

export function Profile() {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [orders, setOrders] = useState([]);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    full_name: user?.name || '', mobile: user?.phone || '', address: '', city: '', state: '', pincode: '', landmark: '', is_default: true,
  });

  const refresh = () => {
    UserService.getAddresses().then(setAddresses).catch(() => {});
    UserService.getNotifications().then(setNotifications).catch(() => {});
    OrderService.getMyOrders().then((d) => setOrders(Array.isArray(d) ? d : [])).catch(() => {});
  };

  useEffect(() => { if (user) refresh(); }, [user]);

  const handleAddAddress = async (e) => {
    e.preventDefault();
    try {
      await UserService.addAddress(addrForm);
      toast.success('Address saved!');
      setShowAddrForm(false);
      setAddrForm({ full_name: user?.name || '', mobile: '', address: '', city: '', state: '', pincode: '', landmark: '', is_default: false });
      refresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save address');
    }
  };

  if (!user) return (
    <main className="snnx-container py-16">
      <EmptyState Icon={UserIcon} title="My Account" description="Sign in to manage your profile, orders, addresses & notifications." primaryLabel="Sign In" primaryTo="/login" />
    </main>
  );

  return (
    <AccountShell title="Account Overview" active="profile">
      <SeoHead title="My Account" />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl border border-[#E8E4EE] bg-white">
          <p className="text-xs font-semibold text-[#665F73]">Total Orders</p>
          <p className="text-2xl font-extrabold text-[#141218] mt-1 tabular-nums">{orders.length}</p>
        </div>
        <div className="p-5 rounded-xl border border-[#E8E4EE] bg-white">
          <p className="text-xs font-semibold text-[#665F73]">Saved Addresses</p>
          <p className="text-2xl font-extrabold text-[#141218] mt-1 tabular-nums">{addresses.length}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 p-5 rounded-xl border border-[#E8E4EE] bg-white">
          <p className="text-xs font-semibold text-[#665F73]">Unread Alerts</p>
          <p className="text-2xl font-extrabold text-[#141218] mt-1 tabular-nums">{notifications.filter((n) => !n.is_read).length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl border border-[#E8E4EE] bg-white space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#141218] inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#2D0A4E]" /> Saved Addresses
            </h2>
            <button onClick={() => setShowAddrForm((v) => !v)} className="inline-flex items-center gap-1 text-xs font-bold text-[#2D0A4E] cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add New
            </button>
          </div>

          {showAddrForm && (
            <form onSubmit={handleAddAddress} className="p-4 rounded-lg bg-[#F7F6F9] border border-[#E8E4EE] grid grid-cols-2 gap-2.5">
              <input required placeholder="Full Name" value={addrForm.full_name} onChange={(e) => setAddrForm({ ...addrForm, full_name: e.target.value })} className="col-span-2 snnx-input !h-9 !text-xs" />
              <input required placeholder="Mobile" value={addrForm.mobile} onChange={(e) => setAddrForm({ ...addrForm, mobile: e.target.value })} className="snnx-input !h-9 !text-xs" />
              <input required placeholder="PIN Code" value={addrForm.pincode} onChange={(e) => setAddrForm({ ...addrForm, pincode: e.target.value })} className="snnx-input !h-9 !text-xs" />
              <input required placeholder="Full Street Address" value={addrForm.address} onChange={(e) => setAddrForm({ ...addrForm, address: e.target.value })} className="col-span-2 snnx-input !h-9 !text-xs" />
              <input required placeholder="City" value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} className="snnx-input !h-9 !text-xs" />
              <input required placeholder="State" value={addrForm.state} onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })} className="snnx-input !h-9 !text-xs" />
              <button type="submit" className="col-span-2 snnx-btn-primary !h-9">Save Address</button>
            </form>
          )}

          {addresses.length === 0 ? <p className="text-xs text-[#665F73]">No saved addresses yet.</p> : addresses.map((a) => (
            <div key={a.id} className="p-3.5 rounded-lg bg-[#F7F6F9] text-xs flex justify-between gap-2">
              <div>
                <p className="font-bold text-[#141218]">{a.full_name} · {a.mobile}</p>
                <p className="text-[#5E5869] mt-0.5">{a.address}, {a.city}, {a.state} - {a.pincode}</p>
              </div>
              <button onClick={async () => { await UserService.deleteAddress(a.id); refresh(); toast.success('Removed'); }} className="text-[#8F879C] hover:text-rose-600 cursor-pointer shrink-0">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="p-5 rounded-xl border border-[#E8E4EE] bg-white space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#141218] inline-flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[#2D0A4E]" /> Notifications
            </h2>
            {notifications.length > 0 && (
              <button onClick={async () => { await UserService.markAllRead(); refresh(); }} className="text-xs font-bold text-[#2D0A4E] cursor-pointer">Mark all read</button>
            )}
          </div>
          {notifications.length === 0 ? <p className="text-xs text-[#665F73]">No notifications yet.</p> : notifications.slice(0, 10).map((n) => (
            <div key={n.id} className={`p-3 rounded-lg text-xs ${n.is_read ? 'bg-[#F7F6F9] text-[#5E5869]' : 'bg-[#EFE9F6] text-[#141218] font-semibold'}`}>
              {n.message}
            </div>
          ))}
        </div>
      </div>
    </AccountShell>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package, Truck, Heart, User as UserIcon, MapPin, Bell, Plus, Trash2, ArrowRight, Search,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { OrderService, UserService } from '../services';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { formatINR } from '../api/client';
import ProductCard from '../components/ProductCard';
import SeoHead from '../components/SeoHead';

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
    <main className="snnx-container py-20 text-center">
      <Package className="w-10 h-10 text-[#6B21A8] mx-auto mb-3" />
      <h1 className="text-2xl font-extrabold">My Orders</h1>
      <p className="text-xs text-[#6B6478] mt-1">Sign in to view your order history and GST invoices.</p>
      <Link to="/login" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">Sign In</Link>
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
    <main className="snnx-container py-8 max-w-5xl">
      <SeoHead title="My Orders" />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A]">My Orders</h1>
          <p className="text-xs text-[#6B6478] mt-0.5">{orders.length} total order{orders.length === 1 ? '' : 's'}</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#8E8799] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID or item..."
            className="w-full h-10 pl-9 pr-3 rounded-full border border-[#DCD7E5] text-xs outline-none focus:border-[#2D0A4E]"
          />
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3 mb-5">
        {['all', 'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map((st) => (
          <button
            key={st}
            onClick={() => setFilter(st)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold capitalize shrink-0 cursor-pointer ${
              filter === st ? 'bg-[#2D0A4E] text-white' : 'bg-[#F4F2F7] text-[#3E384A] hover:bg-[#E9E2F3]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {loading ? <div className="snnx-spinner mx-auto my-12" /> : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D1E3] bg-[#FAF8FC] p-12 text-center">
          <Package className="w-10 h-10 text-[#6B21A8] mx-auto mb-2 opacity-75" />
          <p className="text-sm font-bold text-[#16131A]">No matching orders</p>
          <Link to="/shop" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-5 py-2.5 rounded-full">Start Shopping</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((o) => (
            <Link
              key={o.id}
              to={`/order/${o.order_id || o.id}`}
              className="block rounded-2xl border border-[#ECE9F0] hover:border-[#2D0A4E]/40 bg-white p-5 transition-all hover:shadow-md space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1EEF5]">
                <div>
                  <p className="text-sm font-extrabold text-[#16131A]">Order #{o.order_id}</p>
                  <p className="text-xs text-[#6B6478]">{new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase ${
                    o.status === 'cancelled' ? 'bg-rose-100 text-rose-700' : 'bg-[#F3EBF9] text-[#2D0A4E]'
                  }`}>
                    {o.status}
                  </span>
                  <span className="text-sm font-extrabold text-[#16131A]">{formatINR(o.total)}</span>
                  <ArrowRight className="w-4 h-4 text-[#6B21A8]" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#433D4F]">
                {(o.items || []).slice(0, 4).map((it, i) => (
                  <div key={i} className="flex justify-between bg-[#FAF8FC] px-3 py-2 rounded-lg">
                    <span className="truncate font-medium">{it.title} × {it.quantity}</span>
                    <span className="font-bold shrink-0 ml-2">{formatINR(it.price * it.quantity)}</span>
                  </div>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

export function TrackOrder() {
  const { config } = useTenant();
  const [token, setToken] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleTrack = async (e) => {
    e.preventDefault();
    if (!token.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const data = await OrderService.trackPublic(token.trim());
      setResult(data);
    } catch {
      toast.error('Order tracking link or ID not found');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="snnx-container py-12 max-w-2xl">
      <SeoHead title="Track Your Order" />
      <div className="text-center mb-8">
        <div className="w-14 h-14 rounded-2xl bg-[#F3EBF9] text-[#2D0A4E] flex items-center justify-center mx-auto mb-3">
          <Truck className="w-7 h-7" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A]">Track Your Order</h1>
        <p className="text-xs sm:text-sm text-[#6B6478] mt-1">
          Enter your {config.shortName} tracking token to view real-time dispatch &amp; delivery updates.
        </p>
      </div>
      <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-2.5">
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Enter tracking token from email / WhatsApp"
          className="flex-1 h-12 px-5 rounded-full border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]"
        />
        <button type="submit" disabled={loading} className="h-12 px-7 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-sm font-bold cursor-pointer">
          {loading ? 'Checking...' : 'Track Order'}
        </button>
      </form>
      {result && (
        <div className="mt-6 p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] text-xs space-y-2">
          <p className="text-base font-extrabold text-[#16131A]">Order #{result.order?.order_id || result.order_id}</p>
          <p>Current Status: <strong className="uppercase text-[#2D0A4E]">{result.order?.status || result.status}</strong></p>
          {result.order?.city && <p>Destination: {result.order.city}, {result.order.state}</p>}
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
    <main className="snnx-container py-20 text-center">
      <Heart className="w-10 h-10 text-rose-500 mx-auto mb-3" />
      <h1 className="text-2xl font-extrabold">My Wishlist</h1>
      <Link to="/login" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">Sign In</Link>
    </main>
  );

  return (
    <main className="snnx-container py-8">
      <SeoHead title="My Wishlist" />
      <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A] mb-6">My Wishlist ({items.length})</h1>
      {loading ? <div className="snnx-spinner mx-auto my-12" /> : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D1E3] p-12 text-center">
          <Heart className="w-10 h-10 text-rose-400 mx-auto mb-2" />
          <p className="text-sm font-bold">Your wishlist is empty</p>
          <Link to="/shop" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-5 py-2.5 rounded-full">Explore Products</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </main>
  );
}

export function Profile() {
  const { user, isAdmin } = useAuth();
  const [addresses, setAddresses] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    full_name: user?.name || '', mobile: user?.phone || '', address: '', city: '', state: '', pincode: '', landmark: '', is_default: true,
  });

  const refresh = () => {
    UserService.getAddresses().then(setAddresses).catch(() => {});
    UserService.getNotifications().then(setNotifications).catch(() => {});
  };

  useEffect(() => {
    if (user) refresh();
  }, [user]);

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
    <main className="snnx-container py-20 text-center">
      <UserIcon className="w-10 h-10 text-[#6B21A8] mx-auto mb-3" />
      <h1 className="text-2xl font-extrabold">My Account</h1>
      <Link to="/login" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">Sign In</Link>
    </main>
  );

  return (
    <main className="snnx-container py-8 max-w-5xl space-y-6">
      <SeoHead title="My Account" />
      <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#16131A]">{user.name}</h1>
          <p className="text-xs text-[#6B6478]">{user.email} {user.phone ? `· ${user.phone}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/orders" className="px-4 py-2 rounded-full border border-[#DCD7E5] bg-white text-xs font-bold">My Orders</Link>
          <Link to="/wishlist" className="px-4 py-2 rounded-full border border-[#DCD7E5] bg-white text-xs font-bold">Wishlist</Link>
          {isAdmin && <Link to="/admin" className="px-4 py-2 rounded-full bg-[#2D0A4E] text-white text-xs font-bold">Business Admin Panel</Link>}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Addresses */}
        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#16131A] inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#2D0A4E]" /> Saved Addresses ({addresses.length})
            </h2>
            <button onClick={() => setShowAddrForm((v) => !v)} className="inline-flex items-center gap-1 text-xs font-bold text-[#2D0A4E] cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add New
            </button>
          </div>

          {showAddrForm && (
            <form onSubmit={handleAddAddress} className="p-3.5 rounded-xl bg-[#FAF8FC] border border-[#ECE9F0] grid grid-cols-2 gap-2.5 text-xs">
              <input required placeholder="Full Name" value={addrForm.full_name} onChange={(e) => setAddrForm({ ...addrForm, full_name: e.target.value })} className="col-span-2 h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white" />
              <input required placeholder="Mobile" value={addrForm.mobile} onChange={(e) => setAddrForm({ ...addrForm, mobile: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white" />
              <input required placeholder="PIN Code" value={addrForm.pincode} onChange={(e) => setAddrForm({ ...addrForm, pincode: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white" />
              <input required placeholder="Full Street Address" value={addrForm.address} onChange={(e) => setAddrForm({ ...addrForm, address: e.target.value })} className="col-span-2 h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white" />
              <input required placeholder="City" value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white" />
              <input required placeholder="State" value={addrForm.state} onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white" />
              <button type="submit" className="col-span-2 h-9 rounded-full bg-[#2D0A4E] text-white font-bold cursor-pointer">Save Address</button>
            </form>
          )}

          {addresses.length === 0 ? <p className="text-xs text-[#6B6478]">No saved addresses yet.</p> : addresses.map((a) => (
            <div key={a.id} className="p-3.5 rounded-xl bg-[#FAF8FC] text-xs flex justify-between gap-2">
              <div>
                <p className="font-bold text-[#16131A]">{a.full_name} · {a.mobile}</p>
                <p className="text-[#5B5566]">{a.address}, {a.city}, {a.state} - {a.pincode}</p>
              </div>
              <button
                onClick={async () => { await UserService.deleteAddress(a.id); refresh(); toast.success('Removed'); }}
                className="text-rose-500 cursor-pointer shrink-0"
                aria-label="Delete address"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Notifications */}
        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#16131A] inline-flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[#2D0A4E]" /> Notifications ({notifications.length})
            </h2>
            {notifications.length > 0 && (
              <button onClick={async () => { await UserService.markAllRead(); refresh(); }} className="text-xs font-bold text-[#2D0A4E] cursor-pointer">
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? <p className="text-xs text-[#6B6478]">No notifications yet.</p> : notifications.slice(0, 10).map((n) => (
            <div key={n.id} className={`p-3 rounded-xl text-xs ${n.is_read ? 'bg-[#FAF8FC] text-[#5B5566]' : 'bg-[#F3EBF9] text-[#16131A] font-semibold'}`}>
              {n.message}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

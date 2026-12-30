import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Truck, Heart, User as UserIcon } from 'lucide-react';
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
      <Link to="/login" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">Sign In</Link>
    </main>
  );

  return (
    <main className="snnx-container py-8">
      <SeoHead title="My Orders" />
      <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A] mb-6">My Orders</h1>
      {loading ? <div className="snnx-spinner mx-auto my-12" /> : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D1E3] p-12 text-center">
          <Package className="w-10 h-10 text-[#6B21A8] mx-auto mb-2 opacity-75" />
          <p className="text-sm font-bold">No orders yet</p>
          <Link to="/shop" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-5 py-2.5 rounded-full">Start Shopping</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => (
            <div key={o.id} className="rounded-2xl border border-[#ECE9F0] bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1EEF5]">
                <div>
                  <p className="text-sm font-extrabold text-[#16131A]">Order #{o.order_id}</p>
                  <p className="text-xs text-[#6B6478]">{new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-[#F3EBF9] text-[#2D0A4E] text-[11px] font-bold uppercase">{o.status}</span>
                  <span className="text-sm font-extrabold text-[#16131A]">{formatINR(o.total)}</span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#433D4F]">
                {(o.items || []).map((it, i) => (
                  <div key={i} className="flex justify-between bg-[#FAF8FC] px-3 py-2 rounded-lg">
                    <span className="truncate font-medium">{it.title} × {it.quantity}</span>
                    <span className="font-bold shrink-0 ml-2">{formatINR(it.price * it.quantity)}</span>
                  </div>
                ))}
              </div>
            </div>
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
    <main className="snnx-container py-12 max-w-xl">
      <SeoHead title="Track Order" />
      <div className="text-center mb-6">
        <Truck className="w-10 h-10 text-[#2D0A4E] mx-auto mb-2" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A]">Track Your Order</h1>
        <p className="text-xs text-[#6B6478] mt-1">Enter your {config.shortName} tracking token to view live status.</p>
      </div>
      <form onSubmit={handleTrack} className="flex gap-2">
        <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Enter tracking token" className="flex-1 h-11 px-4 rounded-full border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <button type="submit" disabled={loading} className="h-11 px-6 rounded-full bg-[#2D0A4E] text-white text-sm font-bold cursor-pointer">
          {loading ? 'Checking...' : 'Track'}
        </button>
      </form>
      {result && (
        <div className="mt-6 p-5 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] text-xs space-y-2">
          <p className="text-sm font-extrabold text-[#16131A]">Order #{result.order?.order_id || result.order_id}</p>
          <p>Status: <strong className="uppercase text-[#2D0A4E]">{result.order?.status || result.status}</strong></p>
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
      <SeoHead title="Wishlist" />
      <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A] mb-6">My Wishlist ({items.length})</h1>
      {loading ? <div className="snnx-spinner mx-auto my-12" /> : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D1E3] p-12 text-center">
          <Heart className="w-10 h-10 text-rose-400 mx-auto mb-2" />
          <p className="text-sm font-bold">Your wishlist is empty</p>
          <Link to="/shop" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-5 py-2.5 rounded-full">Explore Products</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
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

  useEffect(() => {
    if (!user) return;
    UserService.getAddresses().then(setAddresses).catch(() => {});
    UserService.getNotifications().then(setNotifications).catch(() => {});
  }, [user]);

  if (!user) return (
    <main className="snnx-container py-20 text-center">
      <UserIcon className="w-10 h-10 text-[#6B21A8] mx-auto mb-3" />
      <h1 className="text-2xl font-extrabold">My Account</h1>
      <Link to="/login" className="mt-4 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">Sign In</Link>
    </main>
  );

  return (
    <main className="snnx-container py-8 space-y-6">
      <SeoHead title="My Profile" />
      <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#16131A]">{user.name}</h1>
          <p className="text-xs text-[#6B6478]">{user.email} {user.phone ? `· ${user.phone}` : ''}</p>
        </div>
        <div className="flex gap-2">
          <Link to="/orders" className="px-4 py-2 rounded-full border border-[#DCD7E5] bg-white text-xs font-bold">My Orders</Link>
          {isAdmin && <Link to="/admin" className="px-4 py-2 rounded-full bg-[#2D0A4E] text-white text-xs font-bold">Business Admin Panel</Link>}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white space-y-3">
          <h2 className="text-sm font-extrabold text-[#16131A]">Saved Addresses ({addresses.length})</h2>
          {addresses.length === 0 ? <p className="text-xs text-[#6B6478]">No saved addresses yet.</p> : addresses.map((a) => (
            <div key={a.id} className="p-3 rounded-xl bg-[#FAF8FC] text-xs">
              <p className="font-bold">{a.full_name} · {a.mobile}</p>
              <p className="text-[#5B5566]">{a.address}, {a.city}, {a.state} - {a.pincode}</p>
            </div>
          ))}
        </div>

        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white space-y-3">
          <h2 className="text-sm font-extrabold text-[#16131A]">Notifications ({notifications.length})</h2>
          {notifications.length === 0 ? <p className="text-xs text-[#6B6478]">No notifications yet.</p> : notifications.slice(0, 8).map((n) => (
            <div key={n.id} className="p-3 rounded-xl bg-[#FAF8FC] text-xs">
              <p className="text-[#16131A]">{n.message}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

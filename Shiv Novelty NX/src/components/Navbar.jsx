import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import {
  ShoppingBag, Search, Menu, X, User, LogOut,
  Package, LayoutDashboard, ChevronDown, Heart, Bell,
  LayoutGrid, Flame, Truck, RotateCcw, ShieldCheck,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import api from '../utils/api';

const STAFF_ROLES = ['admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager', 'cashier', 'warehouse_manager', 'accountant', 'auditor', 'employee'];

function NotifDropdown({ onClose }) {
  const { setNotifCount } = useAuth();
  const [notifs, setNotifs] = useState([]);
  const [loading, setLoading] = useState(true);
  const ref = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/users/notifications');
      setNotifs(Array.isArray(res.data) ? res.data : []);
      await api.put('/users/notifications/read');
      setNotifCount(0);
    } catch {} finally { setLoading(false); }
  }, [setNotifCount]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const fn = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, [onClose]);

  return (
    <div ref={ref} style={{
      position: 'absolute', right: 0, top: 'calc(100% + 8px)',
      width: 'min(320px, calc(100vw - 16px))', maxHeight: '75vh',
      background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12,
      boxShadow: '0 16px 48px rgba(15,33,66,0.14)', zIndex: 500,
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
    }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#111111' }}>Notifications</span>
        <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={15} /></button>
      </div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: '#94a3b8' }}>Loading…</div>
        ) : notifs.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center' }}>
            <Bell size={22} style={{ margin: '0 auto 8px', color: '#cbd5e1' }} />
            <p style={{ fontSize: 12, color: '#64748b' }}>No notifications yet</p>
          </div>
        ) : notifs.map((n) => (
          <div key={n.id} onClick={onClose} style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9', background: n.is_read ? '#fff' : '#f5f3ff', fontSize: 12.5 }}>
            <p style={{ color: '#0f172a', margin: '0 0 2px', lineHeight: 1.45 }}>{n.message}</p>
            <p style={{ color: '#94a3b8', fontSize: 11, margin: 0 }}>{new Date(n.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Navbar() {
  const { user, logout, cartCount, wishlistCount, notifCount } = useAuth();
  const { categories = [] } = useSiteSettings();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [dropOpen, setDropOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [allCatsOpen, setAllCatsOpen] = useState(false);
  const [activeCatSlug, setActiveCatSlug] = useState(null);
  const [searchQ, setSearchQ] = useState('');

  const dropRef = useRef(null);
  const notifRef = useRef(null);
  const catMenuRef = useRef(null);

  const isStaff = Boolean(user && STAFF_ROLES.includes(String(user.role || '').toLowerCase()));

  useEffect(() => {
    const fn = (e) => {
      if (dropRef.current && !dropRef.current.contains(e.target)) setDropOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (catMenuRef.current && !catMenuRef.current.contains(e.target)) { setAllCatsOpen(false); setActiveCatSlug(null); }
    };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  useEffect(() => {
    setMenuOpen(false); setDropOpen(false); setNotifOpen(false); setAllCatsOpen(false); setActiveCatSlug(null);
  }, [pathname, search]);

  const handleSearch = (e) => {
    e.preventDefault();
    const q = searchQ.trim();
    if (!q) { navigate('/shop'); return; }
    navigate(`/shop?search=${encodeURIComponent(q)}`);
  };

  const activeCategory = categories.find((c) => c.slug === activeCatSlug);

  return (
    <header style={{ position: 'sticky', top: 0, zIndex: 200, background: '#ffffff' }}>
      {/* Top Announcement Strip */}
      <div style={{ background: '#111111', color: '#FBF8F1', fontSize: 11.5, fontWeight: 500 }}>
        <div className="wrap" style={{ minHeight: 34, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 4, paddingBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Truck size={13} color="#fcd34d" /> Free Shipping Above ₹1599</span>
            <span className="hide-mobile" style={{ opacity: 0.35 }}>|</span>
            <span className="hide-mobile" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><RotateCcw size={13} color="#93c5fd" /> Easy Returns &amp; Exchange</span>
            <span className="hide-mobile" style={{ opacity: 0.35 }}>|</span>
            <span className="hide-mobile" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><ShieldCheck size={13} color="#86efac" /> Trusted by 50K+ Happy Customers</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            <Link to="/orders" style={{ color: '#e2e8f0', textDecoration: 'none' }}>Track Order</Link>
            <span style={{ opacity: 0.35 }}>|</span>
            <Link to="/contact" style={{ color: '#e2e8f0', textDecoration: 'none' }}>Help</Link>
          </div>
        </div>
      </div>

      {/* Main Header Row */}
      <div style={{ borderBottom: '1px solid #f1f5f9', background: '#fff' }}>
        <div className="wrap" style={{ minHeight: 68, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button onClick={() => setMenuOpen(true)} className="show-mobile-only" aria-label="Menu"
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, color: '#111111', display: 'flex' }}>
              <Menu size={22} />
            </button>
            <Link to="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center' }}>
              <BrandLogo variant="dark" size="sm" />
            </Link>
          </div>

          {/* Search Bar (Desktop) */}
          <form onSubmit={handleSearch} className="hide-mobile" style={{ flex: 1, maxWidth: 580, position: 'relative' }}>
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search hair clips, jewellery, beauty, essentials, gadgets…"
              style={{
                width: '100%', height: 42, padding: '0 46px 0 18px', borderRadius: 999,
                border: '1.5px solid #e2e8f0', background: '#f8fafc', fontSize: 13.5,
                outline: 'none', color: '#0f172a',
              }}
            />
            <button type="submit" aria-label="Search"
              style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#111111', color: '#FBF8F1', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <Search size={15} />
            </button>
          </form>

          {/* Right Icons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {user && (
              <div ref={notifRef} style={{ position: 'relative' }}>
                <button onClick={() => setNotifOpen((o) => !o)} aria-label="Notifications"
                  style={{ position: 'relative', background: 'none', border: 'none', cursor: 'pointer', padding: 8, color: '#0F2142', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <Bell size={20} />
                  {notifCount > 0 && <span style={{ position: 'absolute', top: 3, right: 3, minWidth: 16, height: 16, borderRadius: 99, background: '#e11d48', color: '#fff', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>{notifCount}</span>}
                </button>
                {notifOpen && <NotifDropdown onClose={() => setNotifOpen(false)} />}
              </div>
            )}

            <div ref={dropRef} style={{ position: 'relative' }}>
              {user ? (
                <button onClick={() => setDropOpen((o) => !o)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '6px 8px', color: '#0F2142', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                  <User size={20} />
                  <span className="hide-mobile" style={{ fontSize: 10, fontWeight: 700, maxWidth: 68, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name?.split(' ')[0] || 'Account'}</span>
                </button>
              ) : (
                <Link to="/login" style={{ padding: '6px 8px', color: '#0F2142', textDecoration: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                  <User size={20} />
                  <span className="hide-mobile" style={{ fontSize: 10, fontWeight: 700 }}>Account</span>
                </Link>
              )}

              {dropOpen && user && (
                <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', width: 210, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 16px 40px rgba(15,33,66,0.14)', padding: 6, zIndex: 500 }}>
                  <div style={{ padding: '8px 10px', borderBottom: '1px solid #f1f5f9', marginBottom: 4 }}>
                    <p style={{ fontSize: 12.5, fontWeight: 700, color: '#0F2142', margin: 0 }}>{user.name}</p>
                    <p style={{ fontSize: 10.5, color: '#64748b', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</p>
                  </div>
                  <Link to="/profile" onClick={() => setDropOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', fontSize: 12.5, color: '#334155', textDecoration: 'none', borderRadius: 8 }}><User size={14} /> My Profile</Link>
                  <Link to="/orders" onClick={() => setDropOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', fontSize: 12.5, color: '#334155', textDecoration: 'none', borderRadius: 8 }}><Package size={14} /> My Orders</Link>
                  <Link to="/wishlist" onClick={() => setDropOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', fontSize: 12.5, color: '#334155', textDecoration: 'none', borderRadius: 8 }}><Heart size={14} /> Wishlist</Link>
                  {isStaff && (
                    <Link to="/admin/dashboard" onClick={() => setDropOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', fontSize: 12.5, color: '#2D0A4E', fontWeight: 700, textDecoration: 'none', borderRadius: 8, background: '#f5f3ff', marginTop: 2 }}><LayoutDashboard size={14} /> Store Dashboard</Link>
                  )}
                  <button onClick={async () => { setDropOpen(false); await logout(); navigate('/'); }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', fontSize: 12.5, color: '#e11d48', background: 'none', border: 'none', cursor: 'pointer', borderRadius: 8, marginTop: 2 }}>
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
              )}
            </div>

            <Link to="/wishlist" style={{ position: 'relative', padding: '6px 8px', color: '#111111', textDecoration: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
              <Heart size={20} />
              <span className="hide-mobile" style={{ fontSize: 10, fontWeight: 700 }}>Wishlist</span>
              {wishlistCount > 0 && <span style={{ position: 'absolute', top: 1, right: 2, minWidth: 16, height: 16, borderRadius: 99, background: '#111111', color: '#FBF8F1', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>{wishlistCount}</span>}
            </Link>

            <Link to="/cart" style={{ position: 'relative', padding: '6px 8px', color: '#111111', textDecoration: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
              <ShoppingBag size={20} />
              <span className="hide-mobile" style={{ fontSize: 10, fontWeight: 700 }}>Cart</span>
              {cartCount > 0 && <span style={{ position: 'absolute', top: 1, right: 2, minWidth: 16, height: 16, borderRadius: 99, background: '#2C2A27', color: '#FBF8F1', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>{cartCount}</span>}
            </Link>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <form onSubmit={handleSearch} className="show-mobile-only wrap" style={{ paddingBottom: 10 }}>
          <div style={{ position: 'relative', width: '100%' }}>
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search products, jewellery, hair clips…"
              style={{ width: '100%', height: 38, padding: '0 40px 0 14px', borderRadius: 999, border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: 13, outline: 'none' }}
            />
            <button type="submit" aria-label="Search"
              style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: '#111111', color: '#FBF8F1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Search size={14} />
            </button>
          </div>
        </form>
      </div>

      {/* Category Navigation Bar (Desktop — 100% Non-Clothing Dynamic Categories) */}
      <div className="hide-mobile" style={{ borderBottom: '1px solid #e5e7eb', background: '#fff', boxShadow: '0 2px 10px rgba(15,33,66,0.04)' }}>
        <div className="wrap" style={{ height: 48, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, position: 'relative' }}>
          <div ref={catMenuRef} style={{ display: 'flex', alignItems: 'center', gap: 20, overflow: 'visible' }}>
            <button
              onClick={() => setAllCatsOpen((o) => !o)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 18px', borderRadius: 999, border: 'none', background: '#111111', color: '#FBF8F1', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              <LayoutGrid size={14} /> All Categories <ChevronDown size={13} />
            </button>

            <Link to="/" style={{ fontSize: 13, fontWeight: pathname === '/' ? 700 : 500, color: pathname === '/' ? '#111111' : '#334155', textDecoration: 'none', whiteSpace: 'nowrap' }}>Home</Link>

            {categories.slice(0, 5).map((cat) => (
              <div
                key={cat.slug}
                style={{ position: 'relative' }}
                onMouseEnter={() => setActiveCatSlug(cat.slug)}
                onMouseLeave={() => setActiveCatSlug(null)}
              >
                <Link
                  to={`/shop?category=${cat.slug}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: search.includes(`category=${cat.slug}`) ? 700 : 500, color: '#334155', textDecoration: 'none', whiteSpace: 'nowrap', padding: '12px 0' }}
                >
                  {cat.name}
                  {cat.subcategories?.length > 0 && <ChevronDown size={12} />}
                </Link>
                {activeCatSlug === cat.slug && cat.subcategories?.length > 0 && (
                  <div style={{ position: 'absolute', left: 0, top: '100%', minWidth: 210, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 14px 36px rgba(15,33,66,0.12)', padding: 8, zIndex: 400 }}>
                    {cat.subcategories.map((sub) => (
                      <Link key={sub.slug} to={`/shop?category=${sub.slug}`}
                        style={{ display: 'block', padding: '7px 12px', fontSize: 12.5, color: '#334155', textDecoration: 'none', borderRadius: 6 }}>
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* All Categories Mega Dropdown */}
            {allCatsOpen && (
              <div style={{ position: 'absolute', left: 0, top: '100%', width: 'min(920px, calc(100vw - 32px))', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, boxShadow: '0 20px 50px rgba(15,33,66,0.16)', padding: 20, zIndex: 450, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 18 }}>
                {categories.map((cat) => (
                  <div key={cat.slug}>
                    <Link to={`/shop?category=${cat.slug}`} style={{ fontSize: 13, fontWeight: 800, color: '#111111', textDecoration: 'none', display: 'block', marginBottom: 6 }}>
                      {cat.name}
                    </Link>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {(cat.subcategories || []).map((sub) => (
                        <Link key={sub.slug} to={`/shop?category=${sub.slug}`} style={{ fontSize: 12, color: '#475569', textDecoration: 'none' }}>
                          {sub.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Link to="/shop?featured=true"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 16px', borderRadius: 999, background: '#2C2A27', color: '#FBF8F1', fontSize: 12, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            <Flame size={13} /> Special Deals
          </Link>
        </div>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 600, display: 'flex' }}>
          <div onClick={() => setMenuOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)' }} />
          <aside style={{ position: 'relative', width: 300, maxWidth: '84vw', background: '#fff', height: '100%', overflowY: 'auto', padding: 18, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 14, borderBottom: '1px solid #f1f5f9', marginBottom: 12 }}>
              <BrandLogo variant="dark" size="sm" />
              <button onClick={() => setMenuOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0F2142' }}><X size={20} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Link to="/" onClick={() => setMenuOpen(false)} style={{ padding: '10px 8px', fontWeight: 700, fontSize: 14, color: '#0F2142', textDecoration: 'none' }}>Home</Link>
              <Link to="/shop" onClick={() => setMenuOpen(false)} style={{ padding: '10px 8px', fontWeight: 700, fontSize: 14, color: '#0F2142', textDecoration: 'none' }}>Shop All Products</Link>
              <div style={{ height: 1, background: '#f1f5f9', margin: '6px 0' }} />
              <p style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#64748b', padding: '0 8px' }}>Categories</p>
              {categories.map((cat) => (
                <div key={cat.slug} style={{ padding: '4px 8px' }}>
                  <Link to={`/shop?category=${cat.slug}`} onClick={() => setMenuOpen(false)} style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: '#2D0A4E', textDecoration: 'none', padding: '4px 0' }}>
                    {cat.name}
                  </Link>
                  {cat.subcategories?.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      {cat.subcategories.slice(0, 6).map((sub) => (
                        <Link key={sub.slug} to={`/shop?category=${sub.slug}`} onClick={() => setMenuOpen(false)}
                          style={{ fontSize: 11, color: '#475569', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 999, padding: '3px 9px', textDecoration: 'none' }}>
                          {sub.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {isStaff && (
                <Link to="/admin/dashboard" onClick={() => setMenuOpen(false)} style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: '#2D0A4E', color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none', textAlign: 'center' }}>
                  Open Store Dashboard
                </Link>
              )}
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}

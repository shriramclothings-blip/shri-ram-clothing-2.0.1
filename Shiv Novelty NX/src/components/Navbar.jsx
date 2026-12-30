import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, User, Heart, ShoppingCart, Menu, ChevronDown,
  Truck, RotateCcw, ShieldCheck, Flame, X, LayoutDashboard,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import CategoryIcon from './CategoryIcon';

export default function Navbar() {
  const { config, categories } = useTenant();
  const { user, isAdmin, logout } = useAuth();
  const { cartCount, wishlistCount } = useStore();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const megaRef = useRef(null);
  const accountRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (megaRef.current && !megaRef.current.contains(e.target)) setMegaOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/shop?search=${encodeURIComponent(trimmed)}` : '/shop');
    setMobileMenuOpen(false);
  };

  const navCategories = categories.slice(0, 4);
  const moreCategories = categories.slice(4);

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#ECE9F0] shadow-[0_1px_8px_rgba(45,10,78,0.04)]">
      {/* Top Deep Plum Announcement Strip */}
      <div className="bg-[#2D0A4E] text-white text-[11px] sm:text-xs">
        <div className="snnx-container h-9 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 overflow-hidden whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Truck className="w-3.5 h-3.5 text-purple-200 shrink-0" />
              Free Shipping on Orders Above ₹{config.freeShippingThreshold}
            </span>
            <span className="hidden md:inline text-white/25">|</span>
            <span className="hidden md:inline-flex items-center gap-1.5 font-medium">
              <RotateCcw className="w-3.5 h-3.5 text-purple-200 shrink-0" />
              Easy Returns &amp; Exchange
            </span>
            <span className="hidden lg:inline text-white/25">|</span>
            <span className="hidden lg:inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-purple-200 shrink-0" />
              Trusted by 50K+ Happy Customers
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0 text-white/90">
            <Link to="/track-order" className="hover:text-white transition-colors">Track Order</Link>
            <span className="text-white/25">|</span>
            <Link to="/contact" className="hover:text-white transition-colors">Help</Link>
            {isAdmin && (
              <>
                <span className="hidden sm:inline text-white/25">|</span>
                <Link to="/admin" className="hidden sm:inline-flex items-center gap-1 text-amber-200 hover:text-white font-semibold">
                  <LayoutDashboard className="w-3 h-3" />
                  Admin
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Brand & Search Header */}
      <div className="snnx-container py-3 flex items-center justify-between gap-3 md:gap-6">
        {/* Brand Logo */}
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2D0A4E] to-[#5B21B6] flex items-center justify-center shadow-sm group-hover:scale-[1.03] transition-transform">
            <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
              <path d="M9 9.5C9 6.73858 11.2386 4.5 14 4.5C16.7614 4.5 19 6.73858 19 9.5" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M6.2 9.5H21.8L20.6 22.8C20.5 23.8 19.65 24.5 18.65 24.5H9.35C8.35 24.5 7.5 23.8 7.4 22.8L6.2 9.5Z" fill="#FFFFFF" fillOpacity="0.16" stroke="#FFFFFF" strokeWidth="1.9" strokeLinejoin="round" />
              <path d="M10.8 14.2C11.7 13.3 13 13.3 13.8 14.1L17.2 17.5C17.8 18.1 17.4 19.3 16.4 19.4L11.2 19.8" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="text-[16px] md:text-[19px] font-extrabold tracking-tight text-[#16131A]">
              {config.brandName}
            </div>
            <div className="text-[10px] md:text-[11px] font-medium text-[#6B6478] tracking-wide">
              {config.tagline}
            </div>
          </div>
        </Link>

        {/* Centered Search Bar */}
        <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-xl relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for products, hair clips, jewellery, beauty..."
            className="w-full h-11 pl-5 pr-12 rounded-full bg-[#F4F2F7] border border-transparent focus:border-[#2D0A4E]/30 focus:bg-white text-sm text-[#16131A] placeholder:text-[#787185] outline-none transition-all"
          />
          <button
            type="submit"
            aria-label="Search products"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#2D0A4E] hover:bg-[#2D0A4E] hover:text-white transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Right Action Icons */}
        <div className="flex items-center gap-1 sm:gap-2 md:gap-4 shrink-0">
          {/* Account */}
          <div className="relative" ref={accountRef}>
            <button
              onClick={() => (user ? setAccountOpen((v) => !v) : navigate('/login'))}
              className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg hover:bg-[#F7F5FA] transition-colors cursor-pointer"
            >
              <User className="w-5 h-5 text-[#16131A]" strokeWidth={1.8} />
              <span className="hidden sm:block text-[11px] font-medium text-[#3E384A]">
                {user ? user.name?.split(' ')[0] : 'Account'}
              </span>
            </button>
            {accountOpen && user && (
              <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl border border-[#ECE9F0] shadow-lg py-2 z-50">
                <div className="px-4 py-2 border-b border-[#ECE9F0]">
                  <p className="text-xs font-bold text-[#16131A] truncate">{user.name}</p>
                  <p className="text-[11px] text-[#6B6478] truncate">{user.email}</p>
                </div>
                <Link to="/profile" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-sm hover:bg-[#FAF5FF]">My Profile</Link>
                <Link to="/orders" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-sm hover:bg-[#FAF5FF]">My Orders</Link>
                <Link to="/wishlist" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-sm hover:bg-[#FAF5FF]">Wishlist</Link>
                {isAdmin && (
                  <Link to="/admin" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-sm font-semibold text-[#2D0A4E] hover:bg-[#FAF5FF]">
                    Business Admin Panel
                  </Link>
                )}
                <button
                  onClick={() => { setAccountOpen(false); logout(); navigate('/'); }}
                  className="w-full text-left px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 cursor-pointer border-t border-[#ECE9F0] mt-1"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>

          {/* Wishlist */}
          <Link to="/wishlist" className="relative flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg hover:bg-[#F7F5FA] transition-colors">
            <div className="relative">
              <Heart className="w-5 h-5 text-[#16131A]" strokeWidth={1.8} />
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#16131A] text-white text-[10px] font-bold flex items-center justify-center">
                {wishlistCount}
              </span>
            </div>
            <span className="hidden sm:block text-[11px] font-medium text-[#3E384A]">Wishlist</span>
          </Link>

          {/* Cart */}
          <Link to="/cart" className="relative flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg hover:bg-[#F7F5FA] transition-colors">
            <div className="relative">
              <ShoppingCart className="w-5 h-5 text-[#16131A]" strokeWidth={1.8} />
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#2D0A4E] text-white text-[10px] font-bold flex items-center justify-center">
                {cartCount}
              </span>
            </div>
            <span className="hidden sm:block text-[11px] font-medium text-[#3E384A]">Cart</span>
          </Link>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg hover:bg-[#F7F5FA] cursor-pointer"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Search */}
      <div className="md:hidden snnx-container pb-3">
        <form onSubmit={handleSearch} className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for products..."
            className="w-full h-10 pl-4 pr-10 rounded-full bg-[#F4F2F7] text-sm outline-none focus:ring-2 focus:ring-[#2D0A4E]/20"
          />
          <button type="submit" aria-label="Search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#2D0A4E]">
            <Search className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Desktop Category Navigation Bar */}
      <div className="hidden md:block border-t border-[#F1EEF5]">
        <div className="snnx-container h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 lg:gap-6">
            {/* All Categories Pill Button */}
            <div className="relative" ref={megaRef}>
              <button
                onClick={() => setMegaOpen((v) => !v)}
                className="inline-flex items-center gap-2 bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-xs font-semibold px-4 py-2 rounded-full transition-colors cursor-pointer"
              >
                <Menu className="w-3.5 h-3.5" />
                All Categories
              </button>

              {megaOpen && (
                <div className="absolute left-0 top-[calc(100%+10px)] w-[760px] bg-white border border-[#ECE9F0] rounded-2xl shadow-2xl p-6 z-50 grid grid-cols-2 lg:grid-cols-3 gap-5">
                  {categories.map((cat) => (
                    <div key={cat.slug} className="space-y-1.5">
                      <Link
                        to={`/shop?category=${cat.slug}`}
                        onClick={() => setMegaOpen(false)}
                        className="flex items-center gap-2 text-sm font-bold text-[#16131A] hover:text-[#2D0A4E]"
                      >
                        <CategoryIcon icon={cat.icon} slug={cat.slug} size="sm" />
                        <span className="truncate">{cat.name}</span>
                      </Link>
                      {cat.subcategories?.length > 0 && (
                        <ul className="pl-8 space-y-1">
                          {cat.subcategories.slice(0, 5).map((sub) => (
                            <li key={sub.slug}>
                              <Link
                                to={`/shop?category=${sub.slug}`}
                                onClick={() => setMegaOpen(false)}
                                className="text-xs text-[#6B6478] hover:text-[#2D0A4E] transition-colors"
                              >
                                {sub.name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Link to="/" className="text-[13px] font-semibold text-[#2D0A4E] border-b-2 border-[#2D0A4E] pb-0.5">
              Home
            </Link>

            {navCategories.map((cat) => (
              <div key={cat.slug} className="relative group">
                <Link
                  to={`/shop?category=${cat.slug}`}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#352F40] hover:text-[#2D0A4E] py-3 transition-colors"
                >
                  {cat.name.replace(' & Imitation Jewellery', ' & Imitation')}
                  {cat.subcategories?.length > 0 && <ChevronDown className="w-3.5 h-3.5 opacity-60" />}
                </Link>
                {cat.subcategories?.length > 0 && (
                  <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-150 absolute left-0 top-full w-56 bg-white border border-[#ECE9F0] rounded-xl shadow-xl py-2 z-50">
                    {cat.subcategories.map((sub) => (
                      <Link
                        key={sub.slug}
                        to={`/shop?category=${sub.slug}`}
                        className="block px-4 py-1.5 text-xs font-medium text-[#433D4F] hover:bg-[#FAF5FF] hover:text-[#2D0A4E]"
                      >
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {moreCategories.length > 0 && (
              <div className="relative group">
                <button className="inline-flex items-center gap-1 text-[13px] font-medium text-[#352F40] hover:text-[#2D0A4E] py-3 cursor-pointer">
                  More Categories
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </button>
                <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-150 absolute left-0 top-full w-60 bg-white border border-[#ECE9F0] rounded-xl shadow-xl py-2 z-50">
                  {moreCategories.map((cat) => (
                    <Link
                      key={cat.slug}
                      to={`/shop?category=${cat.slug}`}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-[#433D4F] hover:bg-[#FAF5FF] hover:text-[#2D0A4E]"
                    >
                      <CategoryIcon icon={cat.icon} slug={cat.slug} size="xs" />
                      {cat.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <Link
            to="/shop?category=special-deals&sort=popular"
            className="inline-flex items-center gap-1.5 bg-[#2D0A4E] hover:bg-[#7A1442] text-white text-xs font-semibold px-4 py-1.5 rounded-full transition-colors shrink-0"
          >
            <Flame className="w-3.5 h-3.5 text-amber-300" />
            Special Deals
          </Link>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#ECE9F0] bg-white max-h-[75vh] overflow-y-auto px-4 py-4 space-y-2">
          <Link to="/" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-semibold text-[#2D0A4E]">Home</Link>
          <Link to="/shop" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-semibold text-[#16131A]">All Products</Link>
          <div className="border-t border-[#ECE9F0] pt-2 space-y-1">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                to={`/shop?category=${cat.slug}`}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 py-2 text-sm font-medium text-[#352F40]"
              >
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="xs" />
                {cat.name}
              </Link>
            ))}
          </div>
          <div className="border-t border-[#ECE9F0] pt-3 flex flex-col gap-2">
            <Link to="/track-order" onClick={() => setMobileMenuOpen(false)} className="text-sm text-[#6B6478]">Track Order</Link>
            <Link to="/contact" onClick={() => setMobileMenuOpen(false)} className="text-sm text-[#6B6478]">Help &amp; Support</Link>
            {isAdmin && (
              <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="text-sm font-bold text-[#2D0A4E]">Business Admin Panel</Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

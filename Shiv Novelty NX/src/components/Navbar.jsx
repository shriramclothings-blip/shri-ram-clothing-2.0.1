import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, User, Heart, ShoppingCart, Menu, ChevronDown,
  Truck, RotateCcw, ShieldCheck, Flame, X, LayoutDashboard, Clock, TrendingUp,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { CatalogService } from '../services';
import { formatINR, getFinalPrice, resolveImageUrl } from '../api/client';
import { getRecentSearches, recordRecentSearch, clearRecentSearches } from '../utils/history';
import CategoryIcon from './CategoryIcon';

const POPULAR_TERMS = ['Hair Clips', 'Jewellery Sets', 'Scrunchies', 'Skincare', 'LED Lights', 'Mobile Accessories'];

export default function Navbar() {
  const { config, categories } = useTenant();
  const { user, isAdmin, logout } = useAuth();
  const { cartCount, wishlistCount } = useStore();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [recentSearches, setRecentSearches] = useState([]);
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const megaRef = useRef(null);
  const accountRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (megaRef.current && !megaRef.current.contains(e.target)) setMegaOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Debounced live autocomplete from real catalog
  useEffect(() => {
    if (!searchOpen) return;
    setRecentSearches(getRecentSearches());
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      CatalogService.getProducts({ search: trimmed, limit: 5 })
        .then((res) => setSuggestions(res.products || []))
        .catch(() => setSuggestions([]));
    }, 220);
    return () => clearTimeout(t);
  }, [query, searchOpen]);

  const handleSearch = (e, termOverride) => {
    if (e) e.preventDefault();
    const trimmed = String(termOverride ?? query).trim();
    if (trimmed) recordRecentSearch(trimmed);
    setSearchOpen(false);
    setMobileMenuOpen(false);
    navigate(trimmed ? `/search?search=${encodeURIComponent(trimmed)}` : '/shop');
  };

  const navCategories = categories.slice(0, 5);
  const moreCategories = categories.slice(5);

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#E8E4EE] shadow-[0_1px_6px_rgba(20,18,24,0.04)]">
      {/* Announcement Strip */}
      <div className="bg-[#2D0A4E] text-white text-[11px]">
        <div className="snnx-container h-8 sm:h-9 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 overflow-hidden whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Truck className="w-3.5 h-3.5 text-purple-200 shrink-0" />
              Free Shipping Above ₹{config.freeShippingThreshold}
            </span>
            <span className="hidden md:inline text-white/25">|</span>
            <span className="hidden md:inline-flex items-center gap-1.5 font-medium">
              <RotateCcw className="w-3.5 h-3.5 text-purple-200 shrink-0" />
              Easy 7-Day Returns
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
            <Link to="/faq" className="hover:text-white transition-colors">Help</Link>
            {isAdmin && (
              <>
                <span className="hidden sm:inline text-white/25">|</span>
                <Link to="/admin" className="hidden sm:inline-flex items-center gap-1 text-amber-200 hover:text-white font-bold">
                  <LayoutDashboard className="w-3 h-3" />
                  Admin
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Header */}
      <div className="snnx-container py-2.5 sm:py-3 flex items-center justify-between gap-3 md:gap-6">
        {/* Brand Identity */}
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#2D0A4E] flex items-center justify-center shadow-sm group-hover:bg-[#3D1266] transition-colors">
            <svg viewBox="0 0 28 28" className="w-5 h-5 sm:w-6 sm:h-6" fill="none" aria-hidden="true">
              <path d="M9 9.5C9 6.73858 11.2386 4.5 14 4.5C16.7614 4.5 19 6.73858 19 9.5" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M6.2 9.5H21.8L20.6 22.8C20.5 23.8 19.65 24.5 18.65 24.5H9.35C8.35 24.5 7.5 23.8 7.4 22.8L6.2 9.5Z" fill="#FFFFFF" fillOpacity="0.16" stroke="#FFFFFF" strokeWidth="1.9" strokeLinejoin="round" />
              <path d="M10.8 14.2C11.7 13.3 13 13.3 13.8 14.1L17.2 17.5C17.8 18.1 17.4 19.3 16.4 19.4L11.2 19.8" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </div>
          <div className="leading-none">
            <div className="text-[15px] sm:text-[18px] font-extrabold tracking-[-0.02em] text-[#141218]">
              {config.brandName}
            </div>
            <div className="text-[10px] font-medium text-[#665F73] mt-0.5 tracking-wide">
              {config.tagline}
            </div>
          </div>
        </Link>

        {/* Desktop Search Bar with Autocomplete Dropdown */}
        <div className="hidden md:block flex-1 max-w-2xl relative" ref={searchRef}>
          <form onSubmit={handleSearch} className="relative">
            <Search className="w-4 h-4 text-[#8F879C] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for beauty, jewellery, hair clips, gadgets, essentials..."
              className="w-full h-10 pl-10 pr-24 rounded-lg bg-[#F7F6F9] border border-[#E8E4EE] focus:border-[#2D0A4E] focus:bg-white text-[13px] text-[#141218] placeholder:text-[#8F879C] outline-none transition-all"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-20 top-1/2 -translate-y-1/2 text-[#8F879C] hover:text-[#141218] p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1 top-1/2 -translate-y-1/2 h-8 px-4 rounded-md bg-[#2D0A4E] hover:bg-[#3D1266] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Search
            </button>
          </form>

          {searchOpen && (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white rounded-xl border border-[#E8E4EE] shadow-[0_14px_40px_rgba(20,18,24,0.14)] p-4 z-50 space-y-4">
              {suggestions.length > 0 ? (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#665F73] mb-2">Matching Products</p>
                  <div className="divide-y divide-[#F1EEF5]">
                    {suggestions.map((p) => (
                      <Link
                        key={p.id}
                        to={`/product/${p.product_code || p.id}`}
                        onClick={() => { recordRecentSearch(query); setSearchOpen(false); }}
                        className="flex items-center gap-3 py-2 hover:bg-[#F8F5FC] px-2 -mx-2 rounded-lg transition-colors"
                      >
                        <img src={resolveImageUrl(p.primary_image)} alt="" className="w-10 h-10 rounded-md object-cover bg-[#F7F6F9] shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-[#141218] truncate">{p.title}</p>
                          <p className="text-[10px] text-[#665F73]">{p.category_name}</p>
                        </div>
                        <span className="text-xs font-extrabold text-[#2D0A4E] tabular-nums">{formatINR(getFinalPrice(p))}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#665F73] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Recent Searches
                    </p>
                    <button
                      type="button"
                      onClick={() => { clearRecentSearches(); setRecentSearches([]); }}
                      className="text-[10px] font-semibold text-[#7A1442] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => { setQuery(t); handleSearch(null, t); }}
                        className="px-2.5 py-1 rounded-md bg-[#F7F6F9] hover:bg-[#EFE9F6] text-xs font-medium text-[#3D3747] cursor-pointer"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#665F73] mb-2 inline-flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" /> Popular Searches
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_TERMS.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => { setQuery(term); handleSearch(null, term); }}
                      className="px-2.5 py-1 rounded-md border border-[#E8E4EE] hover:border-[#2D0A4E] text-xs font-medium text-[#141218] cursor-pointer"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <div className="relative" ref={accountRef}>
            <button
              onClick={() => (user ? setAccountOpen((v) => !v) : navigate('/login'))}
              className="flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F7F6F9] transition-colors cursor-pointer"
            >
              <User className="w-[19px] h-[19px] text-[#141218]" strokeWidth={1.8} />
              <span className="hidden sm:block text-[10px] font-semibold text-[#3D3747]">
                {user ? user.name?.split(' ')[0] : 'Account'}
              </span>
            </button>
            {accountOpen && user && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl border border-[#E8E4EE] shadow-[0_12px_36px_rgba(20,18,24,0.12)] py-2 z-50">
                <div className="px-4 py-2.5 border-b border-[#F1EEF5]">
                  <p className="text-xs font-bold text-[#141218] truncate">{user.name}</p>
                  <p className="text-[11px] text-[#665F73] truncate">{user.email}</p>
                </div>
                <Link to="/profile" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-xs font-medium hover:bg-[#F8F5FC]">Account Overview</Link>
                <Link to="/orders" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-xs font-medium hover:bg-[#F8F5FC]">My Orders</Link>
                <Link to="/wishlist" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-xs font-medium hover:bg-[#F8F5FC]">Wishlist</Link>
                <Link to="/track-order" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-xs font-medium hover:bg-[#F8F5FC]">Track Order</Link>
                {isAdmin && (
                  <Link to="/admin" onClick={() => setAccountOpen(false)} className="block px-4 py-2 text-xs font-bold text-[#2D0A4E] bg-[#F8F5FC]">
                    Business Management
                  </Link>
                )}
                <button
                  onClick={() => { setAccountOpen(false); logout(); navigate('/'); }}
                  className="w-full text-left px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer border-t border-[#F1EEF5] mt-1"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>

          <Link to="/wishlist" className="relative flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F7F6F9] transition-colors">
            <div className="relative">
              <Heart className="w-[19px] h-[19px] text-[#141218]" strokeWidth={1.8} />
              {wishlistCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#141218] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {wishlistCount}
                </span>
              )}
            </div>
            <span className="hidden sm:block text-[10px] font-semibold text-[#3D3747]">Wishlist</span>
          </Link>

          <Link to="/cart" className="relative flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F7F6F9] transition-colors">
            <div className="relative">
              <ShoppingCart className="w-[19px] h-[19px] text-[#141218]" strokeWidth={1.8} />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#2D0A4E] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </div>
            <span className="hidden sm:block text-[10px] font-semibold text-[#3D3747]">Cart</span>
          </Link>

          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg hover:bg-[#F7F6F9] cursor-pointer"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Search Bar */}
      <div className="md:hidden snnx-container pb-2.5">
        <form onSubmit={handleSearch} className="relative">
          <Search className="w-4 h-4 text-[#8F879C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products, categories..."
            className="w-full h-9 pl-9 pr-16 rounded-lg bg-[#F7F6F9] border border-[#E8E4EE] text-xs outline-none focus:border-[#2D0A4E]"
          />
          <button type="submit" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 px-3 rounded-md bg-[#2D0A4E] text-white text-[11px] font-bold">
            Go
          </button>
        </form>
      </div>

      {/* Desktop Category Bar */}
      <div className="hidden md:block border-t border-[#F1EEF5]">
        <div className="snnx-container h-11 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 lg:gap-6 min-w-0">
            <div className="relative" ref={megaRef}>
              <button
                onClick={() => setMegaOpen((v) => !v)}
                className="inline-flex items-center gap-2 bg-[#2D0A4E] hover:bg-[#3D1266] text-white text-xs font-bold px-3.5 py-1.5 rounded-md transition-colors cursor-pointer shrink-0"
              >
                <Menu className="w-3.5 h-3.5" />
                All Categories
              </button>

              {megaOpen && (
                <div className="absolute left-0 top-[calc(100%+10px)] w-[min(92vw,840px)] bg-white border border-[#E8E4EE] rounded-xl shadow-[0_16px_48px_rgba(20,18,24,0.16)] p-6 z-50 grid grid-cols-2 lg:grid-cols-4 gap-5 snnx-fade-in">
                  {categories.map((cat) => (
                    <div key={cat.slug} className="space-y-1.5">
                      <Link
                        to={`/shop?category=${cat.slug}`}
                        onClick={() => setMegaOpen(false)}
                        className="flex items-center gap-2 text-xs font-extrabold text-[#141218] hover:text-[#2D0A4E]"
                      >
                        <CategoryIcon icon={cat.icon} slug={cat.slug} size="xs" />
                        <span className="truncate">{cat.name}</span>
                      </Link>
                      {cat.subcategories?.length > 0 && (
                        <ul className="pl-8 space-y-1">
                          {cat.subcategories.slice(0, 6).map((sub) => (
                            <li key={sub.slug}>
                              <Link
                                to={`/shop?category=${sub.slug}`}
                                onClick={() => setMegaOpen(false)}
                                className="text-[11px] text-[#665F73] hover:text-[#2D0A4E] transition-colors"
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

            <Link to="/" className="text-xs font-bold text-[#2D0A4E] hover:text-[#7A1442] shrink-0">Home</Link>

            {navCategories.map((cat) => (
              <div key={cat.slug} className="relative group shrink-0">
                <Link
                  to={`/shop?category=${cat.slug}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#3D3747] hover:text-[#2D0A4E] py-3 transition-colors"
                >
                  {cat.name.replace(' & Imitation Jewellery', ' & Imitation')}
                  {cat.subcategories?.length > 0 && <ChevronDown className="w-3 h-3 opacity-50" />}
                </Link>
                {cat.subcategories?.length > 0 && (
                  <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-150 absolute left-0 top-full w-56 bg-white border border-[#E8E4EE] rounded-lg shadow-xl py-2 z-50">
                    {cat.subcategories.map((sub) => (
                      <Link
                        key={sub.slug}
                        to={`/shop?category=${sub.slug}`}
                        className="block px-4 py-1.5 text-xs font-medium text-[#3D3747] hover:bg-[#F8F5FC] hover:text-[#2D0A4E]"
                      >
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {moreCategories.length > 0 && (
              <div className="relative group shrink-0">
                <button className="inline-flex items-center gap-1 text-xs font-semibold text-[#3D3747] hover:text-[#2D0A4E] py-3 cursor-pointer">
                  More <ChevronDown className="w-3 h-3 opacity-50" />
                </button>
                <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-150 absolute left-0 top-full w-60 bg-white border border-[#E8E4EE] rounded-lg shadow-xl py-2 z-50">
                  {moreCategories.map((cat) => (
                    <Link
                      key={cat.slug}
                      to={`/shop?category=${cat.slug}`}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-[#3D3747] hover:bg-[#F8F5FC] hover:text-[#2D0A4E]"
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
            to="/deals"
            className="inline-flex items-center gap-1.5 bg-[#7A1442] hover:bg-[#6B113A] text-white text-xs font-bold px-3.5 py-1.5 rounded-md transition-colors shrink-0"
          >
            <Flame className="w-3.5 h-3.5 text-amber-200" />
            Special Deals
          </Link>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#E8E4EE] bg-white max-h-[75vh] overflow-y-auto px-4 py-4 space-y-2">
          <div className="grid grid-cols-2 gap-2 pb-2">
            <Link to="/shop" onClick={() => setMobileMenuOpen(false)} className="snnx-btn-outline !py-2.5 !text-xs">All Products</Link>
            <Link to="/deals" onClick={() => setMobileMenuOpen(false)} className="snnx-btn-primary !py-2.5 !text-xs !bg-[#7A1442]">Special Deals</Link>
          </div>
          <div className="border-t border-[#F1EEF5] pt-2 space-y-1">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                to={`/shop?category=${cat.slug}`}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 py-2 text-sm font-medium text-[#141218]"
              >
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="xs" />
                {cat.name}
              </Link>
            ))}
          </div>
          <div className="border-t border-[#F1EEF5] pt-3 grid grid-cols-2 gap-2 text-xs font-semibold text-[#5E5869]">
            <Link to="/track-order" onClick={() => setMobileMenuOpen(false)}>Track Order</Link>
            <Link to="/about" onClick={() => setMobileMenuOpen(false)}>About Us</Link>
            <Link to="/faq" onClick={() => setMobileMenuOpen(false)}>Help &amp; FAQs</Link>
            <Link to="/contact" onClick={() => setMobileMenuOpen(false)}>Contact Us</Link>
          </div>
          {isAdmin && (
            <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="block pt-2 border-t border-[#F1EEF5] text-sm font-bold text-[#2D0A4E]">
              Business Management
            </Link>
          )}
        </div>
      )}
    </header>
  );
}

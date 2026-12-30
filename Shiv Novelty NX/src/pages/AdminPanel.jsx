import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard, Package, Boxes, Layers, ShoppingBag, Users, Tag, Image as ImageIcon,
  MessageSquare, Settings, Plus, Trash2, Edit3, Search, Menu, X, Eye,
  Building2, Star, UploadCloud, FileText,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { AdminService, TenantService } from '../services';
import { TENANT_CONFIG } from '../configuration/tenantConfig';
import { formatINR, resolveImageUrl } from '../api/client';
import ProductFormModal from '../components/ProductFormModal';
import OrderDocsCentre from '../components/OrderDocsCentre';
import SeoHead from '../components/SeoHead';

const NAV = [
  { id: 'overview', label: 'Overview & Analytics', Icon: LayoutDashboard },
  { id: 'order-docs', label: 'Order & Docs Centre', Icon: FileText },
  { id: 'products', label: 'Products', Icon: Package },
  { id: 'inventory', label: 'Inventory', Icon: Boxes },
  { id: 'categories', label: 'Categories', Icon: Layers },
  { id: 'orders', label: 'Orders', Icon: ShoppingBag },
  { id: 'customers', label: 'Customers', Icon: Users },
  { id: 'coupons', label: 'Coupons & Offers', Icon: Tag },
  { id: 'banners', label: 'Banners & CMS', Icon: ImageIcon },
  { id: 'reviews', label: 'Reviews', Icon: MessageSquare },
  { id: 'settings', label: 'Settings & AI', Icon: Settings },
];

export default function AdminPanel() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const { config, refreshCategories } = useTenant();
  const [tab, setTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [period, setPeriod] = useState('30d');

  const [products, setProducts] = useState([]);
  const [prodSearch, setProdSearch] = useState('');
  const [modalProductId, setModalProductId] = useState(undefined); // undefined=closed, null=create, id=edit

  const [categories, setCategories] = useState([]);
  const [newCategory, setNewCategory] = useState({ name: '', slug: '', parent_id: '', description: '' });

  const [orders, setOrders] = useState([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [customers, setCustomers] = useState([]);
  const [custSearch, setCustSearch] = useState('');

  const [coupons, setCoupons] = useState([]);
  const [newCoupon, setNewCoupon] = useState({ code: '', type: 'percent', value: '', min_order_amount: '0', max_uses: '', expires_at: '' });

  const [banners, setBanners] = useState([]);
  const [bannerForm, setBannerForm] = useState({ heading: '', subheading: '', cta_text: 'Shop Now', cta_link: '/shop', banner_slot: 'hero', file: null });

  const [reviews, setReviews] = useState([]);

  const [bizForm, setBizForm] = useState({
    name: config.shortName,
    tagline: config.tagline,
    supportEmail: config.supportEmail,
    supportPhone: config.supportPhone,
    address: config.businessAddress || '',
    assistantName: config.assistantName,
    freeShippingThreshold: String(config.freeShippingThreshold),
    siteTitle: config.seo?.siteTitle || '',
    metaDescription: config.seo?.metaDescription || '',
  });

  const loadData = async (activeTab) => {
    try {
      if (activeTab === 'overview') {
        const [st, an] = await Promise.allSettled([AdminService.getStats(), AdminService.getAnalytics(period)]);
        if (st.status === 'fulfilled') setStats(st.value);
        if (an.status === 'fulfilled') setAnalytics(an.value);
      }
      if (activeTab === 'products' || activeTab === 'inventory') {
        const [pr, ct] = await Promise.all([
          AdminService.getProducts({ limit: 100, search: prodSearch || undefined }),
          AdminService.getCategories(),
        ]);
        setProducts(pr.products || []);
        setCategories(Array.isArray(ct) ? ct : []);
      }
      if (activeTab === 'categories') setCategories(await AdminService.getCategories());
      if (activeTab === 'orders') {
        const res = await AdminService.getOrders({ limit: 100, status: orderStatusFilter || undefined, search: orderSearch || undefined });
        setOrders(res.orders || []);
      }
      if (activeTab === 'customers') {
        const res = await AdminService.getUsers({ limit: 100, search: custSearch || undefined });
        setCustomers(res.users || []);
      }
      if (activeTab === 'coupons') setCoupons(await AdminService.getCoupons());
      if (activeTab === 'banners') setBanners(await AdminService.getBanners());
      if (activeTab === 'reviews') {
        const res = await AdminService.getAdminReviews({ limit: 50 });
        setReviews(res.reviews || []);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load data');
    }
  };

  useEffect(() => {
    if (isAdmin) loadData(tab);
  }, [tab, isAdmin, period, orderStatusFilter]);

  if (authLoading) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center">
        <div className="snnx-spinner" />
      </main>
    );
  }

  // Never expose any admin access UI or references to non-admin users / guests
  if (!user || !isAdmin) {
    return (
      <main className="snnx-container py-24 text-center">
        <SeoHead title="Page Not Found" />
        <h1 className="text-4xl font-extrabold text-[#16131A]">404</h1>
        <p className="text-sm text-[#6B6478] mt-2">The page you are looking for does not exist or has been moved.</p>
        <Link to="/" className="mt-6 inline-block bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-xs font-bold px-6 py-3 rounded-full">
          Back to Home
        </Link>
      </main>
    );
  }

  const lowStockProducts = products.filter((p) => Number(p.total_stock || 0) <= 5);

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      await AdminService.createCategory({
        name: newCategory.name.trim(),
        slug: (newCategory.slug || newCategory.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-'),
        parent_id: newCategory.parent_id ? Number(newCategory.parent_id) : null,
        description: newCategory.description,
      });
      toast.success('Category created!');
      setNewCategory({ name: '', slug: '', parent_id: '', description: '' });
      loadData('categories');
      refreshCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create category');
    }
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      await AdminService.createCoupon({
        code: newCoupon.code,
        discount_percent: newCoupon.type === 'percent' ? Number(newCoupon.value) : null,
        discount_flat: newCoupon.type === 'flat' ? Number(newCoupon.value) : null,
        min_order_amount: Number(newCoupon.min_order_amount || 0),
        max_uses: newCoupon.max_uses ? Number(newCoupon.max_uses) : null,
        expires_at: newCoupon.expires_at || null,
      });
      toast.success('Coupon created!');
      setNewCoupon({ code: '', type: 'percent', value: '', min_order_amount: '0', max_uses: '', expires_at: '' });
      loadData('coupons');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create coupon');
    }
  };

  const handleCreateBanner = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('heading', bannerForm.heading);
      fd.append('subheading', bannerForm.subheading);
      fd.append('cta_text', bannerForm.cta_text);
      fd.append('cta_link', bannerForm.cta_link);
      fd.append('banner_slot', bannerForm.banner_slot);
      if (bannerForm.file) fd.append('desktop', bannerForm.file);
      await AdminService.createBanner(fd);
      toast.success('Banner uploaded!');
      setBannerForm({ heading: '', subheading: '', cta_text: 'Shop Now', cta_link: '/shop', banner_slot: 'hero', file: null });
      loadData('banners');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload banner');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await TenantService.updateConfig({
        name: bizForm.name,
        phone: bizForm.supportPhone,
        email: bizForm.supportEmail,
        address: bizForm.address,
        branding: {
          tagline: bizForm.tagline,
          supportEmail: bizForm.supportEmail,
          supportPhone: bizForm.supportPhone,
          freeShippingThreshold: Number(bizForm.freeShippingThreshold || 499),
        },
        chatbot_config: { assistantName: bizForm.assistantName },
        seo_config: { siteTitle: bizForm.siteTitle, metaDescription: bizForm.metaDescription },
      });
      toast.success('Business, SEO & AI settings saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/10">
        <p className="text-[10px] font-bold uppercase tracking-widest text-purple-200">Tenant Admin</p>
        <p className="text-base font-extrabold text-white truncate">{config.shortName}</p>
        <p className="text-[10px] text-white/55 truncate mt-0.5">{user.email}</p>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => { setTab(id); setSidebarOpen(false); }}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              tab === id ? 'bg-white text-[#2D0A4E] shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </nav>
      <div className="p-4 border-t border-white/10 text-[10px] text-white/55 space-y-1">
        <p className="flex items-center gap-1 text-amber-200 font-bold"><Building2 className="w-3 h-3" /> {TENANT_CONFIG.technologyPartner}</p>
        <Link to="/" className="block text-purple-200 hover:text-white font-semibold pt-1">← Back to Storefront</Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-110px)] flex bg-[#F7F5FA]">
      <SeoHead title="Business Admin Console" />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-[#2D0A4E] shrink-0 sticky top-[110px] h-[calc(100vh-110px)]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-[#2D0A4E] h-full shadow-2xl">
            <button onClick={() => setSidebarOpen(false)} className="absolute top-3 right-3 text-white p-1 cursor-pointer"><X className="w-5 h-5" /></button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-xl bg-white border border-[#ECE9F0] cursor-pointer" aria-label="Open menu">
              <Menu className="w-5 h-5 text-[#2D0A4E]" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#16131A]">
                {NAV.find((n) => n.id === tab)?.label}
              </h1>
              <p className="text-xs text-[#6B6478]">Strictly isolated workspace for {config.shortName}</p>
            </div>
          </div>
          {(tab === 'products' || tab === 'overview' || tab === 'inventory') && (
            <button
              onClick={() => setModalProductId(null)}
              className="inline-flex items-center gap-1.5 bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-xs font-bold px-5 py-2.5 rounded-full shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Product
            </button>
          )}
        </div>

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="flex gap-2">
              {['7d', '30d', '90d'].map((p) => (
                <button key={p} onClick={() => setPeriod(p)} className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${period === p ? 'bg-[#2D0A4E] text-white' : 'bg-white border border-[#ECE9F0]'}`}>
                  Last {p}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Revenue', val: formatINR(stats?.totalRevenue || 0) },
                { label: 'Total Orders', val: stats?.totalOrders ?? 0 },
                { label: 'Active Products', val: stats?.totalProducts ?? 0 },
                { label: 'Customers', val: stats?.totalUsers ?? 0 },
              ].map((c) => (
                <div key={c.label} className="p-5 rounded-2xl bg-white border border-[#ECE9F0]">
                  <p className="text-xs font-semibold text-[#6B6478]">{c.label}</p>
                  <p className="text-2xl font-extrabold text-[#16131A] mt-1">{c.val}</p>
                </div>
              ))}
            </div>
            {analytics?.recent_orders?.length > 0 && (
              <div className="p-5 rounded-2xl bg-white border border-[#ECE9F0]">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-extrabold">Recent Orders</h2>
                  <button onClick={() => setTab('order-docs')} className="text-xs font-bold text-[#0F2142] hover:underline cursor-pointer">Open Order &amp; Docs Centre →</button>
                </div>
                <div className="divide-y divide-[#F1EEF5] text-xs">
                  {analytics.recent_orders.slice(0, 6).map((o) => (
                    <div key={o.order_id} className="py-2.5 flex items-center justify-between gap-2">
                      <span className="font-bold">#{o.order_id} · {o.full_name}</span>
                      <span className="text-[#6B6478] uppercase">{o.status}</span>
                      <span className="font-extrabold">{formatINR(o.total)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ORDER & DOCUMENTATION CENTRE */}
        {tab === 'order-docs' && <OrderDocsCentre />}

        {/* PRODUCTS */}
        {tab === 'products' && (
          <div className="space-y-4">
            <form onSubmit={(e) => { e.preventDefault(); loadData('products'); }} className="flex gap-2">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#8E8799] absolute left-3 top-1/2 -translate-y-1/2" />
                <input value={prodSearch} onChange={(e) => setProdSearch(e.target.value)} placeholder="Search title, SKU, barcode, product code..." className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#DCD7E5] bg-white text-xs outline-none focus:border-[#2D0A4E]" />
              </div>
              <button type="submit" className="px-4 h-10 rounded-xl bg-white border border-[#DCD7E5] text-xs font-bold cursor-pointer">Search</button>
            </form>

            <div className="bg-white rounded-2xl border border-[#ECE9F0] overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF8FC] text-[#5B5566] uppercase">
                  <tr>
                    <th className="p-3.5">Product</th>
                    <th className="p-3.5">SKU / HSN</th>
                    <th className="p-3.5">Category</th>
                    <th className="p-3.5">Price</th>
                    <th className="p-3.5">Stock</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1EEF5]">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAF8FC]">
                      <td className="p-3.5">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <img src={resolveImageUrl(p.primary_image)} alt="" className="w-11 h-11 rounded-lg object-cover bg-[#F4F2F7] shrink-0" />
                          <div className="min-w-0">
                            <p className="font-bold text-[#16131A] truncate max-w-[220px]">{p.title}</p>
                            <p className="text-[10px] text-[#787185] uppercase">{p.product_type || 'individual'} {p.is_trending ? '· Trending' : ''}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 text-[#5B5566]">
                        <p className="font-semibold">{p.sku || p.product_code || '—'}</p>
                        <p className="text-[10px]">{p.hsn_code ? `HSN: ${p.hsn_code}` : ''}</p>
                      </td>
                      <td className="p-3.5 text-[#5B5566]">{p.category_name || '—'}</td>
                      <td className="p-3.5 font-extrabold">{formatINR(p.price)}</td>
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          Number(p.total_stock || 0) <= 0 ? 'bg-rose-100 text-rose-700' :
                          Number(p.total_stock || 0) <= 5 ? 'bg-amber-100 text-amber-800' :
                          'bg-emerald-100 text-emerald-700'
                        }`}>
                          {p.total_stock ?? 0} units
                        </span>
                      </td>
                      <td className="p-3.5 uppercase font-bold text-[10px] text-[#2D0A4E]">{p.status}</td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <button onClick={() => setModalProductId(p.id)} className="p-1.5 text-[#2D0A4E] hover:bg-[#F3EBF9] rounded-lg cursor-pointer" title="Edit"><Edit3 className="w-4 h-4" /></button>
                        <button onClick={async () => { if (!confirm('Delete this product?')) return; await AdminService.deleteProduct(p.id); loadData('products'); toast.success('Deleted'); }} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer ml-1" title="Delete"><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                  {products.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-[#6B6478]">
                        No products yet. Click <strong>+ Add Product</strong> to upload photos, SKU, HSN, variants &amp; specs!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* INVENTORY */}
        {tab === 'inventory' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-white border border-[#ECE9F0]"><p className="text-xs text-[#6B6478]">Total SKUs</p><p className="text-2xl font-extrabold">{products.length}</p></div>
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200"><p className="text-xs text-amber-800 font-semibold">Low Stock (≤5)</p><p className="text-2xl font-extrabold text-amber-900">{lowStockProducts.length}</p></div>
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200"><p className="text-xs text-rose-700 font-semibold">Out of Stock</p><p className="text-2xl font-extrabold text-rose-800">{products.filter((p) => Number(p.total_stock || 0) <= 0).length}</p></div>
            </div>
            <div className="bg-white rounded-2xl border border-[#ECE9F0] divide-y divide-[#F1EEF5]">
              {products.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <img src={resolveImageUrl(p.primary_image)} alt="" className="w-10 h-10 rounded-lg object-cover bg-[#F4F2F7]" />
                    <div className="min-w-0"><p className="font-bold truncate">{p.title}</p><p className="text-[#787185]">{p.sku || p.product_code || 'No SKU'} · {p.variant_count || 0} variants</p></div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-extrabold">{p.total_stock ?? 0} in stock</span>
                    <button onClick={() => setModalProductId(p.id)} className="px-3 py-1.5 rounded-full bg-[#F3EBF9] text-[#2D0A4E] font-bold cursor-pointer">Update Stock</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CATEGORIES */}
        {tab === 'categories' && (
          <div className="space-y-5">
            <form onSubmit={handleCreateCategory} className="p-5 rounded-2xl bg-white border border-[#ECE9F0] grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input required placeholder="Category / Subcategory Name" value={newCategory.name} onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <input placeholder="Slug (auto if blank)" value={newCategory.slug} onChange={(e) => setNewCategory({ ...newCategory, slug: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <select value={newCategory.parent_id} onChange={(e) => setNewCategory({ ...newCategory, parent_id: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-xs">
                <option value="">Main Category</option>
                {categories.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>Sub of: {c.name}</option>)}
              </select>
              <button type="submit" className="h-10 bg-[#2D0A4E] text-white text-xs font-bold rounded-full cursor-pointer">+ Add Category</button>
            </form>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {categories.map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl border border-[#ECE9F0] bg-white flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-[#16131A]">{c.name}</p>
                    <p className="text-[#787185]">/{c.slug} · {c.parent_id ? 'Subcategory' : 'Main'}</p>
                  </div>
                  <button onClick={async () => { if (!confirm(`Delete "${c.name}"?`)) return; await AdminService.deleteCategory(c.id); loadData('categories'); refreshCategories(); toast.success('Deleted'); }} className="text-rose-500 p-1.5 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ORDERS */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Search Order ID, customer, mobile..." className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] bg-white text-xs w-64" />
              <select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)} className="h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-xs">
                <option value="">All Statuses</option>
                {['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button onClick={() => loadData('orders')} className="px-4 h-10 rounded-xl bg-[#2D0A4E] text-white text-xs font-bold cursor-pointer">Filter</button>
            </div>
            <div className="bg-white rounded-2xl border border-[#ECE9F0] overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF8FC] text-[#5B5566] uppercase">
                  <tr><th className="p-3.5">Order ID</th><th className="p-3.5">Customer</th><th className="p-3.5">Total</th><th className="p-3.5">Status</th><th className="p-3.5 text-right">Details</th></tr>
                </thead>
                <tbody className="divide-y divide-[#F1EEF5]">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="p-3.5 font-extrabold">#{o.order_id}</td>
                      <td className="p-3.5">{o.full_name} · {o.mobile}</td>
                      <td className="p-3.5 font-bold">{formatINR(o.total)}</td>
                      <td className="p-3.5">
                        <select value={o.status} onChange={async (e) => { await AdminService.updateOrderStatus(o.id, e.target.value); loadData('orders'); toast.success('Order updated'); }} className="h-8 px-2 rounded border border-[#DCD7E5] bg-white text-xs font-semibold">
                          {['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'].map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                      <td className="p-3.5 text-right">
                        <button onClick={() => setSelectedOrder(o)} className="inline-flex items-center gap-1 text-[#2D0A4E] font-bold cursor-pointer"><Eye className="w-3.5 h-3.5" /> View</button>
                      </td>
                    </tr>
                  ))}
                  {orders.length === 0 && <tr><td colSpan={5} className="p-10 text-center text-[#6B6478]">No orders yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CUSTOMERS */}
        {tab === 'customers' && (
          <div className="space-y-4">
            <form onSubmit={(e) => { e.preventDefault(); loadData('customers'); }} className="flex gap-2">
              <input value={custSearch} onChange={(e) => setCustSearch(e.target.value)} placeholder="Search customer name, email, phone..." className="h-10 px-3.5 rounded-xl border border-[#DCD7E5] bg-white text-xs w-72" />
              <button type="submit" className="px-4 h-10 rounded-xl bg-[#2D0A4E] text-white text-xs font-bold cursor-pointer">Search</button>
            </form>
            <div className="bg-white rounded-2xl border border-[#ECE9F0] overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF8FC] text-[#5B5566] uppercase">
                  <tr><th className="p-3.5">Customer</th><th className="p-3.5">Email / Phone</th><th className="p-3.5">Orders</th><th className="p-3.5">Spend</th><th className="p-3.5 text-right">Access</th></tr>
                </thead>
                <tbody className="divide-y divide-[#F1EEF5]">
                  {customers.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3.5 font-bold">{u.name}</td>
                      <td className="p-3.5 text-[#6B6478]">{u.email} {u.phone ? `· ${u.phone}` : ''}</td>
                      <td className="p-3.5">{u.total_orders || 0}</td>
                      <td className="p-3.5 font-bold">{formatINR(u.total_spend || 0)}</td>
                      <td className="p-3.5 text-right">
                        <button onClick={async () => { await AdminService.toggleBanUser(u.id); loadData('customers'); toast.success('Updated'); }} className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${u.is_banned ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {u.is_banned ? 'Unban' : 'Ban'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* COUPONS */}
        {tab === 'coupons' && (
          <div className="space-y-5">
            <form onSubmit={handleCreateCoupon} className="p-5 rounded-2xl bg-white border border-[#ECE9F0] grid grid-cols-2 sm:grid-cols-6 gap-3">
              <input required placeholder="CODE" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <select value={newCoupon.type} onChange={(e) => setNewCoupon({ ...newCoupon, type: e.target.value })} className="h-10 px-2 rounded-xl border border-[#DCD7E5] bg-white text-xs">
                <option value="percent">% Off</option>
                <option value="flat">Flat ₹ Off</option>
              </select>
              <input required type="number" placeholder="Value" value={newCoupon.value} onChange={(e) => setNewCoupon({ ...newCoupon, value: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <input type="number" placeholder="Min Order ₹" value={newCoupon.min_order_amount} onChange={(e) => setNewCoupon({ ...newCoupon, min_order_amount: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <input type="number" placeholder="Max Uses" value={newCoupon.max_uses} onChange={(e) => setNewCoupon({ ...newCoupon, max_uses: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <button type="submit" className="h-10 bg-[#2D0A4E] text-white text-xs font-bold rounded-full cursor-pointer">Create</button>
            </form>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {coupons.map((c) => (
                <div key={c.id} className="p-4 rounded-xl border border-[#ECE9F0] bg-white flex items-center justify-between text-xs">
                  <div>
                    <p className="font-extrabold text-[#2D0A4E] text-sm">{c.code}</p>
                    <p className="text-[#6B6478]">{c.discount_percent ? `${c.discount_percent}% OFF` : formatINR(c.discount_flat)} · Min {formatINR(c.min_order_amount)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={async () => { await AdminService.toggleCoupon(c.id); loadData('coupons'); }} className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${c.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>{c.is_active ? 'Active' : 'Paused'}</button>
                    <button onClick={async () => { await AdminService.deleteCoupon(c.id); loadData('coupons'); }} className="text-rose-500 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* BANNERS */}
        {tab === 'banners' && (
          <div className="space-y-5">
            <form onSubmit={handleCreateBanner} className="p-5 rounded-2xl bg-white border border-[#ECE9F0] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input placeholder="Heading" value={bannerForm.heading} onChange={(e) => setBannerForm({ ...bannerForm, heading: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <input placeholder="Subheading" value={bannerForm.subheading} onChange={(e) => setBannerForm({ ...bannerForm, subheading: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <input placeholder="CTA Link (e.g. /shop?category=jewellery-imitation)" value={bannerForm.cta_link} onChange={(e) => setBannerForm({ ...bannerForm, cta_link: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] text-xs" />
              <select value={bannerForm.banner_slot} onChange={(e) => setBannerForm({ ...bannerForm, banner_slot: e.target.value })} className="h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-xs">
                <option value="hero">Hero Carousel Banner</option>
                <option value="mid">Mid Promo Banner</option>
              </select>
              <label className="sm:col-span-2 flex items-center justify-center gap-2 h-12 border-2 border-dashed border-[#C7B8DB] rounded-xl cursor-pointer text-xs font-bold text-[#2D0A4E]">
                <UploadCloud className="w-4 h-4" />
                {bannerForm.file ? bannerForm.file.name : 'Upload Banner Image (Desktop)'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setBannerForm({ ...bannerForm, file: e.target.files?.[0] || null })} />
              </label>
              <button type="submit" className="sm:col-span-2 h-10 bg-[#2D0A4E] text-white text-xs font-bold rounded-full cursor-pointer">Upload &amp; Publish Banner</button>
            </form>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {banners.map((b) => (
                <div key={b.id} className="rounded-2xl border border-[#ECE9F0] bg-white overflow-hidden">
                  {b.desktop_image && <img src={resolveImageUrl(b.desktop_image)} alt="" className="w-full h-36 object-cover" />}
                  <div className="p-3.5 flex items-center justify-between text-xs">
                    <div><p className="font-bold">{b.heading || 'Banner'}</p><p className="text-[#787185] uppercase">{b.banner_slot}</p></div>
                    <button onClick={async () => { await AdminService.deleteBanner(b.id); loadData('banners'); }} className="text-rose-500 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* REVIEWS */}
        {tab === 'reviews' && (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div key={r.id} className="p-4 rounded-2xl bg-white border border-[#ECE9F0] flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2"><span className="font-bold">{r.user_name}</span><span className="inline-flex items-center gap-0.5 text-[#2D0A4E] font-bold">{r.rating} <Star className="w-3 h-3 fill-amber-400 text-amber-400" /></span><span className="text-[#787185]">on {r.product_title}</span></div>
                  <p className="text-[#4A4356]">{r.comment}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={async () => { await AdminService.updateReview(r.id, { is_hidden: !r.is_hidden }); loadData('reviews'); }} className="px-3 py-1 rounded-full bg-[#F3EBF9] text-[#2D0A4E] font-bold cursor-pointer">{r.is_hidden ? 'Show' : 'Hide'}</button>
                  <button onClick={async () => { await AdminService.deleteReview(r.id); loadData('reviews'); }} className="text-rose-500 p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
            {reviews.length === 0 && <div className="p-10 rounded-2xl bg-white border border-dashed border-[#D8D1E3] text-center text-xs text-[#6B6478]">No customer reviews yet.</div>}
          </div>
        )}

        {/* SETTINGS & AI */}
        {tab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="max-w-2xl p-6 rounded-2xl bg-white border border-[#ECE9F0] space-y-4">
            <h2 className="text-base font-extrabold">Business Identity, SEO &amp; AI Chatbot</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <input value={bizForm.name} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} placeholder="Business Name" className="h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input value={bizForm.tagline} onChange={(e) => setBizForm({ ...bizForm, tagline: e.target.value })} placeholder="Tagline" className="h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input value={bizForm.supportEmail} onChange={(e) => setBizForm({ ...bizForm, supportEmail: e.target.value })} placeholder="Support Email" className="h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input value={bizForm.supportPhone} onChange={(e) => setBizForm({ ...bizForm, supportPhone: e.target.value })} placeholder="Support Phone" className="h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input type="number" value={bizForm.freeShippingThreshold} onChange={(e) => setBizForm({ ...bizForm, freeShippingThreshold: e.target.value })} placeholder="Free Shipping Above (₹)" className="sm:col-span-2 h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input value={bizForm.address} onChange={(e) => setBizForm({ ...bizForm, address: e.target.value })} placeholder="Business Address" className="sm:col-span-2 h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input value={bizForm.assistantName} onChange={(e) => setBizForm({ ...bizForm, assistantName: e.target.value })} placeholder="AI Assistant Name" className="sm:col-span-2 h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <input value={bizForm.siteTitle} onChange={(e) => setBizForm({ ...bizForm, siteTitle: e.target.value })} placeholder="SEO Site Title" className="sm:col-span-2 h-10 px-3.5 rounded-xl border border-[#DCD7E5]" />
              <textarea rows={2} value={bizForm.metaDescription} onChange={(e) => setBizForm({ ...bizForm, metaDescription: e.target.value })} placeholder="SEO Meta Description" className="sm:col-span-2 p-3 rounded-xl border border-[#DCD7E5]" />
            </div>
            <button type="submit" className="bg-[#2D0A4E] text-white text-sm font-bold px-6 py-2.5 rounded-full cursor-pointer">Save Settings</button>
          </form>
        )}
      </main>

      {/* Product Create / Edit Modal */}
      {modalProductId !== undefined && (
        <ProductFormModal
          productId={modalProductId}
          categories={categories}
          onClose={() => setModalProductId(undefined)}
          onSaved={() => loadData(tab)}
        />
      )}

      {/* Admin Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#ECE9F0] pb-3">
              <h3 className="text-base font-extrabold">Order #{selectedOrder.order_id}</h3>
              <button onClick={() => setSelectedOrder(null)} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-xs space-y-1 text-[#4A4356]">
              <p className="font-bold text-[#16131A]">{selectedOrder.full_name} · {selectedOrder.mobile}</p>
              <p>{selectedOrder.address}, {selectedOrder.city}, {selectedOrder.state} - {selectedOrder.pincode}</p>
              <p>Payment: <strong className="uppercase">{selectedOrder.payment_method}</strong> ({selectedOrder.payment_status})</p>
            </div>
            <div className="divide-y divide-[#F1EEF5] border border-[#ECE9F0] rounded-xl overflow-hidden text-xs">
              {(selectedOrder.items || []).map((it, i) => (
                <div key={i} className="p-3 flex justify-between gap-2">
                  <span>{it.title} × {it.quantity} ({[it.color, it.size].filter(Boolean).join('/') || 'Std'})</span>
                  <span className="font-bold">{formatINR(it.price * it.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between text-sm font-extrabold pt-2 border-t border-[#ECE9F0]">
              <span>Grand Total</span><span>{formatINR(selectedOrder.total)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

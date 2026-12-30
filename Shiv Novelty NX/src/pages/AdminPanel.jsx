import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard, Package, Layers, ShoppingBag, Users, Tag, Settings, Plus, Trash2, ShieldAlert,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { AdminService, TenantService } from '../services';
import { formatINR } from '../api/client';
import { PRODUCT_TYPES } from '../configuration/tenantConfig';
import SeoHead from '../components/SeoHead';

const TABS = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'products', label: 'Products', Icon: Package },
  { id: 'categories', label: 'Categories', Icon: Layers },
  { id: 'orders', label: 'Orders', Icon: ShoppingBag },
  { id: 'customers', label: 'Customers', Icon: Users },
  { id: 'coupons', label: 'Coupons', Icon: Tag },
  { id: 'settings', label: 'Settings & AI', Icon: Settings },
];

export default function AdminPanel() {
  const { user, isAdmin } = useAuth();
  const { config, rawCategories, refreshCategories } = useTenant();
  const [tab, setTab] = useState('overview');

  const [stats, setStats] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [categories, setCategories] = useState([]);

  const [newProduct, setNewProduct] = useState({
    title: '', description: '', price: '', discount_percent: '0', category_id: '',
    product_type: 'individual', sku: '', image_url: '', variant_label: 'Standard', stock: '10',
  });
  const [newCategory, setNewCategory] = useState({ name: '', slug: '', parent_id: '', description: '' });
  const [newCoupon, setNewCoupon] = useState({ code: '', discount_percent: '', min_order_amount: '0' });
  const [bizForm, setBizForm] = useState({
    name: config.shortName,
    tagline: config.tagline,
    supportEmail: config.supportEmail,
    supportPhone: config.supportPhone,
    assistantName: config.assistantName,
    freeShippingThreshold: String(config.freeShippingThreshold),
  });

  const loadTabData = async (activeTab) => {
    try {
      if (activeTab === 'overview') setStats(await AdminService.getStats());
      if (activeTab === 'products') {
        const res = await AdminService.getProducts({ limit: 50 });
        setProducts(res.products || []);
      }
      if (activeTab === 'categories') setCategories(await AdminService.getCategories());
      if (activeTab === 'orders') {
        const res = await AdminService.getOrders({ limit: 50 });
        setOrders(res.orders || []);
      }
      if (activeTab === 'customers') {
        const res = await AdminService.getUsers({ limit: 50 });
        setCustomers(res.users || []);
      }
      if (activeTab === 'coupons') setCoupons(await AdminService.getCoupons());
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load tenant data');
    }
  };

  useEffect(() => {
    if (isAdmin) loadTabData(tab);
  }, [tab, isAdmin]);

  if (!user || !isAdmin) {
    return (
      <main className="snnx-container py-20 text-center max-w-md">
        <ShieldAlert className="w-12 h-12 text-[#7A1442] mx-auto mb-3" />
        <h1 className="text-2xl font-extrabold text-[#16131A]">Tenant Admin Access Required</h1>
        <p className="text-xs text-[#6B6478] mt-2">
          Sign in with an authorized <strong>{config.shortName}</strong> administrator account to manage this business. Access to other tenants is strictly blocked at the backend.
        </p>
        <Link to="/login" className="mt-5 inline-block bg-[#2D0A4E] text-white text-xs font-bold px-6 py-3 rounded-full">
          Sign In as Admin
        </Link>
      </main>
    );
  }

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('title', newProduct.title);
      fd.append('description', newProduct.description);
      fd.append('price', newProduct.price);
      fd.append('discount_percent', newProduct.discount_percent || '0');
      if (newProduct.category_id) fd.append('category_id', newProduct.category_id);
      fd.append('product_type', newProduct.product_type);
      fd.append('sku', newProduct.sku);
      fd.append('image_urls', JSON.stringify(newProduct.image_url ? [newProduct.image_url] : []));
      fd.append('variants', JSON.stringify([{ size: newProduct.variant_label || 'Standard', stock: Number(newProduct.stock || 0) }]));
      await AdminService.createProduct(fd);
      toast.success('Product created under Shiv Novelty NX!');
      setNewProduct({ title: '', description: '', price: '', discount_percent: '0', category_id: '', product_type: 'individual', sku: '', image_url: '', variant_label: 'Standard', stock: '10' });
      loadTabData('products');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create product');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      await AdminService.createCategory({
        name: newCategory.name,
        slug: newCategory.slug || newCategory.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        parent_id: newCategory.parent_id ? Number(newCategory.parent_id) : null,
        description: newCategory.description,
      });
      toast.success('Category added!');
      setNewCategory({ name: '', slug: '', parent_id: '', description: '' });
      loadTabData('categories');
      refreshCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add category');
    }
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      await AdminService.createCoupon({
        code: newCoupon.code,
        discount_percent: Number(newCoupon.discount_percent),
        min_order_amount: Number(newCoupon.min_order_amount || 0),
      });
      toast.success('Coupon created!');
      setNewCoupon({ code: '', discount_percent: '', min_order_amount: '0' });
      loadTabData('coupons');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create coupon');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await TenantService.updateConfig({
        name: bizForm.name,
        branding: {
          tagline: bizForm.tagline,
          supportEmail: bizForm.supportEmail,
          supportPhone: bizForm.supportPhone,
          freeShippingThreshold: Number(bizForm.freeShippingThreshold || 499),
        },
        chatbot_config: { assistantName: bizForm.assistantName },
      });
      toast.success('Business & AI chatbot settings saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    }
  };

  return (
    <main className="snnx-container py-8">
      <SeoHead title="Business Admin Panel" />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B21A8]">Tenant-Isolated Console</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A]">{config.shortName} Admin</h1>
        </div>
        <Link to="/" className="text-xs font-bold text-[#2D0A4E] border border-[#2D0A4E]/30 px-4 py-2 rounded-full">← Back to Storefront</Link>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3 mb-6 border-b border-[#ECE9F0]">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
              tab === id ? 'bg-[#2D0A4E] text-white' : 'bg-[#F5F2F8] text-[#3E384A] hover:bg-[#ECE5F5]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Revenue', value: formatINR(stats?.totalRevenue || 0) },
            { label: 'Orders', value: stats?.totalOrders ?? 0 },
            { label: 'Products', value: stats?.totalProducts ?? 0 },
            { label: 'Customers', value: stats?.totalUsers ?? 0 },
          ].map((card) => (
            <div key={card.label} className="p-5 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC]">
              <p className="text-xs font-semibold text-[#6B6478]">{card.label}</p>
              <p className="text-2xl font-extrabold text-[#16131A] mt-1">{card.value}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateProduct} className="p-5 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] space-y-3">
            <h2 className="text-sm font-extrabold inline-flex items-center gap-1.5"><Plus className="w-4 h-4" /> Add New Product</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input required placeholder="Product Title" value={newProduct.title} onChange={(e) => setNewProduct({ ...newProduct, title: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
              <input required type="number" placeholder="Price (INR)" value={newProduct.price} onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
              <input type="number" placeholder="Discount %" value={newProduct.discount_percent} onChange={(e) => setNewProduct({ ...newProduct, discount_percent: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
              <select value={newProduct.category_id} onChange={(e) => setNewProduct({ ...newProduct, category_id: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs">
                <option value="">Select Category</option>
                {(rawCategories.length ? rawCategories : categories).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={newProduct.product_type} onChange={(e) => setNewProduct({ ...newProduct, product_type: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs">
                {PRODUCT_TYPES.map((pt) => <option key={pt.value} value={pt.value}>{pt.label}</option>)}
              </select>
              <input placeholder="Variant Label (e.g. Pack of 6 / 50ml)" value={newProduct.variant_label} onChange={(e) => setNewProduct({ ...newProduct, variant_label: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
              <input type="number" placeholder="Initial Stock" value={newProduct.stock} onChange={(e) => setNewProduct({ ...newProduct, stock: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
              <input required placeholder="Image URL" value={newProduct.image_url} onChange={(e) => setNewProduct({ ...newProduct, image_url: e.target.value })} className="sm:col-span-2 h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
              <textarea placeholder="Description" value={newProduct.description} onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })} className="sm:col-span-3 p-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" rows={2} />
            </div>
            <button type="submit" className="bg-[#2D0A4E] text-white text-xs font-bold px-5 py-2 rounded-full cursor-pointer">Publish Product</button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-[#ECE9F0]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF8FC] text-[#5B5566] uppercase">
                <tr><th className="p-3">Product</th><th className="p-3">Category</th><th className="p-3">Price</th><th className="p-3">Stock</th><th className="p-3">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9F0]">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-semibold">{p.title}</td>
                    <td className="p-3 text-[#6B6478]">{p.category_name || '—'}</td>
                    <td className="p-3 font-bold">{formatINR(p.price)}</td>
                    <td className="p-3">{p.total_stock ?? 0}</td>
                    <td className="p-3">
                      <button onClick={async () => { await AdminService.deleteProduct(p.id); loadTabData('products'); }} className="text-rose-500 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
                {products.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-[#6B6478]">No products yet for {config.shortName}.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateCategory} className="p-5 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input required placeholder="Category Name" value={newCategory.name} onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
            <input placeholder="Slug (auto if blank)" value={newCategory.slug} onChange={(e) => setNewCategory({ ...newCategory, slug: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
            <select value={newCategory.parent_id} onChange={(e) => setNewCategory({ ...newCategory, parent_id: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs">
              <option value="">Main Category</option>
              {categories.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>Sub of: {c.name}</option>)}
            </select>
            <button type="submit" className="bg-[#2D0A4E] text-white text-xs font-bold rounded-full cursor-pointer">Add Category</button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {categories.map((c) => (
              <div key={c.id} className="p-3.5 rounded-xl border border-[#ECE9F0] bg-white text-xs">
                <p className="font-bold text-[#16131A]">{c.name}</p>
                <p className="text-[#787185]">/{c.slug} {c.parent_id ? '· Subcategory' : '· Main'}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="overflow-x-auto rounded-2xl border border-[#ECE9F0]">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF8FC] text-[#5B5566] uppercase">
              <tr><th className="p-3">Order ID</th><th className="p-3">Customer</th><th className="p-3">Total</th><th className="p-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9F0]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-3 font-bold">#{o.order_id}</td>
                  <td className="p-3">{o.full_name} · {o.mobile}</td>
                  <td className="p-3 font-bold">{formatINR(o.total)}</td>
                  <td className="p-3">
                    <select
                      value={o.status}
                      onChange={async (e) => { await AdminService.updateOrderStatus(o.id, e.target.value); loadTabData('orders'); toast.success('Status updated'); }}
                      className="h-8 px-2 rounded border border-[#DCD7E5] bg-white text-xs font-semibold"
                    >
                      {['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-[#6B6478]">No orders yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'customers' && (
        <div className="overflow-x-auto rounded-2xl border border-[#ECE9F0]">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF8FC] text-[#5B5566] uppercase">
              <tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Orders</th><th className="p-3">Spend</th></tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9F0]">
              {customers.map((u) => (
                <tr key={u.id}>
                  <td className="p-3 font-semibold">{u.name}</td>
                  <td className="p-3 text-[#6B6478]">{u.email}</td>
                  <td className="p-3">{u.total_orders || 0}</td>
                  <td className="p-3 font-bold">{formatINR(u.total_spend || 0)}</td>
                </tr>
              ))}
              {customers.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-[#6B6478]">No customers registered yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'coupons' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateCoupon} className="p-5 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input required placeholder="CODE (e.g. WELCOME10)" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
            <input required type="number" placeholder="Discount %" value={newCoupon.discount_percent} onChange={(e) => setNewCoupon({ ...newCoupon, discount_percent: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
            <input type="number" placeholder="Min Order (INR)" value={newCoupon.min_order_amount} onChange={(e) => setNewCoupon({ ...newCoupon, min_order_amount: e.target.value })} className="h-9 px-3 rounded-lg border border-[#DCD7E5] bg-white text-xs" />
            <button type="submit" className="bg-[#2D0A4E] text-white text-xs font-bold rounded-full cursor-pointer">Create Coupon</button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {coupons.map((c) => (
              <div key={c.id} className="p-4 rounded-xl border border-[#ECE9F0] bg-white flex items-center justify-between text-xs">
                <div><p className="font-extrabold text-[#2D0A4E]">{c.code}</p><p className="text-[#6B6478]">{c.discount_percent ? `${c.discount_percent}% OFF` : formatINR(c.discount_flat)} · Min {formatINR(c.min_order_amount)}</p></div>
                <button onClick={async () => { await AdminService.deleteCoupon(c.id); loadTabData('coupons'); }} className="text-rose-500 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="max-w-xl p-6 rounded-2xl border border-[#ECE9F0] bg-white space-y-4">
          <h2 className="text-base font-extrabold">Business Identity &amp; AI Assistant</h2>
          <input value={bizForm.name} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} placeholder="Business Name" className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] text-sm" />
          <input value={bizForm.tagline} onChange={(e) => setBizForm({ ...bizForm, tagline: e.target.value })} placeholder="Tagline" className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] text-sm" />
          <input value={bizForm.supportEmail} onChange={(e) => setBizForm({ ...bizForm, supportEmail: e.target.value })} placeholder="Support Email" className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] text-sm" />
          <input value={bizForm.supportPhone} onChange={(e) => setBizForm({ ...bizForm, supportPhone: e.target.value })} placeholder="Support Phone" className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] text-sm" />
          <input value={bizForm.assistantName} onChange={(e) => setBizForm({ ...bizForm, assistantName: e.target.value })} placeholder="AI Chatbot Assistant Name" className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] text-sm" />
          <input type="number" value={bizForm.freeShippingThreshold} onChange={(e) => setBizForm({ ...bizForm, freeShippingThreshold: e.target.value })} placeholder="Free Shipping Threshold (INR)" className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] text-sm" />
          <button type="submit" className="bg-[#2D0A4E] text-white text-sm font-bold px-6 py-2.5 rounded-full cursor-pointer">Save Business Settings</button>
        </form>
      )}
    </main>
  );
}

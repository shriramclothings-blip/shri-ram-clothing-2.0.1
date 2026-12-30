import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Building2, ShieldCheck, Truck, Sparkles, ChevronDown, Mail, ArrowRight, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { AuthService, CatalogService } from '../services';
import { useTenant } from '../context/TenantContext';
import { TENANT_CONFIG } from '../configuration/tenantConfig';
import ProductCard from '../components/ProductCard';
import QuickViewModal from '../components/QuickViewModal';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs, ProductSkeletonGrid, EmptyState } from '../components/UI';

export function Deals() {
  const { config, categories } = useTenant();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quickViewId, setQuickViewId] = useState(null);

  useEffect(() => {
    CatalogService.getProducts({ sort: 'popular', limit: 24 })
      .then((res) => setProducts(res.products || []))
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="snnx-container py-6 md:py-8">
      <SeoHead title="Special Deals & Value Combos" />
      <Breadcrumbs items={[{ label: 'Special Deals' }]} />

      <div className="rounded-xl bg-[#2D0A4E] text-white p-6 sm:p-10 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300 mb-2">
            <Flame className="w-4 h-4" /> Featured Offers
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-[-0.02em]">Special Deals &amp; Combo Packs</h1>
          <p className="text-xs sm:text-sm text-white/80 mt-1.5 max-w-2xl">
            Save more on multipacks, beauty bundles, imitation jewellery sets &amp; everyday essentials at {config.shortName}.
          </p>
        </div>
        <Link to="/shop" className="bg-white text-[#2D0A4E] hover:bg-amber-100 text-xs sm:text-sm font-bold px-6 py-3 rounded-lg shrink-0 inline-flex items-center gap-1.5 self-start md:self-center transition-colors">
          Browse All <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Category Offer Shortcuts */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-5">
        {categories.slice(0, 8).map((c) => (
          <Link
            key={c.slug}
            to={`/shop?category=${c.slug}`}
            className="px-4 py-2 rounded-lg border border-[#E8E4EE] hover:border-[#2D0A4E] bg-white text-xs font-bold text-[#141218] shrink-0 transition-colors"
          >
            {c.name}
          </Link>
        ))}
      </div>

      {loading ? (
        <ProductSkeletonGrid count={12} />
      ) : products.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
          {products.map((p) => <ProductCard key={p.id} product={p} onQuickView={setQuickViewId} />)}
        </div>
      ) : (
        <EmptyState
          Icon={Sparkles}
          title="New Special Deals Dropping Soon"
          description="Check back soon for exciting offers, multipacks & seasonal discounts!"
          primaryLabel="Explore All Categories"
          primaryTo="/shop"
        />
      )}

      <QuickViewModal productId={quickViewId} onClose={() => setQuickViewId(null)} />
    </main>
  );
}

export function About() {
  const { config } = useTenant();
  return (
    <main className="snnx-container py-6 md:py-10 space-y-6">
      <SeoHead title={`About ${config.shortName}`} />
      <Breadcrumbs items={[{ label: 'About Us' }]} />

      <div className="rounded-xl bg-[#F8F5FC] border border-[#E8E4EE] p-7 sm:p-10">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#7A1442]">Our Story</p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#141218] tracking-[-0.02em] mt-1">{config.shortName}</h1>
        <p className="text-sm sm:text-base text-[#3D3747] leading-relaxed mt-3 max-w-4xl">
          {config.shortName} is a modern multi-category retail ecommerce destination built around variety, quality, affordability, and everyday convenience. From Beauty &amp; Personal Care, Imitation Jewellery, and Hair Accessories to Daily Essentials, Bags, Electronics &amp; Gadgets, and General Purpose Tools — we bring curated lifestyle essentials directly to your doorstep across India.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { Icon: Truck, title: 'Fast Pan-India Delivery', desc: `Quick dispatch within 24–48 hours with free shipping above ₹${config.freeShippingThreshold}.` },
          { Icon: ShieldCheck, title: 'Quality & Transparency', desc: 'Transparent final pricing, itemized bills, verified packaging, and 7-day easy returns.' },
          { Icon: Sparkles, title: 'Smart Shopping Assistance', desc: `Instant product discovery & customer support powered by ${config.assistantName}.` },
        ].map(({ Icon, title, desc }) => (
          <div key={title} className="p-6 rounded-xl border border-[#E8E4EE] bg-white">
            <div className="w-10 h-10 rounded-lg bg-[#EFE9F6] text-[#2D0A4E] flex items-center justify-center mb-3">
              <Icon className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-extrabold text-[#141218]">{title}</h3>
            <p className="text-xs text-[#665F73] mt-1.5 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-[#1A062E] text-white p-7 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-amber-300/20 border border-amber-200/30 flex items-center justify-center shrink-0">
          <Building2 className="w-6 h-6 text-amber-300" />
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-[0.16em] text-purple-200 font-semibold">
            {TENANT_CONFIG.technologyPartnerRole}
          </p>
          <h2 className="text-xl font-extrabold text-amber-200 mt-0.5">{TENANT_CONFIG.technologyPartner}</h2>
          <p className="text-xs text-white/75 mt-1 leading-relaxed max-w-3xl">
            Delivering enterprise cloud infrastructure, secure payment &amp; logistics orchestration, AI shopping services, and reliable platform operations.
          </p>
        </div>
      </div>
    </main>
  );
}

const FAQS = [
  { q: 'How long does shipping take?', a: 'Orders are dispatched within 24–48 business hours. Delivery takes 2–5 business days in metros and 4–7 business days across most Indian PIN codes.' },
  { q: 'Is shipping free?', a: 'Yes! Orders of ₹499 or more qualify for FREE standard pan-India shipping.' },
  { q: 'Do you offer Cash on Delivery (COD)?', a: 'Yes, Cash on Delivery (COD) and secure online payments (UPI, Paytm, Cards, NetBanking) are supported.' },
  { q: 'What is your return policy?', a: 'Unused items in original packaging can be returned within 7 days of delivery. Cosmetics & pierced earrings are returnable if damaged, defective, or incorrect.' },
  { q: 'Will I receive an order bill / invoice?', a: 'Yes, every order includes an itemized invoice printable directly from your Order Detail page inside My Orders.' },
  { q: 'How can I track my order?', a: 'Open Track Order in the top bar or click any order inside My Orders to view live status updates.' },
  { q: 'Who manages the technology platform?', a: `The technology platform and operations are managed by ${TENANT_CONFIG.technologyPartner}.` },
];

export function FAQ() {
  const [openIdx, setOpenIdx] = useState(0);
  const [search, setSearch] = useState('');
  const filtered = FAQS.filter((f) =>
    !search.trim() ||
    f.q.toLowerCase().includes(search.toLowerCase()) ||
    f.a.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <main className="snnx-container py-6 md:py-10">
      <SeoHead title="Help Center & FAQs" />
      <Breadcrumbs items={[{ label: 'FAQs' }]} />

      <div className="rounded-xl bg-[#F8F5FC] border border-[#E8E4EE] p-6 sm:p-8 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] tracking-[-0.02em]">Help Center &amp; FAQs</h1>
          <p className="text-xs sm:text-sm text-[#665F73] mt-1">Quick answers about orders, shipping, returns, payments &amp; invoices.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#8F879C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search help topics..." className="snnx-input !pl-9 !text-xs" />
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.map((f, i) => (
          <div key={f.q} className="rounded-xl border border-[#E8E4EE] bg-white overflow-hidden">
            <button
              onClick={() => setOpenIdx(openIdx === i ? -1 : i)}
              className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 text-sm font-bold text-[#141218] cursor-pointer hover:bg-[#FAF9FC]"
            >
              <span>{f.q}</span>
              <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${openIdx === i ? 'rotate-180 text-[#2D0A4E]' : ''}`} />
            </button>
            {openIdx === i && <div className="px-5 pb-4 text-xs sm:text-sm text-[#3D3747] leading-relaxed border-t border-[#F1EEF5] pt-3">{f.a}</div>}
          </div>
        ))}
      </div>
    </main>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await AuthService.forgotPassword(email);
      setSent(true);
      toast.success('Reset instructions sent!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not process request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="snnx-container py-14 flex justify-center">
      <SeoHead title="Forgot Password" />
      <div className="w-full max-w-md bg-white border border-[#E8E4EE] rounded-2xl p-8 shadow-sm space-y-4">
        <div className="text-center">
          <div className="w-12 h-12 rounded-xl bg-[#EFE9F6] text-[#2D0A4E] flex items-center justify-center mx-auto mb-3">
            <Mail className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#141218]">Reset Password</h1>
          <p className="text-xs text-[#665F73] mt-1">Enter your registered email to receive password reset instructions.</p>
        </div>
        {sent ? (
          <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 text-center">
            If an account exists for <strong>{email}</strong>, a reset link has been sent.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Address" className="snnx-input" />
            <button type="submit" disabled={loading} className="snnx-btn-primary w-full h-11">
              {loading ? 'Sending...' : 'Send Reset Instructions'}
            </button>
          </form>
        )}
        <p className="text-xs text-center pt-1"><Link to="/login" className="text-[#2D0A4E] font-bold hover:underline">← Back to Sign In</Link></p>
      </div>
    </main>
  );
}

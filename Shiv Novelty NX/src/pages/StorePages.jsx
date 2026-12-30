import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Building2, ShieldCheck, Truck, Sparkles, ChevronDown, Mail, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { AuthService, CatalogService } from '../services';
import { useTenant } from '../context/TenantContext';
import { TENANT_CONFIG } from '../configuration/tenantConfig';
import ProductCard from '../components/ProductCard';
import SeoHead from '../components/SeoHead';

export function Deals() {
  const { config } = useTenant();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    CatalogService.getProducts({ sort: 'popular', limit: 24 })
      .then((res) => setProducts(res.products || []))
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="snnx-container py-8">
      <SeoHead title="Special Deals & Value Combos" />
      <div className="rounded-2xl bg-gradient-to-r from-[#2D0A4E] via-[#4C1D75] to-[#7A1442] text-white p-7 sm:p-10 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300 mb-2">
            <Flame className="w-4 h-4" /> Limited Time Offers
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold">Special Deals &amp; Combo Packs</h1>
          <p className="text-xs sm:text-sm text-white/80 mt-1.5">
            Save more on multipacks, beauty bundles, imitation jewellery sets &amp; everyday essentials at {config.shortName}.
          </p>
        </div>
        <Link to="/shop" className="bg-white text-[#2D0A4E] text-xs font-bold px-5 py-2.5 rounded-full shrink-0 inline-flex items-center gap-1.5 self-start sm:self-center">
          Browse All <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="snnx-spinner mx-auto my-12" />
      ) : products.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {products.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-[#D8D1E3] p-12 text-center">
          <Sparkles className="w-10 h-10 text-[#6B21A8] mx-auto mb-2" />
          <p className="text-sm font-bold text-[#16131A]">New Special Deals Dropping Soon!</p>
          <p className="text-xs text-[#6B6478] mt-1">Check back soon or add discounted products &amp; combo packs from the Admin Panel.</p>
        </div>
      )}
    </main>
  );
}

export function About() {
  const { config } = useTenant();
  return (
    <main className="snnx-container py-10 max-w-4xl space-y-8">
      <SeoHead title={`About ${config.shortName}`} />
      <div className="rounded-2xl bg-[#FAF5FF] border border-[#E6DCF2] p-8 sm:p-10">
        <span className="text-xs font-bold uppercase tracking-wider text-[#6B21A8]">About Us</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#16131A] mt-1">{config.shortName}</h1>
        <p className="text-sm sm:text-base text-[#4A4356] leading-relaxed mt-3">
          {config.shortName} is a modern multi-category retail ecommerce destination built around variety, quality, affordability, and everyday convenience. From Beauty &amp; Personal Care, Imitation Jewellery, and Hair Accessories to Daily Essentials, Bags, Electronics &amp; Gadgets, and General Purpose Tools — we bring curated lifestyle essentials directly to your doorstep across India.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white">
          <Truck className="w-6 h-6 text-[#2D0A4E] mb-2" />
          <h3 className="text-sm font-bold">Fast Pan-India Delivery</h3>
          <p className="text-xs text-[#6B6478] mt-1">Quick dispatch with free shipping above ₹{config.freeShippingThreshold}.</p>
        </div>
        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white">
          <ShieldCheck className="w-6 h-6 text-[#2D0A4E] mb-2" />
          <h3 className="text-sm font-bold">Quality &amp; Transparency</h3>
          <p className="text-xs text-[#6B6478] mt-1">Transparent pricing, itemized bills, verified packaging, and 7-day easy returns.</p>
        </div>
        <div className="p-5 rounded-2xl border border-[#ECE9F0] bg-white">
          <Sparkles className="w-6 h-6 text-[#2D0A4E] mb-2" />
          <h3 className="text-sm font-bold">Smart AI Shopping</h3>
          <p className="text-xs text-[#6B6478] mt-1">Instant product discovery &amp; support powered by {config.assistantName}.</p>
        </div>
      </div>

      <div className="rounded-2xl bg-[#1B0630] text-white p-7 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-300/20 border border-amber-200/30 flex items-center justify-center shrink-0">
          <Building2 className="w-6 h-6 text-amber-300" />
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-widest text-purple-200 font-semibold">
            {TENANT_CONFIG.technologyPartnerRole}
          </p>
          <h2 className="text-xl font-extrabold text-amber-200 mt-0.5">{TENANT_CONFIG.technologyPartner}</h2>
          <p className="text-xs text-white/75 mt-1 leading-relaxed">
            Delivering enterprise multi-tenant cloud infrastructure, strict data isolation, payment &amp; logistics orchestration, AI commerce services, and reliable platform operations.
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
  return (
    <main className="snnx-container py-10 max-w-3xl">
      <SeoHead title="Help Center & FAQs" />
      <h1 className="text-3xl font-extrabold text-[#16131A]">Help Center &amp; FAQs</h1>
      <p className="text-sm text-[#6B6478] mt-1 mb-6">Quick answers about orders, shipping, returns, payments &amp; invoices.</p>
      <div className="space-y-2.5">
        {FAQS.map((f, i) => (
          <div key={f.q} className="rounded-2xl border border-[#ECE9F0] bg-white overflow-hidden">
            <button
              onClick={() => setOpenIdx(openIdx === i ? -1 : i)}
              className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 text-sm font-bold text-[#16131A] cursor-pointer"
            >
              <span>{f.q}</span>
              <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${openIdx === i ? 'rotate-180 text-[#2D0A4E]' : ''}`} />
            </button>
            {openIdx === i && <div className="px-5 pb-4 text-xs sm:text-sm text-[#4A4356] leading-relaxed">{f.a}</div>}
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
      toast.success('Reset instructions sent to your email!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not process request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="snnx-container py-16 flex justify-center">
      <SeoHead title="Forgot Password" />
      <div className="w-full max-w-md bg-white border border-[#ECE9F0] rounded-2xl p-7 shadow-sm space-y-4">
        <div className="text-center">
          <Mail className="w-9 h-9 text-[#2D0A4E] mx-auto mb-2" />
          <h1 className="text-2xl font-extrabold text-[#16131A]">Reset Password</h1>
          <p className="text-xs text-[#6B6478] mt-1">Enter your registered email to receive password reset instructions.</p>
        </div>
        {sent ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 text-center">
            If an account exists for <strong>{email}</strong>, a reset link/OTP has been sent.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Address" className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
            <button type="submit" disabled={loading} className="w-full h-11 rounded-full bg-[#2D0A4E] text-white text-sm font-bold cursor-pointer">
              {loading ? 'Sending...' : 'Send Reset Instructions'}
            </button>
          </form>
        )}
        <p className="text-xs text-center"><Link to="/login" className="text-[#2D0A4E] font-bold hover:underline">← Back to Sign In</Link></p>
      </div>
    </main>
  );
}

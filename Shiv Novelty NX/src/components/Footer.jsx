import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, ShieldCheck, Truck, RotateCcw, Building2, Lock, CreditCard } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { TENANT_CONFIG } from '../configuration/tenantConfig';

export default function Footer() {
  const { config, categories } = useTenant();

  return (
    <footer className="bg-[#1B0630] text-white mt-16 pb-20 md:pb-0">
      {/* Value Props Strip */}
      <div className="border-b border-white/10">
        <div className="snnx-container py-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 text-purple-200" />
            </div>
            <div>
              <p className="text-sm font-bold">Free Pan-India Shipping</p>
              <p className="text-xs text-white/65">On all orders above ₹{config.freeShippingThreshold}</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5 text-purple-200" />
            </div>
            <div>
              <p className="text-sm font-bold">Easy 7-Day Returns</p>
              <p className="text-xs text-white/65">Hassle-free returns &amp; replacements</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-purple-200" />
            </div>
            <div>
              <p className="text-sm font-bold">100% Secure Checkout</p>
              <p className="text-xs text-white/65">UPI, Cards, NetBanking &amp; COD</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-purple-200" />
            </div>
            <div>
              <p className="text-sm font-bold">Verified Quality Products</p>
              <p className="text-xs text-white/65">Itemized order bills on every purchase</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Grid */}
      <div className="snnx-container py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10">
        <div className="lg:col-span-2 space-y-4">
          <div>
            <div className="text-xl font-extrabold tracking-tight">{config.brandName}</div>
            <div className="text-xs text-purple-200 mt-0.5">{config.tagline}</div>
          </div>
          <p className="text-xs leading-relaxed text-white/70 max-w-sm">
            Your modern multi-category retail destination for beauty &amp; personal care, imitation jewellery, hair accessories, everyday essentials, bags, electronics &amp; multipurpose tools.
          </p>
          <div className="space-y-2 text-xs text-white/80">
            <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-purple-300 shrink-0" /> {config.supportEmail}</div>
            <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-purple-300 shrink-0" /> {config.supportPhone}</div>
            <div className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-purple-300 shrink-0" /> {config.businessAddress}</div>
          </div>
          {/* Payment Method Pills */}
          <div className="pt-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/50 mb-2 flex items-center gap-1.5">
              <CreditCard className="w-3 h-3" /> Accepted Payments
            </p>
            <div className="flex flex-wrap gap-1.5">
              {['UPI', 'Paytm', 'Visa', 'Mastercard', 'RuPay', 'NetBanking', 'COD'].map((m) => (
                <span key={m} className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-white/10 border border-white/10 text-white/90">
                  {m}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 mb-4">Shop Categories</h4>
          <ul className="space-y-2 text-xs text-white/75">
            {categories.slice(0, 8).map((cat) => (
              <li key={cat.slug}>
                <Link to={`/shop?category=${cat.slug}`} className="hover:text-white transition-colors">
                  {cat.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 mb-4">Customer Care</h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li><Link to="/track-order" className="hover:text-white">Track Your Order</Link></li>
            <li><Link to="/orders" className="hover:text-white">Order History &amp; Invoices</Link></li>
            <li><Link to="/deals" className="hover:text-white">Special Deals &amp; Combos</Link></li>
            <li><Link to="/wishlist" className="hover:text-white">My Wishlist</Link></li>
            <li><Link to="/profile" className="hover:text-white">My Account</Link></li>
            <li><Link to="/faq" className="hover:text-white">Help Center &amp; FAQs</Link></li>
            <li><Link to="/about" className="hover:text-white">About Us</Link></li>
            <li><Link to="/contact" className="hover:text-white">Contact Support</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 mb-4">Policies &amp; Legal</h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li><Link to="/shipping-policy" className="hover:text-white">Shipping &amp; Delivery Policy</Link></li>
            <li><Link to="/return-policy" className="hover:text-white">Return &amp; Exchange Policy</Link></li>
            <li><Link to="/refund-policy" className="hover:text-white">Refund Policy</Link></li>
            <li><Link to="/cancellation-policy" className="hover:text-white">Cancellation Policy</Link></li>
            <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
            <li><Link to="/terms" className="hover:text-white">Terms &amp; Conditions</Link></li>
            <li><Link to="/cookies-policy" className="hover:text-white">Cookies Policy</Link></li>
            <li><Link to="/disclaimer" className="hover:text-white">Disclaimer</Link></li>
            <li><Link to="/legal" className="hover:text-white">Legal Notice &amp; Grievance</Link></li>
          </ul>
        </div>
      </div>

      {/* Technology Partner Attribution — Dinesh Global Enterprises Pvt. Ltd. */}
      <div className="border-t border-white/10 bg-[#140424]">
        <div className="snnx-container py-5 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-center md:text-left">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300/20 to-purple-400/20 border border-amber-200/30 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-white/60 font-semibold">
                {TENANT_CONFIG.technologyPartnerRole}
              </p>
              <p className="text-sm font-extrabold text-amber-200 tracking-wide">
                {TENANT_CONFIG.technologyPartner}
              </p>
            </div>
          </div>

          <div className="text-xs text-white/55 text-center md:text-right">
            <p>© {new Date().getFullYear()} {config.shortName}. All rights reserved.</p>
            <p className="text-[10px] text-white/40 mt-0.5">
              Enterprise Multi-Tenant Commerce Infrastructure · SSL Encrypted
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

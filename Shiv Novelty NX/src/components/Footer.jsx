import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, ShieldCheck, Truck, RotateCcw } from 'lucide-react';
import { useTenant } from '../context/TenantContext';

export default function Footer() {
  const { config, categories } = useTenant();

  return (
    <footer className="bg-[#1B0630] text-white mt-16">
      {/* Value Props Strip */}
      <div className="border-b border-white/10">
        <div className="snnx-container py-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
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
              <p className="text-sm font-bold">100% Secure Payments</p>
              <p className="text-xs text-white/65">UPI, Cards, NetBanking &amp; COD</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Grid */}
      <div className="snnx-container py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
        <div className="space-y-4">
          <div>
            <div className="text-xl font-extrabold tracking-tight">{config.brandName}</div>
            <div className="text-xs text-purple-200 mt-0.5">{config.tagline}</div>
          </div>
          <p className="text-xs leading-relaxed text-white/70">
            Your modern multi-category retail destination for beauty &amp; personal care, imitation jewellery, hair accessories, everyday essentials, bags, electronics &amp; tools.
          </p>
          <div className="space-y-2 text-xs text-white/80">
            <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-purple-300" /> {config.supportEmail}</div>
            <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-purple-300" /> {config.supportPhone}</div>
            <div className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-purple-300" /> {config.businessAddress}</div>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 mb-4">Shop Categories</h4>
          <ul className="space-y-2 text-xs text-white/75">
            {categories.slice(0, 7).map((cat) => (
              <li key={cat.slug}>
                <Link to={`/shop?category=${cat.slug}`} className="hover:text-white transition-colors">
                  {cat.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 mb-4">Customer Service</h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li><Link to="/track-order" className="hover:text-white">Track Your Order</Link></li>
            <li><Link to="/orders" className="hover:text-white">Order History</Link></li>
            <li><Link to="/wishlist" className="hover:text-white">My Wishlist</Link></li>
            <li><Link to="/profile" className="hover:text-white">My Account</Link></li>
            <li><Link to="/contact" className="hover:text-white">Help &amp; Contact Us</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 mb-4">Policies &amp; Legal</h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li><Link to="/shipping-policy" className="hover:text-white">Shipping Policy</Link></li>
            <li><Link to="/return-policy" className="hover:text-white">Return Policy</Link></li>
            <li><Link to="/refund-policy" className="hover:text-white">Refund Policy</Link></li>
            <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
            <li><Link to="/terms" className="hover:text-white">Terms &amp; Conditions</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="snnx-container py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/55">
          <span>© {new Date().getFullYear()} {config.shortName}. All rights reserved.</span>
          <span>Powered by Multi-Tenant Retail Infrastructure</span>
        </div>
      </div>
    </footer>
  );
}

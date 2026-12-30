import { Mail, Phone, MapPin, Clock, MessageCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTenant } from '../context/TenantContext';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs } from '../components/UI';

export function Contact() {
  const { config } = useTenant();
  return (
    <main className="snnx-container py-8 md:py-10">
      <SeoHead title="Contact & Customer Support" />
      <Breadcrumbs items={[{ label: 'Contact & Support' }]} />

      <div className="rounded-xl bg-[#F8F5FC] border border-[#E8E4EE] p-6 sm:p-8 mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] tracking-[-0.02em]">Help &amp; Customer Support</h1>
        <p className="text-xs sm:text-sm text-[#665F73] mt-1 max-w-2xl">
          Need assistance with an order, delivery status, return, or product question? Reach our {config.shortName} support team anytime.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { Icon: Mail, title: 'Email Support', text: config.supportEmail },
          { Icon: Phone, title: 'Phone / WhatsApp', text: config.supportPhone },
          { Icon: MapPin, title: 'Business Address', text: config.businessAddress },
          { Icon: Clock, title: 'Support Hours', text: 'Mon – Sat: 10 AM – 7 PM IST' },
        ].map(({ Icon, title, text }) => (
          <div key={title} className="p-5 rounded-xl border border-[#E8E4EE] bg-white space-y-2">
            <div className="w-9 h-9 rounded-lg bg-[#EFE9F6] text-[#2D0A4E] flex items-center justify-center">
              <Icon className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-[#141218]">{title}</h3>
            <p className="text-xs text-[#5E5869]">{text}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link to="/track-order" className="p-5 rounded-xl border border-[#E8E4EE] hover:border-[#2D0A4E] bg-white transition-colors">
          <h3 className="text-sm font-extrabold text-[#141218]">Track an Existing Order →</h3>
          <p className="text-xs text-[#665F73] mt-1">Check real-time shipment and delivery updates using your tracking token.</p>
        </Link>
        <Link to="/faq" className="p-5 rounded-xl border border-[#E8E4EE] hover:border-[#2D0A4E] bg-white transition-colors">
          <h3 className="text-sm font-extrabold text-[#141218] inline-flex items-center gap-1.5"><MessageCircle className="w-4 h-4 text-[#2D0A4E]" /> Browse Help Center &amp; FAQs →</h3>
          <p className="text-xs text-[#665F73] mt-1">Instant answers about shipping, COD, returns, refunds, and product care.</p>
        </Link>
      </div>
    </main>
  );
}

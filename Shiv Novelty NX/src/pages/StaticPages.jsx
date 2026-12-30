import { Mail, Phone, MapPin, Clock } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import SeoHead from '../components/SeoHead';

export function Contact() {
  const { config } = useTenant();
  return (
    <main className="snnx-container py-12 max-w-4xl">
      <SeoHead title="Contact & Help" />
      <h1 className="text-3xl font-extrabold text-[#16131A]">Help &amp; Contact Us</h1>
      <p className="text-sm text-[#6B6478] mt-1">Our {config.shortName} support team is happy to help with orders, products &amp; returns.</p>
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] flex gap-3.5">
          <Mail className="w-5 h-5 text-[#2D0A4E] shrink-0" />
          <div><h3 className="text-sm font-bold">Email Support</h3><p className="text-xs text-[#5B5566] mt-1">{config.supportEmail}</p></div>
        </div>
        <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] flex gap-3.5">
          <Phone className="w-5 h-5 text-[#2D0A4E] shrink-0" />
          <div><h3 className="text-sm font-bold">Phone / WhatsApp</h3><p className="text-xs text-[#5B5566] mt-1">{config.supportPhone}</p></div>
        </div>
        <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] flex gap-3.5">
          <MapPin className="w-5 h-5 text-[#2D0A4E] shrink-0" />
          <div><h3 className="text-sm font-bold">Business Address</h3><p className="text-xs text-[#5B5566] mt-1">{config.businessAddress}</p></div>
        </div>
        <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] flex gap-3.5">
          <Clock className="w-5 h-5 text-[#2D0A4E] shrink-0" />
          <div><h3 className="text-sm font-bold">Support Hours</h3><p className="text-xs text-[#5B5566] mt-1">Mon – Sat: 10:00 AM to 7:00 PM IST</p></div>
        </div>
      </div>
    </main>
  );
}

export function PolicyPage({ type }) {
  const { config } = useTenant();
  const content = {
    privacy: {
      title: 'Privacy Policy',
      body: `${config.shortName} respects your privacy. Customer accounts, addresses, orders, and preferences are strictly isolated to ${config.shortName} and are never shared with unrelated storefronts or third parties except payment and delivery partners fulfilling your order.`,
    },
    terms: {
      title: 'Terms & Conditions',
      body: `By accessing and shopping on ${config.shortName}, you agree to provide accurate delivery details and honor completed orders. Product prices include applicable taxes unless noted otherwise. We reserve the right to update listings, offers, and availability.`,
    },
    shipping: {
      title: 'Shipping Policy',
      body: config.policies?.shippingSummary || `Orders above ₹${config.freeShippingThreshold} qualify for FREE pan-India shipping. Standard orders dispatch within 24–48 business hours and arrive in 3–7 business days depending on your PIN code.`,
    },
    return: {
      title: 'Return & Exchange Policy',
      body: `Eligible unused items in original packaging may be returned or exchanged within ${config.policies?.returnDays || 7} days of delivery. Cosmetics and hygiene-sensitive products are returnable if received damaged or defective.`,
    },
    refund: {
      title: 'Refund Policy',
      body: config.policies?.refundSummary || `Approved refunds are processed back to the original payment method within 5–7 business days after quality verification at the ${config.shortName} warehouse.`,
    },
  }[type] || { title: 'Policy', body: '' };

  return (
    <main className="snnx-container py-12 max-w-3xl">
      <SeoHead title={content.title} />
      <h1 className="text-3xl font-extrabold text-[#16131A] mb-4">{content.title}</h1>
      <div className="p-6 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] text-sm text-[#433D4F] leading-relaxed space-y-4">
        <p>{content.body}</p>
        <p className="text-xs text-[#787185] border-t border-[#E4DEEC] pt-3">
          For assistance, contact {config.shortName} at {config.supportEmail} or {config.supportPhone}.
        </p>
      </div>
    </main>
  );
}

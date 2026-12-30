import { Link, useLocation } from 'react-router-dom';
import {
  ShieldCheck, FileText, Truck, RotateCcw, RefreshCcw,
  XCircle, Cookie, AlertTriangle, Scale, Building2, Mail, Phone,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { TENANT_CONFIG } from '../configuration/tenantConfig';
import SeoHead from '../components/SeoHead';

const POLICY_NAV = [
  { path: '/privacy', key: 'privacy', label: 'Privacy Policy', Icon: ShieldCheck },
  { path: '/terms', key: 'terms', label: 'Terms & Conditions', Icon: FileText },
  { path: '/shipping-policy', key: 'shipping', label: 'Shipping & Delivery', Icon: Truck },
  { path: '/return-policy', key: 'return', label: 'Return & Exchange', Icon: RotateCcw },
  { path: '/refund-policy', key: 'refund', label: 'Refund Policy', Icon: RefreshCcw },
  { path: '/cancellation-policy', key: 'cancellation', label: 'Cancellation Policy', Icon: XCircle },
  { path: '/cookies-policy', key: 'cookies', label: 'Cookies Policy', Icon: Cookie },
  { path: '/disclaimer', key: 'disclaimer', label: 'Product Disclaimer', Icon: AlertTriangle },
  { path: '/legal', key: 'legal', label: 'Legal Notice & Grievance', Icon: Scale },
];

function getPolicySections(type, config) {
  const brand = config.shortName;
  const email = config.supportEmail;
  const phone = config.supportPhone;
  const freeShip = config.freeShippingThreshold || 499;
  const partner = TENANT_CONFIG.technologyPartner;

  const docs = {
    privacy: {
      title: 'Privacy Policy',
      updated: 'December 2026',
      summary: `This Privacy Policy explains how ${brand} collects, uses, stores, isolates, and protects your personal information in accordance with the Information Technology Act, 2000 and the Digital Personal Data Protection (DPDP) Act, 2023 of India.`,
      sections: [
        {
          heading: '1. Information We Collect',
          body: [
            'Account Information: Name, email address, phone number, and encrypted password when you register or log in.',
            'Order & Delivery Details: Recipient name, shipping/billing address, PIN code, landmark, GST number (if applicable), and purchase history.',
            'Payment Metadata: Transaction reference ID, payment method (UPI/Card/NetBanking/COD), and payment status. We do NOT store raw card numbers, CVVs, or UPI PINs on our servers.',
            'Technical & Usage Data: IP address, browser type, device type, pages visited, cart items, wishlist items, and AI shopping assistant queries to improve recommendations and prevent fraud.',
          ],
        },
        {
          heading: '2. Strict Multi-Tenant Data Isolation',
          body: [
            `${brand} operates on dedicated, strictly isolated tenant storage powered by ${partner}. Your customer account, orders, addresses, wishlist, reviews, and AI chat history belong exclusively to ${brand} and are NEVER shared with unrelated storefronts or third-party brands.`,
          ],
        },
        {
          heading: '3. How We Use Your Data',
          body: [
            'To process orders, generate GST-compliant invoices, coordinate courier dispatch, and send order status notifications via email, SMS, or WhatsApp.',
            'To provide personalized shopping assistance through our store AI assistant, respond to support requests, and process returns or refunds.',
            'To detect and prevent unauthorized access, fraud, chargebacks, or abuse of promotional coupons.',
          ],
        },
        {
          heading: '4. Data Sharing & Third Parties',
          body: [
            'We share only the minimum required data with verified fulfillment partners: payment gateways (e.g., Paytm / UPI processors), logistics carriers (e.g., Delhivery / courier partners), and transactional email/cloud hosting infrastructure.',
            'We never sell, rent, or trade your personal information to data brokers or advertisers.',
          ],
        },
        {
          heading: '5. Security & Data Retention',
          body: [
            'All traffic is encrypted using HTTPS/TLS. Passwords are stored using salted bcrypt hashing. Administrative access is restricted by role-based permissions and strict tenant boundaries.',
            'Order and invoice records are retained as required by Indian GST and taxation laws (typically up to 8 financial years).',
          ],
        },
        {
          heading: '6. Your Rights Under DPDP Act, 2023',
          body: [
            'You may access, update, or correct your profile and saved addresses anytime from My Account.',
            `You may request account deletion, data export, or withdrawal of marketing consent by emailing ${email}.`,
          ],
        },
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      updated: 'December 2026',
      summary: `Welcome to ${brand}. By accessing our website, placing an order, or using our services (technology & platform managed by ${partner}), you agree to be bound by these Terms & Conditions.`,
      sections: [
        {
          heading: '1. Eligibility & Account Responsibility',
          body: [
            'You must be at least 18 years old or shopping under the supervision of a parent/guardian to make a purchase on this website.',
            'You are responsible for keeping your login credentials confidential and for all activity conducted under your account.',
          ],
        },
        {
          heading: '2. Product Information & Pricing',
          body: [
            'We strive to display accurate titles, SKUs, HSN codes, GST rates, descriptions, pack quantities, and images. Minor color variations may occur due to lighting or screen settings.',
            'All prices displayed on the storefront are in Indian Rupees (INR) and inclusive of applicable GST unless explicitly noted otherwise.',
            'In the rare event of a clear pricing or stock error, we reserve the right to cancel the affected order and issue a 100% refund promptly.',
          ],
        },
        {
          heading: '3. Order Acceptance & Fulfillment',
          body: [
            'An order confirmation email confirms receipt of your request. Acceptance occurs upon dispatch from our warehouse.',
            'We reserve the right to refuse or limit quantities on bulk/suspicious orders or orders with incomplete delivery addresses.',
          ],
        },
        {
          heading: '4. Coupons, Bundles & Promotions',
          body: [
            'Promotional coupons, combo offers, and value bundles are valid for limited periods, subject to minimum cart thresholds, and cannot generally be stacked unless stated.',
          ],
        },
        {
          heading: '5. Intellectual Property',
          body: [
            `All store branding, original product photography, graphics, and content belong to ${brand}. The underlying software platform, architecture, and operational tooling are managed by ${partner}. Unauthorized scraping, copying, or reproduction is strictly prohibited.`,
          ],
        },
        {
          heading: '6. Limitation of Liability & Governing Law',
          body: [
            `To the maximum extent permitted by law, ${brand} and ${partner} shall not be liable for indirect, incidental, or consequential damages arising from use of the platform. Total liability for any order shall not exceed the amount paid for that order.`,
            'These Terms are governed by the laws of India. Any disputes shall be subject to the exclusive jurisdiction of competent Indian courts.',
          ],
        },
      ],
    },
    shipping: {
      title: 'Shipping & Delivery Policy',
      updated: 'December 2026',
      summary: `We ship across serviceable PIN codes in India through trusted courier partners to ensure safe, timely, and trackable delivery of your ${brand} orders.`,
      sections: [
        {
          heading: '1. Shipping Charges',
          body: [
            `FREE Standard Shipping on all eligible orders of ₹${freeShip} and above.`,
            `A flat shipping fee of ₹${config.defaultDeliveryCharge || 49} applies on orders below ₹${freeShip}.`,
            'Cash on Delivery (COD) availability may depend on order value and serviceable PIN code.',
          ],
        },
        {
          heading: '2. Order Processing & Dispatch',
          body: [
            'Orders placed before 2:00 PM IST on business days (Mon–Sat) are typically packed and dispatched within 24–48 business hours.',
            'Orders placed on Sundays or public holidays are processed on the next working day.',
          ],
        },
        {
          heading: '3. Estimated Delivery Timelines',
          body: [
            'Metro Cities: 2–5 business days after dispatch.',
            'Tier 2 & Tier 3 Cities / Towns: 4–7 business days after dispatch.',
            'Remote / North-East / Island PIN Codes: 6–10 business days depending on courier connectivity.',
          ],
        },
        {
          heading: '4. Order Tracking',
          body: [
            'Once dispatched, a tracking link and AWB number are sent to your registered email/phone and displayed inside My Orders and our Track Order page.',
          ],
        },
        {
          heading: '5. Failed Delivery & Damaged Packages',
          body: [
            'Couriers typically make up to 3 delivery attempts. If undelivered due to customer unavailability or incorrect address, the shipment returns to origin (RTO).',
            'If a package arrives visibly tampered or damaged, please record an unboxing video and notify support within 48 hours of delivery for a swift replacement.',
          ],
        },
      ],
    },
    return: {
      title: 'Return & Exchange Policy',
      updated: 'December 2026',
      summary: `We want you to love everything you buy from ${brand}. Eligible items may be returned or exchanged within 7 days of delivery subject to the guidelines below.`,
      sections: [
        {
          heading: '1. Return Window & Condition',
          body: [
            'Requests must be raised within 7 calendar days of the recorded delivery date.',
            'Returned items must be unused, unwashed, undamaged, and returned in original packaging with all tags, accessories, freebies, and invoice intact.',
          ],
        },
        {
          heading: '2. Non-Returnable / Hygiene-Sensitive Categories',
          body: [
            'For customer safety and hygiene, opened or used Cosmetics, Skincare, Lip Products, Haircare liquids, and pierced Earrings cannot be returned unless received damaged, expired, defective, or incorrect.',
            'Combo packs and multipacks must be returned in full (all included units together).',
          ],
        },
        {
          heading: '3. Defective, Damaged, or Wrong Item Guarantee',
          body: [
            'Received a broken hair clip, missing stone in jewellery, non-working LED gadget, or wrong item? Share clear photos and an unboxing video within 48 hours of delivery — we will arrange a free replacement or full refund.',
          ],
        },
        {
          heading: '4. How to Request a Return or Exchange',
          body: [
            `Step 1: Contact us at ${email} or ${phone} with your Order ID, reason, and product photos.`,
            'Step 2: Once approved, we schedule a reverse pickup (or share return instructions if pickup is unavailable at your PIN code).',
            'Step 3: After warehouse quality check (1–2 business days), your replacement is dispatched or refund is initiated.',
          ],
        },
      ],
    },
    refund: {
      title: 'Refund Policy',
      updated: 'December 2026',
      summary: `Transparent, timely refunds for approved cancellations, returns, and failed online payments at ${brand}.`,
      sections: [
        {
          heading: '1. Refund Eligibility',
          body: [
            'Prepaid orders cancelled before dispatch.',
            'Returned items that pass our warehouse quality inspection.',
            'Orders where payment was debited but the order was not confirmed due to gateway timeout.',
          ],
        },
        {
          heading: '2. Refund Modes & Timelines',
          body: [
            'UPI / Paytm / Wallets: 2–5 business days to the original source account.',
            'Credit / Debit Cards & NetBanking: 5–7 business days depending on your issuing bank.',
            'Cash on Delivery (COD) Orders: Transferred via UPI or NEFT/IMPS bank transfer within 5 business days after collecting verified refund details.',
          ],
        },
        {
          heading: '3. Partial Refunds & Deductions',
          body: [
            'Original shipping charges (if paid on orders below ₹499) are non-refundable unless the return is due to a damaged, defective, or wrong item.',
            'Incomplete returns (missing items from combos/multipacks) may be eligible only for partial credit after inspection.',
          ],
        },
        {
          heading: '4. Delayed Refunds',
          body: [
            `If your bank has not reflected a processed refund within 7 business days, please share your Order ID and UTR/refund reference with ${email} and our team will trace it immediately.`,
          ],
        },
      ],
    },
    cancellation: {
      title: 'Cancellation Policy',
      updated: 'December 2026',
      summary: `Orders at ${brand} can be cancelled quickly prior to warehouse dispatch.`,
      sections: [
        {
          heading: '1. Before Dispatch',
          body: [
            `Orders with status Pending or Confirmed (before handover to courier) may be cancelled at no charge by emailing ${email} or calling ${phone} with your Order ID.`,
            'Prepaid cancellations trigger a 100% refund back to the original payment method.',
          ],
        },
        {
          heading: '2. After Dispatch',
          body: [
            'Once shipped and assigned an AWB number, orders cannot be cancelled mid-transit. You may decline delivery at the doorstep or request an eligible return after receipt.',
          ],
        },
        {
          heading: '3. Cancellation by Store',
          body: [
            'We reserve the right to cancel orders due to unexpected stock exhaustion, damaged quality-check inventory, unserviceable PIN codes, or suspected fraud. Any prepaid amount is refunded in full automatically.',
          ],
        },
      ],
    },
    cookies: {
      title: 'Cookies & Tracking Policy',
      updated: 'December 2026',
      summary: `${brand} uses lightweight browser storage and cookies to keep your shopping cart, wishlist, and account fast, secure, and reliable.`,
      sections: [
        {
          heading: '1. Essential Storage',
          body: [
            'Authentication tokens and tenant keys stored securely in local storage so you remain logged in and isolated to this store.',
            'Shopping cart and session preferences required for checkout to function properly.',
          ],
        },
        {
          heading: '2. Functional & Performance',
          body: [
            'Remembers recently viewed categories, filters, and UI state for faster browsing across desktop and mobile devices.',
          ],
        },
        {
          heading: '3. Managing Cookies',
          body: [
            'You may clear or disable cookies anytime from your browser settings. Note that disabling essential storage may log you out or prevent checkout features from working properly.',
          ],
        },
      ],
    },
    disclaimer: {
      title: 'Product & Website Disclaimer',
      updated: 'December 2026',
      summary: `Important advisories regarding product representation, imitation jewellery care, personal care usage, and general-purpose tools sold on ${brand}.`,
      sections: [
        {
          heading: '1. Display & Color Accuracy',
          body: [
            'Product images are captured under studio lighting. Actual shade, texture, or finish may vary slightly depending on your phone or monitor calibration.',
          ],
        },
        {
          heading: '2. Cosmetics, Skincare & Beauty Advisory',
          body: [
            'Always read ingredient labels and perform a patch test before full application, especially for sensitive skin. Discontinue use immediately if irritation occurs.',
          ],
        },
        {
          heading: '3. Imitation Jewellery & Hair Accessories Care',
          body: [
            'Keep fashion/imitation jewellery away from water, perfumes, hairsprays, and harsh chemicals. Store in airtight pouches to preserve shine and plating longevity.',
          ],
        },
        {
          heading: '4. Electronics & Utility Tools',
          body: [
            'Use charging cables, LED items, and multipurpose tools strictly according to rated voltage and intended purpose. Keep small tools and accessories out of reach of young children.',
          ],
        },
      ],
    },
    legal: {
      title: 'Legal Notice & Grievance Redressal',
      updated: 'December 2026',
      summary: `Published in compliance with the Consumer Protection (E-Commerce) Rules, 2020 and the Information Technology (Intermediary Guidelines) Rules, 2021 of India.`,
      sections: [
        {
          heading: '1. Storefront Operator',
          body: [
            `Business Name: ${brand}`,
            `Customer Support Email: ${email}`,
            `Support Phone: ${phone}`,
            `Business Address: ${config.businessAddress}`,
          ],
        },
        {
          heading: '2. Technology Partner & Platform Operations',
          body: [
            `Technology Partner, Operations & Platform Managed by: ${partner}`,
            `${partner} provides the centralized multi-tenant ecommerce software architecture, cloud infrastructure, security isolation, deployment operations, and technical maintenance powering this platform.`,
          ],
        },
        {
          heading: '3. Grievance Officer & Resolution SLA',
          body: [
            `Designation: ${TENANT_CONFIG.grievanceOfficer}`,
            `Email: ${TENANT_CONFIG.grievanceEmail}`,
            `Acknowledgement Timeline: Within 48 hours of receipt.`,
            `Resolution Timeline: Within 30 calendar days as mandated by Indian e-commerce rules.`,
          ],
        },
        {
          heading: '4. Jurisdiction',
          body: [
            'All legal notices, intellectual property claims, and disputes shall be governed by the laws of the Republic of India.',
          ],
        },
      ],
    },
  };

  return docs[type] || docs.privacy;
}

export default function Policies({ type = 'privacy' }) {
  const { config } = useTenant();
  const { pathname } = useLocation();
  const doc = getPolicySections(type, config);

  return (
    <main className="snnx-container py-8 md:py-12">
      <SeoHead
        title={doc.title}
        description={doc.summary.slice(0, 155)}
        canonicalPath={pathname}
      />

      <div className="mb-8 pb-5 border-b border-[#ECE9F0]">
        <div className="text-xs text-[#787185] mb-2">
          <Link to="/" className="hover:text-[#2D0A4E]">Home</Link> / <span>Policies &amp; Legal</span> /{' '}
          <span className="text-[#16131A] font-semibold">{doc.title}</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold text-[#16131A] tracking-tight">{doc.title}</h1>
        <p className="text-xs text-[#787185] mt-1.5">Last Updated: {doc.updated} · Applicable to {config.shortName}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 items-start">
        {/* Sticky Policy Switcher */}
        <aside className="lg:sticky lg:top-28 rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#787185] px-3 py-2">All Policies</p>
          <nav className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
            {POLICY_NAV.map(({ path, key, label, Icon }) => {
              const active = type === key;
              return (
                <Link
                  key={key}
                  to={path}
                  className={`inline-flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                    active ? 'bg-[#2D0A4E] text-white' : 'text-[#3E384A] hover:bg-[#EFEAF5]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        {/* Policy Document */}
        <article className="space-y-6">
          <div className="p-5 sm:p-6 rounded-2xl bg-[#F6F2FA] border border-[#E6DCF2] text-sm text-[#312A3D] leading-relaxed">
            {doc.summary}
          </div>

          <div className="rounded-2xl border border-[#ECE9F0] bg-white divide-y divide-[#F1EEF5]">
            {doc.sections.map((sec) => (
              <section key={sec.heading} className="p-5 sm:p-6 space-y-2.5">
                <h2 className="text-base sm:text-lg font-extrabold text-[#16131A]">{sec.heading}</h2>
                <ul className="space-y-2 text-xs sm:text-sm text-[#4A4356] leading-relaxed list-disc pl-5">
                  {sec.body.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {/* Technology Partner & Contact Box */}
          <div className="rounded-2xl border border-[#ECE9F0] bg-[#FAF8FC] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#2D0A4E] text-amber-300 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="text-[#787185] font-semibold uppercase tracking-wide text-[10px]">
                  {TENANT_CONFIG.technologyPartnerRole}
                </p>
                <p className="text-sm font-extrabold text-[#16131A]">{TENANT_CONFIG.technologyPartner}</p>
              </div>
            </div>
            <div className="text-xs text-[#4A4356] space-y-1">
              <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-[#2D0A4E]" /> {config.supportEmail}</p>
              <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-[#2D0A4E]" /> {config.supportPhone}</p>
            </div>
          </div>
        </article>
      </div>
    </main>
  );
}

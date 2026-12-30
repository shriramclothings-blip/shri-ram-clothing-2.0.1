import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, ChevronUp, Send } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { useSiteSettings } from '../context/SiteSettingsContext';
import api from '../utils/api';
import toast from 'react-hot-toast';

const InstagramIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
  </svg>
);
const FacebookIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
  </svg>
);
const YoutubeIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
    <path d="M23.495 6.205a3.007 3.007 0 0 0-2.088-2.088c-1.87-.501-9.396-.501-9.396-.501s-7.507-.01-9.396.501A3.007 3.007 0 0 0 .527 6.205a31.247 31.247 0 0 0-.522 5.805 31.247 31.247 0 0 0 .522 5.783 3.007 3.007 0 0 0 2.088 2.088c1.868.502 9.396.502 9.396.502s7.506 0 9.396-.502a3.007 3.007 0 0 0 2.088-2.088 31.247 31.247 0 0 0 .5-5.783 31.247 31.247 0 0 0-.5-5.805zM9.609 15.601V8.408l6.264 3.602z"/>
  </svg>
);
const WhatsAppIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
);

const GENERAL_OFFERS = [
  ['Best Offers', '/shop?sort=popular'],
  ['New Arrivals', '/shop?featured=true'],
];

const MEN_COLLECTION_LINKS = [
  ["Men's Collection", '/shop?gender=men'],
  ['Men Shirts & Polos', '/shop?gender=men&category=shirts'],
  ['Men T-Shirts', '/shop?gender=men&category=t-shirts'],
  ['Jeans & Chinos', '/shop?gender=men&category=jeans'],
  ['Men Kurta Sets & Ethnic', '/shop?gender=men&category=men-kurta-sets'],
  ['Blazers & Jackets', '/shop?gender=men&category=blazers'],
];

const WOMEN_COLLECTION_LINKS = [
  ["Women's Collection", '/shop?gender=women'],
  ['Kurti & Kurta', '/shop?gender=women&category=kurtis'],
  ['Anarkali & Salwar Suits', '/shop?gender=women&category=anarkali-suits'],
  ['Dresses & Tops', '/shop?gender=women&category=dresses'],
];

const QUICK_LINKS = [
  ['Home', '/'],
  ['New Arrivals', '/shop?featured=true'],
  ['My Orders', '/orders'],
  ['Wishlist', '/wishlist'],
  ['My Profile', '/profile'],
  ['Digital Invoice QR', '/my-billing/scan'],
  ['Billing Help', '/my-billing/help'],
  ['Support Center', '/track-query'],
  ['Contact Us', '/contact'],
];

const ACCOUNT_PORTAL_LINKS = [
  ['Customer Sign In', '/login'],
  ['Create Account', '/register'],
  ['Forgot Password', '/forgot-password'],
  ['Reset Password', '/reset-password'],
  ['Recover Account', '/recover-account'],
  ['Creator Portal', '/influencer/dashboard'],
  ['Store Admin Sign In', '/admin/dashboard'],
];

const EXTERNAL_LINKS = [
  ['Seller Portal', 'https://seller.shriramclothings.in'],
  ['Instagram Official', 'https://www.instagram.com/shriramclothings'],
  ['Facebook Official', 'https://www.facebook.com/shriramclothings'],
  ['YouTube Channel', 'https://www.youtube.com/@shriramclothings'],
  ['Pinterest Lookbook', 'https://in.pinterest.com/shriramclothings'],
  ['X (Twitter)', 'https://x.com/shriramclothings'],
  ['LinkedIn Profile', 'https://www.linkedin.com/company/shriramclothings'],
  ['Google Maps Store', 'https://maps.google.com/?q=Silver+Square+Link+Near+Sravan+Choukdi+Bharuch+Gujarat+392001'],
];

const POLICY_LINKS = [
  ['Privacy Policy', '/privacy'],
  ['Terms & Conditions', '/terms'],
  ['Return Policy', '/return-policy'],
  ['Refund Policy', '/refund'],
  ['Shipping Policy', '/shipping'],
  ['Cancellation Policy', '/cancellation'],
  ['Cookies Policy', '/cookies'],
  ['Disclaimer', '/disclaimer'],
  ['Legal Notice', '/legal'],
];

export function ScrollToTopBtn() {
  const [visible, setVisible] = useState(false);
  if (typeof window !== 'undefined') {
    window.onscroll = () => setVisible(window.scrollY > 400);
  }
  if (!visible) return null;
  return (
    <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      style={{ position: 'fixed', bottom: 96, right: 22, width: 44, height: 44, background: '#1a1a18', border: '1px solid #3d3d39', borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 998, transition: 'all 0.2s' }}
      onMouseEnter={e => { e.currentTarget.style.background = '#c9a96e'; e.currentTarget.style.borderColor = '#c9a96e'; }}
      onMouseLeave={e => { e.currentTarget.style.background = '#1a1a18'; e.currentTarget.style.borderColor = '#3d3d39'; }}
      title="Back to top">
      <ChevronUp size={18} color="#faf9f6" />
    </button>
  );
}

export function FloatingWhatsApp({ phone }) {
  const number = (phone || '917984626447').replace(/\D/g, '');
  return (
    <a href={`https://wa.me/${number}?text=Hi%20Shri%20Ram%20Clothings!%20I%20need%20help%20with%20my%20order.`}
      target="_blank" rel="noopener noreferrer"
      style={{ position: 'fixed', bottom: 24, right: 20, width: 52, height: 52, background: '#25d366', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 20px rgba(37,211,102,0.4)', zIndex: 999, textDecoration: 'none', transition: 'all 0.2s', borderRadius: '50%' }}
      onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.08)'}
      onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
      title="Chat on WhatsApp">
      <WhatsAppIcon />
    </a>
  );
}

export default function Footer() {
  const { settings, activeSegments, menEnabled, womenEnabled } = useSiteSettings();
  const [email, setEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);

  const customSegments = (activeSegments || []).filter(s => !s.is_core && s.enabled !== false);
  const COLLECTIONS = [
    ['Shop All Products', '/shop'],
    ...(menEnabled ? MEN_COLLECTION_LINKS : []),
    ...(womenEnabled ? WOMEN_COLLECTION_LINKS : []),
    ...customSegments.map(seg => [seg.label, `/shop?gender=${seg.slug}`]),
    ...GENERAL_OFFERS,
  ];

  const defaultDesc = menEnabled && !womenEnabled
    ? 'Shri Ram Clothings brings together timeless tailoring and contemporary fashion for men. Wear the elegance with style, comfort, and confidence.'
    : !menEnabled && womenEnabled
      ? 'Shri Ram Clothings brings together timeless Indian elegance and contemporary fashion for women. Wear the elegance with style, comfort, and confidence.'
      : 'Shri Ram Clothings brings together timeless Indian elegance and contemporary fashion for men & women. Wear the elegance with style, comfort, and confidence.';

  const phone       = settings.footer_phone    || '+91 79846 26447';
  const emailAddr   = settings.footer_email    || 'support@shriramclothings.in';
  const whatsapp    = (settings.footer_whatsapp || '917984626447').replace(/\D/g, '');
  const address     = settings.footer_address  || 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001, India';
  const rawDesc     = settings.footer_description || '';
  const description = (!rawDesc || (rawDesc.includes('men & women') && (!menEnabled || !womenEnabled)))
    ? defaultDesc
    : rawDesc;

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) return toast.error('Enter a valid email address');
    setSubscribing(true);
    try {
      const res = await api.post('/newsletter/subscribe', { email, source: 'footer' });
      if (res.data?.already) {
        toast("You're already subscribed to Shri Ram Clothings!");
      } else {
        toast.success('Welcome to Shri Ram Clothings! Check your email for confirmation.');
      }
      setEmail('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Subscription failed. Try again.');
    } finally { setSubscribing(false); }
  };

  const linkStyle = { fontSize: 13, color: '#9e9a94', textDecoration: 'none', transition: 'color 0.15s' };
  const hoverGold = (e) => e.currentTarget.style.color = '#c9a96e';
  const unhover   = (e) => e.currentTarget.style.color = '#9e9a94';

  const SOCIALS = [
    { href: settings.footer_instagram || 'https://www.instagram.com/shriramclothings', Icon: InstagramIcon, label: 'Instagram', hoverBg: '#e1306c' },
    { href: settings.footer_facebook  || 'https://www.facebook.com/shriramclothings',  Icon: FacebookIcon,  label: 'Facebook',  hoverBg: '#1877f2' },
    { href: settings.footer_youtube   || 'https://www.youtube.com/@shriramclothings',   Icon: YoutubeIcon,   label: 'YouTube',   hoverBg: '#ff0000' },
    { href: `https://wa.me/${whatsapp}`,                                                 Icon: WhatsAppIcon,  label: 'WhatsApp',  hoverBg: '#25d366' },
  ];

  return (
    <>
      <footer style={{ background: '#141412', color: '#9e9a94', borderTop: '1px solid rgba(201,169,110,0.16)' }}>

        {/* Newsletter */}
        <div style={{ borderBottom: '1px solid rgba(250,249,246,0.08)', padding: 'clamp(28px, 5vw, 40px) 0' }}>
          <div className="wrap">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
              <div style={{ flex: '1 1 240px' }}>
                <p style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(19px, 3vw, 24px)', fontWeight: 600, color: '#faf9f6', marginBottom: 6 }}>
                  Stay Updated with Shri Ram Clothings
                </p>
                <p style={{ fontSize: 13, color: '#8c877e' }}>
                  Exclusive festive drops, new arrivals, and member-only offers delivered to your inbox.
                </p>
              </div>
              <form onSubmit={handleSubscribe} style={{ display: 'flex', gap: 0, flex: '1 1 280px', maxWidth: 460 }}>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="Your email address"
                  style={{ flex: 1, minWidth: 0, padding: '12px 16px', fontSize: 14, background: 'rgba(250,249,246,0.06)', border: '1px solid rgba(250,249,246,0.14)', borderRight: 'none', outline: 'none', color: '#faf9f6', borderRadius: '6px 0 0 6px' }}
                />
                <button type="submit" disabled={subscribing}
                  style={{ flexShrink: 0, padding: '12px 22px', background: '#c9a96e', color: '#1a1a18', border: 'none', fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', cursor: subscribing ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 6, borderRadius: '0 6px 6px 0' }}>
                  <Send size={13} /> {subscribing ? '...' : 'Subscribe'}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Main grid */}
        <div className="wrap" style={{ paddingTop: 'clamp(40px, 6vw, 56px)', paddingBottom: 'clamp(32px, 5vw, 44px)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 'clamp(32px, 5vw, 44px) clamp(20px, 3vw, 32px)', marginBottom: 'clamp(28px, 4vw, 44px)' }}>

            {/* Brand */}
            <div>
              <div style={{ marginBottom: 18 }}>
                <BrandLogo variant="light" size="md" />
              </div>
              <p style={{ fontSize: 13, lineHeight: 1.75, color: '#8c877e', marginBottom: 22, maxWidth: 260 }}>{description}</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {SOCIALS.map(({ href, Icon, label, hoverBg }) => (
                  <a key={label} href={href} target="_blank" rel="noopener noreferrer" title={label}
                    style={{ width: 38, height: 38, borderRadius: 8, background: 'rgba(250,249,246,0.06)', border: '1px solid rgba(250,249,246,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9e9a94', textDecoration: 'none', transition: 'all 0.2s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = hoverBg; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = hoverBg; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(250,249,246,0.06)'; e.currentTarget.style.color = '#9e9a94'; e.currentTarget.style.borderColor = 'rgba(250,249,246,0.1)'; }}>
                    <Icon size={15} />
                  </a>
                ))}
              </div>
            </div>

            {/* Collections */}
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#faf9f6', letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 18, paddingBottom: 10, borderBottom: '1px solid rgba(250,249,246,0.08)' }}>Collections</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {COLLECTIONS.map(([label, to]) => (
                  <Link key={label} to={to} style={linkStyle} onMouseEnter={hoverGold} onMouseLeave={unhover}>{label}</Link>
                ))}
              </div>
            </div>

            {/* Company & Account */}
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#faf9f6', letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 18, paddingBottom: 10, borderBottom: '1px solid rgba(250,249,246,0.08)' }}>Customer &amp; Help</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {QUICK_LINKS.map(([label, to]) => (
                  <Link key={label} to={to} style={linkStyle} onMouseEnter={hoverGold} onMouseLeave={unhover}>{label}</Link>
                ))}
              </div>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#faf9f6', letterSpacing: '0.18em', textTransform: 'uppercase', margin: '22px 0 14px', paddingBottom: 10, borderBottom: '1px solid rgba(250,249,246,0.08)' }}>Policies</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {POLICY_LINKS.map(([label, to]) => (
                  <Link key={label} to={to} style={{ ...linkStyle, fontSize: 12.5 }} onMouseEnter={hoverGold} onMouseLeave={unhover}>{label}</Link>
                ))}
              </div>
            </div>

            {/* Account, Portals & External Links */}
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#faf9f6', letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 18, paddingBottom: 10, borderBottom: '1px solid rgba(250,249,246,0.08)' }}>Account &amp; Access</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {ACCOUNT_PORTAL_LINKS.map(([label, to]) => (
                  <Link key={label} to={to} style={linkStyle} onMouseEnter={hoverGold} onMouseLeave={unhover}>{label}</Link>
                ))}
              </div>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#faf9f6', letterSpacing: '0.18em', textTransform: 'uppercase', margin: '22px 0 14px', paddingBottom: 10, borderBottom: '1px solid rgba(250,249,246,0.08)' }}>Official Portals &amp; Links</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {EXTERNAL_LINKS.map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, fontSize: 12.5 }} onMouseEnter={hoverGold} onMouseLeave={unhover}>
                    {label}
                  </a>
                ))}
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, fontSize: 12.5 }} onMouseEnter={hoverGold} onMouseLeave={unhover}>
                  WhatsApp Concierge
                </a>
              </div>
            </div>

            {/* Client Support */}
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#faf9f6', letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 18, paddingBottom: 10, borderBottom: '1px solid rgba(250,249,246,0.08)' }}>Dedicated Support</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <a href={`tel:${phone.replace(/\s/g, '')}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, textDecoration: 'none', color: '#9e9a94' }} onMouseEnter={hoverGold} onMouseLeave={unhover}>
                  <div style={{ width: 32, height: 32, borderRadius: 6, border: '1px solid rgba(201,169,110,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Phone size={14} color="#c9a96e" /></div>
                  <div>
                    <p style={{ fontSize: 10, color: '#8c877e', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 2 }}>Call</p>
                    <p style={{ fontSize: 13, color: '#d4cfc7' }}>{phone}</p>
                  </div>
                </a>
                <a href={`mailto:${emailAddr}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, textDecoration: 'none', color: '#9e9a94' }} onMouseEnter={hoverGold} onMouseLeave={unhover}>
                  <div style={{ width: 32, height: 32, borderRadius: 6, border: '1px solid rgba(201,169,110,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Mail size={14} color="#c9a96e" /></div>
                  <div>
                    <p style={{ fontSize: 10, color: '#8c877e', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 2 }}>Email</p>
                    <p style={{ fontSize: 12.5, color: '#d4cfc7', wordBreak: 'break-all' }}>{emailAddr}</p>
                  </div>
                </a>
                <a href="https://maps.google.com/?q=Silver+Square+Link+Near+Sravan+Choukdi+Bharuch+Gujarat+392001" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, textDecoration: 'none', color: '#9e9a94' }} onMouseEnter={hoverGold} onMouseLeave={unhover}>
                  <div style={{ width: 32, height: 32, borderRadius: 6, border: '1px solid rgba(201,169,110,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><MapPin size={14} color="#c9a96e" /></div>
                  <div>
                    <p style={{ fontSize: 10, color: '#8c877e', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 2 }}>Store &amp; Office</p>
                    <p style={{ fontSize: 12.5, color: '#9e9a94', lineHeight: 1.65 }}>{address}</p>
                  </div>
                </a>
              </div>
            </div>
          </div>

          {/* Bottom bar */}
          <div style={{ borderTop: '1px solid rgba(250,249,246,0.12)', paddingTop: 'clamp(18px, 3vw, 26px)', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ flex: '1 1 280px' }}>
              <p style={{ fontSize: 13.5, color: '#e8e4dc', marginBottom: 4 }}>
                &copy; {new Date().getFullYear()} Shri Ram Clothings. All Rights Reserved.
              </p>
              <p style={{ fontSize: 12.5, color: '#8c877e' }}>
                Technology, Operations &amp; Platform Management Partner:{' '}
                <span style={{ color: '#c9a96e', fontWeight: 500 }}>Dinesh Global Enterprise Private Limited</span>
              </p>
            </div>
            <p style={{ fontSize: 12.5, color: '#b8a898', letterSpacing: '0.06em', fontWeight: 500 }}>
              Wear the Elegance &middot; Style | Comfort | Confidence
            </p>
          </div>
        </div>
      </footer>
      <FloatingWhatsApp phone={settings.footer_whatsapp} />
      <ScrollToTopBtn />
    </>
  );
}

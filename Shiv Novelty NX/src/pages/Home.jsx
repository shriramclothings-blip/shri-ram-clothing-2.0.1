import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Sparkles, Gem, Scissors, Home as HomeIcon,
  ShoppingBag, Smartphone, Wrench, Star, Truck, RotateCcw,
  ShieldCheck, Headphones,
} from 'lucide-react';
import api from '../utils/api';
import { useSiteSettings } from '../context/SiteSettingsContext';
import ProductCard from '../components/ProductCard';

const CAT_ICONS = {
  'beauty-personal-care': { Icon: Sparkles, bg: '#FDF2F4', color: '#9D174D' },
  'jewellery-imitation': { Icon: Gem, bg: '#FEF7EC', color: '#92400E' },
  'hair-accessories': { Icon: Scissors, bg: '#F8F0FA', color: '#6B21A8' },
  'daily-essentials': { Icon: HomeIcon, bg: '#F1F5F9', color: '#0F2142' },
  'general-accessories': { Icon: ShoppingBag, bg: '#FDF2F8', color: '#831843' },
  'electronics-gadgets': { Icon: Smartphone, bg: '#EFF6FF', color: '#1E3A8A' },
  'general-purpose-tools': { Icon: Wrench, bg: '#F4F4F5', color: '#27272A' },
  'trending-featured': { Icon: Star, bg: '#FEFCE8', color: '#A16207' },
};

const PROMO_TILES = [
  { title: 'Trendy Hair Accessories', sub: 'Style Your Hair, Your Way', img: '/images/promo-hair.jpg', to: '/shop?category=hair-accessories', light: false },
  { title: 'Elegant Jewellery', sub: 'Add a Touch of Elegance', img: '/images/promo-jewellery.jpg', to: '/shop?category=jewellery-imitation', light: true },
  { title: 'Everyday Essentials', sub: 'Smart Choices for a Better You', img: '/images/promo-essentials.jpg', to: '/shop?category=daily-essentials', light: false },
];

export default function Home() {
  const { settings, categories = [] } = useSiteSettings();
  const [banners, setBanners] = useState([]);
  const [products, setProducts] = useState([]);
  const [trending, setTrending] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/homepage/banners'),
      api.get('/products', { params: { limit: 20, sort: 'newest' } }),
      api.get('/products', { params: { limit: 10, trending: 'true' } }),
    ]).then(([bRes, pRes, tRes]) => {
      if (!active) return;
      if (bRes.status === 'fulfilled' && Array.isArray(bRes.value.data)) setBanners(bRes.value.data);
      if (pRes.status === 'fulfilled') setProducts(pRes.value.data?.products || []);
      if (tRes.status === 'fulfilled') setTrending(tRes.value.data?.products || []);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const heroBanner = banners[0] || null;
  const displayTrending = trending.length ? trending : products.slice(0, 10);

  return (
    <main style={{ background: '#FFFFFF', width: '100%', overflowX: 'hidden' }}>
      {/* Full-Screen Edge-to-Edge Hero Banner */}
      <section style={{ width: '100%', position: 'relative', overflow: 'hidden', background: '#F5E9E2' }}>
        <div style={{
          position: 'relative',
          width: '100%',
          minHeight: 'clamp(300px, 42vw, 560px)',
          display: 'flex',
          alignItems: 'center',
        }}>
          <img
            src={heroBanner?.desktop_image || '/images/hero-beauty.jpg'}
            alt={heroBanner?.heading || 'SHIV NOVELTY NX'}
            style={{
              position: 'absolute', inset: 0, width: '100%', height: '100%',
              objectFit: 'cover', objectPosition: 'center right',
            }}
          />
          <div style={{
            position: 'absolute', inset: 0,
            background: 'linear-gradient(90deg, rgba(255,248,243,0.96) 0%, rgba(255,248,243,0.82) 42%, rgba(255,248,243,0.12) 100%)',
          }} />
          <div className="wrap" style={{ position: 'relative', zIndex: 2, paddingTop: 'clamp(28px, 4vw, 56px)', paddingBottom: 'clamp(28px, 4vw, 56px)' }}>
            <div style={{ maxWidth: 'min(620px, 100%)' }}>
              <span style={{
                display: 'inline-block', padding: '5px 14px', borderRadius: 999,
                background: 'rgba(157,23,77,0.1)', color: '#9D174D',
                fontSize: 'clamp(10px, 1vw, 12px)', fontWeight: 800,
                letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 14,
              }}>
                SHIV NOVELTY NX · Shop Smart. Live Better.
              </span>
              <h1 style={{
                fontSize: 'clamp(28px, 4.8vw, 60px)', fontWeight: 900, lineHeight: 1.06,
                color: '#0F2142', margin: '0 0 14px', letterSpacing: '-0.028em',
              }}>
                {heroBanner?.heading || settings.hero_heading || 'Your One-Stop Shop for Beauty, Style & More'}
              </h1>
              <p style={{
                fontSize: 'clamp(13.5px, 1.35vw, 18px)', color: '#334155', lineHeight: 1.55,
                margin: '0 0 26px', maxWidth: 500,
              }}>
                {heroBanner?.subheading || 'Discover trending beauty, imitation jewellery, hair clips, scrunchies, daily essentials & gadgets at the best prices.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <Link to={heroBanner?.cta_link || '/shop'}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8,
                    padding: '13px 28px', borderRadius: 999,
                    background: '#0F2142', color: '#fff',
                    fontSize: 'clamp(12.5px, 1vw, 14px)', fontWeight: 700,
                    textDecoration: 'none', boxShadow: '0 6px 20px rgba(15,33,66,0.22)',
                  }}>
                  {heroBanner?.cta_text || 'Shop Now'} <ArrowRight size={16} />
                </Link>
                <Link to="/shop?category=jewellery-imitation"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '13px 24px', borderRadius: 999,
                    background: 'rgba(255,255,255,0.92)', color: '#0F2142',
                    border: '1.5px solid #cbd5e1',
                    fontSize: 'clamp(12.5px, 1vw, 14px)', fontWeight: 700,
                    textDecoration: 'none',
                  }}>
                  Explore Jewellery
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shop By Category — 8 cols Desktop, 4 cols Tablet/Mobile */}
      <section style={{ padding: 'clamp(22px, 3vw, 36px) 0', borderBottom: '1px solid #f1f5f9' }}>
        <div className="wrap">
          <div className="snnx-cat-grid">
            {categories.slice(0, 8).map((cat) => {
              const meta = CAT_ICONS[cat.slug] || { Icon: Star, bg: '#F8FAFC', color: '#0F2142' };
              const Icon = meta.Icon;
              return (
                <Link key={cat.slug} to={`/shop?category=${cat.slug}`}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                    textDecoration: 'none', textAlign: 'center',
                    padding: '10px 4px', borderRadius: 14,
                  }}>
                  <div style={{
                    width: 'clamp(56px, 5.5vw, 76px)', height: 'clamp(56px, 5.5vw, 76px)',
                    borderRadius: '50%', background: meta.bg, color: meta.color,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: '1px solid rgba(15,33,66,0.06)',
                    boxShadow: '0 2px 10px rgba(15,33,66,0.05)',
                  }}>
                    <Icon size={26} strokeWidth={1.8} />
                  </div>
                  <span style={{ fontSize: 'clamp(11px, 0.9vw, 12.5px)', fontWeight: 700, color: '#0f172a', lineHeight: 1.25 }}>
                    {cat.name}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3 Full-Width Promo Highlight Cards */}
      <section style={{ padding: 'clamp(20px, 2.5vw, 34px) 0' }}>
        <div className="wrap">
          <div className="snnx-promo-grid">
            {PROMO_TILES.map((tile) => (
              <Link key={tile.title} to={tile.to} style={{
                position: 'relative', borderRadius: 18, overflow: 'hidden',
                minHeight: 'clamp(175px, 16vw, 240px)',
                display: 'flex', alignItems: 'center', textDecoration: 'none',
                boxShadow: '0 6px 22px rgba(15,33,66,0.08)',
              }}>
                <img src={tile.img} alt={tile.title} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{
                  position: 'absolute', inset: 0,
                  background: tile.light
                    ? 'linear-gradient(90deg, rgba(15,23,42,0.88) 0%, rgba(15,23,42,0.18) 100%)'
                    : 'linear-gradient(90deg, rgba(255,255,255,0.93) 0%, rgba(255,255,255,0.18) 100%)',
                }} />
                <div style={{ position: 'relative', zIndex: 2, padding: 'clamp(18px, 2vw, 30px)', maxWidth: 260 }}>
                  <h3 style={{ fontSize: 'clamp(18px, 1.8vw, 24px)', fontWeight: 900, lineHeight: 1.15, color: tile.light ? '#fff' : '#0F2142', margin: '0 0 6px' }}>
                    {tile.title}
                  </h3>
                  <p style={{ fontSize: 'clamp(12px, 1vw, 13.5px)', color: tile.light ? '#e2e8f0' : '#475569', margin: '0 0 14px' }}>
                    {tile.sub}
                  </p>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '8px 16px', borderRadius: 999,
                    background: tile.light ? '#fff' : '#0F2142',
                    color: tile.light ? '#0F2142' : '#fff',
                    fontSize: 12, fontWeight: 700,
                  }}>
                    Shop Now <ArrowRight size={13} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Trending Products — Full-Width Responsive Grid (2 / 3 / 4 / 5 cols) */}
      <section style={{ padding: 'clamp(18px, 2.5vw, 34px) 0 clamp(28px, 3.5vw, 48px)' }}>
        <div className="wrap">
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 20 }}>
            <div>
              <h2 style={{ fontSize: 'clamp(20px, 2.4vw, 30px)', fontWeight: 900, color: '#0F2142', margin: 0, letterSpacing: '-0.02em' }}>
                Trending Products
              </h2>
              <p style={{ fontSize: 'clamp(12px, 1vw, 14px)', color: '#64748b', margin: '3px 0 0' }}>
                Most loved beauty, jewellery &amp; everyday finds
              </p>
            </div>
            <Link to="/shop" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: '#2D0A4E', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              View All <ArrowRight size={15} />
            </Link>
          </div>

          {loading ? (
            <div className="snnx-prod-grid">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} style={{ aspectRatio: '1/1.2', borderRadius: 14, background: '#f1f5f9' }} />
              ))}
            </div>
          ) : displayTrending.length === 0 ? (
            <div style={{ padding: 48, borderRadius: 16, border: '1px dashed #cbd5e1', textAlign: 'center', color: '#64748b' }}>
              <p style={{ fontSize: 15, fontWeight: 700, color: '#0F2142', margin: '0 0 6px' }}>New arrivals coming soon!</p>
              <p style={{ fontSize: 13, margin: 0 }}>Browse our categories or check back shortly for freshly stocked items.</p>
            </div>
          ) : (
            <div className="snnx-prod-grid">
              {displayTrending.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          )}
        </div>
      </section>

      {/* Latest Arrivals */}
      {products.length > 0 && (
        <section style={{ padding: 'clamp(28px, 3.5vw, 48px) 0', background: '#F8FAFC', borderTop: '1px solid #e2e8f0' }}>
          <div className="wrap">
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 'clamp(20px, 2.4vw, 30px)', fontWeight: 900, color: '#0F2142', margin: 0, letterSpacing: '-0.02em' }}>
                  Latest Arrivals
                </h2>
                <p style={{ fontSize: 'clamp(12px, 1vw, 14px)', color: '#64748b', margin: '3px 0 0' }}>
                  Freshly added to our store
                </p>
              </div>
              <Link to="/shop?sort=newest" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: '#2D0A4E', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                Shop All <ArrowRight size={15} />
              </Link>
            </div>
            <div className="snnx-prod-grid">
              {products.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* Full-Width Trust Strip */}
      <section style={{ padding: 'clamp(22px, 3vw, 36px) 0', borderTop: '1px solid #e2e8f0', background: '#fff' }}>
        <div className="wrap">
          <div className="snnx-trust-grid">
            {[
              { Icon: Truck, title: 'Free Shipping', desc: 'On all orders above ₹499' },
              { Icon: RotateCcw, title: 'Easy 7-Day Returns', desc: 'Hassle-free replacements' },
              { Icon: ShieldCheck, title: '100% Secure Payments', desc: 'UPI, Cards, NetBanking & COD' },
              { Icon: Headphones, title: 'Dedicated Support', desc: '+91 79846 26447', href: 'tel:+917984626447' },
            ].map(({ Icon, title, desc, href }) => (
              <div key={title} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: 'clamp(12px, 1.5vw, 18px)', borderRadius: 14,
                border: '1px solid #e2e8f0', background: '#FAFBFD',
              }}>
                <div style={{
                  width: 44, height: 44, borderRadius: 12,
                  background: '#0F2142', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  <Icon size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 13.5, fontWeight: 800, color: '#0F2142', margin: 0 }}>{title}</p>
                  {href ? (
                    <a href={href} style={{ fontSize: 12, color: '#2D0A4E', fontWeight: 700, textDecoration: 'none' }}>{desc}</a>
                  ) : (
                    <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>{desc}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

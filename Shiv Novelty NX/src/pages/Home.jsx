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
      api.get('/products', { params: { limit: 16, sort: 'newest' } }),
      api.get('/products', { params: { limit: 8, trending: 'true' } }),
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
  const displayTrending = trending.length ? trending : products.slice(0, 8);

  return (
    <main style={{ background: '#FFFFFF' }}>
      {/* Hero Banner */}
      <section style={{ padding: '16px 0' }}>
        <div className="wrap">
          <div style={{
            position: 'relative', borderRadius: 20, overflow: 'hidden',
            minHeight: 'clamp(280px, 38vw, 440px)',
            background: '#F5E9E2',
            display: 'flex', alignItems: 'center',
            boxShadow: '0 8px 30px rgba(15,33,66,0.08)',
          }}>
            <img
              src={heroBanner?.desktop_image || '/images/hero-beauty.jpg'}
              alt={heroBanner?.heading || 'SHIV NOVELTY NX'}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center right' }}
            />
            <div style={{
              position: 'absolute', inset: 0,
              background: 'linear-gradient(90deg, rgba(255,248,243,0.95) 0%, rgba(255,248,243,0.82) 45%, rgba(255,248,243,0.12) 100%)',
            }} />
            <div style={{ position: 'relative', zIndex: 2, padding: 'clamp(24px, 5vw, 60px)', maxWidth: 560 }}>
              <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#9D174D', marginBottom: 10 }}>
                SHIV NOVELTY NX · Shop Smart. Live Better.
              </p>
              <h1 style={{ fontSize: 'clamp(28px, 4.4vw, 52px)', fontWeight: 900, lineHeight: 1.08, color: '#0F2142', margin: '0 0 12px', letterSpacing: '-0.025em' }}>
                {heroBanner?.heading || settings.hero_heading || 'Your One-Stop Shop for Beauty, Style & More'}
              </h1>
              <p style={{ fontSize: 'clamp(13px, 1.4vw, 16px)', color: '#475569', lineHeight: 1.55, margin: '0 0 24px', maxWidth: 460 }}>
                {heroBanner?.subheading || 'Discover trendy beauty, imitation jewellery, hair clips, scrunchies, daily essentials & gadgets at the best prices.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <Link to={heroBanner?.cta_link || '/shop'}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 26px', borderRadius: 999, background: '#0F2142', color: '#fff', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>
                  {heroBanner?.cta_text || 'Shop Now'} <ArrowRight size={16} />
                </Link>
                <Link to="/shop?category=jewellery-imitation"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '12px 22px', borderRadius: 999, background: '#fff', color: '#0F2142', border: '1.5px solid #cbd5e1', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>
                  Explore Jewellery
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shop By Category — 8 Dynamic Non-Clothing Categories */}
      <section style={{ padding: '20px 0 28px' }}>
        <div className="wrap">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))', gap: 14 }}>
            {categories.slice(0, 8).map((cat) => {
              const meta = CAT_ICONS[cat.slug] || { Icon: Star, bg: '#F8FAFC', color: '#0F2142' };
              const Icon = meta.Icon;
              return (
                <Link key={cat.slug} to={`/shop?category=${cat.slug}`}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textDecoration: 'none', textAlign: 'center', padding: '10px 6px', borderRadius: 14, transition: 'transform 0.2s' }}>
                  <div style={{ width: 68, height: 68, borderRadius: '50%', background: meta.bg, color: meta.color, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(15,33,66,0.06)' }}>
                    <Icon size={28} strokeWidth={1.8} />
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', lineHeight: 1.25 }}>{cat.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3 Promo Highlight Cards */}
      <section style={{ padding: '0 0 36px' }}>
        <div className="wrap">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            {PROMO_TILES.map((tile) => (
              <Link key={tile.title} to={tile.to} style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', minHeight: 185, display: 'flex', alignItems: 'center', textDecoration: 'none', boxShadow: '0 4px 16px rgba(15,33,66,0.08)' }}>
                <img src={tile.img} alt={tile.title} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{ position: 'absolute', inset: 0, background: tile.light ? 'linear-gradient(90deg, rgba(15,23,42,0.86) 0%, rgba(15,23,42,0.2) 100%)' : 'linear-gradient(90deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.2) 100%)' }} />
                <div style={{ position: 'relative', zIndex: 2, padding: 22, maxWidth: 220 }}>
                  <h3 style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.15, color: tile.light ? '#fff' : '#0F2142', margin: '0 0 6px' }}>{tile.title}</h3>
                  <p style={{ fontSize: 12.5, color: tile.light ? '#e2e8f0' : '#475569', margin: '0 0 14px' }}>{tile.sub}</p>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 14px', borderRadius: 999, background: tile.light ? '#fff' : '#0F2142', color: tile.light ? '#0F2142' : '#fff', fontSize: 11.5, fontWeight: 700 }}>
                    Shop Now <ArrowRight size={12} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Trending / Featured Products */}
      <section style={{ padding: '8px 0 40px' }}>
        <div className="wrap">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <div>
              <h2 style={{ fontSize: 'clamp(20px, 2.5vw, 26px)', fontWeight: 900, color: '#0F2142', margin: 0 }}>Trending Products</h2>
              <p style={{ fontSize: 12.5, color: '#64748b', margin: '2px 0 0' }}>Most loved beauty, jewellery &amp; everyday finds</p>
            </div>
            <Link to="/shop" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: '#2D0A4E', textDecoration: 'none' }}>
              View All <ArrowRight size={14} />
            </Link>
          </div>

          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 16 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} style={{ height: 300, borderRadius: 14, background: '#f1f5f9' }} />
              ))}
            </div>
          ) : displayTrending.length === 0 ? (
            <div style={{ padding: 48, borderRadius: 16, border: '1px dashed #cbd5e1', textAlign: 'center', color: '#64748b' }}>
              <p style={{ fontSize: 15, fontWeight: 700, color: '#0F2142', margin: '0 0 6px' }}>New arrivals coming soon!</p>
              <p style={{ fontSize: 13, margin: 0 }}>Browse our categories or check back shortly for freshly stocked items.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }}>
              {displayTrending.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          )}
        </div>
      </section>

      {/* Latest Arrivals (when more than trending) */}
      {products.length > 0 && (
        <section style={{ padding: '24px 0 48px', background: '#F8FAFC', borderTop: '1px solid #e2e8f0' }}>
          <div className="wrap">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <h2 style={{ fontSize: 'clamp(20px, 2.5vw, 26px)', fontWeight: 900, color: '#0F2142', margin: 0 }}>Latest Arrivals</h2>
              <Link to="/shop?sort=newest" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: '#2D0A4E', textDecoration: 'none' }}>
                Shop All <ArrowRight size={14} />
              </Link>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }}>
              {products.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* Trust Strip */}
      <section style={{ padding: '28px 0', borderTop: '1px solid #e2e8f0', background: '#fff' }}>
        <div className="wrap" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16 }}>
          {[
            { Icon: Truck, title: 'Free Shipping', desc: 'On all orders above ₹499' },
            { Icon: RotateCcw, title: 'Easy 7-Day Returns', desc: 'Hassle-free replacements' },
            { Icon: ShieldCheck, title: '100% Secure Payments', desc: 'UPI, Cards, NetBanking & COD' },
            { Icon: Headphones, title: 'Dedicated Support', desc: '+91 79846 26447' },
          ].map(({ Icon, title, desc }) => (
            <div key={title} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, border: '1px solid #f1f5f9' }}>
              <div style={{ width: 42, height: 42, borderRadius: 10, background: '#F2F5FA', color: '#0F2142', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={20} />
              </div>
              <div>
                <p style={{ fontSize: 13, fontWeight: 800, color: '#0F2142', margin: 0 }}>{title}</p>
                <p style={{ fontSize: 11.5, color: '#64748b', margin: 0 }}>{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

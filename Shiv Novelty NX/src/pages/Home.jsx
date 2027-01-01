import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ChevronLeft, ChevronRight, Volume2, VolumeX,
  Sparkles, Gem, Scissors, Home as HomeIcon,
  ShoppingBag, Smartphone, Wrench, Star, Truck, RotateCcw,
  ShieldCheck, Headphones,
} from 'lucide-react';
import api from '../utils/api';
import { useSiteSettings } from '../context/SiteSettingsContext';
import ProductCard from '../components/ProductCard';

const AUTO_SCROLL_MS = 5000;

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

const DEFAULT_HERO_SLIDES = [
  {
    id: 'def-1',
    kicker: 'SHIV NOVELTY NX · Shop Smart. Live Better.',
    heading: 'Your One-Stop Shop for Beauty, Style & More',
    subheading: 'Discover trending beauty, imitation jewellery, hair clips, scrunchies, daily essentials & gadgets at the best prices.',
    desktop_image: '/images/hero-beauty.jpg',
    cta_text: 'Shop Now',
    cta_link: '/shop',
  },
  {
    id: 'def-2',
    kicker: 'NEW COLLECTION',
    heading: 'Trendy Hair Accessories',
    subheading: 'Elegant clutches, scrunchies, hair bands & bridal hair combs for every occasion.',
    desktop_image: '/images/promo-hair.jpg',
    cta_text: 'Explore Hair Accessories',
    cta_link: '/shop?category=hair-accessories',
  },
  {
    id: 'def-3',
    kicker: 'FESTIVE & EVERYDAY GLAM',
    heading: 'Imitation Jewellery Sets',
    subheading: 'Statement necklaces, earrings, bangles & fashion jewellery crafted for lasting shine.',
    desktop_image: '/images/promo-jewellery.jpg',
    cta_text: 'Explore Jewellery',
    cta_link: '/shop?category=jewellery-imitation',
  },
];

const PROMO_TILES = [
  { title: 'Trendy Hair Accessories', sub: 'Style Your Hair, Your Way', img: '/images/promo-hair.jpg', to: '/shop?category=hair-accessories', light: false },
  { title: 'Elegant Jewellery', sub: 'Add a Touch of Elegance', img: '/images/promo-jewellery.jpg', to: '/shop?category=jewellery-imitation', light: true },
  { title: 'Everyday Essentials', sub: 'Smart Choices for a Better You', img: '/images/promo-essentials.jpg', to: '/shop?category=daily-essentials', light: false },
];

/** Reusable 5-second auto-scrolling Photo + Video Banner Carousel */
function BannerCarousel({ slides, height = 'clamp(300px, 42vw, 560px)', rounded = false, fallbackLabel = '' }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const timerRef = useRef(null);

  const count = slides.length;
  const safeIndex = count > 0 ? index % count : 0;
  const active = slides[safeIndex];

  useEffect(() => {
    if (count <= 1 || paused) return;
    timerRef.current = setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, AUTO_SCROLL_MS);
    return () => clearInterval(timerRef.current);
  }, [count, paused]);

  const goPrev = () => setIndex((i) => (i - 1 + count) % count);
  const goNext = () => setIndex((i) => (i + 1) % count);

  if (!active) return null;

  const hasVideo = Boolean(active.video_url);
  const focal = active.focal_point || '50% 50%';
  const showText = Boolean(active.heading || active.subheading || active.cta_text);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      style={{
        position: 'relative',
        width: '100%',
        minHeight: height,
        overflow: 'hidden',
        borderRadius: rounded ? 18 : 0,
        background: '#0F2142',
        display: 'flex',
        alignItems: 'center',
        boxShadow: rounded ? '0 8px 28px rgba(15,33,66,0.1)' : 'none',
      }}
    >
      {/* Background Media: Video (priority) or Responsive Photo */}
      {slides.map((s, idx) => {
        const isCurrent = idx === safeIndex;
        const vid = s.video_url;
        const pos = s.focal_point || (idx === 0 ? 'center right' : '50% 50%');
        return (
          <div
            key={s.id || idx}
            style={{
              position: 'absolute',
              inset: 0,
              opacity: isCurrent ? 1 : 0,
              transition: 'opacity 0.65s ease',
              pointerEvents: isCurrent ? 'auto' : 'none',
            }}
          >
            {vid ? (
              <video
                src={vid}
                poster={s.desktop_image || undefined}
                autoPlay
                muted={muted}
                loop
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: pos }}
              />
            ) : (
              <picture>
                {s.mobile_image && <source media="(max-width: 767px)" srcSet={s.mobile_image} />}
                <img
                  src={s.desktop_image || s.mobile_image || '/images/hero-beauty.jpg'}
                  alt={s.heading || fallbackLabel || 'SHIV NOVELTY NX'}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: pos }}
                />
              </picture>
            )}
          </div>
        );
      })}

      {/* Contrast Scrim (only when text overlay is shown) */}
      {showText && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 1,
          background: 'linear-gradient(90deg, rgba(15,33,66,0.82) 0%, rgba(15,33,66,0.48) 46%, rgba(15,33,66,0.08) 100%)',
        }} />
      )}

      {/* Overlay Content */}
      {showText && (
        <div className={rounded ? '' : 'wrap'} style={{
          position: 'relative', zIndex: 2, width: '100%',
          padding: rounded ? 'clamp(22px, 3vw, 44px)' : undefined,
          paddingTop: 'clamp(28px, 4vw, 56px)',
          paddingBottom: 'clamp(36px, 4.5vw, 64px)',
        }}>
          <div style={{ maxWidth: 'min(620px, 100%)' }}>
            {(active.kicker || fallbackLabel) && (
              <span style={{
                display: 'inline-block', padding: '5px 14px', borderRadius: 999,
                background: 'rgba(255,255,255,0.16)', backdropFilter: 'blur(6px)',
                color: '#FDE68A', fontSize: 'clamp(10px, 0.95vw, 12px)', fontWeight: 800,
                letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 14,
                border: '1px solid rgba(255,255,255,0.2)',
              }}>
                {active.kicker || fallbackLabel}
              </span>
            )}
            {active.heading && (
              <h2 style={{
                fontSize: rounded ? 'clamp(22px, 3.2vw, 40px)' : 'clamp(28px, 4.8vw, 60px)',
                fontWeight: 900, lineHeight: 1.08, color: '#FFFFFF',
                margin: '0 0 12px', letterSpacing: '-0.025em',
                textShadow: '0 2px 16px rgba(0,0,0,0.25)',
              }}>
                {active.heading}
              </h2>
            )}
            {active.subheading && (
              <p style={{
                fontSize: 'clamp(13px, 1.3vw, 17px)', color: 'rgba(241,245,249,0.92)',
                lineHeight: 1.55, margin: '0 0 24px', maxWidth: 480,
              }}>
                {active.subheading}
              </p>
            )}
            {active.cta_text && (
              <Link to={active.cta_link || '/shop'}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  padding: '12px 26px', borderRadius: 999,
                  background: '#FFFFFF', color: '#0F2142',
                  fontSize: 'clamp(12.5px, 1vw, 14px)', fontWeight: 800,
                  textDecoration: 'none', boxShadow: '0 6px 22px rgba(0,0,0,0.25)',
                }}>
                {active.cta_text} <ArrowRight size={16} />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Video Mute Toggle */}
      {hasVideo && (
        <button
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          style={{
            position: 'absolute', bottom: 16, right: 16, zIndex: 4,
            width: 36, height: 36, borderRadius: '50%',
            background: 'rgba(15,33,66,0.75)', color: '#fff',
            border: '1px solid rgba(255,255,255,0.25)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          }}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      )}

      {/* Prev / Next Arrows */}
      {count > 1 && (
        <>
          <button
            onClick={goPrev}
            aria-label="Previous slide"
            style={{
              position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', zIndex: 3,
              width: 38, height: 38, borderRadius: '50%',
              background: 'rgba(255,255,255,0.88)', color: '#0F2142',
              border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
            }}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            onClick={goNext}
            aria-label="Next slide"
            style={{
              position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', zIndex: 3,
              width: 38, height: 38, borderRadius: '50%',
              background: 'rgba(255,255,255,0.88)', color: '#0F2142',
              border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
            }}
          >
            <ChevronRight size={20} />
          </button>

          {/* Pagination Dots + 5s Auto-Scroll Progress */}
          <div style={{
            position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)',
            zIndex: 3, display: 'flex', alignItems: 'center', gap: 8,
            padding: '5px 10px', borderRadius: 999, background: 'rgba(15,33,66,0.45)',
          }}>
            {slides.map((s, idx) => (
              <button
                key={s.id || idx}
                onClick={() => setIndex(idx)}
                aria-label={`Slide ${idx + 1}`}
                style={{
                  width: idx === safeIndex ? 24 : 8,
                  height: 8,
                  borderRadius: 999,
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  transition: 'all 0.25s ease',
                  background: idx === safeIndex ? '#FFFFFF' : 'rgba(255,255,255,0.48)',
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function Home() {
  const { settings, categories = [] } = useSiteSettings();
  const [heroBanners, setHeroBanners] = useState([]);
  const [midBanners, setMidBanners] = useState([]);
  const [products, setProducts] = useState([]);
  const [trending, setTrending] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/homepage/banners'),
      api.get('/homepage/mid-banners'),
      api.get('/products', { params: { limit: 20, sort: 'newest' } }),
      api.get('/products', { params: { limit: 10, trending: 'true' } }),
    ]).then(([bRes, mRes, pRes, tRes]) => {
      if (!active) return;
      if (bRes.status === 'fulfilled' && Array.isArray(bRes.value.data)) setHeroBanners(bRes.value.data);
      if (mRes.status === 'fulfilled' && Array.isArray(mRes.value.data)) setMidBanners(mRes.value.data);
      if (pRes.status === 'fulfilled') setProducts(pRes.value.data?.products || []);
      if (tRes.status === 'fulfilled') setTrending(tRes.value.data?.products || []);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const heroSlides = heroBanners.length > 0
    ? heroBanners
    : DEFAULT_HERO_SLIDES.map((s, i) => i === 0 && settings.hero_heading ? { ...s, heading: settings.hero_heading } : s);

  const displayTrending = trending.length ? trending : products.slice(0, 10);

  return (
    <main style={{ background: '#FFFFFF', width: '100%', overflowX: 'hidden' }}>
      {/* 1. Full-Screen 5-Second Auto-Scrolling Hero Banner (Photo + Video) */}
      <section style={{ width: '100%' }}>
        <BannerCarousel slides={heroSlides} height="clamp(300px, 42vw, 560px)" fallbackLabel="SHIV NOVELTY NX · Shop Smart. Live Better." />
      </section>

      {/* 2. Shop By Category — 8 cols Desktop, 4 cols Tablet/Mobile */}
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

      {/* 3. Live Middle Banners Carousel (5s Auto-Scroll + Photo & Video Upload!) */}
      {midBanners.length > 0 && (
        <section style={{ padding: 'clamp(20px, 2.5vw, 32px) 0 0' }}>
          <div className="wrap">
            <BannerCarousel slides={midBanners} height="clamp(200px, 26vw, 360px)" rounded fallbackLabel="Featured Campaign" />
          </div>
        </section>
      )}

      {/* 4. 3 Full-Width Promo Highlight Cards */}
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

      {/* 5. Trending Products — Full-Width Responsive Grid (2 / 3 / 4 / 5 cols) */}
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

      {/* 6. Latest Arrivals */}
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

      {/* 7. Full-Width Trust Strip */}
      <section style={{ padding: 'clamp(22px, 3vw, 36px) 0', borderTop: '1px solid #e2e8f0', background: '#fff' }}>
        <div className="wrap">
          <div className="snnx-trust-grid">
            {[
              { Icon: Truck, title: 'Free Shipping', desc: 'On all orders above ₹1599' },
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

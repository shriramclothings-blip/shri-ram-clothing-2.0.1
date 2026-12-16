import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, ChevronLeft, ChevronRight, Volume2, VolumeX,
  ShoppingBag, Truck, ShieldCheck, Ban, Headphones, Sparkles
} from 'lucide-react';
import ProductCard from '../components/ProductCard';
import api from '../utils/api';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { getGuestSessionId } from '../utils/sessionTracking';

// ── Fallback Hero (uses official Brand Logo cleanly, zero product photos) ──
function StaticHero({ settings, menEnabled = true, womenEnabled = true, customSegments = [] }) {
  const onlyMen = menEnabled && !womenEnabled;
  const onlyWomen = womenEnabled && !menEnabled;
  const defaultSub = onlyMen
    ? 'Tailored fashion for every occasion.\nSignature Menswear.'
    : onlyWomen
      ? 'Timeless Indian & western fashion.\nCrafted for Women.'
      : 'Premium fashion for every occasion.\nFor Men & Women.';
  const rawSub = settings.hero_subheading || '';
  const safeSub = !rawSub || (rawSub.includes('Men & Women') && (!menEnabled || !womenEnabled))
    ? defaultSub
    : rawSub;

  const allSlides = [
    {
      kicker: 'WEAR THE ELEGANCE',
      heading: settings.hero_heading || 'Shri Ram Clothings',
      pillars: ['Style', 'Comfort', 'Confidence'],
      sub: safeSub,
      cta: settings.hero_cta_text || 'Shop Now',
      ctaLink: settings.hero_cta_link || '/shop',
      forMen: false, forWomen: false,
    },
    {
      kicker: 'KURTI & KURTA EDIT',
      heading: 'Timeless Ethnic Grace',
      pillars: ['Crafted', 'Breathable', 'Authentic'],
      sub: 'Handpicked Kurtis, Kurta Sets & Anarkalis\ndesigned for effortless everyday elegance.',
      cta: 'Explore Ethnic',
      ctaLink: '/shop?gender=women&category=kurtis',
      forMen: false, forWomen: true,
    },
    {
      kicker: "MEN'S TAILORING",
      heading: 'Refined Everyday Style',
      pillars: ['Sharp', 'Versatile', 'Durable'],
      sub: 'Tailored shirts, polos, denim & ethnic wear\nbuilt for work, weekends & occasions.',
      cta: "Shop Men's",
      ctaLink: '/shop?gender=men',
      forMen: true, forWomen: false,
    },
    ...customSegments.filter(s => s.show_on_home !== false).map(seg => ({
      kicker: `${seg.label.toUpperCase()} COLLECTION`,
      heading: seg.tagline || `${seg.label} Collection`,
      pillars: ['Quality', 'Style', 'Comfort'],
      sub: seg.description || `Explore curated ${seg.label} styles from Shri Ram Clothings.`,
      cta: `Shop ${seg.label}`,
      ctaLink: `/shop?gender=${seg.slug}`,
      forMen: false, forWomen: false,
    })),
  ];

  const slides = allSlides.filter(s => {
    if (s.forMen   && !menEnabled)   return false;
    if (s.forWomen && !womenEnabled) return false;
    return true;
  });
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    if (!slides.length) return;
    const t = setInterval(() => setSlide(s => (s + 1) % slides.length), 6000);
    return () => clearInterval(t);
  }, [slides.length]);

  const active = slides[slide % slides.length] || slides[0];

  return (
    <section style={{ position: 'relative', background: '#141412', overflow: 'hidden' }}>
      <div style={{
        position: 'relative',
        width: '100%',
        minHeight: 'clamp(420px, 56vw, 540px)',
        display: 'flex',
        alignItems: 'center',
      }}>
        {/* Official Brand Logo ambient backdrop */}
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          paddingRight: '8%',
          pointerEvents: 'none',
        }}>
          <img
            src="/logo-light.png"
            alt="Shri Ram Clothings"
            style={{ width: 'clamp(220px, 30vw, 420px)', height: 'auto', opacity: 0.22, objectFit: 'contain' }}
          />
        </div>

        {/* Editorial Left-to-Right Gradient Scrim matching reference */}
        <div style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(95deg, rgba(26,24,21,0.88) 0%, rgba(26,24,21,0.68) 44%, rgba(26,24,21,0.18) 78%, rgba(26,24,21,0.05) 100%)',
        }} />

        {/* Content */}
        <div className="wrap" style={{ position: 'relative', zIndex: 2, width: '100%', paddingTop: 48, paddingBottom: 60 }}>
          <div style={{ maxWidth: 560 }}>
            <p style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: '0.24em',
              textTransform: 'uppercase',
              color: 'rgba(250,249,246,0.82)',
              marginBottom: 14,
            }}>
              {active.kicker}
            </p>

            <h1 style={{
              fontFamily: "'Inter', sans-serif",
              fontWeight: 700,
              fontSize: 'clamp(34px, 4.8vw, 56px)',
              color: '#ffffff',
              lineHeight: 1.08,
              letterSpacing: '-0.02em',
              marginBottom: 14,
            }}>
              {active.heading}
            </h1>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px 18px',
              fontSize: 'clamp(15px, 1.8vw, 20px)',
              fontWeight: 400,
              color: 'rgba(250,249,246,0.92)',
              marginBottom: 18,
            }}>
              {active.pillars.map((p, idx) => (
                <span key={p} style={{ display: 'inline-flex', alignItems: 'center', gap: 18 }}>
                  <span>{p}</span>
                  {idx < active.pillars.length - 1 && (
                    <span style={{ width: 1, height: 18, background: 'rgba(250,249,246,0.45)', display: 'inline-block' }} />
                  )}
                </span>
              ))}
            </div>

            <p style={{
              fontSize: 'clamp(13.5px, 1.4vw, 15.5px)',
              color: 'rgba(250,249,246,0.82)',
              lineHeight: 1.65,
              marginBottom: 28,
              whiteSpace: 'pre-line',
              maxWidth: 400,
            }}>
              {active.sub}
            </p>

            <Link
              to={active.ctaLink}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '13px 26px',
                background: '#f7f4ef',
                color: '#1a1a18',
                fontSize: 13.5,
                fontWeight: 600,
                borderRadius: 6,
                textDecoration: 'none',
                boxShadow: '0 6px 20px rgba(0,0,0,0.18)',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = '#c9a96e'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = '#f7f4ef'; e.currentTarget.style.transform = 'translateY(0)'; }}
            >
              {active.cta} <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        {/* Bottom-left progress indicator bars matching reference */}
        <div className="wrap" style={{ position: 'absolute', bottom: 22, left: 0, right: 0, zIndex: 3 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {slides.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setSlide(idx)}
                aria-label={`Slide ${idx + 1}`}
                style={{
                  width: 32,
                  height: 4,
                  borderRadius: 2,
                  border: 'none',
                  cursor: 'pointer',
                  background: idx === slide ? '#ffffff' : 'rgba(255,255,255,0.35)',
                  transition: 'background 0.25s ease',
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── CMS Hero Banner Slider ──
function HeroBanner({ banners, loading = false, settings, menEnabled, womenEnabled, customSegments = [] }) {
  const [current, setCurrent] = useState(0);
  const [loadedImgs, setLoadedImgs] = useState({});
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 640
  );

  const visibleBanners = (banners || []).filter(ban => {
    const link = String(ban.cta_link || '').toLowerCase();
    if (!womenEnabled && (link.includes('gender=women') || link.includes('category=kurtis') || link.includes('anarkali') || link.includes('salwar'))) return false;
    if (!menEnabled && link.includes('gender=men')) return false;
    return true;
  });

  useEffect(() => {
    const fn = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', fn, { passive: true });
    return () => window.removeEventListener('resize', fn);
  }, []);

  useEffect(() => {
    if (visibleBanners.length <= 1) return;
    const t = setInterval(() => setCurrent(c => (c + 1) % visibleBanners.length), 5500);
    return () => clearInterval(t);
  }, [visibleBanners.length]);

  // While banners API is loading, show the official Brand Logo on a calm dark editorial canvas (never product photos)
  if (loading) {
    return (
      <section style={{ position: 'relative', background: '#141412', overflow: 'hidden' }}>
        <div
          aria-label="Loading banner"
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: isMobile ? '16/9' : '16/6.5',
            maxHeight: isMobile ? 340 : 560,
            minHeight: isMobile ? 220 : 420,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            padding: '24px 16px',
            background: 'radial-gradient(ellipse 65% 65% at 50% 45%, rgba(201,169,110,0.09) 0%, #141412 72%)',
          }}
        >
          <img
            src="/logo-light.png"
            alt="Shri Ram Clothings"
            style={{
              width: 'clamp(170px, 28vw, 310px)',
              height: 'auto',
              objectFit: 'contain',
              opacity: 0.92,
            }}
          />
          <div style={{ width: 96, height: 2, borderRadius: 2, background: 'rgba(201,169,110,0.22)', overflow: 'hidden' }}>
            <div style={{ width: '55%', height: '100%', background: '#c9a96e', borderRadius: 2 }} />
          </div>
          <span style={{ fontSize: 10.5, fontWeight: 600, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'rgba(201,169,110,0.85)' }}>
            Style &middot; Comfort &middot; Confidence
          </span>
        </div>
      </section>
    );
  }

  if (!visibleBanners.length) {
    return <StaticHero settings={settings} menEnabled={menEnabled} womenEnabled={womenEnabled} customSegments={customSegments} />;
  }

  return (
    <section style={{ position: 'relative', background: '#1a1a18', overflow: 'hidden' }}>
      <div style={{
        position: 'relative',
        width: '100%',
        height: isMobile ? 'auto' : undefined,
        aspectRatio: isMobile ? 'auto' : '16/6.5',
        maxHeight: isMobile ? 'none' : 560,
        minHeight: isMobile ? 220 : 420,
      }}>
        {visibleBanners.map((ban, i) => {
          const bgImg = (isMobile && ban.mobile_image) ? ban.mobile_image : ban.desktop_image;
          const isActive = i === (current % visibleBanners.length);
          const isImgReady = !bgImg || Boolean(loadedImgs[ban.id]);
          const markLoaded = () => setLoadedImgs(prev => (prev[ban.id] ? prev : { ...prev, [ban.id]: true }));
          return (
            <div key={ban.id} style={{
              position: isMobile ? 'relative' : 'absolute',
              inset: isMobile ? undefined : 0,
              display: isMobile ? (isActive ? 'block' : 'none') : 'block',
              transition: isMobile ? 'none' : 'opacity 0.7s ease',
              opacity: isMobile ? 1 : (isActive ? 1 : 0),
              pointerEvents: isActive ? 'auto' : 'none',
              width: '100%',
              height: isMobile ? 'auto' : '100%',
              background: '#141412',
            }}>
              {/* Brand logo shown cleanly behind uploaded banner until the image finishes loading */}
              {bgImg && !ban.video_url && !isImgReady && (
                <div style={{
                  position: 'absolute',
                  inset: 0,
                  minHeight: isMobile ? 220 : undefined,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'radial-gradient(ellipse 65% 65% at 50% 45%, rgba(201,169,110,0.08) 0%, #141412 72%)',
                  zIndex: 1,
                }}>
                  <img
                    src="/logo-light.png"
                    alt="Shri Ram Clothings"
                    style={{ width: 'clamp(160px, 24vw, 260px)', height: 'auto', opacity: 0.85, objectFit: 'contain' }}
                  />
                </div>
              )}
              {bgImg && !ban.video_url && (
                <img
                  src={bgImg}
                  alt={ban.heading || 'Shri Ram Clothings'}
                  onLoad={markLoaded}
                  onError={markLoaded}
                  style={{
                    width: '100%',
                    height: isMobile ? (isImgReady ? 'auto' : 220) : '100%',
                    objectFit: isMobile ? 'contain' : 'cover',
                    objectPosition: ban.focal_point || 'center center',
                    display: 'block',
                    background: '#141412',
                    opacity: isImgReady ? 1 : 0,
                    transition: 'opacity 0.35s ease',
                  }}
                  loading={i === 0 ? 'eager' : 'lazy'}
                />
              )}
              {ban.video_url && !isMobile && (
                <video
                  src={ban.video_url}
                  autoPlay muted loop playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', background: '#1a1a18' }}
                />
              )}
              {ban.video_url && isMobile && bgImg && (
                <img
                  src={bgImg}
                  alt={ban.heading || 'Shri Ram Clothings'}
                  style={{ width: '100%', objectFit: 'contain', display: 'block', background: '#1a1a18' }}
                  loading={i === 0 ? 'eager' : 'lazy'}
                />
              )}
              {ban.video_url && isMobile && !bgImg && (
                <video
                  src={ban.video_url}
                  autoPlay muted loop playsInline
                  style={{ width: '100%', objectFit: 'contain', display: 'block', background: '#1a1a18' }}
                />
              )}
              {!bgImg && !ban.video_url && <div style={{ width: '100%', height: '100%', background: '#1a1a18' }} />}

              {!isMobile && (
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(100deg, rgba(20,18,16,0.86) 0%, rgba(20,18,16,0.48) 52%, transparent 100%)' }} />
              )}

              {(ban.heading || ban.cta_text) && (
                isMobile ? (
                  <div style={{ background: '#1a1a18', padding: '20px 20px 28px' }}>
                    <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#c9a96e', display: 'block', marginBottom: 8 }}>
                      Shri Ram Clothings
                    </span>
                    {ban.heading && (
                      <h2 style={{ fontSize: 26, fontWeight: 700, color: '#faf9f6', lineHeight: 1.15, marginBottom: 8 }}>
                        {ban.heading}
                      </h2>
                    )}
                    {ban.subheading && (
                      <p style={{ fontSize: 13.5, color: 'rgba(250,249,246,0.75)', marginBottom: 18, lineHeight: 1.6 }}>
                        {ban.subheading}
                      </p>
                    )}
                    {ban.cta_text && (
                      <Link to={ban.cta_link || '/shop'} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 24px', background: '#f7f4ef', color: '#1a1a18', fontSize: 12, fontWeight: 700, borderRadius: 6, textDecoration: 'none' }}>
                        {ban.cta_text} <ArrowRight size={14} />
                      </Link>
                    )}
                  </div>
                ) : (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center' }}>
                    <div className="wrap" style={{ width: '100%' }}>
                      <div style={{ maxWidth: 560 }}>
                        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'rgba(250,249,246,0.82)', display: 'block', marginBottom: 12 }}>
                          WEAR THE ELEGANCE
                        </span>
                        {ban.heading && (
                          <h2 style={{ fontSize: 'clamp(34px, 4.5vw, 56px)', fontWeight: 700, color: '#ffffff', lineHeight: 1.08, marginBottom: 14, letterSpacing: '-0.02em' }}>
                            {ban.heading}
                          </h2>
                        )}
                        {ban.subheading && (
                          <p style={{ fontSize: 'clamp(14px, 1.4vw, 16px)', color: 'rgba(250,249,246,0.82)', marginBottom: 26, lineHeight: 1.65, maxWidth: 420 }}>
                            {ban.subheading}
                          </p>
                        )}
                        {ban.cta_text && (
                          <Link to={ban.cta_link || '/shop'} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 26px', background: '#f7f4ef', color: '#1a1a18', fontSize: 13, fontWeight: 600, borderRadius: 6, textDecoration: 'none', transition: 'all 0.2s' }}
                            onMouseEnter={e => e.currentTarget.style.background = '#c9a96e'}
                            onMouseLeave={e => e.currentTarget.style.background = '#f7f4ef'}>
                            {ban.cta_text} <ArrowRight size={14} />
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          );
        })}

        {visibleBanners.length > 1 && !isMobile && (
          <>
            <button onClick={() => setCurrent(c => (c - 1 + visibleBanners.length) % visibleBanners.length)}
              style={{ position: 'absolute', left: 20, top: '50%', transform: 'translateY(-50%)', width: 42, height: 42, borderRadius: '50%', background: 'rgba(250,249,246,0.14)', border: '1px solid rgba(250,249,246,0.25)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#faf9f6', zIndex: 10 }}>
              <ChevronLeft size={18} />
            </button>
            <button onClick={() => setCurrent(c => (c + 1) % visibleBanners.length)}
              style={{ position: 'absolute', right: 20, top: '50%', transform: 'translateY(-50%)', width: 42, height: 42, borderRadius: '50%', background: 'rgba(250,249,246,0.14)', border: '1px solid rgba(250,249,246,0.25)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#faf9f6', zIndex: 10 }}>
              <ChevronRight size={18} />
            </button>
          </>
        )}

        {visibleBanners.length > 1 && !isMobile && (
          <div className="wrap" style={{ position: 'absolute', bottom: 20, left: 0, right: 0, zIndex: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              {visibleBanners.map((_, i) => (
                <button key={i} onClick={() => setCurrent(i)} style={{ width: 30, height: 4, borderRadius: 2, background: i === (current % visibleBanners.length) ? '#ffffff' : 'rgba(255,255,255,0.35)', border: 'none', cursor: 'pointer', transition: 'all 0.3s', padding: 0 }} />
              ))}
            </div>
          </div>
        )}
      </div>

      {visibleBanners.length > 1 && isMobile && (
        <div style={{ background: '#1a1a18', display: 'flex', justifyContent: 'center', gap: 6, padding: '8px 0 18px' }}>
          {visibleBanners.map((_, i) => (
            <button key={i} onClick={() => setCurrent(i)} style={{ width: 22, height: 4, borderRadius: 2, background: i === (current % visibleBanners.length) ? '#c9a96e' : 'rgba(250,249,246,0.3)', border: 'none', cursor: 'pointer', padding: 0 }} />
          ))}
        </div>
      )}
    </section>
  );
}

// ── 4-Column Trust Strip (exact reference design) ──
function BrandPromise() {
  const pillars = [
    { Icon: Truck,       title: 'Free Shipping',           sub: 'On Orders Above ₹999' },
    { Icon: ShieldCheck, title: 'Trusted Quality',         sub: 'Premium Fabric & Finish' },
    { Icon: Ban,         title: 'No Return / No Exchanges', sub: 'As per Policy' },
    { Icon: Headphones,  title: 'Dedicated Support',       sub: "We're Here to Help" },
  ];
  return (
    <section style={{ background: '#ffffff', borderBottom: '1px solid #eae6df' }}>
      <div className="wrap">
        <div className="brand-promise-strip" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {pillars.map(({ Icon, title, sub }, idx) => (
            <div
              key={title}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                padding: '20px 16px',
                borderRight: idx < pillars.length - 1 ? '1px solid #eae6df' : 'none',
              }}
            >
              <Icon size={24} strokeWidth={1.6} color="#1a1a18" style={{ flexShrink: 0 }} />
              <div>
                <p style={{ fontSize: 13, fontWeight: 600, color: '#1a1a18', lineHeight: 1.3 }}>{title}</p>
                <p style={{ fontSize: 11.5, color: '#8c877e', lineHeight: 1.35 }}>{sub}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Category Promo Banner Cards (fixed curated aesthetic menswear photography matching site theme) ──
const FIXED_PROMO_PHOTOS = {
  shirts:  { src: '/images/promo-shirts.jpg',  pos: 'center 18%' },
  tshirts: { src: '/images/promo-tshirts.jpg', pos: '55% 68%' },
  jeans:   { src: '/images/promo-jeans.jpg',   pos: 'center center' },
  popular: { src: '/images/promo-offers.jpg',  pos: 'center center' },
  men:     { src: '/images/promo-shirts.jpg',  pos: 'center 18%' },
  women:   { src: '/images/promo-women.jpg',   pos: 'center 18%' },
  kurtis:  { src: '/images/promo-kurtis.jpg',  pos: 'center 18%' },
};

function CategoryPromoGrid({ menEnabled, womenEnabled, activeSegments = [] }) {
  const customSegments = activeSegments.filter(s => !s.is_core && s.show_on_home !== false);

  const baseCards = menEnabled && !womenEnabled && customSegments.length === 0
    ? [
        { key: 'shirts',  title: 'Shirts & Polos',      to: '/shop?gender=men&category=shirts',        forMen: true, forWomen: false },
        { key: 'tshirts', title: 'T-Shirts & Casuals',  to: '/shop?gender=men&category=t-shirts',      forMen: true, forWomen: false },
        { key: 'jeans',   title: 'Jeans & Bottomwear',  to: '/shop?gender=men&category=jeans',         forMen: true, forWomen: false },
        { key: 'popular', title: 'Best Offers',         to: '/shop?sort=popular',                      forMen: false, forWomen: false },
      ]
    : [
        { key: 'men',     title: 'Men',           to: '/shop?gender=men',                      forMen: true,   forWomen: false },
        { key: 'women',   title: 'Women',         to: '/shop?gender=women',                    forMen: false,  forWomen: true  },
        { key: 'kurtis',  title: 'Kurti & Kurta', to: '/shop?gender=women&category=kurtis',    forMen: false,  forWomen: true  },
        { key: 'popular', title: 'Best Offers',   to: '/shop?sort=popular',                    forMen: false,  forWomen: false },
      ];

  const cards = [
    ...baseCards.filter(c => {
      if (c.forMen   && !menEnabled)   return false;
      if (c.forWomen && !womenEnabled) return false;
      return true;
    }).map(c => ({
      ...c,
      img: FIXED_PROMO_PHOTOS[c.key]?.src || '/images/promo-offers.jpg',
      objPos: FIXED_PROMO_PHOTOS[c.key]?.pos || 'center center',
    })),
    ...customSegments.map(seg => ({
      key: seg.slug,
      title: seg.label,
      to: `/shop?gender=${seg.slug}`,
      img: seg.image_url || '/images/promo-shirts.jpg',
      objPos: 'center top',
    })),
  ];

  return (
    <section style={{ background: '#faf9f6', padding: '28px 0 18px' }}>
      <div className="wrap">
        <div className="grid-2-4-lg" style={{ gap: 16 }}>
          {cards.map((card) => (
            <Link
              key={card.title}
              to={card.to}
              style={{
                position: 'relative',
                display: 'block',
                width: '100%',
                minWidth: 0,
                borderRadius: 10,
                overflow: 'hidden',
                aspectRatio: '16 / 10',
                background: '#1a1a18',
                textDecoration: 'none',
                border: '1px solid rgba(26,26,24,0.08)',
                boxShadow: '0 6px 20px rgba(26,26,24,0.08)',
              }}
            >
              {card.img ? (
                <img
                  src={card.img}
                  alt={card.title}
                  loading="eager"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    objectPosition: card.objPos || 'center center',
                    display: 'block',
                    transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.06)'}
                  onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                />
              ) : (
                <img
                  src="/logo-light.png"
                  alt={card.title}
                  loading="lazy"
                  style={{
                    position: 'absolute',
                    right: 18,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 112,
                    height: 'auto',
                    opacity: 0.22,
                    objectFit: 'contain',
                    pointerEvents: 'none',
                  }}
                />
              )}
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(95deg, rgba(18,17,15,0.82) 0%, rgba(18,17,15,0.44) 48%, rgba(18,17,15,0.08) 100%)',
                pointerEvents: 'none',
              }} />
              <div style={{
                position: 'absolute',
                left: 20,
                bottom: 20,
                right: 16,
                pointerEvents: 'none',
              }}>
                <h3 style={{ fontSize: 19, fontWeight: 700, color: '#ffffff', marginBottom: 6, lineHeight: 1.15, textShadow: '0 2px 8px rgba(0,0,0,0.45)' }}>
                  {card.title}
                </h3>
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#e5d4b3',
                  borderBottom: '1px solid rgba(201,169,110,0.72)',
                  paddingBottom: 2,
                }}>
                  Shop Now <ArrowRight size={12} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Shop By Category (gender-aware dynamic section, zero AI images) ──
const CAT_DEFAULT = '/og-image.jpg';

function CategoriesSection({ section, activeSegments = [] }) {
  const segmentTabs = activeSegments.map(s => ({ label: s.label, value: s.slug }));
  const [activeGender, setActiveGender] = useState(segmentTabs[0]?.value || 'men');
  const [catsBySeg, setCatsBySeg]       = useState({});
  const [catThumbs, setCatThumbs]       = useState({});
  const [loading, setLoading]           = useState(true);
  const [hoveredCat, setHovered]        = useState(null);

  useEffect(() => {
    if (segmentTabs.length && !segmentTabs.some(t => t.value === activeGender)) {
      setActiveGender(segmentTabs[0].value);
    }
  }, [segmentTabs, activeGender]);

  useEffect(() => {
    if (!segmentTabs.length) { setLoading(false); return; }
    setLoading(true);
    Promise.all([
      ...segmentTabs.map(t =>
        api.get(`/products/categories?gender=${encodeURIComponent(t.value)}`)
          .then(r => [t.value, r.data || []])
          .catch(() => [t.value, []])
      ),
    ]).then(entries => {
      setCatsBySeg(Object.fromEntries(entries));
    }).finally(() => setLoading(false));
  }, [activeSegments.map(s => s.slug).join(',')]);

  useEffect(() => {
    const activeCats = (catsBySeg[activeGender] || []).slice(0, 10);
    const missing = activeCats.filter(c => !c.image_url && !catThumbs[c.slug]);
    if (!missing.length) return;
    Promise.all(
      missing.slice(0, 6).map(c =>
        api.get(`/products?limit=1&category=${encodeURIComponent(c.slug)}`)
          .then(r => [c.slug, r.data?.products?.[0]?.primary_image || ''])
          .catch(() => [c.slug, ''])
      )
    ).then(entries => {
      setCatThumbs(prev => ({ ...prev, ...Object.fromEntries(entries) }));
    });
  }, [activeGender, catsBySeg]);

  if (!segmentTabs.length) return null;

  const cats = catsBySeg[activeGender] || [];
  const displayCats = cats.slice(0, 10);
  const activeTabLabel = segmentTabs.find(t => t.value === activeGender)?.label || 'Collection';

  return (
    <section style={{ background: '#faf9f6', padding: 'clamp(44px, 7vw, 76px) 0' }}>
      <div className="wrap">
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <p className="section-label" style={{ color: '#8c6d46', marginBottom: 10 }}>Shop By Category</p>
          <h2 style={{ fontSize: 'clamp(26px, 3.6vw, 38px)', fontWeight: 700, color: '#1a1a18', letterSpacing: '-0.02em', marginBottom: 20 }}>
            {section.title || 'Explore Collections'}
          </h2>
          {segmentTabs.length > 1 && (
            <div style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'center', background: '#efeae0', borderRadius: 100, padding: 4, gap: 4 }}>
              {segmentTabs.map(g => (
                <button
                  key={g.value}
                  onClick={() => setActiveGender(g.value)}
                  style={{
                    padding: '8px 28px',
                    borderRadius: 100,
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    background: activeGender === g.value ? '#1a1a18' : 'transparent',
                    color: activeGender === g.value ? '#faf9f6' : '#5a5750',
                  }}
                >
                  {g.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid-2-3-5">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 10 }} />)}
          </div>
        ) : displayCats.length > 0 ? (
          <div className="grid-2-3-5">
            {displayCats.map(cat => {
              const img = cat.image_url || catThumbs[cat.slug] || '';
              const isHov = hoveredCat === cat.slug;
              return (
                <Link
                  key={cat.id || cat.slug}
                  to={`/shop?gender=${activeGender}&category=${cat.slug}`}
                  onMouseEnter={() => setHovered(cat.slug)}
                  onMouseLeave={() => setHovered(null)}
                  style={{ display: 'block', position: 'relative', textDecoration: 'none', aspectRatio: '3/4', background: 'linear-gradient(145deg, #1b1a17 0%, #2a2621 100%)', borderRadius: 10, overflow: 'hidden' }}
                >
                  {img ? (
                    <img src={img} alt={cat.name} loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transition: 'transform 0.55s ease', transform: isHov ? 'scale(1.07)' : 'scale(1)', filter: isHov ? 'brightness(0.78)' : 'brightness(0.88)' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
                      <img src="/logo-light.png" alt={cat.name} loading="lazy"
                        style={{ width: '68%', height: 'auto', opacity: isHov ? 0.34 : 0.22, transition: 'opacity 0.3s ease', objectFit: 'contain' }} />
                    </div>
                  )}
                  <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(26,26,24,0.82) 0%, rgba(26,26,24,0.12) 50%, transparent 100%)' }} />
                  <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '18px 16px', transition: 'transform 0.3s ease', transform: isHov ? 'translateY(-3px)' : 'translateY(0)' }}>
                    <p style={{ fontSize: 16, fontWeight: 600, color: '#faf9f6', marginBottom: 4 }}>{cat.name}</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: isHov ? 1 : 0.75 }}>
                      <span style={{ fontSize: 11, color: '#c9a96e', fontWeight: 600 }}>
                        {cat.product_count || 0} items
                      </span>
                      <div style={{ flex: 1, height: 1, background: 'rgba(201,169,110,0.4)' }} />
                      <ArrowRight size={12} color="#c9a96e" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <p style={{ fontSize: 14, color: '#8c877e' }}>No categories found.</p>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 32 }}>
          <Link
            to={`/shop?gender=${activeGender}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#1a1a18', textDecoration: 'none', borderBottom: '1.5px solid #1a1a18', paddingBottom: 3 }}
          >
            Shop All {activeTabLabel} <ArrowRight size={13} />
          </Link>
        </div>
      </div>
    </section>
  );
}

// ── Product Section (Reference Featured Collection styling) ──
function ProductSection({ section }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    const params = new URLSearchParams({ limit: 8 });
    if (section.type === 'featured_products') params.set('featured', 'true');
    if (section.type === 'trending_products') params.set('trending', 'true');
    if (section.type === 'new_arrivals')      params.set('sort', 'newest');
    if (section.type === 'best_sellers')      params.set('sort', 'popular');
    api.get(`/products?${params}`).then(r => setProducts(r.data.products || [])).catch(() => {}).finally(() => setLoading(false));
  }, [section.type]);

  if (!loading && !products.length) return null;

  const labels = {
    featured_products: { tag: 'OUR COLLECTION',    title: 'Featured Collection' },
    trending_products: { tag: 'TRENDING NOW',      title: 'Trending Styles' },
    new_arrivals:      { tag: 'JUST ARRIVED',      title: 'New Arrivals' },
    best_sellers:      { tag: 'CUSTOMER FAVORITES',title: 'Best Sellers' },
  };
  const { tag, title } = labels[section.type] || { tag: 'OUR COLLECTION', title: section.title || 'Featured Collection' };
  const isAlternate = section.type === 'trending_products' || section.type === 'best_sellers';

  return (
    <section style={{ background: isAlternate ? '#f5f2ec' : '#faf9f6', padding: 'clamp(36px, 5vw, 58px) 0' }}>
      <div className="wrap">
        <div className="product-section-header" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 'clamp(22px, 3vw, 32px)', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ width: 28, height: 1.5, background: '#8c6d46', display: 'inline-block' }} />
              <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#8c6d46' }}>{tag}</p>
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3.2vw, 34px)', fontWeight: 700, color: '#1a1a18', letterSpacing: '-0.02em' }}>
              {section.title || title}
            </h2>
            {section.subtitle && <p style={{ fontSize: 13.5, color: '#8c877e', marginTop: 4 }}>{section.subtitle}</p>}
          </div>
          <Link
            to="/shop"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '11px 20px',
              background: '#1a1a18',
              color: '#faf9f6',
              fontSize: 12.5,
              fontWeight: 600,
              borderRadius: 6,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              transition: 'background 0.2s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#2c2c29'}
            onMouseLeave={e => e.currentTarget.style.background = '#1a1a18'}
          >
            View All Products <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div className="grid-2-3-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 10 }} />)}
          </div>
        ) : (
          <div className="grid-2-3-4">
            {products.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Editorial Banner ──
function EditorialBanner({ section, menEnabled = true, womenEnabled = true }) {
  const audiencePhrase = menEnabled && !womenEnabled
    ? 'Menswear'
    : !menEnabled && womenEnabled
      ? "Women's fashion"
      : 'Men & Women';
  const defaultSub = `Style, Comfort & Confidence crafted for every occasion — curated ${audiencePhrase} from contemporary daily essentials to signature ethnic ensembles.`;
  const rawSub = section.subtitle || '';
  const safeSub = !rawSub || (rawSub.includes('Men & Women') && (!menEnabled || !womenEnabled))
    ? defaultSub
    : rawSub;

  return (
    <section style={{ background: '#1a1a18', padding: 'clamp(56px, 8vw, 88px) 0', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(ellipse 60% 60% at 80% 50%, rgba(201,169,110,0.08) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <div className="wrap" style={{ position: 'relative', textAlign: 'center' }}>
        <div style={{ width: 40, height: 1, background: '#c9a96e', margin: '0 auto 20px' }} />
        <p className="section-label" style={{ marginBottom: 18, color: '#c9a96e' }}>Shri Ram Clothings Heritage</p>
        <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(28px, 4.5vw, 52px)', fontWeight: 600, color: '#faf9f6', marginBottom: 16, lineHeight: 1.15 }}>
          {section.title || 'Wear the Elegance.'}
        </h2>
        <p style={{ color: 'rgba(250,249,246,0.68)', fontSize: 15, maxWidth: 500, margin: '0 auto 36px', lineHeight: 1.75 }}>
          {safeSub}
        </p>
        <Link to="/shop"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '14px 34px', border: '1px solid rgba(201,169,110,0.6)', borderRadius: 6, color: '#c9a96e', fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', textDecoration: 'none', transition: 'all 0.25s' }}
          onMouseEnter={e => { e.currentTarget.style.background = '#c9a96e'; e.currentTarget.style.color = '#1a1a18'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#c9a96e'; }}>
          Explore Collection <ArrowRight size={14} />
        </Link>
      </div>
    </section>
  );
}

// ── Reels Section ──
function ReelsSection({ reels }) {
  const [muted, setMuted]         = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const videoRefs                 = useRef([]);

  useEffect(() => {
    videoRefs.current.forEach((v, i) => {
      if (!v) return;
      if (i === activeIdx) { v.play().catch(() => {}); } else { v.pause(); v.currentTime = 0; }
    });
  }, [activeIdx]);

  if (!reels.length) return null;

  return (
    <section style={{ background: '#141412', padding: '64px 0' }}>
      <div className="wrap">
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 28 }}>
          <div>
            <p className="section-label" style={{ marginBottom: 8, color: '#c9a96e' }}>Lookbook</p>
            <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(24px, 3vw, 34px)', fontWeight: 600, color: '#faf9f6' }}>Shop the Look</h2>
          </div>
          <button onClick={() => setMuted(m => !m)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'transparent', border: '1px solid rgba(250,249,246,0.16)', borderRadius: 6, color: '#d4cfc7', padding: '8px 16px', cursor: 'pointer', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            {muted ? 'Unmute' : 'Mute'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
          {reels.map((reel, i) => (
            <div key={reel.id} onClick={() => setActiveIdx(i)}
              style={{ position: 'relative', flexShrink: 0, width: i === activeIdx ? 185 : 120, aspectRatio: '9/16', borderRadius: 10, background: '#1a1a18', overflow: 'hidden', cursor: 'pointer', border: i === activeIdx ? '2px solid #c9a96e' : '1px solid transparent', transition: 'all 0.3s ease' }}>
              <video ref={el => videoRefs.current[i] = el} src={reel.video_url} poster={reel.thumbnail_url || undefined} muted={muted} loop playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(26,26,24,0.85) 0%, transparent 50%)' }} />
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '10px' }}>
                {reel.title && <div style={{ fontSize: 11, color: '#faf9f6', lineHeight: 1.4, marginBottom: 6, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{reel.title}</div>}
                {reel.product_id && (
                  <Link to={`/product/${reel.product_id}`} onClick={e => e.stopPropagation()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#c9a96e', color: '#1a1a18', fontSize: 10, fontWeight: 700, borderRadius: 4, padding: '4px 8px', textDecoration: 'none' }}>
                    <ShoppingBag size={10} /> Shop
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Women's Product Section ──
function WomenProductSection({ section }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    const params = new URLSearchParams({ limit: 8, gender: 'women' });
    if (section.type === 'women_new_arrivals') params.set('sort', 'newest');
    if (section.type === 'women_best_sellers') params.set('sort', 'popular');
    if (section.type === 'women_trending')     params.set('trending', 'true');
    if (section.type === 'women_ethnic')       params.set('category', 'kurtis');
    if (section.type === 'women_western')      params.set('category', 'dresses');
    api.get(`/products?${params}`).then(r => setProducts(r.data.products || [])).catch(() => {}).finally(() => setLoading(false));
  }, [section.type]);

  if (!loading && !products.length) return null;

  const labels = {
    women_new_arrivals: { tag: 'JUST ARRIVED',     title: "Women's New Arrivals",      link: '/shop?gender=women&sort=newest'  },
    women_best_sellers: { tag: 'MOST LOVED',       title: "Women's Best Sellers",       link: '/shop?gender=women&sort=popular' },
    women_trending:     { tag: 'TRENDING NOW',     title: 'Trending in Women',          link: '/shop?gender=women&trending=true'},
    women_ethnic:       { tag: 'ETHNIC EDIT',      title: 'Kurti & Ethnic Wear',        link: '/shop?gender=women&category=kurtis'},
    women_western:      { tag: 'WESTERN WEAR',     title: "Women's Western Collection", link: '/shop?gender=women&category=dresses'},
  };
  const { tag, title, link } = labels[section.type] || { tag: 'WOMEN', title: section.title || '', link: '/shop?gender=women' };
  const isAlternate = section.type === 'women_trending' || section.type === 'women_best_sellers';

  return (
    <section style={{ background: isAlternate ? '#f5f2ec' : '#faf9f6', padding: 'clamp(36px, 5vw, 58px) 0' }}>
      <div className="wrap">
        <div className="product-section-header" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 'clamp(22px, 3vw, 32px)', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ width: 28, height: 1.5, background: '#8c6d46', display: 'inline-block' }} />
              <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#8c6d46' }}>{tag}</p>
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3.2vw, 34px)', fontWeight: 700, color: '#1a1a18', letterSpacing: '-0.02em' }}>
              {section.title || title}
            </h2>
            {section.subtitle && <p style={{ fontSize: 13.5, color: '#8c877e', marginTop: 4 }}>{section.subtitle}</p>}
          </div>
          <Link to={link} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 20px', background: '#1a1a18', color: '#faf9f6', fontSize: 12.5, fontWeight: 600, borderRadius: 6, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            View All <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div className="grid-2-3-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 10 }} />)}
          </div>
        ) : (
          <div className="grid-2-3-4">
            {products.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Men's Product Section (parity with Women's section) ──
function MenProductSection({ section }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    const params = new URLSearchParams({ limit: 8, gender: 'men' });
    if (section.type === 'men_new_arrivals') params.set('sort', 'newest');
    if (section.type === 'men_best_sellers') params.set('sort', 'popular');
    if (section.type === 'men_trending')     params.set('trending', 'true');
    if (section.type === 'men_casual')       params.set('category', 'shirts');
    if (section.type === 'men_ethnic')       params.set('category', 'men-kurta-sets');
    if (section.type === 'men_formal')       params.set('category', 'blazers');
    api.get(`/products?${params}`).then(r => setProducts(r.data.products || [])).catch(() => {}).finally(() => setLoading(false));
  }, [section.type]);

  if (!loading && !products.length) return null;

  const labels = {
    men_new_arrivals: { tag: 'JUST DROPPED',      title: "Men's New Arrivals",          link: '/shop?gender=men&sort=newest' },
    men_best_sellers: { tag: 'MOST POPULAR',      title: "Men's Best Sellers",           link: '/shop?gender=men&sort=popular' },
    men_trending:     { tag: 'TRENDING NOW',      title: 'Trending in Menswear',         link: '/shop?gender=men&trending=true' },
    men_casual:       { tag: 'SHIRTS & CASUAL',   title: 'Everyday Shirts & Essentials', link: '/shop?gender=men&category=shirts' },
    men_ethnic:       { tag: 'FESTIVE & ETHNIC',  title: "Men's Ethnic & Kurta Edit",    link: '/shop?gender=men&category=men-kurta-sets' },
    men_formal:       { tag: 'SHARP TAILORING',   title: 'Formals, Suits & Blazers',     link: '/shop?gender=men&category=blazers' },
  };
  const { tag, title, link } = labels[section.type] || { tag: 'MEN', title: section.title || "Men's Collection", link: '/shop?gender=men' };
  const isAlternate = section.type === 'men_trending' || section.type === 'men_best_sellers';

  return (
    <section style={{ background: isAlternate ? '#f5f2ec' : '#faf9f6', padding: 'clamp(36px, 5vw, 58px) 0' }}>
      <div className="wrap">
        <div className="product-section-header" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 'clamp(22px, 3vw, 32px)', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ width: 28, height: 1.5, background: '#8c6d46', display: 'inline-block' }} />
              <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#8c6d46' }}>{tag}</p>
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3.2vw, 34px)', fontWeight: 700, color: '#1a1a18', letterSpacing: '-0.02em' }}>
              {section.title || title}
            </h2>
            {section.subtitle && <p style={{ fontSize: 13.5, color: '#8c877e', marginTop: 4 }}>{section.subtitle}</p>}
          </div>
          <Link to={link} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 20px', background: '#1a1a18', color: '#faf9f6', fontSize: 12.5, fontWeight: 600, borderRadius: 6, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            View All <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div className="grid-2-3-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 10 }} />)}
          </div>
        ) : (
          <div className="grid-2-3-4">
            {products.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Men's Collection Banner (parity with Women's banner) ──
function MensCollectionBanner() {
  return (
    <section style={{ background: '#1a1a18', padding: 'clamp(44px, 7vw, 76px) 0', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(ellipse 60% 60% at 70% 50%, rgba(201,169,110,0.09) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <div className="wrap" style={{ position: 'relative' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'clamp(28px, 5vw, 40px)' }}>
          <div style={{ maxWidth: 520, flex: '1 1 280px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 32, height: 1, background: '#c9a96e' }} />
              <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#c9a96e' }}>
                Men&apos;s Fashion &mdash; Shri Ram Clothings
              </span>
            </div>
            <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(28px, 4.5vw, 48px)', fontWeight: 600, color: '#faf9f6', lineHeight: 1.12, marginBottom: 16 }}>
              Tailored Craft,<br />Everyday Confidence.
            </h2>
            <p style={{ fontSize: 'clamp(13.5px, 1.5vw, 15px)', color: 'rgba(250,249,246,0.7)', lineHeight: 1.75, marginBottom: 30 }}>
              Discover Shri Ram Clothings Menswear &mdash; crisp linen &amp; formal shirts, signature polos, structured blazers, everyday denim, and timeless ethnic kurta sets.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link to="/shop?gender=men"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 26px', background: '#f7f4ef', color: '#1a1a18', fontSize: 12.5, fontWeight: 600, borderRadius: 6, textDecoration: 'none' }}>
                Shop Men&apos;s <ArrowRight size={14} />
              </Link>
              <Link to="/shop?gender=men&category=shirts"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 26px', background: 'transparent', color: '#faf9f6', fontSize: 12.5, fontWeight: 500, borderRadius: 6, textDecoration: 'none', border: '1px solid rgba(250,249,246,0.28)' }}>
                Shirts &amp; Tailoring
              </Link>
            </div>
          </div>
          <div className="womens-banner-links" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, flex: '0 1 auto', width: '100%', maxWidth: 360 }}>
            {[
              { label: 'Casual & Formal Shirts', link: '/shop?gender=men&category=shirts' },
              { label: 'T-Shirts & Polos',       link: '/shop?gender=men&category=t-shirts' },
              { label: 'Jeans & Chinos',         link: '/shop?gender=men&category=jeans' },
              { label: 'Cargo & Joggers',        link: '/shop?gender=men&category=cargo' },
              { label: 'Blazers & Jackets',      link: '/shop?gender=men&category=blazers' },
              { label: 'Kurta Sets & Ethnic',    link: '/shop?gender=men&category=men-kurta-sets' },
              { label: 'Hoodies & Sweaters',     link: '/shop?gender=men&category=hoodies' },
              { label: 'Watches, Belts & Shoes', link: '/shop?gender=men&category=men-footwear' },
            ].map(item => (
              <Link key={item.label} to={item.link}
                style={{ padding: '11px 14px', background: 'rgba(250,249,246,0.06)', border: '1px solid rgba(250,249,246,0.12)', borderRadius: 6, color: 'rgba(250,249,246,0.85)', fontSize: 12.5, fontWeight: 500, textDecoration: 'none', minHeight: 44, display: 'flex', alignItems: 'center' }}>
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Dynamic Custom Segment Product Strip ──
function SegmentProductSection({ segment }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/products?limit=8&gender=${encodeURIComponent(segment.slug)}`)
      .then(r => setProducts(r.data.products || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [segment.slug]);

  if (!loading && !products.length) return null;

  return (
    <section style={{ background: '#faf9f6', padding: 'clamp(36px, 5vw, 58px) 0' }}>
      <div className="wrap">
        <div className="product-section-header" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 'clamp(22px, 3vw, 32px)', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ width: 28, height: 1.5, background: '#8c6d46', display: 'inline-block' }} />
              <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#8c6d46' }}>{segment.label}</p>
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3.2vw, 34px)', fontWeight: 700, color: '#1a1a18', letterSpacing: '-0.02em' }}>
              {segment.tagline || `${segment.label} Collection`}
            </h2>
          </div>
          <Link to={`/shop?gender=${segment.slug}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 20px', background: '#1a1a18', color: '#faf9f6', fontSize: 12.5, fontWeight: 600, borderRadius: 6, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            View {segment.label} <ArrowRight size={14} />
          </Link>
        </div>
        {loading ? (
          <div className="grid-2-3-4">
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '3/4', borderRadius: 10 }} />)}
          </div>
        ) : (
          <div className="grid-2-3-4">
            {products.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Women's Collection Banner ──
function WomensCollectionBanner() {
  return (
    <section style={{ background: '#1a1a18', padding: 'clamp(44px, 7vw, 76px) 0', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(ellipse 60% 60% at 30% 50%, rgba(201,169,110,0.08) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <div className="wrap" style={{ position: 'relative' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'clamp(28px, 5vw, 40px)' }}>
          <div style={{ maxWidth: 520, flex: '1 1 280px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 32, height: 1, background: '#c9a96e' }} />
              <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#c9a96e' }}>
                Women's Fashion — Shri Ram Clothings
              </span>
            </div>
            <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(28px, 4.5vw, 48px)', fontWeight: 600, color: '#faf9f6', lineHeight: 1.12, marginBottom: 16 }}>
              Elegance,<br />Crafted for Every Occasion.
            </h2>
            <p style={{ fontSize: 'clamp(13.5px, 1.5vw, 15px)', color: 'rgba(250,249,246,0.7)', lineHeight: 1.75, marginBottom: 30 }}>
              Explore our curated Women's collection — from embroidered Kurtis &amp; Kurta sets to contemporary western wear tailored with Shri Ram Clothings quality.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link to="/shop?gender=women"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 26px', background: '#f7f4ef', color: '#1a1a18', fontSize: 12.5, fontWeight: 600, borderRadius: 6, textDecoration: 'none' }}>
                Shop Women's <ArrowRight size={14} />
              </Link>
              <Link to="/shop?gender=women&category=kurtis"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 26px', background: 'transparent', color: '#faf9f6', fontSize: 12.5, fontWeight: 500, borderRadius: 6, textDecoration: 'none', border: '1px solid rgba(250,249,246,0.28)' }}>
                Kurti &amp; Kurta
              </Link>
            </div>
          </div>
          <div className="womens-banner-links" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, flex: '0 1 auto', width: '100%', maxWidth: 330 }}>
            {[
              { label: 'Kurtis & Kurtas', link: '/shop?gender=women&category=kurtis' },
              { label: 'Co-Ord Sets',     link: '/shop?gender=women&category=co-ord-sets' },
              { label: 'Anarkali Suits',  link: '/shop?gender=women&category=anarkali-suits' },
              { label: 'Dresses & Tops',  link: '/shop?gender=women&category=dresses' },
              { label: 'Palazzo & Sets',  link: '/shop?gender=women&category=palazzo' },
              { label: 'Dupattas',        link: '/shop?gender=women&category=dupattas' },
            ].map(item => (
              <Link key={item.label} to={item.link}
                style={{ padding: '11px 14px', background: 'rgba(250,249,246,0.06)', border: '1px solid rgba(250,249,246,0.12)', borderRadius: 6, color: 'rgba(250,249,246,0.85)', fontSize: 12.5, fontWeight: 500, textDecoration: 'none', minHeight: 44, display: 'flex', alignItems: 'center' }}>
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Mid-Page Banner Slider ──
function MidBanner({ banners }) {
  const [current, setCurrent] = useState(0);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  const validBanners = banners.filter(b => b.desktop_image || b.mobile_image || b.video_url);

  useEffect(() => {
    const fn = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', fn, { passive: true });
    return () => window.removeEventListener('resize', fn);
  }, []);

  useEffect(() => {
    if (validBanners.length <= 1) return;
    const t = setInterval(() => setCurrent(c => (c + 1) % validBanners.length), 5000);
    return () => clearInterval(t);
  }, [validBanners.length]);

  if (!validBanners.length) return null;

  return (
    <section style={{ position: 'relative', background: '#141412', overflow: 'hidden' }}>
      <div style={{
        position: 'relative',
        width: '100%',
        aspectRatio: isMobile ? '16/9' : '16/6',
        maxHeight: isMobile ? '60vw' : '60vh',
        minHeight: isMobile ? 200 : 280,
        overflow: 'hidden',
      }}>
        {validBanners.map((ban, i) => {
          const bgImg = (isMobile && ban.mobile_image) ? ban.mobile_image : ban.desktop_image;
          const isActive = i === current;
          return (
            <div key={ban.id} style={{ position: 'absolute', inset: 0, transition: 'opacity 0.7s ease', opacity: isActive ? 1 : 0, pointerEvents: isActive ? 'auto' : 'none' }}>
              {ban.video_url ? (
                <video src={ban.video_url} autoPlay muted loop playsInline style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : bgImg ? (
                <img src={bgImg} alt={ban.heading || 'Shri Ram Clothings'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
              ) : (
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, #1a1a18 0%, #2c2c29 100%)' }} />
              )}
              <div style={{
                position: 'absolute', inset: 0,
                background: isMobile
                  ? 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 50%, rgba(0,0,0,0.1) 100%)'
                  : 'linear-gradient(to right, rgba(0,0,0,0.75) 0%, rgba(0,0,0,0.3) 55%, transparent 100%)',
              }} />
              {(ban.heading || ban.cta_text) && (
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', padding: isMobile ? 'clamp(16px, 5vw, 28px)' : undefined }}>
                  <div className="wrap" style={{ width: '100%' }}>
                    <div style={{ maxWidth: 520 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#c9a96e', display: 'block', marginBottom: 8 }}>Shri Ram Clothings</span>
                      {ban.heading && <h2 style={{ fontSize: 'clamp(22px, 3.5vw, 48px)', fontWeight: 700, color: '#faf9f6', lineHeight: 1.12, marginBottom: 10 }}>{ban.heading}</h2>}
                      {ban.subheading && <p style={{ fontSize: 'clamp(12px, 1.3vw, 15px)', color: 'rgba(250,249,246,0.78)', marginBottom: 18, maxWidth: 380 }}>{ban.subheading}</p>}
                      {ban.cta_text && (
                        <Link to={ban.cta_link || '/shop'} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 24px', background: '#f7f4ef', color: '#1a1a18', fontSize: 12, fontWeight: 700, borderRadius: 6, textDecoration: 'none' }}>
                          {ban.cta_text} <ArrowRight size={13} />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ── Dynamic Personalized & Recently Viewed Section ──
function PersonalizedProductRow({ title, eyebrow, subtitle, products = [], viewAllLink = '/shop' }) {
  if (!products.length) return null;
  return (
    <section style={{ background: '#faf9f6', padding: 'clamp(36px, 5vw, 56px) 0', borderTop: '1px solid #ece7df' }}>
      <div className="wrap">
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Sparkles size={14} color="#8c6d46" />
              <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#8c6d46' }}>{eyebrow}</p>
            </div>
            <h2 style={{ fontSize: 'clamp(22px, 3vw, 32px)', fontWeight: 700, color: '#1a1a18', letterSpacing: '-0.02em' }}>{title}</h2>
            {subtitle && <p style={{ fontSize: 13.5, color: '#6b665e', marginTop: 4 }}>{subtitle}</p>}
          </div>
          <Link to={viewAllLink} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', background: '#1a1a18', color: '#faf9f6', fontSize: 12, fontWeight: 600, borderRadius: 6, textDecoration: 'none' }}>
            View All <ArrowRight size={13} />
          </Link>
        </div>
        <div className="grid-2-3-4">
          {products.slice(0, 8).map(p => <ProductCard key={p.id} product={p} />)}
        </div>
      </div>
    </section>
  );
}

// ── Dynamic Campaign / Promotional Banner Section ──
function CampaignBannerSection({ section }) {
  const cfg = section.config || {};
  const aspectMap = { '16:9': '16/9', '16:6': '16/6', '21:9': '21/9', '4:3': '4/3' };
  const ratio = aspectMap[cfg.aspect_ratio] || '16/6';
  return (
    <section style={{ position: 'relative', background: '#1a1a18', overflow: 'hidden', minHeight: 320, aspectRatio: ratio, maxHeight: 520, display: 'flex', alignItems: 'center' }}>
      {cfg.video_url ? (
        <video src={cfg.video_url} autoPlay muted loop playsInline style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: cfg.focal_point || '50% 50%', opacity: 0.6 }} />
      ) : cfg.image_url ? (
        <img src={cfg.image_url} alt={section.title || 'Shri Ram Clothings Campaign'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: cfg.focal_point || '50% 50%', opacity: 0.65 }} />
      ) : null}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(95deg, rgba(20,18,16,0.88) 0%, rgba(20,18,16,0.48) 55%, rgba(20,18,16,0.2) 100%)' }} />
      <div className="wrap" style={{ position: 'relative', zIndex: 2, padding: '44px 0' }}>
        <p className="section-label" style={{ color: '#c9a96e', marginBottom: 10 }}>{cfg.eyebrow || 'Featured Campaign'}</p>
        <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 700, color: '#faf9f6', marginBottom: 12, maxWidth: 560 }}>
          {section.title || 'Signature Styles'}
        </h2>
        {section.subtitle && (
          <p style={{ color: 'rgba(250,249,246,0.82)', fontSize: 15, maxWidth: 480, lineHeight: 1.65, marginBottom: 24 }}>{section.subtitle}</p>
        )}
        <Link to={cfg.cta_link || '/shop'} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 26px', background: '#f7f4ef', color: '#1a1a18', fontSize: 13, fontWeight: 700, borderRadius: 6, textDecoration: 'none' }}>
          {cfg.cta_text || 'Explore Collection'} <ArrowRight size={14} />
        </Link>
      </div>
    </section>
  );
}

// ── Dynamic Vertical Video Section (9:16) ──
function VerticalVideoSection({ section }) {
  const cfg = section.config || {};
  const videoUrl = cfg.video_url || '';
  if (!videoUrl) return null;
  return (
    <section style={{ background: '#141412', padding: 'clamp(36px, 6vw, 64px) 0' }}>
      <div className="wrap" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 32, alignItems: 'center' }}>
        <div>
          <p className="section-label" style={{ color: '#c9a96e', marginBottom: 10 }}>{cfg.label || 'Editorial Film'}</p>
          <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(26px, 3.5vw, 40px)', fontWeight: 600, color: '#faf9f6', marginBottom: 14 }}>
            {section.title || 'In Motion'}
          </h2>
          {section.subtitle && <p style={{ color: 'rgba(250,249,246,0.72)', fontSize: 14.5, lineHeight: 1.7, marginBottom: 22 }}>{section.subtitle}</p>}
          {cfg.cta_text && (
            <Link to={cfg.cta_link || '/shop'} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 24px', background: '#c9a96e', color: '#1a1a18', fontSize: 12.5, fontWeight: 700, borderRadius: 6, textDecoration: 'none' }}>
              {cfg.cta_text} <ArrowRight size={14} />
            </Link>
          )}
        </div>
        <div style={{ maxWidth: 340, width: '100%', margin: '0 auto', aspectRatio: '9/16', borderRadius: 12, overflow: 'hidden', background: '#000', border: '1px solid rgba(255,255,255,0.1)' }}>
          <video src={videoUrl} poster={cfg.poster || undefined} autoPlay muted loop playsInline controls style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: cfg.focal_point || '50% 50%', display: 'block' }} />
        </div>
      </div>
    </section>
  );
}

// ── Horizontal Video Section ──
function HorizontalVideoSection({ section }) {
  const videoUrl = section.config?.video_url || '';
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef(null);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) { videoRef.current.play(); setPlaying(true); }
    else { videoRef.current.pause(); setPlaying(false); }
  };

  if (!videoUrl) return null;

  return (
    <section style={{ background: '#141412', padding: 'clamp(40px, 6vw, 72px) 0', overflow: 'hidden' }}>
      <div className="wrap">
        <div style={{ textAlign: 'center', marginBottom: 'clamp(20px, 3vw, 32px)' }}>
          {section.title && (
            <>
              <p className="section-label" style={{ marginBottom: 8, color: '#c9a96e' }}>{section.config?.label || 'Campaign Film'}</p>
              <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 'clamp(24px, 3.8vw, 42px)', fontWeight: 600, color: '#faf9f6' }}>{section.title}</h2>
              {section.subtitle && <p style={{ fontSize: 14, color: 'rgba(250,249,246,0.6)', marginTop: 8 }}>{section.subtitle}</p>}
            </>
          )}
        </div>
        <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#000', aspectRatio: section.config?.aspect_ratio || '16/9', maxHeight: '70vh', cursor: 'pointer' }} onClick={togglePlay}>
          <video ref={videoRef} src={videoUrl} poster={section.config?.poster || undefined} playsInline loop muted={false} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: section.config?.focal_point || '50% 50%', display: 'block' }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const [searchParams] = useSearchParams();
  const isDraftPreview = searchParams.get('preview') === 'draft';
  const { settings, activeSegments, menEnabled, womenEnabled } = useSiteSettings();
  const [banners, setBanners]             = useState([]);
  const [bannersLoading, setBannersLoading] = useState(true);
  const [midBanners, setMidBanners]       = useState([]);
  const [sections, setSections]           = useState([]);
  const [reels, setReels]                 = useState([]);
  const [personalized, setPersonalized]   = useState(null);

  const customSegments = (activeSegments || []).filter(s => !s.is_core && s.show_on_home !== false);

  useEffect(() => {
    const sid = getGuestSessionId();
    const secUrl = isDraftPreview ? '/homepage/sections?preview=draft' : '/homepage/sections';
    setBannersLoading(true);
    api.get('/homepage/banners')
      .then(b => setBanners(b.data || []))
      .catch(() => setBanners([]))
      .finally(() => setBannersLoading(false));

    Promise.all([
      api.get('/homepage/mid-banners').catch(() => ({ data: [] })),
      api.get(secUrl).catch(() => ({ data: [] })),
      api.get('/homepage/reels').catch(() => ({ data: [] })),
      api.get('/recommendations/personalized?limit=8', { headers: { 'X-Session-Id': sid } }).catch(() => ({ data: null })),
    ]).then(([mb, s, r, p]) => {
      setMidBanners(mb.data || []);
      setSections(s.data || []);
      setReels(r.data || []);
      setPersonalized(p.data || null);
    });
  }, [isDraftPreview]);

  const renderSection = (section) => {
    const isWomenSection = [
      'women_new_arrivals', 'women_best_sellers', 'women_trending',
      'women_ethnic', 'women_western', 'women_collection_banner',
    ].includes(section.type);
    if (isWomenSection && !womenEnabled) return null;

    const isMenSection = [
      'men_new_arrivals', 'men_best_sellers', 'men_trending',
      'men_casual', 'men_ethnic', 'men_formal', 'men_collection_banner',
    ].includes(section.type);
    if (isMenSection && !menEnabled) return null;

    switch (section.type) {
      case 'featured_products':
      case 'trending_products':
      case 'new_arrivals':
      case 'best_sellers':
        return <ProductSection key={section.id} section={section} />;
      case 'men_new_arrivals':
      case 'men_best_sellers':
      case 'men_trending':
      case 'men_casual':
      case 'men_ethnic':
      case 'men_formal':
        return <MenProductSection key={section.id} section={section} />;
      case 'men_collection_banner':
        return <MensCollectionBanner key={section.id} />;
      case 'women_new_arrivals':
      case 'women_best_sellers':
      case 'women_trending':
      case 'women_ethnic':
      case 'women_western':
        return <WomenProductSection key={section.id} section={section} />;
      case 'categories':
        return <CategoriesSection key={section.id} section={section} activeSegments={activeSegments} />;
      case 'offer_banner':
        return <EditorialBanner key={section.id} section={section} menEnabled={menEnabled} womenEnabled={womenEnabled} />;
      case 'promo_banner':
      case 'campaign_banner':
        return <CampaignBannerSection key={section.id} section={section} />;
      case 'women_collection_banner':
        return <WomensCollectionBanner key={section.id} />;
      case 'video_section':
        return <HorizontalVideoSection key={section.id} section={section} />;
      case 'vertical_video':
        return <VerticalVideoSection key={section.id} section={section} />;
      case 'mid_banner':
        return <MidBanner key={section.id} banners={midBanners} />;
      case 'reels':
        return reels.length > 0 ? <ReelsSection key={section.id} reels={reels} /> : null;
      case 'personalized_recommended':
        return (
          <PersonalizedProductRow
            key={section.id}
            title={section.title || 'Recommended For You'}
            eyebrow="Personal Stylist"
            subtitle={section.subtitle || 'Matched to your style, colour preferences, and browsing activity'}
            products={personalized?.recommended_for_you || []}
            viewAllLink="/shop"
          />
        );
      case 'recently_viewed':
        return (
          <PersonalizedProductRow
            key={section.id}
            title={section.title || 'Recently Viewed'}
            eyebrow="Continue Exploring"
            subtitle={section.subtitle || 'Garments you recently inspected'}
            products={personalized?.recently_viewed || []}
            viewAllLink="/shop"
          />
        );
      case 'based_on_interests':
        return (
          <PersonalizedProductRow
            key={section.id}
            title={section.title || 'Based On Your Interests'}
            eyebrow="Curated Discovery"
            subtitle={section.subtitle || 'Picked around colours and categories you explore'}
            products={personalized?.based_on_interests || []}
            viewAllLink="/shop"
          />
        );
      default:
        return null;
    }
  };

  const hasCustomSections = sections.length > 0;
  const hasAnyMenSection = sections.some(s => String(s.type || '').startsWith('men_'));
  const hasPersonalizedSection = sections.some(s => ['personalized_recommended', 'recently_viewed', 'based_on_interests'].includes(s.type));

  return (
    <div style={{ background: '#faf9f6', minHeight: '100vh' }}>
      {isDraftPreview && (
        <div style={{ background: '#1a1a18', color: '#c9a96e', textAlign: 'center', padding: '10px 16px', fontSize: 12.5, fontWeight: 700, borderBottom: '2px solid #c9a96e' }}>
          Visual Builder Draft Preview — Unpublished changes are shown below
        </div>
      )}

      {/* Reference Hero — shows Brand Logo during loading, then admin-uploaded banners */}
      <HeroBanner banners={banners} loading={bannersLoading} settings={settings} menEnabled={menEnabled} womenEnabled={womenEnabled} customSegments={customSegments} />

      {/* Reference 4-Pillar Trust Strip */}
      <BrandPromise />

      {/* Reference Category Promo Cards: adapts live to Men | Women | Custom Segments | Best Offers */}
      <CategoryPromoGrid menEnabled={menEnabled} womenEnabled={womenEnabled} activeSegments={activeSegments} />

      {/* Dynamic CMS Sections or Reference-Aligned Default Merchandising */}
      {hasCustomSections ? (
        <>
          {sections.map(s => renderSection(s))}
          {menEnabled && !hasAnyMenSection && <MensCollectionBanner />}
          {customSegments.map(seg => <SegmentProductSection key={seg.slug} segment={seg} />)}
          {!hasPersonalizedSection && personalized?.recommended_for_you?.length > 0 && (
            <PersonalizedProductRow
              title="Recommended For You"
              eyebrow="Personalized Styling"
              subtitle="Picked around your activity and colour preferences"
              products={personalized.recommended_for_you}
            />
          )}
          {!hasPersonalizedSection && personalized?.recently_viewed?.length > 0 && (
            <PersonalizedProductRow
              title="Recently Viewed"
              eyebrow="Your History"
              subtitle="Pick up right where you left off"
              products={personalized.recently_viewed}
            />
          )}
        </>
      ) : (
        <>
          <ProductSection section={{ type: 'featured_products', title: 'Featured Collection' }} />
          <ProductSection section={{ type: 'new_arrivals', title: 'New Arrivals' }} />
          <EditorialBanner section={{ title: 'Wear the Elegance.' }} menEnabled={menEnabled} womenEnabled={womenEnabled} />
          {menEnabled && <MensCollectionBanner />}
          {menEnabled && <MenProductSection section={{ type: 'men_casual' }} />}
          {womenEnabled && <WomenProductSection section={{ type: 'women_ethnic' }} />}
          {womenEnabled && <WomensCollectionBanner />}
          {personalized?.recommended_for_you?.length > 0 && (
            <PersonalizedProductRow
              title="Recommended For You"
              eyebrow="Personalized Discovery"
              subtitle="Curated around your interests and colour harmony"
              products={personalized.recommended_for_you}
            />
          )}
          {personalized?.recently_viewed?.length > 0 && (
            <PersonalizedProductRow
              title="Recently Viewed"
              eyebrow="Your History"
              subtitle="Items from your browsing session"
              products={personalized.recently_viewed}
            />
          )}
          <ProductSection section={{ type: 'best_sellers', title: 'Best Sellers' }} />
          <CategoriesSection section={{ title: 'Shop by Category' }} activeSegments={activeSegments} />
          {customSegments.map(seg => <SegmentProductSection key={seg.slug} segment={seg} />)}
          {reels.length > 0 && <ReelsSection reels={reels} />}
        </>
      )}
    </div>
  );
}

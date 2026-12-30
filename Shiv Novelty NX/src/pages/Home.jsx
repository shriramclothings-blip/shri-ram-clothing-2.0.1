import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ChevronLeft, ChevronRight, Sparkles, PackageOpen,
  Truck, RotateCcw, ShieldCheck, Banknote, Flame, Headphones,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { CatalogService } from '../services';
import { getRecentlyViewed } from '../utils/history';
import ProductCard from '../components/ProductCard';
import QuickViewModal from '../components/QuickViewModal';
import CategoryIcon from '../components/CategoryIcon';
import SeoHead from '../components/SeoHead';
import { SectionHeader, ProductSkeletonGrid, EmptyState } from '../components/UI';

const HERO_SLIDES = [
  {
    id: 'beauty-hero',
    eyebrow: 'New Season Collection',
    heading: 'Your One-Stop Shop for',
    highlight: 'Beauty, Style & More',
    subheading: 'Discover curated cosmetics, imitation jewellery, hair accessories & everyday essentials at honest retail prices.',
    badgeTop: 'UP TO',
    badgeBig: '70%',
    badgeBottom: 'OFF',
    cta_text: 'Shop Now',
    cta_link: '/shop?category=beauty-personal-care',
    desktop_image: '/images/hero-beauty.jpg',
    bg: '#F4E1D6',
  },
  {
    id: 'jewellery-hero',
    eyebrow: 'Imitation & Festive Edit',
    heading: 'Timeless Glow with',
    highlight: 'Elegant Jewellery',
    subheading: 'Statement earrings, pearl necklaces, bridal sets & everyday fashion jewellery crafted to shine.',
    badgeTop: 'FROM',
    badgeBig: '₹149',
    badgeBottom: 'ONLY',
    cta_text: 'Explore Jewellery',
    cta_link: '/shop?category=jewellery-imitation',
    desktop_image: '/images/promo-jewellery.jpg',
    dark: true,
    bg: '#120E15',
  },
  {
    id: 'hair-hero',
    eyebrow: 'Trending Everyday Picks',
    heading: 'Effortless Looks,',
    highlight: 'Hair Clips & Scrunchies',
    subheading: 'Pastel claw clips, satin scrunchies, butterfly pins & value combo packs built for daily style.',
    badgeTop: 'COMBO',
    badgeBig: 'PACKS',
    badgeBottom: 'SAVE 40%',
    cta_text: 'Shop Accessories',
    cta_link: '/shop?category=hair-accessories',
    desktop_image: '/images/promo-hair.jpg',
    bg: '#F8D7E4',
  },
];

const PROMO_CARDS = [
  {
    tag: 'Bestsellers',
    title: 'Trendy Hair Accessories',
    subtitle: 'Claw clips, satin scrunchies & pin sets',
    cta: 'Shop Collection',
    link: '/shop?category=hair-accessories',
    image: '/images/promo-hair.jpg',
    dark: false,
    bg: '#F8D4E2',
  },
  {
    tag: 'Statement Edit',
    title: 'Elegant Jewellery',
    subtitle: 'Imitation sets, jhumkas & everyday rings',
    cta: 'Shop Jewellery',
    link: '/shop?category=jewellery-imitation',
    image: '/images/promo-jewellery.jpg',
    dark: true,
    bg: '#120E15',
  },
  {
    tag: 'Daily Picks',
    title: 'Everyday Essentials',
    subtitle: 'Smart home utility, storage & care',
    cta: 'Shop Essentials',
    link: '/shop?category=daily-essentials',
    image: '/images/promo-essentials.jpg',
    dark: false,
    bg: '#F2E5D5',
  },
];

export default function Home() {
  const { config, categories } = useTenant();
  const [banners, setBanners] = useState(HERO_SLIDES);
  const [slideIdx, setSlideIdx] = useState(0);
  const [trending, setTrending] = useState([]);
  const [bestSellers, setBestSellers] = useState([]);
  const [latest, setLatest] = useState([]);
  const [recent, setRecent] = useState([]);
  const [quickViewId, setQuickViewId] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setRecent(getRecentlyViewed());
    let active = true;
    async function load() {
      try {
        const [bRes, tRes, bSRes, nRes] = await Promise.allSettled([
          CatalogService.getBanners(),
          CatalogService.getProducts({ trending: 'true', limit: 12 }),
          CatalogService.getProducts({ sort: 'popular', limit: 12 }),
          CatalogService.getProducts({ sort: 'newest', limit: 12 }),
        ]);
        if (!active) return;

        if (bRes.status === 'fulfilled' && Array.isArray(bRes.value) && bRes.value.length > 0) {
          setBanners(bRes.value);
        }
        if (tRes.status === 'fulfilled') setTrending(tRes.value?.products || []);
        if (bSRes.status === 'fulfilled') setBestSellers(bSRes.value?.products || []);
        if (nRes.status === 'fulfilled') setLatest(nRes.value?.products || []);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => setSlideIdx((i) => (i + 1) % banners.length), 6500);
    return () => clearInterval(timer);
  }, [banners.length]);

  const currentSlide = banners[slideIdx] || banners[0];
  const displayTrending = trending.length > 0 ? trending : latest;

  return (
    <main className="w-full pb-10">
      <SeoHead
        title=""
        description={`Shop beauty & personal care, imitation jewellery, hair accessories, daily essentials, bags, electronics & tools at ${config.shortName}.`}
        canonicalPath="/"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'Store',
          name: config.shortName,
          url: config.siteUrl,
          description: config.tagline,
        }}
      />

      {/* 1. Full-Screen Hero Banner Carousel */}
      <section className="w-full">
        <div
          className="relative w-full overflow-hidden min-h-[280px] sm:min-h-[360px] md:min-h-[430px] lg:min-h-[490px] xl:min-h-[540px] flex items-center"
          style={{ backgroundColor: currentSlide.bg || '#F4E1D6' }}
        >
          <img
            src={currentSlide.desktop_image || '/images/hero-beauty.jpg'}
            alt={currentSlide.heading || config.shortName}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            className={`absolute inset-0 ${
              currentSlide.dark
                ? 'bg-gradient-to-r from-[#120D16]/92 via-[#120D16]/62 to-transparent'
                : 'bg-gradient-to-r from-[#F9EDE5]/95 via-[#F9EDE5]/72 to-transparent md:via-[#F9EDE5]/40'
            }`}
          />

          <div className="relative z-10 snnx-container py-10 md:py-16 flex items-center justify-between gap-6">
            <div className="max-w-2xl snnx-fade-in">
              {currentSlide.eyebrow && (
                <p
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] mb-3 ${
                    currentSlide.dark ? 'text-amber-300' : 'text-[#7A1442]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" /> {currentSlide.eyebrow}
                </p>
              )}
              <h1
                className={`text-3xl sm:text-4xl md:text-5xl xl:text-[56px] font-medium leading-[1.08] tracking-[-0.025em] ${
                  currentSlide.dark ? 'text-white' : 'text-[#141218]'
                }`}
              >
                {currentSlide.heading}
                {currentSlide.highlight && (
                  <span className="block font-extrabold mt-1">{currentSlide.highlight}</span>
                )}
              </h1>
              {currentSlide.subheading && (
                <p
                  className={`mt-4 text-sm sm:text-base max-w-xl leading-relaxed ${
                    currentSlide.dark ? 'text-white/80' : 'text-[#3D3747]'
                  }`}
                >
                  {currentSlide.subheading}
                </p>
              )}
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to={currentSlide.cta_link || '/shop'}
                  className={`inline-flex items-center gap-2 text-xs sm:text-sm font-bold px-6 py-3.5 rounded-lg transition-colors shadow-sm ${
                    currentSlide.dark
                      ? 'bg-white text-[#141218] hover:bg-purple-50'
                      : 'bg-[#141218] text-white hover:bg-[#2D0A4E]'
                  }`}
                >
                  {currentSlide.cta_text || 'Shop Now'}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/deals"
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-5 py-3.5 rounded-lg border transition-colors ${
                    currentSlide.dark
                      ? 'border-white/35 text-white hover:bg-white/10'
                      : 'border-[#141218]/25 bg-white/60 text-[#141218] hover:bg-white'
                  }`}
                >
                  <Flame className="w-4 h-4 text-[#7A1442]" /> View Deals
                </Link>
              </div>
            </div>

            {currentSlide.badgeBig && (
              <div className="hidden md:flex w-28 h-28 lg:w-32 lg:h-32 rounded-full bg-[#7A1442] text-white flex-col items-center justify-center shadow-2xl border-4 border-white/25 shrink-0">
                <span className="text-[10px] font-semibold tracking-widest uppercase text-rose-100">{currentSlide.badgeTop}</span>
                <span className="text-3xl lg:text-4xl font-extrabold leading-none my-0.5 tabular-nums">{currentSlide.badgeBig}</span>
                <span className="text-[10px] font-bold tracking-widest uppercase text-rose-100">{currentSlide.badgeBottom}</span>
              </div>
            )}
          </div>

          {banners.length > 1 && (
            <>
              <button
                onClick={() => setSlideIdx((i) => (i - 1 + banners.length) % banners.length)}
                aria-label="Previous banner"
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#141218] shadow items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => setSlideIdx((i) => (i + 1) % banners.length)}
                aria-label="Next banner"
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#141218] shadow items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
                {banners.map((b, idx) => (
                  <button
                    key={b.id || idx}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === slideIdx ? 'w-7 bg-[#141218]' : 'w-2 bg-white/80 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 2. Service Guarantee Bar */}
      <section className="w-full bg-[#F8F7FA] border-b border-[#E8E4EE]">
        <div className="snnx-container py-3.5 grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {[
            { Icon: Truck, text: `Free Shipping Above ₹${config.freeShippingThreshold}` },
            { Icon: Banknote, text: 'Cash on Delivery' },
            { Icon: RotateCcw, text: '7-Day Easy Returns' },
            { Icon: ShieldCheck, text: 'Quality Checked' },
            { Icon: Headphones, text: 'Dedicated Support', hideMobile: true },
          ].map(({ Icon, text, hideMobile }) => (
            <div key={text} className={`${hideMobile ? 'hidden lg:flex' : 'flex'} items-center justify-center lg:justify-start gap-2`}>
              <Icon className="w-4 h-4 text-[#2D0A4E] shrink-0" strokeWidth={1.8} />
              <span className="font-semibold text-[#141218] whitespace-nowrap">{text}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Shop by Category Strip */}
      <section className="snnx-container pt-9 md:pt-11">
        <SectionHeader
          eyebrow="Browse Departments"
          title="Shop by Category"
          actionLabel="View All"
          actionTo="/shop"
        />
        <div className="flex md:grid md:grid-cols-4 lg:grid-cols-8 gap-3.5 overflow-x-auto no-scrollbar pb-1">
          {categories.slice(0, 8).map((cat) => (
            <Link
              key={cat.slug}
              to={`/shop?category=${cat.slug}`}
              className="group flex flex-col items-center text-center gap-2.5 p-3 rounded-xl border border-[#E8E4EE] hover:border-[#2D0A4E]/35 bg-white hover:shadow-[0_6px_18px_rgba(45,10,78,0.07)] transition-all shrink-0 w-[112px] md:w-auto"
            >
              <CategoryIcon icon={cat.icon} slug={cat.slug} size="lg" />
              <span className="text-[11px] sm:text-xs font-semibold text-[#141218] group-hover:text-[#2D0A4E] leading-tight line-clamp-2">
                {cat.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Three Promotional Feature Banners */}
      <section className="snnx-container pt-9 md:pt-11">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5">
          {PROMO_CARDS.map((card) => (
            <Link
              key={card.title}
              to={card.link}
              className="group relative rounded-xl overflow-hidden min-h-[200px] lg:min-h-[230px] flex items-center p-6 lg:p-7 border border-[#E8E4EE] hover:shadow-[0_10px_28px_rgba(20,18,24,0.1)] transition-all"
              style={{ backgroundColor: card.bg }}
            >
              <img
                src={card.image}
                alt={card.title}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
              />
              <div
                className={`absolute inset-0 ${
                  card.dark
                    ? 'bg-gradient-to-r from-[#0F0B12]/90 via-[#0F0B12]/55 to-transparent'
                    : 'bg-gradient-to-r from-white/92 via-white/55 to-transparent'
                }`}
              />
              <div className="relative z-10 max-w-[68%]">
                <span className={`text-[10px] font-bold uppercase tracking-[0.14em] ${card.dark ? 'text-amber-300' : 'text-[#7A1442]'}`}>
                  {card.tag}
                </span>
                <h3 className={`text-lg sm:text-xl font-extrabold leading-tight mt-1 ${card.dark ? 'text-white' : 'text-[#141218]'}`}>
                  {card.title}
                </h3>
                <p className={`text-xs mt-1 ${card.dark ? 'text-white/75' : 'text-[#4A4356]'}`}>
                  {card.subtitle}
                </p>
                <span
                  className={`mt-4 inline-flex items-center gap-1.5 text-[11px] font-bold px-4 py-2 rounded-md transition-colors ${
                    card.dark
                      ? 'bg-white text-[#141218] group-hover:bg-amber-100'
                      : 'bg-[#141218] text-white group-hover:bg-[#2D0A4E]'
                  }`}
                >
                  {card.cta} <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 5. Trending Products */}
      <section className="snnx-container pt-10 md:pt-12">
        <SectionHeader
          eyebrow="Most Popular"
          title="Trending Products"
          subtitle="Customer favorites across beauty, jewellery, hair accessories & everyday utility"
          actionLabel="View All"
          actionTo="/shop?trending=true"
        />
        {loading ? (
          <ProductSkeletonGrid count={6} />
        ) : displayTrending.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {displayTrending.slice(0, 12).map((product) => (
              <ProductCard key={product.id} product={product} onQuickView={setQuickViewId} />
            ))}
          </div>
        ) : (
          <EmptyState
            Icon={PackageOpen}
            title="Fresh Collection Arriving Soon"
            description={`We are curating trending beauty essentials, imitation jewellery, hair accessories, and everyday picks for ${config.shortName}. Explore our departments or check back shortly!`}
            primaryLabel="Browse Categories"
            primaryTo="/shop"
            secondaryLabel="Special Deals"
            secondaryTo="/deals"
          />
        )}
      </section>

      {/* 6. Promotional Value Strip */}
      <section className="snnx-container pt-10 md:pt-12">
        <div className="rounded-xl bg-[#2D0A4E] text-white p-6 sm:p-8 lg:p-10 flex flex-col md:flex-row md:items-center justify-between gap-5 border border-[#3D1266]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300 mb-1.5 inline-flex items-center gap-1.5">
              <Flame className="w-4 h-4" /> Combos &amp; Multipacks
            </p>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-[-0.02em]">
              Save More When You Bundle Everyday Picks
            </h2>
            <p className="text-xs sm:text-sm text-white/75 mt-1.5 max-w-2xl">
              Curated hair clip multipacks, imitation jewellery sets, skincare bundles, and everyday utility combos at value retail pricing.
            </p>
          </div>
          <Link
            to="/deals"
            className="bg-white text-[#2D0A4E] hover:bg-amber-100 text-xs sm:text-sm font-bold px-6 py-3 rounded-lg inline-flex items-center gap-2 shrink-0 self-start md:self-center transition-colors"
          >
            Explore Deals <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* 7. Best Sellers (when catalog has products) */}
      {bestSellers.length > 0 && (
        <section className="snnx-container pt-10 md:pt-12">
          <SectionHeader
            eyebrow="Top Rated"
            title="Best Sellers"
            actionLabel="Explore All"
            actionTo="/shop?sort=popular"
          />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {bestSellers.slice(0, 6).map((product) => (
              <ProductCard key={product.id} product={product} onQuickView={setQuickViewId} />
            ))}
          </div>
        </section>
      )}

      {/* 8. New Arrivals (when catalog has >6 products) */}
      {latest.length > 6 && (
        <section className="snnx-container pt-10 md:pt-12">
          <SectionHeader
            eyebrow="Just Landed"
            title="New Arrivals"
            actionLabel="Shop New"
            actionTo="/shop?sort=newest"
          />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {latest.slice(0, 6).map((product) => (
              <ProductCard key={product.id} product={product} onQuickView={setQuickViewId} />
            ))}
          </div>
        </section>
      )}

      {/* 9. Recently Viewed Shelf */}
      {recent.length > 0 && (
        <section className="snnx-container pt-10 md:pt-12">
          <SectionHeader eyebrow="Pick Up Where You Left Off" title="Recently Viewed" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {recent.slice(0, 6).map((product) => (
              <ProductCard key={product.id} product={product} onQuickView={setQuickViewId} />
            ))}
          </div>
        </section>
      )}

      {/* 10. All Departments Directory */}
      <section className="snnx-container pt-10 md:pt-12">
        <SectionHeader
          eyebrow="Complete Range"
          title="Explore All Departments"
          subtitle="Quick links into every category and subcategory"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {categories.slice(0, 8).map((cat) => (
            <div key={cat.slug} className="rounded-xl border border-[#E8E4EE] p-5 bg-white hover:border-[#2D0A4E]/30 transition-colors">
              <Link to={`/shop?category=${cat.slug}`} className="flex items-center gap-3 mb-3.5">
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="md" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#141218] truncate">{cat.name}</h3>
                  <span className="text-[11px] font-semibold text-[#7A1442]">Browse →</span>
                </div>
              </Link>
              {cat.subcategories?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {cat.subcategories.slice(0, 6).map((sub) => (
                    <Link
                      key={sub.slug}
                      to={`/shop?category=${sub.slug}`}
                      className="text-[11px] font-medium bg-[#F7F6F9] hover:bg-[#2D0A4E] hover:text-white text-[#3D3747] px-2.5 py-1 rounded-md transition-colors"
                    >
                      {sub.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <QuickViewModal productId={quickViewId} onClose={() => setQuickViewId(null)} />
    </main>
  );
}

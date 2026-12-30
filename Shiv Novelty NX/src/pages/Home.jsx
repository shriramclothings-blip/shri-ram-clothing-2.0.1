import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ChevronLeft, ChevronRight, Sparkles, PackageOpen,
  Truck, RotateCcw, ShieldCheck, Banknote, Flame,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { CatalogService } from '../services';
import ProductCard from '../components/ProductCard';
import CategoryIcon from '../components/CategoryIcon';
import SeoHead from '../components/SeoHead';

const FALLBACK_SLIDES = [
  {
    id: 'beauty-hero',
    heading: 'Your One-Stop Shop for',
    highlight: 'Beauty, Style & More',
    subheading: 'Discover a wide range of trendy products across beauty, jewellery, hair accessories & daily essentials at unbeatable prices.',
    badgeTop: 'UP TO',
    badgeBig: '70%',
    badgeBottom: 'OFF',
    cta_text: 'Shop Now',
    cta_link: '/shop?category=beauty-personal-care',
    desktop_image: '/images/hero-beauty.jpg',
    bgClass: 'bg-[#F5E1D6]',
  },
  {
    id: 'jewellery-hero',
    heading: 'Timeless Glow with',
    highlight: 'Elegant Jewellery',
    subheading: 'Statement earrings, necklaces, bridal sets, bangles & everyday fashion jewellery crafted to shine.',
    badgeTop: 'STARTING',
    badgeBig: '₹149',
    badgeBottom: 'ONLY',
    cta_text: 'Explore Jewellery',
    cta_link: '/shop?category=jewellery-imitation',
    desktop_image: '/images/promo-jewellery.jpg',
    dark: true,
    bgClass: 'bg-[#141016]',
  },
  {
    id: 'hair-hero',
    heading: 'Effortless Looks,',
    highlight: 'Trendy Hair Clips',
    subheading: 'Pastel claw clips, satin scrunchies, butterfly pins & combo value packs for every occasion.',
    badgeTop: 'COMBO',
    badgeBig: 'PACKS',
    badgeBottom: 'SAVE 40%',
    cta_text: 'Shop Accessories',
    cta_link: '/shop?category=hair-accessories',
    desktop_image: '/images/promo-hair.jpg',
    bgClass: 'bg-[#FAD9E6]',
  },
];

const PROMO_CARDS = [
  {
    title: 'Trendy Hair Accessories',
    subtitle: 'Style Your Hair, Your Way',
    cta: 'Shop Now',
    link: '/shop?category=hair-accessories',
    image: '/images/promo-hair.jpg',
    dark: false,
    bg: '#F8D4E2',
  },
  {
    title: 'Elegant Jewellery',
    subtitle: 'Add a Touch of Elegance',
    cta: 'Shop Now',
    link: '/shop?category=jewellery-imitation',
    image: '/images/promo-jewellery.jpg',
    dark: true,
    bg: '#110E13',
  },
  {
    title: 'Everyday Essentials',
    subtitle: 'Smart Choices for a Better You',
    cta: 'Shop Now',
    link: '/shop?category=daily-essentials',
    image: '/images/promo-essentials.jpg',
    dark: false,
    bg: '#F2E5D5',
  },
];

export default function Home() {
  const { config, categories } = useTenant();
  const [banners, setBanners] = useState(FALLBACK_SLIDES);
  const [slideIdx, setSlideIdx] = useState(0);
  const [trending, setTrending] = useState([]);
  const [latest, setLatest] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [bRes, tRes, nRes] = await Promise.allSettled([
          CatalogService.getBanners(),
          CatalogService.getProducts({ trending: 'true', limit: 12 }),
          CatalogService.getProducts({ sort: 'newest', limit: 12 }),
        ]);
        if (!active) return;

        if (bRes.status === 'fulfilled' && Array.isArray(bRes.value) && bRes.value.length > 0) {
          setBanners(bRes.value);
        }
        if (tRes.status === 'fulfilled' && Array.isArray(tRes.value?.products)) {
          setTrending(tRes.value.products);
        }
        if (nRes.status === 'fulfilled' && Array.isArray(nRes.value?.products)) {
          setLatest(nRes.value.products);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setSlideIdx((i) => (i + 1) % banners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [banners.length]);

  const currentSlide = banners[slideIdx] || banners[0];
  const displayTrending = trending.length > 0 ? trending : latest;

  return (
    <main className="w-full pb-8">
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

      {/* 1. Full-Screen Edge-to-Edge Hero Banner Carousel */}
      <section className="w-full">
        <div
          className={`relative w-full overflow-hidden min-h-[270px] sm:min-h-[360px] md:min-h-[420px] lg:min-h-[480px] xl:min-h-[530px] flex items-center ${currentSlide.bgClass || 'bg-[#F5E1D6]'}`}
        >
          <img
            src={currentSlide.desktop_image || '/images/hero-beauty.jpg'}
            alt={currentSlide.heading || config.shortName}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            className={`absolute inset-0 ${
              currentSlide.dark
                ? 'bg-gradient-to-r from-[#0F0A14]/92 via-[#0F0A14]/60 to-transparent'
                : 'bg-gradient-to-r from-[#F9ECE4]/95 via-[#F9ECE4]/70 to-transparent md:via-[#F9ECE4]/40'
            }`}
          />

          <div className="relative z-10 snnx-container py-10 md:py-16 flex items-center justify-between gap-6">
            <div className="max-w-2xl">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-4 ${
                  currentSlide.dark ? 'bg-white/15 text-amber-200' : 'bg-[#2D0A4E]/10 text-[#2D0A4E]'
                }`}
              >
                <Sparkles className="w-3 h-3" /> {config.shortName} Exclusive
              </span>
              <h1
                className={`text-3xl sm:text-4xl md:text-5xl xl:text-[56px] font-medium leading-[1.08] tracking-tight ${
                  currentSlide.dark ? 'text-white' : 'text-[#16131A]'
                }`}
              >
                {currentSlide.heading}
                {currentSlide.highlight && (
                  <span className="block font-extrabold mt-1">{currentSlide.highlight}</span>
                )}
              </h1>
              {currentSlide.subheading && (
                <p
                  className={`mt-4 text-sm sm:text-base lg:text-lg max-w-xl leading-relaxed ${
                    currentSlide.dark ? 'text-white/80' : 'text-[#3F384A]'
                  }`}
                >
                  {currentSlide.subheading}
                </p>
              )}
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to={currentSlide.cta_link || '/shop'}
                  className={`inline-flex items-center gap-2 text-xs sm:text-sm font-bold px-7 py-3.5 rounded-full transition-all hover:scale-[1.02] shadow-md ${
                    currentSlide.dark
                      ? 'bg-white text-[#16131A] hover:bg-purple-50'
                      : 'bg-[#16131A] text-white hover:bg-[#2D0A4E]'
                  }`}
                >
                  {currentSlide.cta_text || 'Shop Now'}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/deals"
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-6 py-3.5 rounded-full border transition-colors ${
                    currentSlide.dark
                      ? 'border-white/35 text-white hover:bg-white/10'
                      : 'border-[#16131A]/25 text-[#16131A] hover:bg-white/70'
                  }`}
                >
                  <Flame className="w-4 h-4 text-[#7A1442]" /> View Deals
                </Link>
              </div>
            </div>

            {currentSlide.badgeBig && (
              <div className="hidden md:flex w-28 h-28 lg:w-32 lg:h-32 rounded-full bg-[#7A1442] text-white flex-col items-center justify-center shadow-2xl border-4 border-white/25 shrink-0">
                <span className="text-[10px] font-semibold tracking-widest uppercase text-rose-100">{currentSlide.badgeTop}</span>
                <span className="text-3xl lg:text-4xl font-extrabold leading-none my-0.5">{currentSlide.badgeBig}</span>
                <span className="text-[10px] font-bold tracking-widest uppercase text-rose-100">{currentSlide.badgeBottom}</span>
              </div>
            )}
          </div>

          {banners.length > 1 && (
            <>
              <button
                onClick={() => setSlideIdx((i) => (i - 1 + banners.length) % banners.length)}
                aria-label="Previous slide"
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#16131A] shadow-md items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => setSlideIdx((i) => (i + 1) % banners.length)}
                aria-label="Next slide"
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#16131A] shadow-md items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                {banners.map((b, idx) => (
                  <button
                    key={b.id || idx}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Go to slide ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === slideIdx ? 'w-7 bg-[#16131A]' : 'w-2 bg-white/80 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 2. Compact Full-Width Service Guarantee Bar */}
      <section className="w-full bg-[#FAF8FC] border-b border-[#ECE9F0]">
        <div className="snnx-container py-3.5 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="flex items-center justify-center lg:justify-start gap-2.5">
            <Truck className="w-4 h-4 text-[#2D0A4E] shrink-0" />
            <span className="font-semibold text-[#231E2B]">Free Shipping Above ₹{config.freeShippingThreshold}</span>
          </div>
          <div className="flex items-center justify-center lg:justify-start gap-2.5">
            <Banknote className="w-4 h-4 text-[#2D0A4E] shrink-0" />
            <span className="font-semibold text-[#231E2B]">Cash on Delivery Available</span>
          </div>
          <div className="flex items-center justify-center lg:justify-start gap-2.5">
            <RotateCcw className="w-4 h-4 text-[#2D0A4E] shrink-0" />
            <span className="font-semibold text-[#231E2B]">7-Day Easy Returns</span>
          </div>
          <div className="flex items-center justify-center lg:justify-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#2D0A4E] shrink-0" />
            <span className="font-semibold text-[#231E2B]">100% Quality Checked</span>
          </div>
        </div>
      </section>

      {/* 3. Eight Full-Width Circular Category Quick-Links */}
      <section className="snnx-container pt-8 md:pt-10">
        <div className="flex md:grid md:grid-cols-4 lg:grid-cols-8 gap-4 overflow-x-auto no-scrollbar pb-2">
          {categories.slice(0, 8).map((cat) => (
            <Link
              key={cat.slug}
              to={`/shop?category=${cat.slug}`}
              className="group flex flex-col items-center text-center gap-2.5 shrink-0 w-[94px] md:w-auto"
            >
              <div className="rounded-full p-1.5 ring-1 ring-[#ECE9F0] group-hover:ring-[#2D0A4E]/45 group-hover:-translate-y-1 transition-all duration-200 bg-white shadow-sm">
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="lg" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#231E2B] group-hover:text-[#2D0A4E] leading-tight line-clamp-2">
                {cat.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Three Full-Width Promotional Bento Cards */}
      <section className="snnx-container pt-7 md:pt-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
          {PROMO_CARDS.map((card) => (
            <Link
              key={card.title}
              to={card.link}
              className="group relative rounded-2xl overflow-hidden min-h-[190px] lg:min-h-[220px] xl:min-h-[240px] flex items-center p-6 lg:p-8 transition-transform duration-200 hover:-translate-y-0.5 shadow-[0_6px_22px_rgba(0,0,0,0.06)]"
              style={{ backgroundColor: card.bg }}
            >
              <img
                src={card.image}
                alt={card.title}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div
                className={`absolute inset-0 ${
                  card.dark
                    ? 'bg-gradient-to-r from-[#0F0B12]/90 via-[#0F0B12]/55 to-transparent'
                    : 'bg-gradient-to-r from-white/90 via-white/50 to-transparent'
                }`}
              />
              <div className="relative z-10 max-w-[68%]">
                <h3 className={`text-lg sm:text-xl lg:text-2xl font-extrabold leading-tight ${card.dark ? 'text-white' : 'text-[#16131A]'}`}>
                  {card.title}
                </h3>
                <p className={`text-xs sm:text-sm mt-1 font-medium ${card.dark ? 'text-white/80' : 'text-[#433D4F]'}`}>
                  {card.subtitle}
                </p>
                <span
                  className={`mt-4 inline-flex items-center gap-1.5 text-xs font-bold px-5 py-2 rounded-full transition-colors ${
                    card.dark
                      ? 'bg-white text-[#16131A] group-hover:bg-amber-100'
                      : 'bg-[#16131A] text-white group-hover:bg-[#2D0A4E]'
                  }`}
                >
                  {card.cta}
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 5. Trending Products Full-Width Grid */}
      <section className="snnx-container pt-10 md:pt-12">
        <div className="flex items-end justify-between mb-5 gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#16131A] tracking-tight">
              Trending Products
            </h2>
            <p className="text-xs sm:text-sm text-[#6B6478] mt-0.5">
              Most loved picks across beauty, jewellery, hair accessories &amp; daily essentials
            </p>
          </div>
          <Link
            to="/shop?trending=true"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#2D0A4E] hover:underline shrink-0"
          >
            View All <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-[#ECE9F0] bg-[#FAF9FC] aspect-[3/4] animate-pulse" />
            ))}
          </div>
        ) : displayTrending.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {displayTrending.slice(0, 12).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#D8D1E3] bg-[#FAF8FC] p-10 sm:p-14 text-center">
            <PackageOpen className="w-11 h-11 text-[#6B21A8] mx-auto mb-3 opacity-80" />
            <h3 className="text-lg font-extrabold text-[#16131A]">Fresh Collection Arriving Soon</h3>
            <p className="text-xs sm:text-sm text-[#6B6478] max-w-lg mx-auto mt-1.5">
              We are curating trending beauty essentials, imitation jewellery, hair accessories, and everyday picks for {config.shortName}. Explore our departments or check back shortly!
            </p>
            <div className="mt-6 flex items-center justify-center gap-3 flex-wrap">
              <Link to="/shop" className="bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-xs sm:text-sm font-bold px-6 py-3 rounded-full">
                Browse Categories
              </Link>
              <Link to="/deals" className="border border-[#2D0A4E]/30 text-[#2D0A4E] hover:bg-[#F3EBF9] text-xs sm:text-sm font-bold px-6 py-3 rounded-full">
                Explore Special Deals
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 6. Full-Width Promotional Deal Strip */}
      <section className="snnx-container pt-10 md:pt-12">
        <div className="rounded-2xl bg-gradient-to-r from-[#2D0A4E] via-[#4C1D75] to-[#7A1442] text-white p-6 sm:p-8 lg:p-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300 mb-1 inline-flex items-center gap-1.5">
              <Flame className="w-4 h-4" /> Value Combos &amp; Multipacks
            </p>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold">Save More When You Bundle Everyday Picks</h2>
            <p className="text-xs sm:text-sm text-white/80 mt-1 max-w-2xl">
              Discover curated hair clip packs, imitation jewellery sets, skincare combos, and daily-use utility bundles at special retail prices.
            </p>
          </div>
          <Link
            to="/deals"
            className="bg-white text-[#2D0A4E] hover:bg-amber-100 text-xs sm:text-sm font-bold px-7 py-3 rounded-full inline-flex items-center gap-2 shrink-0 self-start md:self-center transition-colors"
          >
            Explore Special Deals <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* 7. New Arrivals Section */}
      {latest.length > 6 && (
        <section className="snnx-container pt-10 md:pt-12">
          <div className="flex items-end justify-between mb-5">
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#16131A] tracking-tight inline-flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#7A1442]" /> New Arrivals
            </h2>
            <Link to="/shop?sort=newest" className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#2D0A4E] hover:underline">
              Explore All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 lg:gap-4">
            {latest.slice(0, 12).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* 8. Full-Width Flexible Department & Subcategory Explorer */}
      <section className="snnx-container pt-10 md:pt-12">
        <div className="mb-5">
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#16131A] tracking-tight">
            Explore All Departments
          </h2>
          <p className="text-xs sm:text-sm text-[#6B6478] mt-0.5">
            Shop effortlessly by category &amp; subcategory across every retail department
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
          {categories.slice(0, 8).map((cat) => (
            <div key={cat.slug} className="rounded-2xl border border-[#ECE9F0] p-5 bg-white hover:border-[#2D0A4E]/35 hover:shadow-md transition-all">
              <Link to={`/shop?category=${cat.slug}`} className="flex items-center gap-3.5 mb-3.5">
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="md" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#16131A] leading-tight truncate">{cat.name}</h3>
                  <span className="text-[11px] text-[#6B21A8] font-semibold">Explore →</span>
                </div>
              </Link>
              {cat.subcategories?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {cat.subcategories.slice(0, 6).map((sub) => (
                    <Link
                      key={sub.slug}
                      to={`/shop?category=${sub.slug}`}
                      className="text-[11px] font-medium bg-[#F7F5FA] hover:bg-[#2D0A4E] hover:text-white text-[#433D4F] px-2.5 py-1 rounded-full transition-colors"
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
    </main>
  );
}

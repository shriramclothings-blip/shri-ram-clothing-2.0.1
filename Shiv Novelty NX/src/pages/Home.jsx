import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles, PackageOpen } from 'lucide-react';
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
    subheading: 'Discover a wide range of trendy products at the best prices.',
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
    subheading: 'Statement earrings, bridal sets, bangles & everyday fashion jewellery.',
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
    subheading: 'Pastel claw clips, satin scrunchies, pins & combo value packs.',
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
    <main className="pb-6">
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

      {/* 1. Hero Banner Carousel */}
      <section className="snnx-container pt-4 md:pt-5">
        <div
          className={`relative rounded-2xl overflow-hidden shadow-[0_8px_30px_rgba(45,10,78,0.08)] min-h-[260px] sm:min-h-[340px] md:min-h-[400px] lg:min-h-[430px] flex items-center ${currentSlide.bgClass || 'bg-[#F5E1D6]'}`}
        >
          <img
            src={currentSlide.desktop_image || '/images/hero-beauty.jpg'}
            alt={currentSlide.heading || config.shortName}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          {/* Subtle readability overlay on left */}
          <div
            className={`absolute inset-0 ${
              currentSlide.dark
                ? 'bg-gradient-to-r from-[#110C15]/90 via-[#110C15]/55 to-transparent'
                : 'bg-gradient-to-r from-[#F9ECE4]/95 via-[#F9ECE4]/70 to-transparent md:via-[#F9ECE4]/40'
            }`}
          />

          {/* Slide Copy */}
          <div className="relative z-10 px-6 sm:px-10 md:px-14 py-10 max-w-xl">
            <h1
              className={`text-2xl sm:text-4xl md:text-[44px] font-medium leading-[1.12] tracking-tight ${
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
                className={`mt-3 text-sm sm:text-base max-w-md leading-relaxed ${
                  currentSlide.dark ? 'text-white/80' : 'text-[#3F384A]'
                }`}
              >
                {currentSlide.subheading}
              </p>
            )}
            <Link
              to={currentSlide.cta_link || '/shop'}
              className={`mt-6 inline-flex items-center gap-2 text-xs sm:text-sm font-bold px-6 py-3 rounded-full transition-all hover:scale-[1.02] ${
                currentSlide.dark
                  ? 'bg-white text-[#16131A] hover:bg-purple-50'
                  : 'bg-[#16131A] text-white hover:bg-[#2D0A4E]'
              }`}
            >
              {currentSlide.cta_text || 'Shop Now'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Promotional Circular Discount Badge */}
          {currentSlide.badgeBig && (
            <div className="hidden sm:flex absolute right-8 md:right-14 top-7 md:top-10 w-24 h-24 md:w-28 md:h-28 rounded-full bg-[#7A1442] text-white flex-col items-center justify-center shadow-xl border-4 border-white/25 z-10">
              <span className="text-[10px] font-semibold tracking-widest uppercase text-rose-100">{currentSlide.badgeTop}</span>
              <span className="text-2xl md:text-3xl font-extrabold leading-none my-0.5">{currentSlide.badgeBig}</span>
              <span className="text-[10px] font-bold tracking-widest uppercase text-rose-100">{currentSlide.badgeBottom}</span>
            </div>
          )}

          {/* Arrows */}
          {banners.length > 1 && (
            <>
              <button
                onClick={() => setSlideIdx((i) => (i - 1 + banners.length) % banners.length)}
                aria-label="Previous slide"
                className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#16131A] shadow items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => setSlideIdx((i) => (i + 1) % banners.length)}
                aria-label="Next slide"
                className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#16131A] shadow items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              {/* Indicator Dots */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                {banners.map((b, idx) => (
                  <button
                    key={b.id || idx}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Go to slide ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === slideIdx ? 'w-6 bg-[#16131A]' : 'w-2 bg-white/75 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 2. Eight Circular Category Quick-Links */}
      <section className="snnx-container pt-8 md:pt-10">
        <div className="flex md:grid md:grid-cols-8 gap-4 md:gap-3 overflow-x-auto no-scrollbar pb-2">
          {categories.slice(0, 8).map((cat) => (
            <Link
              key={cat.slug}
              to={`/shop?category=${cat.slug}`}
              className="group flex flex-col items-center text-center gap-2.5 shrink-0 w-[92px] md:w-auto"
            >
              <div className="rounded-full p-1 ring-1 ring-[#ECE9F0] group-hover:ring-[#2D0A4E]/40 group-hover:-translate-y-1 transition-all duration-200 bg-white shadow-sm">
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="lg" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#231E2B] group-hover:text-[#2D0A4E] leading-tight line-clamp-2 max-w-[110px]">
                {cat.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Three Promotional Bento Cards */}
      <section className="snnx-container pt-7 md:pt-9">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
          {PROMO_CARDS.map((card) => (
            <Link
              key={card.title}
              to={card.link}
              className="group relative rounded-2xl overflow-hidden min-h-[175px] sm:min-h-[190px] flex items-center p-6 transition-transform duration-200 hover:-translate-y-0.5 shadow-[0_4px_18px_rgba(0,0,0,0.06)]"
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
                    ? 'bg-gradient-to-r from-[#0F0B12]/90 via-[#0F0B12]/60 to-transparent'
                    : 'bg-gradient-to-r from-white/85 via-white/45 to-transparent'
                }`}
              />
              <div className="relative z-10 max-w-[65%]">
                <h3 className={`text-lg sm:text-xl font-extrabold leading-tight ${card.dark ? 'text-white' : 'text-[#16131A]'}`}>
                  {card.title}
                </h3>
                <p className={`text-xs mt-1 font-medium ${card.dark ? 'text-white/75' : 'text-[#433D4F]'}`}>
                  {card.subtitle}
                </p>
                <span
                  className={`mt-4 inline-flex items-center gap-1.5 text-[11px] font-bold px-4 py-1.5 rounded-full transition-colors ${
                    card.dark
                      ? 'bg-white text-[#16131A] group-hover:bg-amber-100'
                      : 'bg-[#16131A] text-white group-hover:bg-[#2D0A4E]'
                  }`}
                >
                  {card.cta}
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Trending Products Shelf */}
      <section className="snnx-container pt-10 md:pt-12">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#16131A] tracking-tight">
              Trending Products
            </h2>
            <p className="text-xs sm:text-sm text-[#6B6478] mt-0.5">Most loved picks across beauty, jewellery &amp; daily essentials</p>
          </div>
          <Link
            to="/shop?trending=true"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#2D0A4E] hover:underline shrink-0"
          >
            View All <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-[#ECE9F0] bg-[#FAF9FC] aspect-[3/4] animate-pulse" />
            ))}
          </div>
        ) : displayTrending.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
            {displayTrending.slice(0, 6).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#D8D1E3] bg-[#FAF8FC] p-10 text-center">
            <PackageOpen className="w-10 h-10 text-[#6B21A8] mx-auto mb-3 opacity-80" />
            <h3 className="text-base font-bold text-[#16131A]">Fresh Catalog Coming Soon</h3>
            <p className="text-xs sm:text-sm text-[#6B6478] max-w-md mx-auto mt-1">
              {config.shortName} has a strictly isolated tenant catalog. Add your first products in the Business Admin Panel to display them here live!
            </p>
            <div className="mt-5 flex items-center justify-center gap-3 flex-wrap">
              <Link to="/admin" className="bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-xs font-bold px-5 py-2.5 rounded-full">
                Open Admin Panel
              </Link>
              <Link to="/shop" className="border border-[#2D0A4E]/30 text-[#2D0A4E] hover:bg-[#F3EBF9] text-xs font-bold px-5 py-2.5 rounded-full">
                Browse Categories
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 5. New Arrivals Section */}
      {latest.length > 6 && (
        <section className="snnx-container pt-12">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#16131A] tracking-tight inline-flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#7A1442]" />
              New Arrivals
            </h2>
            <Link to="/shop?sort=newest" className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#2D0A4E] hover:underline">
              Explore All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {latest.slice(0, 8).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* 6. Flexible Category Explorer Grid */}
      <section className="snnx-container pt-12">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#16131A] tracking-tight">
              Shop by Category &amp; Subcategory
            </h2>
            <p className="text-xs sm:text-sm text-[#6B6478] mt-0.5">Browse freely across all departments — zero clutter</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {categories.slice(0, 8).map((cat) => (
            <div key={cat.slug} className="rounded-2xl border border-[#ECE9F0] p-4 bg-white hover:border-[#2D0A4E]/30 transition-colors">
              <Link to={`/shop?category=${cat.slug}`} className="flex items-center gap-3 mb-3">
                <CategoryIcon icon={cat.icon} slug={cat.slug} size="md" />
                <div>
                  <h3 className="text-sm font-bold text-[#16131A] leading-tight">{cat.name}</h3>
                  <span className="text-[11px] text-[#6B21A8] font-semibold">Explore →</span>
                </div>
              </Link>
              {cat.subcategories?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {cat.subcategories.slice(0, 5).map((sub) => (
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

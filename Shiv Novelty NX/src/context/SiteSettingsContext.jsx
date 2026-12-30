import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import api from '../utils/api';

const SiteSettingsContext = createContext({});

const DEFAULTS = {
  hero_heading: 'SHIV NOVELTY NX',
  hero_subheading: 'Your One-Stop Shop for Beauty, Jewellery, Hair Accessories, Daily Essentials & More.',
  hero_cta_text: 'Shop Now',
  hero_cta_link: '/shop',
  announcement_text: 'Free Shipping on Orders Above ₹499 &nbsp;|&nbsp; Easy Returns &amp; Exchange &nbsp;|&nbsp; Trusted by 50K+ Happy Customers',
  seo_title: 'SHIV NOVELTY NX — Shop Smart. Live Better. | Beauty, Jewellery, Accessories & Essentials',
  seo_description: 'Shiv Novelty NX is your modern multi-category retail store for Beauty & Personal Care, Jewellery & Imitation Jewellery, Hair Accessories, Daily Essentials, Electronics & Gadgets, and General Purpose Tools.',
  seo_keywords: 'Shiv Novelty NX, beauty products India, hair clips, imitation jewellery, scrunchies, daily essentials, gadgets, online shopping India',
  footer_description: 'Shiv Novelty NX brings you trending beauty & personal care, imitation jewellery, hair accessories, daily essentials, bags, gadgets, and multipurpose tools at honest prices.',
  footer_phone: '+91 79846 26447',
  footer_email: 'support@shivnoveltynx.com',
  footer_whatsapp: '917984626447',
  footer_address: 'Shiv Novelty NX Retail Hub, India',
  footer_maps_url: '',
  footer_hours: 'Mon - Sat: 10:00 AM to 7:00 PM',
  footer_instagram: 'https://www.instagram.com/shivnoveltynx',
  footer_facebook: 'https://www.facebook.com/shivnoveltynx',
  footer_youtube: 'https://www.youtube.com/@shivnoveltynx',
};

const DEFAULT_SEGMENTS = [
  {
    key: 'men',
    label: 'Men',
    slug: 'men',
    tagline: 'Refined Everyday Tailoring, Ethnic & Casual Wear',
    description: 'Shirts, polos, tees, denim, blazers, kurta sets & accessories for men.',
    image_url: '/og-image.jpg',
    enabled: true,
    is_core: true,
    show_in_nav: true,
    show_on_home: true,
    sort_order: 1,
  },
  {
    key: 'women',
    label: 'Women',
    slug: 'women',
    tagline: 'Timeless Indian Elegance & Contemporary Western Wear',
    description: 'Kurtis, kurta sets, anarkali suits, dresses, tops & accessories for women.',
    image_url: '/og-image.jpg',
    enabled: false,
    is_core: true,
    show_in_nav: true,
    show_on_home: true,
    sort_order: 2,
  },
];

const CATEGORY_DEFAULTS = {
  men_enabled: true,
  women_enabled: false,
  segments: DEFAULT_SEGMENTS,
  custom_categories: [],
};

export function SiteSettingsProvider({ children }) {
  const [settings, setSettings]               = useState(DEFAULTS);
  const [categorySettings, setCategorySettings] = useState(CATEGORY_DEFAULTS);
  const [loaded, setLoaded]                   = useState(false);

  const fetchSettings = useCallback(async () => {
    const tryFetch = async (attempt = 1) => {
      try {
        const [settingsRes, categoryRes] = await Promise.all([
          api.get('/homepage/settings'),
          api.get('/homepage/category-settings').catch(() => ({ data: CATEGORY_DEFAULTS })),
        ]);
        const data = settingsRes.data || {};
        const catData = categoryRes.data || {};
        const segments = Array.isArray(catData.segments) && catData.segments.length
          ? catData.segments
          : DEFAULT_SEGMENTS;
        setSettings({ ...DEFAULTS, ...data });
        setCategorySettings({ ...CATEGORY_DEFAULTS, ...catData, segments });
        return true;
      } catch {
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 12000));
          return tryFetch(attempt + 1);
        }
        return false;
      }
    };
    await tryFetch();
    setLoaded(true);
  }, []);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  const segments = useMemo(() => {
    const list = Array.isArray(categorySettings?.segments) && categorySettings.segments.length
      ? categorySettings.segments
      : DEFAULT_SEGMENTS;
    return list.map(s => {
      if (s.slug === 'men' || s.key === 'men') return { ...s, enabled: categorySettings?.men_enabled !== false && s.enabled !== false };
      if (s.slug === 'women' || s.key === 'women') return { ...s, enabled: categorySettings?.women_enabled !== false && s.enabled !== false };
      return s;
    });
  }, [categorySettings]);

  const activeSegments = useMemo(() => segments.filter(s => s.enabled !== false), [segments]);
  const menEnabled = categorySettings?.men_enabled !== false;
  const womenEnabled = categorySettings?.women_enabled !== false;

  useEffect(() => {
    if (!loaded) return;
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute('content', settings.seo_description || DEFAULTS.seo_description);
  }, [settings, loaded]);

  return (
    <SiteSettingsContext.Provider value={{
      settings,
      categorySettings,
      segments,
      activeSegments,
      menEnabled,
      womenEnabled,
      fetchSettings,
      loaded,
    }}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export const useSiteSettings = () => useContext(SiteSettingsContext);

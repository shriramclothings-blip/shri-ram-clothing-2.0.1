import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import api from '../utils/api';

const SiteSettingsContext = createContext({});

const DEFAULTS = {
  hero_heading: 'Shri Ram Clothings',
  hero_subheading: 'Tailored fashion for every occasion. Signature Menswear.',
  hero_cta_text: 'Shop Now',
  hero_cta_link: '/shop',
  announcement_text: 'Free Shipping on Orders Above ₹999 &nbsp;|&nbsp; No Return / No Exchanges',
  seo_title: 'Shri Ram Clothings - Premium Menswear & Tailoring | Wear the Elegance',
  seo_description: 'Shri Ram Clothings offers premium menswear in India — Shirts, Polos, T-Shirts, Jeans, Chinos, Blazers & Men Kurta Sets. Style, Comfort & Confidence.',
  seo_keywords: 'Shri Ram Clothings, premium menswear India, men shirts, men t-shirts, men ethnic wear, kurta sets for men, Bharuch fashion store',
  footer_description: 'Shri Ram Clothings brings together timeless tailoring and contemporary menswear. Wear the elegance with style, comfort, and confidence.',
  footer_phone: '+91 79846 26447',
  footer_email: 'support@shriramclothings.in',
  footer_whatsapp: '917984626447',
  footer_address: 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001, India',
  footer_maps_url: 'https://maps.google.com/?q=Silver+Square+Link+Near+Sravan+Choukdi+Bharuch+Gujarat+392001',
  footer_hours: 'Mon - Sat: 10:00 AM to 7:00 PM',
  footer_instagram: 'https://www.instagram.com/shriramclothings',
  footer_facebook: 'https://www.facebook.com/shriramclothings',
  footer_youtube: 'https://www.youtube.com/@shriramclothings',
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

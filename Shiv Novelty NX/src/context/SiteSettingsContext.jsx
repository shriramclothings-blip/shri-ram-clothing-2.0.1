import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import api from '../utils/api';

const SiteSettingsContext = createContext({});

const DEFAULTS = {
  hero_heading: 'Your One-Stop Shop for Beauty, Style & More',
  hero_subheading: 'Discover trending beauty & personal care, imitation jewellery, hair accessories, daily essentials, gadgets & more at the best prices.',
  hero_cta_text: 'Shop Now',
  hero_cta_link: '/shop',
  announcement_text: 'Free Shipping on Orders Above ₹1599 &nbsp;|&nbsp; Easy Returns &amp; Exchange &nbsp;|&nbsp; Trusted by 50K+ Happy Customers',
  seo_title: 'SHIV NOVELTY NX — Shop Smart. Live Better. | Beauty, Jewellery, Hair Accessories & Essentials',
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

const FALLBACK_CATEGORIES = [
  { name: 'Beauty & Personal Care', slug: 'beauty-personal-care', subcategories: [] },
  { name: 'Jewellery & Imitation Jewellery', slug: 'jewellery-imitation', subcategories: [] },
  { name: 'Hair Accessories', slug: 'hair-accessories', subcategories: [] },
  { name: 'Daily Essentials', slug: 'daily-essentials', subcategories: [] },
  { name: 'General Accessories', slug: 'general-accessories', subcategories: [] },
  { name: 'Electronics & Gadgets', slug: 'electronics-gadgets', subcategories: [] },
  { name: 'General Purpose Tools', slug: 'general-purpose-tools', subcategories: [] },
  { name: 'Trending & Featured', slug: 'trending-featured', subcategories: [] },
];

export function buildCategoryTree(flatRows = []) {
  if (!Array.isArray(flatRows) || !flatRows.length) return FALLBACK_CATEGORIES;
  const mains = flatRows.filter((c) => !c.parent_id);
  const subsByParent = new Map();
  for (const c of flatRows) {
    if (c.parent_id) {
      const pid = Number(c.parent_id);
      if (!subsByParent.has(pid)) subsByParent.set(pid, []);
      subsByParent.get(pid).push(c);
    }
  }
  const tree = (mains.length ? mains : flatRows).map((m) => ({
    ...m,
    subcategories: subsByParent.get(Number(m.id)) || [],
  }));
  return tree.length ? tree : FALLBACK_CATEGORIES;
}

export function SiteSettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [rawCategories, setRawCategories] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const fetchSettings = useCallback(async () => {
    try {
      const [settingsRes, catsRes] = await Promise.allSettled([
        api.get('/homepage/settings'),
        api.get('/products/categories'),
      ]);
      if (settingsRes.status === 'fulfilled' && settingsRes.value?.data) {
        setSettings({ ...DEFAULTS, ...settingsRes.value.data });
      }
      if (catsRes.status === 'fulfilled' && Array.isArray(catsRes.value?.data)) {
        setRawCategories(catsRes.value.data);
        setCategories(buildCategoryTree(catsRes.value.data));
      }
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  // Backward-compatible empty clothing flags so any legacy sub-component never renders menswear
  const categorySettings = useMemo(() => ({
    is_multi_category: true,
    men_enabled: false,
    women_enabled: false,
    segments: categories.map((c, i) => ({
      key: c.slug,
      slug: c.slug,
      label: c.name,
      enabled: true,
      is_core: false,
      show_in_nav: true,
      show_on_home: true,
      sort_order: i + 1,
    })),
    custom_categories: [],
  }), [categories]);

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
      categories,
      rawCategories,
      categorySettings,
      segments: categorySettings.segments,
      activeSegments: categorySettings.segments,
      menEnabled: false,
      womenEnabled: false,
      fetchSettings,
      loaded,
    }}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export const useSiteSettings = () => useContext(SiteSettingsContext);

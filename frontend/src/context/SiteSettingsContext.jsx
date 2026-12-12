import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../utils/api';

const SiteSettingsContext = createContext({});

const DEFAULTS = {
  hero_heading: 'Shri Ram Clothings',
  hero_subheading: 'Premium fashion for every occasion. For Men & Women.',
  hero_cta_text: 'Shop Now',
  hero_cta_link: '/shop',
  announcement_text: 'Free Shipping on Orders Above ₹999 &nbsp;|&nbsp; No Return / No Exchanges',
  seo_title: 'Shri Ram Clothings - Premium Fashion for Men & Women | Wear the Elegance',
  seo_description: 'Shri Ram Clothings offers premium Indian & western fashion for men and women. Shop Shirts, Kurtis, Kurta Sets, Anarkali Suits, T-Shirts, Jeans & more. Style, Comfort & Confidence.',
  seo_keywords: 'Shri Ram Clothings, premium fashion India, men shirts, women kurtis, kurta sets, ethnic wear India, western wear, Bharuch fashion store',
  footer_description: 'Shri Ram Clothings brings together timeless Indian elegance and contemporary fashion for men & women. Wear the elegance with style, comfort, and confidence.',
  footer_phone: '+91 79846 26447',
  footer_email: 'support@shriramclothings.in',
  footer_whatsapp: '917984626447',
  footer_address: 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001, India',
  footer_maps_url: 'https://maps.google.com/?q=Bharuch,Gujarat,India',
  footer_hours: 'Mon - Sat: 10:00 AM to 7:00 PM',
  footer_instagram: 'https://www.instagram.com/shriramclothings',
  footer_facebook: 'https://www.facebook.com/shriramclothings',
  footer_youtube: 'https://www.youtube.com/@shriramclothings',
};

const CATEGORY_DEFAULTS = {
  men_enabled: true,
  women_enabled: true,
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
        setSettings({ ...DEFAULTS, ...data });
        setCategorySettings({ ...CATEGORY_DEFAULTS, ...(categoryRes.data || {}) });
        return true;
      } catch {
        // Render free tier cold start can take 30-60s — retry once after 12s
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 12000));
          return tryFetch(attempt + 1);
        }
        // All retries exhausted — keep defaults, don't crash
        return false;
      }
    };
    await tryFetch();
    setLoaded(true);
  }, []);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  useEffect(() => {
    if (!loaded) return;
    // NOTE: document.title is managed by SeoManager per-page.
    // Only update meta description here from CMS settings.
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute('content', settings.seo_description || DEFAULTS.seo_description);
  }, [settings, loaded]);

  return (
    <SiteSettingsContext.Provider value={{ settings, categorySettings, fetchSettings, loaded }}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export const useSiteSettings = () => useContext(SiteSettingsContext);

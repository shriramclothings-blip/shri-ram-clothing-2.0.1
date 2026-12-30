import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INITIAL_CATEGORIES, TENANT_CONFIG } from '../configuration/tenantConfig';
import { CatalogService, TenantService } from '../services';

const TenantContext = createContext(null);

function buildCategoryTree(flatRows = []) {
  if (!Array.isArray(flatRows) || flatRows.length === 0) return INITIAL_CATEGORIES;
  const byId = new Map();
  const roots = [];

  for (const row of flatRows) {
    byId.set(row.id, { ...row, subcategories: [] });
  }
  for (const row of flatRows) {
    const node = byId.get(row.id);
    if (row.parent_id && byId.has(row.parent_id)) {
      byId.get(row.parent_id).subcategories.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots.length > 0 ? roots : INITIAL_CATEGORIES;
}

export function TenantProvider({ children }) {
  const [config, setConfig] = useState(TENANT_CONFIG);
  const [categories, setCategories] = useState(INITIAL_CATEGORIES);
  const [rawCategories, setRawCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [tenantData, catRows] = await Promise.allSettled([
          TenantService.getConfig(),
          CatalogService.getCategories(),
        ]);

        if (!active) return;

        if (tenantData.status === 'fulfilled' && tenantData.value) {
          const t = tenantData.value;
          setConfig((prev) => ({
            ...prev,
            businessId: t.id,
            brandName: (t.name || prev.brandName).toUpperCase(),
            shortName: t.name || prev.shortName,
            tagline: t.branding?.tagline || prev.tagline,
            primaryColor: t.branding?.primaryColor || prev.primaryColor,
            accentColor: t.branding?.accentColor || prev.accentColor,
            supportEmail: t.branding?.supportEmail || t.email || prev.supportEmail,
            supportPhone: t.branding?.supportPhone || t.phone || prev.supportPhone,
            businessAddress: t.address || prev.businessAddress,
            freeShippingThreshold: Number(t.branding?.freeShippingThreshold ?? t.settings?.freeShippingThreshold ?? prev.freeShippingThreshold),
            announcementText: t.branding?.announcementText || t.settings?.announcementText || prev.announcementText,
            assistantName: t.chatbot_config?.assistantName || prev.assistantName,
            policies: t.policies || {},
            seo: t.seo_config || {},
          }));
        }

        if (catRows.status === 'fulfilled' && Array.isArray(catRows.value) && catRows.value.length > 0) {
          setRawCategories(catRows.value);
          setCategories(buildCategoryTree(catRows.value));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const refreshCategories = async () => {
    try {
      const catRows = await CatalogService.getCategories();
      if (Array.isArray(catRows) && catRows.length > 0) {
        setRawCategories(catRows);
        setCategories(buildCategoryTree(catRows));
      }
    } catch {}
  };

  const value = useMemo(
    () => ({ config, categories, rawCategories, loading, refreshCategories }),
    [config, categories, rawCategories, loading]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export const useTenant = () => useContext(TenantContext);

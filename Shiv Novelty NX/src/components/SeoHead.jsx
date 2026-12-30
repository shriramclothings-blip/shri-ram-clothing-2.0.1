import { useEffect } from 'react';
import { useTenant } from '../context/TenantContext';

export default function SeoHead({ title, description, canonicalPath = '', structuredData = null }) {
  const { config } = useTenant();

  useEffect(() => {
    const fullTitle = title ? `${title} | ${config.shortName}` : (config.seo?.siteTitle || `${config.shortName} — ${config.tagline}`);
    document.title = fullTitle;

    const descText = description || config.seo?.metaDescription || `Shop at ${config.shortName}.`;
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute('content', descText);

    const canonicalUrl = `${config.siteUrl.replace(/\/$/, '')}${canonicalPath || window.location.pathname}`;
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', canonicalUrl);

    const scriptId = 'snnx-jsonld';
    const oldScript = document.getElementById(scriptId);
    if (oldScript) oldScript.remove();
    if (structuredData) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(structuredData);
      document.head.appendChild(script);
    }
  }, [title, description, canonicalPath, structuredData, config]);

  return null;
}

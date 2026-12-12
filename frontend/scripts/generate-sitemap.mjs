/**
 * generate-sitemap.mjs
 * Runs AFTER vite build during Vercel deployment.
 * Fetches live sitemap & Google Image sitemap from Render backend -> writes to
 * dist/sitemap.xml and dist/sitemap-images.xml (with API/static fallback).
 */

import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dir, '..', 'dist');
const OUT_MAIN = join(DIST, 'sitemap.xml');
const OUT_IMAGES = join(DIST, 'sitemap-images.xml');

const BACKEND_BASE = (
  process.env.SITEMAP_BACKEND_URL ||
  process.env.BACKEND_URL ||
  'https://shri-ram-clothing-2-0-1.onrender.com'
).replace(/\/$/, '');

const SITE = (
  process.env.VITE_SITE_URL ||
  'https://www.shriramclothings.in'
).replace(/\/$/, '');

const today = new Date().toISOString().split('T')[0];

const escapeXml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const STATIC_ENTRIES = [
  { path: '/', changefreq: 'daily', priority: '1.0', lastmod: today },
  { path: '/shop', changefreq: 'daily', priority: '0.9', lastmod: today },
  { path: '/shop?gender=women', changefreq: 'daily', priority: '0.85', lastmod: today },
  { path: '/shop?gender=men', changefreq: 'daily', priority: '0.85', lastmod: today },
  { path: '/shop?featured=true', changefreq: 'daily', priority: '0.85', lastmod: today },
  { path: '/shop?sort=popular', changefreq: 'daily', priority: '0.85', lastmod: today },
  { path: '/shop?category=kurtis', changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=anarkali-suits', changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=salwar-suits', changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=t-shirts', changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=shirts', changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=jeans', changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=jackets', changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=ethnic-wear', changefreq: 'weekly', priority: '0.75' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6' },
  { path: '/track-query', changefreq: 'monthly', priority: '0.5' },
  { path: '/my-billing', changefreq: 'monthly', priority: '0.5' },
  { path: '/login', changefreq: 'monthly', priority: '0.45' },
  { path: '/register', changefreq: 'monthly', priority: '0.45' },
  { path: '/forgot-password', changefreq: 'monthly', priority: '0.35' },
  { path: '/reset-password', changefreq: 'monthly', priority: '0.35' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.3' },
  { path: '/terms', changefreq: 'yearly', priority: '0.3' },
  { path: '/shipping', changefreq: 'yearly', priority: '0.3' },
  { path: '/refund', changefreq: 'yearly', priority: '0.3' },
  { path: '/return-policy', changefreq: 'yearly', priority: '0.3' },
  { path: '/cancellation', changefreq: 'yearly', priority: '0.3' },
  { path: '/cookies', changefreq: 'yearly', priority: '0.3' },
  { path: '/disclaimer', changefreq: 'yearly', priority: '0.3' },
  { path: '/legal', changefreq: 'yearly', priority: '0.3' },
];

function buildFallbackMain() {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
    `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    STATIC_ENTRIES.map(r => {
      const imgBlock = r.path === '/'
        ? `\n    <image:image>\n      <image:loc>${escapeXml(`${SITE}/og-image.jpg`)}</image:loc>\n      <image:title>Shri Ram Clothings - Premium Fashion Store</image:title>\n    </image:image>`
        : '';
      return `  <url>\n    <loc>${escapeXml(`${SITE}${r.path}`)}</loc>${r.lastmod ? `\n    <lastmod>${r.lastmod}</lastmod>` : ''}\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>${imgBlock}\n  </url>`;
    }).join('\n') +
    `\n</urlset>\n`
  );
}

function buildFallbackImages() {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
    `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    `  <url>\n` +
    `    <loc>${escapeXml(`${SITE}/`)}</loc>\n` +
    `    <image:image>\n      <image:loc>${escapeXml(`${SITE}/og-image.jpg`)}</image:loc>\n      <image:title>Shri Ram Clothings - Premium Fashion Store</image:title>\n    </image:image>\n` +
    `    <image:image>\n      <image:loc>${escapeXml(`${SITE}/hero-banner.jpg`)}</image:loc>\n      <image:title>Shri Ram Clothings Collection</image:title>\n    </image:image>\n` +
    `  </url>\n` +
    `</urlset>\n`
  );
}

async function fetchWithRetry(url, retries = 3, timeoutMs = 20000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      console.log(`[sitemap] Attempt ${attempt}/${retries} — fetching ${url}`);
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Vercel-Build-Sitemap/2.0' },
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      console.warn(`[sitemap] Attempt ${attempt} failed: ${err.message}`);
      if (attempt < retries) {
        const wait = attempt * 6000;
        await new Promise(r => setTimeout(r, wait));
      }
    }
  }
  return null;
}

async function fetchProductsFromApiFallback() {
  try {
    const res = await fetch(`${BACKEND_BASE}/api/products?limit=250`, {
      headers: { 'User-Agent': 'Vercel-Build-Sitemap/2.0' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.products) ? data.products : [];
  } catch {
    return [];
  }
}

async function run() {
  if (!existsSync(DIST)) mkdirSync(DIST, { recursive: true });

  const [mainXml, imagesXml] = await Promise.all([
    fetchWithRetry(`${BACKEND_BASE}/sitemap.xml`),
    fetchWithRetry(`${BACKEND_BASE}/sitemap-images.xml`),
  ]);

  let apiProducts = null;
  const ensureApiProducts = async () => {
    if (apiProducts === null) apiProducts = await fetchProductsFromApiFallback();
    return apiProducts;
  };

  if (mainXml && mainXml.includes('shriramclothings.in') && mainXml.includes('<urlset')) {
    writeFileSync(OUT_MAIN, mainXml, 'utf8');
    const count = (mainXml.match(/<url>/g) || []).length;
    console.log(`[sitemap] Success — ${count} URLs written to dist/sitemap.xml`);
  } else {
    const products = await ensureApiProducts();
    if (products.length) {
      const productXml = products.map(p => {
        const img = (p.primary_image || p.image_url || '').replace(/^http:\/\//i, 'https://');
        const imgTag = img ? `\n    <image:image>\n      <image:loc>${escapeXml(img)}</image:loc>\n      <image:title>${escapeXml(`${p.title} | Shri Ram Clothings`)}</image:title>\n    </image:image>` : '';
        return `  <url>\n    <loc>${escapeXml(`${SITE}/product/${p.id}`)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>${imgTag}\n  </url>`;
      }).join('\n');
      const xml = buildFallbackMain().replace('</urlset>', `${productXml}\n</urlset>`);
      writeFileSync(OUT_MAIN, xml, 'utf8');
      console.log(`[sitemap] Built dist/sitemap.xml via API fallback (${products.length} products)`);
    } else {
      console.warn('[sitemap] Using static fallback sitemap.xml');
      writeFileSync(OUT_MAIN, buildFallbackMain(), 'utf8');
    }
  }

  if (imagesXml && imagesXml.includes('shriramclothings.in') && imagesXml.includes('<image:image>')) {
    writeFileSync(OUT_IMAGES, imagesXml, 'utf8');
    const imgCount = (imagesXml.match(/<image:image>/g) || []).length;
    console.log(`[sitemap] Success — ${imgCount} image entries written to dist/sitemap-images.xml`);
  } else {
    const products = await ensureApiProducts();
    const withImgs = products.filter(p => p.primary_image || p.image_url);
    if (withImgs.length) {
      const entries = withImgs.map(p => {
        const img = (p.primary_image || p.image_url || '').replace(/^http:\/\//i, 'https://');
        return `  <url>\n    <loc>${escapeXml(`${SITE}/product/${p.id}`)}</loc>\n    <image:image>\n      <image:loc>${escapeXml(img)}</image:loc>\n      <image:title>${escapeXml(`${p.title} - ${p.category_name || 'Fashion'} | Shri Ram Clothings`)}</image:title>\n      <image:caption>${escapeXml(`${p.title} by Shri Ram Clothings`)}</image:caption>\n    </image:image>\n  </url>`;
      }).join('\n');
      const xml = buildFallbackImages().replace('</urlset>', `${entries}\n</urlset>`);
      writeFileSync(OUT_IMAGES, xml, 'utf8');
      console.log(`[sitemap] Built dist/sitemap-images.xml via API fallback (${withImgs.length} product photos)`);
    } else {
      console.warn('[sitemap] Using static fallback sitemap-images.xml');
      writeFileSync(OUT_IMAGES, buildFallbackImages(), 'utf8');
    }
  }
}

run();

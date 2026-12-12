/**
 * generate-sitemap.mjs
 * Runs AFTER vite build.
 *
 * Strategy (in order):
 *  1. Fetch the fully-built sitemap.xml directly from the backend (has all
 *     products + images already baked in with correct URLs).
 *  2. If the backend is asleep / unavailable, fetch products via the REST API
 *     and build the sitemap locally.
 *  3. As a last resort, write a static-only sitemap (no products) so the build
 *     never fails.
 *
 * Both sitemap.xml and sitemap-images.xml are written to dist/.
 * Both sitemaps use https://shriramclothings.in (no www) so Google Search
 * Console accepts them under the exact property URL you registered.
 */

import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const DIST  = join(__dir, '..', 'dist');

// ── LOCKED URLs ──────────────────────────────────────────────────────────────
// SITE must match the exact property URL in Google Search Console.
// If you registered "https://shriramclothings.in" (no www) use that.
// If you registered "https://www.shriramclothings.in" change it here.
const SITE    = 'https://shriramclothings.in';   // ← Google Search Console property
const BACKEND = 'https://shri-ram-clothing-2-0-1.onrender.com';

const today = new Date().toISOString().split('T')[0];

// ── XML helpers ──────────────────────────────────────────────────────────────
const esc = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const https = (u = '') => String(u).replace(/^http:\/\//i, 'https://');

// ── Static pages ─────────────────────────────────────────────────────────────
const STATIC_PAGES = [
  // Core
  { path: '/',                        changefreq: 'daily',   priority: '1.0',  lastmod: today },
  { path: '/shop',                    changefreq: 'daily',   priority: '0.9',  lastmod: today },
  // Gender filters
  { path: '/shop?gender=women',       changefreq: 'daily',   priority: '0.85', lastmod: today },
  { path: '/shop?gender=men',         changefreq: 'daily',   priority: '0.85', lastmod: today },
  { path: '/shop?featured=true',      changefreq: 'daily',   priority: '0.85', lastmod: today },
  { path: '/shop?sort=popular',       changefreq: 'daily',   priority: '0.85', lastmod: today },
  // Women's categories
  { path: '/shop?category=kurtis',            changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=anarkali-suits',    changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=salwar-suits',      changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=lehenga-choli',     changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=sarees',            changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=tunics',            changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=ethnic-wear',       changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=western-wear',      changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=dresses',           changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=tops',              changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=women-jeans',       changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=women-trousers',    changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=women-jackets',     changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=women-accessories', changefreq: 'weekly', priority: '0.7'  },
  // Men's categories
  { path: '/shop?category=t-shirts',          changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=shirts',            changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=jeans',             changefreq: 'weekly', priority: '0.8' },
  { path: '/shop?category=trousers',          changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=chinos',            changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=cargo-pants',       changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=jackets',           changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=sweaters',          changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=kurta',             changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=men-ethnic-wear',   changefreq: 'weekly', priority: '0.75' },
  { path: '/shop?category=activewear',        changefreq: 'weekly', priority: '0.7'  },
  { path: '/shop?category=footwear',          changefreq: 'weekly', priority: '0.7'  },
  // Info pages
  { path: '/contact',          changefreq: 'monthly', priority: '0.6' },
  { path: '/track-order',      changefreq: 'monthly', priority: '0.6' },
  { path: '/track-query',      changefreq: 'monthly', priority: '0.5' },
  { path: '/my-billing',       changefreq: 'monthly', priority: '0.5' },
  { path: '/login',            changefreq: 'monthly', priority: '0.4' },
  { path: '/register',         changefreq: 'monthly', priority: '0.4' },
  { path: '/forgot-password',  changefreq: 'monthly', priority: '0.3' },
  // Legal
  { path: '/privacy',          changefreq: 'yearly', priority: '0.3' },
  { path: '/terms',            changefreq: 'yearly', priority: '0.3' },
  { path: '/refund',           changefreq: 'yearly', priority: '0.3' },
  { path: '/return-policy',    changefreq: 'yearly', priority: '0.3' },
  { path: '/shipping',         changefreq: 'yearly', priority: '0.3' },
  { path: '/cancellation',     changefreq: 'yearly', priority: '0.3' },
  { path: '/cookies',          changefreq: 'yearly', priority: '0.3' },
  { path: '/disclaimer',       changefreq: 'yearly', priority: '0.3' },
  { path: '/legal',            changefreq: 'yearly', priority: '0.3' },
];

// ── XML builders ─────────────────────────────────────────────────────────────
function urlEntry({ loc, lastmod, changefreq, priority, images = [] }) {
  const lines = [
    '  <url>',
    `    <loc>${esc(loc)}</loc>`,
  ];
  if (lastmod)   lines.push(`    <lastmod>${lastmod}</lastmod>`);
  if (changefreq) lines.push(`    <changefreq>${changefreq}</changefreq>`);
  if (priority)  lines.push(`    <priority>${priority}</priority>`);
  for (const img of images) {
    if (!img?.url) continue;
    lines.push('    <image:image>');
    lines.push(`      <image:loc>${esc(https(img.url))}</image:loc>`);
    if (img.title)   lines.push(`      <image:title>${esc(img.title)}</image:title>`);
    if (img.caption) lines.push(`      <image:caption>${esc(img.caption)}</image:caption>`);
    lines.push('    </image:image>');
  }
  lines.push('  </url>');
  return lines.join('\n');
}

function wrapUrlset(entries) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
    `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    entries.join('\n') +
    `\n</urlset>\n`
  );
}

// ── Static-only sitemaps (fallback) ──────────────────────────────────────────
function buildStaticMain() {
  const homeImages = [
    { url: `${SITE}/og-image.jpg`,    title: 'Shri Ram Clothings - Wear the Elegance', caption: 'Premium ethnic & western fashion for Men and Women in India' },
    { url: `${SITE}/hero-banner.jpg`, title: 'Shri Ram Clothings Collection',           caption: 'Latest fashion collection by Shri Ram Clothings' },
    { url: `${SITE}/logo.png`,        title: 'Shri Ram Clothings Logo',                 caption: 'Official logo of Shri Ram Clothings' },
  ];
  return wrapUrlset(
    STATIC_PAGES.map(r => urlEntry({
      loc:        `${SITE}${r.path}`,
      lastmod:    r.lastmod,
      changefreq: r.changefreq,
      priority:   r.priority,
      images:     r.path === '/' ? homeImages : [],
    }))
  );
}

function buildStaticImages() {
  return wrapUrlset([
    urlEntry({
      loc: `${SITE}/`,
      images: [
        { url: `${SITE}/og-image.jpg`,    title: 'Shri Ram Clothings',            caption: 'Flagship fashion store for Men & Women' },
        { url: `${SITE}/hero-banner.jpg`, title: 'Shri Ram Clothings Collection', caption: 'Premium fashion by Shri Ram Clothings' },
        { url: `${SITE}/logo.png`,        title: 'Shri Ram Clothings Logo',       caption: 'Official brand logo' },
      ],
    }),
  ]);
}

// ── Network helpers ───────────────────────────────────────────────────────────
async function fetchText(url, timeoutMs = 25000) {
  try {
    console.log(`[sitemap] Fetching ${url}`);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'SitamapBot/3.0 (shriramclothings.in build)' },
    });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (err) {
    console.warn(`[sitemap] ⚠ Could not fetch ${url}: ${err.message}`);
    return null;
  }
}

async function fetchProducts() {
  // Fetch up to 500 products with their images
  const url = `${BACKEND}/api/products?limit=500&status=approved`;
  try {
    console.log(`[sitemap] Fetching products from API: ${url}`);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 30000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'SitemapBot/3.0 (shriramclothings.in build)' },
    });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rows = Array.isArray(data?.products) ? data.products
                : Array.isArray(data)           ? data
                : [];
    console.log(`[sitemap] ✓ Got ${rows.length} products from API`);
    return rows;
  } catch (err) {
    console.warn(`[sitemap] ⚠ Could not fetch products: ${err.message}`);
    return [];
  }
}

// ── Build product entries from raw API rows ───────────────────────────────────
function buildProductEntries(products) {
  return products.map(p => {
    const gender = p.gender === 'women' ? "Women's" : p.gender === 'men' ? "Men's" : 'Unisex';
    const cat    = p.category_name || 'Fashion';

    // Collect all images: primary first
    const rawImgs = Array.isArray(p.images)
      ? p.images
      : [p.primary_image || p.image_url].filter(Boolean).map(u => ({ url: u, primary: true }));

    const images = rawImgs
      .filter(i => i?.url)
      .slice(0, 10)
      .map((i, idx) => ({
        url:     https(i.url || i),
        title:   `${p.title} – ${gender} ${cat} | Shri Ram Clothings${idx > 0 ? ` (Photo ${idx + 1})` : ''}`,
        caption: `${p.title} by Shri Ram Clothings – ${gender} ${cat}${p.description ? '. ' + p.description.slice(0, 100).replace(/\s+/g, ' ').trim() : ''}`,
      }));

    return urlEntry({
      loc:        `${SITE}/product/${p.id}`,
      lastmod:    p.updated_at ? new Date(p.updated_at).toISOString().split('T')[0] : today,
      changefreq: 'weekly',
      priority:   '0.85',
      images,
    });
  });
}

// ── Build image-sitemap entries from raw API rows ─────────────────────────────
function buildImageEntries(products) {
  const homeEntry = urlEntry({
    loc: `${SITE}/`,
    images: [
      { url: `${SITE}/og-image.jpg`,    title: 'Shri Ram Clothings',            caption: 'Premium fashion store for Men & Women in India' },
      { url: `${SITE}/hero-banner.jpg`, title: 'Shri Ram Clothings Collection', caption: 'Latest collection by Shri Ram Clothings' },
      { url: `${SITE}/logo.png`,        title: 'Shri Ram Clothings Logo',       caption: 'Official brand logo' },
    ],
  });

  const productEntries = products
    .filter(p => {
      const imgs = Array.isArray(p.images) ? p.images : [p.primary_image || p.image_url].filter(Boolean);
      return imgs.length > 0;
    })
    .map(p => {
      const gender = p.gender === 'women' ? "Women's" : p.gender === 'men' ? "Men's" : 'Unisex';
      const cat    = p.category_name || 'Fashion';
      const rawImgs = Array.isArray(p.images)
        ? p.images
        : [p.primary_image || p.image_url].filter(Boolean).map(u => ({ url: u }));

      const images = rawImgs
        .filter(i => i?.url)
        .slice(0, 10)
        .map((i, idx) => ({
          url:     https(i.url || i),
          title:   `${p.title} – ${gender} ${cat} | Shri Ram Clothings${idx > 0 ? ` (Photo ${idx + 1})` : ''}`,
          caption: `${p.title} by Shri Ram Clothings – ${gender} ${cat}`,
        }));

      return urlEntry({ loc: `${SITE}/product/${p.id}`, images });
    });

  return wrapUrlset([homeEntry, ...productEntries]);
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function run() {
  if (!existsSync(DIST)) mkdirSync(DIST, { recursive: true });

  console.log('\n[sitemap] ════════════════════════════════════════════');
  console.log('[sitemap] Building sitemaps for:', SITE);
  console.log('[sitemap] Backend:', BACKEND);
  console.log('[sitemap] ════════════════════════════════════════════\n');

  // ── 1. Try to get the pre-built XML directly from backend ────────────────
  const [backendMain, backendImages] = await Promise.all([
    fetchText(`${BACKEND}/sitemap.xml`),
    fetchText(`${BACKEND}/sitemap-images.xml`),
  ]);

  // ── 2. If backend returned valid XML with correct domain → use it directly
  //       BUT rewrite any remaining www.shriramclothings.in → shriramclothings.in
  //       so the URLs match our SITE constant exactly.
  const normalise = xml =>
    xml
      .replace(/https:\/\/www\.shriramclothings\.in/g, SITE)
      .replace(/http:\/\/www\.shriramclothings\.in/g,  SITE)
      .replace(/http:\/\/shriramclothings\.in/g,       SITE);

  let wroteMain   = false;
  let wroteImages = false;

  if (backendMain && backendMain.includes('<urlset') && backendMain.includes('shriramclothings.in')) {
    const xml   = normalise(backendMain);
    const count = (xml.match(/<url>/g) || []).length;
    writeFileSync(join(DIST, 'sitemap.xml'), xml, 'utf8');
    console.log(`[sitemap] ✅ sitemap.xml — ${count} URLs (from backend)`);
    wroteMain = true;
  }

  if (backendImages && backendImages.includes('<urlset') && backendImages.includes('image:image')) {
    const xml      = normalise(backendImages);
    const imgCount = (xml.match(/<image:image>/g) || []).length;
    writeFileSync(join(DIST, 'sitemap-images.xml'), xml, 'utf8');
    console.log(`[sitemap] ✅ sitemap-images.xml — ${imgCount} images (from backend)`);
    wroteImages = true;
  }

  // ── 3. For anything that failed, build from the REST API ─────────────────
  if (!wroteMain || !wroteImages) {
    console.log('[sitemap] ℹ Backend sitemap unavailable — building from API…');
    const products = await fetchProducts();

    if (!wroteMain) {
      if (products.length) {
        const staticEntries  = STATIC_PAGES.map(r => urlEntry({
          loc:        `${SITE}${r.path}`,
          lastmod:    r.lastmod,
          changefreq: r.changefreq,
          priority:   r.priority,
          images:     r.path === '/' ? [
            { url: `${SITE}/og-image.jpg`,    title: 'Shri Ram Clothings - Wear the Elegance' },
            { url: `${SITE}/hero-banner.jpg`, title: 'Shri Ram Clothings Collection' },
          ] : [],
        }));
        const productEntries = buildProductEntries(products);
        const xml            = wrapUrlset([...staticEntries, ...productEntries]);
        writeFileSync(join(DIST, 'sitemap.xml'), xml, 'utf8');
        console.log(`[sitemap] ✅ sitemap.xml — ${STATIC_PAGES.length} pages + ${products.length} products (API build)`);
      } else {
        writeFileSync(join(DIST, 'sitemap.xml'), buildStaticMain(), 'utf8');
        console.log(`[sitemap] ⚠ sitemap.xml — static pages only (backend & API both unavailable)`);
      }
    }

    if (!wroteImages) {
      if (products.length) {
        const xml = buildImageEntries(products);
        writeFileSync(join(DIST, 'sitemap-images.xml'), xml, 'utf8');
        const imgCount = (xml.match(/<image:image>/g) || []).length;
        console.log(`[sitemap] ✅ sitemap-images.xml — ${imgCount} images (API build)`);
      } else {
        writeFileSync(join(DIST, 'sitemap-images.xml'), buildStaticImages(), 'utf8');
        console.log(`[sitemap] ⚠ sitemap-images.xml — homepage images only (backend & API both unavailable)`);
      }
    }
  }

  // ── 4. Always write sitemap-index.xml ────────────────────────────────────
  const sitemapIndex =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `  <sitemap>\n    <loc>${SITE}/sitemap.xml</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>\n` +
    `  <sitemap>\n    <loc>${SITE}/sitemap-images.xml</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>\n` +
    `</sitemapindex>\n`;
  writeFileSync(join(DIST, 'sitemap_index.xml'), sitemapIndex, 'utf8');
  console.log('[sitemap] ✅ sitemap_index.xml written');

  // ── 5. Summary ────────────────────────────────────────────────────────────
  console.log('\n[sitemap] ════════════════════════════════════════════');
  console.log('[sitemap] COMPLETE. Files in dist/:');
  console.log(`[sitemap]   ${SITE}/sitemap.xml`);
  console.log(`[sitemap]   ${SITE}/sitemap-images.xml`);
  console.log(`[sitemap]   ${SITE}/sitemap_index.xml`);
  console.log('[sitemap] Submit these to Google Search Console:');
  console.log(`[sitemap]   https://shriramclothings.in/sitemap.xml`);
  console.log(`[sitemap]   https://shriramclothings.in/sitemap-images.xml`);
  console.log('[sitemap] ════════════════════════════════════════════\n');
}

run();

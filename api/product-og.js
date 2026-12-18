'use strict';

const fs = require('fs');
const path = require('path');

const BACKEND_URL = 'https://shri-ram-clothing-2-0-1.onrender.com';
const CANONICAL_ORIGIN = 'https://shriramclothings.in';
const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-image.jpg`;

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toHttpsUrl(url = '') {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('/')) return `${BACKEND_URL}${s}`;
  if (!/^https?:\/\//i.test(s)) return `${BACKEND_URL}/${s}`;
  return s.replace(/^http:\/\//i, 'https://');
}

function toProductOgImageUrl(raw = '') {
  const https = toHttpsUrl(raw);
  if (!https) return DEFAULT_OG_IMAGE;
  if (https.includes('res.cloudinary.com') && https.includes('/upload/')) {
    if (https.includes('/upload/f_jpg')) return https;
    return https.replace('/upload/', '/upload/f_jpg,q_85,w_1080,h_1080,c_pad,b_rgb:ffffff/');
  }
  return https;
}

function extractProductId(req) {
  const fromQuery = String(req.query?.id || '').trim();
  if (fromQuery) return fromQuery;
  const rawPath = String(req.url || '').split('?')[0];
  const m = rawPath.match(/\/(?:product|p|og\/product)\/([^/]+)\/?$/i);
  return m ? decodeURIComponent(m[1]).trim() : '';
}

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchProductMetadata(productId) {
  if (!productId) return null;

  // Attempt 1: rich preformatted OG JSON endpoint
  let data = await fetchJsonWithTimeout(
    `${BACKEND_URL}/og/product/${encodeURIComponent(productId)}?format=json`,
    4500
  );
  if (data && data.title && data.image) return data;

  // Attempt 2: retry once (handles Render free-tier wakeups) + fallback to /api/products/:id
  const prod = await fetchJsonWithTimeout(
    `${BACKEND_URL}/api/products/${encodeURIComponent(productId)}`,
    5000
  );
  if (!prod || !prod.id) return null;

  const price = parseFloat(prod.price || 0);
  const disc = parseFloat(prod.discount_percent || 0);
  const finalPrice = disc > 0 ? Math.round(price * (1 - disc / 100)) : Math.round(price);
  const rawImg =
    prod.primary_image ||
    (Array.isArray(prod.images) && (prod.images[0]?.image_url || prod.images[0])) ||
    '';
  const publicCode = prod.product_code || String(prod.id);
  const shortDesc = String(prod.description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);

  return {
    id: prod.id,
    product_code: publicCode,
    title: prod.title,
    description: `Rs.${finalPrice}${disc > 0 ? ` (${Math.round(disc)}% OFF)` : ''} · ID: ${publicCode}${shortDesc ? ` · ${shortDesc}` : ' · Shri Ram Clothings'}`,
    price: String(finalPrice),
    currency: 'INR',
    image: toProductOgImageUrl(rawImg),
    images: rawImg ? [toProductOgImageUrl(rawImg)] : [],
    url: `${CANONICAL_ORIGIN}/product/${publicCode}`,
    category: prod.category_name || 'Apparel',
    gender: prod.gender || 'men',
  };
}

function loadSpaIndexHtml() {
  const candidates = [
    path.join(process.cwd(), 'frontend', 'dist', 'index.html'),
    path.join(__dirname, '..', 'frontend', 'dist', 'index.html'),
    path.join(process.cwd(), 'dist', 'index.html'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p, 'utf8');
      }
    } catch {
      // continue to next candidate
    }
  }
  return null;
}

function buildProductHeadTags(meta, origin = CANONICAL_ORIGIN) {
  const code = String(meta.product_code || meta.id || '').trim();
  const productUrl = `${origin}/product/${encodeURIComponent(code)}`;
  const ogImage = toProductOgImageUrl(meta.image || (Array.isArray(meta.images) && meta.images[0]) || '');
  const title = `${meta.title} - Rs.${meta.price || ''} | Shri Ram Clothings`.replace(/\s+-\s+Rs\.\s+\|/, ' |');
  const desc = String(meta.description || `${meta.title} at Shri Ram Clothings`).slice(0, 200);
  const priceAmount = String(meta.price || '0');
  const ldJson = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: meta.title,
    sku: code,
    mpn: code,
    image: Array.isArray(meta.images) && meta.images.length ? meta.images.map(toProductOgImageUrl) : [ogImage],
    description: desc,
    brand: { '@type': 'Brand', name: 'Shri Ram Clothings' },
    category: meta.category || 'Apparel',
    offers: {
      '@type': 'Offer',
      url: productUrl,
      priceCurrency: meta.currency || 'INR',
      price: priceAmount,
      availability: 'https://schema.org/InStock',
      seller: { '@type': 'Organization', name: 'Shri Ram Clothings' },
    },
  };

  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(desc)}" />`,
    `<link rel="canonical" href="${escapeHtml(productUrl)}" />`,
    `<meta property="og:type" content="product" />`,
    `<meta property="og:site_name" content="Shri Ram Clothings" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(desc)}" />`,
    `<meta property="og:url" content="${escapeHtml(productUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:width" content="1080" />`,
    `<meta property="og:image:height" content="1080" />`,
    `<meta property="og:image:alt" content="${escapeHtml(`${meta.title} - Shri Ram Clothings`)}" />`,
    `<meta property="product:price:amount" content="${escapeHtml(priceAmount)}" />`,
    `<meta property="product:price:currency" content="INR" />`,
    `<meta property="product:retailer_item_id" content="${escapeHtml(code)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(desc)}" />`,
    `<meta name="twitter:url" content="${escapeHtml(productUrl)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
    `<script type="application/ld+json">${JSON.stringify(ldJson)}</script>`,
  ].join('\n    ');
}

function injectProductMetaIntoSpaHtml(html, meta, origin = CANONICAL_ORIGIN) {
  let out = html;
  // Remove generic homepage SEO, OG, Twitter tags & default ClothingStore logo schema so crawlers ONLY see the product photo
  out = out.replace(/<title>[\s\S]*?<\/title>/gi, '');
  out = out.replace(/<meta\s+name=["']description["'][^>]*>/gi, '');
  out = out.replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '');
  out = out.replace(/<meta\s+property=["']og:[^"']+["'][^>]*>/gi, '');
  out = out.replace(/<meta\s+name=["']twitter:[^"']+["'][^>]*>/gi, '');
  out = out.replace(/<!--\s*Structured Data \/ JSON-LD Schema\s*-->[\s\S]*?<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');

  const productHeadTags = buildProductHeadTags(meta, origin);
  if (/<meta\s+name=["']viewport["'][^>]*>/i.test(out)) {
    out = out.replace(/(<meta\s+name=["']viewport["'][^>]*>)/i, `$1\n    ${productHeadTags}`);
  } else {
    out = out.replace(/<head[^>]*>/i, (m) => `${m}\n    ${productHeadTags}`);
  }
  return out;
}

module.exports = async function handler(req, res) {
  try {
    const reqHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
    const servingOrigin = reqHost && !/^(localhost|127\.0\.0\.1)/i.test(reqHost) ? `https://${reqHost}` : CANONICAL_ORIGIN;
    const productId = extractProductId(req);
    const meta = await fetchProductMetadata(productId);

    let spaHtml = loadSpaIndexHtml();
    if (!spaHtml) {
      try {
        const idxRes = await fetch(`${servingOrigin}/index.html`);
        if (idxRes.ok) spaHtml = await idxRes.text();
      } catch {
        spaHtml = null;
      }
    }

    if (meta && spaHtml) {
      const html = injectProductMetaIntoSpaHtml(spaHtml, meta, servingOrigin);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
      res.setHeader('X-Product-OG-Injected', '1');
      return res.status(200).send(html);
    }

    if (meta && !spaHtml) {
      const code = String(meta.product_code || meta.id || productId);
      const productUrl = `${servingOrigin}/product/${encodeURIComponent(code)}`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
      return res.status(200).send(`<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />${buildProductHeadTags(meta, servingOrigin)}</head><body><script>window.location.replace(${JSON.stringify(productUrl)});</script></body></html>`);
    }

    if (spaHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      return res.status(200).send(spaHtml);
    }

    res.statusCode = 302;
    res.setHeader('Location', `${CANONICAL_ORIGIN}/shop`);
    return res.end();
  } catch (err) {
    console.error('[api/product-og]', err);
    const spaHtml = loadSpaIndexHtml();
    if (spaHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(spaHtml);
    }
    res.statusCode = 302;
    res.setHeader('Location', `${CANONICAL_ORIGIN}/shop`);
    return res.end();
  }
};

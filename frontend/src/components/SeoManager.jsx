import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../utils/api';
import { useSiteSettings } from '../context/SiteSettingsContext';

const SITE_URL         = 'https://shriramclothings.in';  // locked — matches Google Search Console property
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`;
const BRAND            = 'Shri Ram Clothings';

// ── Static page SEO config ───────────────────────────────────────────────────
const SEO_CONFIG = {
  '/': {
    title:       'Shri Ram Clothings - Premium Fashion for Men & Women | Wear the Elegance',
    description: 'Shop premium Indian & western fashion for men & women at Shri Ram Clothings. Shirts, Kurtis, Kurta Sets, Anarkali Suits, T-Shirts, Jeans & more. Style, Comfort & Confidence.',
  },
  '/shop': {
    title:       'Shop Shri Ram Clothings - Premium Fashion for Men & Women India',
    description: 'Shop premium Indian & western fashion at Shri Ram Clothings. Kurtis, Kurta Sets, Anarkali, Salwar Suits, Shirts, T-Shirts, Jeans & more for men & women.',
  },
  '/cart':             { title: 'Your Bag - Shri Ram Clothings',                             description: 'Review your Shri Ram Clothings selections. Secure checkout with UPI, Card or COD. Free shipping on orders above ₹999.' },
  '/checkout':         { title: 'Secure Checkout - Shri Ram Clothings',                      description: 'Complete your Shri Ram Clothings order. Secure payment via UPI, Card or COD. Fast delivery across India.' },
  '/login':            { title: 'Sign In - Shri Ram Clothings | Your Fashion Account',       description: 'Sign in to your Shri Ram Clothings account. Track orders, manage wishlist and access exclusive new drops.' },
  '/register':         { title: 'Create Account - Shri Ram Clothings | Join Us',             description: 'Create your Shri Ram Clothings account for early access to new drops, festive offers and personalised fashion.' },
  '/forgot-password':  { title: 'Forgot Password - Shri Ram Clothings | Account Recovery',   description: 'Reset your Shri Ram Clothings account password securely using email verification.' },
  '/reset-password':   { title: 'Reset Password - Shri Ram Clothings | Set New Password',    description: 'Set a new password for your Shri Ram Clothings account securely.' },
  '/recover-account':  { title: 'Recover Account - Shri Ram Clothings | Recovery Key',       description: 'Recover access to your Shri Ram Clothings account using your backup recovery key.' },
  '/wishlist':         { title: 'Your Wishlist - Shri Ram Clothings',                        description: 'Your saved Shri Ram Clothings pieces. Revisit favourites and add to bag when ready.' },
  '/orders':           { title: 'My Orders - Shri Ram Clothings',                            description: 'Track and manage all your Shri Ram Clothings orders. View history, delivery status and invoices.' },
  '/profile':          { title: 'My Profile - Shri Ram Clothings',                           description: 'Manage your Shri Ram Clothings account — personal details, addresses, preferences and password.' },
  '/contact':          { title: 'Contact Shri Ram Clothings - Dedicated Support',            description: 'Questions about orders, sizing or policies? Contact Shri Ram Clothings. Dedicated support via email, phone or ticket.' },
  '/track-query':      { title: 'Track Your Query - Shri Ram Clothings Support',             description: 'Track your Shri Ram Clothings support request. Enter ticket ID for real-time updates.' },
  '/my-billing':       { title: 'Digital Invoices & Billing - Shri Ram Clothings',           description: 'Access, scan and verify your official Shri Ram Clothings tax invoices and receipts online.' },
  '/my-billing/scan':  { title: 'Scan Invoice QR - Shri Ram Clothings',                      description: 'Scan your Shri Ram Clothings invoice QR code for instant digital invoice verification.' },
  '/my-billing/help':  { title: 'Billing & Invoice Help - Shri Ram Clothings',               description: 'Get help with Shri Ram Clothings digital bills, GST invoices and payment receipts.' },
  '/privacy':          { title: 'Privacy Policy - Shri Ram Clothings',                       description: 'How Shri Ram Clothings collects, uses and protects your personal data. Transparent and customer-first.' },
  '/terms':            { title: 'Terms & Conditions - Shri Ram Clothings',                   description: "Shri Ram Clothings' terms of service — shopping, account usage, policies and platform rules." },
  '/shipping':         { title: 'Shipping Policy - Shri Ram Clothings | Delivery Across India', description: 'Shri Ram Clothings ships across India. Free shipping on orders above ₹999. Read shipping timelines and charges.' },
  '/refund':           { title: 'Refund Policy - Shri Ram Clothings',                        description: 'Shri Ram Clothings refund process — eligibility, timelines and how support handles verified cases.' },
  '/return-policy':    { title: 'Return & Exchange Policy - Shri Ram Clothings',             description: 'Read Shri Ram Clothings return & exchange policy terms and eligibility guidelines.' },
  '/cancellation':     { title: 'Cancellation Policy - Shri Ram Clothings',                  description: 'Cancel your Shri Ram Clothings order — when you can cancel, how to do it and what happens next.' },
  '/cookies':          { title: 'Cookie Policy - Shri Ram Clothings',                        description: 'How Shri Ram Clothings uses cookies to improve your shopping experience.' },
  '/disclaimer':       { title: 'Disclaimer - Shri Ram Clothings',                           description: 'Legal disclaimer for use of the Shri Ram Clothings website and platform.' },
  '/legal':            { title: 'Legal Notice - Shri Ram Clothings',                         description: 'Shri Ram Clothings legal notice, brand identity, and platform management details.' },
};

// ── DOM helpers ──────────────────────────────────────────────────────────────
function setMeta(selector, createAttrs, setAttrs) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    Object.entries(createAttrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  }
  Object.entries(setAttrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
}

function setLink(selector, createAttrs, setAttrs) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('link');
    Object.entries(createAttrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  }
  Object.entries(setAttrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
}

const NOINDEX_PATHS = new Set(['/cart', '/checkout', '/orders', '/profile', '/wishlist', '/order-success', '/order-failed']);

function buildImageObjects(products, limit = 24) {
  return (products || []).slice(0, limit).map(p => {
    const img = (p.primary_image || p.image_url || '').replace(/^http:\/\//i, 'https://');
    if (!img) return null;
    const genderLabel = p.gender === 'women' ? "Women's" : p.gender === 'men' ? "Men's" : 'Fashion';
    // url must be the page that contains the image, not the image file itself
    // Do NOT include width/height unless we have real dimensions from Cloudinary
    // representativeOfPage only true for homepage hero
    return {
      '@type':     'ImageObject',
      contentUrl:  img,
      url:         `${SITE_URL}/product/${p.id}`,
      name:        `${p.title} - ${BRAND}`,
      caption:     `${p.title} | ${genderLabel} ${p.category_name || 'Apparel'} | ${BRAND}`,
      description: `${p.title} — ${p.category_name || 'Fashion'} by ${BRAND}.`,
      creditText:  BRAND,
      creator:         { '@type': 'Organization', name: BRAND },
      copyrightHolder: { '@type': 'Organization', name: BRAND },
      license:     'https://shriramclothings.in/terms',
      acquireLicensePage: `${SITE_URL}/contact`,
    };
  }).filter(Boolean);
}

function buildItemList(products, name, description, url, limit = 24) {
  const list = (products || []).slice(0, limit);
  return {
    '@context':      'https://schema.org',
    '@type':         'ItemList',
    name,
    description,
    url,
    numberOfItems:   list.length,
    itemListElement: list.map((p, i) => ({
      '@type':  'ListItem',
      position: i + 1,
      url:      `${SITE_URL}/product/${p.id}`,
      name:     p.title,
      image:    (p.primary_image || p.image_url || DEFAULT_OG_IMAGE).replace(/^http:\/\//i, 'https://'),
    })),
  };
}

function applyFullSeo({ title, description, url, image, isProduct = false, price, noindex = false }) {
  const img = image || DEFAULT_OG_IMAGE;
  const imgHttps = img.replace(/^http:\/\//i, 'https://');
  const robotsContent = noindex
    ? 'noindex,nofollow'
    : 'index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1';

  document.title = title;

  setMeta('meta[name="description"]',             { name: 'description' },             { content: description });
  setMeta('meta[name="robots"]',                  { name: 'robots' },                  { content: robotsContent });
  setMeta('meta[name="googlebot"]',               { name: 'googlebot' },               { content: robotsContent });
  setLink('link[rel="canonical"]',                { rel: 'canonical' },                { href: url });

  setMeta('meta[property="og:type"]',             { property: 'og:type' },             { content: isProduct ? 'product' : 'website' });
  setMeta('meta[property="og:title"]',            { property: 'og:title' },            { content: title });
  setMeta('meta[property="og:description"]',      { property: 'og:description' },      { content: description });
  setMeta('meta[property="og:url"]',              { property: 'og:url' },              { content: url });
  setMeta('meta[property="og:site_name"]',        { property: 'og:site_name' },        { content: BRAND });
  setMeta('meta[property="og:locale"]',           { property: 'og:locale' },           { content: 'en_IN' });
  setMeta('meta[property="og:image"]',            { property: 'og:image' },            { content: imgHttps });
  setMeta('meta[property="og:image:secure_url"]', { property: 'og:image:secure_url' }, { content: imgHttps });
  setMeta('meta[property="og:image:type"]',       { property: 'og:image:type' },       { content: 'image/jpeg' });
  setMeta('meta[property="og:image:width"]',      { property: 'og:image:width' },      { content: '1200' });
  setMeta('meta[property="og:image:height"]',     { property: 'og:image:height' },     { content: '630' });
  setMeta('meta[property="og:image:alt"]',        { property: 'og:image:alt' },        { content: title });

  setMeta('meta[name="twitter:card"]',            { name: 'twitter:card' },            { content: 'summary_large_image' });
  setMeta('meta[name="twitter:title"]',           { name: 'twitter:title' },           { content: title });
  setMeta('meta[name="twitter:description"]',     { name: 'twitter:description' },     { content: description });
  setMeta('meta[name="twitter:url"]',             { name: 'twitter:url' },             { content: url });
  setMeta('meta[name="twitter:image"]',           { name: 'twitter:image' },           { content: imgHttps });
  setMeta('meta[name="twitter:image:src"]',       { name: 'twitter:image:src' },       { content: imgHttps });
  setMeta('meta[name="twitter:image:alt"]',       { name: 'twitter:image:alt' },       { content: title });

  if (isProduct && price) {
    setMeta('meta[property="product:price:amount"]',   { property: 'product:price:amount' },   { content: String(price) });
    setMeta('meta[property="product:price:currency"]', { property: 'product:price:currency' }, { content: 'INR' });
    setMeta('meta[property="product:availability"]',   { property: 'product:availability' },   { content: 'in stock' });
    setMeta('meta[property="product:brand"]',          { property: 'product:brand' },          { content: BRAND });
    setMeta('meta[property="product:condition"]',      { property: 'product:condition' },      { content: 'new' });
  }
}

function injectSchema(id, data) {
  let el = document.head.querySelector(`#${id}`);
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id   = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data, null, 0);
}
function removeSchema(id) {
  document.head.querySelector(`#${id}`)?.remove();
}

function injectProductSchema(p, productUrl) {
  const price      = parseFloat(p.price || 0);
  const discount   = parseFloat(p.discount_percent || 0);
  const finalPrice = (discount > 0 ? price * (1 - discount / 100) : price).toFixed(2);

  const imageSet = new Set();
  if (p.images && p.images.length) {
    const sorted = [...p.images].sort((a, b) => (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0));
    sorted.forEach(i => { if (i.image_url) imageSet.add(i.image_url.replace(/^http:\/\//i, 'https://')); });
  }
  if (p.primary_image) imageSet.add(p.primary_image.replace(/^http:\/\//i, 'https://'));
  if (!imageSet.size)  imageSet.add(DEFAULT_OG_IMAGE);
  const images = [...imageSet];

  const expiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const makeOffer = (extra = {}) => ({
    '@type':         'Offer',
    url:             productUrl,
    priceCurrency:   'INR',
    price:           finalPrice,
    priceValidUntil: expiry,
    availability:    'https://schema.org/InStock',
    itemCondition:   'https://schema.org/NewCondition',
    seller:          { '@type': 'Organization', name: BRAND },
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'IN',
      returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
    },
    shippingDetails: {
      '@type':               'OfferShippingDetails',
      shippingRate:          { '@type': 'MonetaryAmount', value: '0', currency: 'INR' },
      shippingDestination:   { '@type': 'DefinedRegion', addressCountry: 'IN' },
      deliveryTime: {
        '@type':       'ShippingDeliveryTime',
        handlingTime:  { '@type': 'QuantitativeValue', minValue: 1, maxValue: 2, unitCode: 'DAY' },
        transitTime:   { '@type': 'QuantitativeValue', minValue: 3, maxValue: 7, unitCode: 'DAY' },
      },
    },
    ...extra,
  });

  const variants = p.variants || [];
  const offers   = variants.length > 0
    ? variants.map(v => makeOffer({
        availability: (v.stock > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        name:         v.size ? `${p.title} - Size ${v.size}` : p.title,
        sku:          `SRC-${p.id}-${(v.size || 'OS').replace(/\s/g, '')}`,
      }))
    : [makeOffer({ sku: `SRC-${p.id}` })];

  const reviewCount = parseInt(p.review_count || 0);
  const avgRating   = parseFloat(p.avg_rating   || 0);
  const genderLabel = p.gender === 'women' ? "Women's" : p.gender === 'men' ? "Men's" : 'Unisex';

  const schema = {
    '@context': 'https://schema.org',
    '@type':    'Product',
    '@id':      productUrl,
    name:        p.title,
    description: p.description && p.description.trim().length > 20
      ? p.description.trim().replace(/\s+/g, ' ')
      : `${p.title} - Premium ${genderLabel} fashion by Shri Ram Clothings. ${p.category_name || ''}.`.trim(),
    image:       images,
    url:         productUrl,
    sku:         `SRC-${p.id}`,
    mpn:         `SRC-${p.id}`,
    brand:       { '@type': 'Brand', name: BRAND },
    category:    p.category_name || 'Fashion',
    color:       p.color || undefined,
    material:    p.material || undefined,
    audience:    {
      '@type':         'PeopleAudience',
      suggestedGender: p.gender === 'women' ? 'female' : p.gender === 'men' ? 'male' : 'unisex',
    },
    offers: offers.length === 1 ? offers[0] : {
      '@type':       'AggregateOffer',
      lowPrice:      finalPrice,
      highPrice:     finalPrice,
      priceCurrency: 'INR',
      offerCount:    offers.length,
      offers,
    },
    ...(reviewCount > 0 && avgRating > 0 ? {
      aggregateRating: {
        '@type':       'AggregateRating',
        ratingValue:   avgRating.toFixed(1),
        reviewCount,
        bestRating:    '5',
        worstRating:   '1',
      },
    } : {}),
    ...(p.reviews && p.reviews.length > 0 ? {
      review: p.reviews.slice(0, 5).map(r => ({
        '@type':        'Review',
        reviewRating:   { '@type': 'Rating', ratingValue: r.rating, bestRating: '5' },
        author:         { '@type': 'Person', name: r.user_name || 'Shri Ram Clothings Customer' },
        reviewBody:     r.comment || r.rating_label || 'Great product',
        datePublished:  r.created_at ? r.created_at.split('T')[0] : undefined,
      })),
    } : {}),
  };

  const makeImageObject = (imgUrl, idx) => {
    // url = the page containing the image (not the image file itself)
    // Only mark primary image as representativeOfPage
    // Never set width/height unless we know real Cloudinary dimensions
    const obj = {
      '@type':             'ImageObject',
      contentUrl:          imgUrl,
      url:                 productUrl,
      name:                `${p.title}${idx > 0 ? ` - View ${idx + 1}` : ''} - ${BRAND}`,
      caption:             `${p.title} (${genderLabel} ${p.category_name || 'Fashion'}) by ${BRAND}`,
      creditText:          BRAND,
      creator:             { '@type': 'Organization', name: BRAND },
      copyrightHolder:     { '@type': 'Organization', name: BRAND },
      license:             'https://shriramclothings.in/terms',
      acquireLicensePage:  `${SITE_URL}/contact`,
    };
    if (idx === 0) obj.representativeOfPage = true;
    // Extract real dimensions from Cloudinary URL if present (w_NNN,h_NNN or /NNNxNNN/)
    const dimMatch = imgUrl.match(/\/(\d{3,4})x(\d{3,4})\//);
    if (dimMatch) {
      obj.width  = parseInt(dimMatch[1]);
      obj.height = parseInt(dimMatch[2]);
    }
    return obj;
  };

  const imageSchemaObjects = images.map((imgUrl, idx) => makeImageObject(imgUrl, idx));

  // WebPage schema embeds the full image gallery — this is what Google Images reads
  const productImagePage = {
    '@context': 'https://schema.org',
    '@type':    'WebPage',
    '@id':      `${productUrl}#webpage`,
    url:        productUrl,
    name:       `${p.title} | ${BRAND}`,
    description: schema.description,
    inLanguage: 'en-IN',
    primaryImageOfPage: imageSchemaObjects[0],
    image:              imageSchemaObjects,
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Shop', item: `${SITE_URL}/shop` },
        ...(p.category_name ? [{ '@type': 'ListItem', position: 3, name: p.category_name, item: `${SITE_URL}/shop?category=${p.category_slug || ''}` }] : []),
        { '@type': 'ListItem', position: p.category_name ? 4 : 3, name: p.title, item: productUrl },
      ],
    },
  };

  // Attach image list to the Product schema too
  schema.image = imageSchemaObjects;

  injectSchema('src-product-schema', JSON.parse(JSON.stringify(schema)));
  injectSchema('src-product-images', JSON.parse(JSON.stringify(productImagePage)));
}

function injectBreadcrumbSchema(p, productUrl) {
  const schema = {
    '@context': 'https://schema.org',
    '@type':    'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home',  item: SITE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: 'Shop',  item: SITE_URL + '/shop' },
      ...(p.category_name ? [{ '@type': 'ListItem', position: 3, name: p.category_name, item: `${SITE_URL}/shop?category=${p.category_slug || ''}` }] : []),
      { '@type': 'ListItem', position: p.category_name ? 4 : 3, name: p.title, item: productUrl },
    ],
  };
  injectSchema('src-breadcrumb-schema', schema);
}

export default function SeoManager() {
  const location = useLocation();
  const { menEnabled, womenEnabled, activeSegments } = useSiteSettings();

  useEffect(() => {
    const cleanPath = location.pathname;
    if (cleanPath.startsWith('/upload/')) {
      document.title = 'Secure Document Upload — Shri Ram Clothings';
      setMeta('meta[name="robots"]', { name: 'robots' }, { content: 'noindex,nofollow,noarchive,nosnippet' });
      setMeta('meta[name="googlebot"]', { name: 'googlebot' }, { content: 'noindex,nofollow,noarchive,nosnippet' });
      removeSchema('src-product-schema');
      removeSchema('src-product-images');
      removeSchema('src-breadcrumb-schema');
      removeSchema('src-homepage-images');
      removeSchema('src-item-list');
      return;
    }
    const search    = location.search;
    const params    = new URLSearchParams(search);
    const gender    = params.get('gender')   || '';
    const category  = params.get('category') || '';
    const isTokenPrivateRoute = /^(\/order-track\/|\/invoice\/|\/my-billing\/invoice\/|\/track-order\/)/.test(cleanPath);
    const isRequestedGenderOff = (gender === 'men' && !menEnabled) || (gender === 'women' && !womenEnabled);
    const isNoindex = NOINDEX_PATHS.has(cleanPath) || isTokenPrivateRoute || isRequestedGenderOff;

    const productMatch = cleanPath.match(/^\/product\/(\d+)$/);
    if (productMatch) {
      const productId  = productMatch[1];
      const productUrl = `${SITE_URL}/product/${productId}`;

      removeSchema('src-homepage-images');
      removeSchema('src-item-list');

      api.get(`/products/${productId}`).then(r => {
        const p = r.data;
        const name        = p.title || 'Premium Product';
        const cat         = p.category_name || '';
        const genderLabel = p.gender === 'women' ? "Women's " : p.gender === 'men' ? "Men's " : '';
        const price       = p.price ? Number(p.price) : null;
        const disc        = parseFloat(p.discount_percent || 0);
        const finalPrice  = price ? (disc > 0 ? Math.round(price * (1 - disc / 100)) : Math.round(price)) : null;
        const priceStr    = finalPrice ? ` ₹${finalPrice.toLocaleString('en-IN')}` : '';
        const title       = cat ? `${name} - ${genderLabel}${cat} | ${BRAND}` : `${name} | ${BRAND}`;

        let description;
        if (p.description && p.description.trim().length > 30) {
          const trimmed = p.description.trim().replace(/\s+/g, ' ').slice(0, 110);
          description = `${trimmed}... Shop at ${BRAND}.${priceStr} Free shipping above ₹999.`;
        } else {
          description = `Buy ${name} at ${BRAND} - premium ${genderLabel.toLowerCase()}fashion.${cat ? ` ${cat}.` : ''}${priceStr} Free shipping above ₹999.`;
        }
        if (description.length > 155) description = description.slice(0, 152) + '...';

        let ogImage = DEFAULT_OG_IMAGE;
        if (p.images && p.images.length) {
          const primary = p.images.find(i => i.is_primary);
          ogImage = (primary?.image_url || p.images[0]?.image_url || DEFAULT_OG_IMAGE)
            .replace(/^http:\/\//i, 'https://');
        } else if (p.primary_image) {
          ogImage = p.primary_image.replace(/^http:\/\//i, 'https://');
        }

        applyFullSeo({ title, description, url: productUrl, image: ogImage, isProduct: true, price: finalPrice });
        injectProductSchema(p, productUrl);
        injectBreadcrumbSchema(p, productUrl);
      }).catch(() => {
        document.title = `Premium Product - ${BRAND}`;
        removeSchema('src-product-schema');
        removeSchema('src-product-images');
        removeSchema('src-breadcrumb-schema');
      });
      return;
    }

    removeSchema('src-product-schema');
    removeSchema('src-product-images');
    removeSchema('src-breadcrumb-schema');

    if (cleanPath === '/') {
      const onlyMen = menEnabled && !womenEnabled;
      const onlyWomen = womenEnabled && !menEnabled;
      const homeTitle = onlyMen
        ? `${BRAND} - Premium Menswear & Fashion | Wear the Elegance`
        : onlyWomen
          ? `${BRAND} - Premium Women's Indian & Western Fashion | Wear the Elegance`
          : SEO_CONFIG['/'].title;
      const homeDesc = onlyMen
        ? `Shop premium menswear at ${BRAND}. Shirts, Polos, T-Shirts, Jeans, Blazers & Kurta Sets for Men. Style, Comfort & Confidence.`
        : onlyWomen
          ? `Shop premium women's Indian & western fashion at ${BRAND}. Kurtis, Kurta Sets, Anarkali Suits, Dresses, Tops & more.`
          : SEO_CONFIG['/'].description;

      applyFullSeo({
        title:       homeTitle,
        description: homeDesc,
        url:         `${SITE_URL}/`,
      });

      const homeFetches = [];
      if (menEnabled) homeFetches.push(api.get('/products?limit=12&sort=newest&gender=men').catch(() => ({ data: { products: [] } })));
      if (womenEnabled) homeFetches.push(api.get('/products?limit=12&sort=newest&gender=women').catch(() => ({ data: { products: [] } })));
      if (!homeFetches.length) homeFetches.push(api.get('/products?limit=24&sort=newest').catch(() => ({ data: { products: [] } })));

      Promise.all(homeFetches).then((responses) => {
        const products = responses.flatMap(r => r.data.products || []).slice(0, 24);
        if (!products.length) return;

        const imageObjects = buildImageObjects(products, 24);
        const itemList = buildItemList(
          products,
          `${BRAND} - Featured Collection`,
          homeDesc,
          `${SITE_URL}/shop`,
          24
        );
        const homeHeroImage = {
          '@type':             'ImageObject',
          contentUrl:          `${SITE_URL}/og-image.jpg`,
          url:                 `${SITE_URL}/`,
          name:                homeTitle,
          caption:             homeDesc,
          creditText:          BRAND,
          creator:             { '@type': 'Organization', name: BRAND },
          copyrightHolder:     { '@type': 'Organization', name: BRAND },
          representativeOfPage: true,
          license:             'https://shriramclothings.in/terms',
        };
        const webPage = {
          '@context':         'https://schema.org',
          '@type':            'WebPage',
          '@id':              `${SITE_URL}/#webpage`,
          name:               homeTitle,
          url:                `${SITE_URL}/`,
          description:        homeDesc,
          inLanguage:         'en-IN',
          image:              [homeHeroImage, ...imageObjects],
          primaryImageOfPage: homeHeroImage,
          about:              { '@type': 'ClothingStore', name: BRAND, url: `${SITE_URL}/` },
        };

        injectSchema('src-homepage-images', webPage);
        injectSchema('src-item-list', itemList);
      });
      return;
    }

    if (cleanPath === '/shop') {
      let title, description;
      const segMatch = (activeSegments || []).find(s => s.slug === gender);
      if (isRequestedGenderOff) {
        title = `Shop ${BRAND} - Active Collections`;
        description = `Browse active fashion collections at ${BRAND}.`;
      } else if (gender === 'women' && category) {
        const lbl = category.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        title       = `${lbl} for Women - ${BRAND} | Buy Online India`;
        description = `Buy ${lbl} for women online at ${BRAND}. Premium Indian & western wear. Free shipping on orders above ₹999.`;
      } else if (gender === 'women') {
        title       = `Women's Fashion Online - ${BRAND} | Kurtis, Suits, Western Wear`;
        description = `Shop women's fashion at ${BRAND}. Kurtis, Kurta Sets, Anarkali Suits, Salwar Suits, Dresses & Tops.`;
      } else if (gender === 'men' && category) {
        const lbl = category.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        title       = `${lbl} for Men - ${BRAND} | Buy Online India`;
        description = `Buy premium ${lbl} for men at ${BRAND}. Free shipping on orders above ₹999.`;
      } else if (gender === 'men') {
        title       = `Men's Fashion Online - ${BRAND} | Shirts, Polos, Jeans, Kurtas & Blazers`;
        description = `Shop men's fashion at ${BRAND}. Casual & Formal Shirts, Polos, Jeans, Chinos, Jackets & Kurta Sets.`;
      } else if (segMatch) {
        title       = `${segMatch.label} Collection - ${BRAND}`;
        description = segMatch.description || `Explore ${segMatch.label} fashion at ${BRAND}. Free shipping above ₹999.`;
      } else if (category) {
        const lbl = category.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        title       = `${lbl} - ${BRAND} | Premium Fashion India`;
        description = `Shop ${lbl} at ${BRAND} — premium fashion. Free shipping above ₹999.`;
      } else {
        title       = `Shop ${BRAND} - Premium Fashion Online India`;
        description = `Shop premium fashion at ${BRAND}. Discover signature collections. Free shipping above ₹999.`;
      }
      if (description.length > 155) description = description.slice(0, 152) + '...';
      const pageUrl = `${SITE_URL}/shop${search}`;
      applyFullSeo({ title, description, url: pageUrl, noindex: isRequestedGenderOff });

      if (isRequestedGenderOff) return;

      const q = new URLSearchParams({ limit: '24' });
      if (gender) q.set('gender', gender);
      if (category) q.set('category', category);
      if (params.get('search')) q.set('search', params.get('search'));
      if (params.get('featured')) q.set('featured', params.get('featured'));
      if (params.get('sort')) q.set('sort', params.get('sort'));

      api.get(`/products?${q.toString()}`).then(r => {
        const products = r.data?.products || [];
        if (!products.length) return;
        const imageObjects = buildImageObjects(products, 24);
        injectSchema('src-item-list', buildItemList(products, title, description, pageUrl, 24));
        injectSchema('src-homepage-images', {
          '@context':         'https://schema.org',
          '@type':            'CollectionPage',
          '@id':              `${pageUrl}#collection`,
          name:               title,
          url:                pageUrl,
          description,
          inLanguage:         'en-IN',
          primaryImageOfPage: imageObjects[0] || undefined,
          image:              imageObjects,
        });
      }).catch(() => {});
      return;
    }

    removeSchema('src-homepage-images');
    removeSchema('src-item-list');

    let pageSeo = SEO_CONFIG[cleanPath];
    if (!pageSeo && cleanPath.startsWith('/order-track/')) {
      pageSeo = { title: `Order Tracking - ${BRAND}`, description: `Live shipment & order status tracking on ${BRAND}.` };
    } else if (!pageSeo && (cleanPath.startsWith('/invoice/') || cleanPath.startsWith('/my-billing/invoice/'))) {
      pageSeo = { title: `Tax Invoice - ${BRAND}`, description: `Official digital invoice from ${BRAND}.` };
    } else if (!pageSeo && cleanPath.startsWith('/track-order/')) {
      pageSeo = { title: `Track Order - ${BRAND}`, description: `Track your ${BRAND} order status.` };
    } else if (!pageSeo) {
      pageSeo = {
        title:       `${BRAND} - Premium Fashion for Men & Women India`,
        description: `Shop premium fashion for men & women at ${BRAND} — Wear the Elegance.`,
      };
    }

    applyFullSeo({
      title:       pageSeo.title,
      description: pageSeo.description,
      url:         `${SITE_URL}${cleanPath === '/' ? '' : cleanPath}`,
      noindex:     isNoindex,
    });
  }, [location.pathname, location.search, menEnabled, womenEnabled, activeSegments]);

  return null;
}

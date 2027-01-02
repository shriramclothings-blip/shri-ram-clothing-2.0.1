// Shri Ram Clothings E-Commerce Platform - Backend API Server
// Updated: 2026-12-05 - Added Shipment & Logistics Portal Routes
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { initDB, pool } = require('./config/db');

// ── Monitor — load before everything so all events are captured ──────────────
const mon = require('./monitor');

// ── Keep the process alive — log unhandled errors instead of crashing ────────
process.on('uncaughtException', err => {
  console.error('⚠️  UncaughtException:', err.message);
  console.error('Stack:', err.stack);
  console.error('Full error:', err);
  mon.recordActivity({ type: 'crash', label: 'UncaughtException', detail: err.message, level: 'error' });
  // Don't exit - keep server running
});
process.on('unhandledRejection', (reason) => {
  const msg = reason?.message || String(reason);
  console.error('⚠️  UnhandledRejection:', msg);
  if (reason?.stack) console.error('Stack:', reason.stack);
  mon.recordActivity({ type: 'crash', label: 'UnhandledRejection', detail: msg, level: 'error' });
  // Don't exit - keep server running
});

const app = express();
const httpServer = http.createServer(app);

const normalizeOrigin = (o) => (o || '').trim().replace(/\/+$/, '');

// Support single or comma-separated FRONTEND_URL values
const envOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const tenantEnvOrigins = (process.env.TENANT_ALLOWED_ORIGINS || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowedOrigins = [
  ...envOrigins,
  ...tenantEnvOrigins,
  'https://www.shriramclothings.in',
  'https://shriramclothings.in',
  'https://seller.shriramclothings.in',
  'https://support.shriramclothings.in',
  'https://shipment.shriramclothings.in',
  'https://email.shriramclothings.in',
  'https://shivnoveltynx.com',
  'https://www.shivnoveltynx.com',
  'https://shivnoveltynx.in',
  'https://www.shivnoveltynx.in',
  'https://shri-ram-clothing-2-0-1.onrender.com',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://localhost:5177',
  'http://localhost:5180',
  'http://localhost:3000',
].map(normalizeOrigin);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // allow server-to-server / curl
    const o = normalizeOrigin(origin);
    if (allowedOrigins.includes(o)) return cb(null, true);
    if (/\.shriramclothings\.in$/.test(o)) return cb(null, true);
    if (/\.shivnoveltynx\.(com|in)$/.test(o)) return cb(null, true);
    if (/\.vercel\.app$/.test(o)) return cb(null, true);
    if (/\.onrender\.com$/.test(o)) return cb(null, true);
    if (process.env.NODE_ENV !== 'production') return cb(null, true);
    // Allow dynamically registered active tenant hosts from src_domains
    try {
      const { getRegisteredHosts } = require('./middleware/tenant');
      const host = new URL(o).hostname.toLowerCase();
      if (getRegisteredHosts().includes(host)) return cb(null, true);
    } catch {}
    return cb(new Error('CORS blocked: ' + origin));
  },
  credentials: true,
  methods: ['GET','POST','PUT','DELETE','PATCH','OPTIONS'],
  allowedHeaders: [
    'Content-Type','Authorization','X-Session-Id','x-session-id','X-Requested-With','Accept',
    'X-Tenant-Key','x-tenant-key','X-Tenant-Slug','x-tenant-slug','X-Business-Id','x-business-id',
    'X-Inf-Session','x-inf-session','X-Inf-Ref','x-inf-ref','Idempotency-Key','idempotency-key',
    'X-POS-Installation-Id','x-pos-installation-id','X-POS-Device-Code','x-pos-device-code',
    'X-POS-Device-Key','x-pos-device-key','X-POS-Download-Id',
    'X-Upload-Session','x-upload-session',
    'X-Gateway-Signature','x-gateway-signature','X-Gateway-Signature-V2','x-gateway-signature-v2',
    'X-Gateway-Event','x-gateway-event','X-Gateway-Delivery-Id','x-gateway-delivery-id',
    'X-Gateway-Timestamp','x-gateway-timestamp','X-Device-Id','x-device-id',
    'X-Observer-Signature','x-observer-signature','X-Timestamp','x-timestamp'
  ],
  exposedHeaders: ['Content-Disposition','X-POS-Download-Id'],
}));

const path = require('path');
const fs = require('fs');
const multer = require('multer');
app.use(express.json({
  limit: '1024mb',
  verify: (req, _res, buf) => {
    if (req.originalUrl && (req.originalUrl.startsWith('/api/youpi/webhook') || req.originalUrl.startsWith('/api/youpi/observers/'))) {
      req.rawBody = buf;
    }
  },
}));
app.use(express.urlencoded({ limit: '1024mb', extended: true }));

// Serve favicon and brand icons from backend/public
app.use(express.static(path.join(__dirname, 'public')));

// ── Shipment Portal Routes ───────────────────────────────────────────────────
const shipmentPortalRoutes = require('./routes/shipmentPortal');
app.use('/api/shipment-portal', shipmentPortalRoutes);
// ── WhatsApp Setup Page (public access) ──────────────────────────────────────
app.get('/whatsapp-setup.html', (req, res) => {
  const filePath = path.join(__dirname, 'public', 'whatsapp-setup.html');
  if (require('fs').existsSync(filePath)) {
    res.sendFile(filePath);
  } else {
    res.status(404).send('WhatsApp setup page not found. Please ensure backend/public/whatsapp-setup.html exists.');
  }
});

app.use('/uploads', express.static(path.join(__dirname, 'uploads')), async (req, res) => {
  // If local disk file was wiped by container redeployment, restore from PostgreSQL src_social_media_blobs
  const filename = path.basename(req.path);
  try {
    const blobRes = await pool.query(
      `SELECT mimetype, data FROM src_social_media_blobs WHERE filename = $1`,
      [filename]
    );
    if (blobRes.rows.length > 0) {
      const { mimetype, data } = blobRes.rows[0];
      // Restore file back to local uploads directory for fast disk caching
      const localFilePath = path.join(__dirname, 'uploads', filename);
      try { fs.writeFileSync(localFilePath, data); } catch {}

      res.setHeader('Content-Type', mimetype);
      res.setHeader('Accept-Ranges', 'bytes');
      return res.send(data);
    }
  } catch (dbErr) {
    console.warn('Media blob restoration warning:', dbErr.message);
  }

  // Graceful fallback for missing files
  if (req.path.match(/\.(mp4|webm|mov)$/i)) {
    return res.redirect('https://assets.mixkit.co/videos/preview/mixkit-fashion-model-in-a-photoshoot-40244-large.mp4');
  }
  return res.redirect('https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&auto=format&fit=crop');
});
const tenantMw = require('./middleware/tenant');
app.use(tenantMw.tenant);
app.use(tenantMw.enforceNoTenantSpoof);

const sysUploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(sysUploadsDir)) fs.mkdirSync(sysUploadsDir, { recursive: true });
const sysStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, sysUploadsDir),
  filename: (req, file, cb) => cb(null, `media_${Date.now()}_${Math.random().toString(36).slice(2, 9)}${path.extname(file.originalname)}`)
});
const sysUpload = multer({ storage: sysStorage, limits: { fileSize: 100 * 1024 * 1024 } });

app.post('/api/upload', sysUpload.any(), (req, res) => {
  const files = req.files || (req.file ? [req.file] : []);
  if (!files.length) return res.status(400).json({ message: 'No media file provided' });
  const host = req.get('host');
  const protocol = req.protocol;
  const uploaded = files.map(f => ({
    media_type: f.mimetype.startsWith('video/') ? 'video' : 'image',
    media_url: `${protocol}://${host}/uploads/${f.filename}`,
    filename: f.filename
  }));
  res.json({ message: 'Upload successful', files: uploaded, url: uploaded[0].media_url });
});

// ── HTTP request logger + monitor interceptor ──────────────────────────────
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms     = Date.now() - start;
    const status = res.statusCode;
    const ip     = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || '—';

    // Skip monitor & static asset noise from the event log
    const skipPaths = ['/api/monitor', '/api/health', '/uploads', '/sitemap', '/aditi-static', '/aditi-assets', '/aditi-api'];
    const skip = skipPaths.some(p => req.path.startsWith(p));

    if (!skip) {
      const ev = mon.recordRequest({
        method:    req.method,
        path:      req.path,
        status,
        ms,
        ip,
        userAgent: req.headers['user-agent'],
      });
      // Broadcast to monitor dashboard via Socket.IO
      const io = require('./realtime').get();
      if (io) io.to('__monitor__').emit('req', ev);
      if (status >= 400) {
        if (io) io.to('__monitor__').emit('err', ev);
      }
    }

    if (status >= 400) {
      const level = status >= 500 ? '❌ ERROR' : '⚠️  WARN';
      console.log(`${level} ${req.method} ${req.path} ${status} ${ms}ms`);
    }
  });
  next();
});

// ── Input sanitisation for all ERP write endpoints ──────────────────────────
const { sanitize } = require('./middleware/sanitize');
app.use('/api/erp', sanitize);

app.use('/api/tenant', require('./routes/tenant'));
app.use('/api/diagnostic', require('./routes/diagnostic'));  // Diagnostic endpoints
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/sizes', require('./routes/sizes'));
app.use('/api/recommendations', require('./routes/recommendations'));
app.use('/api/cart', require('./routes/cart'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/youpi', require('./routes/youpi'));
app.use('/api/staff-calls', require('./routes/staffCalls'));
app.use('/api/shipments', require('./routes/shipments'));
app.use('/api/shipping', require('./routes/shipping'));
app.use('/api/users', require('./routes/users'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/erp', require('./routes/erp'));
app.use('/api/erp/communications', require('./routes/communications'));
app.use('/api/erp/email', require('./routes/email'));
app.use('/api/erp/pos', require('./routes/pos'));
app.use('/api/erp/pos/integration', require('./routes/posIntegration'));
app.use('/api/pos/enterprise', require('./routes/posEnterprise'));
app.use('/api/pos-releases', require('./routes/posReleases'));
app.use('/api/pos', require('./routes/posDesktop'));
// Invoice system (includes both public and protected routes)
app.use('/api/invoices', require('./routes/invoiceRoutes'));
app.use('/api/erp/inventory', require('./routes/inventory'));
app.use('/api/erp/customers', require('./routes/customers'));
app.use('/api/erp/brands', require('./routes/brands'));
app.use('/api/erp/suppliers', require('./routes/suppliers'));
app.use('/api/erp/purchases', require('./routes/purchases'));
app.use('/api/erp/returns', require('./routes/returns'));
app.use('/api/erp/reports', require('./routes/reports'));
app.use('/api/erp/employees', require('./routes/employees'));
app.use('/api/erp/attendance', require('./routes/attendance'));
app.use('/api/erp/expenses', require('./routes/expenses'));

// ── UTM tracking — public redirect ───────────────────────────────────────────
const utmCtrl = require('./controllers/utmController');
app.get('/t/:slug', utmCtrl.trackRedirect);

// ── Influencer Management System ──────────────────────────────────────────────
const infCtrl = require('./controllers/influencerController');
app.get('/inf/r/:refCode', infCtrl.trackRedirect);  // Influencer redirect shortlink
app.use('/api/influencer', require('./routes/influencer'));
app.use('/api/erp/roles', require('./routes/roles'));
app.use('/api/erp/sales', require('./routes/salesOrders'));
app.use('/api/erp/payroll', require('./routes/payroll'));
app.use('/api/homepage', require('./routes/homepage'));
app.use('/api/contact', require('./routes/contact'));
app.use('/api/chatbot', require('./routes/chatbot'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/newsletter',    require('./routes/newsletter'));
app.use('/api/seller',        require('./routes/seller'));
app.use('/api/admin/sellers', require('./routes/adminSeller'));
app.use('/api/social',        require('./routes/social'));
app.use('/api/social',        require('./routes/socialMessaging')); // Messaging, notifications, settings
app.use('/api/admin/social',  require('./routes/adminSocial'));

// ── Support Portal API ────────────────────────────────────────────────────
app.use('/api/support', require('./routes/support'));

// ── Email Portal API ──────────────────────────────────────────────────────────
app.use('/api/email', require('./routes/emailPortal'));

// ── WhatsApp Integration API ──────────────────────────────────────────────────
app.use('/api/whatsapp', require('./routes/whatsapp'));

// ── Mobile Admin & Staff App API ──────────────────────────────────────────────
app.use('/api/mobile', require('./routes/mobileApp'));
app.use('/api/snnx-app', require('./routes/snnxBusinessApp'));

// ── Centralized Employee Identity & ID Card System API (Website, Web POS & Android)
app.use('/api/v1/employees', require('./routes/v1Employees'));
app.use('/api/v1/id-cards',  require('./routes/idCards'));

// ── Centralized Employee Privilege Program (Flat 20% Employee Discount)
app.use('/api/v1/employee-benefits',       require('./routes/employeeBenefits'));
app.use('/api/v1/admin/employee-benefits', require('./routes/adminEmployeeBenefits'));

// ── Public Order Tracking (no auth — token-based) ────────────────────────────
const { getPublicTracking } = require('./controllers/orderTrackingController');
app.get('/api/track/:token', getPublicTracking);

// ── Real-time Monitor API + Dashboard ────────────────────────────────────────
app.use('/api/monitor', require('./routes/monitor'));
app.get('/monitor', (_, res) => res.sendFile(path.join(__dirname, 'public', 'monitor.html')));

// ── Database Status & Health API ──────────────────────────────────────────────
app.use('/api/database', require('./routes/databaseStatus'));

// ── AI Chatbot Monitor API ───────────────────────────────────────────────────
app.use('/api/chatbot-monitor', require('./routes/chatbotMonitor'));

// ── ADITI 5.0 AI Assistant (Native Node.js Engine — NO Pet Section) ──────────
const { router: aditiRouter, serveAditiHtml } = require('./routes/aditi');
const aditiAssetsDir = path.join(__dirname, 'ADITI AI2.0', 'companion', 'assets');
const aditiStaticDir = path.join(__dirname, 'ADITI AI2.0', 'static');
app.get('/aditi', serveAditiHtml);
app.use('/aditi-api', aditiRouter);
app.use('/aditi-static', express.static(aditiStaticDir, { maxAge: '1d' }));
app.use('/aditi-assets', express.static(aditiAssetsDir, { maxAge: '7d', immutable: true }));

// ── Fulfillment, COD, Payment-Plan & Order Management ────────────────────────
app.use('/api/fulfillment', require('./routes/fulfillment'));
// ── Multi-Tenant Order Documentation, Invoice & Fulfilment Centre ────────────
app.use('/api/order-docs', require('./routes/orderDocs'));

// ── Private File Collection & Customer Document Transfer (strictly isolated) ──
const privateFileRoutes = require('./routes/privateFiles');
app.use('/api/admin/private-files', privateFileRoutes.adminRouter);
app.use('/api/public-upload',       privateFileRoutes.publicRouter);
app.use('/api/private-files',       privateFileRoutes.streamRouter);

// ════════════════════════════════════════════════════════════════════════════
//  SEO: SITEMAP INDEX + PRODUCT / STATIC SITEMAPS  (v3 — with image tags)
// ════════════════════════════════════════════════════════════════════════════
const SITEMAP_CACHE_TTL_MS = 6 * 60 * 60 * 1000;  // refresh every 6 hours
// Always start with empty cache — ensures no stale localhost XML survives a restart
let _sitemapMainCache   = null;
let _sitemapImagesCache = null;
let _sitemapIndexCache  = null;

const { getPublicSiteUrl, getPublicBackendUrl } = require('./utils/publicUrls');

// ── LOCKED production URLs — localhost NEVER appears in sitemaps or OG tags ───
const PRODUCTION_SITE_URL    = 'https://shriramclothings.in';
const PRODUCTION_SELLER_URL  = 'https://seller.shriramclothings.in';
const PRODUCTION_BACKEND_URL = 'https://shri-ram-clothing-2-0-1.onrender.com';

const isProd      = process.env.NODE_ENV === 'production';
const SITE_URL    = getPublicSiteUrl() || PRODUCTION_SITE_URL;
const SELLER_URL  = (process.env.SELLER_PORTAL_URL || PRODUCTION_SELLER_URL).replace(/\/$/, '');
const API_BACKEND = getPublicBackendUrl() || PRODUCTION_BACKEND_URL;

const toOgImageUrl = (raw = '') => {
  let clean = String(raw || '').trim();
  if (!clean) return `${SITE_URL}/og-image.jpg`;
  if (clean.startsWith('//')) clean = `https:${clean}`;
  else if (clean.startsWith('/')) clean = `${API_BACKEND}${clean}`;
  else if (!/^https?:\/\//i.test(clean)) clean = `${API_BACKEND}/${clean}`;
  const https = toHttpsUrl(clean);
  if (!https) return `${SITE_URL}/og-image.jpg`;
  if (https.includes('res.cloudinary.com') && https.includes('/upload/')) {
    if (https.includes('/upload/f_jpg')) return https;
    return https.replace('/upload/', '/upload/f_jpg,q_85,w_1080,h_1080,c_pad,b_rgb:ffffff/');
  }
  return https;
};

const escapeXml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const toHttpsUrl = (url = '') => String(url || '').replace(/^http:\/\//i, 'https://');

const toLastMod = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
};

const today = () => new Date().toISOString().split('T')[0];

const getStaticStoreRoutes = (t, catSettings = { men_enabled: true, women_enabled: false, segments: [] }) => {
  const menOn = catSettings.men_enabled !== false;
  const womenOn = catSettings.women_enabled !== false;
  const routes = [
    { path: '/',                              changefreq: 'daily',   priority: 1.0,  lastmod: t, images: [{ url: `${SITE_URL}/og-image.jpg`, title: 'Shri Ram Clothings - Official Brand Card', caption: 'Shri Ram Clothings flagship fashion store in India' }, { url: `${SITE_URL}/logo-light.png`, title: 'Shri Ram Clothings Official Logo', caption: 'Official Shri Ram Clothings emblem' }] },
    { path: '/shop',                          changefreq: 'daily',   priority: 0.9,  lastmod: t },
    ...(womenOn ? [{ path: '/shop?gender=women', changefreq: 'daily', priority: 0.85, lastmod: t }] : []),
    ...(menOn   ? [{ path: '/shop?gender=men',   changefreq: 'daily', priority: 0.85, lastmod: t }] : []),
    ...(catSettings.segments || []).filter(s => !s.is_core && s.enabled).map(s => ({
      path: `/shop?gender=${s.slug}`, changefreq: 'daily', priority: 0.8, lastmod: t,
    })),
    { path: '/shop?featured=true',            changefreq: 'daily',   priority: 0.85, lastmod: t },
    { path: '/shop?sort=popular',             changefreq: 'daily',   priority: 0.85, lastmod: t },
    ...(womenOn ? [
      { path: '/shop?category=kurtis',         changefreq: 'weekly', priority: 0.8 },
      { path: '/shop?category=anarkali-suits', changefreq: 'weekly', priority: 0.8 },
      { path: '/shop?category=salwar-suits',   changefreq: 'weekly', priority: 0.8 },
    ] : []),
    ...(menOn ? [
      { path: '/shop?category=t-shirts',       changefreq: 'weekly', priority: 0.8 },
      { path: '/shop?category=shirts',         changefreq: 'weekly', priority: 0.8 },
      { path: '/shop?category=jeans',          changefreq: 'weekly', priority: 0.75 },
      { path: '/shop?category=jackets',        changefreq: 'weekly', priority: 0.75 },
      { path: '/shop?category=ethnic-wear',    changefreq: 'weekly', priority: 0.75 },
    ] : []),
    { path: '/contact',                       changefreq: 'monthly', priority: 0.6 },
    { path: '/track-query',                   changefreq: 'monthly', priority: 0.5 },
    { path: '/my-billing',                    changefreq: 'monthly', priority: 0.5 },
    { path: '/my-billing/scan',               changefreq: 'monthly', priority: 0.45 },
    { path: '/my-billing/help',               changefreq: 'monthly', priority: 0.45 },
    { path: '/login',                         changefreq: 'monthly', priority: 0.45 },
    { path: '/register',                      changefreq: 'monthly', priority: 0.45 },
    { path: '/forgot-password',               changefreq: 'monthly', priority: 0.35 },
    { path: '/reset-password',                changefreq: 'monthly', priority: 0.35 },
    { path: '/recover-account',               changefreq: 'monthly', priority: 0.35 },
    { path: '/privacy',                       changefreq: 'yearly',  priority: 0.3 },
    { path: '/terms',                         changefreq: 'yearly',  priority: 0.3 },
    { path: '/refund',                        changefreq: 'yearly',  priority: 0.3 },
    { path: '/return-policy',                 changefreq: 'yearly',  priority: 0.3 },
    { path: '/shipping',                      changefreq: 'yearly',  priority: 0.3 },
    { path: '/cancellation',                  changefreq: 'yearly',  priority: 0.3 },
    { path: '/cookies',                       changefreq: 'yearly',  priority: 0.3 },
    { path: '/disclaimer',                    changefreq: 'yearly',  priority: 0.3 },
    { path: '/legal',                         changefreq: 'yearly',  priority: 0.3 },
  ];
  return routes;
};

const makeSitemapUrlEntry = ({ loc, lastmod, changefreq, priority, images }) => {
  const parts = ['  <url>', `    <loc>${escapeXml(loc)}</loc>`];
  if (lastmod) parts.push(`    <lastmod>${lastmod}</lastmod>`);
  if (changefreq) parts.push(`    <changefreq>${changefreq}</changefreq>`);
  if (priority != null) parts.push(`    <priority>${priority}</priority>`);
  if (images && images.length) {
    for (const img of images) {
      if (!img?.url) continue;
      parts.push('    <image:image>');
      parts.push(`      <image:loc>${escapeXml(toHttpsUrl(img.url))}</image:loc>`);
      if (img.title) parts.push(`      <image:title>${escapeXml(img.title)}</image:title>`);
      if (img.caption) parts.push(`      <image:caption>${escapeXml(img.caption)}</image:caption>`);
      parts.push('    </image:image>');
    }
  }
  parts.push('  </url>');
  return parts.join('\n');
};

async function fetchProductsForSitemap() {
  const { pool } = require('./config/db');
  const { getResolvedCategorySettings } = require('./controllers/homepageController');
  const cs = await getResolvedCategorySettings(null);
  const disabled = new Set();
  if (!cs.men_enabled) disabled.add('men');
  if (!cs.women_enabled) disabled.add('women');
  for (const seg of cs.segments || []) {
    if (seg && seg.enabled === false && seg.slug) disabled.add(String(seg.slug).toLowerCase());
  }
  const disabledArr = [...disabled];

  const productsRes = await pool.query(`
    SELECT
      p.id, p.title, p.description, p.gender, p.updated_at, p.created_at,
      c.name AS category_name,
      COALESCE(
        json_agg(
          json_build_object('url', pi.image_url, 'primary', pi.is_primary)
          ORDER BY pi.is_primary DESC, pi.sort_order ASC
        ) FILTER (WHERE pi.image_url IS NOT NULL),
        '[]'
      ) AS images
    FROM src_products p
    LEFT JOIN src_categories c ON c.id = p.category_id
    LEFT JOIN src_product_images pi ON pi.product_id = p.id
    WHERE p.status = 'approved' AND p.deleted_at IS NULL AND p.business_id = 1
      AND ($1::text[] = '{}'::text[] OR (p.gender IS NULL OR LOWER(p.gender) != ALL($1)))
    GROUP BY p.id, p.title, p.description, p.gender, p.updated_at, p.created_at, c.name
    ORDER BY COALESCE(p.updated_at, p.created_at) DESC
  `, [disabledArr]);
  return productsRes.rows.map(p => {
    const genderLabel = p.gender === 'women' ? "Women's" : p.gender === 'men' ? "Men's" : 'Unisex';
    const imgObjects = (p.images || []).slice(0, 10).map((img, idx) => ({
      url: toHttpsUrl(img.url),
      title: `${p.title} - ${genderLabel} ${p.category_name || 'Fashion'} | Shri Ram Clothings${idx > 0 ? ` (View ${idx + 1})` : ''}`,
      caption: `${p.title} by Shri Ram Clothings (${genderLabel} ${p.category_name || 'Apparel'})${p.description ? ' - ' + p.description.slice(0, 90).replace(/\s+/g, ' ') : ''}`,
    }));
    return {
      loc: `${SITE_URL}/product/${p.id}`,
      lastmod: toLastMod(p.updated_at || p.created_at),
      changefreq: 'weekly',
      priority: 0.8,
      images: imgObjects,
    };
  });
}

  const isSnnxSitemapReq = (req) => {
    const t = String(req.query?.tenant || '').trim().toLowerCase();
    const h = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    return t === 'shiv_novelty_nx' || t === 'shiv-novelty-nx' || h.includes('shivnoveltynx') || req.tenant?.tenant_key === 'shiv_novelty_nx';
  };

  const SNNX_SITE_URL = 'https://www.shivnoveltynx.in';
  let _snnxSitemapMainCache   = null;
  let _snnxSitemapImagesCache = null;
  let _snnxSitemapIndexCache  = null;
  const SNNX_SITEMAP_TTL_MS   = 60 * 60 * 1000; // 1 hour cache so new products index fast

  const getSnnxStaticRoutes = (t) => [
    { path: '/',                                    changefreq: 'daily',   priority: 1.0,  lastmod: t, images: [
      { url: `${SNNX_SITE_URL}/og-image.jpg`,   title: 'Shiv Novelty NX - Shop Smart. Live Better.', caption: 'Beauty, Jewellery, Hair Accessories, Daily Essentials & More in India' },
      { url: `${SNNX_SITE_URL}/logo-dark.png`,  title: 'Shiv Novelty NX Official Logo', caption: 'Official emblem of Shiv Novelty NX' },
    ] },
    { path: '/shop',                                changefreq: 'daily',   priority: 0.95, lastmod: t },
    { path: '/shop?featured=true',                  changefreq: 'daily',   priority: 0.85, lastmod: t },
    { path: '/shop?sort=popular',                   changefreq: 'daily',   priority: 0.85, lastmod: t },
    { path: '/shop?category=beauty-personal-care',  changefreq: 'weekly',  priority: 0.85, lastmod: t },
    { path: '/shop?category=jewellery-imitation',   changefreq: 'weekly',  priority: 0.85, lastmod: t },
    { path: '/shop?category=hair-accessories',      changefreq: 'weekly',  priority: 0.85, lastmod: t },
    { path: '/shop?category=daily-essentials',      changefreq: 'weekly',  priority: 0.8,  lastmod: t },
    { path: '/shop?category=general-accessories',   changefreq: 'weekly',  priority: 0.8,  lastmod: t },
    { path: '/shop?category=electronics-gadgets',   changefreq: 'weekly',  priority: 0.8,  lastmod: t },
    { path: '/shop?category=general-purpose-tools', changefreq: 'weekly',  priority: 0.75, lastmod: t },
    { path: '/shop?category=trending-featured',     changefreq: 'weekly',  priority: 0.8,  lastmod: t },
    { path: '/contact',       changefreq: 'monthly', priority: 0.6 },
    { path: '/track-order',   changefreq: 'monthly', priority: 0.6 },
    { path: '/track-query',   changefreq: 'monthly', priority: 0.5 },
    { path: '/my-billing',    changefreq: 'monthly', priority: 0.5 },
    { path: '/privacy',       changefreq: 'yearly',  priority: 0.3 },
    { path: '/terms',         changefreq: 'yearly',  priority: 0.3 },
    { path: '/refund',        changefreq: 'yearly',  priority: 0.3 },
    { path: '/return-policy', changefreq: 'yearly',  priority: 0.3 },
    { path: '/shipping',      changefreq: 'yearly',  priority: 0.3 },
    { path: '/cancellation',  changefreq: 'yearly',  priority: 0.3 },
    { path: '/cookies',       changefreq: 'yearly',  priority: 0.3 },
    { path: '/disclaimer',    changefreq: 'yearly',  priority: 0.3 },
    { path: '/legal',         changefreq: 'yearly',  priority: 0.3 },
  ];

  async function fetchSnnxProductsAndCatsForSitemap() {
    const { pool } = require('./config/db');
    const bRes = await pool.query(
      `SELECT id FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx' OR slug = 'shiv-novelty-nx' LIMIT 1`
    );
    const snnxBizId = bRes.rows[0]?.id || 179;

    const [catRes, prodRes] = await Promise.all([
      pool.query(
        `SELECT slug, name FROM src_categories WHERE business_id = $1 AND slug IS NOT NULL AND slug <> '' ORDER BY name ASC`,
        [snnxBizId]
      ).catch(() => ({ rows: [] })),
      pool.query(`
        SELECT
          p.id, p.product_code, p.title, p.description, p.updated_at, p.created_at,
          c.name AS category_name,
          COALESCE(
            json_agg(
              json_build_object('url', pi.image_url, 'primary', pi.is_primary)
              ORDER BY pi.is_primary DESC, pi.sort_order ASC
            ) FILTER (WHERE pi.image_url IS NOT NULL),
            '[]'
          ) AS images
        FROM src_products p
        LEFT JOIN src_categories c ON c.id = p.category_id
        LEFT JOIN src_product_images pi ON pi.product_id = p.id
        WHERE p.status = 'approved' AND p.deleted_at IS NULL AND p.business_id = $1
        GROUP BY p.id, p.product_code, p.title, p.description, p.updated_at, p.created_at, c.name
        ORDER BY COALESCE(p.updated_at, p.created_at) DESC
      `, [snnxBizId]),
    ]);

    const t = today();
    const categoryEntries = catRes.rows.map((c) => ({
      loc: `${SNNX_SITE_URL}/shop?category=${encodeURIComponent(c.slug)}`,
      lastmod: t,
      changefreq: 'weekly',
      priority: 0.8,
      images: [],
    }));

    const productEntries = prodRes.rows.map((p) => {
      const catLabel = p.category_name || 'Lifestyle & Retail';
      const imgObjects = (p.images || []).slice(0, 10).map((img, idx) => ({
        url: toHttpsUrl(img.url),
        title: `${p.title} - ${catLabel} | Shiv Novelty NX${idx > 0 ? ` (Photo ${idx + 1})` : ''}`,
        caption: `${p.title} by Shiv Novelty NX (${catLabel})${p.description ? ' - ' + p.description.slice(0, 90).replace(/\s+/g, ' ') : ''}`,
      }));
      return {
        loc: `${SNNX_SITE_URL}/product/${p.id}`,
        lastmod: toLastMod(p.updated_at || p.created_at),
        changefreq: 'weekly',
        priority: 0.85,
        images: imgObjects,
      };
    });

    return { categoryEntries, productEntries };
  }

  const serveSnnxIndex = (req, res) => {
    if (_snnxSitemapIndexCache && (Date.now() - _snnxSitemapIndexCache.builtAt) < SNNX_SITEMAP_TTL_MS) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(_snnxSitemapIndexCache.xml);
    }
    const t = today();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${SNNX_SITE_URL}/sitemap.xml</loc>
    <lastmod>${t}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${SNNX_SITE_URL}/sitemap-images.xml</loc>
    <lastmod>${t}</lastmod>
  </sitemap>
</sitemapindex>\n`;
    _snnxSitemapIndexCache = { xml, builtAt: Date.now() };
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(xml);
  };

  const serveSnnxMain = async (req, res) => {
    if (_snnxSitemapMainCache && (Date.now() - _snnxSitemapMainCache.builtAt) < SNNX_SITEMAP_TTL_MS) {
      res.setHeader('X-Sitemap', 'snnx-cached');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=600');
      return res.status(200).send(_snnxSitemapMainCache.xml);
    }
    const t = today();
    const staticRoutes = getSnnxStaticRoutes(t);
    const seenLocs = new Set();
    try {
      const { categoryEntries, productEntries } = await fetchSnnxProductsAndCatsForSitemap();
      const staticEntries = staticRoutes.map((r) => ({
        loc: `${SNNX_SITE_URL}${r.path}`,
        lastmod: r.lastmod,
        changefreq: r.changefreq,
        priority: r.priority,
        images: r.images || [],
      }));
      const merged = [...staticEntries, ...categoryEntries, ...productEntries].filter((e) => {
        if (seenLocs.has(e.loc)) return false;
        seenLocs.add(e.loc);
        return true;
      });
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
        `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
        merged.map(makeSitemapUrlEntry).join('\n') +
        `\n</urlset>\n`;
      _snnxSitemapMainCache = { xml, builtAt: Date.now() };
      res.setHeader('X-Sitemap', 'snnx-fresh');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=600');
      return res.status(200).send(xml);
    } catch (err) {
      console.error('[sitemap-snnx] error:', err.message);
      const fallback =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
        `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
        staticRoutes.map((r) => makeSitemapUrlEntry({ loc: `${SNNX_SITE_URL}${r.path}`, lastmod: r.lastmod, changefreq: r.changefreq, priority: r.priority, images: r.images })).join('\n') +
        `\n</urlset>\n`;
      res.setHeader('X-Sitemap', 'snnx-fallback');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(fallback);
    }
  };

  const serveSnnxImages = async (req, res) => {
    if (_snnxSitemapImagesCache && (Date.now() - _snnxSitemapImagesCache.builtAt) < SNNX_SITEMAP_TTL_MS) {
      res.setHeader('X-Sitemap', 'snnx-images-cached');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=600');
      return res.status(200).send(_snnxSitemapImagesCache.xml);
    }
    try {
      const { productEntries } = await fetchSnnxProductsAndCatsForSitemap();
      const withImages = productEntries.filter((p) => p.images && p.images.length > 0);
      const homeEntry = {
        loc: `${SNNX_SITE_URL}/`,
        images: [
          { url: `${SNNX_SITE_URL}/og-image.jpg`,  title: 'Shiv Novelty NX - Shop Smart. Live Better.', caption: 'Multi-category retail store for Beauty, Jewellery, Hair Accessories & Essentials' },
          { url: `${SNNX_SITE_URL}/logo-dark.png`, title: 'Shiv Novelty NX Official Logo', caption: 'Official brand logo' },
          { url: `${SNNX_SITE_URL}/logo-light.png`, title: 'Shiv Novelty NX Ivory Logo', caption: 'Official brand emblem' },
        ],
      };
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
        `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
        [homeEntry, ...withImages].map((e) => makeSitemapUrlEntry({ loc: e.loc, images: e.images })).join('\n') +
        `\n</urlset>\n`;
      _snnxSitemapImagesCache = { xml, builtAt: Date.now() };
      res.setHeader('X-Sitemap', 'snnx-images-fresh');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=600');
      return res.status(200).send(xml);
    } catch (err) {
      console.error('[sitemap-snnx-images] error:', err.message);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n`);
    }
  };

  app.get('/sitemap-snnx.xml', serveSnnxMain);
  app.get('/sitemap-snnx-images.xml', serveSnnxImages);
  app.get('/sitemap-snnx-index.xml', serveSnnxIndex);
  app.get('/sitemap-snnx-refresh', (req, res) => {
    const secret = process.env.SITEMAP_REFRESH_SECRET || 'shriram-sitemap-refresh';
    if (req.query.secret !== secret) return res.status(403).json({ error: 'Forbidden' });
    _snnxSitemapMainCache = null;
    _snnxSitemapImagesCache = null;
    _snnxSitemapIndexCache = null;
    res.json({ ok: true, message: 'Shiv Novelty NX sitemap cache cleared.' });
  });

app.locals.clearSitemapCache = () => {
  _sitemapMainCache       = null;
  _sitemapImagesCache     = null;
  _sitemapIndexCache      = null;
  _snnxSitemapMainCache   = null;
  _snnxSitemapImagesCache = null;
  _snnxSitemapIndexCache  = null;
};

// ── Sitemap cache flush (admin use: GET /sitemap-refresh?secret=YOUR_SECRET) ─
app.get('/sitemap-refresh', (req, res) => {
  const secret = process.env.SITEMAP_REFRESH_SECRET || 'shriram-sitemap-refresh';
  if (req.query.secret !== secret) return res.status(403).json({ error: 'Forbidden' });
  app.locals.clearSitemapCache();
  console.log('[sitemap] Cache manually flushed');
  res.json({ ok: true, message: 'Sitemap cache cleared. Next request will regenerate from DB.' });
});

// ── sitemap_index.xml ─────────────────────────────────────────────────────
app.get('/sitemap_index.xml', (req, res) => {
  if (isSnnxSitemapReq(req)) return serveSnnxIndex(req, res);
  if (_sitemapIndexCache && (Date.now() - _sitemapIndexCache.builtAt) < SITEMAP_CACHE_TTL_MS) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=21600');
    return res.status(200).send(_sitemapIndexCache.xml);
  }
  const t = today();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${SITE_URL}/sitemap.xml</loc>
    <lastmod>${t}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${SITE_URL}/sitemap-images.xml</loc>
    <lastmod>${t}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${API_BACKEND}/sitemap-seller.xml</loc>
    <lastmod>${t}</lastmod>
  </sitemap>
</sitemapindex>`;
  _sitemapIndexCache = { xml, builtAt: Date.now() };
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=21600');
  return res.status(200).send(xml);
});

// ── sitemap.xml — main store (static pages + all products WITH images) ───
app.get('/sitemap.xml', async (req, res) => {
  if (isSnnxSitemapReq(req)) return serveSnnxMain(req, res);
  if (_sitemapMainCache && (Date.now() - _sitemapMainCache.builtAt) < SITEMAP_CACHE_TTL_MS) {
    res.setHeader('X-Sitemap', 'v4-cached');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=21600, stale-while-revalidate=3600');
    return res.status(200).send(_sitemapMainCache.xml);
  }

  const t = today();
  let staticRoutes = getStaticStoreRoutes(t);

  try {
    const { getResolvedCategorySettings } = require('./controllers/homepageController');
    const [cs, productEntries] = await Promise.all([
      getResolvedCategorySettings(null),
      fetchProductsForSitemap(),
    ]);
    staticRoutes = getStaticStoreRoutes(t, cs);
    const staticEntries = staticRoutes.map(r => ({
      loc: `${SITE_URL}${r.path}`,
      lastmod: r.lastmod,
      changefreq: r.changefreq,
      priority: r.priority,
      images: r.images || [],
    }));

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
      `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      [...staticEntries, ...productEntries].map(makeSitemapUrlEntry).join('\n') +
      `\n</urlset>\n`;

    _sitemapMainCache = { xml, builtAt: Date.now() };
    res.setHeader('X-Sitemap', 'v4-fresh');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=21600, stale-while-revalidate=3600');
    return res.status(200).send(xml);
  } catch (err) {
    console.error('[sitemap] error:', err.message);
    const fallback =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
      `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      staticRoutes.map(r => makeSitemapUrlEntry({ loc: `${SITE_URL}${r.path}`, lastmod: r.lastmod, changefreq: r.changefreq, priority: r.priority, images: r.images })).join('\n') +
      `\n</urlset>\n`;
    res.setHeader('X-Sitemap', 'v4-fallback');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(fallback);
  }
});

// ── sitemap-images.xml — dedicated Google Images sitemap for all products ──
app.get('/sitemap-images.xml', async (req, res) => {
  if (isSnnxSitemapReq(req)) return serveSnnxImages(req, res);
  if (_sitemapImagesCache && (Date.now() - _sitemapImagesCache.builtAt) < SITEMAP_CACHE_TTL_MS) {
    res.setHeader('X-Sitemap', 'v4-images-cached');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=21600, stale-while-revalidate=3600');
    return res.status(200).send(_sitemapImagesCache.xml);
  }

  try {
    const productEntries = (await fetchProductsForSitemap()).filter(p => p.images && p.images.length > 0);
    const homeEntry = {
      loc: `${SITE_URL}/`,
      images: [
        { url: `${SITE_URL}/og-image.jpg`, title: 'Shri Ram Clothings - Premium Fashion Store', caption: 'Shri Ram Clothings India showcase' },
        { url: `${SITE_URL}/logo-light.png`, title: 'Shri Ram Clothings Official Logo', caption: 'Official Shri Ram Clothings emblem' },
        { url: `${SITE_URL}/logo.png`, title: 'Shri Ram Clothings Badge Logo', caption: 'Shri Ram Clothings brand emblem' },
      ],
    };

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
      `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      [homeEntry, ...productEntries].map(e => makeSitemapUrlEntry({ loc: e.loc, images: e.images })).join('\n') +
      `\n</urlset>\n`;

    _sitemapImagesCache = { xml, builtAt: Date.now() };
    res.setHeader('X-Sitemap', 'v4-images-fresh');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=21600, stale-while-revalidate=3600');
    return res.status(200).send(xml);
  } catch (err) {
    console.error('[sitemap-images] error:', err.message);
    const fallback =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
      `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      makeSitemapUrlEntry({
        loc: `${SITE_URL}/`,
        images: [
          { url: `${SITE_URL}/og-image.jpg`, title: 'Shri Ram Clothings - Premium Fashion Store', caption: 'Shri Ram Clothings showcase' },
          { url: `${SITE_URL}/logo.png`, title: 'Shri Ram Clothings Official Logo', caption: 'Shri Ram Clothings emblem' },
        ],
      }) +
      `\n</urlset>\n`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(fallback);
  }
});

// ── sitemap-seller.xml — seller portal pages ────────────────────────────
app.get('/sitemap-seller.xml', (req, res) => {
  const t = today();
  const sellerStaticRoutes = [
    { path: '/',            changefreq: 'monthly', priority: 0.7 },
    { path: '/login',       changefreq: 'monthly', priority: 0.5 },
    { path: '/register',    changefreq: 'monthly', priority: 0.6 },
    { path: '/dashboard',   changefreq: 'weekly',  priority: 0.8 },
    { path: '/products',    changefreq: 'weekly',  priority: 0.7 },
    { path: '/orders',      changefreq: 'daily',   priority: 0.7 },
    { path: '/kyc',         changefreq: 'monthly', priority: 0.5 },
    { path: '/payouts',     changefreq: 'weekly',  priority: 0.5 },
    { path: '/help',        changefreq: 'monthly', priority: 0.4 },
  ];
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    sellerStaticRoutes.map(r =>
      `  <url>\n    <loc>${escapeXml(SELLER_URL + r.path)}</loc>\n    <lastmod>${t}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
    ).join('\n') +
    `\n</urlset>\n`;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.status(200).send(xml);
});

// ── robots.txt — Backend API robots.txt ──────────────────────────────────
app.get('/robots.txt', (req, res) => {
  const robotsTxt = `# Shri Ram Clothings Backend API
# https://shri-ram-clothing-2-0-1.onrender.com

User-agent: *
Allow: /sitemap.xml
Allow: /sitemap_index.xml
Allow: /sitemap-images.xml
Allow: /sitemap-seller.xml
Allow: /og/
Allow: /api/products
Disallow: /api/admin/
Disallow: /api/public-upload/
Disallow: /api/private-files/
Disallow: /api/auth/
Disallow: /api/users/
Disallow: /api/orders/
Disallow: /api/seller/

# Sitemaps - Accessible from anywhere
Sitemap: https://shri-ram-clothing-2-0-1.onrender.com/sitemap_index.xml
Sitemap: https://shri-ram-clothing-2-0-1.onrender.com/sitemap.xml
Sitemap: https://shri-ram-clothing-2-0-1.onrender.com/sitemap-images.xml
Sitemap: https://shri-ram-clothing-2-0-1.onrender.com/sitemap-seller.xml

# Main Website
# https://www.shriramclothings.in
`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.status(200).send(robotsTxt);
});

// ── OG / Social preview endpoint: /og/product/:id & /p/:id ───────────────
// Returns rich semantic Open Graph + Twitter Card HTML with the product's
// actual photo so WhatsApp, Telegram, Facebook, Instagram, X & Google attach
// the product photo instead of the website logo.
app.get(['/og/product/:id', '/p/:id', '/api/og/product/:id'], async (req, res) => {
  try {
    const { pool } = require('./config/db');
    const rawParam = String(req.params.id || '').trim();
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(rawParam)) {
      return res.status(400).send('Invalid product identifier');
    }

    const qTenant = String(req.query.tenant || '').trim().toLowerCase();
    const isSnnx = qTenant === 'shiv_novelty_nx' || qTenant === 'shiv-novelty-nx' || req.tenant?.tenant_key === 'shiv_novelty_nx';
    let ogBizId = isSnnx ? null : 1;
    if (isSnnx) {
      if (req.tenant?.tenant_key === 'shiv_novelty_nx' && req.tenant?.business_id) {
        ogBizId = req.tenant.business_id;
      } else {
        const bRes = await pool.query(
          `SELECT id FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx' OR slug = 'shiv-novelty-nx' LIMIT 1`
        );
        ogBizId = bRes.rows[0]?.id || 179;
      }
    }
    const ogBrandName = isSnnx ? 'Shiv Novelty NX' : 'Shri Ram Clothings';
    const ogSiteUrl = isSnnx ? 'https://www.shivnoveltynx.in' : SITE_URL;
    const ogDefaultCat = isSnnx ? 'Lifestyle & Retail' : 'Menswear';

    const r = await pool.query(`
      SELECT
        p.id, p.product_code, p.title, p.description, p.price, p.discount_percent, p.gender,
        p.primary_colour, p.fabric,
        c.name AS category_name,
        (SELECT image_url FROM src_product_images
         WHERE product_id = p.id AND is_primary = TRUE LIMIT 1) AS primary_image,
        (SELECT image_url FROM src_product_images
         WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS first_image,
        COALESCE(
          (SELECT json_agg(image_url ORDER BY is_primary DESC, sort_order ASC)
           FROM src_product_images WHERE product_id = p.id),
          '[]'
        ) AS all_images,
        (SELECT STRING_AGG(size, ', ' ORDER BY sort_order ASC, id ASC)
         FROM src_product_variants WHERE product_id = p.id AND COALESCE(is_available, TRUE) = TRUE AND COALESCE(stock, 0) > 0) AS available_sizes,
        (SELECT COALESCE(SUM(stock), 0) FROM src_product_variants WHERE product_id = p.id) AS total_stock,
        (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews WHERE product_id=p.id AND is_hidden=FALSE) as avg_rating,
        (SELECT COUNT(*) FROM src_reviews WHERE product_id=p.id AND is_hidden=FALSE) as review_count
      FROM src_products p
      LEFT JOIN src_categories c ON c.id = p.category_id
      WHERE (CASE WHEN $1 ~ '^[0-9]+$' THEN p.id = $1::int ELSE UPPER(p.product_code) = UPPER($1) END)
        AND p.business_id = $2
        AND p.deleted_at IS NULL
        AND p.status = 'approved'
      LIMIT 1
    `, [rawParam, ogBizId]);

    if (!r.rows.length) {
      if (req.query.format === 'json') return res.status(404).json({ message: 'Product not found' });
      return res.redirect(302, `${ogSiteUrl}/shop`);
    }
    const p = r.rows[0];

    const price      = parseFloat(p.price || 0);
    const disc       = parseFloat(p.discount_percent || 0);
    const finalPrice = disc > 0 ? Math.round(price * (1 - disc / 100)) : Math.round(price);
    const genderLabel = isSnnx ? '' : (p.gender === 'women' ? "Women's " : p.gender === 'men' ? "Men's " : '');
    const rawPrimary  = p.primary_image || p.first_image || '';
    const ogImage     = rawPrimary ? toOgImageUrl(rawPrimary) : `${ogSiteUrl}/og-image.jpg`;
    const allOgImages = (Array.isArray(p.all_images) ? p.all_images : []).map(toOgImageUrl).filter(Boolean);
    const publicCode  = p.product_code || String(p.id);
    const productUrl  = `${ogSiteUrl}/product/${publicCode}`;
    const sizeInfo    = !isSnnx && p.available_sizes ? ` · Sizes: ${p.available_sizes}` : '';
    const discInfo    = disc > 0 ? ` (${Math.round(disc)}% OFF, MRP Rs.${Math.round(price)})` : '';
    const shortBody   = p.description && p.description.trim().length > 10
      ? p.description.trim().replace(/\s+/g, ' ').slice(0, 100)
      : `${genderLabel}${p.category_name || ogDefaultCat} at ${ogBrandName}`;
    const fullDesc    = `Rs.${finalPrice}${discInfo}${sizeInfo} · ID: ${publicCode} · ${shortBody}`.slice(0, 190);
    const pageTitle   = `${p.title} - Rs.${finalPrice} | ${ogBrandName}`;

    if (req.query.format === 'json') {
      return res.json({
        id:           p.id,
        product_code: publicCode,
        title:        p.title,
        description:  fullDesc,
        price:        String(finalPrice),
        currency:     'INR',
        image:        ogImage,
        images:       allOgImages,
        url:          productUrl,
        category:     p.category_name,
        gender:       p.gender,
        avg_rating:   p.avg_rating,
        review_count: p.review_count,
        og: {
          title:       pageTitle,
          description: fullDesc,
          image:       ogImage,
          url:         productUrl,
          type:        'product',
          site_name:   ogBrandName,
        },
      });
    }

    const ua = String(req.headers['user-agent'] || '');
    const isCrawler = /(WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot|Pinterest|Googlebot|bingbot|Applebot|vkShare|W3C_Validator|redditbot|Embedly|SkypeUriPreview)/i.test(ua);

    const ldJson = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.title,
      sku: publicCode,
      mpn: publicCode,
      image: allOgImages.length ? allOgImages : [ogImage],
      description: fullDesc,
      brand: { '@type': 'Brand', name: ogBrandName },
      category: p.category_name || (isSnnx ? 'Retail' : 'Clothing'),
      color: p.primary_colour || undefined,
      material: p.fabric || undefined,
      offers: {
        '@type': 'Offer',
        url: productUrl,
        priceCurrency: 'INR',
        price: String(finalPrice),
        availability: Number(p.total_stock || 0) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        seller: { '@type': 'Organization', name: ogBrandName },
      },
      ...(Number(p.review_count || 0) > 0 ? {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: String(p.avg_rating || '5.0'),
          reviewCount: String(p.review_count),
        },
      } : {}),
    };

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(pageTitle)}</title>
  <meta name="description" content="${escapeXml(fullDesc)}" />
  <link rel="canonical" href="${escapeXml(productUrl)}" />

  <meta property="og:type" content="product" />
  <meta property="og:site_name" content="${escapeXml(ogBrandName)}" />
  <meta property="og:title" content="${escapeXml(pageTitle)}" />
  <meta property="og:description" content="${escapeXml(fullDesc)}" />
  <meta property="og:url" content="${escapeXml(productUrl)}" />
  <meta property="og:image" content="${escapeXml(ogImage)}" />
  <meta property="og:image:secure_url" content="${escapeXml(ogImage)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1080" />
  <meta property="og:image:height" content="1080" />
  <meta property="og:image:alt" content="${escapeXml(p.title + ' - ' + ogBrandName)}" />
  <meta property="product:price:amount" content="${finalPrice}" />
  <meta property="product:price:currency" content="INR" />
  <meta property="product:retailer_item_id" content="${escapeXml(publicCode)}" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeXml(pageTitle)}" />
  <meta name="twitter:description" content="${escapeXml(fullDesc)}" />
  <meta name="twitter:image" content="${escapeXml(ogImage)}" />

  <script type="application/ld+json">${JSON.stringify(ldJson)}</script>
</head>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:20px;color:#111827">
  <img src="${escapeXml(ogImage)}" alt="${escapeXml(p.title)}" style="width:100%;max-height:420px;object-fit:cover;border-radius:12px" />
  <h1 style="font-size:22px;margin:16px 0 6px">${escapeXml(p.title)}</h1>
  <p style="font-size:18px;font-weight:700;margin:0 0 8px">Rs. ${finalPrice} <span style="font-size:13px;color:#6b7280">· Product ID: ${escapeXml(publicCode)}</span></p>
  <p style="font-size:14px;color:#4b5563;line-height:1.5">${escapeXml(fullDesc)}</p>
  <p style="margin-top:18px"><a href="${escapeXml(productUrl)}" style="display:inline-block;background:#111827;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">View Product on ${escapeXml(ogBrandName)}</a></p>
  ${isCrawler ? '' : `<script>window.location.replace(${JSON.stringify(productUrl)});</script>`}
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
    return res.status(200).send(html);
  } catch (err) {
    console.error('[og/product]', err.message);
    res.status(500).send('Unable to load product preview');
  }
});

app.get('/api/health', (_, res) => {
  const st = typeof pool.getStatus === 'function' ? pool.getStatus() : null;
  const anyHealthy = st ? st.databases.some((d) => d.healthy) : false;
  res.json({
    status: 'ok',
    brand: 'Shri Ram Clothings',
    timestamp: new Date(),
    database: dbInitialized || anyHealthy ? 'connected' : 'degraded',
    active_db: st ? `DB${(st.activeReadIndex ?? st.primaryIndex ?? 0) + 1}` : null,
    server: 'running',
  });
});
app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ── Self keep-alive ping (prevents Render free tier from spinning down) ───────
// Pings /api/health every 14 minutes so the dyno never goes cold.
// Only runs in production and only if SELF_URL is set or we can build it.
(function startKeepAlive() {
  const selfUrl = process.env.RENDER_EXTERNAL_URL || process.env.SELF_URL;
  if (!selfUrl) return; // not on Render / env not configured — skip silently
  const https = require('https');
  const http  = require('http');
  const pingUrl = `${selfUrl}/api/health`;
  const INTERVAL_MS = 14 * 60 * 1000; // 14 minutes

  const ping = () => {
    const client = pingUrl.startsWith('https') ? https : http;
    client.get(pingUrl, (res) => {
      res.resume(); // drain the response
    }).on('error', () => {}); // silently ignore — server may briefly be busy
  };

  // First ping after 1 minute (give server time to fully init)
  setTimeout(() => {
    ping();
    setInterval(ping, INTERVAL_MS);
  }, 60 * 1000);
})();

app.use((err, req, res, next) => {
  // ── Multer / upload errors ──────────────────────────────────────────────
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ message: 'File too large. Maximum size allowed is 10 MB.' });
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ message: 'Unexpected file field.' });
  }
  if (err.message === 'Request aborted' || err.code === 'ECONNRESET' || err.code === 'ECONNABORTED') {
    // Client disconnected mid-upload — log quietly, do not crash
    console.warn('⚠️  Upload aborted by client:', req.method, req.path);
    return; // response already gone, nothing to send
  }
  if (err.message && err.message.includes('Only JPG')) {
    return res.status(400).json({ message: err.message });
  }
  // ── Generic errors ────────────────────────────────────────────────────────
  const status = err.status || err.statusCode || 500;
  const message = status < 500 ? err.message : 'Internal server error';
  if (status >= 500) {
    console.error('❌ Server error:', err.stack || err.message);
    mon.recordActivity({ type: 'server_error', label: '500 Server Error', detail: err.message, level: 'error', meta: { path: req?.path, method: req?.method } });
    const io = require('./realtime').get();
    if (io) io.of('/monitor').emit('activity', { type: 'server_error', label: '500 Error', detail: err.message, level: 'error', ts: new Date().toISOString() });
  }
  if (!res.headersSent) res.status(status).json({ message });
});

const PORT = process.env.PORT || 5000;

// Start server regardless of DB init result — failover handles DB switching at query time
let dbInitialized = false;
initDB()
  .then(async () => {
    console.log('✅ Database connection established');
    dbInitialized = true;
    // Run migrations in background after DB is ready (non-blocking)
    setTimeout(() => {
      const { autoMigrate } = require('./autoMigrate');
      autoMigrate().then(() => {
        console.log('✅ Database migrations completed');
      }).catch(migErr => {
        console.warn('⚠️  Migration skipped:', migErr.message);
        if (migErr.message && migErr.message.includes('quota')) {
          console.error('❌ DATABASE QUOTA EXCEEDED - Please upgrade your Neon plan or switch database');
        }
      });
      // Ensure Private File Collection tables exist (idempotent, independent tables)
      const { ensurePrivateFileTables } = require('./services/privateFileMigration');
      ensurePrivateFileTables().catch(pfcErr => {
        console.warn('⚠️  Private File Collection init warning:', pfcErr.message);
      });
    }, 1000); // Run 1 second after DB connects
  })
  .catch(err => {
    console.warn(`⚠️  initDB warning (non-fatal): ${err.message} — server will still start, failover active`);
    if (err.message && err.message.includes('quota')) {
      console.error('❌ DATABASE QUOTA EXCEEDED - Please upgrade your Neon plan or switch database');
    }
    dbInitialized = false;
  });

// Verify email config on startup so misconfigurations are visible in logs
const { testMailConfig } = require('./services/mailService');
testMailConfig().catch(() => {});

// Import the broadcast scheduler
const broadcastScheduler = require('./services/broadcastScheduler');

// Import the database scheduler for automatic sync
const getDatabaseScheduler = require('./database-scheduler');

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Shri Ram Clothings API running on port ${PORT}`);
  console.log(`📧 Email Portal: ${(process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, '')}`);
  
  // Start broadcast scheduler after server is ready
  setTimeout(() => {
    try {
      // Always attempt Private File Collection table check on active failover DB even if primary DB1 was degraded
      const { ensurePrivateFileTables } = require('./services/privateFileMigration');
      ensurePrivateFileTables().catch(pfcErr => {
        console.warn('⚠️  Private File Collection deferred init warning:', pfcErr.message);
      });
      if (dbInitialized) {
        broadcastScheduler.start();
      } else {
        console.warn('⚠️  Broadcast scheduler skipped - database not available');
      }
    } catch (err) {
      console.error('Failed to start broadcast scheduler:', err.message);
    }
  }, 3000); // Wait 3 seconds for server to fully start

  // Run WhatsApp migration AFTER server starts
  setTimeout(() => {
    try {
      if (dbInitialized) {
        const { autoMigrateWhatsApp } = require('./auto-migrate-whatsapp');
        autoMigrateWhatsApp().catch(err => {
          console.error('⚠️ WhatsApp auto-migration failed (non-fatal):', err.message);
        });
      } else {
        console.warn('⚠️  WhatsApp migration skipped - database not available');
      }
    } catch (err) {
      console.error('WhatsApp migration error:', err.message);
    }
  }, 5000);

  // Auto-setup invoice system AFTER WhatsApp migration
  setTimeout(() => {
    try {
      if (dbInitialized) {
        const { autoSetup } = require('./auto-setup-invoice-system');
        autoSetup().catch(err => {
          console.error('⚠️ Invoice system auto-setup failed (non-fatal):', err.message);
        });
      } else {
        console.warn('⚠️  Invoice system setup skipped - database not available');
      }
    } catch (err) {
      console.error('Invoice system setup error:', err.message);
    }
  }, 8000); // Run 8 seconds after server start

  // Start database sync scheduler (automatic synchronization)
  setTimeout(() => {
    try {
      if (dbInitialized) {
        const dbScheduler = getDatabaseScheduler();
        dbScheduler.start().catch(err => {
          console.error('Failed to start database scheduler:', err.message);
        });
      } else {
        console.warn('⚠️  Database scheduler skipped - database not available');
      }
    } catch (err) {
      console.error('Failed to initialize database scheduler:', err.message);
    }
  }, 5000); // Wait 5 seconds for database connections to stabilize

  // Start POS daily summary scheduler
  setTimeout(() => {
    try {
      if (dbInitialized) {
        const { scheduleDailySummary } = require('./jobs/posDailySummaryJob');
        scheduleDailySummary();
        console.log('📊 POS Daily Summary scheduler started');
      } else {
        console.warn('⚠️  POS scheduler skipped - database not available');
      }
    } catch (err) {
      console.error('Failed to start POS scheduler:', err.message);
    }
  }, 6000); // Wait 6 seconds

  // ── Socket.IO real-time chat ──────────────────────────────────────────────
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const o = (origin || '').trim().replace(/\/+$/, '');
        if (/localhost/.test(o) || /\.shriramclothings\.in$/.test(o) || /\.vercel\.app$/.test(o) || /\.onrender\.com$/.test(o)) return cb(null, true);
        const envOrigins = (process.env.FRONTEND_URL || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
        if (envOrigins.includes(o)) return cb(null, true);
        if (process.env.NODE_ENV !== 'production') return cb(null, true);
        return cb(new Error('CORS blocked'));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Expose io to controllers via runtime helper
  try {
    require('./realtime').set(io);
  } catch (err) {
    console.warn('Failed to set realtime io instance:', err.message);
  }

  // ── Counter Staff Assistance & Live WebRTC Voice Call Namespace ───────────
  try {
    const staffCallService = require('./services/staffCallService');
    staffCallService.attachSocketNamespace(io);
  } catch (err) {
    console.warn('Failed to attach /staff-calls namespace:', err.message);
  }

  // ── Monitor room — unauthenticated dashboard clients join __monitor__ ──────
  // Monitor socket namespace — no JWT required (guard is in the HTML/route)
  const monitorNs = io.of('/monitor');
  monitorNs.on('connection', (socket) => {
    socket.join('__monitor__');
    // Send the full in-memory snapshot immediately on connect
    socket.emit('snapshot', mon.getSnapshot());
    // Heartbeat every 5s with fresh per-minute rate + uptime
    const hb = setInterval(() => {
      const snap = mon.getSnapshot();
      socket.emit('heartbeat', {
        ts:            new Date().toISOString(),
        uptime:        snap.uptime,
        totalRequests: snap.totalRequests,
        statusCounts:  snap.statusCounts,
        perMinute:     snap.perMinute,
        errorRate:     snap.errorRate,
        topRoutes:     snap.topRoutes.slice(0, 10),
      });
    }, 5000);
    socket.on('disconnect', () => clearInterval(hb));
  });

  // Forward named activity events to monitor namespace
  mon.bus.on('activity', (ev) => {
    monitorNs.emit('activity', ev);
  });
  mon.bus.on('error_event', (ev) => {
    monitorNs.emit('err', ev);
  });
  mon.bus.on('request', (ev) => {
    monitorNs.emit('req', ev);
  });

  // ── ADITI 5.0 AI Assistant Socket.IO namespace (embedded in /monitor) ──────
  const aditiService = require('./services/aditiService');
  const aditiNs = io.of('/aditi');
  aditiService.setEmitter((payload) => {
    aditiNs.emit('aditi_event', payload);
  });
  aditiNs.on('connection', (socket) => {
    socket.emit('aditi_event', {
      type: 'connected',
      telemetry: {
        cpu: Math.min(100, Math.round((require('os').loadavg()[0] / Math.max(1, require('os').cpus().length)) * 100)),
        ram: Math.round(((require('os').totalmem() - require('os').freemem()) / Math.max(1, require('os').totalmem())) * 100),
      },
    });
    socket.on('aditi_msg', async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping') {
        socket.emit('aditi_event', { type: 'pong', ts: Date.now() });
        return;
      }
      if (msg.type === 'audio_data' && msg.audio) {
        const turnId = msg.turn_id;
        socket.emit('aditi_event', { type: 'status', status: 'thinking', turn_id: turnId });
        try {
          const buf = Buffer.from(msg.audio, 'base64');
          const tr = await aditiService.transcribeAudio(buf, msg.format || 'wav');
          const heard = (tr.text || '').trim();
          if (!heard) {
            socket.emit('aditi_event', { type: 'status', status: 'listening', reason: 'empty', turn_id: turnId });
            return;
          }
          socket.emit('aditi_event', { type: 'transcription', text: heard, turn_id: turnId });
          const res = await aditiService.chat(heard);
          socket.emit('aditi_event', { type: 'response', turn_id: turnId, ...res });
        } catch (err) {
          console.error('[ADITI WS audio_data] error:', err.message);
          socket.emit('aditi_event', { type: 'status', status: 'listening', reason: 'error', turn_id: turnId });
        }
        return;
      }
      if (msg.type === 'text' || msg.type === 'chat' || msg.type === 'user_message') {
        const turnId = msg.turn_id;
        socket.emit('aditi_event', { type: 'status', status: 'thinking', turn_id: turnId });
        try {
          const res = await aditiService.chat(msg.text || msg.message || '');
          socket.emit('aditi_event', { type: 'response', turn_id: turnId, ...res });
        } catch (err) {
          socket.emit('aditi_event', { type: 'status', status: 'listening', reason: 'error', turn_id: turnId });
        }
        return;
      }
      if (msg.type === 'stop' || msg.type === 'cancel_turn') {
        await aditiService.stopConversation();
        socket.emit('aditi_event', { type: 'stopped' });
      }
    });
  });

  // Authenticate socket connections via JWT
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) return next(new Error('Authentication required'));
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const userRes = await pool.query(
        `SELECT id, name, role, business_id, store_id FROM src_users WHERE id=$1 AND is_banned=FALSE`,
        [payload.id]
      );
      if (!userRes.rows.length) return next(new Error('User not found'));
      socket.user = userRes.rows[0];
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  // In-memory store for active/pending calls: callId -> call entry object
  const activeCalls = new Map();

  io.on('connection', async (socket) => {
    const user = socket.user;
    const businessRoom = `business:${user.business_id}`;
    const userRoom = `user:${user.id}`;

    // Join business-wide room and personal room
    socket.join(businessRoom);
    socket.join(userRoom);

    // Broadcast this user coming online to everyone else in the business
    socket.to(businessRoom).emit('user:online', { userId: user.id, name: user.name });

    // Send the current list of online users back to the newly connected socket
    // so it can populate its own online-status map without waiting for events
    const roomSockets = await io.in(businessRoom).fetchSockets();
    const onlineList = roomSockets
      .map(s => ({ userId: s.user?.id, name: s.user?.name }))
      .filter(u => u.userId && u.userId !== user.id);
    socket.emit('user:list', onlineList);

    // ── Group chat message ──────────────────────────────────────────────────
    socket.on('chat:send', async (data) => {
      try {
        const { message, store_id } = data;
        if (!message?.trim()) return;
        const result = await pool.query(
          `INSERT INTO src_internal_chat_messages (business_id, sender_user_id, store_id, message)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [user.business_id, user.id, store_id || user.store_id || null, message.trim()]
        );
        const msg = result.rows[0];
        const fullMsg = { ...msg, sender_name: user.name };
        io.to(businessRoom).emit('chat:message', fullMsg);
      } catch (err) {
        socket.emit('chat:error', { message: 'Failed to send message' });
      }
    });

    // ── Private message ─────────────────────────────────────────────────────
    socket.on('private:send', async (data) => {
      try {
        const { thread_id, message, message_type = 'text' } = data;
        if (!message?.trim() && message_type === 'text') return;
        // Verify thread access
        const threadRes = await pool.query(
          `SELECT * FROM src_private_chat_threads WHERE id=$1 AND (user_one_id=$2 OR user_two_id=$2)`,
          [thread_id, user.id]
        );
        if (!threadRes.rows.length) return socket.emit('private:error', { message: 'Thread not found' });
        const thread = threadRes.rows[0];
        const recipientId = thread.user_one_id === user.id ? thread.user_two_id : thread.user_one_id;

        const insertRes = await pool.query(
          `INSERT INTO src_private_chat_messages (thread_id, sender_user_id, message, message_type)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [thread_id, user.id, message.trim(), message_type]
        );
        await pool.query('UPDATE src_private_chat_threads SET updated_at=NOW() WHERE id=$1', [thread_id]);

        const fullMsg = { ...insertRes.rows[0], sender_name: user.name };
        // Send to recipient's personal room
        io.to(`user:${recipientId}`).emit('private:message', fullMsg);
        // Echo back to sender
        socket.emit('private:message', fullMsg);
      } catch (err) {
        socket.emit('private:error', { message: 'Failed to send message' });
      }
    });

    // ── Typing indicator ────────────────────────────────────────────────────
    socket.on('typing:start', (data) => {
      const { thread_id } = data;
      if (thread_id) {
        socket.to(`thread:${thread_id}`).emit('typing:start', { userId: user.id, name: user.name, threadId: thread_id });
      } else {
        socket.to(businessRoom).emit('typing:start', { userId: user.id, name: user.name });
      }
    });

    socket.on('typing:stop', (data) => {
      const { thread_id } = data;
      if (thread_id) {
        socket.to(`thread:${thread_id}`).emit('typing:stop', { userId: user.id, threadId: thread_id });
      } else {
        socket.to(businessRoom).emit('typing:stop', { userId: user.id });
      }
    });

    // ── Join private thread room ────────────────────────────────────────────
    socket.on('thread:join', (data) => {
      socket.join(`thread:${data.thread_id}`);
    });

    socket.on('thread:leave', (data) => {
      socket.leave(`thread:${data.thread_id}`);
    });

    // ── Phase 2: WebRTC signalling ───────────────────────────────────────────
    // activeCalls: callId -> { callerId, calleeId, callType, dbLogId, startTime, ringingTimer }
    socket.on('call:initiate', async (data) => {
      try {
        const { callee_id, call_type = 'audio', offer } = data;

        // Check callee is online
        const calleeSockets = await io.in(`user:${callee_id}`).allSockets();
        if (!calleeSockets.size) {
          return socket.emit('call:error', { message: 'User is offline' });
        }

        const callId = `call-${user.id}-${callee_id}-${Date.now()}`;

        // Insert call log with status 'ringing'
        let dbLogId = null;
        try {
          const logRes = await pool.query(
            `INSERT INTO src_erp_call_logs
               (business_id, caller_id, callee_id, call_type, status, start_time)
             VALUES ($1,$2,$3,$4,'ringing',NOW())
             RETURNING id`,
            [user.business_id, user.id, callee_id, call_type]
          );
          dbLogId = logRes.rows[0]?.id ?? null;
        } catch (dbErr) {
          console.error('call log insert error:', dbErr.message);
        }

        // Store in-memory call entry
        activeCalls.set(callId, {
          callerId: user.id,
          calleeId: callee_id,
          callType: call_type,
          dbLogId,
          startTime: null,
        });

        // Auto-expire ringing after 60 s → mark missed
        const ringingTimer = setTimeout(async () => {
          const entry = activeCalls.get(callId);
          if (entry && !entry.startTime) {
            activeCalls.delete(callId);
            io.to(`user:${user.id}`).emit('call:ended', { call_id: callId, reason: 'no_answer' });
            if (entry.dbLogId) {
              try {
                await pool.query(
                  `UPDATE src_erp_call_logs
                   SET status='missed', end_time=NOW(), duration_seconds=0
                   WHERE id=$1`,
                  [entry.dbLogId]
                );
              } catch {}
            }
          }
        }, 60000);

        // Store timer reference so we can cancel it on accept/reject/end
        const entry = activeCalls.get(callId);
        if (entry) entry.ringingTimer = ringingTimer;

        // Notify callee
        io.to(`user:${callee_id}`).emit('call:incoming', {
          call_id: callId,
          caller_id: user.id,
          caller_name: user.name,
          call_type,
          offer: offer || null,
        });

        // Confirm ringing to caller
        socket.emit('call:ringing', { call_id: callId, callee_id });
      } catch (err) {
        console.error('call:initiate error:', err.message);
        socket.emit('call:error', { message: 'Failed to initiate call' });
      }
    });

    socket.on('call:accept', async (data = {}) => {
      const { call_id, caller_id, answer = null } = data || {};

      const entry = call_id ? activeCalls.get(call_id) : null;
      if (entry?.ringingTimer) clearTimeout(entry.ringingTimer);

      if (entry) {
        entry.startTime = Date.now();
        // Update call log to 'active'
        if (entry.dbLogId) {
          try {
            await pool.query(
              `UPDATE src_erp_call_logs SET status='active', start_time=NOW() WHERE id=$1`,
              [entry.dbLogId]
            );
          } catch {}
        }
      }

      if (caller_id) {
        io.to(`user:${caller_id}`).emit('call:accepted', {
          call_id,
          callee_id: user.id,
          callee_name: user.name,
          answer: answer || null,
        });

        if (answer) {
          io.to(`user:${caller_id}`).emit('call:answer', {
            call_id,
            answer,
            from_id: user.id,
          });
        }
      }
    });

    socket.on('call:reject', async (data) => {
      const { call_id, caller_id } = data;

      const entry = activeCalls.get(call_id);
      if (entry?.ringingTimer) clearTimeout(entry.ringingTimer);
      activeCalls.delete(call_id);

      io.to(`user:${caller_id}`).emit('call:rejected', { call_id, callee_name: user.name });

      // Update or insert call log with status 'missed'
      try {
        if (entry?.dbLogId) {
          await pool.query(
            `UPDATE src_erp_call_logs
             SET status='missed', end_time=NOW(), duration_seconds=0
             WHERE id=$1`,
            [entry.dbLogId]
          );
        } else {
          await pool.query(
            `INSERT INTO src_erp_call_logs
               (business_id, caller_id, callee_id, call_type, status, start_time, end_time, duration_seconds)
             VALUES ($1,$2,$3,$4,'missed',NOW(),NOW(),0)`,
            [user.business_id, caller_id, user.id, entry?.callType || 'audio']
          );
        }
      } catch {}
    });

    socket.on('call:end', async (data) => {
      const { call_id, other_user_id } = data;

      const entry = activeCalls.get(call_id);
      if (entry?.ringingTimer) clearTimeout(entry.ringingTimer);
      activeCalls.delete(call_id);

      // Notify both parties
      io.to(`user:${other_user_id}`).emit('call:ended', { call_id });
      socket.emit('call:ended', { call_id });

      // Update existing call log with end_time, duration, status='completed'
      try {
        if (entry?.dbLogId) {
          const durationSeconds = entry.startTime
            ? Math.max(0, Math.round((Date.now() - entry.startTime) / 1000))
            : 0;
          await pool.query(
            `UPDATE src_erp_call_logs
             SET status='completed', end_time=NOW(), duration_seconds=$1
             WHERE id=$2`,
            [durationSeconds, entry.dbLogId]
          );
        } else {
          // Fallback: insert a completed log if there was no prior ringing entry
          const { is_caller, duration_seconds = 0, call_type = 'audio' } = data;
          const caller_id = is_caller ? user.id : other_user_id;
          const callee_id = is_caller ? other_user_id : user.id;
          await pool.query(
            `INSERT INTO src_erp_call_logs
               (business_id, caller_id, callee_id, call_type, status,
                start_time, end_time, duration_seconds)
             VALUES ($1,$2,$3,$4,'completed',
                NOW() - ($5 * INTERVAL '1 second'), NOW(), $5)`,
            [user.business_id, caller_id, callee_id, call_type,
             Math.max(0, parseInt(duration_seconds) || 0)]
          );
        }
      } catch {}
    });

    // Relay WebRTC signalling messages to the target peer
    socket.on('call:offer',         (data) => io.to(`user:${data.target_id}`).emit('call:offer',         { ...data, from_id: user.id }));
    socket.on('call:answer',        (data) => io.to(`user:${data.target_id}`).emit('call:answer',        { ...data, from_id: user.id }));
    socket.on('call:ice-candidate', (data) => io.to(`user:${data.target_id}`).emit('call:ice-candidate', { ...data, from_id: user.id }));
    socket.on('call:busy',          (data) => io.to(`user:${data.caller_id}`).emit('call:busy',          { from_id: user.id, call_id: data.call_id }));

    // ── Phase 2: Message reactions, edit, delete ─────────────────────────────
    socket.on('message:react', async (data) => {
      const { thread_id, message_id, emoji } = data;
      try {
        await pool.query(
          `INSERT INTO src_message_reactions (message_id, user_id, emoji) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
          [message_id, user.id, emoji]
        );
        io.to(`thread:${thread_id}`).emit('message:reaction_added', { message_id, user_id: user.id, user_name: user.name, emoji });
      } catch {}
    });

    socket.on('message:unreact', async (data) => {
      const { thread_id, message_id, emoji } = data;
      try {
        await pool.query(`DELETE FROM src_message_reactions WHERE message_id=$1 AND user_id=$2 AND emoji=$3`, [message_id, user.id, emoji]);
        io.to(`thread:${thread_id}`).emit('message:reaction_removed', { message_id, user_id: user.id, emoji });
      } catch {}
    });

    socket.on('message:edit', async (data) => {
      const { thread_id, message_id, new_message } = data;
      try {
        const result = await pool.query(
          `UPDATE src_private_chat_messages SET message=$1, edited_at=NOW()
           WHERE id=$2 AND sender_user_id=$3 AND edited_at IS NULL OR (NOW() - created_at < INTERVAL '24 hours')
           RETURNING *`,
          [new_message, message_id, user.id]
        );
        if (result.rows.length) {
          io.to(`thread:${thread_id}`).emit('message:edited', { message_id, new_message, edited_at: result.rows[0].edited_at });
        }
      } catch {}
    });

    socket.on('message:delete_for_all', async (data) => {
      const { thread_id, message_id } = data;
      try {
        await pool.query(
          `UPDATE src_private_chat_messages SET deleted_for_all=TRUE WHERE id=$1 AND sender_user_id=$2`,
          [message_id, user.id]
        );
        io.to(`thread:${thread_id}`).emit('message:deleted_for_all', { message_id });
      } catch {}
    });

    socket.on('message:read', async (data) => {
      const { thread_id, other_user_id } = data;
      try {
        await pool.query(
          `UPDATE src_private_chat_messages SET status='read'
           WHERE thread_id=$1 AND sender_user_id=$2 AND status != 'read'`,
          [thread_id, other_user_id]
        );
        io.to(`user:${other_user_id}`).emit('message:read_receipt', { thread_id, reader_id: user.id });
      } catch {}
    });

    // ── Disconnect ──────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      socket.to(businessRoom).emit('user:offline', { userId: user.id });
    });
  });

  // Expose io for use in controllers
  app.set('io', io);

  // ── Cron: Cart reminders every 6 hours ──
  const cron = require('node-cron');
  const { sendCartReminders } = require('./controllers/notificationController');
  cron.schedule('0 */6 * * *', () => {
    console.log('⏰ Running cart reminder cron...');
    sendCartReminders();
  });

  // ── Cron: Private File Collection expiry, warning & retention sweep (every 15 mins) ──
  const { runMaintenanceJob: runPfcMaintenance } = require('./services/privateFileService');
  cron.schedule('*/15 * * * *', () => {
    runPfcMaintenance().catch(() => {});
  });

  // ── Cron: Delhivery tracking sync every 3 hours ──
  const { syncTracking } = require('./controllers/shipmentController');
  cron.schedule('0 */3 * * *', () => {
    console.log('🚚 Running Delhivery tracking sync...');
    syncTracking();
  });

  // ── Cron: Seller monthly performance summary (1st of every month at 8 AM) ──
  cron.schedule('0 8 1 * *', async () => {
    console.log('📊 Sending seller monthly summaries...');
    try {
      const { sendMail } = require('./services/mailService');
      const { sellerMonthlySummary } = require('./services/sellerEmailTemplates');
      const now = new Date();
      const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const monthName = prevMonth.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
      const monthStart = prevMonth.toISOString().split('T')[0];
      const monthEnd   = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().split('T')[0];

      const sellers = await pool.query(
        `SELECT sp.id, sp.brand_name, u.name, u.email,
                COUNT(DISTINCT soi.order_id)        AS orders,
                COALESCE(SUM(soi.line_total),0)     AS revenue,
                COALESCE(SUM(soi.commission_amount),0) AS commission,
                COALESCE(SUM(soi.seller_payout),0)  AS payout,
                (SELECT COUNT(*) FROM src_seller_products WHERE seller_id=sp.id AND deleted_at IS NULL) AS products,
                (SELECT COUNT(*) FROM src_seller_products WHERE seller_id=sp.id AND status='approved' AND deleted_at IS NULL) AS approved_products
         FROM src_seller_profiles sp
         JOIN src_users u ON u.id=sp.user_id
         LEFT JOIN src_seller_order_items soi ON soi.seller_id=sp.id
           AND soi.created_at >= $1 AND soi.created_at <= $2
           AND soi.status NOT IN ('cancelled','refunded')
         WHERE sp.status='active'
         GROUP BY sp.id, sp.brand_name, u.name, u.email`,
        [monthStart, monthEnd]
      );

      for (const s of sellers.rows) {
        sendMail(s.email, `Your Shri Ram Clothings Seller Report – ${monthName}`,
          sellerMonthlySummary(s.name, {
            orders: s.orders, revenue: s.revenue, commission: s.commission,
            payout: s.payout, products: s.products, approved_products: s.approved_products,
          }, monthName)
        ).catch(() => {});
      }
      console.log(`✅ Sent monthly summaries to ${sellers.rows.length} sellers`);
    } catch (e) { console.error('Seller monthly summary error:', e.message); }
  });

  // ── Cron: Seller low stock alert (daily at 9 AM) ─────────────────────────
  cron.schedule('0 9 * * *', async () => {
    try {
      const { sendMail } = require('./services/mailService');
      const { sellerLowStock } = require('./services/sellerEmailTemplates');

      const lowStockSellers = await pool.query(
        `SELECT sp.id AS seller_id, u.name, u.email,
                json_agg(json_build_object('title', spp.title, 'stock', v.total_stock)) AS products
         FROM src_seller_profiles sp
         JOIN src_users u ON u.id=sp.user_id
         JOIN src_seller_products spp ON spp.seller_id=sp.id AND spp.status='approved' AND spp.deleted_at IS NULL
         JOIN (
           SELECT product_id, SUM(stock) AS total_stock
           FROM src_seller_product_variants
           GROUP BY product_id
           HAVING SUM(stock) <= 5
         ) v ON v.product_id=spp.id
         WHERE sp.status='active'
         GROUP BY sp.id, u.name, u.email`
      );

      for (const s of lowStockSellers.rows) {
        if (s.products?.length) {
          sendMail(s.email, '⚠️ Low Stock Alert – Shri Ram Clothings Seller',
            sellerLowStock(s.name, s.products)
          ).catch(() => {});
        }
      }
    } catch (e) { console.error('Low stock cron error:', e.message); }
  });
  const { aggregateDailyStats, syncCampaignStatuses } = require('./controllers/influencerController');
  const InfNotify = require('./services/influencerNotificationService');
  cron.schedule('0 2 * * *', () => {
    console.log('📊 Aggregating influencer daily stats...');
    aggregateDailyStats();
    syncCampaignStatuses();
  });

  // ── Cron: Daily Influencer Commission & Performance WhatsApp + Email Update (8:30 PM IST) ──
  cron.schedule('30 20 * * *', () => {
    console.log('📲 Dispatching daily influencer WhatsApp & Email performance updates...');
    InfNotify.sendDailyInfluencerUpdates({ force: false })
      .then((res) => console.log(`✅ Influencer daily digest sent: total=${res.total}, email=${res.emailSent}, whatsapp=${res.whatsappSent}`))
      .catch((err) => console.error('❌ Influencer daily digest cron error:', err.message));
  }, { scheduled: true, timezone: 'Asia/Kolkata' });
  const { sendCampaign } = require('./controllers/notificationController');
  cron.schedule('* * * * *', async () => {
    try {
      const due = await pool.query(
        `SELECT id FROM src_notification_campaigns WHERE status='scheduled' AND scheduled_at <= NOW()`
      );
      for (const c of due.rows) {
        await sendCampaign({ params: { id: c.id }, user: { id: 0 } }, { json: () => {} });
      }
    } catch {}
  });

}); // End of httpServer.listen callback
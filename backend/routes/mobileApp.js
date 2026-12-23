'use strict';

/**
 * Mobile Admin & Staff Routes
 * Mounted at /api/mobile
 *
 * All routes enforce HTTPS in production, JWT authentication (except login/refresh/public release check),
 * role/permission checks, rate limiting, and audit trails.
 */

const router = require('express').Router();
const { auth } = require('../middleware/auth');
const { createLimiter, authRateLimit } = require('../middleware/rateLimiter');
const { uploadProduct } = require('../config/cloudinary');
const ctrl = require('../controllers/mobileAppController');

const enforceHttps = (req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
    if (proto === 'http') {
      return res.status(403).json({ message: 'HTTPS is required' });
    }
  }
  next();
};

const scanRateLimit = createLimiter({
  windowMs: 60_000,
  max: 30,
  message: 'Too many scan requests. Please pause for a moment.',
});

const mobileWriteLimit = createLimiter({
  windowMs: 60_000,
  max: 80,
  message: 'Too many write requests. Please slow down.',
});

router.use(enforceHttps);

// Self-Update Releases (public read + CI webhook)
router.get('/releases/latest',     ctrl.getLatestMobileRelease);
router.get('/releases/history',    ctrl.getMobileReleaseHistory);
router.post('/releases/ci-publish', ctrl.ciPublishMobileRelease);

// Auth endpoints
router.post('/auth/login',   authRateLimit, ctrl.login);
router.post('/auth/refresh', authRateLimit, ctrl.refreshSession);
router.post('/auth/logout',  auth, ctrl.logout);
router.get('/auth/me',       auth, ctrl.getMe);

// Devices, Notification Diagnostics & Shared Events
router.post('/devices',              auth, mobileWriteLimit, ctrl.registerDevice);
router.get('/notifications/status',  auth, ctrl.getNotificationStatus);
router.get('/events',                auth, ctrl.getEvents);
router.post('/events/test',          auth, mobileWriteLimit, ctrl.sendTestNotification);

// Real-Data Dashboard & Charts
router.get('/stats',         auth, ctrl.getStats);

// Unified Portals Summary
router.get('/portals/summary', auth, ctrl.getPortalsSummary);

// Mobile Billing POS Bridge (supports custom price override + held bills + returns + WA/Email)
router.get('/pos/catalog',               auth, ctrl.mobilePosCatalog);
router.get('/pos/lookup/:code',          auth, ctrl.mobilePosLookup);
router.post('/pos/checkout',             auth, mobileWriteLimit, ctrl.mobilePosCheckout);
router.post('/pos/customers',            auth, mobileWriteLimit, ctrl.mobilePosCreateCustomer);
router.get('/pos/holds',                 auth, ctrl.mobilePosListHolds);
router.post('/pos/holds',                auth, mobileWriteLimit, ctrl.mobilePosCreateHold);
router.delete('/pos/holds/:id',          auth, mobileWriteLimit, ctrl.mobilePosDeleteHold);
router.get('/pos/returns/lookup',        auth, ctrl.mobilePosLookupReturn);
router.post('/pos/returns',              auth, mobileWriteLimit, ctrl.mobilePosCreateReturn);
router.post('/pos/invoices/:orderId/whatsapp', auth, mobileWriteLimit, ctrl.mobilePosSendWhatsapp);
router.post('/pos/invoices/:orderId/email',    auth, mobileWriteLimit, ctrl.mobilePosSendEmail);

// Orders
router.get('/orders',        auth, ctrl.getOrders);
router.patch('/orders/:id',  auth, mobileWriteLimit, ctrl.updateOrderStatus);

// Products & Cloudinary Uploads
router.get('/products',           auth, ctrl.getProducts);
router.post('/products',          auth, mobileWriteLimit, ctrl.createProduct);
router.put('/products/:id',       auth, mobileWriteLimit, ctrl.updateProduct);
router.post('/products/:id/image', auth, mobileWriteLimit, uploadProduct.single('image'), ctrl.uploadProductImage);

// Invoices & Customers
router.get('/invoices',           auth, ctrl.getInvoices);
router.get('/invoices/:id/pdf',   auth, ctrl.downloadInvoicePdf);
router.get('/customers',          auth, ctrl.getCustomers);

// Universal QR / Barcode Server Verification (Shipping Labels, Invoices, Orders, Products)
router.get('/scan',          auth, scanRateLimit, ctrl.scanAndVerify);

// Audit Logs (Owner / Auditor)
router.get('/audit-logs',    auth, ctrl.getAuditLogs);

module.exports = router;

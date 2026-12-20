'use strict';

const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');
const { verifyPosDevice } = require('../middleware/posDeviceGuard');
const ctrl = require('../controllers/shippingController');

const staffGuard = [auth, requireRole(...ctrl.SHIPPING_STAFF_ROLES)];
const managerGuard = [auth, requireRole(...ctrl.ADMIN_OR_MANAGER)];
const adminGuard = [auth, requireRole('super_admin', 'admin', 'business_owner', 'store_admin', 'shipment_manager')];
const posAgentGuard = [auth, requireRole(...ctrl.SHIPPING_STAFF_ROLES), verifyPosDevice({ requireApproved: false })];

// Optional auth middleware for QR scan endpoints so public scanners NEVER see PII
const optionalAuth = async (req, _res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload?.id) {
      const uRes = await pool.query('SELECT id, name, role, business_id, store_id, warehouse_id, is_banned FROM src_users WHERE id=$1', [payload.id]);
      if (uRes.rows.length && !uRes.rows[0].is_banned) req.user = uRes.rows[0];
    }
  } catch { /* treat as anonymous scanner */ }
  next();
};

// ── Public / Staff-Aware Tokenized QR Verification ────────────────────────────
router.get('/scan/pkg/:token', optionalAuth, ctrl.verifyPackageQrToken);
router.get('/scan/inv/:token', optionalAuth, ctrl.verifyInvoiceQrToken);

// ── Centralized Dashboard ─────────────────────────────────────────────────────
router.get('/dashboard', ...staffGuard, ctrl.getDashboard);

// ── Synchronized Orders & Verification ────────────────────────────────────────
router.get('/orders', ...staffGuard, ctrl.listShippingOrders);
router.get('/orders/:id', ...staffGuard, ctrl.getShippingOrderDetail);
router.post('/orders/:id/verify', ...staffGuard, ctrl.verifyOrderForShipping);

// ── Warehouse Picking & Barcode Verification ──────────────────────────────────
router.get('/orders/:id/picking', ...staffGuard, ctrl.getPickingList);
router.post('/orders/:id/picking/scan', ...staffGuard, ctrl.scanPickingItem);

// ── Multi-Package Creation, Packing & Dispatch ────────────────────────────────
router.get('/packages', ...staffGuard, ctrl.listPackages);
router.post('/orders/:id/packages', ...staffGuard, ctrl.createOrderPackage);
router.put('/packages/:packageId', ...staffGuard, ctrl.updatePackage);
router.post('/orders/:id/dispatch', ...staffGuard, ctrl.markOrderReadyOrDispatch);

// ── Presets, Versioned Templates & Size Recommendation ────────────────────────
router.get('/presets', ...staffGuard, ctrl.listPresets);
router.get('/templates', ...staffGuard, ctrl.listTemplates);
router.post('/templates', ...adminGuard, ctrl.createTemplate);
router.put('/templates/:id', ...adminGuard, ctrl.updateTemplate);
router.delete('/templates/:id', ...adminGuard, ctrl.deleteTemplate);
router.post('/labels/recommend-size', ...staffGuard, ctrl.recommendLabelSizeEndpoint);

// ── Label Generation, Render & PDF Downloads ──────────────────────────────────
router.get('/labels', ...staffGuard, ctrl.listLabels);
router.post('/labels/generate', ...staffGuard, ctrl.generateLabel);
router.get('/labels/:id/render', ...staffGuard, ctrl.renderLabel);
router.get('/labels/:id/pdf', ...staffGuard, ctrl.downloadLabelPdf);
router.post('/labels/bulk-pdf', ...staffGuard, ctrl.downloadBulkLabelPdf);

// ── Printer Management, Desktop POS Sync & Print Queue ────────────────────────
router.get('/printers', ...staffGuard, ctrl.listPrinters);
router.post('/printers/register', ...posAgentGuard, ctrl.syncDevicePrinters);
router.put('/printers/:id', ...managerGuard, ctrl.updatePrinterConfig);

router.get('/print-jobs', ...staffGuard, ctrl.listPrintJobs);
router.get('/print-jobs/pending-for-device', ...posAgentGuard, ctrl.pullPendingJobsForDevice);
router.post('/print-jobs/enqueue', ...staffGuard, ctrl.enqueuePrintJobEndpoint);
router.post('/print-jobs/bulk-enqueue', ...staffGuard, ctrl.bulkEnqueuePrintJobs);
router.post('/print-jobs/:id/ack', ...posAgentGuard, ctrl.ackPrintJobEndpoint);
router.post('/print-jobs/:id/retry', ...staffGuard, ctrl.retryPrintJob);
router.get('/print-history', ...staffGuard, ctrl.listPrintHistory);

// ── Global Auto-Print & Shipping Settings ─────────────────────────────────────
router.get('/settings', ...staffGuard, ctrl.getSettings);
router.put('/settings', ...adminGuard, ctrl.updateSettings);

module.exports = router;

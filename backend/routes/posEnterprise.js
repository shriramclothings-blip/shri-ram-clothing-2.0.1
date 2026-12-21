'use strict';

const router = require('express').Router();
const { auth, requireRole, requireAnyPermission } = require('../middleware/auth');
const { optionalAuth } = require('../middleware/auth');
const { verifyPosDevice } = require('../middleware/posDeviceGuard');
const { uploadProduct } = require('../config/cloudinary');
const ctrl = require('../controllers/posEnterpriseController');
const { updateProduct } = require('../controllers/productController');

const STAFF_ROLES = ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager', 'cashier', 'accountant', 'employee', 'auditor'];
const ADMIN_ROLES = ['super_admin', 'admin', 'business_owner', 'store_admin'];

const staffGuard = [auth, requireRole(...STAFF_ROLES)];
const approvedDeviceGuard = [verifyPosDevice({ requireApproved: true })];

// ── Metadata & Categories/Brands/Suppliers/Stores ─────────────────────────────
router.get('/meta', ...staffGuard, verifyPosDevice({ requireApproved: false }), ctrl.getFormMetadata);

// ── Multi-Device Auto-Registration, Heartbeat & Update Logging ────────────────
// Auto-registration can happen on first launch (returns pending device until approved by Admin)
router.post('/devices/auto-register', optionalAuth, ctrl.autoRegisterDevice);
router.post('/devices/heartbeat', verifyPosDevice({ requireApproved: false }), ctrl.deviceHeartbeat);
router.post('/devices/update-log', ...staffGuard, verifyPosDevice({ requireApproved: false }), ctrl.logDeviceUpdateStatus);

// ── Direct Product Creation, Editing & Website Publishing (POS + Web Admin) ───
router.get(
  '/products',
  ...staffGuard,
  verifyPosDevice({ requireApproved: false }),
  requireAnyPermission('pos.product_create', 'pos.product_edit', 'pos.website_publish', 'erp.manage_inventory', 'pos.sales_billing'),
  ctrl.listEnterpriseProducts
);

router.post(
  '/products',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.product_create', 'erp.manage_inventory'),
  uploadProduct.any(),
  ctrl.createEnterpriseProduct
);

router.put(
  '/products/:id',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.product_edit', 'pos.product_create', 'erp.manage_inventory'),
  uploadProduct.any(),
  updateProduct
);

router.patch(
  '/products/:id/publish',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.website_publish', 'erp.manage_inventory'),
  ctrl.updatePublishState
);

// ── Complete Centralized Inventory Control ────────────────────────────────────
router.get(
  '/inventory/dashboard',
  ...staffGuard,
  verifyPosDevice({ requireApproved: false }),
  requireAnyPermission('pos.stock_adjust', 'pos.stock_transfer', 'pos.purchase_manage', 'erp.manage_inventory', 'pos.reports_financial'),
  ctrl.getInventoryDashboard
);

router.post(
  '/inventory/adjust',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.stock_adjust', 'erp.manage_inventory'),
  ctrl.adjustVariantStockEnterprise
);

router.post(
  '/inventory/transfers',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.stock_transfer', 'erp.manage_inventory'),
  ctrl.createStockTransfer
);

router.post(
  '/inventory/transfers/:id/complete',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.stock_transfer', 'erp.approve_transfers', 'erp.manage_inventory'),
  ctrl.completeStockTransfer
);

router.post(
  '/inventory/reservations',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.stock_adjust', 'pos.sales_billing', 'erp.manage_inventory'),
  ctrl.createReservation
);

router.post(
  '/inventory/reservations/:id/release',
  ...staffGuard,
  ...approvedDeviceGuard,
  requireAnyPermission('pos.stock_adjust', 'pos.sales_billing', 'erp.manage_inventory'),
  ctrl.releaseReservation
);

// ── Admin Central Device Management Controls ──────────────────────────────────
router.get(
  '/devices',
  auth,
  requireRole(...STAFF_ROLES),
  requireAnyPermission('pos.device_approve', 'erp.manage_pos', 'pos.employee_manage'),
  ctrl.listDevicesEnterprise
);

router.get(
  '/devices/:id',
  auth,
  requireRole(...STAFF_ROLES),
  requireAnyPermission('pos.device_approve', 'erp.manage_pos', 'pos.reports_financial'),
  ctrl.getDeviceDetailEnterprise
);

router.post(
  '/devices/:id/control',
  auth,
  requireRole(...ADMIN_ROLES),
  requireAnyPermission('pos.device_approve', 'erp.manage_pos'),
  ctrl.adminControlDevice
);

// ── Multi-Store Billing Counters ──────────────────────────────────────────────
router.get(
  '/counters',
  auth,
  requireRole(...STAFF_ROLES),
  ctrl.listCounters
);
router.post(
  '/counters',
  auth,
  requireRole(...ADMIN_ROLES, 'store_manager'),
  requireAnyPermission('pos.employee_manage', 'erp.manage_settings'),
  ctrl.createCounter
);
router.put(
  '/counters/:id',
  auth,
  requireRole(...ADMIN_ROLES, 'store_manager'),
  requireAnyPermission('pos.employee_manage', 'erp.manage_settings'),
  ctrl.updateCounter
);

// ── Distribution, Download, Installation & Release Analytics ──────────────────
router.get(
  '/distribution/analytics',
  auth,
  requireRole(...ADMIN_ROLES, 'store_manager', 'auditor'),
  requireAnyPermission('pos.device_approve', 'pos.reports_financial', 'erp.view_reports'),
  ctrl.getDistributionAnalytics
);

router.get('/releases', auth, requireRole(...STAFF_ROLES), ctrl.listReleases);
router.post(
  '/releases',
  auth,
  requireRole(...ADMIN_ROLES),
  requireAnyPermission('pos.settings_business', 'erp.manage_settings'),
  ctrl.publishRelease
);
router.put(
  '/releases/:id',
  auth,
  requireRole(...ADMIN_ROLES),
  requireAnyPermission('pos.settings_business', 'erp.manage_settings'),
  ctrl.updateRelease
);

module.exports = router;

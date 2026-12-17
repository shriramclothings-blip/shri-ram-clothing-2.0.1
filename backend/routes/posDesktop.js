'use strict';

const router = require('express').Router();
const { auth, requireRole, requireAnyPermission } = require('../middleware/auth');
const { verifyPosDevice } = require('../middleware/posDeviceGuard');
const ctrl = require('../controllers/posDesktopController');

const POS_ROLES = ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager', 'cashier', 'accountant', 'employee', 'auditor'];
const MANAGER_ROLES = ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'accountant'];

const posGuard = [auth, requireRole(...POS_ROLES), verifyPosDevice({ requireApproved: true })];
const readGuard = [auth, requireRole(...POS_ROLES), verifyPosDevice({ requireApproved: false })];
const managerGuard = [auth, requireRole(...MANAGER_ROLES), verifyPosDevice({ requireApproved: true })];

// Dashboard & Combined Business Analytics
router.get('/dashboard', ...readGuard, ctrl.getDashboard);

// Central Product Catalog & Barcode Scanner Lookup
router.get('/catalog', ...readGuard, ctrl.getCatalog);
router.get('/lookup/:code', ...readGuard, ctrl.lookupByCode);

// Atomic Unified In-Store Sale (Requires active/approved device if running from Desktop POS)
router.post('/checkout', ...posGuard, requireAnyPermission('pos.sales_billing', 'erp.manage_pos', 'erp.manage_orders'), ctrl.checkoutSale);

// Unified Orders (Online + POS)
router.get('/orders', ...readGuard, ctrl.getOrders);

// Unified Customer Registry & History
router.get('/customers', ...readGuard, ctrl.getCustomers);
router.post('/customers', ...posGuard, ctrl.createCustomer);
router.get('/customers/:id/history', ...readGuard, ctrl.getCustomerHistory);

// Central Invoices (PDF, Email, WhatsApp)
router.get('/invoices/:orderId/pdf', ...readGuard, ctrl.streamInvoicePdf);
router.get('/invoices/:orderId/whatsapp-payload', ...readGuard, ctrl.getPosInvoiceWhatsappPayload);
router.post('/invoices/:orderId/email', ...posGuard, ctrl.sendInvoiceEmail);
router.post('/invoices/:orderId/whatsapp', ...posGuard, ctrl.sendInvoiceWhatsapp);

// Returns & Exchanges (Restricted overrides guarded by managerGuard)
router.get('/returns/lookup', ...readGuard, ctrl.lookupReturnOrder);
router.post('/returns', ...managerGuard, requireAnyPermission('pos.refunds', 'erp.manage_orders'), ctrl.processReturn);

// Cash Register Movements & Summary
router.get('/register/summary', ...readGuard, ctrl.getRegisterSummary);
router.post('/register/movement', ...posGuard, ctrl.registerMovement);

// Offline Sync Batch & Queue Status
router.post('/sync/batch', ...posGuard, ctrl.syncBatch);
router.get('/sync/queue', ...readGuard, ctrl.getSyncQueue);

// Reports & Exports
router.get('/reports', ...readGuard, requireAnyPermission('pos.reports_financial', 'erp.view_reports', 'pos.sales_billing'), ctrl.getReports);
router.get('/reports/export', ...readGuard, ctrl.exportReports);

// Central Settings & Activity Audit Log
router.get('/settings', ...readGuard, ctrl.getSettings);
router.put('/settings/billing-address', ...posGuard, ctrl.updateStoreCounterAddress);
router.get('/activity-logs', ...managerGuard, ctrl.getActivityLogs);

// Dual-Mode POS WhatsApp (Per-Device QR Pairing + System Server Fallback)
router.get('/whatsapp/status', ...readGuard, ctrl.getPosWhatsappStatus);
router.post('/whatsapp/device/connect', ...readGuard, ctrl.connectPosDeviceWhatsapp);
router.post('/whatsapp/device/reset', ...readGuard, ctrl.resetPosDeviceWhatsapp);
router.post('/whatsapp/device/disconnect', ...readGuard, ctrl.disconnectPosDeviceWhatsapp);
router.put('/whatsapp/preferences', ...readGuard, ctrl.updatePosWhatsappPreferences);
router.post('/whatsapp/test', ...readGuard, ctrl.testPosWhatsappSend);
router.post('/whatsapp/logs/record', ...readGuard, ctrl.recordPosWhatsappLog);
router.get('/whatsapp/logs', ...readGuard, ctrl.getPosWhatsappLogs);

module.exports = router;

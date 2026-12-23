'use strict';

const router = require('express').Router();
const { auth, optionalAuth, requireAnyPermission, requireRole } = require('../middleware/auth');
const { createLimiter, erpWriteRateLimit } = require('../middleware/rateLimiter');
const { uploadAvatar } = require('../config/cloudinary');
const ctrl = require('../controllers/idCardController');

const verifyRateLimit = createLimiter({
  windowMs: 60_000,
  max: 120,
  message: 'Too many ID verification requests. Please wait a moment.',
});

const adminOrStaffGuard = [
  auth,
  requireRole(
    'super_admin',
    'admin',
    'business_owner',
    'store_admin',
    'store_manager',
    'cashier',
    'warehouse_manager',
    'accountant',
    'employee'
  ),
];

// Verification routes (QR URL GET supports public safe view via optionalAuth; QR/Barcode POST logs & verifies)
router.post('/verify/qr', verifyRateLimit, optionalAuth, ctrl.verifyByQr);
router.post('/verify/barcode', verifyRateLimit, optionalAuth, ctrl.verifyByBarcode);
router.get('/verify/:token', verifyRateLimit, optionalAuth, ctrl.verifyByTokenGet);

// Dashboard, Settings, Categories & Templates
router.get('/dashboard', ...adminOrStaffGuard, ctrl.getDashboard);
router.get('/settings', ...adminOrStaffGuard, ctrl.getSettings);
router.put('/settings', auth, requireAnyPermission('id_cards.design_templates', 'erp.manage_settings'), ctrl.updateSettings);
router.post('/upload-asset', ...adminOrStaffGuard, uploadAvatar.single('file'), ctrl.uploadAsset);

router.get('/categories', ...adminOrStaffGuard, ctrl.listCategories);
router.post('/categories', auth, requireAnyPermission('id_cards.design_templates', 'id_cards.generate'), ctrl.createCategory);
router.put('/categories/:id', auth, requireAnyPermission('id_cards.design_templates', 'id_cards.generate'), ctrl.updateCategory);

router.get('/templates', ...adminOrStaffGuard, ctrl.listTemplates);
router.post('/templates', auth, requireAnyPermission('id_cards.design_templates'), ctrl.createTemplate);
router.put('/templates/:id', auth, requireAnyPermission('id_cards.design_templates'), ctrl.updateTemplate);
router.delete('/templates/:id', auth, requireAnyPermission('id_cards.design_templates'), ctrl.deleteTemplate);

// Reports & Logs
router.get('/verification-logs', ...adminOrStaffGuard, ctrl.listVerificationLogs);
router.get('/audit-logs', auth, requireAnyPermission('id_cards.view_audit', 'erp.view_audit_logs'), ctrl.listAuditLogs);
router.get('/reports', auth, requireAnyPermission('id_cards.view_reports', 'erp.view_reports'), ctrl.getReports);

// Bulk PDF export
router.post('/bulk-pdf', auth, requireAnyPermission('id_cards.generate', 'erp.manage_pos'), ctrl.exportBulkPdf);

// ID Cards CRUD & Lifecycle & Exports
router.get('/', ...adminOrStaffGuard, ctrl.listIdCards);
router.post('/', erpWriteRateLimit, auth, requireAnyPermission('id_cards.generate', 'erp.manage_pos'), ctrl.createIdCards);
router.get('/:id', ...adminOrStaffGuard, ctrl.getIdCardById);
router.patch('/:id/status', auth, requireAnyPermission('id_cards.approve_revoke', 'erp.manage_users'), ctrl.updateIdCardStatus);
router.post('/:id/replace', erpWriteRateLimit, auth, requireAnyPermission('id_cards.approve_revoke', 'id_cards.generate', 'erp.manage_pos'), ctrl.replaceIdCard);
router.post('/:id/renew', erpWriteRateLimit, auth, requireAnyPermission('id_cards.generate', 'id_cards.approve_revoke'), ctrl.renewIdCard);
router.get('/:id/pdf', ...adminOrStaffGuard, ctrl.exportCardPdf);
router.get('/:id/png', ...adminOrStaffGuard, ctrl.exportCardPng);

module.exports = router;

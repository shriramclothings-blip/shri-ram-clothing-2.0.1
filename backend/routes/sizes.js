'use strict';

const express = require('express');
const router = express.Router();
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/sizeManagementController');

const ADMIN_ROLES = ['admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager'];
const adminGuard = [auth, requireRole(...ADMIN_ROLES)];

// Public storefront endpoints
router.get('/matrix', ctrl.getTenantMatrix);
router.get('/types', ctrl.listSizeTypes);
router.get('/colours', ctrl.listColourPalette);
router.get('/detect', ctrl.detectForCategory);
router.get('/product/:productId', ctrl.getProductSizing);
router.post('/recommend', ctrl.recommendProductSize);

// Barcode / SKU conflict detection & admin-controlled resolution
router.post('/admin/check-barcodes', ...adminGuard, ctrl.checkBarcodeConflicts);
router.post('/admin/resolve-barcode-conflict', ...adminGuard, ctrl.resolveBarcodeConflict);

// Admin Size Templates CRUD & Duplicate
router.get('/admin/templates', ...adminGuard, ctrl.listTemplates);
router.post('/admin/templates', ...adminGuard, ctrl.createTemplate);
router.put('/admin/templates/:id', ...adminGuard, ctrl.updateTemplate);
router.post('/admin/templates/:id/duplicate', ...adminGuard, ctrl.duplicateTemplate);
router.delete('/admin/templates/:id', ...adminGuard, ctrl.deleteTemplate);

// Admin Size Guides CRUD & Duplicate
router.get('/admin/guides', ...adminGuard, ctrl.listGuides);
router.post('/admin/guides', ...adminGuard, ctrl.createGuide);
router.put('/admin/guides/:id', ...adminGuard, ctrl.updateGuide);
router.post('/admin/guides/:id/duplicate', ...adminGuard, ctrl.duplicateGuide);
router.delete('/admin/guides/:id', ...adminGuard, ctrl.deleteGuide);

// Admin Variant Inventory History & Apply Template
router.get('/admin/variants/:variantId/history', ...adminGuard, ctrl.getVariantHistory);
router.get('/admin/product/:productId/history', ...adminGuard, ctrl.getProductInventoryHistory);
router.post('/admin/product/:productId/apply-template', ...adminGuard, ctrl.applyTemplateToProduct);

module.exports = router;

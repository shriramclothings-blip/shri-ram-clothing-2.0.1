'use strict';

const router = require('express').Router();
const { auth, requireAnyPermission, requireRole } = require('../middleware/auth');
const { erpWriteRateLimit } = require('../middleware/rateLimiter');
const { uploadAvatar } = require('../config/cloudinary');
const ctrl = require('../controllers/idCardController');
const commCtrl = require('../controllers/employeeCommController');

const staffGuard = [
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

const commManageGuard = [
  auth,
  requireAnyPermission('id_cards.manage_employees', 'erp.manage_users', 'erp.manage_settings', 'erp.manage_notifications'),
];

// Self-service Employee Notices, Alert Preferences & ID Card Copy (authenticated staff)
router.get('/my-notices', ...staffGuard, commCtrl.getMyNoticesAndPrefs);
router.post('/my-notices/:noticeId/ack', ...staffGuard, commCtrl.acknowledgeNotice);
router.put('/my-comm-preferences', ...staffGuard, commCtrl.updateMyCommPrefs);
router.post('/my-id-card/send', ...staffGuard, commCtrl.sendMyIdCardToSelf);

// Admin Dual-Channel Employee Communications (Email + WhatsApp + Notices + Expiry Alerts)
router.get('/communications/dashboard', ...commManageGuard, commCtrl.getCommDashboard);
router.get('/communications/notices', ...commManageGuard, commCtrl.listNotices);
router.post('/communications/notices', erpWriteRateLimit, ...commManageGuard, commCtrl.publishNotice);
router.post('/communications/direct', erpWriteRateLimit, ...commManageGuard, commCtrl.sendDirectMessage);
router.post('/communications/send-id-card', erpWriteRateLimit, ...commManageGuard, commCtrl.sendEmployeeIdCard);
router.post('/communications/expiry-reminders', erpWriteRateLimit, ...commManageGuard, commCtrl.runExpiryReminders);
router.post('/communications/retry/:logId', erpWriteRateLimit, ...commManageGuard, commCtrl.retryLogEntry);

router.get('/', ...staffGuard, ctrl.listEmployees);
router.post('/check-duplicate', ...staffGuard, ctrl.checkDuplicate);
router.get('/:id', ...staffGuard, ctrl.getEmployeeById);
router.post('/', erpWriteRateLimit, auth, requireAnyPermission('id_cards.manage_employees', 'erp.manage_users', 'erp.manage_pos'), ctrl.createEmployee);
router.put('/:id', erpWriteRateLimit, auth, requireAnyPermission('id_cards.manage_employees', 'erp.manage_users', 'erp.manage_pos'), ctrl.updateEmployee);
router.post('/:id/photo', ...staffGuard, uploadAvatar.single('photo'), ctrl.uploadEmployeePhoto);

module.exports = router;

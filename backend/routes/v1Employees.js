'use strict';

const router = require('express').Router();
const { auth, requireAnyPermission, requireRole } = require('../middleware/auth');
const { erpWriteRateLimit } = require('../middleware/rateLimiter');
const { uploadAvatar } = require('../config/cloudinary');
const ctrl = require('../controllers/idCardController');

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

router.get('/', ...staffGuard, ctrl.listEmployees);
router.post('/check-duplicate', ...staffGuard, ctrl.checkDuplicate);
router.get('/:id', ...staffGuard, ctrl.getEmployeeById);
router.post('/', erpWriteRateLimit, auth, requireAnyPermission('id_cards.manage_employees', 'erp.manage_users', 'erp.manage_pos'), ctrl.createEmployee);
router.put('/:id', erpWriteRateLimit, auth, requireAnyPermission('id_cards.manage_employees', 'erp.manage_users', 'erp.manage_pos'), ctrl.updateEmployee);
router.post('/:id/photo', ...staffGuard, uploadAvatar.single('photo'), ctrl.uploadEmployeePhoto);

module.exports = router;

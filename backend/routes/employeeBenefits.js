'use strict';

const router = require('express').Router();
const { auth, requireAnyPermission, requireRole } = require('../middleware/auth');
const { createLimiter } = require('../middleware/rateLimiter');
const ctrl = require('../controllers/employeeBenefitController');

const verifyRateLimit = createLimiter({
  windowMs: 60_000,
  max: 90,
  message: 'Too many employee verification requests. Please wait a moment.',
});

const posCashierGuard = [
  auth,
  requireRole(
    'super_admin', 'admin', 'business_owner',
    'store_admin', 'store_manager', 'cashier',
    'warehouse_manager', 'accountant'
  ),
  requireAnyPermission('employee_benefits.verify_pos', 'erp.manage_pos', 'erp.manage_users'),
];

router.get('/me', auth, ctrl.getMyPrivilegeProfile);
router.get('/history', auth, ctrl.getMyPrivilegeHistory);
router.post('/calculate', auth, ctrl.calculateDiscount);
router.post('/verify', verifyRateLimit, ...posCashierGuard, ctrl.verifyEmployeeForPos);

module.exports = router;

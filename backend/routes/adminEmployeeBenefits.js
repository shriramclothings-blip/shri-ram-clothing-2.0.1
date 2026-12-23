'use strict';

const router = require('express').Router();
const { auth, requireAnyPermission } = require('../middleware/auth');
const ctrl = require('../controllers/employeeBenefitController');

router.get(
  '/',
  auth,
  requireAnyPermission('employee_benefits.manage', 'employee_benefits.view_reports', 'erp.manage_settings', 'erp.view_reports'),
  ctrl.getAdminOverview
);

router.patch(
  '/settings',
  auth,
  requireAnyPermission('employee_benefits.manage', 'erp.manage_settings'),
  ctrl.updateProgramSettings
);

router.put(
  '/settings',
  auth,
  requireAnyPermission('employee_benefits.manage', 'erp.manage_settings'),
  ctrl.updateProgramSettings
);

router.patch(
  '/employees/:id',
  auth,
  requireAnyPermission('employee_benefits.manage', 'erp.manage_users'),
  ctrl.updateEmployeePrivilege
);

module.exports = router;

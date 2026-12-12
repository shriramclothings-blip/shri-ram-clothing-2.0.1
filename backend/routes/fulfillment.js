/**
 * NOREN Fulfillment Routes  –  /api/fulfillment
 * ─────────────────────────────────────────────────────────────────────────────
 * All routes require authentication.
 * Admin/super_admin required for mutation endpoints.
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const router = require('express').Router();
const { auth, requireRole } = require('../middleware/auth');

const {
  // Order viewing
  getOrderDetail,
  listOrders,
  getOrderBarcode,

  // Pipeline
  advanceStage,
  bulkAdvanceStage,

  // COD
  listCOD,
  recordCODCollection,
  confirmCODCollection,

  // Payment planning
  createPaymentPlan,
  getPaymentPlan,
  recordInstalmentPayment,

  // Manual payment
  markOrderPaid,
  reviewPaymentConfirmation,

  // Notes & activity
  addOrderNote,
  getOrderActivity,

  // Dashboard
  getDashboard,
  listOverdueInstalments,

  // Admin setup
  setupTables,
} = require('../controllers/fulfillmentController');

const admin = [auth, requireRole('admin', 'super_admin', 'business_owner')];
const staff = [auth, requireRole('admin', 'super_admin', 'business_owner', 'staff', 'manager')];

// ── Setup ──────────────────────────────────────────────────────────────────────
router.post('/setup', ...admin, setupTables);

// ── Dashboard ──────────────────────────────────────────────────────────────────
router.get('/dashboard', ...staff, getDashboard);

// ── Orders list & detail ──────────────────────────────────────────────────────
router.get('/orders',           ...staff, listOrders);
router.get('/orders/:orderId',  ...staff, getOrderDetail);

// ── Barcode / QR ──────────────────────────────────────────────────────────────
// ?type=code128|qr|ean13
router.get('/orders/:orderId/barcode', ...staff, getOrderBarcode);

// ── Fulfillment stage pipeline ────────────────────────────────────────────────
router.post('/orders/:orderId/stage', ...admin, advanceStage);
router.post('/bulk/stage',            ...admin, bulkAdvanceStage);

// ── Activity log & notes ──────────────────────────────────────────────────────
router.get('/orders/:orderId/activity',  ...staff, getOrderActivity);
router.post('/orders/:orderId/notes',    ...staff, addOrderNote);

// ── COD collection ────────────────────────────────────────────────────────────
router.get('/cod',                           ...staff, listCOD);
router.post('/cod/:orderId/collect',         ...staff, recordCODCollection);
router.post('/cod/:orderId/confirm',         ...admin, confirmCODCollection);

// ── Payment planning ──────────────────────────────────────────────────────────
router.post('/orders/:orderId/payment-plan',                              ...admin, createPaymentPlan);
router.get('/orders/:orderId/payment-plan',                               ...staff, getPaymentPlan);
router.patch('/orders/:orderId/payment-plan/:instalmentNo',               ...staff, recordInstalmentPayment);
router.get('/payment-plans/overdue',                                      ...staff, listOverdueInstalments);

// ── Manual payment mark & confirmation ───────────────────────────────────────
router.post('/orders/:orderId/mark-paid',          ...admin, markOrderPaid);
router.patch('/payments/:confirmationId/confirm',  ...admin, reviewPaymentConfirmation);

module.exports = router;

// ═══════════════════════════════════════════════════════════════════════════════
// SHIPMENT PORTAL ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

const router = require('express').Router();
const { auth, requireRole } = require('../middleware/auth');
const shipmentPortalController = require('../controllers/shipmentPortalController');
const courierPortalController = require('../controllers/courierPortalController');
const warehousePortalController = require('../controllers/warehousePortalController');
const returnsPortalController = require('../controllers/returnsPortalController');
const reportsPortalController = require('../controllers/reportsPortalController');

// All routes require authentication
router.use(auth);

// ─── Dashboard ─────────────────────────────────────────────────────────────────
router.get('/dashboard/stats', shipmentPortalController.getDashboardStats);

// ─── Orders ────────────────────────────────────────────────────────────────────
router.get('/orders', shipmentPortalController.getOrders);
router.get('/orders/:id', shipmentPortalController.getOrderDetails);

// ─── Shipments ─────────────────────────────────────────────────────────────────
router.get('/shipments', shipmentPortalController.getShipments);
router.get('/shipments/:id', shipmentPortalController.getShipmentDetails);
router.post('/shipments', shipmentPortalController.createShipment);

// ─── Couriers ─────────────────────────────────────────────────────────────────
router.get('/couriers', courierPortalController.getCouriers);
router.get('/couriers/:id', courierPortalController.getCourierDetails);
router.post('/couriers', requireRole('admin', 'super_admin'), courierPortalController.createCourier);
router.put('/couriers/:id', requireRole('admin', 'super_admin'), courierPortalController.updateCourier);

// ─── Manual Booking & Status ──────────────────────────────────────────────────
router.post('/bookings/manual', courierPortalController.manualBooking);
router.patch('/shipments/:id/status', courierPortalController.updateShipmentStatus);
router.post('/shipments/:id/cancel', requireRole('admin', 'super_admin', 'shipment_manager'), courierPortalController.cancelShipment);

// ─── Warehouse ────────────────────────────────────────────────────────────────
router.get('/warehouses', warehousePortalController.getWarehouses);
router.get('/warehouse/dashboard', warehousePortalController.getWarehouseDashboard);

// ─── Packing ──────────────────────────────────────────────────────────────────
router.post('/packing/start', warehousePortalController.startPacking);
router.post('/packing/:id/complete', warehousePortalController.completePacking);

// ─── Dispatch ─────────────────────────────────────────────────────────────────
router.get('/dispatch/manifests', warehousePortalController.getManifests);
router.post('/dispatch/manifests', warehousePortalController.createManifest);
router.post('/dispatch/manifests/:id/confirm-pickup', warehousePortalController.confirmPickup);

// ─── Returns & RTO ────────────────────────────────────────────────────────────
router.get('/returns', returnsPortalController.getReturns);
router.get('/returns/:id', returnsPortalController.getReturnDetails);
router.post('/returns', returnsPortalController.createReturn);
router.post('/returns/:id/approval', requireRole('admin', 'super_admin', 'shipment_manager', 'delivery_coordinator'), returnsPortalController.updateReturnApproval);
router.post('/returns/:id/receive', requireRole('admin', 'super_admin', 'warehouse_manager'), returnsPortalController.receiveReturn);
router.get('/rto', returnsPortalController.getRTOs);

// ─── Staff ────────────────────────────────────────────────────────────────────
router.get('/staff', returnsPortalController.getStaff);
router.post('/staff', requireRole('admin', 'super_admin'), returnsPortalController.createStaff);
router.put('/staff/:id', requireRole('admin', 'super_admin'), returnsPortalController.updateStaff);

// ─── Reports ──────────────────────────────────────────────────────────────────
router.get('/reports/shipments', reportsPortalController.getShipmentReport);
router.get('/reports/courier-performance', reportsPortalController.getCourierPerformanceReport);
router.get('/reports/cod', reportsPortalController.getCODReport);
router.get('/reports/export', reportsPortalController.exportCSV);

// ─── Search ────────────────────────────────────────────────────────────────────
router.get('/search', reportsPortalController.globalSearch);

module.exports = router;

/**
 * Invoice Routes
 * Handles all invoice-related endpoints
 */

const express = require('express');
const router = express.Router();
const { 
  downloadInvoice,
  emailInvoice,
  whatsappInvoice,
  getInvoicePublic,
  lookupInvoicePublic,
  verifyInvoicePublic,
  downloadInvoiceByToken,
  adminSearchInvoice,
  adminGetAllInvoices,
  adminDownloadInvoice,
  adminSendInvoice,
  adminGetInvoiceStats,
  adminUpdateCompanySettings,
  adminGetCompanySettings,
  adminUpdatePaymentStatus
} = require('../controllers/invoiceController');
const { auth, requireRole } = require('../middleware/auth');
const { getOrderBarcode } = require('../controllers/fulfillmentController');

// Admin-only middleware
const adminOnly = requireRole('admin', 'super_admin', 'business_owner');

// ══════════════════════════════════════════════════════════════════════════════
// PUBLIC ROUTES (No authentication required - for QR code access)
// ══════════════════════════════════════════════════════════════════════════════

// Lookup invoice by Invoice No, Bill No, Order ID, or Token (Online + POS)
router.get('/public/lookup', lookupInvoicePublic);

// Verify invoice authenticity publicly
router.post('/verify', verifyInvoicePublic);

// Get invoice details by token or invoice/bill number (for frontend display)
router.get('/public/:token', getInvoicePublic);

// Download invoice PDF by token or invoice/bill number
router.get('/public/:token/download', downloadInvoiceByToken);

// ══════════════════════════════════════════════════════════════════════════════
// USER ROUTES (Authentication required)
// ══════════════════════════════════════════════════════════════════════════════

// Download invoice PDF for user's order
router.get('/download/:orderId', auth, downloadInvoice);

// Email invoice to user
router.post('/email/:orderId', auth, emailInvoice);

// Send invoice via WhatsApp
router.post('/whatsapp/:orderId', auth, whatsappInvoice);

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN ROUTES (Admin authentication required)
// ══════════════════════════════════════════════════════════════════════════════

// Get all invoices with filters and pagination
router.get('/admin/all', auth, adminOnly, adminGetAllInvoices);

// Search invoice by invoice number
router.get('/admin/search/:invoiceNumber', auth, adminOnly, adminSearchInvoice);

// Download invoice PDF (admin)
router.get('/admin/download/:orderId', auth, adminOnly, adminDownloadInvoice);

// Send invoice to customer (admin)
router.post('/admin/send/:orderId', auth, adminOnly, adminSendInvoice);

// Get invoice statistics
router.get('/admin/stats', auth, adminOnly, adminGetInvoiceStats);

// Company settings management
router.get('/admin/settings', auth, adminOnly, adminGetCompanySettings);
router.put('/admin/settings', auth, adminOnly, adminUpdateCompanySettings);

// Update payment status (mark COD as paid/unpaid)
router.put('/admin/payment-status/:orderId', auth, adminOnly, adminUpdatePaymentStatus);

// Invoice barcode / QR code (?type=code128|qr|ean13) — admin/staff
router.get('/admin/barcode/:orderId', auth, requireRole('admin', 'super_admin', 'business_owner', 'staff', 'manager'), getOrderBarcode);

module.exports = router;

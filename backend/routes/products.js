const router = require('express').Router();
const { auth, requireRole } = require('../middleware/auth');
const { uploadProduct } = require('../config/cloudinary');
const {
  getProducts, getProduct, createProduct, updateProduct, deleteProduct,
  addReview, getProductReviews, getCategories, deleteProductImage, setPrimaryImage, addProductImages,
  getAdminReviews, exportReviews, updateReview, deleteReview, getReviewStats,
} = require('../controllers/productController');

router.get('/categories', getCategories);
router.get('/', getProducts);

// Admin review management
const tenantAdminRoles = ['admin', 'super_admin', 'business_owner', 'store_admin'];
router.get('/admin/reviews/export', auth, requireRole(...tenantAdminRoles), exportReviews);
router.get('/admin/reviews', auth, requireRole(...tenantAdminRoles), getAdminReviews);
router.get('/admin/reviews/stats', auth, requireRole(...tenantAdminRoles), getReviewStats);
router.put('/admin/reviews/:reviewId', auth, requireRole(...tenantAdminRoles), updateReview);
router.delete('/admin/reviews/:reviewId', auth, requireRole(...tenantAdminRoles), deleteReview);

router.get('/:id/reviews', getProductReviews);
router.get('/:id', getProduct);
// Create product — POST /products (no id)
router.post('/', auth, requireRole('seller', 'admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager'), uploadProduct.any(), createProduct);
router.put('/:id', auth, uploadProduct.any(), updateProduct);
router.delete('/:id', auth, deleteProduct);
router.post('/:id/reviews', auth, uploadProduct.single('review_image'), addReview);

// Image management
router.post('/:id/images', auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager'), uploadProduct.any(), addProductImages);
router.delete('/:id/images/:imageId', auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager'), deleteProductImage);
router.put('/:id/images/:imageId/primary', auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin', 'store_manager', 'inventory_manager'), setPrimaryImage);

module.exports = router;

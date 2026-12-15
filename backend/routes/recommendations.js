const router = require('express').Router();
const { auth, optionalAuth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/fashionRecommendationController');

const guard = [auth, requireRole('admin', 'super_admin')];

// Public / Customer Discovery Endpoints
router.get('/product/:productId/section/:sectionKey', optionalAuth, ctrl.getSectionPaginated);
router.get('/product/:productId',                     optionalAuth, ctrl.getProductRecs);
router.get('/outfits/:productId',                     optionalAuth, ctrl.getOutfits);
router.post('/outfits/price-preview',                 optionalAuth, ctrl.previewOutfitPrice);
router.post('/outfits/add-to-cart',                   auth,         ctrl.addOutfitBundleToCart);
router.get('/personalized',                           optionalAuth, ctrl.getPersonalized);
router.post('/track',                                 optionalAuth, ctrl.trackEvent);
router.delete('/history',                             optionalAuth, ctrl.clearHistory);

// Admin Merchandising, Rules & Analytics Endpoints
router.get('/admin/config',                           ...guard, ctrl.getConfig);
router.put('/admin/config',                           ...guard, ctrl.updateConfig);

router.get('/admin/products',                         ...guard, ctrl.listAdminProductsAttributes);
router.put('/admin/products/:productId/attributes',   ...guard, ctrl.updateProductAttributes);
router.post('/admin/products/auto-classify',          ...guard, ctrl.autoClassifyProducts);

router.get('/admin/relationships',                    ...guard, ctrl.getRelationships);
router.post('/admin/relationships',                   ...guard, ctrl.createRelationship);
router.delete('/admin/relationships/:id',             ...guard, ctrl.removeRelationship);

router.get('/admin/outfits',                          ...guard, ctrl.listOutfits);
router.post('/admin/outfits',                         ...guard, ctrl.saveOutfit);
router.put('/admin/outfits/:id',                      ...guard, ctrl.saveOutfit);
router.delete('/admin/outfits/:id',                   ...guard, ctrl.deleteOutfit);

router.get('/admin/combo-discounts',                  ...guard, ctrl.listComboDiscounts);
router.post('/admin/combo-discounts',                 ...guard, ctrl.saveComboDiscount);
router.put('/admin/combo-discounts/:id',              ...guard, ctrl.saveComboDiscount);
router.delete('/admin/combo-discounts/:id',           ...guard, ctrl.deleteComboDiscount);

router.get('/admin/analytics',                        ...guard, ctrl.getAnalytics);

module.exports = router;

const router = require('express').Router();
const { auth, optionalAuth, requireRole } = require('../middleware/auth');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const { cloudinary, resolveTenantFolder } = require('../config/cloudinary');
const hp = require('../controllers/homepageController');

const guard = [auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin')];

// Cloudinary storage for banners (images + videos) — strictly tenant-scoped
const bannerStorage = new CloudinaryStorage({
  cloudinary,
  params: (req, file) => {
    const isVideo = file.mimetype.startsWith('video/');
    return {
      folder: resolveTenantFolder(req, 'banners'),
      resource_type: isVideo ? 'video' : 'image',
      allowed_formats: isVideo ? ['mp4','mov','webm'] : ['jpg','jpeg','png','webp'],
      transformation: isVideo ? [] : [{ quality: 'auto', fetch_format: 'auto' }],
    };
  },
});

// Cloudinary storage for reels (videos + thumbnails) — strictly tenant-scoped
const reelStorage = new CloudinaryStorage({
  cloudinary,
  params: (req, file) => ({
    folder: resolveTenantFolder(req, 'reels'),
    resource_type: file.mimetype.startsWith('video') ? 'video' : 'image',
    allowed_formats: file.mimetype.startsWith('video') ? ['mp4','mov','webm'] : ['jpg','jpeg','png','webp'],
  }),
});

const uploadBanner = multer({ storage: bannerStorage, limits: { fileSize: 200 * 1024 * 1024 } })
  .fields([{ name: 'desktop', maxCount: 1 }, { name: 'mobile', maxCount: 1 }, { name: 'video', maxCount: 1 }]);

const uploadReel = multer({ storage: reelStorage, limits: { fileSize: 100 * 1024 * 1024 } })
  .fields([{ name: 'video', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]);

// ── Public routes (homepage reads) ───────────────────────────────────────────
router.get('/banners',      hp.getActiveBanners);
router.get('/mid-banners',  hp.getActiveMidBanners);
router.get('/sections',     optionalAuth, hp.getActiveSections);
router.get('/reels',    hp.getActiveReels);
router.get('/settings', optionalAuth, hp.getSettings);

// ── Admin routes ──────────────────────────────────────────────────────────────
// Banners
router.get('/admin/banners',           ...guard, hp.getBanners);
router.post('/admin/banners',          ...guard, uploadBanner, hp.createBanner);
router.put('/admin/banners/reorder',   ...guard, hp.reorderBanners);
router.put('/admin/banners/:id',       ...guard, uploadBanner, hp.updateBanner);
router.delete('/admin/banners/:id',    ...guard, hp.deleteBanner);

// Sections
router.get('/admin/sections',              ...guard, hp.getSections);
router.post('/admin/sections',             ...guard, hp.createSection);
router.post('/admin/sections/:id/duplicate', ...guard, hp.duplicateSectionCtrl);
router.put('/admin/sections/reorder',      ...guard, hp.reorderSections);
router.put('/admin/sections/:id',          ...guard, hp.updateSection);
router.delete('/admin/sections/:id',       ...guard, hp.deleteSection);

// Visual Builder Draft / Publish Workflow
router.get('/admin/builder',               ...guard, hp.getBuilderStateCtrl);
router.put('/admin/builder/draft',         ...guard, hp.saveBuilderDraftCtrl);
router.post('/admin/builder/publish',      ...guard, hp.publishBuilderDraftCtrl);
router.post('/admin/builder/discard',      ...guard, hp.discardBuilderDraftCtrl);

// Reels
router.get('/admin/reels',             ...guard, hp.getReels);
router.post('/admin/reels',            ...guard, uploadReel, hp.createReel);
router.put('/admin/reels/:id',         ...guard, uploadReel, hp.updateReel);
router.delete('/admin/reels/:id',      ...guard, hp.deleteReel);

// Settings
router.get('/admin/settings',          ...guard, hp.getSettings);
router.put('/admin/settings',          ...guard, hp.updateSettings);

// Category Settings (public read so frontend can apply globally)
router.get('/category-settings',       hp.getCategorySettings);
router.get('/admin/category-settings', ...guard, hp.getCategorySettings);
router.put('/admin/category-settings', ...guard, hp.updateCategorySettings);

// Newsletter — delegate to dedicated newsletter controller
const { subscribe: newsletterSubscribe } = require('../controllers/newsletterController');
router.post('/newsletter', newsletterSubscribe);

module.exports = router;

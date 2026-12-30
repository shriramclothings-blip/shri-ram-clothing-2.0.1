const router = require('express').Router();
const { auth, requireRole } = require('../middleware/auth');
const { uploadProduct } = require('../config/cloudinary');
const admin = require('../controllers/adminController');
const { updateProduct, deleteProduct: deleteProductCtrl } = require('../controllers/productController');
const { pool } = require('../config/db');
const bcrypt = require('bcryptjs');
const { getTrackingLinkAnalytics } = require('../controllers/orderTrackingController');

const guard = [auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin')];

// ── Order tracking link analytics ────────────────────────────────────────────
router.get('/orders/:orderId/tracking-analytics', ...guard, getTrackingLinkAnalytics);

// ── Bootstrap super admin (no auth — protected by ADMIN_SECRET_KEY) ──────────
router.post('/bootstrap-admin', async (req, res) => {
    try {
        const { secret } = req.body;
        const expected = process.env.ADMIN_SECRET_KEY || 'noren_admin_secret_2024';
        if (secret !== expected) {
            return res.status(403).json({ message: 'Invalid secret' });
        }

        // 1. Ensure otp_codes table exists
        await pool.query(`
            CREATE TABLE IF NOT EXISTS otp_codes (
                id SERIAL PRIMARY KEY,
                phone_number VARCHAR(20) NOT NULL,
                otp_code VARCHAR(10) NOT NULL,
                purpose VARCHAR(50) NOT NULL,
                expires_at TIMESTAMP NOT NULL,
                attempts INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(phone_number, purpose)
            );
            CREATE INDEX IF NOT EXISTS idx_otp_phone_purpose ON otp_codes(phone_number, purpose);
            CREATE INDEX IF NOT EXISTS idx_otp_expires ON otp_codes(expires_at);
        `);

        // 2. Ensure wa_instances table exists
        await pool.query(`
            CREATE TABLE IF NOT EXISTS wa_instances (
                id SERIAL PRIMARY KEY,
                instance_name VARCHAR(100) UNIQUE NOT NULL,
                phone_number VARCHAR(20),
                status VARCHAR(20) DEFAULT 'disconnected',
                qr_code TEXT,
                session_data JSONB,
                is_active BOOLEAN DEFAULT true,
                is_default BOOLEAN DEFAULT false,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 3. Ensure wa_message_logs table exists
        await pool.query(`
            CREATE TABLE IF NOT EXISTS wa_message_logs (
                id SERIAL PRIMARY KEY,
                instance_id INTEGER,
                template_id INTEGER,
                message_type VARCHAR(50) NOT NULL,
                recipient_phone VARCHAR(20) NOT NULL,
                recipient_name VARCHAR(200),
                message_content TEXT NOT NULL,
                status VARCHAR(30) DEFAULT 'pending',
                error_message TEXT,
                retry_count INTEGER DEFAULT 0,
                sent_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 4. Ensure order tracking tables exist
        await pool.query(`
            CREATE TABLE IF NOT EXISTS src_order_tracking_links (
                id SERIAL PRIMARY KEY,
                order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE NOT NULL,
                token VARCHAR(64) UNIQUE NOT NULL,
                utm_slug VARCHAR(20),
                total_views INTEGER DEFAULT 0,
                unique_views INTEGER DEFAULT 0,
                last_viewed_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_otl_order_id ON src_order_tracking_links(order_id);
            CREATE INDEX IF NOT EXISTS idx_otl_token    ON src_order_tracking_links(token);

            CREATE TABLE IF NOT EXISTS src_order_tracking_views (
                id SERIAL PRIMARY KEY,
                tracking_link_id INTEGER REFERENCES src_order_tracking_links(id) ON DELETE CASCADE,
                order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
                ip_address VARCHAR(60),
                device_type VARCHAR(30),
                browser VARCHAR(80),
                os VARCHAR(80),
                referer TEXT,
                city VARCHAR(100),
                country VARCHAR(80),
                viewed_at TIMESTAMP DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_otv_link_id  ON src_order_tracking_views(tracking_link_id);
            CREATE INDEX IF NOT EXISTS idx_otv_order_id ON src_order_tracking_views(order_id);
        `);

        // 5. Ensure super admin exists
        const email    = process.env.ADMIN_EMAIL    || 'admin@norenfashion.in';
        const password = process.env.ADMIN_PASSWORD || 'Noren@Admin2024';
        const hash = await bcrypt.hash(password, 10);
        const result = await pool.query(
            `INSERT INTO src_users (name, email, password, role, phone)
             VALUES ('NOREN Admin', $1, $2, 'super_admin', '+919999999999')
             ON CONFLICT (email) DO UPDATE
               SET password = $2, role = 'super_admin'
             RETURNING id, email, role`,
            [email, hash]
        );
        const u = result.rows[0];
        console.log(`✅ Bootstrap complete: admin=${u.email} id=${u.id}`);
        res.json({ success: true, id: u.id, email: u.email, role: u.role, tables: ['otp_codes', 'wa_instances', 'wa_message_logs', 'src_order_tracking_links', 'src_order_tracking_views'] });
    } catch (e) {
        console.error('Bootstrap error:', e.message);
        res.status(500).json({ message: e.message });
    }
});

router.get('/stats', ...guard, admin.getStats);
router.get('/analytics', ...guard, admin.getAnalytics);
router.get('/analytics/export', ...guard, admin.exportAnalytics);
router.get('/users', ...guard, admin.getUsers);
router.get('/users/stats', ...guard, admin.getUserStats);
router.get('/users/export', ...guard, admin.exportUsers);
router.get('/users/free-delivery', ...guard, admin.getFreeDeliveryUsers);
router.get('/users/:id', ...guard, admin.getUserDetail);
router.put('/users/:id/ban', ...guard, admin.banUser);
router.put('/users/:id/free-delivery', ...guard, admin.setFreeDelivery);
router.post('/users/:id/notify', ...guard, admin.sendUserNotification);
router.delete('/users/:id', ...guard, admin.deleteUser);
router.get('/products', ...guard, admin.getAdminProducts);
// Full product update (title, price, images, colours, sizes/variants) — uses productController
router.put('/products/:id', ...guard, uploadProduct.any(), updateProduct);
router.delete('/products/:id', ...guard, admin.deleteAdminProduct);
router.get('/orders', ...guard, admin.getAdminOrders);
router.put('/orders/:id/status', ...guard, admin.updateOrderStatus);
router.get('/categories', ...guard, admin.getAdminCategories);
router.post('/categories', ...guard, uploadProduct.single('image'), admin.createCategory);
router.put('/categories/:id', ...guard, uploadProduct.single('image'), admin.updateCategory);
router.delete('/categories/:id', ...guard, admin.deleteCategory);
router.get('/coupons', ...guard, admin.getCoupons);
router.post('/coupons', ...guard, admin.createCoupon);
router.put('/coupons/:id/toggle', ...guard, admin.toggleCoupon);
router.delete('/coupons/:id', ...guard, admin.deleteCoupon);
router.get('/logs', ...guard, admin.getActivityLogs);

// ── Customer Queries ──────────────────────────────────────────────────────────
const cloud = require('../controllers/adminCloudController');
const q = require('../controllers/queryController');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const { cloudinary, resolveTenantFolder } = require('../config/cloudinary');
const attachStorage = new CloudinaryStorage({ cloudinary, params: async (req) => ({ folder: resolveTenantFolder(req, 'attachments'), allowed_formats: ['jpg','jpeg','png','pdf','webp'], transformation: [{ quality: 'auto' }] }) });
const uploadAttach = multer({ storage: attachStorage, limits: { fileSize: 5 * 1024 * 1024 } });

const buildResourceFolder = (mimetype) => {
  if (mimetype.startsWith('image/')) return 'admin-cloud/images';
  if (mimetype.startsWith('video/')) return 'admin-cloud/videos';
  if (mimetype.startsWith('audio/')) return 'admin-cloud/audio';
  if (mimetype === 'application/pdf') return 'admin-cloud/documents';
  if (mimetype.includes('word') || mimetype.includes('excel') || mimetype.includes('spreadsheet') || mimetype.includes('text') || mimetype.includes('json')) return 'admin-cloud/documents';
  if (mimetype.includes('zip') || mimetype.includes('rar') || mimetype.includes('compressed')) return 'admin-cloud/backups';
  return 'admin-cloud/private';
};

const adminCloudStorage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => ({
    folder: buildResourceFolder(file.mimetype),
    allowed_formats: ['jpg','jpeg','png','webp','gif','mp4','mov','mkv','pdf','doc','docx','xls','xlsx','csv','txt','json','zip','rar','mp3','wav','ogg'],
    resource_type: 'auto',
    type: 'authenticated',
    transformation: [{ quality: 'auto', fetch_format: 'auto' }],
  }),
});
const uploadCloud = multer({ storage: adminCloudStorage, limits: { fileSize: 200 * 1024 * 1024 } });

// Public
router.post('/queries', uploadAttach.single('attachment'), q.submitQuery);
router.get('/queries/track', q.trackQuery);
// Admin
router.get('/queries',          ...guard, q.getQueries);
router.get('/queries/stats',    ...guard, q.getQueryStats);
router.get('/queries/export',   ...guard, q.exportQueries);
router.get('/queries/:id',      ...guard, q.getQuery);
router.put('/queries/:id',      ...guard, q.updateQuery);
router.post('/queries/:id/reply', ...guard, q.replyQuery);
router.delete('/queries/:id',   ...guard, q.deleteQuery);

// Admin cloud storage
router.get('/cloud/folders', ...guard, cloud.getFolders);
router.post('/cloud/folders', ...guard, cloud.createFolder);
router.put('/cloud/folders/:id', ...guard, cloud.updateFolder);
router.get('/cloud/files', ...guard, cloud.listFiles);
router.post('/cloud/files/upload', ...guard, uploadCloud.array('files', 20), cloud.uploadFiles);
router.get('/cloud/files/:id', ...guard, cloud.getFile);
router.get('/cloud/files/:id/secure-url', ...guard, cloud.getSecureUrl);
router.put('/cloud/files/:id', ...guard, cloud.updateFile);
router.delete('/cloud/files/:id', ...guard, cloud.trashFile);
router.put('/cloud/files/:id/restore', ...guard, cloud.restoreFile);
router.get('/cloud/analytics', ...guard, cloud.getAnalytics);
router.get('/cloud/upload-signature', ...guard, cloud.getUploadSignature);
router.get('/cloud/library', ...guard, cloud.getUnifiedLibrary);
router.delete('/cloud/library/:id', ...guard, cloud.deleteLibraryAsset);

// ── Account Recovery (admin-side) ────────────────────────────────────────────
const recovery = require('../controllers/adminRecoveryController');

// Stats
router.get('/recovery/stats',                      ...guard, recovery.getRecoveryStats);
// Per-user actions
router.post('/recovery/users/:id/force-reset',     ...guard, recovery.forceResetPassword);
router.post('/recovery/users/:id/send-otp',        ...guard, recovery.sendRecoveryOTP);
router.post('/recovery/users/:id/generate-link',   ...guard, recovery.generateRecoveryLink);
router.post('/recovery/users/:id/generate-key',    ...guard, recovery.generateRecoveryKey);
router.get('/recovery/users/:id/keys',             ...guard, recovery.listRecoveryKeys);
// Key management
router.delete('/recovery/keys/:keyId',             ...guard, recovery.revokeRecoveryKey);
// Recovery queries (public submit + admin manage)
router.post('/recovery/query',                             recovery.submitRecoveryQuery);  // public
router.get('/recovery/queries',                    ...guard, recovery.listRecoveryQueries);
router.put('/recovery/queries/:qid',               ...guard, recovery.updateRecoveryQuery);

module.exports = router;

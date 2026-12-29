'use strict';

const express = require('express');
const multer = require('multer');
const { auth, requireRole } = require('../middleware/auth');
const { sanitize } = require('../middleware/sanitize');
const { createLimiter } = require('../middleware/rateLimiter');
const { requirePrivateFileTables } = require('../services/privateFileMigration');
const adminCtrl = require('../controllers/privateFileAdminController');
const publicCtrl = require('../controllers/privateFilePublicController');

// Only authorized administrators may access Private File Collection admin APIs
const adminGuard = [auth, requireRole('admin', 'super_admin', 'business_owner', 'store_admin')];

// Dedicated rate limiters (Redis-backed with in-memory fallback)
const publicReadLimit = createLimiter({
  windowMs: 60_000,
  max: 60,
  message: 'Too many requests. Please wait a minute and try again.',
});
const publicAuthLimit = createLimiter({
  windowMs: 60_000,
  max: 10,
  message: 'Too many password attempts. Please wait a minute and try again.',
});
const publicUploadLimit = createLimiter({
  windowMs: 60_000,
  max: 40,
  message: 'Upload rate limit exceeded. Please wait briefly before uploading again.',
});

// Memory multer for strict pre-storage validation (magic bytes + MIME + malware scan)
const directUploadMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 200 * 1024 * 1024, // Hard outer safety cap; per-request limit enforced inside controller
    files: 20,
  },
});

const chunkUploadMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 12 * 1024 * 1024, // Each chunk <= 12 MB
    files: 1,
  },
});

function handleMulter(middleware) {
  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ message: 'Uploaded file exceeds the maximum allowed upload size.' });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ message: 'Too many files selected in a single batch.' });
      }
      return res.status(400).json({ message: err.message || 'Invalid file upload payload.' });
    });
  };
}

// ── Admin Router (/api/admin/private-files) ──────────────────────────────────
const adminRouter = express.Router();
adminRouter.use(...adminGuard, sanitize, requirePrivateFileTables);

adminRouter.get('/overview', adminCtrl.getOverview);
adminRouter.get('/requests', adminCtrl.listRequests);
adminRouter.post('/requests', adminCtrl.createRequest);
adminRouter.get('/requests/:id', adminCtrl.getRequestDetail);
adminRouter.patch('/requests/:id', adminCtrl.updateRequest);
adminRouter.delete('/requests/:id', adminCtrl.deleteRequest);
adminRouter.post('/requests/:id/link-action', adminCtrl.linkAction);
adminRouter.get('/requests/:id/qr', adminCtrl.getQrCode);
adminRouter.post('/requests/:id/send-email', adminCtrl.sendCustomerLinkEmail);
adminRouter.post('/requests/:id/request-more', adminCtrl.requestMoreDocuments);
adminRouter.get('/requests/:id/download-all', adminCtrl.downloadRequestZip);

adminRouter.get('/files', adminCtrl.listAllFiles);
adminRouter.patch('/files/:fileId', adminCtrl.updateFile);
adminRouter.delete('/files/:fileId', adminCtrl.deleteFile);

adminRouter.get('/templates', adminCtrl.listTemplates);
adminRouter.post('/templates', adminCtrl.createTemplate);
adminRouter.delete('/templates/:id', adminCtrl.deleteTemplate);

adminRouter.get('/storage', adminCtrl.getStorageAnalytics);
adminRouter.post('/storage/purge', adminCtrl.purgeExpiredFiles);

adminRouter.get('/settings', adminCtrl.getSettings);
adminRouter.put('/settings', adminCtrl.updateSettings);

// ── Customer Token-Based Upload Router (/api/public-upload) ──────────────────
const publicRouter = express.Router();
publicRouter.use(requirePrivateFileTables);

publicRouter.get('/:token', publicReadLimit, publicCtrl.getUploadContext);
publicRouter.post('/:token/unlock', publicAuthLimit, publicCtrl.unlockWithPassword);
publicRouter.post(
  '/:token/upload',
  publicUploadLimit,
  handleMulter(directUploadMulter.array('files', 20)),
  publicCtrl.uploadFiles
);
publicRouter.post('/:token/upload/init', publicUploadLimit, publicCtrl.initChunkedUpload);
publicRouter.post(
  '/:token/upload/:uploadId/chunk',
  publicUploadLimit,
  handleMulter(chunkUploadMulter.single('chunk')),
  publicCtrl.uploadChunk
);
publicRouter.post('/:token/upload/:uploadId/complete', publicUploadLimit, publicCtrl.completeChunkedUpload);
publicRouter.delete('/:token/files/:fileId', publicUploadLimit, publicCtrl.removePendingFile);
publicRouter.post('/:token/submit', publicUploadLimit, publicCtrl.submitBatch);

// ── Signed Stream Router (/api/private-files) ────────────────────────────────
const streamRouter = express.Router();
streamRouter.get('/stream/:fileId', publicReadLimit, requirePrivateFileTables, publicCtrl.streamSignedFile);

module.exports = { adminRouter, publicRouter, streamRouter };

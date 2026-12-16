'use strict';

const router = require('express').Router();
const ctrl = require('../controllers/posEnterpriseController');

// Public software distribution & auto-update endpoints (strictly separated from device installation)
router.get('/latest', ctrl.getLatestReleasePublic);
router.post('/ci-publish', ctrl.ciPublishRelease);

// electron-updater generic HTTP feed (serves latest.yml, .blockmap, and .exe)
router.get('/feed/latest.yml', ctrl.getUpdateFeedYml);
router.get('/feed/:filename', ctrl.serveUpdateFeedFile);

// Browser & Admin .EXE downloads (URL includes optional .exe filename so browsers always save with .exe)
router.get('/download/:id/:filename', ctrl.downloadReleaseTracked);
router.get('/download/:id', ctrl.downloadReleaseTracked);

module.exports = router;

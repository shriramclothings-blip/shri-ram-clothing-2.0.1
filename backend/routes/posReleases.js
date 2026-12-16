'use strict';

const router = require('express').Router();
const ctrl = require('../controllers/posEnterpriseController');

// Public software distribution & auto-update endpoints (strictly separated from device installation)
router.get('/latest', ctrl.getLatestReleasePublic);
router.get('/download/:id', ctrl.downloadReleaseTracked);

module.exports = router;

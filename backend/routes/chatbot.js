'use strict';

const express = require('express');
const router = express.Router();
const { chat, getSuggestions, sendProductEmail, placeAIOrder, getMyAddresses } = require('../controllers/chatbotController');
const { chatTenant, getTenantSuggestions } = require('../services/tenantChatbotService');
const { auth, optionalAuth } = require('../middleware/auth');

const isNonPrimaryTenant = (req) =>
  req.tenant?.tenant_key && req.tenant.tenant_key !== 'shri_ram' && req.tenant.business_slug !== 'shriramclothings';

/**
 * POST /api/chatbot/chat
 * Tenant-routed AI assistant:
 *   - shri_ram -> legacy Shri Ram Clothings chatbot (unchanged)
 *   - shiv_novelty_nx & future tenants -> strictly isolated tenantChatbotService
 */
router.post('/chat', optionalAuth, (req, res, next) => {
  if (isNonPrimaryTenant(req)) return chatTenant(req, res, next);
  return chat(req, res, next);
});

/**
 * GET /api/chatbot/suggestions
 * Quick suggestions, popular products, and categories scoped to the resolved tenant.
 */
router.get('/suggestions', (req, res, next) => {
  if (isNonPrimaryTenant(req)) return getTenantSuggestions(req, res, next);
  return getSuggestions(req, res, next);
});

/**
 * POST /api/chatbot/send-product-email
 */
router.post('/send-product-email', optionalAuth, sendProductEmail);

/**
 * POST /api/chatbot/place-order
 */
router.post('/place-order', auth, placeAIOrder);

/**
 * GET /api/chatbot/my-addresses
 */
router.get('/my-addresses', auth, getMyAddresses);

module.exports = router;

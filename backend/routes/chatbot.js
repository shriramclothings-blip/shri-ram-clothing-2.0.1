'use strict';

const express = require('express');
const router = express.Router();
const { chat, getSuggestions, sendProductEmail, placeAIOrder, getMyAddresses } = require('../controllers/chatbotController');
const { auth, optionalAuth } = require('../middleware/auth');

/**
 * POST /api/chatbot/chat
 * Main chatbot endpoint — handles customer messages.
 * Uses optionalAuth so logged-in users get user_context automatically injected
 * by the middleware, while guests still work.
 * Body: { message: string, conversation_history: array, user_context?: object }
 */
router.post('/chat', chat);

/**
 * GET /api/chatbot/suggestions
 * Quick suggestions, popular products, and categories.
 */
router.get('/suggestions', getSuggestions);

/**
 * POST /api/chatbot/send-product-email
 * Send complete product catalog or specific product details via email.
 * Body: { email: string, customerName?: string, productQuery?: string, isSpecificProduct?: boolean }
 */
router.post('/send-product-email', sendProductEmail);

/**
 * POST /api/chatbot/place-order
 * AI places a COD order on behalf of the logged-in user.
 * Requires JWT authentication.
 * Body: { productQuery: string, qty?: number, size?: string, addressOverride?: object }
 */
router.post('/place-order', auth, placeAIOrder);

/**
 * GET /api/chatbot/my-addresses
 * Returns the logged-in user's saved address book for the in-chat address picker.
 * Requires JWT authentication.
 */
router.get('/my-addresses', auth, getMyAddresses);

module.exports = router;

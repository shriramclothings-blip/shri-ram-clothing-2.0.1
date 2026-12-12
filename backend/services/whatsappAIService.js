/**
 * WhatsApp AI Chatbot Service
 * Automatically replies to customer messages with AI-powered responses
 * Integrated with product catalog, order tracking, and business information
 * 
 * @module services/whatsappAIService
 */

const { pool } = require('../config/db');
const https = require('https');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

class WhatsAppAIService {
    constructor() {
        this.isEnabled = true;
        this.responseDelay = 2000; // 2 seconds delay to seem natural
        this.maxTokens = 800; // Concise responses for WhatsApp
        this.temperature = 0.7;
        
        // Company branding
        this.companyName = 'Shri Ram Clothings';
        this.companyTagline = 'Style | Comfort | Confidence';
        this.supportPhone = '+91 7984626447';
        this.website = 'https://www.shriramclothings.in';
        
        console.log('✅ WhatsApp AI Chatbot Service initialized');
    }

    /**
     * Main function to process incoming customer message and generate AI response
     */
    async processIncomingMessage(senderPhone, messageContent, senderName = 'Customer') {
        try {
            if (!this.isEnabled) {
                console.log('🤖 AI Chatbot disabled, skipping auto-reply');
                return null;
            }

            console.log(`🤖 Processing message from ${senderName} (${senderPhone}): "${messageContent}"`);

            // Determine message intent
            const intent = await this.detectIntent(messageContent);
            console.log(`🎯 Detected intent: ${intent}`);

            // Build context based on intent
            const context = await this.buildContext(intent, messageContent, senderPhone);

            // Generate AI response
            const aiResponse = await this.generateResponse(messageContent, context, intent, senderName);

            console.log(`✅ Generated AI response: "${aiResponse.substring(0, 100)}..."`);

            return {
                response: aiResponse,
                intent: intent,
                shouldReply: true
            };

        } catch (error) {
            console.error('❌ Error processing message:', error);
            return {
                response: this.getFallbackResponse(),
                intent: 'error',
                shouldReply: true
            };
        }
    }

    /**
     * Detect customer intent from message
     */
    async detectIntent(message) {
        const lowerMsg = message.toLowerCase();

        // Greeting intent
        if (/^(hi|hello|hey|hola|namaste|good morning|good afternoon|good evening)/i.test(lowerMsg)) {
            return 'greeting';
        }

        // Order tracking intent
        if (/order|tracking|track|status|delivery|shipped|package|courier/i.test(lowerMsg)) {
            return 'order_tracking';
        }

        // Product inquiry intent
        if (/product|item|show|photo|image|picture|detail|price|cost|available|stock|size|color/i.test(lowerMsg)) {
            return 'product_inquiry';
        }

        // Return/Exchange intent
        if (/return|exchange|refund|replace|not fit|wrong|damaged|defect/i.test(lowerMsg)) {
            return 'return_exchange';
        }

        // Payment intent
        if (/payment|pay|cod|online|upi|card|wallet|failed|pending/i.test(lowerMsg)) {
            return 'payment';
        }

        // Help/Support intent
        if (/help|support|problem|issue|complaint|contact|customer care/i.test(lowerMsg)) {
            return 'support';
        }

        // Business hours/Location
        if (/timing|hours|open|close|location|address|visit|store/i.test(lowerMsg)) {
            return 'business_info';
        }

        // Thanks/Appreciation
        if (/thank|thanks|appreciated|great|good|nice|awesome/i.test(lowerMsg)) {
            return 'thanks';
        }

        // Default to general inquiry
        return 'general_inquiry';
    }

    /**
     * Build context for AI based on intent
     */
    async buildContext(intent, message, senderPhone) {
        const context = {
            companyInfo: {
                name: this.companyName,
                tagline: this.companyTagline,
                phone: this.supportPhone,
                website: this.website
            }
        };

        try {
            // Check if message contains order/tracking/invoice reference
            const orderRef = message.match(/(?:order|tracking|invoice|#)?([A-Z0-9]{6,20})/i);
            if (orderRef) {
                const foundOrder = await this.findOrderByReference(orderRef[1]);
                if (foundOrder) {
                    context.specificOrder = foundOrder;
                    // Get items in this order
                    const items = await this.getOrderItems(foundOrder.id);
                    context.orderItems = items;
                }
            }

            // Fetch customer's order history
            const orderHistory = await this.getCustomerOrders(senderPhone);
            context.orderHistory = orderHistory;

            // For product inquiries, fetch relevant products WITH IMAGES
            if (intent === 'product_inquiry') {
                const products = await this.searchProducts(message);
                context.products = products;
            }

            // If customer asks to see products/catalog, show featured items
            if (intent === 'product_inquiry' && /show|see|browse|catalog|collection/i.test(message)) {
                const featured = await this.getFeaturedProducts();
                context.featuredProducts = featured;
            }

            // Fetch business policies
            context.policies = await this.getBusinessPolicies();

            // Get customer info if exists
            const customerInfo = await this.getCustomerInfo(senderPhone);
            context.customer = customerInfo;

        } catch (error) {
            console.error('Error building context:', error);
        }

        return context;
    }

    /**
     * Generate AI response using Groq
     */
    async generateResponse(message, context, intent, customerName) {
        const prompt = this.buildPrompt(message, context, intent, customerName);

        try {
            const aiResponse = await this.callGroq(prompt);
            return aiResponse;
        } catch (error) {
            console.error('AI generation error:', error);
            return this.getFallbackResponse();
        }
    }

    /**
     * Build prompt for AI
     */
    buildPrompt(message, context, intent, customerName) {
        const { companyInfo, orderHistory, products, featuredProducts, specificOrder, orderItems, policies, customer } = context;

        let prompt = `You are a helpful WhatsApp customer service chatbot for ${companyInfo.name} - ${companyInfo.tagline}.

CRITICAL INSTRUCTIONS:
- Keep responses SHORT and CONCISE (2-4 sentences max)
- ALWAYS include product image URLs when talking about products
- Use emojis appropriately 😊 ✨ 🛍️ 📦 
- Be friendly, professional, and helpful
- Never be pushy or salesy
- Format for WhatsApp: Use *bold* for emphasis

CUSTOMER INFORMATION:
${customer ? `- Name: ${customer.name || customerName}` : `- Name: ${customerName}`}
${customer ? `- Phone: ${customer.phone}` : ''}
${customer ? `- Email: ${customer.email || 'Not provided'}` : ''}

${specificOrder ? `
SPECIFIC ORDER THEY ASKED ABOUT:
- Order #${specificOrder.order_id}
- Status: *${specificOrder.status}*
- Amount: ₹${specificOrder.total}
- Payment: ${specificOrder.payment_status} (${specificOrder.payment_method})
- Tracking ID: ${specificOrder.tracking_id || 'Not yet assigned'}
- Courier: ${specificOrder.courier_name || 'Will be assigned soon'}
- Shipped: ${specificOrder.shipped_at ? new Date(specificOrder.shipped_at).toLocaleDateString('en-IN') : 'Not yet'}
- Estimated Delivery: ${specificOrder.estimated_delivery || 'TBD'}
- Invoice: ${specificOrder.invoice_number || 'Generating'}
${orderItems && orderItems.length > 0 ? `
Items in this order:
${orderItems.map(item => `  - ${item.product_title} (Qty: ${item.quantity}) - ₹${item.price}`).join('\n')}
` : ''}
` : ''}

CUSTOMER'S RECENT ORDERS:
${orderHistory && orderHistory.length > 0 ? 
  orderHistory.slice(0, 3).map(order => `
  - Order #${order.order_id} (*${order.status}*)
    Amount: ₹${order.total} | Payment: ${order.payment_status}
    Date: ${new Date(order.created_at).toLocaleDateString('en-IN')}
    Tracking: ${order.tracking_id || 'Pending'}
    ${order.invoice_number ? `Invoice: ${order.invoice_number}` : ''}
  `).join('\n') 
  : '- No previous orders found'}

${products && products.length > 0 ? `
PRODUCTS MATCHING QUERY "${message}":
${products.map(p => `
📸 *${p.title}*
   Price: ₹${p.discounted_price || p.price} ${p.discount_percent ? `(${p.discount_percent}% OFF - was ₹${p.price})` : ''}
   Category: ${p.category} | ${p.gender}
   ${p.avg_rating ? `Rating: ${p.avg_rating}⭐ (${p.review_count} reviews)` : 'New arrival'}
   🔗 Image: ${p.first_image || 'No image'}
   📱 View: ${companyInfo.website}/product/${p.id}
`).join('\n')}

**IMPORTANT: Include image URLs in your response!**
` : ''}

${featuredProducts && featuredProducts.length > 0 ? `
FEATURED PRODUCTS TO SHOW:
${featuredProducts.map(p => `
📸 *${p.title}*
   Price: ₹${p.discounted_price || p.price}
   🔗 ${p.first_image}
`).join('\n')}
` : ''}

POLICIES:
- Returns: ${policies.returnPolicy || '7 days return/exchange'}
- Shipping: ${policies.shippingPolicy || 'Free above ₹999'}
- Payment: ${policies.paymentMethods || 'COD/Online available'}

CONTACT:
Phone: ${companyInfo.phone}
Website: ${companyInfo.website}

CUSTOMER MESSAGE: "${message}"
INTENT: ${intent}

RESPONSE RULES:
${intent === 'greeting' ? '✓ Greet warmly, introduce yourself, ask how to help' : ''}
${intent === 'order_tracking' ? '✓ Share order status, tracking ID, delivery date from REAL data above' : ''}
${intent === 'product_inquiry' ? '✓ MUST include product image URLs! Share price, details, link' : ''}
${intent === 'return_exchange' ? '✓ Explain policy, ask for order # if needed' : ''}
${intent === 'payment' ? '✓ Explain payment options clearly' : ''}
${intent === 'support' ? '✓ Acknowledge, provide support number' : ''}
${intent === 'thanks' ? '✓ Thank them, invite to shop again' : ''}

Generate WhatsApp response (2-4 sentences, include image URLs for products):`;

        return prompt;
    }

    /**
     * Call Groq AI API
     */
    async callGroq(prompt) {
        const apiKey = process.env.GROQ_API_KEY;
        
        if (!apiKey || apiKey.startsWith('REPLACE')) {
            console.warn('⚠️  Groq API key not configured, using fallback responses');
            return this.getFallbackResponse();
        }

        const body = JSON.stringify({
            model: 'openai/gpt-oss-120b', // Groq's flagship model - same as main website chatbot
            messages: [
                {
                    role: 'system',
                    content: 'You are a helpful WhatsApp customer service bot for Shri Ram Clothings. Keep responses concise (2-4 sentences), friendly, and professional. Use emojis appropriately.'
                },
                {
                    role: 'user',
                    content: prompt
                }
            ],
            temperature: this.temperature,
            max_tokens: this.maxTokens,
            top_p: 0.9,
        });

        return new Promise((resolve, reject) => {
            const req = https.request(
                GROQ_URL,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`,
                        'Content-Length': Buffer.byteLength(body)
                    }
                },
                (res) => {
                    let data = '';
                    res.on('data', chunk => { data += chunk; });
                    res.on('end', () => {
                        try {
                            const json = JSON.parse(data);
                            if (res.statusCode !== 200) {
                                console.error('Groq API error:', json);
                                return resolve(this.getFallbackResponse());
                            }
                            const text = json?.choices?.[0]?.message?.content;
                            if (!text) {
                                return resolve(this.getFallbackResponse());
                            }
                            resolve(text.trim());
                        } catch (e) {
                            console.error('Failed to parse Groq response:', e);
                            resolve(this.getFallbackResponse());
                        }
                    });
                }
            );
            req.on('error', (err) => {
                console.error('Groq request error:', err);
                resolve(this.getFallbackResponse());
            });
            req.setTimeout(30000, () => {
                req.destroy();
                resolve(this.getFallbackResponse());
            });
            req.write(body);
            req.end();
        });
    }

    /**
     * Get customer orders by phone with COMPLETE details
     */
    async getCustomerOrders(phone) {
        try {
            // Remove country code and format - extract last 10 digits
            const cleanPhone = phone.replace(/\D/g, '').slice(-10);

            const result = await pool.query(
                `SELECT o.id, o.order_id, o.status, o.total, o.subtotal,
                        o.payment_status, o.payment_method, o.created_at,
                        o.tracking_id, o.courier_name, 
                        o.shipped_at, o.delivered_at, o.estimated_delivery,
                        o.invoice_number, o.invoice_token,
                        o.full_name, o.email, o.mobile, 
                        o.address, o.city, o.state, o.pincode,
                        o.discount_amount, o.delivery_charge,
                        o.cancellation_reason, o.rejection_reason,
                        u.name as customer_name, u.email as customer_email
                 FROM src_orders o
                 JOIN src_users u ON o.user_id = u.id
                 WHERE u.phone LIKE $1 OR o.mobile LIKE $1
                 ORDER BY o.created_at DESC
                 LIMIT 10`,
                [`%${cleanPhone}%`]
            );

            return result.rows;
        } catch (error) {
            console.error('Error fetching customer orders:', error);
            return [];
        }
    }

    /**
     * Search products with IMAGES - returns images for sending
     */
    async searchProducts(query) {
        try {
            const searchTerm = `%${query}%`;
            
            const result = await pool.query(
                `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
                        c.name as category,
                        CASE WHEN p.discount_percent > 0 
                             THEN ROUND(p.price - (p.price * p.discount_percent / 100), 0)
                             ELSE p.price END as discounted_price,
                        (SELECT image_url FROM src_product_images 
                         WHERE product_id = p.id 
                         ORDER BY is_primary DESC, sort_order ASC 
                         LIMIT 1) as first_image,
                        (SELECT ARRAY_AGG(image_url ORDER BY is_primary DESC, sort_order ASC) 
                         FROM src_product_images 
                         WHERE product_id = p.id LIMIT 3) as all_images,
                        (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
                         WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
                        (SELECT COUNT(*) FROM src_reviews 
                         WHERE product_id = p.id AND is_hidden = FALSE) as review_count
                 FROM src_products p
                 LEFT JOIN src_categories c ON p.category_id = c.id
                 WHERE p.deleted_at IS NULL 
                   AND p.status = 'approved'
                   AND (LOWER(p.title) LIKE LOWER($1) 
                        OR LOWER(c.name) LIKE LOWER($1) 
                        OR LOWER(p.description) LIKE LOWER($1))
                 ORDER BY p.is_featured DESC, p.views DESC
                 LIMIT 5`,
                [searchTerm]
            );

            return result.rows;
        } catch (error) {
            console.error('Error searching products:', error);
            return [];
        }
    }

    /**
     * Get order items (what was ordered in each order)
     */
    async getOrderItems(orderId) {
        try {
            const result = await pool.query(
                `SELECT oi.quantity, oi.price, oi.size, oi.color,
                        p.title as product_title, p.id as product_id,
                        (SELECT image_url FROM src_product_images 
                         WHERE product_id = p.id 
                         ORDER BY is_primary DESC LIMIT 1) as product_image
                 FROM src_order_items oi
                 JOIN src_products p ON oi.product_id = p.id
                 WHERE oi.order_id = $1`,
                [orderId]
            );
            return result.rows;
        } catch (error) {
            console.error('Error fetching order items:', error);
            return [];
        }
    }

    /**
     * Find order by tracking ID, order ID, or invoice number
     */
    async findOrderByReference(ref) {
        try {
            const cleanRef = ref.trim();
            const result = await pool.query(
                `SELECT o.id, o.order_id, o.status, o.total, o.payment_status,
                        o.payment_method, o.tracking_id, o.courier_name,
                        o.shipped_at, o.delivered_at, o.estimated_delivery,
                        o.invoice_number, o.created_at, o.full_name,
                        o.address, o.city, o.state, o.pincode,
                        o.cancellation_reason
                 FROM src_orders o
                 WHERE o.order_id = $1
                    OR o.tracking_id = $1
                    OR o.invoice_number = $1
                 LIMIT 1`,
                [cleanRef]
            );
            return result.rows[0] || null;
        } catch (error) {
            console.error('Error finding order by reference:', error);
            return null;
        }
    }

    /**
     * Get featured / trending products to show customers
     */
    async getFeaturedProducts() {
        try {
            const result = await pool.query(
                `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
                        c.name as category,
                        CASE WHEN p.discount_percent > 0 
                             THEN ROUND(p.price - (p.price * p.discount_percent / 100), 0)
                             ELSE p.price END as discounted_price,
                        (SELECT image_url FROM src_product_images 
                         WHERE product_id = p.id 
                         ORDER BY is_primary DESC, sort_order ASC 
                         LIMIT 1) as first_image
                 FROM src_products p
                 LEFT JOIN src_categories c ON p.category_id = c.id
                 WHERE p.deleted_at IS NULL 
                   AND p.status = 'approved'
                   AND (p.is_featured = true OR p.is_trending = true)
                 ORDER BY p.is_featured DESC, p.views DESC
                 LIMIT 5`
            );
            return result.rows;
        } catch (error) {
            console.error('Error fetching featured products:', error);
            return [];
        }
    }

    /**
     * Get customer info by phone
     */
    async getCustomerInfo(phone) {
        try {
            // Extract last 10 digits
            const cleanPhone = phone.replace(/\D/g, '').slice(-10);

            const result = await pool.query(
                `SELECT name, email, phone, role
                 FROM src_users
                 WHERE phone LIKE $1
                 LIMIT 1`,
                [`%${cleanPhone}%`]
            );

            return result.rows[0] || null;
        } catch (error) {
            console.error('Error fetching customer info:', error);
            return null;
        }
    }

    /**
     * Get business policies
     */
    async getBusinessPolicies() {
        return {
            returnPolicy: '7 days return/exchange available. Product should be unused with tags.',
            shippingPolicy: 'Free shipping on orders above ₹999. Delivery in 3-7 business days.',
            paymentMethods: 'COD, UPI, Credit/Debit Cards, Net Banking available.'
        };
    }

    /**
     * Fallback response when AI fails
     */
    getFallbackResponse() {
        const responses = [
            `Hello! 👋 Thank you for contacting ${this.companyName}! I'm here to help you. How can I assist you today? 😊`,
            `Hi there! ✨ Welcome to ${this.companyName}. I'm your virtual assistant. What can I help you find today? 🛍️`,
            `Hey! 😊 Thanks for reaching out to ${this.companyName}. I'm here to help with orders, products, and any questions you have! 💬`
        ];

        return responses[Math.floor(Math.random() * responses.length)];
    }

    /**
     * Enable/disable chatbot
     */
    setEnabled(enabled) {
        this.isEnabled = enabled;
        console.log(`🤖 AI Chatbot ${enabled ? 'enabled' : 'disabled'}`);
    }

    /**
     * Get chatbot status
     */
    getStatus() {
        const hasKey = !!(process.env.GROQ_API_KEY && !process.env.GROQ_API_KEY.startsWith('REPLACE'));
        return {
            enabled: this.isEnabled,
            companyName: this.companyName,
            responseDelay: this.responseDelay,
            hasGroqKey: hasKey,
            model: hasKey ? 'openai/gpt-oss-120b' : 'fallback'
        };
    }
}

// Export singleton instance
module.exports = new WhatsAppAIService();

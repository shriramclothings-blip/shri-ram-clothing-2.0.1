/**
 * WhatsApp Notification Helpers
 * Helper functions to send WhatsApp notifications for various events
 * 
 * @module utils/whatsappNotifications
 */

const { pool } = require('../config/db');
const { getPublicSiteUrl } = require('./publicUrls');
const { getActiveBrand, getBrandByBusinessId, runWithTenantBrand } = require('../services/tenantBrandContext');

// Lazy-load whatsappService to avoid blocking server startup
function getWhatsAppService() {
    return require('../services/whatsappService');
}

/**
 * Check if WhatsApp notifications are enabled globally
 */
async function isWhatsAppEnabled(category = 'general') {
    try {
        const result = await pool.query(
            'SELECT setting_value FROM wa_settings WHERE setting_key = $1',
            [`wa_${category}_enabled`]
        );
        
        if (result.rows.length === 0) return false;
        return result.rows[0].setting_value === 'true';
    } catch (error) {
        console.error('Error checking WhatsApp enabled status:', error);
        return false;
    }
}

/**
 * Get user's phone number
 */
async function getUserPhone(userId) {
    try {
        const result = await pool.query(
            'SELECT mobile, phone FROM src_users WHERE id = $1',
            [userId]
        );
        
        if (result.rows.length === 0) return null;
        return result.rows[0].mobile || result.rows[0].phone;
    } catch (error) {
        console.error('Error getting user phone:', error);
        return null;
    }
}

/**
 * Send order confirmation WhatsApp message
 */
async function sendOrderConfirmation(orderId, userId, trackingUrl = null) {
    try {
        // Check if order notifications are enabled
        const enabled = await isWhatsAppEnabled('order_notifications');
        if (!enabled) {
            console.log('WhatsApp order notifications are disabled');
            return;
        }
        
        // Get order details
        const orderResult = await pool.query(`
            SELECT o.*, u.name as customer_name, u.phone AS user_phone, u.email
            FROM src_orders o
            JOIN src_users u ON o.user_id = u.id
            WHERE o.id = $1
        `, [orderId]);
        
        if (orderResult.rows.length === 0) {
            console.error('Order not found:', orderId);
            return;
        }
        
        const order = orderResult.rows[0];
        
        // Get order items count
        const itemsResult = await pool.query(
            'SELECT COUNT(*) as count FROM src_order_items WHERE order_id = $1',
            [orderId]
        );
        
        const itemCount = itemsResult.rows[0].count;
        
        // Calculate delivery date (7 days from now)
        const deliveryDate = new Date();
        deliveryDate.setDate(deliveryDate.getDate() + 7);
        const formattedDate = deliveryDate.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        });
        
        // Get phone number (prefer checkout mobile, fallback to user's registered phone)
        const phone = order.mobile || order.user_phone || await getUserPhone(userId);
        if (!phone) {
            console.error('No phone number found for user:', userId);
            return;
        }

        // Build tracking URL — use the tenant's own live website URL
        const brand = await getBrandByBusinessId(order.business_id || 1);
        const siteBase = brand.isPrimary ? getPublicSiteUrl() : brand.website;
        const finalTrackingUrl = trackingUrl
            || `${siteBase}/order-track/${order.order_id}`;
        
        // Send WhatsApp message within the order's tenant brand context
        const whatsappService = getWhatsAppService();
        await runWithTenantBrand(brand, () =>
            whatsappService.sendTemplateMessage(
                'order_confirmed',
                phone,
                {
                    customerName: order.customer_name || order.full_name || 'Customer',
                    orderNumber: order.order_id,
                    amount: parseFloat(order.total || 0).toFixed(2),
                    itemCount: itemCount,
                    deliveryDate: formattedDate,
                    trackingUrl: finalTrackingUrl
                }
            )
        );
        
        console.log(`✅ Order confirmation WhatsApp sent to ${phone} for order ${order.order_id}`);
    } catch (error) {
        console.error('Error sending order confirmation WhatsApp:', error);
    }
}

/**
 * Send order shipped notification
 */
async function sendOrderShipped(orderId, trackingId, courierName, trackingUrl = null) {
    try {
        const enabled = await isWhatsAppEnabled('order_notifications');
        if (!enabled) return;
        
        const orderResult = await pool.query(`
            SELECT o.*, u.name as customer_name, u.phone AS user_phone
            FROM src_orders o
            JOIN src_users u ON o.user_id = u.id
            WHERE o.id = $1
        `, [orderId]);
        
        if (orderResult.rows.length === 0) return;
        const order = orderResult.rows[0];
        
        const phone = order.mobile || order.user_phone;
        if (!phone) return;
        
        // Calculate expected delivery
        const deliveryDate = new Date();
        deliveryDate.setDate(deliveryDate.getDate() + 5);
        const formattedDate = deliveryDate.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short'
        });
        
        // Format delivery address
        const deliveryAddress = `${order.address}, ${order.city}, ${order.state} - ${order.pincode}`;
        
        const brand = await getBrandByBusinessId(order.business_id || 1);
        const siteBase = brand.isPrimary ? getPublicSiteUrl() : brand.website;
        const whatsappService = getWhatsAppService();
        await runWithTenantBrand(brand, () =>
            whatsappService.sendTemplateMessage(
                'order_shipped',
                phone,
                {
                    customerName: order.customer_name || order.full_name,
                    orderNumber: order.order_id,
                    trackingId: trackingId || 'Being generated',
                    courierName: courierName || 'Delhivery',
                    deliveryAddress: deliveryAddress,
                    deliveryDate: formattedDate,
                    trackingUrl: trackingUrl || `${siteBase}/track/${trackingId || order.order_id}`
                }
            )
        );
        
        console.log(`✅ Order shipped WhatsApp sent for order ${order.order_id}`);
    } catch (error) {
        console.error('Error sending order shipped WhatsApp:', error);
    }
}

/**
 * Send order delivered notification
 */
async function sendOrderDelivered(orderId) {
    try {
        const enabled = await isWhatsAppEnabled('order_notifications');
        if (!enabled) return;
        
        const orderResult = await pool.query(`
            SELECT o.*, u.name as customer_name, u.phone AS user_phone
            FROM src_orders o
            JOIN src_users u ON o.user_id = u.id
            WHERE o.id = $1
        `, [orderId]);
        
        if (orderResult.rows.length === 0) return;
        const order = orderResult.rows[0];
        
        const phone = order.mobile || order.user_phone;
        if (!phone) return;
        
        const deliveredDate = new Date().toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        });
        
        const brand = await getBrandByBusinessId(order.business_id || 1);
        const siteBase = brand.isPrimary ? getPublicSiteUrl() : brand.website;
        const whatsappService = getWhatsAppService();
        await runWithTenantBrand(brand, () =>
            whatsappService.sendTemplateMessage(
                'order_delivered',
                phone,
                {
                    customerName: order.customer_name || order.full_name,
                    orderNumber: order.order_id,
                    deliveredDate: deliveredDate,
                    reviewUrl: `${siteBase}/review/${order.order_id}`
                }
            )
        );
        
        console.log(`✅ Order delivered WhatsApp sent for order ${order.order_id}`);
    } catch (error) {
        console.error('Error sending order delivered WhatsApp:', error);
    }
}

/**
 * Send order cancelled notification
 */
async function sendOrderCancelled(orderId, reason = 'Requested by customer') {
    try {
        const enabled = await isWhatsAppEnabled('order_notifications');
        if (!enabled) return;
        
        const orderResult = await pool.query(`
            SELECT o.*, u.name as customer_name, u.phone AS user_phone
            FROM src_orders o
            JOIN src_users u ON o.user_id = u.id
            WHERE o.id = $1
        `, [orderId]);
        
        if (orderResult.rows.length === 0) return;
        const order = orderResult.rows[0];
        
        const phone = order.mobile || order.user_phone;
        if (!phone) return;
        
        const brand = await getBrandByBusinessId(order.business_id || 1);
        const whatsappService = getWhatsAppService();
        await runWithTenantBrand(brand, () =>
            whatsappService.sendTemplateMessage(
                'order_cancelled',
                phone,
                {
                    customerName: order.customer_name || order.full_name,
                    orderNumber: order.order_id,
                    amount: parseFloat(order.total || 0).toFixed(2),
                    refundMethod: order.payment_method === 'cod' ? 'N/A (COD)' : 'Original payment method',
                    refundDays: order.payment_method === 'cod' ? '0' : '5-7',
                    cancellationReason: reason
                }
            )
        );
        
        console.log(`✅ Order cancelled WhatsApp sent for order ${order.order_id}`);
    } catch (error) {
        console.error('Error sending order cancelled WhatsApp:', error);
    }
}

/**
 * Send login alert notification
 * Sends directly (not via template queue) so it works as long as WhatsApp is connected.
 */
async function sendLoginAlert(userId, deviceInfo = {}) {
    try {
        const enabled = await isWhatsAppEnabled('login_alerts');
        if (!enabled) return;

        const userResult = await pool.query(
            'SELECT name, phone, business_id FROM src_users WHERE id = $1',
            [userId]
        );

        if (userResult.rows.length === 0) return;
        const user = userResult.rows[0];

        const phone = user.phone;
        if (!phone) return;

        const brand = getActiveBrand() || await getBrandByBusinessId(user.business_id || 1);
        const brandName = brand?.shortName || 'Shri Ram Clothings';
        const supportPhone = brand?.phone || '+91 79846 26447';

        const now = new Date();
        const loginTime = now.toLocaleString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });

        // Build message directly — avoids template queue which only runs when
        // in-memory socket is connected and may silently drop messages.
        const message =
`🔔 *Security Alert - New Login*

Hi ${user.name || 'User'}! 👋

A new login was detected on your ${brandName} account.

📱 *Login Details:*
Device: ${deviceInfo.device || 'Unknown Device'}
Location: ${deviceInfo.location || 'Unknown Location'}
IP Address: ${deviceInfo.ip || 'N/A'}
Time: ${loginTime}

✅ Was this you?
If yes, you can ignore this message.

❌ Not you?
Secure your account immediately:
1. Change your password
2. Contact support: ${supportPhone}

🔐 Account security is our priority!

*${brandName} Security Team*`;

        const whatsappService = getWhatsAppService();

        // Find the first connected instance
        const instanceName = whatsappService.getDefaultInstance
            ? whatsappService.getDefaultInstance()
            : 'default';

        if (!instanceName) {
            console.warn(`⚠️  Login alert skipped for ${phone} — no connected WhatsApp instance`);
            return;
        }

        await whatsappService.sendMessage(instanceName, phone, message, { brand });
        console.log(`✅ Login alert sent to ${phone}`);
    } catch (error) {
        console.error('Error sending login alert WhatsApp:', error);
    }
}

/**
 * Send promotional message to user
 */
async function sendPromotionalMessage(userId, campaignName, customVariables = {}) {
    try {
        const enabled = await isWhatsAppEnabled('promotional');
        if (!enabled) return;
        
        const userResult = await pool.query(
            'SELECT name, phone, business_id FROM src_users WHERE id = $1',
            [userId]
        );
        
        if (userResult.rows.length === 0) return;
        const user = userResult.rows[0];
        
        const phone = user.phone;
        if (!phone) return;

        const brand = getActiveBrand() || await getBrandByBusinessId(user.business_id || 1);
        
        const variables = {
            customerName: user.name || 'Customer',
            ...customVariables
        };
        
        const whatsappService = getWhatsAppService();
        await runWithTenantBrand(brand, () =>
            whatsappService.sendTemplateMessage(
                campaignName,
                phone,
                variables
            )
        );
        
        console.log(`✅ Promotional WhatsApp sent to ${phone}: ${campaignName}`);
    } catch (error) {
        console.error('Error sending promotional WhatsApp:', error);
    }
}

/**
 * Send bulk promotional messages (campaign)
 */
async function sendBulkPromotional(templateName, targetAudience = {}, variables = {}) {
    try {
        const enabled = await isWhatsAppEnabled('promotional');
        if (!enabled) {
            console.log('Promotional WhatsApp messages are disabled');
            return { success: false, message: 'Promotional messages disabled' };
        }
        
        // Build query based on target audience (strict tenant isolation!)
        const activeBrand = getActiveBrand();
        const scopeBizId = targetAudience.business_id || activeBrand?.business_id || null;
        let query = 'SELECT id, name, phone, business_id FROM src_users WHERE phone IS NOT NULL';
        const params = [];

        if (scopeBizId) {
            params.push(Number(scopeBizId));
            query += ` AND business_id = $${params.length}`;
        }
        
        if (targetAudience.minOrders) {
            params.push(targetAudience.minOrders);
            query += ` AND (SELECT COUNT(*) FROM src_orders WHERE user_id = src_users.id) >= $${params.length}`;
        }
        
        if (targetAudience.status) {
            params.push(targetAudience.status);
            query += ` AND status = $${params.length}`;
        }
        
        const usersResult = await pool.query(query, params);
        
        let successCount = 0;
        let failedCount = 0;
        
        const whatsappService = getWhatsAppService();
        
        for (const user of usersResult.rows) {
            try {
                const userVariables = {
                    customerName: user.name || 'Customer',
                    ...variables
                };
                
                await whatsappService.sendTemplateMessage(
                    templateName,
                    user.phone,
                    userVariables
                );
                
                successCount++;
            } catch (error) {
                console.error(`Failed to send to ${user.phone}:`, error);
                failedCount++;
            }
        }
        
        console.log(`📊 Bulk promotional campaign: ${successCount} sent, ${failedCount} failed`);
        
        return {
            success: true,
            totalRecipients: usersResult.rows.length,
            successCount,
            failedCount
        };
    } catch (error) {
        console.error('Error sending bulk promotional messages:', error);
        return { success: false, message: error.message };
    }
}

async function sendWhatsAppMessage(phone, message, options = {}) {
    const whatsappService = getWhatsAppService();
    return whatsappService.sendText(phone, message, options);
}

async function sendWhatsAppDocument(phone, pdfBuffer, fileName, caption = '', options = {}) {
    const whatsappService = getWhatsAppService();
    return whatsappService.sendDocument(phone, pdfBuffer, fileName, caption, options);
}

module.exports = {
    sendOrderConfirmation,
    sendOrderShipped,
    sendOrderDelivered,
    sendOrderCancelled,
    sendLoginAlert,
    sendPromotionalMessage,
    sendBulkPromotional,
    sendWhatsAppMessage,
    sendWhatsAppDocument,
    isWhatsAppEnabled,
    getUserPhone
};

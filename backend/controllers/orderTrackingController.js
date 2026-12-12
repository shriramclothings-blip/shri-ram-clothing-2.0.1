/**
 * Public Order Tracking Controller
 * No authentication required — secured by opaque 64-char token.
 * Returns full order data + items + tracking timeline + invoice data.
 */

'use strict';

const { pool } = require('../config/db');
const { recordView } = require('../services/orderTrackingService');

// ── GET /api/track/:token ─────────────────────────────────────────────────────
const getPublicTracking = async (req, res) => {
    const { token } = req.params;
    if (!token || token.length < 32) {
        return res.status(400).json({ message: 'Invalid tracking link' });
    }

    try {
        // Look up the token
        const linkRes = await pool.query(
            'SELECT * FROM src_order_tracking_links WHERE token = $1',
            [token]
        );
        if (!linkRes.rows.length) {
            return res.status(404).json({ message: 'Tracking link not found or expired' });
        }
        const link = linkRes.rows[0];

        // Fetch full order data
        const orderRes = await pool.query(
            `SELECT
                o.id, o.order_id, o.status, o.payment_status, o.payment_method,
                o.subtotal, o.discount_amount, o.delivery_charge, o.total,
                o.coupon_code, o.full_name, o.mobile, o.email,
                o.address, o.city, o.state, o.pincode, o.landmark,
                o.tracking_id, o.courier_name, o.shipment_status,
                o.estimated_delivery, o.shipped_at, o.delivered_at,
                o.created_at, o.updated_at,
                o.cancellation_reason, o.rejection_reason,
                o.notes
             FROM src_orders o
             WHERE o.id = $1`,
            [link.order_id]
        );
        if (!orderRes.rows.length) {
            return res.status(404).json({ message: 'Order not found' });
        }
        const order = orderRes.rows[0];

        // Fetch order items with product images
        const itemsRes = await pool.query(
            `SELECT
                oi.id, oi.title, oi.size, oi.quantity, oi.price,
                oi.image_url, oi.product_id,
                COALESCE(
                  (SELECT pimg.image_url FROM src_product_images pimg
                   WHERE pimg.product_id = oi.product_id AND pimg.is_primary = true LIMIT 1),
                  oi.image_url
                ) AS display_image
             FROM src_order_items oi
             WHERE oi.order_id = $1
             ORDER BY oi.id`,
            [order.id]
        );

        // Fetch tracking timeline from src_tracking_logs
        const logsRes = await pool.query(
            `SELECT awb, status, location, instructions, scanned_at
             FROM src_tracking_logs
             WHERE order_id = $1
             ORDER BY scanned_at DESC`,
            [order.id]
        );

        // Fetch link analytics summary
        const analyticsRes = await pool.query(
            `SELECT total_views, unique_views, last_viewed_at
             FROM src_order_tracking_links
             WHERE id = $1`,
            [link.id]
        );

        // Record this view (non-blocking)
        recordView(link.id, order.id, req).catch(() => {});

        // Build structured response
        const payload = {
            success: true,
            order: {
                // Core identifiers
                id: order.id,
                order_id: order.order_id,
                // Status
                status: order.status,
                payment_status: order.payment_status,
                payment_method: order.payment_method,
                // Financials
                subtotal: parseFloat(order.subtotal || 0),
                discount_amount: parseFloat(order.discount_amount || 0),
                delivery_charge: parseFloat(order.delivery_charge || 0),
                total: parseFloat(order.total || 0),
                coupon_code: order.coupon_code || null,
                // Customer (redact partial info for privacy)
                full_name: order.full_name,
                email: maskEmail(order.email),
                mobile: maskPhone(order.mobile),
                // Delivery address
                address: order.address,
                city: order.city,
                state: order.state,
                pincode: order.pincode,
                landmark: order.landmark || null,
                // Shipping
                tracking_id: order.tracking_id || null,
                courier_name: order.courier_name || null,
                shipment_status: order.shipment_status || null,
                estimated_delivery: order.estimated_delivery || null,
                shipped_at: order.shipped_at || null,
                delivered_at: order.delivered_at || null,
                // Timestamps
                created_at: order.created_at,
                updated_at: order.updated_at,
                // Notes
                notes: order.notes || null,
                cancellation_reason: order.cancellation_reason || order.rejection_reason || null,
            },
            items: itemsRes.rows.map(item => ({
                id: item.id,
                title: item.title,
                size: item.size,
                quantity: item.quantity,
                price: parseFloat(item.price || 0),
                line_total: parseFloat(item.price || 0) * item.quantity,
                image_url: item.display_image || item.image_url,
                product_id: item.product_id,
            })),
            timeline: logsRes.rows,
            // Link stats (for internal use, can be shown to customer as "X people tracked")
            link: {
                token: token,
                total_views: analyticsRes.rows[0]?.total_views || 0,
            },
        };

        res.json(payload);

    } catch (err) {
        console.error('getPublicTracking error:', err.message);
        res.status(500).json({ message: 'Failed to load tracking data' });
    }
};

// ── GET /api/track/:token/analytics  (admin only via admin routes) ────────────
const getTrackingLinkAnalytics = async (req, res) => {
    const { orderId } = req.params;
    try {
        const linkRes = await pool.query(
            `SELECT l.*, 
                (SELECT COUNT(*) FROM src_order_tracking_views WHERE tracking_link_id = l.id) AS view_count,
                (SELECT COUNT(*) FROM src_order_tracking_views WHERE tracking_link_id = l.id AND device_type = 'mobile') AS mobile_views,
                (SELECT COUNT(*) FROM src_order_tracking_views WHERE tracking_link_id = l.id AND device_type = 'desktop') AS desktop_views,
                json_agg(
                  json_build_object('device', v.device_type, 'browser', v.browser, 'os', v.os, 'city', v.city, 'viewed_at', v.viewed_at)
                  ORDER BY v.viewed_at DESC
                ) FILTER (WHERE v.id IS NOT NULL) AS recent_views
             FROM src_order_tracking_links l
             LEFT JOIN src_order_tracking_views v ON v.tracking_link_id = l.id
             WHERE l.order_id = $1
             GROUP BY l.id`,
            [orderId]
        );
        if (!linkRes.rows.length) {
            return res.json({ link: null, views: [] });
        }
        res.json({ link: linkRes.rows[0] });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function maskEmail(email) {
    if (!email) return null;
    const [local, domain] = email.split('@');
    if (!domain) return email;
    const masked = local.slice(0, 2) + '****' + (local.slice(-1) || '');
    return `${masked}@${domain}`;
}

function maskPhone(phone) {
    if (!phone) return null;
    return phone.slice(0, -4).replace(/\d/g, '*') + phone.slice(-4);
}

module.exports = { getPublicTracking, getTrackingLinkAnalytics };

/**
 * Order Tracking Link Service
 * Generates and manages public token-based tracking links for orders.
 * No login required to access — secure via opaque token (64 hex chars).
 * Integrated with UTM system for view analytics.
 */

'use strict';

const crypto = require('crypto');
const { pool } = require('../config/db');

const isProd      = process.env.NODE_ENV === 'production';
const SITE_URL    = (process.env.SITE_URL || (isProd ? 'https://www.shriramclothings.in' : 'http://localhost:5173')).split(',')[0].trim();
const BACKEND_URL = process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || (isProd ? 'https://shri-ram-clothing-2-0-1.onrender.com' : `http://localhost:${process.env.PORT || 5000}`);

// ── Token generation ──────────────────────────────────────────────────────────
function generateToken() {
    return crypto.randomBytes(32).toString('hex'); // 64 hex chars
}

// ── Build the PUBLIC frontend tracking URL (no login required) ───────────────
function buildTrackingUrl(token) {
    // Always points to the FRONTEND — /order-track/{token}
    const base = (SITE_URL || 'http://localhost:5173').replace(/\/$/, '');
    return `${base}/order-track/${token}`;
}

// ── Build a UTM-wrapped short URL via backend /t/:slug → redirects to frontend
function buildUtmUrl(slug) {
    const backend = (BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
    return `${backend}/t/${slug}`;
}

// ── Create or retrieve tracking link for an order ────────────────────────────
async function getOrCreateTrackingLink(orderId) {
    // Check if already exists
    const existing = await pool.query(
        'SELECT * FROM src_order_tracking_links WHERE order_id = $1',
        [orderId]
    );
    if (existing.rows.length > 0) {
        return existing.rows[0];
    }

    // Get order info for UTM setup
    const orderRes = await pool.query(
        'SELECT order_id, total FROM src_orders WHERE id = $1',
        [orderId]
    );
    if (!orderRes.rows.length) throw new Error(`Order ${orderId} not found`);
    const order = orderRes.rows[0];

    const token = generateToken();
    const destination = buildTrackingUrl(token);

    // Create UTM link in utm system for click tracking
    let utmSlug = null;
    try {
        const utmSlugRaw = 'otk' + crypto.randomBytes(3).toString('hex'); // e.g. otk4a2f1b
        await pool.query(
            `INSERT INTO src_utm_links
               (name, slug, destination, source, medium, campaign, is_active, created_by,
                total_clicks, unique_clicks)
             VALUES ($1,$2,$3,$4,$5,$6,true,NULL,0,0)
             ON CONFLICT (slug) DO NOTHING`,
            [
                `Order #${order.order_id} Tracking`,
                utmSlugRaw,
                `${destination}?utm_source=shriramclothings&utm_medium=tracking&utm_campaign=${order.order_id}`,
                'shriramclothings',
                'tracking',
                order.order_id,
            ]
        );
        utmSlug = utmSlugRaw;
    } catch (e) {
        // UTM creation is optional — tracking link still works without it
        console.warn('UTM link creation skipped:', e.message);
    }

    // Store the tracking link
    const res = await pool.query(
        `INSERT INTO src_order_tracking_links (order_id, token, utm_slug)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [orderId, token, utmSlug]
    );
    return res.rows[0];
}

// ── Get public tracking URL for an order (creates if missing) ─────────────────
async function getTrackingUrl(orderId) {
    try {
        const link = await getOrCreateTrackingLink(orderId);
        // Prefer the UTM-wrapped URL for analytics; fallback to direct token URL
        if (link.utm_slug) {
            return buildUtmUrl(link.utm_slug);
        }
        return buildTrackingUrl(link.token);
    } catch (e) {
        console.error('getTrackingUrl error:', e.message);
        // Graceful fallback — always return something useful
        const orderRes = await pool.query('SELECT order_id FROM src_orders WHERE id = $1', [orderId]);
        const ordRef = orderRes.rows[0]?.order_id || orderId;
        return `${SITE_URL}/orders`;
    }
}

// ── Record a view event ───────────────────────────────────────────────────────
async function recordView(linkId, orderId, req) {
    try {
        const ip = getIP(req);
        const ua = (req.headers['user-agent'] || '').slice(0, 500);
        const referer = (req.headers['referer'] || req.headers['referrer'] || '').slice(0, 500);
        const { device_type, browser, os } = parseUA(ua);

        // Check uniqueness by IP
        const prev = await pool.query(
            'SELECT id FROM src_order_tracking_views WHERE tracking_link_id=$1 AND ip_address=$2 LIMIT 1',
            [linkId, ip]
        );
        const isUnique = prev.rows.length === 0;

        // Insert view
        await pool.query(
            `INSERT INTO src_order_tracking_views
               (tracking_link_id, order_id, ip_address, device_type, browser, os, referer)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [linkId, orderId, ip, device_type, browser, os, referer]
        );

        // Update counters on the link
        await pool.query(
            `UPDATE src_order_tracking_links
             SET total_views = total_views + 1,
                 unique_views = unique_views + $1,
                 last_viewed_at = NOW(),
                 updated_at = NOW()
             WHERE id = $2`,
            [isUnique ? 1 : 0, linkId]
        );

        // Also fire UTM counter if we have a slug — the UTM redirect already counted
        // but direct token access won't go through /t/:slug, so we keep our own counter.

    } catch (e) {
        console.warn('recordView error:', e.message);
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function getIP(req) {
    const cf  = req.headers['cf-connecting-ip'];
    const fwd = req.headers['x-forwarded-for'];
    let ip = cf || (fwd ? fwd.split(',')[0].trim() : null) || req.headers['x-real-ip'] || req.socket?.remoteAddress || '';
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    return ip.slice(0, 60);
}

function parseUA(ua = '') {
    let device_type = 'desktop';
    if (/tablet|ipad/i.test(ua))                    device_type = 'tablet';
    else if (/mobile|android|iphone|ipod/i.test(ua)) device_type = 'mobile';

    let browser = 'Other';
    for (const [name, re] of [
        ['Edge',    /Edg\//i],
        ['Chrome',  /Chrome\//i],
        ['Firefox', /Firefox\//i],
        ['Safari',  /Version\/.*Safari/i],
        ['Samsung', /SamsungBrowser\//i],
    ]) { if (re.test(ua)) { browser = name; break; } }

    let os = 'Unknown';
    if (/Windows/i.test(ua))     os = 'Windows';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
    else if (/Mac OS X/i.test(ua)) os = 'macOS';

    return { device_type, browser, os };
}

module.exports = {
    getOrCreateTrackingLink,
    getTrackingUrl,
    buildTrackingUrl,
    recordView,
};

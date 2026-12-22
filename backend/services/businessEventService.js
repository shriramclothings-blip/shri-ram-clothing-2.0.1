'use strict';

/**
 * Shared Idempotent Business Event Service
 * ──────────────────────────────────────────────────────────────────────────────
 * Single source of truth for Website, POS, Admin, Invoice, Inventory, Customer,
 * and Return/Refund events. Guarantees once-only persistence via idempotency_key
 * (safe against retries, double-clicks, webhooks, and POS offline sync replay)
 * and fans out to FCM Push + Socket.IO only when a brand-new event is stored.
 */

const crypto = require('crypto');
const { pool } = require('../config/db');
const fcmService = require('./fcmService');

function formatCurrency(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function normalizeIdempotencyKey(key, fallbackParts) {
  const cleaned = String(key || '').trim();
  if (cleaned) return cleaned.slice(0, 160);
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(fallbackParts))
    .digest('hex')
    .slice(0, 40);
  return `evt_${hash}`;
}

/**
 * Persist an event once and dispatch realtime alerts if newly inserted.
 */
async function recordBusinessEvent({
  idempotencyKey,
  eventType,
  source = 'website',
  title,
  message,
  entityType = null,
  entityId = null,
  actorUserId = null,
  metadata = {},
  skipPush = false,
  dbClient = null,
}) {
  if (!eventType || !title || !message) {
    throw new Error('eventType, title, and message are required for business events');
  }

  const validSources = ['website', 'pos', 'admin', 'mobile', 'system'];
  const normalizedSource = validSources.includes(source) ? source : 'system';
  const safeKey = normalizeIdempotencyKey(idempotencyKey, [
    eventType,
    normalizedSource,
    entityType,
    entityId,
    title,
    message,
  ]);

  const queryRunner = dbClient || pool;

  try {
    const insertRes = await queryRunner.query(
      `INSERT INTO src_business_events
         (idempotency_key, event_type, source, title, message, entity_type, entity_id, actor_user_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id, idempotency_key, event_type, source, title, message, entity_type, entity_id, actor_user_id, metadata, created_at`,
      [
        safeKey,
        String(eventType).slice(0, 60),
        normalizedSource,
        String(title).slice(0, 200),
        String(message),
        entityType ? String(entityType).slice(0, 40) : null,
        entityId !== null && entityId !== undefined ? String(entityId).slice(0, 80) : null,
        actorUserId || null,
        JSON.stringify(metadata || {}),
      ]
    );

    if (insertRes.rows.length === 0) {
      const existing = await queryRunner
        .query(
          `SELECT id, idempotency_key, event_type, source, title, message, entity_type, entity_id, actor_user_id, metadata, created_at
           FROM src_business_events WHERE idempotency_key = $1 LIMIT 1`,
          [safeKey]
        )
        .catch(() => ({ rows: [] }));
      return { inserted: false, event: existing.rows[0] || null };
    }

    const event = insertRes.rows[0];

    // Emit over Socket.IO to live dashboards if available
    try {
      const io = require('../realtime').get?.();
      if (io) {
        io.emit('business:event', formatEventForApi(event));
      }
    } catch (_) {}

    // Fire-and-forget FCM push (never fail caller transaction)
    if (!skipPush) {
      fcmService.dispatchEvent(event).catch((err) => {
        console.warn('[BusinessEvent] FCM dispatch warning:', err.message);
      });
    }

    return { inserted: true, event };
  } catch (err) {
    // Graceful degradation if migration hasn't run yet on an old replica
    console.warn('[BusinessEvent] record error:', err.message);
    return { inserted: false, event: null, error: err.message };
  }
}

function formatEventForApi(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    type: row.event_type,
    source: row.source,
    title: row.title,
    message: row.message,
    entityType: row.entity_type || null,
    entityId: row.entity_id || null,
    metadata: row.metadata || {},
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

/**
 * Retrieve events for mobile app polling (ascending ID order).
 * - after=0 -> latest `limit` events ordered id ASC
 * - after=N -> events with id > N ordered id ASC
 */
async function listEventsSince({ afterId = 0, limit = 50, eventType = '', search = '', user = null } = {}) {
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit || '50', 10)));
  const parsedAfter = Math.max(0, parseInt(afterId || '0', 10) || 0);

  const conditions = [];
  const params = [];
  let idx = 1;

  if (parsedAfter > 0) {
    conditions.push(`id > $${idx++}`);
    params.push(parsedAfter);
  }
  if (eventType && eventType !== 'all') {
    conditions.push(`event_type = $${idx++}`);
    params.push(String(eventType).trim());
  }
  if (search) {
    conditions.push(`(title ILIKE $${idx} OR message ILIKE $${idx} OR COALESCE(entity_id, '') ILIKE $${idx})`);
    params.push(`%${String(search).trim()}%`);
    idx++;
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(safeLimit);

  let rows;
  if (parsedAfter === 0) {
    const res = await pool.query(
      `SELECT * FROM (
         SELECT id, event_type, source, title, message, entity_type, entity_id, metadata, created_at
         FROM src_business_events
         ${where}
         ORDER BY id DESC
         LIMIT $${idx}
       ) sub ORDER BY id ASC`,
      params
    );
    rows = res.rows;
  } else {
    const res = await pool.query(
      `SELECT id, event_type, source, title, message, entity_type, entity_id, metadata, created_at
       FROM src_business_events
       ${where}
       ORDER BY id ASC
       LIMIT $${idx}`,
      params
    );
    rows = res.rows;
  }

  const filtered = user
    ? rows.filter((r) => fcmService.canUserReceiveEvent(user, r.event_type))
    : rows;

  return filtered.map(formatEventForApi);
}

module.exports = {
  recordBusinessEvent,
  listEventsSince,
  formatEventForApi,
  formatCurrency,
};

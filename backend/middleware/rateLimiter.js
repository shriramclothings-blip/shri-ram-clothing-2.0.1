'use strict';
/**
 * Rate Limiter — Redis-backed sliding window with in-memory fallback
 * ─────────────────────────────────────────────────────────────────────────────
 * When Redis is available:
 *   Uses a Redis counter with EXPIRE so limits survive server restarts and
 *   work correctly across multiple Node processes / Render instances.
 *
 * When Redis is unavailable (cold start, outage):
 *   Falls back to the original in-memory Map so the app keeps running.
 *
 * Usage — same as before, nothing else changes:
 *   const { authRateLimit, erpWriteRateLimit } = require('./rateLimiter');
 *   router.post('/login', authRateLimit, loginHandler);
 */

const { withRedis } = require('../config/redis');

// ─── In-memory fallback store ─────────────────────────────────────────────────
const memStore = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [key, val] of memStore.entries()) {
    if (val.resetAt < now) memStore.delete(key);
  }
}, 5 * 60_000).unref();

// ─── Core factory ─────────────────────────────────────────────────────────────
/**
 * @param {object}  opts
 * @param {number}  opts.windowMs   Window length in ms
 * @param {number}  opts.max        Max requests per window per IP
 * @param {string}  [opts.message]  Response message when limit is hit
 */
function createLimiter({
  windowMs = 60_000,
  max = 60,
  message = 'Too many requests. Please try again later.',
} = {}) {
  const windowSec = Math.ceil(windowMs / 1000);

  return async function rateLimiter(req, res, next) {
    // Resolve real client IP (handles Render's proxy, Cloudflare, etc.)
    const ip =
      req.headers['cf-connecting-ip'] ||
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.headers['x-real-ip'] ||
      req.socket?.remoteAddress ||
      'unknown';

    const redisKey = `noren:rl:${windowSec}:${ip}`;

    // ── Try Redis path ────────────────────────────────────────────────────────
    const redisCount = await withRedis(async (r) => {
      // Atomic increment + set TTL on first touch
      const count = await r.incr(redisKey);
      if (count === 1) await r.expire(redisKey, windowSec);
      return count;
    });

    if (redisCount !== null) {
      // Redis path succeeded
      const remaining = Math.max(0, max - redisCount);
      const ttl = await withRedis(r => r.ttl(redisKey)) ?? windowSec;
      const resetEpoch = Math.floor((Date.now() + ttl * 1000) / 1000);

      res.setHeader('X-RateLimit-Limit',     String(max));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset',     String(resetEpoch));

      if (redisCount > max) {
        res.setHeader('Retry-After', String(ttl));
        return res.status(429).json({ message });
      }
      return next();
    }

    // ── In-memory fallback ────────────────────────────────────────────────────
    const now = Date.now();
    const entry = memStore.get(ip);

    if (!entry || entry.resetAt < now) {
      memStore.set(ip, { count: 1, resetAt: now + windowMs });
      res.setHeader('X-RateLimit-Limit',     String(max));
      res.setHeader('X-RateLimit-Remaining', String(max - 1));
      return next();
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit',     String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset',     String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      return res.status(429).json({ message });
    }
    return next();
  };
}

// ─── Named limiters ───────────────────────────────────────────────────────────

/** Auth endpoints: 20 requests / minute / IP */
const authRateLimit = createLimiter({
  windowMs: 60_000,
  max: 20,
  message: 'Too many authentication attempts. Please wait a minute and try again.',
});

/** ERP write endpoints: 200 requests / minute / IP */
const erpWriteRateLimit = createLimiter({
  windowMs: 60_000,
  max: 200,
  message: 'Request rate exceeded. Please slow down.',
});

module.exports = { createLimiter, authRateLimit, erpWriteRateLimit };

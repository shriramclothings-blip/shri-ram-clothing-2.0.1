'use strict';
/**
 * Cache Service — Redis-backed query cache
 * ─────────────────────────────────────────────────────────────────────────────
 * Wraps expensive PostgreSQL reads so identical requests are served from Redis
 * instead of burning Neon compute quota.
 *
 * Usage:
 *   const { cached, invalidate } = require('./cacheService');
 *
 *   // In a route / controller:
 *   const data = await cached('products:all', 300, () => db.query('SELECT ...'));
 *
 *   // After a write that changes the data:
 *   await invalidate('products:all');
 *   await invalidate('products:*');   // glob — deletes all matching keys
 *
 * TTL presets (seconds):
 *   CACHE.SHORT   30 s  — frequently changing counts, carts
 *   CACHE.MEDIUM  300 s — product lists, category pages  (default)
 *   CACHE.LONG    3600 s — reference data: brands, categories
 *   CACHE.DAY     86400 s — static lookup tables
 */

const { withRedis } = require('../config/redis');

const CACHE = {
  SHORT:  30,
  MEDIUM: 300,
  LONG:   3_600,
  DAY:    86_400,
};

const PREFIX = 'noren:cache:';

/**
 * Get a cached value or compute it.
 *
 * @param {string}   key     Cache key (no prefix needed)
 * @param {number}   ttl     TTL in seconds
 * @param {Function} loader  Async function that returns the value to cache
 * @returns {Promise<any>}   The cached or freshly loaded value
 */
async function cached(key, ttl = CACHE.MEDIUM, loader) {
  const redisKey = PREFIX + key;

  // 1. Try Redis
  const hit = await withRedis(r => r.get(redisKey));
  if (hit !== null) {
    try {
      return JSON.parse(hit);
    } catch {
      // Corrupt entry — fall through to reload
    }
  }

  // 2. Load from source
  const value = await loader();

  // 3. Store in Redis (fire-and-forget — don't block the response)
  withRedis(r => r.setex(redisKey, ttl, JSON.stringify(value))).catch(() => {});

  return value;
}

/**
 * Delete one key or a glob pattern.
 *
 * invalidate('products:all')    → deletes noren:cache:products:all
 * invalidate('products:*')      → deletes all noren:cache:products:* keys
 *
 * Falls back gracefully when Redis is unavailable.
 */
async function invalidate(key) {
  if (key.includes('*')) {
    // Pattern delete via SCAN — safe for large keyspaces (no KEYS *)
    await withRedis(async (r) => {
      const pattern = PREFIX + key;
      let cursor = '0';
      do {
        const [nextCursor, keys] = await r.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) {
          await r.del(...keys);
        }
      } while (cursor !== '0');
    });
  } else {
    await withRedis(r => r.del(PREFIX + key));
  }
}

/**
 * Manually set a cache entry (useful for warming up the cache after a write).
 */
async function set(key, value, ttl = CACHE.MEDIUM) {
  await withRedis(r => r.setex(PREFIX + key, ttl, JSON.stringify(value)));
}

/**
 * Return cache stats for the monitor dashboard.
 */
async function stats() {
  return withRedis(async (r) => {
    const info = await r.info('stats');
    const lines = info.split('\r\n');
    const get = (name) => {
      const line = lines.find(l => l.startsWith(name + ':'));
      return line ? parseInt(line.split(':')[1]) : 0;
    };
    return {
      hits:   get('keyspace_hits'),
      misses: get('keyspace_misses'),
      ratio:  (() => {
        const h = get('keyspace_hits'), m = get('keyspace_misses');
        return (h + m) > 0 ? ((h / (h + m)) * 100).toFixed(1) + '%' : 'N/A';
      })(),
    };
  });
}

module.exports = { cached, invalidate, set, CACHE, stats };

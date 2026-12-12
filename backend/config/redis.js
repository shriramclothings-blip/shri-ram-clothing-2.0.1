'use strict';
/**
 * Redis client — Render Redis (ioredis)
 * ─────────────────────────────────────────────────────────────────────────────
 * Connects to Render's managed Redis via REDIS_URL.
 * All consumers import { redis, isRedisReady } from here.
 *
 * Graceful degradation: if Redis is unavailable the app keeps running —
 * callers must handle the case where redis commands fail or isRedisReady()
 * returns false.
 *
 * Key-prefix convention:  noren:<module>:<identifier>
 *   e.g.  noren:rl:127.0.0.1          → rate limit counter
 *         noren:geo:1.2.3.4            → geo-ip cache
 *         noren:cache:products:all     → query result cache
 *         noren:loginblock             → login block state
 */
const Redis = require('ioredis');

let redis = null;
let _ready = false;

function isRedisReady() {
  return _ready;
}

if (process.env.REDIS_URL) {
  redis = new Redis(process.env.REDIS_URL, {
    // Render Redis uses TLS on the rediss:// scheme — ioredis handles it automatically.
    // Disable TLS verification for Render's self-signed cert if needed.
    tls: process.env.REDIS_URL.startsWith('rediss://')
      ? { rejectUnauthorized: false }
      : undefined,

    // Reconnect: exponential back-off capped at 10 s, give up after 20 retries
    retryStrategy(times) {
      if (times > 20) return null; // stop retrying — circuit open
      return Math.min(times * 200, 10_000);
    },

    // Don't block startup if Redis isn't up yet
    lazyConnect: false,
    enableReadyCheck: true,
    maxRetriesPerRequest: 1,   // fail fast per command — don't block the request queue
    connectTimeout: 5_000,
  });

  redis.on('ready', () => {
    _ready = true;
    console.log('✅ Redis connected');
  });

  redis.on('error', (err) => {
    _ready = false;
    // Log once per unique message to avoid log flooding
    const msg = err.message || '';
    if (!redis._lastErrMsg || redis._lastErrMsg !== msg) {
      console.warn('⚠️  Redis error:', msg);
      redis._lastErrMsg = msg;
    }
  });

  redis.on('close', () => {
    _ready = false;
  });

  redis.on('reconnecting', () => {
    _ready = false;
  });
} else {
  console.warn('⚠️  REDIS_URL not set — running without Redis (in-memory fallback active)');
}

/**
 * Safe wrapper: run a Redis command and return null on failure.
 * Use this everywhere instead of raw redis calls so a Redis outage
 * never crashes a request handler.
 *
 * @param {Function} fn  Async function that receives the redis client
 * @returns {Promise<any>}
 */
async function withRedis(fn) {
  if (!redis || !_ready) return null;
  try {
    return await fn(redis);
  } catch (err) {
    console.warn('[Redis] command failed:', err.message);
    return null;
  }
}

module.exports = { redis, isRedisReady, withRedis };

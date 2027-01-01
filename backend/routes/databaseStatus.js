const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const { pool } = require('../config/db');
const { getConfiguredDatabaseEntries, cleanDatabaseUrl } = require('../config/dbUrls');
const DatabaseMonitor = require('../database-monitor');

let monitor = null;
const syncHistory = [];

// Share the scheduler's live DatabaseMonitor singleton so /api/database/* reflects
// automatic scheduled health checks and sync status in real time.
function getMonitor() {
  if (!monitor) {
    try {
      const getScheduler = require('../database-scheduler');
      const sched = typeof getScheduler === 'function' ? getScheduler() : null;
      if (sched?.monitor) {
        monitor = sched.monitor;
        return monitor;
      }
    } catch (_) {}
    monitor = new DatabaseMonitor();
  }
  return monitor;
}

function isAuthorized(req) {
  const secret = req.body?.secret || req.headers['x-monitor-key'] || req.query?.key;
  if (process.env.MONITOR_SECRET && secret === process.env.MONITOR_SECRET) return true;
  if (!process.env.MONITOR_SECRET) return true;
  const authHdr = req.headers.authorization?.split(' ')[1];
  if (authHdr) {
    try {
      const jwt = require('jsonwebtoken');
      const payload = jwt.verify(authHdr, process.env.JWT_SECRET);
      if (payload?.role && ['super_admin', 'admin'].includes(payload.role)) return true;
    } catch {}
  }
  return false;
}

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/status - Get database health status
// ══════════════════════════════════════════════════════════════════════════════
router.get('/status', async (req, res) => {
  try {
    const mon = getMonitor();
    await mon.checkAllHealth();
    const status = mon.getStatus();
    
    // Also get pool status from db.js
    const poolStatus = typeof pool.getStatus === 'function' ? pool.getStatus() : null;
    
    res.json({
      success: true,
      ...status,
      activePool: poolStatus,
      timestamp: new Date()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/compare - Compare data between databases
// ══════════════════════════════════════════════════════════════════════════════
router.get('/compare', async (req, res) => {
  try {
    const mon = getMonitor();
    const comparison = await mon.compareDatabases();
    
    res.json({
      success: true,
      comparison,
      needsSync: comparison.some(item => !item.synchronized),
      timestamp: new Date()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// POST /api/database/sync - Trigger database synchronization
// Requires MONITOR_SECRET for security
// ══════════════════════════════════════════════════════════════════════════════
router.post('/sync', async (req, res) => {
  try {
    const { sourceIndex = 0 } = req.body || {};
    if (!isAuthorized(req)) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized - invalid secret or admin token'
      });
    }
    
    const mon = getMonitor();
    
    if (mon.syncStatus.syncInProgress) {
      return res.status(429).json({
        success: false,
        error: 'Sync already in progress',
        syncStatus: mon.syncStatus
      });
    }

    const histEntry = {
      id: `sync_${Date.now()}`,
      startedAt: new Date().toISOString(),
      source: `DB${parseInt(sourceIndex, 10) + 1}`,
      status: 'running',
      durationMs: null,
      result: null,
    };
    syncHistory.unshift(histEntry);
    if (syncHistory.length > 30) syncHistory.length = 30;
    
    // Trigger sync in background
    res.json({
      success: true,
      message: 'Sync started',
      syncStatus: mon.syncStatus,
      entryId: histEntry.id,
    });
    
    // Run sync asynchronously
    const started = Date.now();
    mon.triggerSync(parseInt(sourceIndex, 10))
      .then((ok) => {
        histEntry.status = ok ? 'completed' : 'skipped';
        histEntry.durationMs = Date.now() - started;
        histEntry.result = mon.syncStatus.lastResult || null;
      })
      .catch(err => {
        histEntry.status = 'failed';
        histEntry.durationMs = Date.now() - started;
        histEntry.error = err.message;
        console.error('Background sync error:', err);
      });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/health/:dbIndex - Check specific database health
// ══════════════════════════════════════════════════════════════════════════════
router.get('/health/:dbIndex', async (req, res) => {
  try {
    const mon = getMonitor();
    const dbIndex = parseInt(req.params.dbIndex, 10) - 1;
    const totalDbs = mon.pools.length;
    
    if (isNaN(dbIndex) || dbIndex < 0 || dbIndex >= totalDbs) {
      return res.status(400).json({
        success: false,
        error: `Invalid database index (must be 1–${totalDbs})`
      });
    }
    
    const healthy = await mon.checkHealth(dbIndex);
    
    res.json({
      success: true,
      database: `DB${dbIndex + 1}`,
      healthy,
      details: mon.healthStatus[dbIndex],
      timestamp: new Date()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/active - Get currently active database
// ══════════════════════════════════════════════════════════════════════════════
router.get('/active', async (req, res) => {
  try {
    if (typeof pool.getStatus === 'function') {
      const status = pool.getStatus();
      res.json({
        success: true,
        ...status,
        timestamp: new Date()
      });
    } else {
      res.json({
        success: false,
        error: 'Pool status not available (update db.js)',
        timestamp: new Date()
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/history - Recent manual sync history & last sync result
// ══════════════════════════════════════════════════════════════════════════════
router.get('/history', (_req, res) => {
  const mon = getMonitor();
  res.json({
    success: true,
    syncStatus: mon.syncStatus,
    history: syncHistory,
    timestamp: new Date(),
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/scheduler - Auto-sync scheduler state & settings
// ══════════════════════════════════════════════════════════════════════════════
router.get('/scheduler', async (_req, res) => {
  try {
    const getScheduler = require('../database-scheduler');
    const sched = getScheduler();
    const status = await sched.getStatus();
    res.json({
      success: true,
      autoSyncEnabled: process.env.AUTO_SYNC_ENABLED !== 'false',
      ...status,
      timestamp: new Date(),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// POST /api/database/scheduler/toggle - Start or stop auto-sync scheduler
// ══════════════════════════════════════════════════════════════════════════════
router.post('/scheduler/toggle', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ success: false, error: 'Unauthorized — invalid MONITOR_SECRET' });
  }
  try {
    const getScheduler = require('../database-scheduler');
    const sched = getScheduler();
    if (req.body?.action === 'stop' || (req.body?.action !== 'start' && sched.isRunning)) {
      sched.stop();
      return res.json({ success: true, running: false, message: 'Auto-sync scheduler paused' });
    }
    sched.start().catch(() => {});
    return res.json({ success: true, running: true, message: 'Auto-sync scheduler started' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GET /api/database/schema - Table & migration count across every DB node
// ══════════════════════════════════════════════════════════════════════════════
router.get('/schema', async (_req, res) => {
  const entries = getConfiguredDatabaseEntries();
  const nodes = await Promise.all(
    entries.map(async (entry) => {
      const p = new Pool({
        connectionString: cleanDatabaseUrl(entry.url),
        ssl: { rejectUnauthorized: false },
        max: 1,
        connectionTimeoutMillis: 8000,
      });
      try {
        const tbl = await p.query("SELECT COUNT(*)::int AS cnt FROM pg_tables WHERE schemaname = 'public'");
        const mig = await p.query('SELECT COUNT(*)::int AS cnt FROM src_migrations').catch(() => ({ rows: [{ cnt: 0 }] }));
        const size = await p.query('SELECT pg_size_pretty(pg_database_size(current_database())) AS pretty');
        return {
          node: entry.index,
          label: entry.label,
          healthy: true,
          tables: tbl.rows[0].cnt,
          migrations: mig.rows[0].cnt,
          size: size.rows[0].pretty,
        };
      } catch (err) {
        return { node: entry.index, label: entry.label, healthy: false, error: err.message.split('\n')[0] };
      } finally {
        await p.end().catch(() => {});
      }
    })
  );
  res.json({ success: true, nodes, timestamp: new Date() });
});

// ══════════════════════════════════════════════════════════════════════════════
// POST /api/database/migrate - Broadcast idempotent migrations to all DBs
// ══════════════════════════════════════════════════════════════════════════════
router.post('/migrate', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ success: false, error: 'Unauthorized — invalid MONITOR_SECRET' });
  }
  res.json({ success: true, message: 'Broadcast migrations started across all healthy databases.' });
  const { broadcastMigrations } = require('../migrations/broadcastMigrations');
  broadcastMigrations().catch((err) => console.error('Broadcast migration error:', err.message));
});

module.exports = router;

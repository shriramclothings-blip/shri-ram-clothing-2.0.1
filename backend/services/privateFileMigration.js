'use strict';

const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

// Track which DB node index (in multi-DB failover) has already been verified.
const _initializedNodes = new Set();
const _inFlightByNode = new Map();
let _schemaSqlCache = null;

function loadSchemaSql() {
  if (!_schemaSqlCache) {
    const sqlPath = path.join(__dirname, '..', 'migrations', 'add_private_file_collection.sql');
    _schemaSqlCache = fs.readFileSync(sqlPath, 'utf8');
  }
  return _schemaSqlCache;
}

/**
 * Splits a PostgreSQL SQL script into executable statements,
 * respecting $$ dollar-quoted blocks, single-quoted strings, and -- comments.
 */
function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let inSingleQuote = false;
  let inDollarQuote = false;
  let dollarTag = '';

  const lines = String(sql || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!inSingleQuote && !inDollarQuote && (trimmed.startsWith('--') || trimmed.length === 0)) {
      continue;
    }

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];

      if (inDollarQuote) {
        if (line.startsWith(dollarTag, i)) {
          current += dollarTag;
          i += dollarTag.length - 1;
          inDollarQuote = false;
          dollarTag = '';
        } else {
          current += ch;
        }
        continue;
      }

      if (inSingleQuote) {
        current += ch;
        if (ch === "'") {
          if (line[i + 1] === "'") {
            current += "'";
            i++;
          } else {
            inSingleQuote = false;
          }
        }
        continue;
      }

      if (ch === '-' && line[i + 1] === '-') {
        // Strip rest of line comment when not inside a quote
        break;
      }

      if (ch === "'") {
        inSingleQuote = true;
        current += ch;
        continue;
      }

      if (ch === '$') {
        const match = line.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
        if (match) {
          inDollarQuote = true;
          dollarTag = match[0];
          current += dollarTag;
          i += dollarTag.length - 1;
          continue;
        }
      }

      if (ch === ';') {
        const stmt = current.trim();
        if (stmt.length > 0) statements.push(stmt);
        current = '';
        continue;
      }

      current += ch;
    }

    if (current.length > 0) {
      current += '\n';
    }
  }

  const tail = current.trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}

function getActiveNodeKey() {
  try {
    const st = pool.getStatus?.();
    if (st && typeof st.primaryIndex === 'number') {
      return `db_${st.primaryIndex}`;
    }
  } catch {}
  return 'db_default';
}

async function runSchemaOnPool(targetPool, label = 'active DB') {
  const sql = loadSchemaSql();
  const statements = splitSqlStatements(sql);
  let executed = 0;
  const warnings = [];

  for (const stmt of statements) {
    if (!stmt || stmt.length < 5) continue;
    try {
      await targetPool.query(stmt);
      executed++;
    } catch (err) {
      const msg = err.message || '';
      const code = err.code || '';
      // Ignore benign idempotency / extension-permission errors
      if (
        /already exists|duplicate|extension "pgcrypto"/i.test(msg) ||
        ['42P07', '42710', '23505'].includes(code)
      ) {
        continue;
      }
      // If a FK fails because src_businesses/src_users is missing on a minimal failover node,
      // retry CREATE TABLE with inline REFERENCES clauses stripped so the module still functions.
      if (/^CREATE TABLE/i.test(stmt) && /does not exist/i.test(msg) && /src_(businesses|users)/i.test(msg)) {
        const fallbackStmt = stmt.replace(/\s+REFERENCES\s+src_(?:businesses|users)\([^)]+\)(?:\s+ON\s+DELETE\s+(?:SET\s+NULL|CASCADE|RESTRICT))?/gi, '');
        try {
          await targetPool.query(fallbackStmt);
          executed++;
          console.warn(`⚠️  [${label}] Created table without optional src_users/src_businesses FK`);
          continue;
        } catch (fallbackErr) {
          warnings.push(fallbackErr.message.split('\n')[0]);
        }
      }
      warnings.push(`${msg.split('\n')[0]} (code=${code})`);
      console.warn(`⚠️  [${label}] PFC migration warning: ${msg.split('\n')[0]}`);
    }
  }

  // Verify the core table actually exists before declaring success
  await targetPool.query('SELECT 1 FROM private_file_requests LIMIT 1');
  await targetPool.query('SELECT 1 FROM private_file_settings LIMIT 1');

  // Idempotent column upgrades for existing live installations
  const upgradeCols = [
    `ALTER TABLE private_file_requests ADD COLUMN IF NOT EXISTS last_emailed_at TIMESTAMPTZ`,
    `ALTER TABLE private_file_requests ADD COLUMN IF NOT EXISTS email_sent_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE private_file_requests ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ`,
    `ALTER TABLE private_file_settings ADD COLUMN IF NOT EXISTS auto_email_on_create BOOLEAN NOT NULL DEFAULT TRUE`,
    `ALTER TABLE private_file_settings ADD COLUMN IF NOT EXISTS auto_notify_customer_user BOOLEAN NOT NULL DEFAULT TRUE`,
  ];
  for (const colSql of upgradeCols) {
    await targetPool.query(colSql).catch(() => {});
  }
  return { executed, warnings };
}

/**
 * Ensures Private File Collection tables exist on the currently active DB node.
 * Safe under multi-DB failover: tracks initialized state per active node key,
 * deduplicates concurrent callers, and supports force re-initialization on 42P01.
 */
async function ensurePrivateFileTables({ force = false } = {}) {
  const nodeKey = getActiveNodeKey();

  if (!force && _initializedNodes.has(nodeKey)) {
    return true;
  }

  if (_inFlightByNode.has(nodeKey)) {
    return _inFlightByNode.get(nodeKey);
  }

  const work = (async () => {
    try {
      // Fast check first — avoids running DDL on every cold start once tables exist
      if (!force) {
        try {
          await pool.query('SELECT 1 FROM private_file_requests LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_requirements LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_submissions LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_uploads LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_activity_logs LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_templates LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_settings LIMIT 1');
          await pool.query('SELECT 1 FROM private_file_upload_chunks LIMIT 1');
          // Ensure newly added auto-email/notification columns exist on live DBs
          await pool.query('ALTER TABLE private_file_requests ADD COLUMN IF NOT EXISTS last_emailed_at TIMESTAMPTZ').catch(() => {});
          await pool.query('ALTER TABLE private_file_requests ADD COLUMN IF NOT EXISTS email_sent_count INTEGER NOT NULL DEFAULT 0').catch(() => {});
          await pool.query('ALTER TABLE private_file_requests ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ').catch(() => {});
          await pool.query('ALTER TABLE private_file_settings ADD COLUMN IF NOT EXISTS auto_email_on_create BOOLEAN NOT NULL DEFAULT TRUE').catch(() => {});
          await pool.query('ALTER TABLE private_file_settings ADD COLUMN IF NOT EXISTS auto_notify_customer_user BOOLEAN NOT NULL DEFAULT TRUE').catch(() => {});
          await pool.query('INSERT INTO private_file_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
          _initializedNodes.add(nodeKey);
          return true;
        } catch (checkErr) {
          // Proceed to full schema creation if any table is missing
          if (checkErr.code !== '42P01' && !/does not exist/i.test(checkErr.message || '')) {
            // Re-throw real connectivity errors so callers see the true DB issue
            throw checkErr;
          }
        }
      }

      const result = await runSchemaOnPool(pool, nodeKey);
      // Re-resolve active node key in case failover happened during DDL execution
      const finalKey = getActiveNodeKey();
      _initializedNodes.add(nodeKey);
      _initializedNodes.add(finalKey);
      console.log(`✅ Private File Collection tables ensured on ${finalKey} (${result.executed} statements)`);
      return true;
    } finally {
      _inFlightByNode.delete(nodeKey);
    }
  })();

  _inFlightByNode.set(nodeKey, work);
  return work;
}

function resetPrivateFileMigrationCache(nodeKey = null) {
  if (nodeKey) _initializedNodes.delete(nodeKey);
  else _initializedNodes.clear();
}

/**
 * Express middleware that guarantees tables exist on the active failover DB node
 * before executing Private File Collection route handlers.
 */
async function requirePrivateFileTables(req, res, next) {
  try {
    await ensurePrivateFileTables();
    next();
  } catch (err) {
    console.error('[PFC Migration Middleware] failed:', err.code, err.message);
    res.status(503).json({
      message: `Private File Collection database is unavailable: ${err.message || 'Please retry shortly.'}`,
      code: err.code || 'PFC_DB_UNAVAILABLE',
    });
  }
}

/**
 * Helper to detect missing-table PostgreSQL errors (e.g., after DB failover).
 */
function isMissingTableError(err) {
  return err?.code === '42P01' || /relation "private_file_/i.test(err?.message || '');
}

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  ensurePrivateFileTables({ force: true })
    .then(() => {
      console.log('Migration complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = {
  splitSqlStatements,
  runSchemaOnPool,
  ensurePrivateFileTables,
  resetPrivateFileMigrationCache,
  requirePrivateFileTables,
  isMissingTableError,
};

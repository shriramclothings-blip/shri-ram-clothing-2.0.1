'use strict';

const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { getDatabaseUrls, cleanDatabaseUrl } = require('./config/dbUrls');

/**
 * Industrial Zero-Downtime Database Synchronization Engine
 * - Discovers ALL public schema tables dynamically (zero missing tables)
 * - Computes topological FK parent-before-child ordering automatically
 * - Uses batched ON CONFLICT upserts (no destructive TRUNCATE CASCADE on live failover DBs)
 * - Retries circular FK dependencies cleanly in Pass 2
 * - Safely skips quota-exceeded / unreachable targets without aborting healthy targets
 * - Resets serial/identity sequences after sync so primary keys stay consistent
 */

const RAW_URLS = getDatabaseUrls();

function cleanUrl(raw) {
  return cleanDatabaseUrl(raw);
}

function makePool(url) {
  return new Pool({
    connectionString: cleanUrl(url),
    ssl: { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
}

async function pingPool(p) {
  const c = await p.connect();
  try {
    await c.query('SELECT 1');
    return { ok: true };
  } finally {
    c.release();
  }
}

async function getTopologicalTables(client) {
  const tablesRes = await client.query(`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);
  const allTables = tablesRes.rows.map((r) => r.tablename);
  const tableSet = new Set(allTables);

  // Build parent -> child edges from foreign keys
  const fkRes = await client.query(`
    SELECT DISTINCT
      tc.relname AS child_table,
      pc.relname AS parent_table
    FROM pg_constraint con
    JOIN pg_class tc ON tc.oid = con.conrelid
    JOIN pg_class pc ON pc.oid = con.confrelid
    JOIN pg_namespace n ON n.oid = tc.relnamespace
    WHERE con.contype = 'f'
      AND n.nspname = 'public'
      AND tc.relname <> pc.relname
  `);

  const inDegree = new Map();
  const childrenOf = new Map();
  for (const t of allTables) {
    inDegree.set(t, 0);
    childrenOf.set(t, new Set());
  }
  for (const { child_table, parent_table } of fkRes.rows) {
    if (!tableSet.has(child_table) || !tableSet.has(parent_table)) continue;
    const set = childrenOf.get(parent_table);
    if (!set.has(child_table)) {
      set.add(child_table);
      inDegree.set(child_table, (inDegree.get(child_table) || 0) + 1);
    }
  }

  const queue = allTables.filter((t) => inDegree.get(t) === 0);
  const ordered = [];
  while (queue.length) {
    const cur = queue.shift();
    ordered.push(cur);
    for (const ch of childrenOf.get(cur) || []) {
      const next = inDegree.get(ch) - 1;
      inDegree.set(ch, next);
      if (next === 0) queue.push(ch);
    }
  }
  // Append any cycle participants deterministically
  const seen = new Set(ordered);
  for (const t of allTables) {
    if (!seen.has(t)) ordered.push(t);
  }
  return ordered;
}

async function getBulkSchemaMeta(client, tableNames) {
  const colRes = await client.query(`
    SELECT table_name, column_name, data_type, is_generated
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `);
  const pkRes = await client.query(`
    SELECT c.relname AS table_name, a.attname AS column_name, array_position(i.indkey, a.attnum) AS pos
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
    WHERE n.nspname = 'public'
      AND i.indisprimary
    ORDER BY c.relname, pos
  `);

  const metaMap = new Map();
  for (const t of tableNames) {
    metaMap.set(t, { columns: [], pkCols: [] });
  }
  for (const row of colRes.rows) {
    if (row.is_generated === 'ALWAYS') continue;
    let entry = metaMap.get(row.table_name);
    if (!entry) {
      entry = { columns: [], pkCols: [] };
      metaMap.set(row.table_name, entry);
    }
    entry.columns.push({ column_name: row.column_name, data_type: row.data_type });
  }
  for (const row of pkRes.rows) {
    const entry = metaMap.get(row.table_name);
    if (entry) entry.pkCols.push(row.column_name);
  }
  return metaMap;
}

async function getBulkTableCounts(client, tableNames) {
  const counts = new Map();
  const CHUNK = 50;
  for (let i = 0; i < tableNames.length; i += CHUNK) {
    const slice = tableNames.slice(i, i + CHUNK);
    const unionSql = slice
      .map((t) => `SELECT '${t.replace(/'/g, "''")}' AS tbl, COUNT(*)::int AS cnt FROM "${t.replace(/"/g, '""')}"`)
      .join(' UNION ALL ');
    try {
      const res = await client.query(unionSql);
      for (const r of res.rows) counts.set(r.tbl, r.cnt);
    } catch (_) {
      for (const t of slice) {
        try {
          const r = await client.query(`SELECT COUNT(*)::int AS cnt FROM "${t.replace(/"/g, '""')}"`);
          counts.set(t, r.rows[0]?.cnt || 0);
        } catch {
          counts.set(t, -1);
        }
      }
    }
  }
  return counts;
}

async function getTableMeta(client, tableName) {
  const colsRes = await client.query(
    `SELECT column_name, data_type, is_generated
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  const pkRes = await client.query(
    `SELECT a.attname AS column_name
     FROM pg_index i
     JOIN pg_class c ON c.oid = i.indrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
     WHERE n.nspname = 'public'
       AND c.relname = $1
       AND i.indisprimary
     ORDER BY array_position(i.indkey, a.attnum)`,
    [tableName]
  );

  const columns = colsRes.rows.filter((c) => c.is_generated !== 'ALWAYS');
  const pkCols = pkRes.rows.map((r) => r.column_name);
  return { columns, pkCols };
}

function encodeParamValue(val, dataType) {
  if (val === null || val === undefined) return null;
  if (dataType === 'json' || dataType === 'jsonb') {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  return val;
}

async function syncTable(sourcePool, targetPool, tableName, { allowDeletes = false, srcMeta = null, dstMeta = null, srcRowCount = null } = {}) {
  const srcClient = await sourcePool.connect();
  const dstClient = await targetPool.connect();

  try {
    const resolvedSrcMeta = srcMeta || (await getTableMeta(srcClient, tableName));
    const resolvedDstMeta = dstMeta || (await getTableMeta(dstClient, tableName));

    if (!resolvedSrcMeta.columns.length || !resolvedDstMeta.columns.length) {
      return { synced: false, skipped: true, reason: 'missing_in_one_node' };
    }

    const dstColMap = new Map(resolvedDstMeta.columns.map((c) => [c.column_name, c]));
    const commonCols = resolvedSrcMeta.columns.filter((c) => dstColMap.has(c.column_name));
    if (!commonCols.length) return { synced: false, skipped: true, reason: 'no_common_cols' };

    const pkCols = resolvedDstMeta.pkCols.filter((pk) => dstColMap.has(pk));
    const colNames = commonCols.map((c) => c.column_name);
    const colListSql = colNames.map((c) => `"${c}"`).join(', ');

    const totalRows =
      typeof srcRowCount === 'number' && srcRowCount >= 0
        ? srcRowCount
        : (await srcClient.query(`SELECT COUNT(*)::int AS cnt FROM "${tableName}"`)).rows[0]?.cnt || 0;

    if (totalRows === 0) {
      // NEVER wipe target rows during failover sync unless explicitly requested
      if (allowDeletes && pkCols.length) {
        await dstClient.query(`DELETE FROM "${tableName}"`).catch(() => {});
      }
      return { synced: true, rowsCopied: 0 };
    }

    // Order rows deterministically when reading source
    const orderBy = pkCols.length ? pkCols.map((c) => `"${c}"`).join(', ') : `"${colNames[0]}"`;
    const BATCH = Math.max(10, Math.min(200, Math.floor(4000 / Math.max(1, colNames.length))));
    const updateCols = colNames.filter((c) => !pkCols.includes(c));
    const conflictSql = pkCols.length
      ? updateCols.length
        ? `ON CONFLICT (${pkCols.map((c) => `"${c}"`).join(', ')}) DO UPDATE SET ${updateCols
            .map((c) => `"${c}" = EXCLUDED."${c}"`)
            .join(', ')}`
        : `ON CONFLICT (${pkCols.map((c) => `"${c}"`).join(', ')}) DO NOTHING`
      : '';

    let copiedRows = 0;
    let offset = 0;

    // For append-only/no-PK tables, skip rewriting if exact same count or unless allowDeletes is true
    if (!pkCols.length) {
      const dstCnt = await dstClient.query(`SELECT COUNT(*)::int AS cnt FROM "${tableName}"`);
      if (dstCnt.rows[0]?.cnt === totalRows) {
        return { synced: true, rowsCopied: 0 };
      }
      if (!allowDeletes && dstCnt.rows[0]?.cnt > 0) {
        return { synced: false, skipped: true, reason: 'no_pk_non_destructive_skip' };
      }
      if (allowDeletes) {
        await dstClient.query(`DELETE FROM "${tableName}"`).catch(() => {});
      }
    }

    while (offset < totalRows) {
      const rowsRes = await srcClient.query(
        `SELECT ${colListSql} FROM "${tableName}" ORDER BY ${orderBy} LIMIT $1 OFFSET $2`,
        [BATCH, offset]
      );
      if (!rowsRes.rows.length) break;

      const valuesSql = [];
      const params = [];
      let pIdx = 1;
      for (const row of rowsRes.rows) {
        const ph = commonCols.map((c) => {
          params.push(encodeParamValue(row[c.column_name], dstColMap.get(c.column_name)?.data_type));
          return `$${pIdx++}`;
        });
        valuesSql.push(`(${ph.join(', ')})`);
      }

      await dstClient.query(
        `INSERT INTO "${tableName}" (${colListSql}) VALUES ${valuesSql.join(', ')} ${conflictSql}`,
        params
      );

      copiedRows += rowsRes.rows.length;
      offset += rowsRes.rows.length;
    }

    // Remove deleted rows ONLY when allowDeletes is explicitly opted in.
    // Default failover sync is strictly additive/upsert-only so writes made on a backup
    // DB during a primary outage (e.g. Shiv Novelty NX products/orders) are NEVER wiped!
    if (allowDeletes && pkCols.length === 1 && pkCols[0] === 'id') {
      const srcIds = await srcClient.query(`SELECT id FROM "${tableName}"`);
      const idArr = srcIds.rows.map((r) => r.id);
      if (idArr.length) {
        await dstClient.query(`DELETE FROM "${tableName}" WHERE NOT (id = ANY($1))`, [idArr]).catch(() => {});
      }
    }

    // Sync serial/identity sequences so future inserts on failover target never collide
    if (pkCols.length === 1) {
      const pk = pkCols[0];
      await dstClient
        .query(
          `SELECT CASE WHEN pg_get_serial_sequence($1, $2) IS NOT NULL
             THEN setval(pg_get_serial_sequence($1, $2), COALESCE((SELECT MAX("${pk}") FROM "${tableName}"), 1), true)
             ELSE NULL END`,
          [tableName, pk]
        )
        .catch(() => {});
    }

    return { synced: true, rowsCopied: copiedRows };
  } catch (err) {
    return { synced: false, error: err.message, code: err.code };
  } finally {
    srcClient.release();
    dstClient.release();
  }
}

async function syncDatabases(sourceIndex = 0, targetIndices = null, options = {}) {
  const { allowDeletes = false } = options;
  const urls = getDatabaseUrls();
  const resolvedTargets = Array.isArray(targetIndices) && targetIndices.length > 0
    ? targetIndices
    : urls.map((_, i) => i).filter((i) => i !== sourceIndex);

  console.log('\n🔄 Starting Full Schema-Wide Database Synchronization...');
  console.log(`   Source: DB${sourceIndex + 1} -> Targets: ${resolvedTargets.map((i) => `DB${i + 1}`).join(', ')}`);

  if (!urls[sourceIndex]) {
    console.error(`❌ Source database DB${sourceIndex + 1} not configured`);
    return { ok: false, error: 'Source DB not configured' };
  }

  const sourcePool = makePool(urls[sourceIndex]);
  const summary = { ok: true, source: sourceIndex + 1, targets: [] };

  try {
    await pingPool(sourcePool);
    const srcClient = await sourcePool.connect();
    let orderedTables = [];
    let srcMetaMap = new Map();
    let srcCountsMap = new Map();
    try {
      orderedTables = await getTopologicalTables(srcClient);
      srcMetaMap = await getBulkSchemaMeta(srcClient, orderedTables);
      srcCountsMap = await getBulkTableCounts(srcClient, orderedTables);
    } finally {
      srcClient.release();
    }

    for (const targetIndex of resolvedTargets) {
      if (targetIndex === sourceIndex || !urls[targetIndex]) continue;
      const targetPool = makePool(urls[targetIndex]);

      try {
        try {
          await pingPool(targetPool);
        } catch (pingErr) {
          console.warn(`⏭️  Skipping DB${targetIndex + 1} (${pingErr.message.split('\n')[0]})`);
          summary.targets.push({ node: targetIndex + 1, skipped: true, reason: pingErr.message });
          continue;
        }

        const dstMetaClient = await targetPool.connect();
        let dstMetaMap = new Map();
        try {
          dstMetaMap = await getBulkSchemaMeta(dstMetaClient, orderedTables);
        } finally {
          dstMetaClient.release();
        }

        const results = { node: targetIndex + 1, success: 0, failed: 0, skipped: 0, totalRows: 0, errors: [] };
        const deferred = [];

        for (const tableName of orderedTables) {
          const srcMeta = srcMetaMap.get(tableName);
          const dstMeta = dstMetaMap.get(tableName);
          if (!srcMeta?.columns.length || !dstMeta?.columns.length) {
            results.skipped++;
            continue;
          }
          const srcRowCount = srcCountsMap.get(tableName);
          if (srcRowCount === 0 && !allowDeletes) {
            results.success++;
            continue;
          }
          const r = await syncTable(sourcePool, targetPool, tableName, {
            allowDeletes,
            srcMeta,
            dstMeta,
            srcRowCount,
          });
          if (r.synced) {
            results.success++;
            results.totalRows += r.rowsCopied || 0;
          } else if (r.skipped) {
            results.skipped++;
          } else if (r.code === '23503') {
            deferred.push(tableName);
          } else {
            results.failed++;
            results.errors.push({ table: tableName, error: r.error });
          }
        }

        // Pass 2: retry FK-deferred / circular-reference tables cleanly
        for (const tableName of deferred) {
          const r = await syncTable(sourcePool, targetPool, tableName, {
            allowDeletes,
            srcMeta: srcMetaMap.get(tableName),
            dstMeta: dstMetaMap.get(tableName),
            srcRowCount: srcCountsMap.get(tableName),
          });
          if (r.synced) {
            results.success++;
            results.totalRows += r.rowsCopied || 0;
          } else {
            results.failed++;
            results.errors.push({ table: tableName, error: r.error });
          }
        }

        console.log(
          `✅ Sync DB${sourceIndex + 1} → DB${targetIndex + 1}: ${results.success} tables OK, ${results.totalRows} rows, ${results.failed} errors`
        );
        if (results.errors.length) {
          console.warn('   ⚠️ Table sync warnings:', results.errors.slice(0, 5));
        }
        summary.targets.push(results);
      } finally {
        await targetPool.end().catch(() => {});
      }
    }
  } finally {
    await sourcePool.end().catch(() => {});
  }

  return summary;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let sourceIndex = 0;
  let targetIndices = null;
  const sArg = args.indexOf('--source');
  if (sArg !== -1 && args[sArg + 1]) sourceIndex = parseInt(args[sArg + 1], 10) - 1;
  const tArg = args.indexOf('--targets');
  if (tArg !== -1 && args[tArg + 1]) targetIndices = args[tArg + 1].split(',').map((i) => parseInt(i.trim(), 10) - 1);

  syncDatabases(sourceIndex, targetIndices)
    .then((res) => {
      console.log('Done:', JSON.stringify(res));
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Fatal sync error:', err);
      process.exit(1);
    });
}

module.exports = { syncDatabases, getTopologicalTables };

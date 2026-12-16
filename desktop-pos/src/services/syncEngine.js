import { api } from './api';
import { vault } from './vault';

const QUEUE_KEY = 'offline_tx_queue';
const CATALOG_KEY = 'cached_catalog_snapshot';

export function generateUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'pos-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

export async function cacheCatalogSnapshot(products) {
  if (!Array.isArray(products) || products.length === 0) return;
  await vault.set(CATALOG_KEY, {
    saved_at: new Date().toISOString(),
    products,
  });
}

export async function getCachedCatalogSnapshot() {
  return await vault.get(CATALOG_KEY, { saved_at: null, products: [] });
}

export async function getOfflineQueue() {
  const list = await vault.get(QUEUE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export async function enqueueOfflineTransaction(payload) {
  const queue = await getOfflineQueue();
  const entry = {
    local_id: generateUuid(),
    idempotency_key: payload.idempotency_key || generateUuid(),
    client_created_at: new Date().toISOString(),
    status: 'pending',
    error_message: null,
    conflicts: null,
    payload,
  };
  queue.push(entry);
  await vault.set(QUEUE_KEY, queue);
  if (window.posDesktop) {
    window.posDesktop.writeLog('info', 'Offline POS sale queued locally', {
      local_id: entry.local_id,
      total: payload.expected_total,
    });
  }
  return entry;
}

export async function removeOfflineQueueItem(localId) {
  const queue = await getOfflineQueue();
  const next = queue.filter((q) => q.local_id !== localId);
  await vault.set(QUEUE_KEY, next);
  return next;
}

export async function clearSyncedFromQueue() {
  const queue = await getOfflineQueue();
  const next = queue.filter((q) => q.status !== 'synced');
  await vault.set(QUEUE_KEY, next);
  return next;
}

export async function syncPendingOfflineQueue(deviceFingerprint) {
  const queue = await getOfflineQueue();
  const toSync = queue.filter((q) => q.status === 'pending' || q.status === 'retry');
  if (!toSync.length) {
    return { synced: 0, conflicts: 0, results: [], remaining: queue.length };
  }

  const batchPayload = toSync.map((entry) => ({
    ...entry.payload,
    idempotency_key: entry.idempotency_key,
    client_created_at: entry.client_created_at,
    device_fingerprint: deviceFingerprint,
  }));

  const res = await api.post('/pos/sync/batch', { transactions: batchPayload });
  const results = res.data?.results || [];

  const updated = queue.map((entry) => {
    const match = results.find((r) => r.idempotency_key === entry.idempotency_key);
    if (!match) return entry;
    if (match.status === 'synced' || match.status === 'duplicate') {
      return { ...entry, status: 'synced', synced_order_id: match.order_id, bill_no: match.bill_no, error_message: null };
    }
    if (match.status === 'conflict') {
      return { ...entry, status: 'conflict', error_message: match.error || 'Stock conflict', conflicts: match.conflicts || null };
    }
    return { ...entry, status: 'failed', error_message: match.error || 'Sync failed' };
  });

  await vault.set(QUEUE_KEY, updated);

  const syncedCount = updated.filter((u) => u.status === 'synced').length;
  const conflictCount = updated.filter((u) => u.status === 'conflict').length;
  return { synced: syncedCount, conflicts: conflictCount, results, queue: updated };
}

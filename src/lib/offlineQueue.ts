import type { GpsPing } from '../types/mehfooz';
import { safeGetStorageItem, safeJsonParse, safeSetStorageItem } from './storage';

export const OFFLINE_QUEUE_KEY = 'mehfooz_offline_ping_queue_v1';
const IDB_NAME = 'mehfooz_offline_db_v1';
const IDB_STORE = 'queued_pings';

export interface QueuedPingRecord {
  ping: GpsPing;
  attempts: number;
  queuedAt: string;
  nextRetryAt: number;
}

function isValidGpsPing(value: unknown): value is GpsPing {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<GpsPing>;
  return (
    typeof p.id === 'string' &&
    typeof p.incidentId === 'string' &&
    typeof p.lat === 'number' &&
    Number.isFinite(p.lat) &&
    typeof p.lng === 'number' &&
    Number.isFinite(p.lng) &&
    typeof p.accuracy === 'number' &&
    Number.isFinite(p.accuracy) &&
    typeof p.timestamp === 'string'
  );
}

function isValidQueueArray(value: unknown): value is QueuedPingRecord[] {
  if (!Array.isArray(value)) return false;
  return value.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const rec = item as Partial<QueuedPingRecord>;
    return (
      isValidGpsPing(rec.ping) &&
      typeof rec.attempts === 'number' &&
      Number.isFinite(rec.attempts) &&
      typeof rec.queuedAt === 'string' &&
      typeof rec.nextRetryAt === 'number' &&
      Number.isFinite(rec.nextRetryAt)
    );
  });
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'ping.id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutQueue(queue: QueuedPingRecord[]): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.clear();
      queue.forEach((rec) => {
        store.put(rec);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore IndexedDB quota/context failures; localStorage remains primary sync store
  } finally {
    db.close();
  }
}

export async function loadOfflineQueueFromIndexedDb(): Promise<QueuedPingRecord[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  try {
    return await new Promise<QueuedPingRecord[]>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = req.result;
        resolve(isValidQueueArray(items) ? items : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/**
 * Pure exponential backoff calculation (capped at 30 seconds).
 * Base delay: 1000ms * 2^(attempt - 1)
 */
export function calculateBackoffMs(attempt: number, baseMs = 1000, maxMs = 30_000): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
}

export function enqueueOfflinePingRecord(
  queue: QueuedPingRecord[],
  ping: GpsPing,
  nowMs = Date.now()
): QueuedPingRecord[] {
  if (queue.some((item) => item.ping.id === ping.id)) {
    return queue;
  }
  return [
    ...queue,
    {
      ping: { ...ping, syncedFromOffline: true },
      attempts: 0,
      queuedAt: new Date(nowMs).toISOString(),
      nextRetryAt: nowMs,
    },
  ];
}

export function markAttemptFailed(
  queue: QueuedPingRecord[],
  pingId: string,
  nowMs = Date.now()
): QueuedPingRecord[] {
  return queue.map((item) => {
    if (item.ping.id !== pingId) return item;
    const nextAttempts = item.attempts + 1;
    return {
      ...item,
      attempts: nextAttempts,
      nextRetryAt: nowMs + calculateBackoffMs(nextAttempts),
    };
  });
}

export function loadOfflineQueue(): QueuedPingRecord[] {
  const raw = safeGetStorageItem(OFFLINE_QUEUE_KEY);
  return safeJsonParse(raw, isValidQueueArray) ?? [];
}

export function saveOfflineQueue(queue: QueuedPingRecord[]): void {
  try {
    safeSetStorageItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore serialization errors gracefully
  }
  // Best-effort mirror to IndexedDB so offline GPS pings survive storage pressure
  void idbPutQueue(queue).catch(() => {});
}

export async function hydrateOfflineQueue(): Promise<QueuedPingRecord[]> {
  const local = loadOfflineQueue();
  const idb = await loadOfflineQueueFromIndexedDb();
  if (idb.length === 0) return local;

  const mergedMap = new Map<string, QueuedPingRecord>();
  for (const item of [...idb, ...local]) {
    mergedMap.set(item.ping.id, item);
  }
  const merged = [...mergedMap.values()].sort(
    (a, b) => new Date(a.ping.timestamp).getTime() - new Date(b.ping.timestamp).getTime()
  );
  saveOfflineQueue(merged);
  return merged;
}

export function enqueueOfflinePing(ping: GpsPing): QueuedPingRecord[] {
  const next = enqueueOfflinePingRecord(loadOfflineQueue(), ping);
  saveOfflineQueue(next);
  return next;
}

export function clearOfflineQueue(): void {
  saveOfflineQueue([]);
}

/**
 * Flush queued pings chronologically with exponential backoff retry handling.
 * Calls deliverPing for each record; retains any failed records with incremented backoff.
 */
export async function flushOfflineQueue(
  deliverPing: (ping: GpsPing) => boolean | Promise<boolean>,
  options?: { ignoreBackoff?: boolean; maxRetriesPerFlush?: number }
): Promise<{ flushed: GpsPing[]; remaining: QueuedPingRecord[]; attemptsMade: number }> {
  let queue = loadOfflineQueue();
  if (queue.length === 0) {
    return { flushed: [], remaining: [], attemptsMade: 0 };
  }

  queue = [...queue].sort(
    (a, b) => new Date(a.ping.timestamp).getTime() - new Date(b.ping.timestamp).getTime()
  );

  const flushed: GpsPing[] = [];
  const remaining: QueuedPingRecord[] = [];
  const nowMs = Date.now();
  let attemptsMade = 0;

  for (const record of queue) {
    if (!options?.ignoreBackoff && record.nextRetryAt > nowMs) {
      remaining.push(record);
      continue;
    }

    attemptsMade += 1;
    try {
      const ok = await deliverPing({ ...record.ping, syncedFromOffline: true });
      if (ok) {
        flushed.push({ ...record.ping, syncedFromOffline: true });
      } else {
        const nextAttempts = record.attempts + 1;
        remaining.push({
          ...record,
          attempts: nextAttempts,
          nextRetryAt: Date.now() + calculateBackoffMs(nextAttempts),
        });
      }
    } catch {
      const nextAttempts = record.attempts + 1;
      remaining.push({
        ...record,
        attempts: nextAttempts,
        nextRetryAt: Date.now() + calculateBackoffMs(nextAttempts),
      });
    }
  }

  saveOfflineQueue(remaining);
  return { flushed, remaining, attemptsMade };
}

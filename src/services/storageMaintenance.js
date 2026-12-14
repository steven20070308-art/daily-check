export const ESTIMATED_LOCAL_STORAGE_LIMIT = 5 * 1024 * 1024;
const EXPIRED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const usageCache = new WeakMap();

export function getBrowserStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function storageKeys(storage) {
  const keys = [];
  if (!storage) return keys;
  try { for (let index = 0; index < storage.length; index += 1) { const key = storage.key(index); if (key) keys.push(key); } } catch { /* Restricted storage may not expose enumeration. */ }
  return keys;
}

function readJson(storage, key) {
  try { return JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
}

export function writeStorageBackup(storage, key, value, now = new Date()) {
  const previous = readJson(storage, key);
  const backup = { ...value, savedAt: previous?.savedAt || value?.savedAt || now.toISOString() };
  storage.setItem(key, JSON.stringify(backup));
  invalidateStorageUsage(storage);
  return backup;
}

export function invalidateStorageUsage(storage = getBrowserStorage()) {
  if (storage && typeof storage === 'object') usageCache.delete(storage);
}

export function storageUsage(storage = undefined, primaryKey = 'analogy-rpg.mock-data.v1') {
  storage ??= getBrowserStorage();
  if (!storage) return { primaryBytes: 0, syncBackupBytes: 0, importSnapshotBytes: 0, otherBytes: 0, totalBytes: 0 };
  if (usageCache.has(storage)) return usageCache.get(storage);
  const usage = { primaryBytes: 0, syncBackupBytes: 0, importSnapshotBytes: 0, otherBytes: 0, totalBytes: 0 };
  for (const key of storageKeys(storage)) {
    let bytes = 0;
    try { bytes = (key.length + String(storage.getItem(key) || '').length) * 2; } catch { continue; }
    usage.totalBytes += bytes;
    if (key === primaryKey || key.startsWith('analogy-rpg.mock-data.v1.user.')) usage.primaryBytes += bytes;
    else if (/firestore-backup|sync[-.]backup/i.test(key)) usage.syncBackupBytes += bytes;
    else if (/import-snapshot/i.test(key)) usage.importSnapshotBytes += bytes;
    else usage.otherBytes += bytes;
  }
  usageCache.set(storage, usage);
  return usage;
}

function isKnownBackup(key) { return /firestore-backup|sync[-.]backup|import-snapshot/i.test(key); }

export function cleanupStorage({ storage = undefined, aggressive = false, now = new Date(), protectedKeys = [] } = {}) {
  storage ??= getBrowserStorage();
  const protectedSet = new Set(protectedKeys);
  const allKeys = storageKeys(storage);
  // Persisted unresolved conflict markers, when present, protect their explicit backup keys.
  for (const key of allKeys.filter((item) => /sync-conflict|unresolved-conflict/i.test(item))) {
    const marker = readJson(storage, key);
    if (marker?.resolved === false || marker?.unresolved === true || marker?.status === 'unresolved' || marker?.status === 'conflict') {
      for (const backupKey of marker.backupKeys || []) protectedSet.add(backupKey);
    }
  }
  let releasedBytes = 0;
  const removedKeys = [];
  for (const key of allKeys) {
    const value = readJson(storage, key);
    let removable = false;
    if (isKnownBackup(key)) {
      const savedAt = Date.parse(value?.savedAt || '');
      removable = aggressive ? !protectedSet.has(key) : !protectedSet.has(key) && Number.isFinite(savedAt) && now.getTime() - savedAt > EXPIRED_AFTER_MS;
    } else if (/reminder-dismissed/i.test(key)) {
      const date = String(storage.getItem(key) || '');
      const timestamp = Date.parse(`${date}T00:00:00Z`);
      removable = Number.isFinite(timestamp) && now.getTime() - timestamp > 30 * 24 * 60 * 60 * 1000;
    }
    if (!removable) continue;
    try {
      const raw = storage.getItem(key) || '';
      releasedBytes += (key.length + raw.length) * 2;
      storage.removeItem(key);
      removedKeys.push(key);
    } catch { /* Continue cleaning independently removable entries. */ }
  }
  if (removedKeys.length) invalidateStorageUsage(storage);
  return { releasedBytes, removedKeys };
}

export function formatStorageBytes(bytes) { return `${(Math.max(0, bytes) / (1024 * 1024)).toFixed(2)} MB`; }

export const ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS = 5 * 1024 * 1024;
const EXPIRED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const APP_KEY_PREFIXES = ['analogy-rpg.', 'yujian-'];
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
  const raw = JSON.stringify(backup);
  try { storage.setItem(key, raw); }
  catch (error) {
    try { error.requiredChars = estimateAdditionalStorageChars(storage, key, raw); } catch { /* Preserve the original storage failure. */ }
    invalidateStorageUsage(storage);
    throw error;
  }
  invalidateStorageUsage(storage);
  return backup;
}

export function invalidateStorageUsage(storage = getBrowserStorage()) {
  if (storage && typeof storage === 'object') usageCache.delete(storage);
}

function isAppOwnedKey(key) { return APP_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)); }

export function storageUsage(storage = undefined, primaryKey = 'analogy-rpg.mock-data.v1', { fresh = false } = {}) {
  storage ??= getBrowserStorage();
  if (!storage) return { primaryChars: 0, syncBackupChars: 0, importSnapshotChars: 0, yujianOtherChars: 0, otherSiteChars: 0, totalChars: 0 };
  if (fresh) invalidateStorageUsage(storage);
  if (usageCache.has(storage)) return usageCache.get(storage);
  const usage = { primaryChars: 0, syncBackupChars: 0, importSnapshotChars: 0, yujianOtherChars: 0, otherSiteChars: 0, totalChars: 0 };
  for (const key of storageKeys(storage)) {
    let chars = 0;
    try { chars = key.length + String(storage.getItem(key) ?? '').length; } catch { continue; }
    usage.totalChars += chars;
    if (key === primaryKey || key.startsWith('analogy-rpg.mock-data.v1.user.')) usage.primaryChars += chars;
    else if (key.startsWith('analogy-rpg.') && /firestore-backup|sync[-.]backup/i.test(key)) usage.syncBackupChars += chars;
    else if (key.startsWith('analogy-rpg.') && /import-snapshot/i.test(key)) usage.importSnapshotChars += chars;
    else if (isAppOwnedKey(key)) usage.yujianOtherChars += chars;
    else usage.otherSiteChars += chars;
  }
  usageCache.set(storage, usage);
  return usage;
}

export function getStorageUsagePercent(totalChars) {
  return Math.min(110, Math.round(Math.max(0, Number(totalChars) || 0) / ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS * 100));
}

export function formatStorageChars(chars) {
  const estimatedMiB = Math.max(0, Number(chars) || 0) * 2 / (1024 * 1024);
  return `${estimatedMiB.toFixed(2)} MB`;
}

export function estimateAdditionalStorageChars(storage, key, value) {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  let previousChars = 0;
  try {
    const previous = storage?.getItem(key);
    if (previous !== null && previous !== undefined) previousChars = key.length + String(previous).length;
  } catch { /* Use the conservative full-entry estimate when storage cannot be read. */ }
  return Math.max(1, key.length + raw.length - previousChars);
}

function isKnownBackup(key) {
  return key.startsWith('analogy-rpg.') && /firestore-backup|sync[-.]backup|import-snapshot/i.test(key);
}

export function cleanupStorage({ storage = undefined, aggressive = false, now = new Date(), protectedKeys = [] } = {}) {
  storage ??= getBrowserStorage();
  const protectedSet = new Set(protectedKeys);
  const allKeys = storageKeys(storage);
  // Persisted unresolved conflict markers, when present, protect their explicit backup keys.
  for (const key of allKeys.filter((item) => item.startsWith('analogy-rpg.') && /sync-conflict|unresolved-conflict/i.test(item))) {
    const marker = readJson(storage, key);
    if (marker?.resolved === false || marker?.unresolved === true || marker?.status === 'unresolved' || marker?.status === 'conflict') {
      for (const backupKey of marker.backupKeys || []) protectedSet.add(backupKey);
    }
  }
  let releasedChars = 0;
  const removedKeys = [];
  for (const key of allKeys) {
    const value = readJson(storage, key);
    let removable = false;
    if (isKnownBackup(key)) {
      const savedAt = Date.parse(value?.savedAt || '');
      removable = aggressive ? !protectedSet.has(key) : !protectedSet.has(key) && Number.isFinite(savedAt) && now.getTime() - savedAt > EXPIRED_AFTER_MS;
    } else if (isAppOwnedKey(key) && /reminder-dismissed/i.test(key)) {
      const date = String(storage.getItem(key) || '');
      const timestamp = Date.parse(`${date}T00:00:00Z`);
      removable = Number.isFinite(timestamp) && now.getTime() - timestamp > 30 * 24 * 60 * 60 * 1000;
    }
    if (!removable) continue;
    try {
      const raw = storage.getItem(key) || '';
      releasedChars += key.length + raw.length;
      storage.removeItem(key);
      removedKeys.push(key);
    } catch { /* Continue cleaning independently removable entries. */ }
  }
  if (removedKeys.length) invalidateStorageUsage(storage);
  return { releasedChars, removedKeys };
}

export function cleanupStorageForRetry({ storage = undefined, primaryKey = 'analogy-rpg.mock-data.v1', requiredChars = 1, now = new Date(), protectedKeys = [] } = {}) {
  storage ??= getBrowserStorage();
  const result = cleanupStorage({ storage, aggressive: true, now, protectedKeys });
  invalidateStorageUsage(storage);
  const usage = storageUsage(storage, primaryKey, { fresh:true });
  const availableChars = Math.max(0, ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS - usage.totalChars);
  return { ...result, usage, availableChars, enoughSpace: result.releasedChars > 0 && availableChars >= Math.max(1, Number(requiredChars) || 1) };
}

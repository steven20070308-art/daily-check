export const LECTURE_BATCH_STORAGE_PREFIX = 'analogy-rpg.lecture-batch.v1.';

export function lectureBatchStorageKey(storageKey) {
  return `${LECTURE_BATCH_STORAGE_PREFIX}${encodeURIComponent(storageKey || 'demo')}`;
}

export function readLectureBatch(storage, storageKey) {
  try {
    const batch = JSON.parse(storage?.getItem(lectureBatchStorageKey(storageKey)) || 'null');
    if (!batch || batch.storageKey !== storageKey || !Array.isArray(batch.concepts)) return null;
    batch.type = 'lecture-batch';
    batch.running = false;
    batch.cancelRequested = false;
    batch.concepts = batch.concepts.map((item) => item.status === 'generating'
      ? { ...item, status:'waiting', message:'' }
      : item);
    batch.saved = batch.concepts.filter((item) => item.status === 'saved');
    batch.failures = batch.concepts.filter((item) => item.status === 'failed');
    batch.progress = {
      completed:batch.saved.length + batch.failures.length,
      total:batch.selectedCount || batch.concepts.length,
    };
    return batch;
  } catch {
    return null;
  }
}

export function writeLectureBatch(storage, batch) {
  if (!batch?.storageKey || !Array.isArray(batch.concepts)) return false;
  try {
    storage?.setItem(lectureBatchStorageKey(batch.storageKey), JSON.stringify(batch));
    return true;
  } catch {
    return false;
  }
}

export function clearLectureBatch(storage, storageKey) {
  try { storage?.removeItem(lectureBatchStorageKey(storageKey)); } catch { /* the in-memory batch can still finish */ }
}

export function lectureBatchPendingCount(batch) {
  return (batch?.concepts || []).filter((item) => item.status === 'waiting' || item.status === 'generating').length;
}

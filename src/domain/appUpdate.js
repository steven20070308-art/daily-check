export function isAppUpdateVersionMismatch(pageVersion, workerVersion) {
  if (!pageVersion || !workerVersion) return false;
  if (pageVersion === 'dev' || workerVersion === 'dev') return false;
  return pageVersion !== workerVersion;
}

export function getAppUpdateReloadBlocker({ hasUnsavedForm = false, lectureBatchRunning = false, aiWorkRunning = false } = {}) {
  if (hasUnsavedForm) return 'unsaved';
  if (lectureBatchRunning) return 'lecture-batch';
  if (aiWorkRunning) return 'ai';
  return '';
}

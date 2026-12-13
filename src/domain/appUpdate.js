export function isAppUpdateVersionMismatch(pageVersion, workerVersion) {
  if (!pageVersion || !workerVersion) return false;
  if (pageVersion === 'dev' || workerVersion === 'dev') return false;
  return pageVersion !== workerVersion;
}

export function parseDeployedAppVersion(html = '') {
  const match = String(html).match(/(?:\.\/)?src\/app\.js\?v=([a-zA-Z0-9._-]+)/);
  return match?.[1] || '';
}

export function getAppUpdateReloadBlocker({ hasUnsavedForm = false, lectureBatchRunning = false, aiWorkRunning = false } = {}) {
  if (hasUnsavedForm) return 'unsaved';
  if (lectureBatchRunning) return 'lecture-batch';
  if (aiWorkRunning) return 'ai';
  return '';
}

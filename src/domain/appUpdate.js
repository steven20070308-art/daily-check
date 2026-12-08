export function getAppUpdateReloadBlocker({ hasUnsavedForm = false, lectureBatchRunning = false, aiWorkRunning = false } = {}) {
  if (hasUnsavedForm) return 'unsaved';
  if (lectureBatchRunning) return 'lecture-batch';
  if (aiWorkRunning) return 'ai';
  return '';
}

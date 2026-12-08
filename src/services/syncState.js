const ENTITY_COLLECTIONS = new Set([
  'attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'bossBattles', 'syncTombstones',
]);
const PROFILE_IDENTITY_FIELDS = new Set(['uid', 'displayName', 'email', 'photoURL']);

function normalizeSyncValue(value, key = '') {
  if (Array.isArray(value)) {
    const normalized = value.map((item) => normalizeSyncValue(item));
    if (ENTITY_COLLECTIONS.has(key) && normalized.every((item) => item && typeof item === 'object' && typeof item.id === 'string')) {
      normalized.sort((first, second) => first.id.localeCompare(second.id));
    }
    return normalized;
  }
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value)
    .filter((field) => field !== 'updatedAt' && field !== 'ownerUid'
      && !(key === 'profile' && PROFILE_IDENTITY_FIELDS.has(field)))
    .sort()
    .map((field) => [field, normalizeSyncValue(value[field], field)]));
}

export function sameSyncedState(first, second) {
  return JSON.stringify(normalizeSyncValue(first)) === JSON.stringify(normalizeSyncValue(second));
}

export function sortByCreatedAtDescending(items = []) {
  return [...items].sort((first, second) => {
    const timeDifference = (Date.parse(second?.createdAt || second?.updatedAt || '') || 0)
      - (Date.parse(first?.createdAt || first?.updatedAt || '') || 0);
    if (timeDifference) return timeDifference;
    if (Boolean(first?.undoSnapshot) !== Boolean(second?.undoSnapshot)) return first?.undoSnapshot ? -1 : 1;
    return String(first?.id || '').localeCompare(String(second?.id || ''));
  });
}

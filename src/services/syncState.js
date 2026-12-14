import { DEFAULT_DECAY_RULES, DEFAULT_XP_RULES } from '../domain/xpEngine.js';

const ENTITY_COLLECTIONS = new Set([
  'attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'bossBattles', 'quizSets', 'syncTombstones',
]);
const PROFILE_IDENTITY_FIELDS = new Set(['uid', 'displayName', 'email', 'photoURL']);
const ACCOUNT_RECORD_COLLECTIONS = ['attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'bossBattles', 'quizSets'];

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
      && !(key === '' && field === 'syncTombstones')
      && !(key === 'profile' && PROFILE_IDENTITY_FIELDS.has(field)))
    .sort()
    .map((field) => [field, normalizeSyncValue(value[field], field)]));
}

export function sameSyncedState(first, second) {
  return JSON.stringify(normalizeSyncValue(first)) === JSON.stringify(normalizeSyncValue(second));
}

export function mergeSyncTombstones(first = [], second = []) {
  const merged = new Map();
  for (const item of [...(Array.isArray(first) ? first : []), ...(Array.isArray(second) ? second : [])]) {
    if (!item || typeof item !== 'object' || !item.collection || !item.itemId) continue;
    const key = `${item.collection}:${item.itemId}`;
    const previous = merged.get(key);
    if (!previous || String(item.deletedAt || '') > String(previous.deletedAt || '')) merged.set(key, structuredClone(item));
  }
  return [...merged.values()].sort((a, b) => `${a.collection}:${a.itemId}`.localeCompare(`${b.collection}:${b.itemId}`));
}

export function shouldIgnoreWatchedState(local, remote, { localRevision = '', remoteRevision = '', ownWrite = false } = {}) {
  if (ownWrite && localRevision && localRevision === remoteRevision) return true;
  if (!hasSyncedUserData(local) && !hasSyncedUserData(remote)) return true;
  return sameSyncedState(local, remote);
}

export function getPersistedSyncConflictAction(marker, localState, remotePayload, { offline = false } = {}) {
  if (marker?.status !== 'unresolved') return 'continue';
  if (!remotePayload) return offline ? 'restore' : 'clear';
  if (remotePayload.deleted || !remotePayload.state) return 'restore';
  return sameSyncedState(localState, remotePayload.state) ? 'clear' : 'restore';
}

export function isCloudDeletionPending(remotePayload) {
  return remotePayload?.deleted === true && remotePayload?.deletionPending === true;
}

export function hasAccountRecords(state) {
  return Boolean(state && (ACCOUNT_RECORD_COLLECTIONS.some((key) => (state[key] || []).length > 0)
    || Object.keys(state.dailyProgress || {}).length > 0));
}

export function hasSyncedUserData(state) {
  if (!state) return false;
  if (hasAccountRecords(state)) return true;
  const profile = state.profile || {};
  const differsFromDefaults = (value, defaults) => Boolean(value && typeof value === 'object'
    && JSON.stringify(normalizeSyncValue(value)) !== JSON.stringify(normalizeSyncValue(defaults)));
  return Boolean(profile.weeklyReviewGoal || profile.equippedAchievementId || profile.undoCount
    || profile.reminderEnabled === false || (profile.reminderTime && profile.reminderTime !== '20:00')
    || (profile.timezone && profile.timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone)
    || profile.learnerProfile || profile.directionSuggestion
    || differsFromDefaults(profile.xpRules, DEFAULT_XP_RULES)
    || differsFromDefaults(profile.decayDefaults, DEFAULT_DECAY_RULES));
}

// An unsynced namespace has no reliable baseline revision. Ignore profile defaults
// created during login and only treat actual learning records as local user data.
export function hasLocalSyncData(state, syncMeta = {}) {
  return syncMeta.lastSyncedRevision ? hasSyncedUserData(state) : hasAccountRecords(state);
}

export function shouldApplyRemoteWhenLocalEmpty(local, remote, syncMeta = {}) {
  return !hasLocalSyncData(local, syncMeta) && hasSyncedUserData(remote);
}

export function shouldUploadLocalOverEmptyRemote(local, remote, syncMeta = {}) {
  return !hasSyncedUserData(remote) && hasLocalSyncData(local, syncMeta);
}

export function getSyncConflictChoicePolicy(local, remote) {
  const localHasRecords = hasAccountRecords(local);
  const remoteHasRecords = hasAccountRecords(remote);
  if (!localHasRecords && remoteHasRecords) return { recommendedChoice: 'cloud', emptyChoice: 'device' };
  if (localHasRecords && !remoteHasRecords) return { recommendedChoice: 'device', emptyChoice: 'cloud' };
  return { recommendedChoice: '', emptyChoice: '' };
}

export function needsEmptySyncChoiceConfirmation(choice, local, remote) {
  return Boolean(choice && choice === getSyncConflictChoicePolicy(local, remote).emptyChoice);
}

export function saveSystemProfileIdentity(repository, user, state) {
  const profile = state.profile || {};
  const identity = {
    uid: user.uid,
    displayName: user.displayName || user.email || profile.displayName || 'Google 學習者',
    email: user.email || profile.email || '',
    photoURL: user.photoURL || profile.photoURL || '',
  };
  if (['uid','displayName','email','photoURL'].every((field) => (profile[field] || '') === (identity[field] || ''))) return state;
  const updated = structuredClone(state);
  updated.profile = { ...profile, ...identity };
  repository.save(updated, { source:'remote' });
  return repository.load();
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

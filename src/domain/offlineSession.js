export const LAST_GOOGLE_USER_KEY = 'analogy-rpg.last-google-user.v1';
export const PENDING_OFFLINE_LOGOUT_KEY = 'analogy-rpg.pending-offline-logout.v1';
export const AUTH_CONFIRMATION_TIMEOUT_MS = 8_000;

export function createLastGoogleUserRecord(user, now = new Date()) {
  if (!user?.uid) return null;
  return {
    uid: String(user.uid),
    displayName: String(user.displayName || ''),
    email: String(user.email || ''),
    photoURL: String(user.photoURL || ''),
    savedAt: now.toISOString(),
  };
}

export function saveLastGoogleUser(storage, user, now = new Date()) {
  const record = createLastGoogleUserRecord(user, now);
  if (!record) return null;
  try { storage?.setItem(LAST_GOOGLE_USER_KEY, JSON.stringify(record)); } catch { /* Offline fallback is optional when storage is unavailable. */ }
  return record;
}

export function readLastGoogleUser(storage) {
  try {
    const record = JSON.parse(storage?.getItem(LAST_GOOGLE_USER_KEY) || 'null');
    return record && typeof record.uid === 'string' && record.uid ? record : null;
  } catch { return null; }
}

export function clearLastGoogleUser(storage, uid = '') {
  const record = readLastGoogleUser(storage);
  if (uid && record?.uid !== uid) return false;
  try { storage?.removeItem(LAST_GOOGLE_USER_KEY); } catch { /* Keep shutdown safe if storage is unavailable. */ }
  return true;
}

export function clearLastGoogleUserAfterAuthNull(storage, uid, authUser, online = globalThis.navigator?.onLine !== false) {
  if (!uid || authUser || !online) return false;
  return clearLastGoogleUser(storage, uid);
}

export function clearGoogleSessionMarkers(storage, uid = '') {
  const cleared = clearLastGoogleUser(storage, uid);
  const pendingUid = readPendingOfflineLogout(storage);
  if (!uid || pendingUid === uid) clearPendingOfflineLogout(storage);
  return cleared;
}

export function endGoogleSessionOnDevice(storage, uid, { offline = false } = {}) {
  if (!uid) return false;
  clearLastGoogleUser(storage, uid);
  if (offline) savePendingOfflineLogout(storage, uid);
  else if (readPendingOfflineLogout(storage) === uid) clearPendingOfflineLogout(storage);
  return true;
}

export function hasLocalGoogleUserData(storage, baseKey, uid) {
  if (!uid) return false;
  try { return Boolean(storage?.getItem(`${baseKey}.user.${encodeURIComponent(uid)}`)); } catch { return false; }
}

export function chooseStartupSession({ demoMode = false, online = true, lastGoogleUser = null, hasLocalData = false } = {}) {
  if (demoMode) return { mode:'demo', uid:'' };
  if (lastGoogleUser?.uid && hasLocalData) return { mode:online ? 'checking' : 'offline', uid:lastGoogleUser.uid };
  return { mode:'login', uid:'' };
}

export function resolveOfflineAuth(offlineUid, authUser) {
  if (!offlineUid) return 'login';
  if (authUser?.uid === offlineUid) return 'resume';
  if (authUser?.uid) return 'switch';
  return 'login';
}

export function resolveOfflineAccountTransition(previousUid, authUser, pendingLogoutUid = '') {
  if (authUser?.uid && pendingLogoutUid === authUser.uid) {
    return { action:'sign-out', uid:authUser.uid, signOut:true };
  }
  const authResolution = resolveOfflineAuth(previousUid, authUser);
  if (authResolution === 'resume') return { action:'resume', uid:authUser.uid, signOut:false };
  if (authResolution === 'switch') return { action:'switch', previousUid, uid:authUser.uid, signOut:false };
  return { action:'login', uid:'', signOut:false };
}

export function resolveAuthConfirmationTimeout(uid, authResultReceived = false) {
  return uid && !authResultReceived ? 'offline' : 'wait';
}

export function shouldKeepLocalSessionAfterAuthError({ localUid = '', error, online = globalThis.navigator?.onLine !== false } = {}) {
  return Boolean(localUid && isOfflineAuthFailure(error, online));
}

export function markOfflineSyncPending(meta = {}, now = new Date()) {
  return { ...meta, pending:true, localUpdatedAt:now.toISOString() };
}

export function isOfflineAuthFailure(error, online = globalThis.navigator?.onLine !== false) {
  if (!online) return true;
  if (error?.code === 'auth/network-request-failed') return true;
  const message = `${error?.name || ''} ${error?.message || error || ''}`;
  return /failed to fetch dynamically imported module|failed to fetch|network request failed|networkerror|load failed|importing a module script failed/i.test(message);
}

export function isOfflineNetworkAction(action) {
  return new Set([
    'generate-analogy', 'recommend-contexts', 'choose-study-file', 'grade-review-answer',
    'generate-lecture-drafts', 'generate-lecture-quiz', 'grade-quiz-answer', 'retry-lecture-concept', 'resume-lecture-batch',
    'retry-cloud-sync', 'delete-cloud-data',
  ]).has(action);
}

export function savePendingOfflineLogout(storage, uid) {
  if (!uid) return false;
  try { storage?.setItem(PENDING_OFFLINE_LOGOUT_KEY, String(uid)); return true; } catch { return false; }
}

export function readPendingOfflineLogout(storage) {
  try { return storage?.getItem(PENDING_OFFLINE_LOGOUT_KEY) || ''; } catch { return ''; }
}

export function clearPendingOfflineLogout(storage) {
  try { storage?.removeItem(PENDING_OFFLINE_LOGOUT_KEY); } catch { /* Safe during auth callbacks. */ }
}

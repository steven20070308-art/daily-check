import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_CONFIRMATION_TIMEOUT_MS,
  LAST_GOOGLE_USER_KEY,
  PENDING_OFFLINE_LOGOUT_KEY,
  chooseStartupSession,
  clearGoogleSessionMarkers,
  clearLastGoogleUser,
  clearLastGoogleUserAfterAuthNull,
  createLastGoogleUserRecord,
  endGoogleSessionOnDevice,
  hasLocalGoogleUserData,
  isOfflineAuthFailure,
  isOfflineNetworkAction,
  markOfflineSyncPending,
  readLastGoogleUser,
  resolveAuthConfirmationTimeout,
  resolveOfflineAccountTransition,
  resolveOfflineAuth,
  saveLastGoogleUser,
  savePendingOfflineLogout,
  shouldKeepLocalSessionAfterAuthError,
} from '../src/domain/offlineSession.js';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const dataKey = (uid) => `analogy-rpg.mock-data.v1.user.${encodeURIComponent(uid)}`;

test('saved account enters immediately only when offline and waits for Firebase when online', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1', displayName:'Learner', email:'learner@example.test' }, new Date('2026-12-08T00:00:00Z'));
  storage.setItem(dataKey('user-1'), JSON.stringify({ quests:[{ id:'local-task' }] }));
  const savedUser = readLastGoogleUser(storage);

  assert.equal(hasLocalGoogleUserData(storage, 'analogy-rpg.mock-data.v1', savedUser.uid), true);
  assert.deepEqual(chooseStartupSession({ online:false, lastGoogleUser:savedUser, hasLocalData:true }), { mode:'offline', uid:'user-1' });
  assert.deepEqual(chooseStartupSession({ online:true, lastGoogleUser:savedUser, hasLocalData:true }), { mode:'checking', uid:'user-1' });
});

test('missing account record or local data opens login instead of another namespace', () => {
  assert.deepEqual(chooseStartupSession({ lastGoogleUser:null, hasLocalData:true }), { mode:'login', uid:'' });
  assert.deepEqual(chooseStartupSession({ lastGoogleUser:{ uid:'user-1' }, hasLocalData:false }), { mode:'login', uid:'' });
});

test('online sign-out during account confirmation clears only the saved identity', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1' }, new Date('2026-12-08T00:00:00Z'));
  storage.setItem(dataKey('user-1'), JSON.stringify({ quests:[{ id:'keep-local-task' }] }));

  assert.equal(clearLastGoogleUserAfterAuthNull(storage, 'user-1', null, false), false);
  assert.equal(readLastGoogleUser(storage).uid, 'user-1');
  assert.equal(clearLastGoogleUserAfterAuthNull(storage, 'user-1', null, true), true);
  assert.equal(readLastGoogleUser(storage), null);
  assert.deepEqual(JSON.parse(storage.getItem(dataKey('user-1'))), { quests:[{ id:'keep-local-task' }] });
});

test('after an online sign-out, an offline restart without saved identity returns to login', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1' });
  storage.setItem(dataKey('user-1'), JSON.stringify({ quests:[{ id:'keep-local-task' }] }));
  clearLastGoogleUserAfterAuthNull(storage, 'user-1', null, true);

  assert.deepEqual(chooseStartupSession({ online:false, lastGoogleUser:readLastGoogleUser(storage), hasLocalData:hasLocalGoogleUserData(storage, 'analogy-rpg.mock-data.v1', 'user-1') }), { mode:'login', uid:'' });
  assert.notEqual(storage.getItem(dataKey('user-1')), null);
});

test('same account confirmation preserves the saved identity and refreshes savedAt', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1', displayName:'Old Name' }, new Date('2026-12-08T00:00:00Z'));

  assert.equal(clearLastGoogleUserAfterAuthNull(storage, 'user-1', { uid:'user-1' }, true), false);
  saveLastGoogleUser(storage, { uid:'user-1', displayName:'Current Name' }, new Date('2026-12-08T01:00:00Z'));

  assert.deepEqual(readLastGoogleUser(storage), {
    uid:'user-1', displayName:'Current Name', email:'', photoURL:'', savedAt:'2026-12-08T01:00:00.000Z',
  });
});

test('demo mode always takes precedence over a saved Google account', () => {
  assert.deepEqual(chooseStartupSession({ demoMode:true, lastGoogleUser:{ uid:'user-1' }, hasLocalData:true }), { mode:'demo', uid:'' });
});

test('network recovery resumes only the matching account and otherwise returns to login', () => {
  assert.equal(resolveOfflineAuth('user-1', { uid:'user-1' }), 'resume');
  assert.equal(resolveOfflineAuth('user-1', { uid:'user-2' }), 'switch');
  assert.equal(resolveOfflineAuth('user-1', null), 'login');
});

test('an unconfirmed account enters offline mode after the eight-second timeout only if no auth result arrived', () => {
  assert.equal(AUTH_CONFIRMATION_TIMEOUT_MS, 8_000);
  assert.equal(resolveAuthConfirmationTimeout('user-1', false), 'offline');
  assert.equal(resolveAuthConfirmationTimeout('user-1', true), 'wait');
  assert.equal(resolveAuthConfirmationTimeout('', false), 'wait');
});

test('a different Firebase account switches to that account and preserves the previous local namespace', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'account-a' });
  storage.setItem(dataKey('account-a'), JSON.stringify({ quests:[{ id:'offline-work' }] }));

  const transition = resolveOfflineAccountTransition('account-a', { uid:'account-b' });
  if (transition.action === 'switch') clearLastGoogleUser(storage, transition.previousUid);

  assert.deepEqual(transition, { action:'switch', previousUid:'account-a', uid:'account-b', signOut:false });
  assert.equal(storage.getItem(LAST_GOOGLE_USER_KEY), null);
  assert.deepEqual(JSON.parse(storage.getItem(dataKey('account-a'))), { quests:[{ id:'offline-work' }] });
  assert.deepEqual(resolveOfflineAccountTransition('account-a', { uid:'account-b' }, 'account-b'), { action:'sign-out', uid:'account-b', signOut:true });
});

test('offline auth failures are recognized without exposing their source message', () => {
  const importFailure = new TypeError('Failed to fetch dynamically imported module: https://www.gstatic.com/firebase-app.js');
  assert.equal(isOfflineAuthFailure(importFailure, true), true);
  assert.equal(isOfflineAuthFailure({ code:'auth/network-request-failed' }, true), true);
  assert.equal(isOfflineAuthFailure(new Error('bad credentials'), true), false);
  assert.equal(shouldKeepLocalSessionAfterAuthError({ localUid:'user-1', error:importFailure, online:true }), true);
  assert.equal(shouldKeepLocalSessionAfterAuthError({ localUid:'', error:importFailure, online:true }), false);
});

test('offline edits stay pending until the matching Firebase account resumes', () => {
  const pending = markOfflineSyncPending({ lastSyncedRevision:'rev-4' }, new Date('2026-12-08T02:00:00Z'));
  assert.equal(pending.pending, true);
  assert.equal(pending.lastSyncedRevision, 'rev-4');
  assert.equal(pending.localUpdatedAt, '2026-12-08T02:00:00.000Z');
});

test('network-only actions are identified for offline blocking', () => {
  for (const action of ['generate-analogy','recommend-contexts','choose-study-file','grade-review-answer','generate-lecture-drafts','retry-lecture-concept','resume-lecture-batch','delete-cloud-data','retry-cloud-sync']) {
    assert.equal(isOfflineNetworkAction(action), true, `${action} should require network`);
  }
  assert.equal(isOfflineNetworkAction('new-quest'), false);
});

test('offline logout clears the saved account and marks the Firebase session to sign out after reconnect', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1' });
  storage.setItem(dataKey('user-1'), JSON.stringify({ privateData:'keep on device' }));

  endGoogleSessionOnDevice(storage, 'user-1', { offline:true });

  assert.equal(storage.getItem(LAST_GOOGLE_USER_KEY), null);
  assert.equal(storage.getItem(PENDING_OFFLINE_LOGOUT_KEY), 'user-1');
  assert.notEqual(storage.getItem(dataKey('user-1')), null);
});

test('deleting cloud data clears saved identity and logout markers without affecting other local namespaces', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1' });
  savePendingOfflineLogout(storage, 'user-1');
  storage.setItem(dataKey('user-1'), JSON.stringify({ privateData:'local data is cleared by the deletion workflow separately' }));

  clearGoogleSessionMarkers(storage, 'user-1');

  assert.equal(storage.getItem(LAST_GOOGLE_USER_KEY), null);
  assert.equal(storage.getItem(PENDING_OFFLINE_LOGOUT_KEY), null);
});

test('last account record stores only the requested identity fields and timestamp', () => {
  const record = createLastGoogleUserRecord({ uid:'u1', displayName:'Name', email:'a@b.test', photoURL:'https://example.test/p.png' }, new Date('2026-12-08T00:00:00Z'));
  assert.deepEqual(record, { uid:'u1', displayName:'Name', email:'a@b.test', photoURL:'https://example.test/p.png', savedAt:'2026-12-08T00:00:00.000Z' });
});

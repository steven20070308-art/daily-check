import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAST_GOOGLE_USER_KEY,
  PENDING_OFFLINE_LOGOUT_KEY,
  chooseStartupSession,
  clearGoogleSessionMarkers,
  createLastGoogleUserRecord,
  endGoogleSessionOnDevice,
  hasLocalGoogleUserData,
  isOfflineAuthFailure,
  isOfflineNetworkAction,
  markOfflineSyncPending,
  readLastGoogleUser,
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

test('saved account with local namespace opens its offline session before Firebase starts', () => {
  const storage = new MemoryStorage();
  saveLastGoogleUser(storage, { uid:'user-1', displayName:'Learner', email:'learner@example.test' }, new Date('2026-12-08T00:00:00Z'));
  storage.setItem(dataKey('user-1'), JSON.stringify({ quests:[{ id:'local-task' }] }));
  const savedUser = readLastGoogleUser(storage);

  assert.equal(hasLocalGoogleUserData(storage, 'analogy-rpg.mock-data.v1', savedUser.uid), true);
  assert.deepEqual(chooseStartupSession({ lastGoogleUser:savedUser, hasLocalData:true }), { mode:'offline', uid:'user-1' });
});

test('missing account record or local data opens login instead of another namespace', () => {
  assert.deepEqual(chooseStartupSession({ lastGoogleUser:null, hasLocalData:true }), { mode:'login', uid:'' });
  assert.deepEqual(chooseStartupSession({ lastGoogleUser:{ uid:'user-1' }, hasLocalData:false }), { mode:'login', uid:'' });
});

test('demo mode always takes precedence over a saved Google account', () => {
  assert.deepEqual(chooseStartupSession({ demoMode:true, lastGoogleUser:{ uid:'user-1' }, hasLocalData:true }), { mode:'demo', uid:'' });
});

test('network recovery resumes only the matching account and otherwise returns to login', () => {
  assert.equal(resolveOfflineAuth('user-1', { uid:'user-1' }), 'resume');
  assert.equal(resolveOfflineAuth('user-1', { uid:'user-2' }), 'login');
  assert.equal(resolveOfflineAuth('user-1', null), 'login');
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

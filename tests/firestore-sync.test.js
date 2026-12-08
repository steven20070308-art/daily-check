import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRESTORE_WRITE_LOCK_MS, buildFirestoreChangeSet, shouldSkipOwnRevision } from '../src/services/firestoreSyncService.js';
import { sameSyncedState, sortByCreatedAtDescending } from '../src/services/syncState.js';

function state() {
  return {
    profile: { displayName: 'Tester' },
    attributes: [],
    skills: [{ id: 'skill-a', name: 'A' }, { id: 'skill-b', name: 'B' }],
    analogies: [{ id: 'card-a', createdAt: '2026-12-01T00:00:00.000Z' }],
    quests: [],
    activityLogs: [{ id: 'log-a', createdAt: '2026-12-01T00:00:00.000Z' }],
    dailyProgress: { '2026-12-01': { activityCount: 1 } },
    syncTombstones: [],
    schemaVersion: 2,
  };
}

test('synced state comparison ignores Firestore metadata and entity document order', () => {
  const local = state();
  const remote = structuredClone(local);
  remote.skills.reverse();
  remote.skills.forEach((item) => { item.updatedAt = '2026-12-06T00:00:00.000Z'; item.ownerUid = 'uid-1'; });
  remote.analogies[0].ownerUid = 'uid-1';
  remote.activityLogs[0].updatedAt = '2026-12-06T00:00:00.000Z';
  remote.dailyProgress['2026-12-01'].updatedAt = '2026-12-06T00:00:00.000Z';
  assert.equal(sameSyncedState(local, remote), true);
  remote.skills[0].name = 'Changed';
  assert.equal(sameSyncedState(local, remote), false);
});

test('synced state comparison ignores Google profile identity fields', () => {
  const local = state();
  local.profile = { uid: 'uid-1', displayName: 'Learner', email: 'learner@example.com', photoURL: 'https://example.com/photo.png' };
  const remote = structuredClone(local);
  remote.profile = { uid: '', displayName: '', email: '', photoURL: '' };
  assert.equal(sameSyncedState(local, remote), true);

  remote.profile.timezone = 'America/Los_Angeles';
  assert.equal(sameSyncedState(local, remote), false);
});

test('Firestore change sets identify only changed documents and cap oversized writes', () => {
  const before = state();
  const after = structuredClone(before);
  after.skills[0].name = 'Updated';
  after.activityLogs = [];
  const changes = buildFirestoreChangeSet(before, after);
  assert.deepEqual(changes, [
    { collection: 'skills', id: 'skill-a' },
    { collection: 'syncTombstones', id: 'activityLogs__log-a' },
  ]);
  assert.equal(buildFirestoreChangeSet(null, { ...state(), activityLogs: Array.from({ length: 205 }, (_, index) => ({ id: `log-${index}` })) }), null);
});

test('the root watcher can skip its own revision and short-lived write lock is renewed by chunks', () => {
  assert.equal(shouldSkipOwnRevision({ revision: 'rev-2', writerId: 'tab-a' }, 'rev-1', 'tab-a'), true);
  assert.equal(shouldSkipOwnRevision({ revision: 'rev-2', writerId: 'tab-b' }, 'rev-1', 'tab-a'), false);
  assert.equal(FIRESTORE_WRITE_LOCK_MS, 60_000);
});

test('Firestore-loaded activity and analogy lists sort newest first even when IDs are shuffled', () => {
  const records = [
    { id: 'new', createdAt: '2026-12-05T00:00:00.000Z' },
    { id: 'old', createdAt: '2026-12-01T00:00:00.000Z' },
  ];
  assert.deepEqual(sortByCreatedAtDescending(records).map((item) => item.id), ['new', 'old']);
});

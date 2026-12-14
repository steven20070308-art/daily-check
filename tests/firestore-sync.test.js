import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { FIRESTORE_USER_CLOUD_DATA_COLLECTIONS, FIRESTORE_WRITE_LOCK_MS, buildFirestoreChangeSet, shouldSkipOwnRevision } from '../src/services/firestoreSyncService.js';
import { getPersistedSyncConflictAction, getSyncConflictChoicePolicy, hasAccountRecords, hasLocalSyncData, hasSyncedUserData, mergeSyncTombstones, needsEmptySyncChoiceConfirmation, sameSyncedState, saveSystemProfileIdentity, shouldApplyRemoteWhenLocalEmpty, shouldIgnoreWatchedState, shouldUploadLocalOverEmptyRemote, sortByCreatedAtDescending } from '../src/services/syncState.js';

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

test('a new device profile is not treated as local data and applies an existing cloud account', () => {
  const local = {
    ...state(), attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], dailyProgress:{},
    profile: {
      uid:'uid-1', displayName:'Learner', email:'learner@example.com', photoURL:'',
      createdAt:'2026-12-11T08:00:00.000Z', updatedAt:'2026-12-11T08:00:00.000Z',
      achievementUnlockIds:['player-level-1'], xpRules:{ activity:10, review:5 }, decayDefaults:{ graceDays:3, decayRate:0.1 },
    },
  };
  const cloud = { ...state(), attributes:[{ id:'area-1' }], profile:{ xpRules:{ review:5, activity:10 }, decayDefaults:{ decayRate:0.1, graceDays:3 } } };
  assert.equal(hasLocalSyncData(local, { pending:true }), false);
  assert.equal(shouldApplyRemoteWhenLocalEmpty(local, cloud, { pending:true }), true);
  assert.equal(shouldApplyRemoteWhenLocalEmpty(local, { profile:{ updatedAt:'2026-12-10T00:00:00.000Z' } }, { pending:true }), false);
});

test('unsynced migrated learning records still require conflict resolution when cloud has records', () => {
  const local = { ...state(), analogies:[{ id:'migrated-card', concept:'搬移的示範卡' }] };
  const cloud = { ...state(), analogies:[{ id:'cloud-card', concept:'雲端卡片' }] };
  assert.equal(hasLocalSyncData(local, { pending:true }), true);
  assert.equal(shouldApplyRemoteWhenLocalEmpty(local, cloud, { pending:true }), false);
});

test('synced-state comparison ignores key ordering in nested profile settings', () => {
  const local = { profile:{ xpRules:{ activity:10, review:5 }, decayDefaults:{ graceDays:3, decayRate:0.1 } } };
  const cloud = { profile:{ decayDefaults:{ decayRate:0.1, graceDays:3 }, xpRules:{ review:5, activity:10 } } };
  assert.equal(sameSyncedState(local, cloud), true);
});

test('first empty Google account write followed by its own watcher snapshot does not create a conflict', () => {
  const local = {
    profile:{ uid:'new-user', displayName:'New learner', updatedAt:'2026-12-15T05:45:47.100Z' },
    attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], quizSets:[], dailyProgress:{}, syncTombstones:[],
  };
  const cloudCreated = structuredClone(local);
  cloudCreated.profile.updatedAt = '2026-12-15T05:45:47.400Z';
  cloudCreated.updatedAt = cloudCreated.profile.updatedAt;
  cloudCreated.syncTombstones = [{ id:'attributes__old-demo-area', collection:'attributes', itemId:'old-demo-area', deletedAt:'2026-12-15T05:45:47.300Z' }];

  // Reproduction: Firestore did not previously exist; login wrote this revision,
  // then the root watcher delivered that exact revision with metadata differences.
  const writtenRevision = 'created-by-this-tab';
  assert.equal(hasSyncedUserData(local), false);
  assert.equal(hasSyncedUserData(cloudCreated), false);
  assert.equal(shouldIgnoreWatchedState(local, cloudCreated, {
    localRevision:writtenRevision, remoteRevision:writtenRevision, ownWrite:true,
  }), true);
  assert.equal(sameSyncedState(local, cloudCreated), true);
});

test('tombstone-only changes merge without becoming content conflicts', () => {
  const local = { attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], quizSets:[], dailyProgress:{}, syncTombstones:[
    { collection:'attributes', itemId:'area-local', deletedAt:'2026-12-14T00:00:00.000Z' },
  ] };
  const remote = { ...structuredClone(local), syncTombstones:[
    { collection:'attributes', itemId:'area-cloud', deletedAt:'2026-12-15T00:00:00.000Z' },
  ] };
  assert.equal(sameSyncedState(local,remote),true);
  assert.equal(shouldIgnoreWatchedState(local,remote),true);
  assert.deepEqual(mergeSyncTombstones(local.syncTombstones,remote.syncTombstones).map((item)=>item.itemId),['area-cloud','area-local']);
});

test('a persisted unresolved marker clears when device and cloud now match, but remains for real differences', () => {
  const marker = { status:'unresolved' };
  const local = state();
  const sameRemote = { state:structuredClone(local), revision:'current-revision' };
  const differentRemote = { state:{ ...structuredClone(local), quests:[{ id:'remote-quest', title:'Cloud task' }] }, revision:'new-revision' };

  assert.equal(getPersistedSyncConflictAction(marker, local, sameRemote), 'clear');
  assert.equal(getPersistedSyncConflictAction(marker, local, differentRemote), 'restore');
  assert.equal(getPersistedSyncConflictAction(marker, local, null, { offline:true }), 'restore');
  assert.equal(getPersistedSyncConflictAction(marker, local, null), 'clear');
});

test('cloud-only learner answers and changed XP rules count as synced user data', () => {
  const localWithRecords = state();
  const cloudAnswersOnly = {
    ...structuredClone(localWithRecords), attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], quizSets:[], dailyProgress:{},
    profile:{ learnerProfile:'{"fields":{"interests":{"value":["art"],"includeInAi":true}}}' },
  };
  const cloudXpRulesOnly = {
    ...structuredClone(cloudAnswersOnly), profile:{ xpRules:{ baseXp:15 } },
  };
  assert.equal(hasSyncedUserData(cloudAnswersOnly), true);
  assert.equal(hasSyncedUserData(cloudXpRulesOnly), true);
  assert.equal(hasLocalSyncData(localWithRecords, { lastSyncedRevision:'device-revision' }), true);
  assert.equal(shouldUploadLocalOverEmptyRemote(localWithRecords, cloudAnswersOnly, { lastSyncedRevision:'device-revision' }), false);
  assert.equal(shouldUploadLocalOverEmptyRemote(localWithRecords, { attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], quizSets:[] }, { lastSyncedRevision:'device-revision' }), true);
});

test('empty-side conflict choice requires confirmation and recommends the side with records', () => {
  const blankDevice = { attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], dailyProgress:{} };
  const populatedCloud = { ...blankDevice, analogies:[{ id:'cloud-card' }] };
  assert.deepEqual(getSyncConflictChoicePolicy(blankDevice, populatedCloud), { recommendedChoice:'cloud', emptyChoice:'device' });
  assert.deepEqual(getSyncConflictChoicePolicy(populatedCloud, blankDevice), { recommendedChoice:'device', emptyChoice:'cloud' });
  assert.deepEqual(getSyncConflictChoicePolicy(populatedCloud, { ...populatedCloud }), { recommendedChoice:'', emptyChoice:'' });
  assert.equal(needsEmptySyncChoiceConfirmation('device', blankDevice, populatedCloud), true);
  assert.equal(needsEmptySyncChoiceConfirmation('cloud', blankDevice, populatedCloud), false);
});

test('system profile identity updates do not mark an account namespace as user-edited', () => {
  const values = new Map();
  const storage = { getItem:(key)=>values.get(key) ?? null, setItem:(key,value)=>values.set(key,value), removeItem:(key)=>values.delete(key) };
  const repository = new MockRepository(storage, () => new Date('2026-12-11T08:00:00.000Z'));
  repository.setNamespace('uid-1');
  let markedPending = false;
  repository.setSaveListener((_state,_key,_previous,source) => { if (source !== 'remote') markedPending = true; });
  const before = repository.load();
  const updated = saveSystemProfileIdentity(repository, { uid:'uid-1', displayName:'Learner', email:'learner@example.com' }, before);
  assert.equal(markedPending, false);
  assert.equal(updated.profile.updatedAt, before.profile.updatedAt);
  assert.equal(updated.profile.displayName, 'Learner');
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

test('quiz sets participate in account records, Firestore changes, tombstones, and cloud deletion', () => {
  const before={...state(),quizSets:[]};
  const after={...before,quizSets:[{id:'quiz-a',title:'Chapter 1'}]};
  assert.equal(hasAccountRecords(after),true);
  assert.deepEqual(buildFirestoreChangeSet(before,after),[{collection:'quizSets',id:'quiz-a'}]);
  assert.deepEqual(buildFirestoreChangeSet(after,{...after,quizSets:[]}),[{collection:'syncTombstones',id:'quizSets__quiz-a'}]);
  assert.ok(FIRESTORE_USER_CLOUD_DATA_COLLECTIONS.includes('quizSets'));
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

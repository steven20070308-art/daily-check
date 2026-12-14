const FIREBASE_SDK_VERSION = '13.4.0';
const RECORD_COLLECTIONS = ['attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'bossBattles', 'quizSets'];
const USER_COLLECTIONS = [...RECORD_COLLECTIONS, 'dailyProgress', 'syncTombstones'];
const USER_CLOUD_DATA_COLLECTIONS = [...USER_COLLECTIONS, 'aiUsage'];
const WRITE_CHUNK_SIZE = 10;
export const FIRESTORE_WRITE_LOCK_MS = 60 * 1000;
const CHANGE_SET_LIMIT = 200;
const CLIENT_INSTANCE_ID = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
let firestoreClientPromise;
const activeWatchers = new Map();

async function getFirestoreClient() {
  firestoreClientPromise ??= (async () => {
    const response = await fetch(new URL('../../firebase-config.json', import.meta.url), { cache: 'no-store' });
    if (!response.ok) throw new Error('無法載入 Firebase 設定。');
    const config = await response.json();
    if (!config.apiKey || !config.projectId || !config.appId) throw new Error('Firebase 專案設定不完整。');
    const sdkRoot = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    const [appSdk, firestoreSdk] = await Promise.all([
      import(`${sdkRoot}/firebase-app.js`),
      import(`${sdkRoot}/firebase-firestore.js`),
    ]);
    const app = appSdk.getApps().find((candidate) => candidate.name === '[DEFAULT]') || appSdk.initializeApp(config);
    return { db: firestoreSdk.getFirestore(app), firestoreSdk };
  })().catch((error) => {
    firestoreClientPromise = undefined;
    throw error;
  });
  return firestoreClientPromise;
}

function userDoc(db, sdk, uid, collection, id) {
  return sdk.doc(db, 'users', uid, collection, id);
}

function rootRef(db, sdk, uid) {
  return userDoc(db, sdk, uid, 'appData', 'current');
}

function tombstoneId(collection, itemId) {
  return `${collection}__${encodeURIComponent(itemId)}`;
}

function recordUpdatedAt(item, fallback) {
  return item?.updatedAt || item?.createdAt || fallback;
}

function plainRecord(record, removeId = false) {
  if (!record) return record;
  const { ownerUid, ...item } = record;
  if (removeId) delete item.id;
  return item;
}

function collectionSnapshotToItems(snapshot, collection) {
  const items = snapshot.docs.map((document) => plainRecord(document.data()));
  if (collection === 'activityLogs' || collection === 'analogies') {
    return items.sort((first, second) => (Date.parse(second.createdAt || second.updatedAt || '') || 0)
      - (Date.parse(first.createdAt || first.updatedAt || '') || 0));
  }
  return items;
}

function applyTombstones(state) {
  const newestDeletion = new Map();
  for (const tombstone of state.syncTombstones || []) {
    const key = `${tombstone.collection}:${tombstone.itemId}`;
    if (!newestDeletion.has(key) || newestDeletion.get(key) < tombstone.deletedAt) newestDeletion.set(key, tombstone.deletedAt);
  }
  for (const collection of RECORD_COLLECTIONS) {
    state[collection] = (state[collection] || []).filter((item) => {
      const deletedAt = newestDeletion.get(`${collection}:${item.id}`);
      return !deletedAt || recordUpdatedAt(item, '') > deletedAt;
    });
  }
  for (const [date, value] of Object.entries(state.dailyProgress || {})) {
    const deletedAt = newestDeletion.get(`dailyProgress:${date}`);
    if (deletedAt && recordUpdatedAt(value, '') <= deletedAt) delete state.dailyProgress[date];
  }
  return state;
}

function emptyUserState(profile = null, meta = {}) {
  return {
    profile: plainRecord(profile, true) || {},
    attributes: [], skills: [], analogies: [], quests: [], activityLogs: [], bossBattles: [], quizSets:[],
    dailyProgress: {}, syncTombstones: [], schemaVersion: Number(meta.appSchemaVersion) || 1,
    ...(meta.dataUpdatedAt || meta.updatedAt ? { updatedAt: meta.dataUpdatedAt || meta.updatedAt } : {}),
    ...(meta.userSeedCleanupVersion ? { userSeedCleanupVersion: meta.userSeedCleanupVersion } : {}),
  };
}

function deletionMarker(uid, deletionPending = true) {
  return { ownerUid: uid, schemaVersion: 2, storageMode: 'deleted', deletionPending, updatedAt: new Date().toISOString(), revision: makeRevision() };
}

async function writeDeletionMarker(db, sdk, uid, expectedRevision = null, lockId = '', replaceLegacy = false, deletionPending = true) {
  const ref = rootRef(db, sdk, uid);
  const marker = deletionMarker(uid, deletionPending);
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists() ? snapshot.data() : null;
    if (replaceLegacy) {
      if (current?.schemaVersion !== 1 || !current.state || typeof current.state !== 'object') throw createSyncConflictError();
    } else if (lockId) {
      if (current?.revision !== expectedRevision || current?.writeLockId !== lockId) throw createSyncConflictError();
    } else if (expectedRevision === null ? current !== null : current?.revision !== expectedRevision) {
      throw createSyncConflictError();
    }
    transaction.set(ref, marker);
  });
  return marker;
}

export async function deleteUserCloudData(uid, clientOverride = null) {
  if (!uid) throw new Error('找不到目前 Google 帳號，無法刪除雲端資料。');
  const { db, firestoreSdk: sdk } = clientOverride || await getFirestoreClient();
  const root = rootRef(db, sdk, uid);
  const rootSnapshot = await sdk.getDoc(root);
  const initialMeta = rootSnapshot.exists() ? rootSnapshot.data() : null;
  let expectedRevision = initialMeta?.revision || null;
  let lockId = '';
  let pendingMarkerWritten = initialMeta?.storageMode === 'deleted' && initialMeta.deletionPending === true;

  if (!pendingMarkerWritten && initialMeta?.schemaVersion === 1 && initialMeta.state && typeof initialMeta.state === 'object') {
    const marker = await writeDeletionMarker(db, sdk, uid, null, '', true, true);
    expectedRevision = marker.revision;
    pendingMarkerWritten = true;
  } else if (!pendingMarkerWritten && initialMeta && initialMeta.storageMode !== 'deleted') {
    expectedRevision = initialMeta.revision || null;
    lockId = await acquireRootWriteLock(db, sdk, uid, expectedRevision, { schemaVersion: Number(initialMeta.appSchemaVersion) || 1 });
    try {
      const marker = await writeDeletionMarker(db, sdk, uid, expectedRevision, lockId, false, true);
      expectedRevision = marker.revision;
      lockId = '';
      pendingMarkerWritten = true;
    } catch (error) {
      await releaseRootWriteLock(db, sdk, uid, lockId);
      throw error;
    }
  } else if (!pendingMarkerWritten) {
    const marker = await writeDeletionMarker(db, sdk, uid, expectedRevision, '', false, true);
    expectedRevision = marker.revision;
    pendingMarkerWritten = true;
  }

  try {
    let deletedCount = 0;
    for (const collectionName of USER_CLOUD_DATA_COLLECTIONS) {
      const collectionRef = sdk.collection(db, 'users', uid, collectionName);
      let cursor = null;
      while (true) {
        const constraints = [sdk.orderBy(sdk.documentId()), sdk.limit(400)];
        if (cursor) constraints.push(sdk.startAfter(cursor));
        const snapshot = await sdk.getDocs(sdk.query(collectionRef, ...constraints));
        if (snapshot.empty) break;
        const batch = sdk.writeBatch(db);
        snapshot.docs.forEach((document) => batch.delete(document.ref));
        await batch.commit();
        deletedCount += snapshot.size;
        cursor = snapshot.docs[snapshot.docs.length - 1].id;
      }
    }
    const profileRef = userDoc(db, sdk, uid, 'profile', 'current');
    if ((await sdk.getDoc(profileRef)).exists()) {
      const batch = sdk.writeBatch(db);
      batch.delete(profileRef);
      await batch.commit();
      deletedCount += 1;
    }
    await writeDeletionMarker(db, sdk, uid, expectedRevision, '', false, false);
    return deletedCount;
  } catch (error) {
    if (lockId) await releaseRootWriteLock(db, sdk, uid, lockId);
    throw error;
  }
}

export async function readAiUsageCount(uid, date) {
  if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('AI 使用日期或帳號無效。');
  const { db, firestoreSdk: sdk } = await getFirestoreClient();
  const reference = sdk.doc(db, 'users', uid, 'aiUsage', date);
  const snapshot = await sdk.getDocFromServer(reference);
  if (!snapshot.exists()) return 0;
  const count = snapshot.data()?.count;
  if (!Number.isInteger(count) || count < 0) throw new Error('Firestore AI 使用次數資料格式無效。');
  return count;
}

export async function incrementAiUsageCount(uid, date) {
  if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('AI 使用日期或帳號無效。');
  const { db, firestoreSdk: sdk } = await getFirestoreClient();
  const reference = sdk.doc(db, 'users', uid, 'aiUsage', date);
  await sdk.setDoc(reference, { count:sdk.increment(1), updatedAt:sdk.serverTimestamp() }, { merge:true });
}

async function readSplitState(db, sdk, uid, meta) {
  const refs = USER_COLLECTIONS.map((name) => sdk.getDocs(sdk.collection(db, 'users', uid, name)));
  const profilePromise = sdk.getDoc(userDoc(db, sdk, uid, 'profile', 'current'));
  const [snapshots, profileSnapshot] = await Promise.all([Promise.all(refs), profilePromise]);
  const data = emptyUserState(profileSnapshot.exists() ? plainRecord(profileSnapshot.data(), true) : null, meta);
  for (let index = 0; index < USER_COLLECTIONS.length; index += 1) {
    const name = USER_COLLECTIONS[index];
    const items = collectionSnapshotToItems(snapshots[index], name);
    if (name === 'dailyProgress') {
      for (const item of items) {
        const date = item.id;
        const { id, ...value } = item;
        data.dailyProgress[date] = value;
      }
    } else data[name] = items;
  }
  return applyTombstones(data);
}

function addChange(changes, collection, id) {
  changes.push({ collection, id: String(id) });
}

export function buildFirestoreChangeSet(previousState, state, limit = CHANGE_SET_LIMIT) {
  const changes = [];
  for (const collection of RECORD_COLLECTIONS) {
    const before = new Map((previousState?.[collection] || []).map((item) => [item.id, item]));
    const after = new Map((state?.[collection] || []).map((item) => [item.id, item]));
    for (const [id, item] of after) {
      if (JSON.stringify(before.get(id)) !== JSON.stringify(item)) addChange(changes, collection, id);
    }
    for (const id of before.keys()) {
      if (!after.has(id)) addChange(changes, 'syncTombstones', tombstoneId(collection, id));
    }
  }
  if (!previousState || JSON.stringify(previousState.profile) !== JSON.stringify(state?.profile)) addChange(changes, 'profile', 'current');
  const beforeProgress = previousState?.dailyProgress || {};
  const afterProgress = state?.dailyProgress || {};
  for (const [date, value] of Object.entries(afterProgress)) {
    if (JSON.stringify(beforeProgress[date]) !== JSON.stringify(value)) addChange(changes, 'dailyProgress', date);
  }
  for (const date of Object.keys(beforeProgress)) {
    if (!Object.hasOwn(afterProgress, date)) addChange(changes, 'syncTombstones', tombstoneId('dailyProgress', date));
  }
  const knownTombstones = new Set((previousState?.syncTombstones || []).map((item) => `${item.collection}:${item.itemId}:${item.deletedAt}`));
  for (const item of state?.syncTombstones || []) {
    if (!knownTombstones.has(`${item.collection}:${item.itemId}:${item.deletedAt}`)) {
      addChange(changes, 'syncTombstones', tombstoneId(item.collection, item.itemId));
    }
  }
  const unique = [...new Map(changes.map((item) => [`${item.collection}/${item.id}`, item])).values()];
  return unique.length <= limit ? unique : null;
}

function validChangeSet(changes) {
  return Array.isArray(changes) && changes.length <= CHANGE_SET_LIMIT && changes.every((item) =>
    item && ['attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'bossBattles', 'quizSets', 'dailyProgress', 'syncTombstones', 'profile'].includes(item.collection)
      && typeof item.id === 'string' && item.id.length > 0 && !item.id.includes('/'));
}

async function readChangedState(db, sdk, uid, baseState, changes, meta) {
  if (!baseState || !validChangeSet(changes)) return null;
  const state = structuredClone(baseState);
  const reads = changes.map(async ({ collection, id }) => {
    const ref = userDoc(db, sdk, uid, collection, id);
    const snapshot = await sdk.getDoc(ref);
    if (collection === 'profile') {
      state.profile = snapshot.exists() ? plainRecord(snapshot.data(), true) : {};
    } else if (collection === 'dailyProgress') {
      if (!snapshot.exists()) delete state.dailyProgress[id];
      else {
        const { id: _id, ...value } = plainRecord(snapshot.data());
        state.dailyProgress[id] = value;
      }
    } else {
      const key = collection === 'syncTombstones' ? 'syncTombstones' : collection;
      const items = state[key] || [];
      const index = items.findIndex((item) => item.id === id);
      if (!snapshot.exists()) {
        if (index >= 0) items.splice(index, 1);
      } else {
        const item = plainRecord(snapshot.data());
        if (index >= 0) items[index] = item;
        else items.push(item);
      }
      state[key] = items;
    }
  });
  await Promise.all(reads);
  state.schemaVersion = Number(meta.appSchemaVersion) || state.schemaVersion || 1;
  state.updatedAt = meta.dataUpdatedAt || meta.updatedAt || state.updatedAt;
  if (meta.userSeedCleanupVersion) state.userSeedCleanupVersion = meta.userSeedCleanupVersion;
  if (state.activityLogs) state.activityLogs.sort((first, second) => (Date.parse(second.createdAt || second.updatedAt || '') || 0)
    - (Date.parse(first.createdAt || first.updatedAt || '') || 0));
  if (state.analogies) state.analogies.sort((first, second) => (Date.parse(second.createdAt || second.updatedAt || '') || 0)
    - (Date.parse(first.createdAt || first.updatedAt || '') || 0));
  if (state.bossBattles) state.bossBattles.sort((first, second) => (Date.parse(second.createdAt || second.updatedAt || '') || 0)
    - (Date.parse(first.createdAt || first.updatedAt || '') || 0));
  return applyTombstones(state);
}

function makeRevision() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createSyncConflictError() {
  const error = new Error('雲端資料在同步期間有更新；已暫停覆寫，請選擇要保留哪一份資料。');
  error.code = 'SYNC_CONFLICT';
  return error;
}

async function upsertRecord(db, sdk, uid, collection, id, value, fallbackTime, force = false) {
  const ref = userDoc(db, sdk, uid, collection, id);
  const tombRef = userDoc(db, sdk, uid, 'syncTombstones', tombstoneId(collection, id));
  let updatedAt = force ? fallbackTime : recordUpdatedAt(value, fallbackTime);
  await sdk.runTransaction(db, async (transaction) => {
    const [currentSnapshot, tombstoneSnapshot] = await Promise.all([transaction.get(ref), transaction.get(tombRef)]);
    const current = currentSnapshot.exists() ? currentSnapshot.data() : null;
    const tombstone = tombstoneSnapshot.exists() ? tombstoneSnapshot.data() : null;
    if (force && tombstone?.deletedAt && tombstone.deletedAt >= updatedAt) {
      updatedAt = new Date(Date.parse(tombstone.deletedAt) + 1).toISOString();
    }
    if (!force && tombstone?.deletedAt && tombstone.deletedAt >= updatedAt) return;
    if (!force && current?.updatedAt && current.updatedAt > updatedAt) return;
    transaction.set(ref, { ...value, id, ownerUid: uid, updatedAt });
  });
}

async function writeTombstone(db, sdk, uid, tombstone, fallbackTime) {
  const deletedAt = tombstone.deletedAt || fallbackTime;
  const id = tombstoneId(tombstone.collection, tombstone.itemId);
  const ref = userDoc(db, sdk, uid, 'syncTombstones', id);
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists() && snapshot.data().deletedAt >= deletedAt) return;
    transaction.set(ref, { id, collection: tombstone.collection, itemId: tombstone.itemId, deletedAt, updatedAt: deletedAt, ownerUid: uid });
  });
}

function changedItems(previous, current, collection) {
  const before = new Map((previous?.[collection] || []).map((item) => [item.id, item]));
  const after = new Map((current?.[collection] || []).map((item) => [item.id, item]));
  const changed = [...after.values()].filter((item) => JSON.stringify(before.get(item.id)) !== JSON.stringify(item));
  const deleted = [...before.keys()].filter((id) => !after.has(id));
  return { changed, deleted };
}

async function updateRootRevision(db, sdk, uid, expectedRevision, state, changeSet, allowLegacy = false) {
  const ref = rootRef(db, sdk, uid);
  const updatedAt = new Date().toISOString();
  const revision = makeRevision();
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists() ? snapshot.data() : null;
    const isLegacy = current?.schemaVersion === 1 && current?.state && typeof current.state === 'object';
    if (allowLegacy ? !isLegacy : (current?.revision || null) !== (expectedRevision || null)) throw createSyncConflictError();
    transaction.set(ref, {
      ownerUid: uid,
      schemaVersion: 2,
      storageMode: 'split-v2',
      appSchemaVersion: Number(state.schemaVersion) || 1,
      ...(state.userSeedCleanupVersion ? { userSeedCleanupVersion: state.userSeedCleanupVersion } : {}),
      updatedAt,
      dataUpdatedAt: state.updatedAt || updatedAt,
      revision,
      writerId: CLIENT_INSTANCE_ID,
      changeSet,
    });
  });
  return { ownerUid: uid, schemaVersion: 2, storageMode: 'split-v2', updatedAt, revision };
}

async function acquireRootWriteLock(db, sdk, uid, expectedRevision, state, { allowDeletedReinitialize = false } = {}) {
  const ref = rootRef(db, sdk, uid);
  const lockId = makeRevision();
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists() ? snapshot.data() : null;
    const isLegacy = current?.schemaVersion === 1 && current?.state && typeof current.state === 'object';
    if (isLegacy) throw createSyncConflictError();
    if (current?.storageMode === 'deleted' && (current.deletionPending === true || !allowDeletedReinitialize)) {
      const error = new Error('雲端資料刪除尚未完成，請重新操作刪除。');
      error.code = 'CLOUD_DELETION_PENDING';
      throw error;
    }
    if ((current?.revision || null) !== (expectedRevision || null)) throw createSyncConflictError();
    const lockExpiry = Date.parse(current?.writeLockExpiresAt || '');
    if (current?.writeLockId && lockExpiry > Date.now()) {
      const error = new Error('另一台裝置正在保存資料，請稍後重試同步。');
      error.code = 'SYNC_BUSY';
      throw error;
    }
    transaction.set(ref, {
      ownerUid: uid,
      schemaVersion: 2,
      storageMode: 'split-v2',
      appSchemaVersion: Number(state.schemaVersion) || 1,
      ...(state.userSeedCleanupVersion ? { userSeedCleanupVersion: state.userSeedCleanupVersion } : {}),
      updatedAt: current?.updatedAt || new Date().toISOString(),
      ...(current?.dataUpdatedAt ? { dataUpdatedAt: current.dataUpdatedAt } : {}),
      revision: current?.revision || '',
      writeLockId: lockId,
      writeLockExpiresAt: new Date(Date.now() + FIRESTORE_WRITE_LOCK_MS).toISOString(),
    });
  });
  return lockId;
}

async function finishRootWrite(db, sdk, uid, expectedRevision, lockId, state, changeSet) {
  const ref = rootRef(db, sdk, uid);
  const updatedAt = new Date().toISOString();
  const revision = makeRevision();
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists() ? snapshot.data() : null;
    if ((current?.revision || null) !== (expectedRevision || null) || current?.writeLockId !== lockId) throw createSyncConflictError();
    transaction.set(ref, {
      ownerUid: uid,
      schemaVersion: 2,
      storageMode: 'split-v2',
      appSchemaVersion: Number(state.schemaVersion) || 1,
      ...(state.userSeedCleanupVersion ? { userSeedCleanupVersion: state.userSeedCleanupVersion } : {}),
      updatedAt,
      dataUpdatedAt: state.updatedAt || updatedAt,
      revision,
      writerId: CLIENT_INSTANCE_ID,
      changeSet,
    });
  });
  return { ownerUid: uid, schemaVersion: 2, storageMode: 'split-v2', updatedAt, revision };
}

async function renewRootWriteLock(db, sdk, uid, expectedRevision, lockId) {
  const ref = rootRef(db, sdk, uid);
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists() ? snapshot.data() : null;
    if ((current?.revision || null) !== (expectedRevision || null) || current?.writeLockId !== lockId) throw createSyncConflictError();
    transaction.update(ref, { writeLockExpiresAt: new Date(Date.now() + FIRESTORE_WRITE_LOCK_MS).toISOString() });
  });
}

async function releaseRootWriteLock(db, sdk, uid, lockId) {
  const ref = rootRef(db, sdk, uid);
  try {
    await sdk.runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists() || snapshot.data().writeLockId !== lockId) return;
      const current = snapshot.data();
      transaction.set(ref, {
        ownerUid: uid,
        schemaVersion: 2,
        storageMode: 'split-v2',
        appSchemaVersion: Number(current.appSchemaVersion) || 1,
        ...(current.userSeedCleanupVersion ? { userSeedCleanupVersion: current.userSeedCleanupVersion } : {}),
        updatedAt: current.updatedAt || new Date().toISOString(),
        ...(current.dataUpdatedAt ? { dataUpdatedAt: current.dataUpdatedAt } : {}),
        revision: current.revision || '',
      });
    });
  } catch { /* the lock expires automatically if the release cannot reach Firestore */ }
}

async function writeStateRecords(db, sdk, uid, state, previousState, fallbackTime, force = false, beforeChunk = null) {
  const operations = [];
  for (const collection of RECORD_COLLECTIONS) {
    const { changed, deleted } = changedItems(previousState, state, collection);
    changed.forEach((item) => operations.push(() => upsertRecord(db, sdk, uid, collection, item.id, item, fallbackTime, force)));
    for (const itemId of deleted) operations.push(() => writeTombstone(db, sdk, uid, { collection, itemId, deletedAt: fallbackTime }, fallbackTime));
  }
  const previousProfile = previousState?.profile;
  if (!previousState || JSON.stringify(previousProfile) !== JSON.stringify(state.profile)) {
    operations.push(() => upsertRecord(db, sdk, uid, 'profile', 'current', state.profile || {}, fallbackTime, force));
  }
  const previousProgress = previousState?.dailyProgress || {};
  const progress = state.dailyProgress || {};
  for (const [date, value] of Object.entries(progress)) {
    if (JSON.stringify(previousProgress[date]) !== JSON.stringify(value)) operations.push(() => upsertRecord(db, sdk, uid, 'dailyProgress', date, { ...value, id: date }, fallbackTime, force));
  }
  for (const date of Object.keys(previousProgress)) {
    if (!Object.hasOwn(progress, date)) operations.push(() => writeTombstone(db, sdk, uid, { collection: 'dailyProgress', itemId: date, deletedAt: fallbackTime }, fallbackTime));
  }
  const knownTombstones = new Set((previousState?.syncTombstones || []).map((item) => `${item.collection}:${item.itemId}:${item.deletedAt}`));
  for (const item of state.syncTombstones || []) {
    if (!knownTombstones.has(`${item.collection}:${item.itemId}:${item.deletedAt}`)) operations.push(() => writeTombstone(db, sdk, uid, item, fallbackTime));
  }
  for (let index = 0; index < operations.length; index += WRITE_CHUNK_SIZE) {
    if (beforeChunk) await beforeChunk();
    await Promise.all(operations.slice(index, index + WRITE_CHUNK_SIZE).map((operation) => operation()));
  }
}

export async function readUserData(uid, clientOverride = null) {
  const { db, firestoreSdk } = clientOverride || await getFirestoreClient();
  const ref = rootRef(db, firestoreSdk, uid);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await firestoreSdk.getDoc(ref);
    if (!snapshot.exists()) return null;
    const meta = snapshot.data();
    if (meta?.ownerUid && meta.ownerUid !== uid) throw new Error('雲端資料帳號不符，為保護隱私已停止同步。');
    if (meta?.storageMode === 'deleted') return { ...meta, ownerUid: uid, deleted: true, deletionPending:meta.deletionPending === true, state: emptyUserState({ uid }, meta) };
    if (meta?.writeLockId && Date.parse(meta.writeLockExpiresAt || '') > Date.now()) {
      const error = new Error('另一台裝置正在保存資料；雲端資料暫時鎖定，請稍後重試。');
      error.code = 'SYNC_BUSY';
      throw error;
    }
    if (meta?.schemaVersion === 1 && meta?.state && typeof meta.state === 'object') {
      const legacyState = structuredClone(meta.state);
      const migrated = await writeUserData(uid, legacyState, { allowLegacyMigration: true });
      return { ...migrated, state: applyTombstones({ ...legacyState, syncTombstones: legacyState.syncTombstones || [] }) };
    }
    const state = await readSplitState(db, firestoreSdk, uid, meta || {});
    const latestSnapshot = await firestoreSdk.getDoc(ref);
    const latestMeta = latestSnapshot.exists() ? latestSnapshot.data() : null;
    if (latestMeta?.writeLockId && Date.parse(latestMeta.writeLockExpiresAt || '') > Date.now()) {
      const error = new Error('另一台裝置正在保存資料；雲端資料暫時鎖定，請稍後重試。');
      error.code = 'SYNC_BUSY';
      throw error;
    }
    if (!latestSnapshot.exists() || latestMeta?.revision !== meta.revision) continue;
    return { ...meta, ownerUid: uid, state };
  }
  const error = new Error('雲端資料正在更新，這次沒有套用不完整快照；請稍後重試同步。');
  error.code = 'SYNC_BUSY';
  throw error;
}

export async function writeUserData(uid, state, options = {}) {
  const { db, firestoreSdk } = options.firestoreClient || await getFirestoreClient();
  const fallbackTime = new Date().toISOString();
  const changeSet = buildFirestoreChangeSet(options.previousState || null, state);
  if (options.allowLegacyMigration === true) {
    await writeStateRecords(db, firestoreSdk, uid, state, options.previousState, fallbackTime, options.force === true);
    return updateRootRevision(db, firestoreSdk, uid, options.expectedRevision ?? null, state, changeSet, true);
  }
  const expectedRevision = options.expectedRevision ?? null;
  const lockId = await acquireRootWriteLock(db, firestoreSdk, uid, expectedRevision, state, { allowDeletedReinitialize:options.allowDeletedReinitialize === true });
  try {
    await writeStateRecords(
      db,
      firestoreSdk,
      uid,
      state,
      options.previousState,
      fallbackTime,
      options.force === true,
      () => renewRootWriteLock(db, firestoreSdk, uid, expectedRevision, lockId),
    );
    return await finishRootWrite(db, firestoreSdk, uid, expectedRevision, lockId, state, changeSet);
  } catch (error) {
    await releaseRootWriteLock(db, firestoreSdk, uid, lockId);
    throw error;
  }
}

export function getLatestStateUpdatedAt(state) {
  const timestamps = [state?.updatedAt, state?.profile?.updatedAt];
  for (const collection of RECORD_COLLECTIONS) {
    for (const item of state?.[collection] || []) timestamps.push(item.updatedAt || item.createdAt);
  }
  for (const item of Object.values(state?.dailyProgress || {})) timestamps.push(item?.updatedAt);
  for (const item of state?.syncTombstones || []) timestamps.push(item.deletedAt || item.updatedAt);
  return timestamps
    .filter((value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)))
    .reduce((latest, value) => (!latest || Date.parse(value) > Date.parse(latest) ? value : latest), '');
}

export function isLocalStateNewer(localState, remoteUpdatedAt) {
  const localUpdatedAt = getLatestStateUpdatedAt(localState);
  return Boolean(localUpdatedAt && remoteUpdatedAt && Date.parse(localUpdatedAt) > Date.parse(remoteUpdatedAt));
}

export function shouldSkipOwnRevision(rootData, deliveredRevision, clientId = CLIENT_INSTANCE_ID) {
  return Boolean(rootData?.revision && rootData.revision !== deliveredRevision && rootData.writerId === clientId);
}

export function noteWatchedUserData(uid, payload) {
  for (const watcher of activeWatchers.get(uid) || []) {
    watcher.revision = payload?.revision || watcher.revision;
    watcher.state = payload?.state ? structuredClone(payload.state) : watcher.state;
  }
}

export async function watchUserData(uid, onData, onError, initialPayload = null) {
  const { db, firestoreSdk } = await getFirestoreClient();
  let cancelled = false;
  let refreshId = 0;
  let deliveredRevision = initialPayload?.revision || null;
  const watcher = { revision: deliveredRevision, state: initialPayload?.state ? structuredClone(initialPayload.state) : null };
  const watchers = activeWatchers.get(uid) || new Set();
  watchers.add(watcher);
  activeWatchers.set(uid, watchers);
  const unsubscribe = firestoreSdk.onSnapshot(rootRef(db, firestoreSdk, uid), (snapshot) => {
    const rootData = snapshot.exists() ? snapshot.data() : null;
    if (rootData?.writeLockId && Date.parse(rootData.writeLockExpiresAt || '') > Date.now()) return;
    const revision = rootData?.revision || null;
    if (revision === deliveredRevision) return;
    if (shouldSkipOwnRevision(rootData, deliveredRevision)) {
      deliveredRevision = revision;
      watcher.revision = revision;
      return;
    }
    const currentRefresh = ++refreshId;
    const readPayload = async () => {
      if (watcher.state && validChangeSet(rootData?.changeSet)) {
        const state = await readChangedState(db, firestoreSdk, uid, watcher.state, rootData.changeSet, rootData);
        const latest = await firestoreSdk.getDoc(rootRef(db, firestoreSdk, uid));
        if (latest.exists() && latest.data().revision === revision) return { ...rootData, ownerUid: uid, state };
      }
      return readUserData(uid);
    };
    void readPayload().then(async (payload) => {
      if (cancelled || currentRefresh !== refreshId) return;
      if (payload) {
        deliveredRevision = payload.revision || null;
        watcher.revision = deliveredRevision;
        watcher.state = structuredClone(payload.state);
        await onData(payload);
      } else if (!snapshot.exists()) {
        deliveredRevision = null;
        watcher.revision = null;
        watcher.state = emptyUserState();
        await onData({ ownerUid: uid, state: emptyUserState() });
      }
    }).catch(onError);
  }, onError);
  return () => {
    cancelled = true;
    refreshId += 1;
    unsubscribe();
    watchers.delete(watcher);
    if (!watchers.size) activeWatchers.delete(uid);
  };
}

export const FIRESTORE_RECORD_COLLECTIONS = RECORD_COLLECTIONS;
export const FIRESTORE_USER_CLOUD_DATA_COLLECTIONS = USER_CLOUD_DATA_COLLECTIONS;

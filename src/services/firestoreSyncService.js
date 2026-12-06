const FIREBASE_SDK_VERSION = '13.4.0';
const RECORD_COLLECTIONS = ['attributes', 'skills', 'analogies', 'quests', 'activityLogs'];
const USER_COLLECTIONS = [...RECORD_COLLECTIONS, 'dailyProgress', 'syncTombstones'];
const WRITE_CHUNK_SIZE = 25;
const WRITE_LOCK_MS = 5 * 60 * 1000;
let firestoreClientPromise;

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
  return snapshot.docs.map((document) => plainRecord(document.data()));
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
    attributes: [], skills: [], analogies: [], quests: [], activityLogs: [],
    dailyProgress: {}, syncTombstones: [], schemaVersion: Number(meta.appSchemaVersion) || 1,
    ...(meta.dataUpdatedAt || meta.updatedAt ? { updatedAt: meta.dataUpdatedAt || meta.updatedAt } : {}),
    ...(meta.userSeedCleanupVersion ? { userSeedCleanupVersion: meta.userSeedCleanupVersion } : {}),
  };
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

async function updateRootRevision(db, sdk, uid, expectedRevision, state, allowLegacy = false) {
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
    });
  });
  return { ownerUid: uid, schemaVersion: 2, storageMode: 'split-v2', updatedAt, revision };
}

async function acquireRootWriteLock(db, sdk, uid, expectedRevision, state) {
  const ref = rootRef(db, sdk, uid);
  const lockId = makeRevision();
  await sdk.runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists() ? snapshot.data() : null;
    const isLegacy = current?.schemaVersion === 1 && current?.state && typeof current.state === 'object';
    if (isLegacy) throw createSyncConflictError();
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
      writeLockExpiresAt: new Date(Date.now() + WRITE_LOCK_MS).toISOString(),
    });
  });
  return lockId;
}

async function finishRootWrite(db, sdk, uid, expectedRevision, lockId, state) {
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
    transaction.update(ref, { writeLockExpiresAt: new Date(Date.now() + WRITE_LOCK_MS).toISOString() });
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

export async function readUserData(uid) {
  const { db, firestoreSdk } = await getFirestoreClient();
  const ref = rootRef(db, firestoreSdk, uid);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await firestoreSdk.getDoc(ref);
    if (!snapshot.exists()) return null;
    const meta = snapshot.data();
    if (meta?.ownerUid && meta.ownerUid !== uid) throw new Error('雲端資料帳號不符，為保護隱私已停止同步。');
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
  const { db, firestoreSdk } = await getFirestoreClient();
  const fallbackTime = new Date().toISOString();
  if (options.allowLegacyMigration === true) {
    await writeStateRecords(db, firestoreSdk, uid, state, options.previousState, fallbackTime, options.force === true);
    return updateRootRevision(db, firestoreSdk, uid, options.expectedRevision ?? null, state, true);
  }
  const expectedRevision = options.expectedRevision ?? null;
  const lockId = await acquireRootWriteLock(db, firestoreSdk, uid, expectedRevision, state);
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
    return await finishRootWrite(db, firestoreSdk, uid, expectedRevision, lockId, state);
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

export async function watchUserData(uid, onData, onError, initialPayload = null) {
  const { db, firestoreSdk } = await getFirestoreClient();
  let cancelled = false;
  let refreshId = 0;
  let deliveredRevision = initialPayload?.revision || null;
  const unsubscribe = firestoreSdk.onSnapshot(rootRef(db, firestoreSdk, uid), (snapshot) => {
    const rootData = snapshot.exists() ? snapshot.data() : null;
    if (rootData?.writeLockId && Date.parse(rootData.writeLockExpiresAt || '') > Date.now()) return;
    const revision = rootData?.revision || null;
    if (revision === deliveredRevision) return;
    const currentRefresh = ++refreshId;
    void readUserData(uid).then(async (payload) => {
      if (cancelled || currentRefresh !== refreshId) return;
      if (payload) {
        deliveredRevision = payload.revision || null;
        await onData(payload);
      } else if (!snapshot.exists()) {
        deliveredRevision = null;
        await onData({ ownerUid: uid, state: emptyUserState() });
      }
    }).catch(onError);
  }, onError);
  return () => { cancelled = true; refreshId += 1; unsubscribe(); };
}

export const FIRESTORE_RECORD_COLLECTIONS = RECORD_COLLECTIONS;

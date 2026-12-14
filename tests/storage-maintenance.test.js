import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository, StorageFullError, isQuotaExceededError } from '../src/data/mockRepository.js';
import { cleanupStorage, ESTIMATED_LOCAL_STORAGE_LIMIT, storageUsage, writeStorageBackup } from '../src/services/storageMaintenance.js';
import { renderApp, renderStorageFullDialog } from '../src/ui/view.js';

const STORAGE_KEY = 'analogy-rpg.mock-data.v1';
const now = () => new Date('2026-12-14T05:00:00.000Z');

class FakeStorage {
  constructor(limit = Infinity) { this.values = new Map(); this.limit = limit; }
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.get(String(key)) ?? null; }
  removeItem(key) { this.values.delete(String(key)); }
  setItem(key, value) {
    key = String(key); value = String(value);
    let size = 0;
    for (const [storedKey, storedValue] of this.values) if (storedKey !== key) size += (storedKey.length + storedValue.length) * 2;
    size += (key.length + value.length) * 2;
    if (size > this.limit) { const error = new Error('quota exceeded'); error.name = 'QuotaExceededError'; error.code = 22; throw error; }
    this.values.set(key, value);
  }
  rawSet(key, value) { this.values.set(key, value); }
  usedBytes() { return [...this.values].reduce((sum, [key, value]) => sum + (key.length + value.length) * 2, 0); }
}

function seedRepository(storage) {
  const repository = new MockRepository(storage, now);
  const seed = repository.load();
  storage.rawSet(STORAGE_KEY, JSON.stringify(seed));
  repository.memory = structuredClone(seed);
  return { repository, seed };
}

test('quota errors recognize browser quota names and codes', () => {
  assert.equal(isQuotaExceededError({ name: 'QuotaExceededError' }), true);
  assert.equal(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }), true);
  assert.equal(isQuotaExceededError({ code: 22 }), true);
  assert.equal(isQuotaExceededError({ code: 1014 }), true);
  assert.equal(isQuotaExceededError(new Error('denied')), false);
});

test('an exhausted storage quota preserves the last saved state and skips save listeners', () => {
  const storage = new FakeStorage();
  const { repository, seed } = seedRepository(storage);
  const previousState = repository.load();
  const previousRevision = repository.revision;
  storage.limit = storage.usedBytes() + 10;
  let notified = false;
  repository.setSaveListener(() => { notified = true; });
  assert.throws(() => repository.transact((state) => state.analogies.push({ id: 'oversized', concept: 'x'.repeat(1000) })), (error) => error instanceof StorageFullError && error.code === 'STORAGE_FULL');
  assert.deepEqual(repository.memory, previousState);
  assert.equal(repository.revision, previousRevision);
  assert.equal(notified, false);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).analogies.some((card) => card.id === 'oversized'), false);
});

test('a quota save cleans expired backups and retries successfully', () => {
  const storage = new FakeStorage();
  const { repository, seed } = seedRepository(storage);
  const oldBackupKey = 'analogy-rpg.firestore-backup.v1.user.device';
  storage.rawSet(oldBackupKey, JSON.stringify({ savedAt: '2026-11-01T00:00:00.000Z', state: { payload: 'x'.repeat(1000) } }));
  const next = structuredClone(seed);
  next.analogies.push({ id: 'saved-after-cleanup', concept: 'Saved', status: 'draft' });
  const existingPrimaryBytes = (STORAGE_KEY.length + JSON.stringify(seed).length) * 2;
  const oldBackupBytes = (oldBackupKey.length + storage.getItem(oldBackupKey).length) * 2;
  const expectedNewPrimaryBytes = (STORAGE_KEY.length + JSON.stringify(next).length) * 2;
  storage.limit = storage.usedBytes() - existingPrimaryBytes - oldBackupBytes + expectedNewPrimaryBytes + 1000;
  repository.save(next);
  assert.equal(storage.getItem(oldBackupKey), null);
  assert.equal(repository.load().analogies.some((card) => card.id === 'saved-after-cleanup'), true);
  assert.equal(repository.revision, 1);
});

test('aggressive cleanup protects backups named by an unresolved sync conflict', () => {
  const storage = new FakeStorage();
  const protectedBackup = 'analogy-rpg.firestore-backup.v1.uid.cloud';
  const removableBackup = 'analogy-rpg.firestore-backup.v1.uid.recovery';
  storage.rawSet(protectedBackup, JSON.stringify({ savedAt: '2020-01-01T00:00:00.000Z' }));
  storage.rawSet(removableBackup, JSON.stringify({ savedAt: '2020-01-01T00:00:00.000Z' }));
  storage.rawSet('analogy-rpg.firestore-sync-conflict.v1.uid', JSON.stringify({ status: 'unresolved', backupKeys: [protectedBackup] }));
  cleanupStorage({ storage, aggressive: true, now: now() });
  assert.notEqual(storage.getItem(protectedBackup), null);
  assert.equal(storage.getItem(removableBackup), null);
});

test('non-quota storage failures switch the repository to memory mode', () => {
  const storage = new FakeStorage();
  const { repository, seed } = seedRepository(storage);
  storage.setItem = () => { throw new Error('storage disabled'); };
  const next = structuredClone(seed);
  next.profile.weeklyGoalDays = 3;
  repository.save(next);
  assert.equal(repository.persistenceMode, 'memory');
  assert.equal(repository.load().profile.weeklyGoalDays, 3);
});

test('startup cleanup removes snapshots older than seven days and retains recent snapshots', () => {
  const storage = new FakeStorage();
  storage.rawSet('analogy-rpg.import-snapshot.v1.old', JSON.stringify({ savedAt: '2026-12-01T00:00:00.000Z' }));
  storage.rawSet('analogy-rpg.import-snapshot.v1.recent', JSON.stringify({ savedAt: '2026-12-10T00:00:00.000Z' }));
  cleanupStorage({ storage, now: now() });
  assert.equal(storage.getItem('analogy-rpg.import-snapshot.v1.old'), null);
  assert.notEqual(storage.getItem('analogy-rpg.import-snapshot.v1.recent'), null);
});

test('backup timestamps persist and browser storage usage is split by category', () => {
  const storage = new FakeStorage();
  const backupKey = 'analogy-rpg.firestore-backup.v1.device';
  writeStorageBackup(storage, backupKey, { state: { id: 'one' } }, now());
  writeStorageBackup(storage, backupKey, { state: { id: 'two' } }, new Date('2026-12-15T00:00:00.000Z'));
  storage.rawSet(STORAGE_KEY, '12345');
  storage.rawSet('analogy-rpg.import-snapshot.v1.demo', '12');
  const usage = storageUsage(storage, STORAGE_KEY);
  assert.equal(JSON.parse(storage.getItem(backupKey)).savedAt, '2026-12-14T05:00:00.000Z');
  assert.equal(usage.primaryBytes, (STORAGE_KEY.length + 5) * 2);
  assert.equal(usage.syncBackupBytes, (backupKey.length + storage.getItem(backupKey).length) * 2);
  assert.equal(usage.importSnapshotBytes, ('analogy-rpg.import-snapshot.v1.demo'.length + 2) * 2);
});

test('storage dialog and settings show recovery actions and estimated categorized usage', () => {
  const dialog = renderStorageFullDialog({ totalBytes: 4_200_000 }, 'zh-TW', true);
  assert.match(dialog, /這次變更沒有保存/);
  assert.match(dialog, /匯出 JSON 備份/);
  assert.match(dialog, /清理備份與快照/);
  assert.match(dialog, /重設示範資料/);
  assert.match(renderStorageFullDialog({ totalBytes: 100 }, 'en'), /This change was not saved/);
  const { seed } = seedRepository(new FakeStorage());
  const html = renderApp({ page: 'settings', data: seed, now: now(), storageUsageSummary: { primaryBytes: 1000, syncBackupBytes: 200, importSnapshotBytes: 300, totalBytes: 1500 } });
  assert.match(html, /主資料/);
  assert.match(html, /同步備份/);
  assert.match(html, /匯入快照/);
  assert.match(html, /約 5 MB/);
  assert.equal(ESTIMATED_LOCAL_STORAGE_LIMIT, 5 * 1024 * 1024);
});

test('a near-full storage warning appears once requested and includes an English version', () => {
  const { seed } = seedRepository(new FakeStorage());
  const html = renderApp({ page: 'today', data: seed, now: now(), storageWarning: true, storagePercent: 83 });
  assert.match(html, /已用 83%/);
  assert.match(html, /href="#\/settings"/);
  const english = renderApp({ page: 'today', data: seed, now: now(), storageWarning: true, storagePercent: 83, uiPreferences: { theme: 'light', language: 'en' } });
  assert.match(english, /83% used/);
});

test('large analogy, history and task lists render 50 rows and show their filtered totals', () => {
  const { seed } = seedRepository(new FakeStorage());
  const data = structuredClone(seed);
  data.analogies = Array.from({ length: 75 }, (_, index) => ({ ...data.analogies[index % data.analogies.length], id: `card-${index}`, concept: `Card ${index}` }));
  data.activityLogs = Array.from({ length: 75 }, (_, index) => ({ ...data.activityLogs[index % data.activityLogs.length], id: `log-${index}`, createdAt: `2026-12-${String(14 - Math.floor(index / 24)).padStart(2, '0')}T${String(index % 24).padStart(2, '0')}:00:00.000Z` }));
  data.quests = Array.from({ length: 75 }, (_, index) => ({ ...data.quests[index % data.quests.length], id: `task-${index}`, title: `Task ${index}`, status: 'todo' }));
  const analogies = renderApp({ page: 'analogies', data, now: now() });
  assert.equal(analogies.split('class="analogy-card panel"').length - 1, 50);
  assert.match(analogies, /再顯示 50 筆.*共 75 筆/);
  const history = renderApp({ page: 'history', data, now: now() });
  assert.equal(history.split('class="log-row"').length - 1, 50);
  assert.match(history, /再顯示 50 筆.*共 75 筆/);
  const tasks = renderApp({ page: 'tasks', data, now: now() });
  assert.equal(tasks.split('class="task-row panel').length - 1, 50);
  assert.match(tasks, /再顯示 50 筆.*共 75 筆/);
});

test('analogy filters run before pagination and rendered page markup caches by repository revision', () => {
  const { seed } = seedRepository(new FakeStorage());
  const data = { ...seed, analogies: Array.from({ length: 80 }, (_, index) => ({ ...seed.analogies[0], id: `filtered-${index}`, status: index < 63 ? 'verified' : 'draft' })) };
  const html = renderApp({ page: 'analogies', data, now: now(), filters: { analogyStatus: 'verified' } });
  assert.equal(html.split('class="analogy-card panel"').length - 1, 50);
  assert.match(html, /63 張類比卡/);
  const options = { page: 'skills', data: seed, now: now(), revision: 4, cacheNamespace: 'render-cache-test' };
  const previous = performance.getEntriesByName('yujian:page:skills').length;
  renderApp(options);
  renderApp(options);
  assert.equal(performance.getEntriesByName('yujian:page:skills').length - previous, 1);
  renderApp({ ...options, revision: 5 });
  assert.equal(performance.getEntriesByName('yujian:page:skills').length - previous, 2);
});

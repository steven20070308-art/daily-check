import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository, StorageFullError, isQuotaExceededError } from '../src/data/mockRepository.js';
import { cleanupStorage, cleanupStorageForRetry, ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS, formatStorageChars, getStorageUsagePercent, invalidateStorageUsage, storageUsage, writeStorageBackup } from '../src/services/storageMaintenance.js';
import { renderApp, renderStorageFullDialog } from '../src/ui/view.js';
import { focusStorageDialog, handleStorageDialogKeydown, restoreStorageDialogFocus } from '../src/ui/storageDialog.js';
import { t } from '../src/domain/localization.js';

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
    for (const [storedKey, storedValue] of this.values) if (storedKey !== key) size += storedKey.length + storedValue.length;
    size += key.length + value.length;
    if (size > this.limit) { const error = new Error('quota exceeded'); error.name = 'QuotaExceededError'; error.code = 22; throw error; }
    this.values.set(key, value);
  }
  rawSet(key, value) { this.values.set(key, value); }
  usedChars() { return [...this.values].reduce((sum, [key, value]) => sum + key.length + value.length, 0); }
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
  storage.limit = storage.usedChars() + 10;
  let notified = false;
  repository.setSaveListener(() => { notified = true; });
  assert.throws(() => repository.transact((state) => state.analogies.push({ id: 'oversized', concept: 'x'.repeat(1000) })), (error) => error instanceof StorageFullError && error.code === 'STORAGE_FULL' && error.requiredChars > 0);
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
  const existingPrimaryChars = STORAGE_KEY.length + JSON.stringify(seed).length;
  const oldBackupChars = oldBackupKey.length + storage.getItem(oldBackupKey).length;
  const expectedNewPrimaryChars = STORAGE_KEY.length + JSON.stringify(next).length;
  storage.limit = storage.usedChars() - existingPrimaryChars - oldBackupChars + expectedNewPrimaryChars + 1000;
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
  const expectedReleasedChars = removableBackup.length + storage.getItem(removableBackup).length;
  const cleanupResult = cleanupStorage({ storage, aggressive: true, now: now() });
  assert.equal(cleanupResult.releasedChars, expectedReleasedChars);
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
  assert.equal(usage.primaryChars, STORAGE_KEY.length + 5);
  assert.equal(usage.syncBackupChars, backupKey.length + storage.getItem(backupKey).length);
  assert.equal(usage.importSnapshotChars, 'analogy-rpg.import-snapshot.v1.demo'.length + 2);
});

test('storage dialog and settings show recovery actions and estimated categorized usage', () => {
  const sharedUsage = { primaryChars:1000, syncBackupChars:200, importSnapshotChars:300, yujianOtherChars:40, otherSiteChars:1_100_000, totalChars:1_101_570 };
  const dialog = renderStorageFullDialog(sharedUsage, 'zh-TW', true);
  assert.match(dialog, /這次變更沒有保存/);
  assert.match(dialog, /匯出 JSON 備份/);
  assert.match(dialog, /清理備份與快照/);
  assert.match(dialog, /重設示範資料/);
  assert.match(dialog, /稍後處理/);
  assert.match(dialog, /aria-labelledby="storage-full-title"/);
  assert.match(dialog, /aria-describedby="storage-full-description"/);
  assert.match(renderStorageFullDialog(sharedUsage, 'en'), /This change was not saved/);
  const englishDialog = renderStorageFullDialog(sharedUsage, 'en', true);
  assert.match(englishDialog, /Yujian primary data/);
  assert.match(englishDialog, /Other sites on this domain/);
  assert.match(englishDialog, /the same github\.io address/);
  assert.match(englishDialog, /Handle later/);
  assert.doesNotMatch(renderStorageFullDialog(sharedUsage, 'en'), /Reset demo data/);
  const { seed } = seedRepository(new FakeStorage());
  const html = renderApp({ page: 'settings', data: seed, now: now(), storageUsageSummary: sharedUsage });
  assert.match(html, /喻見主資料/);
  assert.match(html, /同步備份/);
  assert.match(html, /匯入快照/);
  assert.match(html, /其他網站資料（同網域）/);
  assert.match(html, /同一個 github\.io 網址下其他專案/);
  assert.match(html, /約 10 MB/);
  assert.match(dialog, /已用 21%（約 2\.10 MB \/ 約 10 MB）/);
  assert.match(html, /已用 21%（約 2\.10 MB \/ 約 10 MB）/);
  const englishSettings = renderApp({ page:'settings', data:seed, now:now(), storageUsageSummary:sharedUsage, uiPreferences:{theme:'light',language:'en'} });
  assert.match(englishSettings, /Yujian primary data/);
  assert.match(englishSettings, /Other sites on this domain/);
  assert.doesNotMatch(englishSettings, /喻見主資料|同步備份|匯入快照|其他網站資料（同網域）/);
  assert.equal(ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS, 5 * 1024 * 1024);
});

test('local storage accounting uses UTF-16 characters and shows an estimated 10 MB limit', () => {
  const storage = new FakeStorage();
  const externalKey = 'other-project';
  storage.rawSet(externalKey, 'x'.repeat(ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS / 2 - externalKey.length));
  const usage = storageUsage(storage, STORAGE_KEY);
  assert.equal(usage.totalChars, ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS / 2);
  assert.equal(getStorageUsagePercent(usage.totalChars), 50);
  assert.equal(formatStorageChars(usage.totalChars), '5.00 MB');
  const html = renderStorageFullDialog(usage, 'zh-TW');
  assert.match(html, /已用 50%（約 5\.00 MB \/ 約 10 MB）/);
  const { seed } = seedRepository(new FakeStorage());
  const today = renderApp({ page:'today', data:seed, now:now(), storagePercent:getStorageUsagePercent(usage.totalChars), storageWarning:getStorageUsagePercent(usage.totalChars)>=80 });
  assert.doesNotMatch(today, /瀏覽器儲存空間快滿了/);
});

test('usage stays near 100 percent when storage reaches its character quota', () => {
  const storage = new FakeStorage(ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS);
  const key = 'other-site-data';
  storage.rawSet(key, 'x'.repeat(ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS - key.length - 5));
  assert.throws(() => storage.setItem('overflow', '1234567890'), /quota exceeded/);
  const usage = storageUsage(storage, STORAGE_KEY);
  const percent = getStorageUsagePercent(usage.totalChars);
  assert.ok(percent >= 99 && percent <= 100);
  assert.match(renderStorageFullDialog(usage, 'zh-TW'), /已用 100%（約 10\.00 MB \/ 約 10 MB）/);
  assert.ok(percent <= 110);
});

test('usage separates Yujian-owned auxiliary keys from other sites on the same origin', () => {
  const storage = new FakeStorage();
  const primary = STORAGE_KEY;
  const syncBackup = 'analogy-rpg.firestore-backup.v1.uid.device';
  const importSnapshot = 'analogy-rpg.import-snapshot.v1.demo';
  const ownOther = 'analogy-rpg.quiz-batch.v1.demo';
  const otherSiteBackupLike = 'another-project.sync-backup.data';
  const alternateOwnPrefix = 'yujian-offline-marker';
  storage.rawSet(primary, 'main');
  storage.rawSet(syncBackup, JSON.stringify({ savedAt:'2020-01-01T00:00:00.000Z', payload:'x'.repeat(30) }));
  storage.rawSet(importSnapshot, 'snapshot');
  storage.rawSet(ownOther, 'own');
  storage.rawSet(alternateOwnPrefix, 'own prefix');
  storage.rawSet(otherSiteBackupLike, 'external'.repeat(20));
  invalidateStorageUsage(storage);
  const usage = storageUsage(storage, primary);
  assert.equal(usage.primaryChars, primary.length + 4);
  assert.equal(usage.syncBackupChars, syncBackup.length + storage.getItem(syncBackup).length);
  assert.equal(usage.importSnapshotChars, importSnapshot.length + 8);
  assert.equal(usage.yujianOtherChars, ownOther.length + 3 + alternateOwnPrefix.length + 'own prefix'.length);
  assert.equal(usage.otherSiteChars, otherSiteBackupLike.length + storage.getItem(otherSiteBackupLike).length);
  cleanupStorage({ storage, aggressive:true, now:now() });
  assert.equal(storage.getItem(syncBackup), null);
  assert.notEqual(storage.getItem(otherSiteBackupLike), null);
  assert.notEqual(storage.getItem(alternateOwnPrefix), null);
});

test('storage cleanup reports whether freed character capacity can fit the pending save', () => {
  const makeNearlyFull = () => {
    const storage = new FakeStorage();
    const externalKey = 'other-site';
    const backupKey = 'analogy-rpg.firestore-backup.v1.old';
    storage.rawSet(externalKey, 'x'.repeat(ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS - externalKey.length - 200));
    storage.rawSet(backupKey, JSON.stringify({ savedAt:'2020-01-01T00:00:00.000Z', payload:'x'.repeat(80) }));
    return { storage, backupKey };
  };
  const enough = makeNearlyFull();
  const sufficient = cleanupStorageForRetry({ storage:enough.storage, requiredChars:100, now:now() });
  assert.ok(sufficient.releasedChars > 0);
  assert.equal(sufficient.enoughSpace, true);
  assert.ok(sufficient.availableChars >= 100);

  const notEnough = makeNearlyFull();
  const insufficient = cleanupStorageForRetry({ storage:notEnough.storage, requiredChars:300, now:now() });
  assert.ok(insufficient.releasedChars > 0);
  assert.equal(insufficient.enoughSpace, false);
  const dialog = renderStorageFullDialog(insufficient.usage, 'zh-TW', false, { cleanupAttempted:true });
  assert.match(dialog, /沒有足夠的備份可以清理/);
  assert.match(dialog, /data-action="storage-clean" disabled/);
  assert.match(t('storage-cleaned-ready',{released:'0.12 MB'},'en'), /Please save again/);
  assert.match(renderStorageFullDialog(insufficient.usage, 'en', false, { cleanupAttempted:true }), /There are not enough backups to clean/);
});

test('storage alert dialog receives focus, traps Tab, and Escape closes without changing form values', () => {
  const previousDocument = globalThis.document;
  const form = { value:'unsaved draft text' };
  globalThis.document = { activeElement:null };
  const button = () => ({ disabled:false, hidden:false, getAttribute:()=>null, getClientRects:()=>[{}], focus(){ globalThis.document.activeElement = this; } });
  const exportButton = button();
  const closeButton = button();
  const trigger = { isConnected:true, focus(){ globalThis.document.activeElement = this; } };
  const buttons = [exportButton, closeButton];
  const dialog = {
    querySelector(selector) { return selector.includes('storage-export') ? exportButton : null; },
    querySelectorAll() { return buttons; },
    contains(element) { return buttons.includes(element); },
    focus() { globalThis.document.activeElement = this; },
  };
  try {
    focusStorageDialog(dialog);
    assert.equal(globalThis.document.activeElement, exportButton);
    let prevented = false;
    handleStorageDialogKeydown({ key:'Tab', shiftKey:false, preventDefault(){ prevented = true; } }, dialog, () => {});
    assert.equal(prevented, false);
    globalThis.document.activeElement = closeButton;
    handleStorageDialogKeydown({ key:'Tab', shiftKey:false, preventDefault(){ prevented = true; } }, dialog, () => {});
    assert.equal(globalThis.document.activeElement, exportButton);
    assert.equal(prevented, true);
    let closed = false;
    handleStorageDialogKeydown({ key:'Escape', preventDefault(){ prevented = true; } }, dialog, () => { closed = true; restoreStorageDialogFocus(trigger); });
    assert.equal(closed, true);
    assert.equal(globalThis.document.activeElement, trigger);
    assert.equal(form.value, 'unsaved draft text');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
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

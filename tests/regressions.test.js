import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, getGreeting } from '../src/domain/date.js';
import { MockRepository } from '../src/data/mockRepository.js';
import { archiveAnalogy, restoreAnalogy, saveAnalogy, parseAnalogyMapping } from '../src/services/analogyService.js';
import { nextWeeklyDueDate } from '../src/services/questService.js';
import { buildStats } from '../src/services/statsService.js';
import { reminderIsDue } from '../src/services/reminderService.js';
import { exportUserData, importUserData, prepareUserDataImport } from '../src/services/profileService.js';
import { renderApp, renderModal } from '../src/ui/view.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const now = new Date('2026-12-04T12:15:00.000Z');

test('demo JSON import preserves seed skills, XP, and logs in Google data while keeping the current identity', () => {
  const storage = new MemoryStorage();
  const repository = new MockRepository(storage, () => now);
  repository.setNamespace('demo');
  const demoBackup = repository.load();
  const contents = exportUserData(demoBackup);

  repository.setNamespace('google-learner');
  repository.transact((state) => {
    state.profile.uid = 'uid-current';
    state.profile.displayName = 'Current Learner';
    state.profile.email = 'current@example.com';
  });
  const current = repository.load();
  const restored = importUserData(contents, current, repository);
  assert.equal(restored.profile.uid, 'uid-current');
  assert.equal(restored.profile.displayName, 'Current Learner');
  assert.equal(restored.profile.email, 'current@example.com');
  assert.equal(restored.skills.length, 5);
  assert.equal(restored.skills.reduce((sum, skill) => sum + skill.totalXp, 0), 1060);
  assert.equal(restored.activityLogs.length, 4);
  assert.equal(restored.userSeedCleanupVersion, 1);

  const reloadedGoogleRepo = new MockRepository(storage, () => now);
  reloadedGoogleRepo.setNamespace('google-learner');
  const reloaded = reloadedGoogleRepo.load();
  assert.equal(reloaded.skills.length, 5);
  assert.equal(reloaded.skills.reduce((sum, skill) => sum + skill.totalXp, 0), 1060);
  assert.equal(reloaded.activityLogs.length, 4);

  assert.throws(() => prepareUserDataImport('{bad json', current), /JSON 檔案格式/);
  assert.throws(() => prepareUserDataImport(JSON.stringify({ formatVersion: 99, data: demoBackup }), current), /支援/);
  assert.throws(() => prepareUserDataImport(JSON.stringify({ formatVersion: 1, data: { profile: {} } }), current), /資料結構不完整/);
  assert.equal(reloadedGoogleRepo.load().skills.length, 5, 'invalid imports do not alter saved data');
});

test('confirming edits to an already verified analogy preserves its status and count', () => {
  const repository = new MockRepository(new MemoryStorage(), () => now);
  const verified = repository.load().analogies.find((item) => item.status === 'verified');
  verified.verifiedCount = 7;
  repository.save(repository.load());
  saveAnalogy({ ...verified, concept: 'Updated concept', status: 'organized' }, { confirm: true, dataRepository: repository });
  const saved = repository.load().analogies.find((item) => item.id === verified.id);
  assert.equal(saved.status, 'verified');
  assert.equal(saved.verifiedCount, 7);
});

test('mapping input accepts both arrow and colon variants', () => {
  assert.deepEqual(parseAnalogyMapping('概念 → 球員：對應功能\n資料 -> 排隊客人: 依加入順序處理'), [
    { conceptElement: '概念', familiarElement: '球員', relationship: '對應功能' },
    { conceptElement: '資料', familiarElement: '排隊客人', relationship: '依加入順序處理' },
  ]);
});

test('weekly quest deadline advances from its original schedule and catches up past dates', () => {
  assert.equal(nextWeeklyDueDate('2026-12-01', '2026-12-04'), '2026-12-08');
  assert.equal(nextWeeklyDueDate('2026-11-01', '2026-12-04'), '2026-12-06');
  assert.equal(nextWeeklyDueDate('', '2026-12-04'), '2026-12-11');
});

test('greetings and reminders follow the configured timezone and saved dismissal date', () => {
  assert.equal(getGreeting(now, 'Asia/Taipei'), '晚安');
  assert.equal(getGreeting(new Date('2026-12-04T13:15:00.000Z'), 'America/Los_Angeles'), '早安');
  const data = {
    profile: { timezone: 'Asia/Taipei', reminderEnabled: true, reminderTime: '20:00' },
    activityLogs: [],
  };
  assert.equal(reminderIsDue(data, now), true);
  assert.equal(reminderIsDue(data, now, dateKey(now, data.profile.timezone)), false);
  assert.equal(reminderIsDue({ ...data, activityLogs: [{ localDate: '2026-12-04' }] }, now), false);
  assert.equal(reminderIsDue({ profile: { ...data.profile, reminderEnabled: false }, activityLogs: [] }, now), false);
});

test('verified-this-week counts first verification, not later edits', () => {
  const data = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, decayDefaults: {} },
    skills: [],
    analogies: [
      { id: 'explicit', status: 'verified', firstVerifiedAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-04T11:00:00.000Z' },
      { id: 'inferred', status: 'verified', updatedAt: '2026-12-04T11:00:00.000Z' },
      { id: 'old', status: 'verified', firstVerifiedAt: '2026-11-29T12:00:00.000Z', updatedAt: '2026-12-04T11:00:00.000Z' },
    ],
    activityLogs: [
      { id: 'later', analogyId: 'inferred', verificationType: 'explanation', createdAt: '2026-12-03T10:00:00.000Z' },
      { id: 'first', analogyId: 'inferred', verificationType: 'explanation', createdAt: '2026-12-01T10:00:00.000Z' },
    ],
  };
  assert.equal(buildStats(data, now).newVerifiedThisWeek, 2);
});

test('activity forms hide draft analogies, leave unrelated quest unselected, and Google settings expose backup controls', () => {
  const data = new MockRepository(new MemoryStorage(), () => now).load();
  const draft = structuredClone(data.analogies[0]);
  draft.id = 'draft-card';
  draft.status = 'draft';
  data.analogies.push(draft);
  data.analogies.find((item) => item.id === 'analogy-firestore').skillIds = [];
  data.quests.find((item) => item.id === 'quest-login-model').analogyId = '';
  const form = renderModal({ type: 'activity', analogyId: 'analogy-firestore' }, data);
  assert.doesNotMatch(form, /option value="draft-card"/);
  assert.match(form, /option value="" selected>選擇任務/);
  assert.match(form, /name="directAnalogy"/);
  assert.match(form, /不選任務，直接記錄類比驗證/);
  assert.doesNotMatch(form, /option value="quest-login-model" selected/);
  const relatedForm = renderModal({ type: 'activity', analogyId: 'analogy-firestore', questId: 'quest-login-model' }, data);
  assert.match(relatedForm, /option value="quest-login-model" selected/);
  const settings = renderApp({ page: 'settings', data, now, isGoogleUser: true });
  assert.match(settings, /匯出 JSON/);
  assert.match(settings, /匯入 JSON/);
  assert.match(settings, /尚未同步到 Firestore/);
  assert.match(settings, /所有技能與玩家等級會依新步距重新計算/);
  assert.match(settings, /本機資料使用量估算/);
  assert.match(settings, /<progress value="[0-9.]+" max="100"/);
});

test('archived analogies can be found, restored, and retain their prior state', () => {
  const repo = new MockRepository(new MemoryStorage(), () => now);
  const before = repo.load().analogies.find((item) => item.id === 'analogy-firestore');
  archiveAnalogy(before.id, repo);
  const archived = structuredClone(repo.load());
  const archivePage = renderApp({ page: 'analogies', data: archived, now, filters: { analogyStatus: 'archived' } });
  assert.match(archivePage, /已封存/);
  assert.match(archivePage, /data-action="restore-analogy"/);
  restoreAnalogy(before.id, repo);
  assert.equal(repo.load().analogies.find((item) => item.id === before.id).status, before.status);
});

test('task list marks overdue items explicitly and dashboard uses rolling seven-day labels', () => {
  const data = new MockRepository(new MemoryStorage(), () => now).load();
  data.quests[0].dueAt = '2026-12-03';
  const tasks = renderApp({ page: 'tasks', data, now, filters: { taskScope: 'all' } });
  assert.match(tasks, /已逾期/);
  const dashboard = renderApp({ page: 'today', data, now });
  assert.match(dashboard, /連續練習/);
  assert.match(dashboard, /近 7 日/);
  assert.doesNotMatch(dashboard, /本週連續練習|本週已練習/);
});

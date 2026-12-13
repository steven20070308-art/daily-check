import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { createActivity, undoActivity } from '../src/services/activityService.js';
import { getSkillArchiveImpact } from '../src/services/skillService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const fixedNow = () => new Date('2026-12-04T05:00:00.000Z');

test('archived task skills stay selected and can still earn XP when the task is practiced', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  repo.transact((state) => {
    state.skills.find((skill) => skill.id === 'skill-data-structures').archived = true;
    state.bossBattles=[{id:'archive-impact-boss',name:'Impact test',lectures:[],cardIds:['analogy-queue'],deadline:'2026-12-20',status:'active',hits:{},weakCardIds:[]}];
  });
  const data = repo.load();
  const impact = getSkillArchiveImpact(data, 'skill-data-structures');
  assert.ok(impact.tasks > 0);
  assert.ok(impact.analogies > 0);
  assert.ok(impact.bossBattles > 0);
  const log = createActivity({ questId:'quest-queue-card', durationMin:20, markComplete:true }, fixedNow(), repo);
  assert.equal(log.skillId, 'skill-data-structures');
  assert.equal(repo.load().quests.find((quest) => quest.id === 'quest-queue-card').status, 'completed');
});

test('activity creation snapshots XP, updates skill, and awards analogy XP once', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const first = createActivity({ questId: 'quest-login-model', durationMin: 15, result: '整理登入流程', verificationType: 'explanation', analogyId: 'analogy-firestore', verificationEvidence: '用資料夾類比解釋文件路徑。' }, fixedNow(), repo);
  const afterFirst = repo.load();
  assert.equal(first.xpGained, 19); // Short sessions receive prorated base XP.
  assert.equal(afterFirst.analogies.find((item) => item.id === 'analogy-firestore').verifiedCount, 1);
  assert.equal(afterFirst.analogies.find((item) => item.id === 'analogy-firestore').status, 'verified');
  assert.equal(afterFirst.analogies.find((item) => item.id === 'analogy-firestore').firstVerifiedAt, fixedNow().toISOString());
  const second = createActivity({ questId: 'quest-login-model', durationMin: 15, result: '再次講解', verificationType: 'explanation', analogyId: 'analogy-firestore', verificationEvidence: '再次成功講解。' }, fixedNow(), repo);
  const afterSecond = repo.load();
  assert.equal(second.xpBreakdown.streakBonus, 0);
  assert.equal(second.xpBreakdown.analogyBonus, 0);
  assert.equal(afterSecond.analogies.find((item) => item.id === 'analogy-firestore').verifiedCount, 2);
  assert.equal(afterSecond.activityLogs.length, 6);
  assert.equal(afterSecond.activityLogs[1].undoSnapshot, undefined);
  assert.equal(afterSecond.skills.find((item) => item.id === 'skill-system-analysis').lastActiveAt, fixedNow().toISOString());
});

test('activity creation rejects zero and non-integer minutes without writing data', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const initial = repo.load().activityLogs.length;
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 0, result: 'x' }, fixedNow(), repo), /大於 0/);
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 1.5, result: 'x' }, fixedNow(), repo), /大於 0/);
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 601, result: 'x' }, fixedNow(), repo), /不可超過 600/);
  assert.equal(repo.load().activityLogs.length, initial);
});

test('daily practice time cannot exceed 24 hours across multiple entries', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  repo.transact((state) => { state.activityLogs = []; });
  createActivity({ questId: 'quest-login-model', durationMin: 600 }, fixedNow(), repo);
  createActivity({ questId: 'quest-login-model', durationMin: 600 }, fixedNow(), repo);
  createActivity({ questId: 'quest-login-model', durationMin: 240 }, fixedNow(), repo);
  assert.equal(repo.load().activityLogs.reduce((sum, log) => sum + log.durationMin, 0), 1440);
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 1 }, fixedNow(), repo), /每日練習時間不可超過 24 小時/);
  assert.equal(repo.load().activityLogs.length, 3);
});

test('undoing the latest practice restores XP, skill activity, analogy verification, daily progress and task completion', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const before = repo.load();
  const originalSkill = structuredClone(before.skills.find((item) => item.id === 'skill-system-analysis'));
  const originalAnalogy = structuredClone(before.analogies.find((item) => item.id === 'analogy-firestore'));
  const originalQuest = structuredClone(before.quests.find((item) => item.id === 'quest-login-model'));
  const originalProgress = structuredClone(before.dailyProgress);
  const log = createActivity({
    questId: 'quest-login-model', durationMin: 20, result: '完成練習', markComplete: true,
    analogyId: 'analogy-firestore', verificationType: 'explanation', verificationEvidence: '成功說明。',
  }, fixedNow(), repo);
  assert.ok(log.undoSnapshot);
  repo.transact((state) => {
    state.quests.find((item) => item.id === originalQuest.id).title = '稍後修改過的任務標題';
    state.analogies.find((item) => item.id === originalAnalogy.id).concept = '稍後修改過的類比概念';
  });
  undoActivity(log.id, repo);
  const after = repo.load();
  assert.equal(after.skills.find((item) => item.id === originalSkill.id).totalXp, originalSkill.totalXp);
  assert.equal(after.skills.find((item) => item.id === originalSkill.id).lastActiveAt, originalSkill.lastActiveAt);
  assert.equal(after.analogies.find((item) => item.id === originalAnalogy.id).status, originalAnalogy.status);
  assert.equal(after.analogies.find((item) => item.id === originalAnalogy.id).verifiedCount, originalAnalogy.verifiedCount);
  assert.equal(after.analogies.find((item) => item.id === originalAnalogy.id).concept, '稍後修改過的類比概念');
  assert.equal(after.quests.find((item) => item.id === originalQuest.id).status, originalQuest.status);
  assert.equal(after.quests.find((item) => item.id === originalQuest.id).title, '稍後修改過的任務標題');
  assert.deepEqual(after.dailyProgress, originalProgress);
  assert.equal(after.activityLogs[0].id, before.activityLogs[0].id);
});

test('undo ignores repository generated daily progress updatedAt and finds latest log outside array index zero', () => {
  let clockTick = 0;
  const repo = new MockRepository(new MemoryStorage(), () => new Date(Date.parse('2026-12-04T05:00:00.000Z') + clockTick++ * 1000));
  const log = createActivity({ questId: 'quest-js-example', durationMin: 30 }, fixedNow(), repo);
  repo.transact((state) => { state.activityLogs.reverse(); });
  const shuffled = repo.load();
  assert.equal(shuffled.activityLogs[0].id === log.id, false);
  undoActivity(log.id, repo);
  assert.equal(repo.load().activityLogs.some((item) => item.id === log.id), false);
});

test('only the latest activity can be undone and old records without snapshots stay unchanged', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const first = createActivity({ questId: 'quest-js-example', durationMin: 15 }, fixedNow(), repo);
  const second = createActivity({ questId: 'quest-js-example', durationMin: 15 }, fixedNow(), repo);
  assert.throws(() => undoActivity(first.id, repo), /只能撤銷最新一筆/);
  undoActivity(second.id, repo);
  const latest = repo.load().activityLogs[0];
  assert.equal(latest.id, first.id);
  const oldRepo = new MockRepository(new MemoryStorage(), fixedNow);
  const oldLatest = oldRepo.load().activityLogs[0];
  assert.throws(() => undoActivity(oldLatest.id, oldRepo), /舊紀錄沒有完整的撤銷資料/);
});

test('daily practice can record a verification method without linking an analogy card', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const log = createActivity({ questId: 'quest-login-model', durationMin: 15, result: 'x', verificationType: 'implementation' }, fixedNow(), repo);
  assert.equal(log.verificationType, 'implementation');
  assert.equal(log.analogyId, '');
  assert.equal(log.xpBreakdown.analogyBonus, 0);
});

test('analogy verification can be recorded directly to its linked skill without a task', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  repo.transact((state) => {
    state.analogies.find((item) => item.id === 'analogy-firestore').skillIds = ['skill-system-analysis'];
  });
  assert.throws(() => createActivity({ analogyId: 'analogy-firestore', skillId: 'skill-system-analysis', durationMin: 15, verificationType: 'explanation', verificationEvidence: '讀完後能說明文件如何放在集合內。' }, fixedNow(), repo), /勾選「直接記錄類比驗證」/);
  const log = createActivity({ analogyId: 'analogy-firestore', skillId: 'skill-system-analysis', directAnalogy: true, durationMin: 15, verificationType: 'explanation', verificationEvidence: '讀完後能說明文件如何放在集合內。' }, fixedNow(), repo);
  assert.equal(log.questId, '');
  assert.equal(log.skillId, 'skill-system-analysis');
  assert.equal(log.taskCompleted, false);
  assert.equal(repo.load().analogies.find((item) => item.id === 'analogy-firestore').verifiedCount, 1);
});

test('linking an analogy requires a verification method and evidence, but ordinary results remain optional', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const log = createActivity({ questId: 'quest-login-model', durationMin: 15 }, fixedNow(), repo);
  assert.equal(log.result, '');
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 15, analogyId: 'analogy-firestore' }, fixedNow(), repo), /選擇驗證方式/);
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 15, verificationType: 'quiz', analogyId: 'analogy-firestore' }, fixedNow(), repo), /需要填寫證據摘要/);
});

test('draft analogies and archived tasks cannot be used for new verification or activity logs', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  repo.transact((state) => {
    state.analogies.find((item) => item.id === 'analogy-firestore').status = 'draft';
  });
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 15, verificationType: 'quiz', analogyId: 'analogy-firestore', verificationEvidence: '已完成小測驗。' }, fixedNow(), repo), /先確認並整理/);
  repo.transact((state) => {
    state.quests.find((item) => item.id === 'quest-login-model').status = 'archived';
  });
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 15 }, fixedNow(), repo), /封存的任務/);
});

test('custom verification sentinel must be replaced with a user supplied method', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 15, verificationType: 'other' }, fixedNow(), repo), /填寫自訂驗證方式/);
});

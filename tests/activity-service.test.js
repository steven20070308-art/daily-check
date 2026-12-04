import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { createActivity } from '../src/services/activityService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const fixedNow = () => new Date('2026-12-04T05:00:00.000Z');

test('activity creation snapshots XP, updates skill, and awards analogy XP once', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const first = createActivity({ questId: 'quest-login-model', durationMin: 15, result: '整理登入流程', verificationType: 'explanation', analogyId: 'analogy-firestore', verificationEvidence: '用資料夾類比解釋文件路徑。' }, fixedNow(), repo);
  const afterFirst = repo.load();
  assert.equal(first.xpGained, 26); // existing four-day streak advances to day five and is capped at +6
  assert.equal(afterFirst.analogies.find((item) => item.id === 'analogy-firestore').verifiedCount, 1);
  assert.equal(afterFirst.analogies.find((item) => item.id === 'analogy-firestore').status, 'verified');
  assert.equal(afterFirst.analogies.find((item) => item.id === 'analogy-firestore').firstVerifiedAt, fixedNow().toISOString());
  const second = createActivity({ questId: 'quest-login-model', durationMin: 15, result: '再次講解', verificationType: 'explanation', analogyId: 'analogy-firestore', verificationEvidence: '再次成功講解。' }, fixedNow(), repo);
  const afterSecond = repo.load();
  assert.equal(second.xpBreakdown.streakBonus, 0);
  assert.equal(second.xpBreakdown.analogyBonus, 0);
  assert.equal(afterSecond.analogies.find((item) => item.id === 'analogy-firestore').verifiedCount, 2);
  assert.equal(afterSecond.activityLogs.length, 6);
  assert.equal(afterSecond.skills.find((item) => item.id === 'skill-system-analysis').lastActiveAt, fixedNow().toISOString());
});

test('activity creation rejects zero and non-integer minutes without writing data', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const initial = repo.load().activityLogs.length;
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 0, result: 'x' }, fixedNow(), repo), /大於 0/);
  assert.throws(() => createActivity({ questId: 'quest-login-model', durationMin: 1.5, result: 'x' }, fixedNow(), repo), /大於 0/);
  assert.equal(repo.load().activityLogs.length, initial);
});

test('daily practice can record a verification method without linking an analogy card', () => {
  const repo = new MockRepository(new MemoryStorage(), fixedNow);
  const log = createActivity({ questId: 'quest-login-model', durationMin: 15, result: 'x', verificationType: 'implementation' }, fixedNow(), repo);
  assert.equal(log.verificationType, 'implementation');
  assert.equal(log.analogyId, '');
  assert.equal(log.xpBreakdown.analogyBonus, 0);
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

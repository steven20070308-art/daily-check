import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { exportUserData, prepareUserDataImport, updateProfile } from '../src/services/profileService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

test('updateProfile keeps every field supplied by its app call sites', () => {
  const repository = new MockRepository(new MemoryStorage(), () => new Date('2026-12-13T12:00:00.000Z'));
  const patch = {
    timezone: 'Asia/Taipei',
    reminderTime: '18:30',
    reminderEnabled: false,
    equippedAchievementId: '',
    onboardingDismissedAt: '2026-12-13T12:00:00.000Z',
    weeklyReviewGoal: 'Review two cards',
    xpRules: { baseXp: 12 },
    decayDefaults: { decayDays: 21 },
  };
  const state = updateProfile(patch, repository);
  for (const field of Object.keys(patch)) assert.ok(Object.hasOwn(state.profile, field), `${field} should persist`);
  assert.equal(state.profile.weeklyReviewGoal, 'Review two cards');
  assert.equal(state.profile.xpRules.baseXp, 12);
  assert.equal(state.profile.decayDefaults.decayDays, 21);
});

test('weekly review goal survives repository reload and can be cleared', () => {
  const storage = new MemoryStorage();
  const repository = new MockRepository(storage, () => new Date('2026-12-13T12:00:00.000Z'));
  updateProfile({ weeklyReviewGoal: '  Review two cards  ' }, repository);
  assert.equal(new MockRepository(storage).load().profile.weeklyReviewGoal, 'Review two cards');
  updateProfile({ weeklyReviewGoal: '' }, repository);
  assert.equal(new MockRepository(storage).load().profile.weeklyReviewGoal, '');
});

test('weekly review goal rejects values longer than 200 characters', () => {
  const repository = new MockRepository(new MemoryStorage());
  assert.throws(() => updateProfile({ weeklyReviewGoal: 'x'.repeat(201) }, repository), /下週目標最多 200 個字/);
});

test('weekly review goal survives JSON backup validation and is trimmed on import', () => {
  const repository=new MockRepository(new MemoryStorage(),()=>new Date('2026-12-13T12:00:00.000Z'));
  updateProfile({weeklyReviewGoal:'Finish the queue analogy'},repository);
  const backup=exportUserData(repository.load());
  const imported=prepareUserDataImport(backup,repository.load());
  assert.equal(imported.profile.weeklyReviewGoal,'Finish the queue analogy');
});

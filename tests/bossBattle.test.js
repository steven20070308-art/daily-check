import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { createBossBattle, getBossState, settleBossBattles } from '../src/services/bossBattleService.js';
import { completeAnalogyReview } from '../src/services/reviewService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const today = new Date('2026-12-04T12:15:00.000Z');

function createBattleRepository({ deadline = '2026-12-20', includeDraft = false } = {}) {
  const repository = new MockRepository(new MemoryStorage(), () => today);
  repository.transact((state) => {
    const verified = state.analogies.find((card) => card.status === 'verified');
    verified.sourceLecture = 'Economics · Chapter 3';
    verified.nextReviewAt = '2026-12-31';
    if (includeDraft) {
      const draft = { ...verified, id:'draft-shield-test-card', concept:'Shield card', status:'draft' };
      draft.sourceLecture = verified.sourceLecture;
      state.analogies.push(draft);
    }
  });
  const data = repository.load();
  const boss = createBossBattle({
    name: 'Economics Midterm',
    lectures: ['Economics · Chapter 3'],
    deadline,
  }, data, today, repository);
  const card = repository.load().analogies.find((item) => item.status === 'verified' && item.sourceLecture === boss.lectures[0]);
  return { repository, boss, card };
}

test('Boss armor needs remembered ratings on two distinct days and gives a one-time uncapped reward', () => {
  const { repository, boss, card } = createBattleRepository();
  const initialInterval = card.reviewIntervalDays;

  completeAnalogyReview(card.id, { rating:'remembered', advanceOnlyWhenDue:true }, today, repository);
  let state = repository.load();
  let savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.hits[card.id], ['2026-12-04']);
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-04').hp, 1);
  assert.equal(state.analogies.find((item) => item.id === card.id).reviewCount, card.reviewCount || 0);
  assert.equal(state.analogies.find((item) => item.id === card.id).practiceRatings.remembered, 1);

  completeAnalogyReview(card.id, { rating:'remembered', advanceOnlyWhenDue:true }, today, repository);
  state = repository.load();
  savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.hits[card.id], ['2026-12-04']);
  assert.equal(savedBoss.status, 'active');

  completeAnalogyReview(card.id, { rating:'remembered', advanceOnlyWhenDue:true }, new Date('2026-12-05T12:15:00.000Z'), repository);
  state = repository.load();
  savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.hits[card.id], ['2026-12-04','2026-12-05']);
  assert.equal(savedBoss.status, 'defeated');
  assert.equal(savedBoss.rewardXp, 55);
  assert.equal(state.profile.bossBonusXp, 55);
  assert.equal(state.analogies.find((item) => item.id === card.id).reviewIntervalDays, initialInterval);
});

test('unverified cards remain shields while forgotten and fuzzy ratings mark weak points without armor damage', () => {
  const { repository, boss, card } = createBattleRepository({ includeDraft:true });
  let state = repository.load();
  let battleState = getBossState(boss,state.analogies,'2026-12-04');
  assert.equal(battleState.maxHp, 2);
  assert.equal(battleState.shields.length, 1);

  completeAnalogyReview(card.id, { rating:'forgotten', advanceOnlyWhenDue:true }, today, repository);
  state = repository.load();
  let savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.weakCardIds, [card.id]);
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-04').hp, 2);

  completeAnalogyReview(card.id, { rating:'fuzzy', advanceOnlyWhenDue:true }, today, repository);
  state = repository.load();
  savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.equal(savedBoss.scratchCounts[card.id], 1);
  assert.equal(savedBoss.status, 'active');
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-04').hp, 2);
});

test('Bosses retreat on the exam date without taking XP or healing armor', () => {
  const { repository, boss, card } = createBattleRepository({ deadline:'2026-12-05' });
  const settled = settleBossBattles(new Date('2026-12-05T02:00:00.000Z'), repository);
  const state = repository.load();
  const savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(settled, [{ id:boss.id, status:'retreated' }]);
  assert.equal(savedBoss.status, 'retreated');
  assert.equal(savedBoss.rewardXp, 0);
  assert.equal(state.profile.bossBonusXp, 0);
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-05').hp, 2);
  assert.equal(savedBoss.hits[card.id], undefined);
});

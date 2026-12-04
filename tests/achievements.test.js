import test from 'node:test';
import assert from 'node:assert/strict';
import { getNextPlayerAchievement, getPlayerAchievement, getUnlockedAchievements } from '../src/domain/achievements.js';

test('player titles unlock at each five-level milestone', () => {
  assert.equal(getPlayerAchievement(4), null);
  assert.equal(getPlayerAchievement(5).title, '冒險新星');
  assert.equal(getPlayerAchievement(9).level, 5);
  assert.equal(getPlayerAchievement(10).title, '知識探索者');
  assert.equal(getNextPlayerAchievement(4).level, 5);
  assert.equal(getNextPlayerAchievement(5).level, 10);
  assert.deepEqual(getUnlockedAchievements(12).map(({ level }) => level), [5, 10]);
});

test('title milestones continue above the initial title set', () => {
  const title = getPlayerAchievement(55);
  assert.equal(title.level, 55);
  assert.equal(title.title, '冒險新星 II');
});

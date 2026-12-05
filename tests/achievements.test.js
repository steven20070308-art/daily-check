import test from 'node:test';
import assert from 'node:assert/strict';
import { getAchievementCatalog, getEquippedAchievement, getNextPlayerAchievement, getPlayerAchievement, getUnlockedAchievements, migrateAchievementUnlocks } from '../src/domain/achievements.js';

test('player level titles use the supplied fixed milestones without cycling', () => {
  assert.equal(getPlayerAchievement(1).title, '見習冒險者');
  assert.equal(getPlayerAchievement(4).title, '見習冒險者');
  assert.equal(getPlayerAchievement(5).title, '初階探索者');
  assert.equal(getPlayerAchievement(10).title, '技能追尋者');
  assert.equal(getPlayerAchievement(18).title, '成長旅行家');
  assert.equal(getPlayerAchievement(55).title, '知識賢者');
  assert.equal(getNextPlayerAchievement(55).level, 60);
  assert.equal(getNextPlayerAchievement(100), null);
  assert.deepEqual(getUnlockedAchievements(12).map(({ level }) => level), [1, 5, 10]);
});

test('specialty achievements count distinct verified analogy cards and expose unlock progress', () => {
  const analogies = Array.from({ length: 10 }, (_, index) => ({ id: `a${index}`, status: index < 3 ? 'verified' : 'organized' }));
  const data = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, undoCount: 0 },
    skills: [{ id: 's1', totalXp: 100 }],
    analogies,
    quests: [],
    activityLogs: [
      { id: 'l1', analogyId: 'a0', verificationType: 'teach-back', localDate: '2026-12-01', createdAt: '2026-12-01T12:00:00.000Z' },
      { id: 'l2', analogyId: 'a0', verificationType: 'teach-back', localDate: '2026-12-02', createdAt: '2026-12-02T12:00:00.000Z' },
      { id: 'l3', analogyId: 'a1', verificationType: 'teach-back', localDate: '2026-12-03', createdAt: '2026-12-03T12:00:00.000Z' },
      { id: 'l4', analogyId: 'a2', verificationType: 'teach-back', localDate: '2026-12-04', createdAt: '2026-12-04T12:00:00.000Z' },
    ],
  };
  const catalog = getAchievementCatalog(data, new Date('2026-12-04T12:00:00.000Z'));
  assert.equal(catalog.specialty.find((item) => item.id === 'first_skill').unlocked, true);
  assert.equal(catalog.specialty.find((item) => item.id === 'analogy_created_10').unlocked, true);
  assert.equal(catalog.specialty.find((item) => item.id === 'analogy_verified_20').unlocked, false);
  assert.equal(catalog.specialty.find((item) => item.id === 'analogy_created_10').progress, 100);
  assert.equal(getEquippedAchievement(data, new Date('2026-12-04T12:00:00.000Z')).id, 'analogy_created_10');
});

test('unlocked specialty titles remain available in the profile unlock history', () => {
  const data = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, achievementUnlockIds: ['first_skill', 'player-level-5'] },
    skills: [], analogies: [], quests: [], activityLogs: [],
  };
  const catalog = getAchievementCatalog(data, new Date('2026-12-04T12:00:00.000Z'));
  assert.equal(catalog.specialty.find((item) => item.id === 'first_skill').unlocked, true);
  assert.equal(catalog.level.find((item) => item.id === 'player-level-5').unlocked, true);
});

test('the equipped title can be a level title and all title names are unique', () => {
  const data = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, equippedAchievementId: 'player-level-5' },
    skills: [{ id: 's1', totalXp: 1000 }], analogies: [], quests: [], activityLogs: [],
  };
  assert.equal(getEquippedAchievement(data).title, '初階探索者');
  const catalog = getAchievementCatalog(data);
  const names = [...catalog.level, ...catalog.specialty].map((item) => item.title);
  assert.equal(new Set(names).size, names.length);
});

test('card creation and skill count achievements ignore drafts, archived cards, empty skills, and low XP skills', () => {
  const data = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, achievementUnlockIds: ['analogy_created_10', 'skills_5'] },
    skills: [
      { id: 'active-1', totalXp: 50 }, { id: 'active-2', totalXp: 120 },
      { id: 'empty', totalXp: 0 }, { id: 'low', totalXp: 49 }, { id: 'archived', totalXp: 999, archived: true },
    ],
    analogies: [
      ...Array.from({ length: 9 }, (_, index) => ({ id: `organized-${index}`, status: 'organized' })),
      { id: 'draft', status: 'draft' }, { id: 'archived-card', status: 'archived' },
    ],
    quests: [], activityLogs: [],
  };
  const catalog = getAchievementCatalog(data, new Date('2026-12-04T12:00:00.000Z'));
  assert.equal(catalog.measures.analogyCreated, 9);
  data.profile.achievementUnlockIds = migrateAchievementUnlocks(data, new Date('2026-12-04T12:00:00.000Z'));
  const migratedCatalog = getAchievementCatalog(data, new Date('2026-12-04T12:00:00.000Z'));
  assert.equal(migratedCatalog.specialty.find((item) => item.id === 'analogy_created_10').unlocked, false);
  assert.equal(catalog.measures.skillCount, 2);
  assert.equal(migratedCatalog.specialty.find((item) => item.id === 'skills_5').unlocked, false);
  assert.equal(catalog.specialty.some((item) => item.title === '逆轉專家'), false);
});

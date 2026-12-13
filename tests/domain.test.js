import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, dayDifference, shiftDateKey } from '../src/domain/date.js';
import { calculateXp, DEFAULT_XP_RULES, getActivityStatus, getDailyStreak, getLevel, XP_RULE_LIMITS } from '../src/domain/xpEngine.js';
import { getRecommendations, saveQuest } from '../src/services/questService.js';
import { MOCK_DATA_KEY, MockRepository } from '../src/data/mockRepository.js';
import { buildStats } from '../src/services/statsService.js';
import { getAvailableSkills, isSkillUnlocked } from '../src/domain/skillUnlocks.js';
import { saveSkill } from '../src/services/skillService.js';
import { createActivity, undoActivity } from '../src/services/activityService.js';
import { buildPersonalDemoTransfer } from '../src/domain/demoTransfer.js';

const now = new Date('2026-12-04T05:00:00.000Z');

test('demo transfer keeps personal cards and records without importing starter progress or rewards', () => {
  const storage = new Map();
  const demoRepo = new MockRepository({ getItem:(key)=>storage.get(key)??null, setItem:(key,value)=>storage.set(key,value), removeItem:(key)=>storage.delete(key) }, () => now);
  const demo = structuredClone(demoRepo.load());
  const jsSkill = demo.skills.find((skill) => skill.id === 'skill-js');
  jsSkill.totalXp += 25;
  demo.analogies.push({ id:'analogy-personal', concept:'個人概念', status:'draft', skillIds:['skill-js'], createdAt:now.toISOString() });
  demo.quests.push({ id:'quest-personal-transfer', title:'我的練習', skillId:'skill-js', analogyId:'analogy-personal', status:'todo' });
  demo.activityLogs.push({ id:'log-personal-transfer', questId:'quest-personal-transfer', skillId:'skill-js', analogyId:'analogy-personal', xpGained:25 });
  demo.quizSets=[
    {id:'seed-quiz-sample',sourceCardIds:[],attempts:[]},
    {id:'quiz-personal-transfer',sourceFileId:'demo-local-file',sourceCardIds:['analogy-personal','analogy-queue'],attempts:[{xpGained:12}]},
  ];
  demo.profile.bossBonusXp = 75;
  demo.profile.achievementUnlockIds = ['skills_5'];
  demo.profile.equippedAchievementId = 'skills_5';

  demoRepo.setNamespace('transfer-account');
  const account = structuredClone(demoRepo.load());
  account.profile.achievementUnlockIds = ['existing-account-title'];
  account.profile.equippedAchievementId = 'existing-account-title';
  const transfer = buildPersonalDemoTransfer(demo, account);

  assert.deepEqual(transfer.analogies.map((card) => card.id), ['analogy-personal']);
  assert.deepEqual(transfer.quests.map((quest) => quest.id), ['quest-personal-transfer']);
  assert.deepEqual(transfer.activityLogs.map((log) => log.id), ['log-personal-transfer']);
  assert.equal(transfer.bossBattles.length, 0);
  assert.equal(transfer.profile.bossBonusXp, 0);
  assert.deepEqual(transfer.profile.achievementUnlockIds, ['existing-account-title']);
  assert.equal(transfer.profile.equippedAchievementId, 'existing-account-title');
  assert.equal(transfer.skills.find((skill) => skill.id === 'skill-from-demo-skill-js').totalXp, 25);
  assert.equal(transfer.analogies[0].skillIds[0], 'skill-from-demo-skill-js');
  assert.equal(transfer.activityLogs[0].undoSnapshot, undefined);
  assert.deepEqual(transfer.quizSets.map((set)=>set.id),['quiz-from-demo-quiz-personal-transfer']);
  assert.equal(transfer.quizSets[0].sourceFileId,'');
  assert.deepEqual(transfer.quizSets[0].sourceCardIds,['analogy-personal']);
  assert.equal(transfer.profile.quizBonusXp,12);
});

test('advanced skills stay locked until the prerequisite reaches its required level', () => {
  const values = new Map();
  const repo = new MockRepository({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }, () => now);
  const initial = repo.load();
  const javascript = initial.skills.find((skill) => skill.id === 'skill-js');
  saveSkill({ name: 'React', attributeId: javascript.attributeId, prerequisiteSkillId: javascript.id, unlockRequiredLevel: 5, decayDays: 14 }, repo);

  let state = repo.load();
  const react = state.skills.find((skill) => skill.name === 'React');
  assert.equal(isSkillUnlocked(react, state), false);
  assert.equal(getAvailableSkills(state).some((skill) => skill.id === react.id), false);

  repo.transact((draft) => { draft.skills.find((skill) => skill.id === javascript.id).totalXp = 1000; });
  state = repo.load();
  assert.equal(isSkillUnlocked(state.skills.find((skill) => skill.id === react.id), state), true);
  assert.equal(getAvailableSkills(state).some((skill) => skill.id === react.id), true);
});

test('skill decay thresholds must remain above the global warning period', () => {
  const values = new Map();
  const repo = new MockRepository({ getItem:(key)=>values.get(key)??null, setItem:(key,value)=>values.set(key,value), removeItem:(key)=>values.delete(key) },()=>now);
  const state = repo.load();
  const attrId = state.attributes.find((item)=>!item.archived).id;
  assert.throws(() => saveSkill({ name:'Too soon', attributeId:attrId, decayDays:3 },repo), /技能衰減天數必須大於警告天數/);
  saveSkill({ name:'Valid decay', attributeId:attrId, decayDays:4 },repo);
  assert.equal(repo.load().skills.find((item)=>item.name==='Valid decay').decayDays,4);
});

test('an existing skill with an old decay conflict can be edited except when its decay value changes', () => {
  const values = new Map();
  const repo = new MockRepository({ getItem:(key)=>values.get(key)??null, setItem:(key,value)=>values.set(key,value), removeItem:(key)=>values.delete(key) },()=>now);
  repo.transact((state) => {
    state.profile.decayDefaults.warningDays = 6;
    state.skills.find((skill) => skill.id === 'skill-js').decayDays = 5;
  });
  const current = repo.load().skills.find((skill) => skill.id === 'skill-js');
  saveSkill({ id:current.id, name:'JavaScript renamed', attributeId:current.attributeId, decayDays:5 },repo);
  assert.equal(repo.load().skills.find((skill) => skill.id === current.id).name,'JavaScript renamed');
  assert.throws(() => saveSkill({ id:current.id, name:'JavaScript renamed', attributeId:current.attributeId, decayDays:6 },repo), /技能衰減天數必須大於警告天數/);
});


test('skill prerequisites reject circular dependencies', () => {
  const values = new Map();
  const repo = new MockRepository({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }, () => now);
  const state = repo.load();
  const javascript = state.skills.find((skill) => skill.id === 'skill-js');
  saveSkill({ name: 'React', attributeId: javascript.attributeId, prerequisiteSkillId: javascript.id, unlockRequiredLevel: 5, decayDays: 14 }, repo);
  const react = repo.load().skills.find((skill) => skill.name === 'React');

  assert.throws(() => saveSkill({ id: javascript.id, name: javascript.name, attributeId: javascript.attributeId, prerequisiteSkillId: react.id, unlockRequiredLevel: 2, decayDays: 14 }, repo), /循環依賴/);
});

test('adding a prerequisite to a zero-XP skill clears its former base-skill unlock', () => {
  const values = new Map();
  const repo = new MockRepository({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }, () => now);
  const initial = repo.load();
  const javascript = initial.skills.find((skill) => skill.id === 'skill-js');
  saveSkill({ name: 'React', attributeId: javascript.attributeId, decayDays: 14 }, repo);
  let react = repo.load().skills.find((skill) => skill.name === 'React');
  assert.equal(react.unlockedAt, undefined);

  // Simulate an older release that stored an unlock timestamp on every skill.
  repo.transact((draft) => { draft.skills.find((skill) => skill.id === react.id).unlockedAt = '2026-12-01T00:00:00.000Z'; });
  saveSkill({ id: react.id, name: react.name, attributeId: react.attributeId, prerequisiteSkillId: javascript.id, unlockRequiredLevel: 8, decayDays: 14 }, repo);

  let state = repo.load();
  react = state.skills.find((skill) => skill.id === react.id);
  assert.equal(react.unlockedAt, undefined);
  assert.equal(isSkillUnlocked(react, state), false);
  assert.equal(getAvailableSkills(state).some((skill) => skill.id === react.id), false);

  repo.transact((draft) => { draft.skills.find((skill) => skill.id === javascript.id).totalXp = 2800; });
  state = repo.load();
  react = state.skills.find((skill) => skill.id === react.id);
  assert.ok(react.unlockedAt);
  assert.equal(getAvailableSkills(state).some((skill) => skill.id === react.id), true);
});

test('skill unlocks stay permanent after level rules change or earned XP is undone', () => {
  const values = new Map();
  const repo = new MockRepository({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }, () => now);
  const initial = repo.load();
  const javascript = initial.skills.find((skill) => skill.id === 'skill-js');
  saveSkill({ name: 'React', attributeId: javascript.attributeId, prerequisiteSkillId: javascript.id, unlockRequiredLevel: 3, decayDays: 14 }, repo);
  let state = repo.load();
  let react = state.skills.find((skill) => skill.name === 'React');
  assert.ok(react.unlockedAt);

  repo.transact((draft) => { draft.profile.xpRules.levelStepXp = 150; });
  state = repo.load();
  react = state.skills.find((skill) => skill.name === 'React');
  assert.equal(getAvailableSkills(state).some((skill) => skill.id === react.id), true);

  repo.transact((draft) => { draft.skills.find((skill) => skill.name === 'React').totalXp = 120; });
  repo.transact((draft) => { draft.skills.find((skill) => skill.name === 'React').totalXp = 0; });
  state = repo.load();
  assert.equal(getAvailableSkills(state).some((skill) => skill.name === 'React'), true);

  const log = createActivity({ questId: 'quest-js-example', durationMin: 1 }, now, repo);
  undoActivity(log.id, repo);
  state = repo.load();
  assert.equal(getAvailableSkills(state).some((skill) => skill.name === 'React'), true);
});

test('legacy advanced skills with saved XP are treated as already unlocked', () => {
  const state = {
    profile: { xpRules: { levelStepXp: 100 } },
    skills: [
      { id: 'base', totalXp: 0 },
      { id: 'advanced', prerequisiteSkillId: 'base', unlockRequiredLevel: 5, totalXp: 120 },
    ],
  };
  assert.equal(isSkillUnlocked(state.skills[1], state), true);
});

test('Taipei date keys and day arithmetic stay calendar based', () => {
  assert.equal(dateKey(now, 'Asia/Taipei'), '2026-12-04');
  assert.equal(shiftDateKey('2026-12-01', 3), '2026-12-04');
  assert.equal(dayDifference('2026-11-30', '2026-12-04'), 4);
});

test('Google user namespaces keep local learning data separate from demo data and other users', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const repo = new MockRepository(storage, () => now);
  repo.setNamespace('demo');
  repo.transact((state) => { state.profile.displayName = 'Demo learner'; });
  repo.setNamespace('google-user-a');
  repo.transact((state) => { state.profile.displayName = 'Google learner A'; });
  repo.setNamespace('google-user-b');
  assert.notEqual(repo.load().profile.displayName, 'Google learner A');
  repo.setNamespace('demo');
  assert.equal(repo.load().profile.displayName, '測試者');
  repo.setNamespace('google-user-a');
  assert.equal(repo.load().profile.displayName, 'Google learner A');
});

test('new Google user namespaces start with empty learning collections while demo mode stays populated', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const repo = new MockRepository(storage, () => now);
  repo.setNamespace('google-user-empty');
  const account = repo.load();
  assert.deepEqual(account.attributes, []);
  assert.deepEqual(account.skills, []);
  assert.deepEqual(account.analogies, []);
  assert.deepEqual(account.quests, []);
  assert.deepEqual(account.activityLogs, []);
  repo.setNamespace('demo');
  assert.ok(repo.load().attributes.length > 0);
  assert.ok(repo.load().quests.length > 0);
});

test('demo sample content is stored in the selected language and can switch back without losing user edits', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const repo = new MockRepository(storage, () => now);
  const originalXp = repo.load().skills.reduce((sum, skill) => sum + skill.totalXp, 0);
  const english = repo.setDemoLanguage('en');
  assert.equal(english.profile.demoDataLanguage, 'en');
  assert.equal(english.quests.find((quest) => quest.id === 'quest-login-model').title, 'Complete the sign-in data model');
  assert.equal(english.analogies.find((card) => card.id === 'analogy-demo-array').concept, 'Array');
  assert.equal(english.analogies.find((card) => card.id === 'analogy-demo-array').sourceLecture, 'Data Structures Chapter 2');
  assert.equal(english.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures').name, 'Data Structures Chapter 2 Midterm');
  assert.match(values.get('analogy-rpg.mock-data.v1'), /Complete the sign-in data model/);

  repo.transact((state) => { state.quests.find((quest) => quest.id === 'quest-login-model').title = 'Build the login model'; });
  const chinese = repo.setDemoLanguage('zh-TW');
  assert.equal(chinese.quests.find((quest) => quest.id === 'quest-login-model').title, 'Build the login model');
  assert.equal(chinese.quests.find((quest) => quest.id === 'quest-queue-card').title, '整理演算法類比卡');
  assert.equal(chinese.skills.reduce((sum, skill) => sum + skill.totalXp, 0), originalXp);
});

test('demo sample includes a playable Boss and migrates the showcase into existing demo data once', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const repo = new MockRepository(storage, () => now);
  const seeded = repo.load();
  const sampleIds = new Set(['analogy-demo-array', 'analogy-demo-stack', 'analogy-demo-tree', 'analogy-demo-hash', 'analogy-demo-graph']);
  const boss = seeded.bossBattles.find((item) => item.id === 'boss-demo-data-structures');
  assert.ok(boss);
  assert.equal(boss.status, 'active');
  assert.equal(boss.cardIds.length, 5);
  assert.equal(boss.totalAttacks, 5);
  assert.equal(boss.attackLog.length, 5);
  assert.deepEqual(boss.forgottenCounts, { 'analogy-demo-array':1 });
  assert.equal(seeded.analogies.filter((card) => sampleIds.has(card.id) && card.sourceLecture === '資料結構 第二章').length, 5);
  assert.equal(seeded.analogies.filter((card) => sampleIds.has(card.id) && card.status === 'draft').length, 1);

  const legacy = structuredClone(seeded);
  legacy.analogies = legacy.analogies.filter((card) => !sampleIds.has(card.id));
  legacy.bossBattles = [];
  delete legacy.profile.demoBossShowcaseVersion;
  storage.setItem(MOCK_DATA_KEY, JSON.stringify(legacy));

  const migrated = new MockRepository(storage, () => now).load();
  assert.equal(migrated.profile.demoBossShowcaseVersion, 2);
  assert.equal(migrated.bossBattles.filter((item) => item.id === 'boss-demo-data-structures').length, 1);
  assert.equal(migrated.analogies.filter((card) => sampleIds.has(card.id)).length, 5);

  const oldBossData = structuredClone(seeded);
  const oldBoss = oldBossData.bossBattles[0];
  oldBoss.attackLog = [{ date:'2026-12-03', analogyId:'analogy-demo-array', rating:'forgotten', damage:0 }];
  delete oldBoss.totalAttacks;
  delete oldBoss.forgottenCounts;
  storage.setItem(MOCK_DATA_KEY, JSON.stringify(oldBossData));
  const backfilledBoss = new MockRepository(storage, () => now).load().bossBattles[0];
  assert.equal(backfilledBoss.totalAttacks, 5);
  assert.deepEqual(backfilledBoss.forgottenCounts, { 'analogy-demo-array':1 });

  migrated.bossBattles = [];
  storage.setItem(MOCK_DATA_KEY, JSON.stringify(migrated));
  assert.equal(new MockRepository(storage, () => now).load().bossBattles.length, 0, 'a user-removed showcase is not recreated after migration');
});

test('resetting demo data restores the complete Graph draft without confirming it', () => {
  const values=new Map();
  const storage={getItem:(key)=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:(key)=>values.delete(key)};
  const repo=new MockRepository(storage,()=>now);
  repo.load();
  repo.transact((state)=>{state.analogies.find((card)=>card.id==='analogy-demo-graph').analogyText='';});
  const reset=repo.reset();
  const graph=reset.analogies.find((card)=>card.id==='analogy-demo-graph');
  assert.equal(graph.status,'draft');
  assert.ok(graph.concept.trim());
  assert.ok(graph.analogyText.trim());
  assert.ok(graph.summary.trim());
});

test('only the demo showcase Boss resets after a day, once, without affecting account data', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  let clock = new Date('2026-12-04T05:00:00.000Z');
  const repo = new MockRepository(storage, () => clock);
  repo.load();
  repo.transact((state) => {
    state.profile.timezone = 'Asia/Taipei';
    const showcase = state.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures');
    showcase.status = 'defeated';
    showcase.defeatedAt = clock.toISOString();
    showcase.rewardXp = 55;
    showcase.hits = { 'analogy-demo-array':['2026-12-03'] };
    showcase.weakCardIds = ['analogy-demo-array'];
    showcase.attackLog = [{ date:'2026-12-04', analogyId:'analogy-demo-array', rating:'remembered', damage:1 }];
    state.bossBattles.push({ ...showcase, id:'boss-unrelated-demo', name:'Unrelated boss', rewardXp:20 });
    state.profile.bossBonusXp = 75;
    state.profile.equippedAchievementId = 'boss-title:boss-demo-data-structures';
  });

  const sameDay = repo.load();
  assert.equal(sameDay.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures').status, 'defeated');
  assert.equal(sameDay.profile.bossBonusXp, 75);
  const accountCopy = structuredClone(sameDay);
  accountCopy.userSeedCleanupVersion = 2;
  delete accountCopy.profile.demoBossShowcaseVersion;
  values.set(`${MOCK_DATA_KEY}.user.reset-scope-check`, JSON.stringify(accountCopy));

  clock = new Date('2026-12-05T05:00:00.000Z');
  const resetDemo = repo.load();
  const resetBoss = resetDemo.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures');
  const unrelatedBoss = resetDemo.bossBattles.find((boss) => boss.id === 'boss-unrelated-demo');
  assert.equal(resetBoss.status, 'active');
  assert.equal(resetBoss.deadline, '2026-12-10');
  assert.deepEqual(resetBoss.hits, {});
  assert.deepEqual(resetBoss.attackLog, []);
  assert.equal(resetBoss.rewardXp, 0);
  assert.equal(unrelatedBoss.status, 'defeated');
  assert.equal(resetDemo.profile.bossBonusXp, 20);
  assert.equal(resetDemo.profile.equippedAchievementId, '');

  const accountRepo = new MockRepository(storage, () => clock);
  accountRepo.setNamespace('reset-scope-check');
  const account = accountRepo.load();
  assert.equal(account.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures').status, 'defeated');
  assert.equal(account.profile.bossBonusXp, 75);
  assert.equal(account.profile.equippedAchievementId, 'boss-title:boss-demo-data-structures');
});

test('Google namespace migration removes bundled samples once and preserves personal records and XP', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const legacy = new MockRepository(storage, () => now).load();
  legacy.userSeedCleanupVersion = 1;
  legacy.skills.find((skill) => skill.id === 'skill-js').totalXp += 25;
  legacy.profile.bossBonusXp = 75;
  legacy.profile.achievementUnlockIds = ['skills_5', 'player-level-5'];
  legacy.profile.equippedAchievementId = 'skills_5';
  legacy.quests.push({ id: 'quest-personal', title: '我的 JavaScript 練習', skillId: 'skill-js', analogyId: '', status: 'todo' });
  legacy.activityLogs.push({ id: 'log-personal', questId: 'quest-personal', skillId: 'skill-js', analogyId: '', xpGained: 25 });
  values.set('analogy-rpg.mock-data.v1.user.google-user-legacy', JSON.stringify(legacy));

  const repo = new MockRepository(storage, () => now);
  repo.setNamespace('google-user-legacy');
  const migrated = repo.load();
  assert.deepEqual(migrated.quests.map((quest) => quest.id), ['quest-personal']);
  assert.deepEqual(migrated.activityLogs.map((log) => log.id), ['log-personal']);
  assert.deepEqual(migrated.skills.map((skill) => skill.id), ['skill-js']);
  assert.deepEqual(migrated.analogies, []);
  assert.equal(migrated.skills[0].totalXp, 25);
  assert.deepEqual(migrated.bossBattles, []);
  assert.equal(migrated.profile.bossBonusXp, 0);
  assert.deepEqual(migrated.profile.achievementUnlockIds, ['player-level-1', 'first_skill', 'first_xp']);
  assert.equal(migrated.profile.equippedAchievementId, '');
  assert.equal(repo.load().skills[0].totalXp, 25);
});

test('demo profile always uses the neutral tester identity, including saved legacy data', () => {
  const values = new Map([['analogy-rpg.mock-data.v1', JSON.stringify({
    profile: { uid: 'demo-steven', displayName: 'Steven', email: 'steven@example.test' },
    attributes: [], skills: [], analogies: [], quests: [], activityLogs: [],
  })]]);
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const profile = new MockRepository(storage, () => now).load().profile;
  assert.deepEqual({ uid: profile.uid, displayName: profile.displayName, email: profile.email }, { uid: 'demo-user', displayName: '測試者', email: 'demo@example.test' });
  assert.equal(profile.xpRulesVersion, 3);
  assert.deepEqual(JSON.parse(values.get('analogy-rpg.mock-data.v1')).profile, profile);
});

test('level thresholds preserve XP and use the configured triangular curve', () => {
  assert.equal(getLevel(0), 1);
  assert.equal(getLevel(99), 1);
  assert.equal(getLevel(100), 2);
  assert.equal(getLevel(299), 2);
  assert.equal(getLevel(300), 3);
});

test('player level and progress use all lifetime skill XP, including archived skills', () => {
  const skills = [
    { totalXp: 90, archived: false },
    { totalXp: 30, archived: true },
  ];
  const fixture = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, decayDefaults: {} },
    skills,
    analogies: [],
    activityLogs: [],
  };
  const stats = buildStats(fixture, now);
  assert.equal(stats.totalXp, 120);
  assert.equal(stats.playerLevel, 2);
  assert.equal(stats.currentLevelXp, 100);
  assert.equal(stats.nextLevelXp, 300);
  assert.equal(stats.xpToNextLevel, 180);
  assert.equal(stats.playerLevelProgress, 10);
});

test('activity warning begins 3 days before decay and activity score respects its floor', () => {
  const preferences = { timezone: 'Asia/Taipei', decayDefaults: { decayDays: 14, warningDays: 3, dailyLoss: 4, floor: 20 } };
  const atDays = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  assert.equal(getActivityStatus({ lastActiveAt: atDays(10), decayDays: 14 }, preferences, now).status, 'active');
  assert.equal(getActivityStatus({ lastActiveAt: atDays(11), decayDays: 14 }, preferences, now).status, 'warning');
  assert.equal(getActivityStatus({ lastActiveAt: atDays(13), decayDays: 14 }, preferences, now).score, 100);
  assert.equal(getActivityStatus({ lastActiveAt: atDays(14), decayDays: 14 }, preferences, now).score, 96);
  assert.equal(getActivityStatus({ lastActiveAt: atDays(50), decayDays: 14 }, preferences, now).score, 20);
});

test('streak counts consecutive local dates ending today or yesterday', () => {
  const logs = ['2026-12-01', '2026-12-02', '2026-12-03'].map((localDate) => ({ localDate }));
  assert.equal(getDailyStreak(logs, 'Asia/Taipei', now), 3);
  assert.equal(getDailyStreak([...logs, { localDate: '2026-12-04' }], 'Asia/Taipei', now), 4);
  assert.equal(getDailyStreak([{ localDate: '2026-11-30' }], 'Asia/Taipei', now), 0);
});

test('XP formula applies time, difficulty, first-day streak and first analogy verification bonuses', () => {
  const result = calculateXp({ quest: { baseXp: 10, difficulty: 'medium' }, durationMinutes: 30, logs: [], analogy: { verificationRewardGranted: false }, verificationType: 'explanation', preferences: { timezone: 'Asia/Taipei' }, now });
  assert.deepEqual(result.breakdown, { baseXp: 12, durationBonus: 4, difficultyBonus: 3, streakBonus: 2, analogyBonus: 5, repeatTaskReduction: 0, taskXpMultiplier: 1, sameQuestCount: 0, streakDays: 1, dailySoftCapReduction: 0, dailyXpBefore: 0, dailyXpSoftCap: 150, dailyXpOverCapMultiplier: 0.5 });
  assert.equal(result.totalXp, 26);
  assert.equal(result.localDate, '2026-12-04');
});

test('legacy task base XP is clamped before practice XP is calculated', () => {
  const normal = calculateXp({ quest:{ id:'xp-limit', baseXp:50, difficulty:'easy' }, durationMinutes:20, preferences:{}, now });
  const legacy = calculateXp({ quest:{ id:'xp-limit', baseXp:100000, difficulty:'easy' }, durationMinutes:20, preferences:{}, now });
  assert.equal(legacy.totalXp, normal.totalXp);
  assert.equal(legacy.breakdown.baseXp, normal.breakdown.baseXp);
  assert.ok(legacy.totalXp <= 50);
});

test('all XP rules are clamped to their shared ranges before calculation', () => {
  const aboveLimits=structuredClone(DEFAULT_XP_RULES);
  const atLimits=structuredClone(DEFAULT_XP_RULES);
  for(const [key,range] of Object.entries(XP_RULE_LIMITS)) {
    if(key==='taskBaseXp') continue;
    if(key==='difficultyBonus') {
      for(const difficulty of Object.keys(range)) {
        aboveLimits.difficultyBonus[difficulty]=range[difficulty].max+100;
        atLimits.difficultyBonus[difficulty]=range[difficulty].max;
      }
    } else {
      aboveLimits[key]=range.max+100;
      atLimits[key]=range.max;
    }
  }
  const input={quest:{id:'all-rules',baseXp:50,difficulty:'hard'},durationMinutes:600,logs:[],now};
  const legacy=calculateXp({...input,preferences:{xpRules:aboveLimits}});
  const maximum=calculateXp({...input,preferences:{xpRules:atLimits}});
  assert.equal(legacy.totalXp,maximum.totalXp);
  assert.deepEqual(legacy.xpRuleSnapshot,maximum.xpRuleSnapshot);
});

test('quest service caps base XP and rejects new due dates before the learner local today', () => {
  const values = new Map();
  const storage = { getItem:(key)=>values.get(key)??null, setItem:(key,value)=>values.set(key,value), removeItem:(key)=>values.delete(key) };
  const repository = new MockRepository(storage, () => now);
  const skillId = repository.load().skills.find((skill)=>!skill.archived).id;
  const makeQuest = (patch={}) => ({ title:'Practice', skillId, difficulty:'easy', estimatedDurationMin:20, baseXp:50, priority:3, dueAt:'2026-12-04', ...patch });
  assert.throws(()=>saveQuest(makeQuest({baseXp:100000}),repository,now),/任務基礎 XP/);
  assert.doesNotThrow(()=>saveQuest(makeQuest(),repository,now));
  assert.throws(()=>saveQuest(makeQuest({title:'Yesterday',dueAt:'2026-12-03'}),repository,now),(error)=>error.code==='TASK_DUE_BEFORE_TODAY'&&/截止日不能早於今天/.test(error.message));
  repository.transact((state)=>state.quests.push({id:'overdue-existing',title:'Old',skillId,difficulty:'easy',estimatedDurationMin:20,baseXp:10,priority:3,dueAt:'2026-12-01',status:'todo'}));
  assert.doesNotThrow(()=>saveQuest(makeQuest({id:'overdue-existing',title:'Renamed',dueAt:'2026-12-01'}),repository,now));
  assert.equal(repository.load().quests.find((quest)=>quest.id==='overdue-existing').title,'Renamed');
});

test('deep practice earns more than dividing the same time into many short distinct tasks', () => {
  const deep = calculateXp({ quest: { id: 'deep', baseXp: 10, difficulty: 'medium' }, durationMinutes: 100, logs: [], preferences: {}, now });
  let logs = [];
  let splitTotal = 0;
  for (let index = 0; index < 10; index += 1) {
    const part = calculateXp({ quest: { id: `short-${index}`, baseXp: 10, difficulty: 'medium' }, durationMinutes: 10, logs, preferences: {}, now });
    splitTotal += part.totalXp;
    logs = [{ questId: `short-${index}`, localDate: part.localDate }, ...logs];
  }
  assert.equal(deep.breakdown.baseXp, 40);
  assert.equal(deep.breakdown.durationBonus, 12);
  assert.equal(splitTotal, 42);
  assert.ok(deep.totalXp > splitTotal);
  assert.equal(calculateXp({ quest: { id: '15-min', baseXp: 10, difficulty: 'hard' }, durationMinutes: 15, preferences: {}, now }).breakdown.baseXp, 6);
  assert.equal(calculateXp({ quest: { id: 'capped', baseXp: 10, difficulty: 'hard' }, durationMinutes: 600, preferences: {}, now }).breakdown.baseXp, 40);
  assert.equal(calculateXp({ quest: { id: 'long', difficulty: 'easy' }, durationMinutes: 180, preferences: {}, now }).breakdown.durationBonus, 16);
});

test('same-day additional activity does not receive another streak or analogy reward', () => {
  const result = calculateXp({ quest: { baseXp: 10, difficulty: 'easy' }, durationMinutes: 30, logs: [{ localDate: '2026-12-04' }], analogy: { verificationRewardGranted: true }, verificationType: 'quiz', preferences: { timezone: 'Asia/Taipei' }, now });
  assert.equal(result.breakdown.streakBonus, 0);
  assert.equal(result.breakdown.analogyBonus, 0);
  assert.equal(result.totalXp, 16);
});

test('task XP accrues per 25-minute block and falls to 50%, then 25%, on same-day repeats', () => {
  const quest = { id: 'quest-a', baseXp: 10, difficulty: 'easy' };
  const otherTaskToday = [{ questId: 'quest-other', localDate: '2026-12-04' }];
  const firstShort = calculateXp({ quest, durationMinutes: 1, logs: otherTaskToday, preferences: {}, now });
  const firstFull = calculateXp({ quest, durationMinutes: 25, logs: otherTaskToday, preferences: {}, now });
  const prior = [{ questId: quest.id, localDate: '2026-12-04' }];
  const second = calculateXp({ quest, durationMinutes: 25, logs: prior, preferences: {}, now });
  const third = calculateXp({ quest, durationMinutes: 25, logs: [...prior, ...prior], preferences: {}, now });
  const fourth = calculateXp({ quest, durationMinutes: 25, logs: [...prior, ...prior, ...prior], preferences: {}, now });
  assert.equal(firstShort.breakdown.baseXp, 0);
  assert.equal(firstFull.totalXp, 12);
  assert.equal(second.totalXp, 7);
  assert.equal(second.breakdown.repeatTaskReduction, -5);
  assert.equal(third.totalXp, 4);
  assert.equal(third.breakdown.repeatTaskReduction, -8);
  assert.equal(fourth.totalXp, 4);
});

test('existing accounts migrate the old default XP cap and gain the new base XP block setting', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const oldState = new MockRepository(storage, () => now).load();
  oldState.profile.xpRules.durationCap = 8;
  delete oldState.profile.xpRules.baseXpBlockMinutes;
  delete oldState.profile.xpRules.sameQuestDailyMultipliers;
  delete oldState.profile.xpRulesVersion;
  oldState.activityLogs[0].undoSnapshot = { keep: true };
  oldState.activityLogs[1].undoSnapshot = { remove: true };
  values.set('analogy-rpg.mock-data.v1', JSON.stringify(oldState));
  const migrated = new MockRepository(storage, () => now).load();
  assert.equal(migrated.profile.xpRules.durationCap, 16);
  assert.equal(migrated.profile.xpRules.baseXpBlockMinutes, 25);
  assert.deepEqual(migrated.profile.xpRules.sameQuestDailyMultipliers, [1, 0.5, 0.25]);
  assert.equal(migrated.profile.xpRulesVersion, 3);
  assert.equal(migrated.profile.xpRules.dailyXpSoftCap, 150);
  assert.deepEqual(migrated.activityLogs[0].undoSnapshot, { keep: true });
  assert.equal(migrated.activityLogs[1].undoSnapshot, undefined);
});

test('repeated one-minute medium sessions stop earning task XP after the repeat reduction', () => {
  const quest = { id: 'quest-medium', baseXp: 10, difficulty: 'medium' };
  const first = calculateXp({ quest, durationMinutes: 1, logs: [], preferences: {}, now });
  const sameDayLogs = [{ questId: quest.id, localDate: '2026-12-04' }];
  const second = calculateXp({ quest, durationMinutes: 1, logs: sameDayLogs, preferences: {}, now });
  const third = calculateXp({ quest, durationMinutes: 1, logs: [...sameDayLogs, ...sameDayLogs], preferences: {}, now });
  assert.equal(first.breakdown.baseXp, 0);
  assert.equal(first.totalXp, 2); // Only the streak bonus applies below 25 minutes.
  assert.equal(second.totalXp, 0);
  assert.equal(third.totalXp, 0);
});

test('daily XP soft cap halves points above the threshold for tasks and direct analogy verification', () => {
  const logs = [{ localDate: '2026-12-04', xpGained: 149 }, { localDate: '2026-12-03', xpGained: 200 }];
  const task = calculateXp({ quest: { id: 'deep', baseXp: 0, difficulty: 'easy' }, durationMinutes: 600, logs, preferences: {}, now });
  assert.equal(task.totalXp, 8);
  assert.equal(task.breakdown.dailySoftCapReduction, -8);
  assert.equal(task.breakdown.dailyXpBefore, 149);

  const directVerification = calculateXp({ quest: { baseXp: 0, difficulty: 'easy' }, durationMinutes: 600, logs: [{ localDate: '2026-12-04', xpGained: 150 }], analogy: { verificationRewardGranted: true }, verificationType: 'explanation', preferences: {}, now });
  assert.equal(directVerification.totalXp, 8);
  assert.equal(directVerification.breakdown.dailySoftCapReduction, -8);
});

test('recommendations prioritize decaying skills and return up to three open tasks', () => {
  const data = {
    profile: { timezone: 'Asia/Taipei', decayDefaults: { decayDays: 14, warningDays: 3, dailyLoss: 4, floor: 20 } },
    skills: [
      { id: 'active', name: '程式設計', lastActiveAt: '2026-12-02T05:00:00Z', decayDays: 14 },
      { id: 'decaying', name: '系統分析', lastActiveAt: '2026-11-20T05:00:00Z', decayDays: 14 },
    ],
    quests: [
      { id: 'routine', skillId: 'active', title: '一般練習', priority: 5, estimatedDurationMin: 15, status: 'todo', updatedAt: '2026-12-03' },
      { id: 'risk', skillId: 'decaying', title: '回溫練習', priority: 1, estimatedDurationMin: 15, status: 'todo', updatedAt: '2026-12-02' },
    ],
  };
  const list = getRecommendations(data, now);
  assert.equal(list[0].id, 'risk');
  assert.match(list[0].reason, /未練習/);
  assert.equal(list.length, 2);
});

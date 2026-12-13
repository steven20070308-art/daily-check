import test from 'node:test';
import assert from 'node:assert/strict';
import { getAchievementCatalog, getEquippedAchievement, getNextPlayerAchievement, getPlayerAchievement, getUnlockedAchievements, migrateAchievementUnlocks } from '../src/domain/achievements.js';
import { MockRepository, MOCK_DATA_KEY } from '../src/data/mockRepository.js';
import { updateProfile } from '../src/services/profileService.js';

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

test('achievement eligibility and progress use the standard level scale regardless of personal XP step', () => {
  const data = {
    profile:{timezone:'Asia/Taipei',xpRules:{levelStepXp:1},achievementUnlockIds:[]},
    skills:[{id:'skill-one',name:'JavaScript',totalXp:50}],analogies:[],quests:[],activityLogs:[],bossBattles:[],
  };
  const catalog = getAchievementCatalog(data,new Date('2026-12-13T12:00:00.000Z'));
  assert.equal(catalog.measures.playerLevel,1);
  assert.equal(catalog.measures.maxSkillLevel,1);
  assert.equal(catalog.level.find((item)=>item.id==='player-level-5').unlocked,false);
  assert.equal(catalog.level.find((item)=>item.id==='player-level-10').unlocked,false);
  assert.equal(catalog.level.find((item)=>item.id==='player-level-5').progress,10);
  assert.equal(catalog.specialty.find((item)=>item.id==='skill_level_10').unlocked,false);
  assert.equal(catalog.specialty.length+catalog.level.length,61);
});

test('standard level achievements and knowledge god stay earned with a larger personal XP step', () => {
  const data = {
    profile:{timezone:'Asia/Taipei',xpRules:{levelStepXp:1000},achievementUnlockIds:[]},
    skills:[{id:'skill-one',name:'JavaScript',totalXp:495000}],
    analogies:Array.from({length:300},(_,index)=>({id:`verified-${index}`,status:'verified'})),
    quests:[],activityLogs:[],bossBattles:[],
  };
  const catalog = getAchievementCatalog(data,new Date('2026-12-13T12:00:00.000Z'));
  assert.equal(catalog.measures.playerLevel,100);
  assert.equal(catalog.level.find((item)=>item.id==='player-level-10').unlocked,true);
  assert.equal(catalog.specialty.find((item)=>item.id==='skill_level_10').unlocked,true);
  assert.equal(catalog.specialty.find((item)=>item.id==='knowledge_god').unlocked,true);
});

test('previously unlocked level achievements remain permanent after switching to standard calculations', () => {
  const data={
    profile:{timezone:'Asia/Taipei',xpRules:{levelStepXp:1},achievementUnlockIds:['player-level-10','skill_level_10']},
    skills:[{id:'skill-one',name:'JavaScript',totalXp:0}],analogies:[],quests:[],activityLogs:[],bossBattles:[],
  };
  const catalog=getAchievementCatalog(data,new Date('2026-12-13T12:00:00.000Z'));
  assert.equal(catalog.level.find((item)=>item.id==='player-level-10').unlocked,true);
  assert.equal(catalog.specialty.find((item)=>item.id==='skill_level_10').unlocked,true);
});

test('changing the display XP step does not persist new level achievement unlocks', () => {
  const values=new Map();
  const storage={getItem:(key)=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:(key)=>values.delete(key)};
  const repository=new MockRepository(storage,()=>new Date('2026-12-13T12:00:00.000Z'));
  repository.transact(()=>{});
  const before=repository.load();
  const beforeLevelIds=new Set(before.profile.achievementUnlockIds.filter((id)=>id.startsWith('player-level-')));
  updateProfile({xpRules:{...before.profile.xpRules,levelStepXp:10}},repository);
  const after=repository.load();
  assert.deepEqual(after.profile.achievementUnlockIds.filter((id)=>id.startsWith('player-level-')&&!beforeLevelIds.has(id)),[]);
  assert.equal(getAchievementCatalog(after).level.length,16);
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

test('RPG protagonist achievement tracks defeated exam bosses and preserves the 61 achievement count', () => {
  const data = {
    profile:{timezone:'Asia/Taipei',xpRules:{levelStepXp:100},achievementUnlockIds:[]},
    skills:[],analogies:[],quests:[],activityLogs:[],
    bossBattles:Array.from({length:19},(_,index)=>({id:`boss-${index}`,name:`Exam ${index}`,status:'defeated',cardIds:[],hits:{},deadline:'2026-12-20'})),
  };
  let catalog=getAchievementCatalog(data,new Date('2026-12-13T12:00:00.000Z'));
  let bossAchievement=catalog.specialty.find((item)=>item.id==='boss_defeated_20');
  assert.equal(bossAchievement.current,19);
  assert.equal(bossAchievement.target,20);
  assert.equal(bossAchievement.unlocked,false);
  data.bossBattles.push({id:'boss-20',name:'Exam 20',status:'defeated',cardIds:[],hits:{},deadline:'2026-12-20'});
  catalog=getAchievementCatalog(data,new Date('2026-12-13T12:00:00.000Z'));
  bossAchievement=catalog.specialty.find((item)=>item.id==='boss_defeated_20');
  assert.equal(bossAchievement.unlocked,true);
  assert.equal(catalog.specialty.length+catalog.level.length,61);
  assert.equal(catalog.specialty.find((item)=>item.id==='all_achievements').target,60);
});

test('legacy RPG protagonist unlock and equipped title migrate to the new Boss achievement', () => {
  const values=new Map();
  const storage={getItem:(key)=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:(key)=>values.delete(key)};
  const seedRepository=new MockRepository(storage,()=>new Date('2026-12-13T12:00:00.000Z'));
  const state=seedRepository.load();
  state.profile.achievementRulesVersion=1;
  state.profile.achievementUnlockIds=['level_100'];
  state.profile.equippedAchievementId='level_100';
  storage.setItem(MOCK_DATA_KEY,JSON.stringify(state));
  const migrated=new MockRepository(storage,()=>new Date('2026-12-13T12:00:00.000Z')).load();
  assert.equal(migrated.profile.equippedAchievementId,'boss_defeated_20');
  assert.ok(migrated.profile.achievementUnlockIds.includes('boss_defeated_20'));
  assert.equal(getEquippedAchievement(migrated).title,'RPG 主角');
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

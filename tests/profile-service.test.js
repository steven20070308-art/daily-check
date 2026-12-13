import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository, MOCK_DATA_KEY } from '../src/data/mockRepository.js';
import { deleteDemoAccount, exportUserData, importSnapshotKey, prepareUserDataImport, resetDemoData, updateProfile, validateDecayDefaults } from '../src/services/profileService.js';
import { MAX_ACTIVITY_MINUTES } from '../src/domain/xpEngine.js';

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

test('decay warning must be nonnegative and less than the decay threshold on update and import', () => {
  const repository = new MockRepository(new MemoryStorage());
  assert.throws(() => validateDecayDefaults({ warningDays:20, decayDays:14 }), /警告天數必須小於衰減天數（目前衰減天數為 14 天）/);
  assert.throws(() => updateProfile({ decayDefaults:{ warningDays:14, decayDays:14 } }, repository), /警告天數必須小於衰減天數/);
  assert.equal(updateProfile({ decayDefaults:{ warningDays:3, decayDays:14 } }, repository).profile.decayDefaults.warningDays, 3);

  const state = repository.load();
  state.profile.decayDefaults = { ...state.profile.decayDefaults, warningDays:20, decayDays:14 };
  assert.throws(() => prepareUserDataImport(exportUserData(state), repository.load()), /備份中的技能衰減設定無效（警告天數必須小於衰減天數），未匯入任何資料/);
});

function validBackupData() {
  const repo = new MockRepository(new MemoryStorage());
  const data = repo.load();
  data.quizSets = [{
    id:'quiz-import',title:'Chapter',sourceLecture:'Chapter',sourceType:'cards',sourceFileId:'',sourceCardIds:[],
    createdAt:'2026-12-13T00:00:00.000Z',updatedAt:'2026-12-13T00:00:00.000Z',
    settings:{questionCount:5,questionTypes:['single'],difficulty:'standard',selectedItemIds:['Queue']},
    questions:[{id:'q1',type:'single',question:'Question?',options:['A','B','C','D'],answer:0,explanation:'Reason.',concept:'Queue',evidence:'FIFO',difficulty:'standard'}],
    attempts:[{id:'a1',startedAt:'2026-12-13T00:00:00.000Z',finishedAt:'2026-12-13T00:01:00.000Z',answers:[{questionId:'q1',response:'0',score:1,feedback:'',selfAssessed:false}],score:100,xpGained:10}],
  }];
  return data;
}

test('backup import rejects negative, non-finite, and string XP or duration values atomically', () => {
  const cases = [
    ['skill XP', (data,value)=>{data.skills[0].totalXp=value;}, /技能 XP/],
    ['activity XP', (data,value)=>{data.activityLogs[0].xpGained=value;}, /練習紀錄 XP/],
    ['activity duration', (data,value)=>{data.activityLogs[0].durationMin=value;}, /練習紀錄時間/],
    ['quiz XP', (data,value)=>{data.quizSets[0].attempts[0].xpGained=value;}, /講義測驗 XP/],
    ['Boss profile XP', (data,value)=>{data.profile.bossBonusXp=value;}, /Boss XP/],
    ['quiz profile XP', (data,value)=>{data.profile.quizBonusXp=value;}, /講義測驗 XP/],
    ['Boss reward XP', (data,value)=>{data.bossBattles[0].rewardXp=value;}, /Boss 獎勵 XP/],
  ];
  for (const [label, mutate, error] of cases) {
    for (const value of [-1, Number.NaN, 'not-a-number']) {
      const data = structuredClone(validBackupData());
      mutate(data,value);
      assert.throws(() => prepareUserDataImport(exportUserData(data), data), error, `${label} should reject ${String(value)}`);
    }
  }
  const tooLong = structuredClone(validBackupData());
  tooLong.activityLogs[0].durationMin = MAX_ACTIVITY_MINUTES + 1;
  assert.throws(() => prepareUserDataImport(exportUserData(tooLong), tooLong), /練習紀錄時間/);
});

test('valid numeric backup imports, and demo cleanup removes only the demo snapshot', () => {
  const storage = new MemoryStorage();
  const repo = new MockRepository(storage);
  const data = validBackupData();
  assert.doesNotThrow(() => prepareUserDataImport(exportUserData(data), repo.load()));

  const demoSnapshot = importSnapshotKey(MOCK_DATA_KEY);
  const userSnapshot = importSnapshotKey(`${MOCK_DATA_KEY}.user.user-123`);
  storage.setItem(demoSnapshot,'demo');
  storage.setItem(userSnapshot,'user');
  resetDemoData(storage,repo);
  assert.equal(storage.getItem(demoSnapshot),null);
  assert.equal(storage.getItem(userSnapshot),'user');
  storage.setItem(demoSnapshot,'demo');
  deleteDemoAccount(storage,repo);
  assert.equal(storage.getItem(demoSnapshot),null);
  assert.equal(storage.getItem(userSnapshot),'user');
});

test('legacy RPG protagonist achievement becomes the boss achievement in imported backups', () => {
  const data = validBackupData();
  data.profile.equippedAchievementId='level_100';
  data.profile.achievementUnlockIds=['level_100'];
  const imported=prepareUserDataImport(exportUserData(data),data);
  assert.equal(imported.profile.equippedAchievementId,'boss_defeated_20');
  assert.deepEqual(imported.profile.achievementUnlockIds,['boss_defeated_20']);
});

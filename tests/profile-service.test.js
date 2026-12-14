import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository, MOCK_DATA_KEY } from '../src/data/mockRepository.js';
import { deleteDemoAccount, exportUserData, formatXpImportAdjustmentPreview, getXpImportAdjustments, importSnapshotKey, importUserData, prepareUserDataImport, resetDemoData, updateProfile, validateDecayDefaults } from '../src/services/profileService.js';
import { clampXpRules, MAX_ACTIVITY_MINUTES, XP_RULE_LIMITS } from '../src/domain/xpEngine.js';
import { parseDirectionSuggestion, parseLearnerProfile } from '../src/domain/directionSuggestion.js';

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

test('settings can save a timezone change while repairing a legacy out-of-range XP cap', () => {
  const repository=new MockRepository(new MemoryStorage());
  repository.transact((state)=>{ state.profile.xpRules.dailyXpSoftCap=2000; });
  const displayedXpRules=clampXpRules(repository.load().profile.xpRules);
  assert.equal(displayedXpRules.dailyXpSoftCap,1000);
  const state=updateProfile({timezone:'UTC',xpRules:displayedXpRules},repository);
  assert.equal(state.profile.timezone,'UTC');
  assert.equal(state.profile.xpRules.dailyXpSoftCap,1000);
});

test('updateProfile rejects every XP rule below and above its shared limit', () => {
  const repository = new MockRepository(new MemoryStorage());
  for (const [key, range] of Object.entries(XP_RULE_LIMITS)) {
    if (key === 'taskBaseXp') continue;
    if (key === 'difficultyBonus') {
      for (const [difficulty, bounds] of Object.entries(range)) {
        for (const value of [bounds.min - 1, bounds.max + 1]) {
          assert.throws(()=>updateProfile({xpRules:{difficultyBonus:{[difficulty]:value}}},repository),/必須介於/,
            `${difficulty} difficulty should reject ${value}`);
        }
      }
      continue;
    }
    for (const value of [range.min - 1, range.max + 1]) {
      assert.throws(()=>updateProfile({xpRules:{[key]:value}},repository),/必須介於/,
        `${key} should reject ${value}`);
    }
  }
});

test('backup import clamps out-of-range XP settings and task base XP and previews the adjustments', () => {
  const repository = new MockRepository(new MemoryStorage());
  const backup = validBackupData();
  backup.profile.xpRules.dailyXpSoftCap = 2000;
  backup.quests[0].title = 'Review graph traversal';
  backup.quests[0].baseXp = 100000;
  const contents = exportUserData(backup);
  const adjustments = getXpImportAdjustments(contents);
  assert.equal(adjustments.length,2);
  const preview = formatXpImportAdjustmentPreview(adjustments);
  assert.match(preview,/每日 XP 軟上限：2000 → 1000/);
  assert.match(preview,/任務「Review graph traversal」基礎 XP：100000 → 50/);
  const imported = prepareUserDataImport(contents,repository.load());
  assert.equal(imported.profile.xpRules.dailyXpSoftCap,1000);
  assert.equal(imported.quests[0].baseXp,50);
  importUserData(contents,repository.load(),repository);
  assert.equal(repository.load().profile.xpRules.dailyXpSoftCap,1000);
  assert.equal(repository.load().quests[0].baseXp,50);
  assert.match(formatXpImportAdjustmentPreview(adjustments,'en'),/Daily XP soft cap: 2000 → 1000/);
  assert.match(formatXpImportAdjustmentPreview(adjustments,'en'),/Task “Review graph traversal” base XP: 100000 → 50/);
});

test('backup import still rejects invalid or negative XP settings and task XP', () => {
  for (const [value, error] of [['abc',/設定或資料項目不完整|XP 規則數值無效/],[-5,/XP 規則數值無效/],[null,/設定或資料項目不完整|XP 規則數值無效/]]) {
    const data=validBackupData();
    data.profile.xpRules.dailyXpSoftCap=value;
    assert.throws(()=>prepareUserDataImport(exportUserData(data),data),error);
  }
  for (const value of ['abc','50',-5,null]) {
    const data=validBackupData();
    data.quests[0].baseXp=value;
    assert.throws(()=>prepareUserDataImport(exportUserData(data),data),/任務基礎 XP/);
  }
});

test('import adjustment previews show at most five values and summarize the remainder', () => {
  const backup=validBackupData();
  const ruleKeys=['baseXp','baseXpBlockMinutes','baseXpBlockCap','durationStepMinutes','durationStepXp','durationCap','dailyXpSoftCap'];
  ruleKeys.forEach((key,index)=>{ backup.profile.xpRules[key]=10000+index; });
  const adjustments=getXpImportAdjustments(exportUserData(backup));
  const preview=formatXpImportAdjustmentPreview(adjustments);
  assert.equal(adjustments.length,7);
  assert.match(preview,/等 2 項/);
  assert.doesNotMatch(preview,/每日 XP 軟上限：10006/);
});

test('decay warning must be nonnegative and less than the decay threshold on update and import', () => {
  const repository = new MockRepository(new MemoryStorage());
  assert.throws(() => validateDecayDefaults({ warningDays:20, decayDays:14 }), /警告天數必須小於衰減天數（目前衰減天數為 14 天）/);
  assert.throws(() => updateProfile({ decayDefaults:{ warningDays:14, decayDays:14 } }, repository), /警告天數必須小於衰減天數/);
  assert.equal(updateProfile({ decayDefaults:{ warningDays:3, decayDays:14 } }, repository).profile.decayDefaults.warningDays, 3);

  const state = repository.load();
  state.profile.decayDefaults = { ...state.profile.decayDefaults, warningDays:20, decayDays:14 };
  assert.throws(() => prepareUserDataImport(exportUserData(state), repository.load()), /備份中的技能衰減設定無效（警告天數必須小於所有技能的衰減天數），未匯入任何資料/);
});

test('global warning days must stay below every active skill decay threshold', () => {
  const repository = new MockRepository(new MemoryStorage());
  repository.transact((state) => {
    const skill = state.skills.find((item) => item.id === 'skill-js');
    skill.name = 'JavaScript';
    skill.decayDays = 5;
  });
  for (const warningDays of [5, 6]) {
    assert.throws(() => updateProfile({ decayDefaults:{ warningDays, decayDays:14 } }, repository), (error) => {
      assert.match(error.message, /警告天數必須小於所有技能的衰減天數/);
      assert.match(error.message, /「JavaScript」目前為 5 天/);
      return true;
    });
  }
  assert.equal(updateProfile({ decayDefaults:{ warningDays:4, decayDays:14 } }, repository).profile.decayDefaults.warningDays, 4);
});

test('archived skills do not block the global warning period', () => {
  const repository = new MockRepository(new MemoryStorage());
  repository.transact((state) => {
    const skill = state.skills.find((item) => item.id === 'skill-js');
    skill.decayDays = 2;
    skill.archived = true;
  });
  assert.equal(updateProfile({ decayDefaults:{ warningDays:3, decayDays:14 } }, repository).profile.decayDefaults.warningDays, 3);
});

test('global decay conflicts report at most three active skills and count the rest', () => {
  const skills=Array.from({length:5},(_,index)=>({name:`Skill ${index+1}`,decayDays:4}));
  assert.throws(()=>validateDecayDefaults({warningDays:5,decayDays:14},skills),(error)=>{
    assert.match(error.message,/「Skill 1」目前為 4 天/);
    assert.match(error.message,/「Skill 3」目前為 4 天/);
    assert.match(error.message,/等 2 項/);
    assert.doesNotMatch(error.message,/Skill 4|Skill 5/);
    return true;
  });
});

test('learning direction questionnaire and suggestion save, export, import and clear',()=>{
  const storage=new MemoryStorage();
  const repo=new MockRepository(storage);
  const learnerProfile={updatedAt:'2026-12-14T00:00:00.000Z',fields:{interests:{value:[' 畫畫 ','日文'],includeInAi:true},ageRange:{value:'18-22',includeInAi:false}}};
  const directionSuggestion={createdAt:'2026-12-14T00:00:00.000Z',usedFields:[{key:'interests',label:'興趣'}],content:{summary:'興趣適合作為起點。',areas:[{name:'藝術',reason:'從興趣開始',skills:[{name:'繪畫',description:'學配色',reason:'符合興趣',tasks:[{title:'畫一張色彩卡',description:'觀察配色',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:['睡前看一張色彩卡']}};
  updateProfile({learnerProfile,directionSuggestion},repo);
  assert.equal(typeof repo.load().profile.learnerProfile.fieldsJson,'string');
  assert.equal(typeof repo.load().profile.directionSuggestion.contentJson,'string');
  const reloaded=new MockRepository(storage).load();
  assert.deepEqual(parseLearnerProfile(reloaded.profile.learnerProfile).fields.interests.value,['畫畫','日文']);
  assert.equal(parseDirectionSuggestion(reloaded.profile.directionSuggestion).content.areas[0].skills[0].tasks[0].title,'畫一張色彩卡');
  const backup=exportUserData(reloaded);
  const imported=prepareUserDataImport(backup,reloaded);
  assert.deepEqual(imported.profile.learnerProfile,reloaded.profile.learnerProfile);
  assert.deepEqual(imported.profile.directionSuggestion,reloaded.profile.directionSuggestion);
  updateProfile({learnerProfile:null,directionSuggestion:null},repo);
  assert.equal(repo.load().profile.learnerProfile,null);
  assert.equal(repo.load().profile.directionSuggestion,null);
});

test('legacy direction objects in local storage migrate to compact profile strings',()=>{
  const storage=new MemoryStorage();
  const repo=new MockRepository(storage,()=>new Date('2026-12-14T00:00:00.000Z'));
  const state=repo.load();
  state.profile.learnerProfile={updatedAt:'2026-12-14T00:00:00.000Z',fields:{interests:{value:['畫畫'],includeInAi:true}}};
  state.profile.directionSuggestion={createdAt:'2026-12-14T00:00:00.000Z',usedFields:[{key:'interests',label:'direction-finder-interests'}],content:{summary:'Start',areas:[{name:'Art',reason:'Interest',skills:[{name:'Drawing',description:'Practice',reason:'Start small',tasks:[{title:'Draw',description:'One picture',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:[]}};
  repo.save(state);
  const legacy=JSON.parse(storage.getItem(MOCK_DATA_KEY));
  legacy.profile.learnerProfile={updatedAt:'2026-12-14T00:00:00.000Z',fields:{interests:{value:['畫畫'],includeInAi:true}}};
  legacy.profile.directionSuggestion={createdAt:'2026-12-14T00:00:00.000Z',usedFields:[{key:'interests',label:'direction-finder-interests'}],content:{summary:'Start',areas:[{name:'Art',reason:'Interest',skills:[{name:'Drawing',description:'Practice',reason:'Start small',tasks:[{title:'Draw',description:'One picture',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:[]}};
  storage.setItem(MOCK_DATA_KEY,JSON.stringify(legacy));
  const migrated=new MockRepository(storage,()=>new Date('2026-12-14T00:00:00.000Z')).load();
  assert.equal(typeof migrated.profile.learnerProfile.fieldsJson,'string');
  assert.equal(typeof migrated.profile.directionSuggestion.contentJson,'string');
  assert.match(storage.getItem(MOCK_DATA_KEY),/contentJson/);
});

test('learning direction profile validation rejects wrong types and unsupported choices',()=>{
  const repo=new MockRepository(new MemoryStorage());
  assert.throws(()=>updateProfile({learnerProfile:{fields:{interests:{value:'painting',includeInAi:true}}}},repo),/答案格式不正確/);
  assert.throws(()=>updateProfile({learnerProfile:{fields:{ageRange:{value:'exact-age',includeInAi:true}}}},repo),/選項不正確/);
  const backup=validBackupData();
  backup.profile.learnerProfile={fields:{education:{value:{html:'bad'},includeInAi:true}},updatedAt:'2026-12-14T00:00:00.000Z'};
  assert.throws(()=>prepareUserDataImport(exportUserData(backup),backup),/答案格式不正確/);
});

test('backup import rejects a warning period that conflicts with an active skill threshold', () => {
  const data = validBackupData();
  data.profile.decayDefaults = { ...data.profile.decayDefaults, warningDays:6, decayDays:14 };
  const skill = data.skills.find((item) => !item.archived);
  skill.name = 'JavaScript';
  skill.decayDays = 5;
  assert.throws(() => prepareUserDataImport(exportUserData(data), data), /備份中的技能衰減設定無效（警告天數必須小於所有技能的衰減天數），未匯入任何資料/);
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

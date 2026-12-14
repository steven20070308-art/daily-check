import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dateKey, getGreeting } from '../src/domain/date.js';
import { MockRepository, MOCK_DATA_KEY } from '../src/data/mockRepository.js';
import { getAchievementCatalog } from '../src/domain/achievements.js';
import { archiveAnalogy, restoreAnalogy, saveAnalogy, parseAnalogyMapping } from '../src/services/analogyService.js';
import { nextWeeklyDueDate } from '../src/services/questService.js';
import { buildStats, buildWeeklyReview } from '../src/services/statsService.js';
import { reminderIsDue } from '../src/services/reminderService.js';
import { completeAnalogyReview, getAnalogyReviewStats, REVIEW_INTERVALS } from '../src/services/reviewService.js';
import { isLocalStateNewer } from '../src/services/firestoreSyncService.js';
import { buildAnswerGradingBasis } from '../src/services/firebaseAiService.js';
import { exportUserData, importUserData, prepareUserDataImport, readImportSnapshotInfo, restoreImportSnapshot, saveImportSnapshot } from '../src/services/profileService.js';
import { renderApp, renderModal } from '../src/ui/view.js';
import { analogyVerificationEntryAction } from '../src/domain/lectureQuiz.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const now = new Date('2026-12-04T12:15:00.000Z');

test('achievement migration removes stale tightened-rule unlocks once and earned titles survive later archiving', () => {
  const storage = new MemoryStorage();
  const seedRepository = new MockRepository(storage, () => now);
  const legacy = seedRepository.load();
  legacy.profile.achievementRulesVersion = 0;
  legacy.profile.achievementUnlockIds = ['skills_5', 'analogy_created_10'];
  legacy.profile.equippedAchievementId = 'skills_5';
  legacy.skills.find((skill) => skill.id === 'skill-strength').archived = true;
  storage.setItem(MOCK_DATA_KEY, JSON.stringify(legacy));

  const repository = new MockRepository(storage, () => now);
  const migrated = repository.load();
  assert.equal(MOCK_DATA_KEY, 'analogy-rpg.mock-data.v1');
  assert.equal(migrated.profile.achievementRulesVersion, 2);
  assert.equal(migrated.profile.achievementUnlockIds.includes('skills_5'), false);
  assert.equal(migrated.profile.achievementUnlockIds.includes('analogy_created_10'), false);
  assert.equal(migrated.profile.equippedAchievementId, '');

  const validStorage = new MemoryStorage();
  const validSeed = new MockRepository(validStorage, () => now).load();
  validSeed.profile.achievementRulesVersion = 0;
  validSeed.profile.achievementUnlockIds = ['skills_5'];
  validSeed.profile.equippedAchievementId = 'skills_5';
  validStorage.setItem(MOCK_DATA_KEY, JSON.stringify(validSeed));
  const validRepository = new MockRepository(validStorage, () => now);
  assert.equal(validRepository.load().profile.achievementUnlockIds.includes('skills_5'), true);
  validRepository.transact((state) => { state.skills.find((skill) => skill.id === 'skill-strength').archived = true; });
  const afterArchive = validRepository.load();
  assert.equal(getAchievementCatalog(afterArchive, now).specialty.find((item) => item.id === 'skills_5').unlocked, true);
  assert.equal(afterArchive.profile.equippedAchievementId, 'skills_5');

  const importStorage = new MemoryStorage();
  const importRepository = new MockRepository(importStorage, () => now);
  const oldBackup = importRepository.load();
  oldBackup.profile.achievementRulesVersion = 0;
  oldBackup.profile.achievementUnlockIds = ['skills_5'];
  oldBackup.skills.find((skill) => skill.id === 'skill-strength').archived = true;
  importUserData(exportUserData(oldBackup), importRepository.load(), importRepository);
  assert.equal(importRepository.load().profile.achievementUnlockIds.includes('skills_5'), false);
});

test('a newly earned achievement and equipped title remain after its qualifying skill is archived', () => {
  const repository = new MockRepository(new MemoryStorage(), () => now);
  const initial = repository.load();
  initial.profile.achievementRulesVersion = 1;
  initial.profile.achievementUnlockIds = [];
  initial.profile.equippedAchievementId = 'skills_5';
  const unlocked = repository.save(initial);
  assert.equal(unlocked.profile.achievementUnlockIds.includes('skills_5'), true);
  assert.equal(getAchievementCatalog(unlocked, now).specialty.find((item) => item.id === 'skills_5').unlocked, true);

  repository.transact((state) => { state.skills.find((skill) => skill.id === 'skill-strength').archived = true; });
  const afterArchive = repository.load();
  assert.equal(afterArchive.profile.achievementUnlockIds.includes('skills_5'), true);
  assert.equal(afterArchive.profile.equippedAchievementId, 'skills_5');
  assert.equal(getAchievementCatalog(afterArchive, now).specialty.find((item) => item.id === 'skills_5').unlocked, true);
});

test('demo JSON import preserves seed skills, XP, and logs in Google data while keeping the current identity', () => {
  const storage = new MemoryStorage();
  const repository = new MockRepository(storage, () => now);
  repository.setNamespace('demo');
  const demoBackup = repository.load();
  const contents = exportUserData(demoBackup);

  repository.setNamespace('google-learner');
  repository.transact((state) => {
    state.profile.uid = 'uid-current';
    state.profile.displayName = 'Current Learner';
    state.profile.email = 'current@example.com';
  });
  const current = repository.load();
  const restored = importUserData(contents, current, repository);
  assert.equal(restored.profile.uid, 'uid-current');
  assert.equal(restored.profile.displayName, 'Current Learner');
  assert.equal(restored.profile.email, 'current@example.com');
  assert.equal(restored.skills.length, 5);
  assert.equal(restored.skills.reduce((sum, skill) => sum + skill.totalXp, 0), 1060);
  assert.equal(restored.activityLogs.length, 4);
  assert.equal(restored.userSeedCleanupVersion, 2);

  const reloadedGoogleRepo = new MockRepository(storage, () => now);
  reloadedGoogleRepo.setNamespace('google-learner');
  const reloaded = reloadedGoogleRepo.load();
  assert.equal(reloaded.skills.length, 5);
  assert.equal(reloaded.skills.reduce((sum, skill) => sum + skill.totalXp, 0), 1060);
  assert.equal(reloaded.activityLogs.length, 4);

  assert.throws(() => prepareUserDataImport('{bad json', current), /JSON 檔案格式/);
  assert.throws(() => prepareUserDataImport(JSON.stringify({ formatVersion: 99, data: demoBackup }), current), /支援/);
  assert.throws(() => prepareUserDataImport(JSON.stringify({ formatVersion: 1, data: { profile: {} } }), current), /資料結構不完整/);
  assert.equal(reloadedGoogleRepo.load().skills.length, 5, 'invalid imports do not alter saved data');
});

test('importing an older backup preserves the account one-time Boss repair marker', () => {
  const current = new MockRepository(new MemoryStorage(), () => now).load();
  current.profile.bossBattleRepairVersion = 1;
  const oldBackup = structuredClone(current);
  delete oldBackup.profile.bossBattleRepairVersion;

  const prepared = prepareUserDataImport(exportUserData(oldBackup), current);
  assert.equal(prepared.profile.bossBattleRepairVersion, 1);

  const freshAccount = { ...current, profile: { ...current.profile, bossBattleRepairVersion: 0 } };
  const newerBackup = structuredClone(oldBackup);
  newerBackup.profile.bossBattleRepairVersion = 1;
  assert.equal(prepareUserDataImport(exportUserData(newerBackup), freshAccount).profile.bossBattleRepairVersion, 1);

  const malformedBackup = structuredClone(oldBackup);
  malformedBackup.profile.bossBattleRepairVersion = 2;
  assert.throws(() => prepareUserDataImport(exportUserData(malformedBackup), current), /Boss 修復版本/);
});

test('quiz sets export and import with questions and attempts, while original lecture content stays local', () => {
  const repository=new MockRepository(new MemoryStorage(),()=>now);
  const state=repository.load();
  const quiz={
    id:'quiz-local-source',title:'資料結構第一章',sourceLecture:'第一章講義',sourceType:'file',sourceFileId:'lecture-file-1',sourceCardIds:[],
    createdAt:now.toISOString(),updatedAt:now.toISOString(),
    settings:{questionCount:5,questionTypes:['single','short'],difficulty:'standard',selectedItemIds:['Queue']},
    questions:[{id:'q1',type:'single',question:'Queue 的順序？',options:['FIFO','LIFO','隨機','不固定'],answer:0,explanation:'先進先出。',concept:'Queue',evidence:'先進先出',difficulty:'standard'}],
    attempts:[{id:'attempt-1',startedAt:now.toISOString(),finishedAt:now.toISOString(),answers:[{questionId:'q1',response:'0',score:1,feedback:'正確',selfAssessed:false}],score:100,xpGained:20}],
  };
  state.quizSets=[quiz];
  const backup=exportUserData(state);
  assert.doesNotMatch(backup,/這是本機講義原文秘密內容/);
  const restored=prepareUserDataImport(backup,state);
  assert.deepEqual(restored.quizSets,[quiz]);
  const malformed=structuredClone(state);
  malformed.quizSets[0].questions[0].evidence='';
  assert.throws(()=>prepareUserDataImport(exportUserData(malformed),state),/講義測驗資料格式/);
});

test('successfully restoring an import snapshot clears the old snapshot', () => {
  const storage = new MemoryStorage();
  const repository = new MockRepository(storage, () => now);
  const snapshot = repository.load();
  snapshot.profile.weeklyReviewGoal = 3;
  saveImportSnapshot(repository.storageKey, snapshot, storage);

  repository.transact((state) => { state.profile.weeklyReviewGoal = 8; });
  assert.ok(readImportSnapshotInfo(repository.storageKey, storage));

  const restored = restoreImportSnapshot(repository.storageKey, repository, storage);
  assert.equal(restored.profile.weeklyReviewGoal, 3);
  assert.equal(readImportSnapshotInfo(repository.storageKey, storage), null);
});

test('confirming edits to an already verified analogy preserves its status and count', () => {
  const repository = new MockRepository(new MemoryStorage(), () => now);
  const verified = repository.load().analogies.find((item) => item.status === 'verified');
  verified.verifiedCount = 7;
  repository.save(repository.load());
  saveAnalogy({ ...verified, concept: 'Updated concept', status: 'organized' }, { confirm: true, dataRepository: repository });
  const saved = repository.load().analogies.find((item) => item.id === verified.id);
  assert.equal(saved.status, 'verified');
  assert.equal(saved.verifiedCount, 7);
});

test('confirming a draft from the quiz flow promotes it to organized for the next verification step', () => {
  const repository=new MockRepository(new MemoryStorage(),()=>now);
  const seed=repository.load().analogies.find((item)=>item.status==='verified');
  saveAnalogy({...seed,id:'quiz-draft',status:'draft',verifiedCount:0},{dataRepository:repository});
  assert.equal(analogyVerificationEntryAction(repository.load().analogies.find((item)=>item.id==='quiz-draft')),'edit-draft');
  const draft=repository.load().analogies.find((item)=>item.id==='quiz-draft');
  saveAnalogy({...draft,summary:'Reviewed definition'},{confirm:true,dataRepository:repository});
  const saved=repository.load().analogies.find((item)=>item.id==='quiz-draft');
  assert.equal(saved.status,'organized');
  assert.equal(analogyVerificationEntryAction(saved),'verify');
});

test('editing a lecture-generated analogy retains its lecture group metadata', () => {
  const repo=new MockRepository(new MemoryStorage(),()=>now);
  const card=repo.load().analogies[0];
  repo.transact((state)=>{state.analogies.find((item)=>item.id===card.id).sourceLecture='Chapter 2.pdf';});
  saveAnalogy({id:card.id,concept:card.concept,summary:card.summary,sourceContext:card.sourceContext,analogyText:card.analogyText,mapping:card.mapping,limitations:card.limitations,skillIds:card.skillIds},{dataRepository:repo});
  assert.equal(repo.load().analogies.find((item)=>item.id===card.id).sourceLecture,'Chapter 2.pdf');
});

test('mapping input accepts both arrow and colon variants', () => {
  assert.deepEqual(parseAnalogyMapping('概念 → 球員：對應功能\n資料 -> 排隊客人: 依加入順序處理'), [
    { conceptElement: '概念', familiarElement: '球員', relationship: '對應功能' },
    { conceptElement: '資料', familiarElement: '排隊客人', relationship: '依加入順序處理' },
  ]);
});

test('weekly quest deadline advances from its original schedule and catches up past dates', () => {
  assert.equal(nextWeeklyDueDate('2026-12-01', '2026-12-04'), '2026-12-08');
  assert.equal(nextWeeklyDueDate('2026-11-01', '2026-12-04'), '2026-12-06');
  assert.equal(nextWeeklyDueDate('', '2026-12-04'), '2026-12-11');
});

test('greetings and reminders follow the configured timezone and saved dismissal date', () => {
  assert.equal(getGreeting(now, 'Asia/Taipei'), '晚安');
  assert.equal(getGreeting(new Date('2026-12-04T13:15:00.000Z'), 'America/Los_Angeles'), '早安');
  const data = {
    profile: { timezone: 'Asia/Taipei', reminderEnabled: true, reminderTime: '20:00' },
    activityLogs: [],
  };
  assert.equal(reminderIsDue(data, now), true);
  assert.equal(reminderIsDue(data, now, dateKey(now, data.profile.timezone)), false);
  assert.equal(reminderIsDue({ ...data, activityLogs: [{ localDate: '2026-12-04' }] }, now), false);
  assert.equal(reminderIsDue({ profile: { ...data.profile, reminderEnabled: false }, activityLogs: [] }, now), false);
});

test('verified-this-week counts first verification, not later edits', () => {
  const data = {
    profile: { timezone: 'Asia/Taipei', xpRules: { levelStepXp: 100 }, decayDefaults: {} },
    skills: [],
    analogies: [
      { id: 'explicit', status: 'verified', firstVerifiedAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-04T11:00:00.000Z' },
      { id: 'inferred', status: 'verified', updatedAt: '2026-12-04T11:00:00.000Z' },
      { id: 'old', status: 'verified', firstVerifiedAt: '2026-11-29T12:00:00.000Z', updatedAt: '2026-12-04T11:00:00.000Z' },
    ],
    activityLogs: [
      { id: 'later', analogyId: 'inferred', verificationType: 'explanation', createdAt: '2026-12-03T10:00:00.000Z' },
      { id: 'first', analogyId: 'inferred', verificationType: 'explanation', createdAt: '2026-12-01T10:00:00.000Z' },
    ],
  };
  assert.equal(buildStats(data, now).newVerifiedThisWeek, 2);
});

test('Sunday weekly review summarizes the current calendar week through Sunday', () => {
  const sunday = new Date('2026-12-06T12:15:00.000Z');
  const data = {
    profile: { timezone: 'Asia/Taipei' },
    skills: [{ id: 'skill-a', name: '程式設計', archived: false, lastActiveAt: '2026-12-06T10:00:00.000Z' }],
    analogies: [],
    activityLogs: [
      { localDate: '2026-11-29', skillId: 'skill-a', durationMin: 90, xpGained: 99 },
      { localDate: '2026-11-30', skillId: 'skill-a', durationMin: 25, xpGained: 12, taskCompleted: true },
      { localDate: '2026-12-06', skillId: 'skill-a', durationMin: 15, xpGained: 8 },
    ],
  };
  const review = buildWeeklyReview(data, sunday);
  assert.equal(review.period, 'current');
  assert.equal(review.from, '2026-11-30');
  assert.equal(review.to, '2026-12-06');
  assert.equal(review.minutes, 40);
  assert.equal(review.xp, 20);
  assert.equal(review.completedTasks, 1);
});

test('review intervals extend to 120 days and missing reference answers use card evidence', () => {
  assert.deepEqual(REVIEW_INTERVALS, [1, 3, 7, 14, 30, 60, 120]);
  const repo = new MockRepository(new MemoryStorage(), () => now);
  const analogy = repo.load().analogies.find((item) => item.id === 'analogy-queue');
  repo.transact((state) => {
    const card = state.analogies.find((item) => item.id === analogy.id);
    card.reviewIntervalDays = 14;
  });
  assert.equal(completeAnalogyReview(analogy.id, { rating: 'remembered' }, now, repo).reviewIntervalDays, 30);
  repo.transact((state) => { state.analogies.find((item) => item.id === analogy.id).reviewIntervalDays = 120; });
  assert.equal(completeAnalogyReview(analogy.id, { rating: 'remembered' }, now, repo).reviewIntervalDays, 120);
  assert.equal(completeAnalogyReview(analogy.id, { rating: 'forgotten' }, now, repo).reviewIntervalDays, 1);

  const gradingBasis = buildAnswerGradingBasis({
    referenceAnswer: '',
    summary: '佇列依先進先出處理資料。',
    analogyText: '',
    mapping: [{ conceptElement: '資料項目', familiarElement: '排隊顧客', relationship: '先到先處理' }],
    limitations: ['緊急工作需另加優先規則。'],
  });
  assert.match(gradingBasis, /沒有明確參考答案/);
  assert.match(gradingBasis, /佇列依先進先出/);
  assert.match(gradingBasis, /不要補造標準答案/);
  assert.throws(() => buildAnswerGradingBasis({ referenceAnswer: '', summary: '', analogyText: '', mapping: [], limitations: [] }), /缺少參考答案/);
});

test('review stats retain all self-ratings but exclude archived cards from active interval metrics', () => {
  const data = {
    analogies:[
      { id:'active', status:'verified', createdAt:'2026-10-01T00:00:00.000Z', reviewCount:3, reviewIntervalDays:120, reviewStats:{ count:3, ratingCounts:{ total:3, remembered:1, fuzzy:1, forgotten:1 } }, spacingStudy:{priorReviewCount:0,observedReviews:2,firstReviewedAt:'2026-10-01T00:00:00.000Z',lastReviewedAt:'2026-10-20T00:00:00.000Z',lastRating:'remembered'} },
      { id:'archived', status:'archived', reviewCount:1, reviewIntervalDays:120, reviewStats:{ count:1, ratingCounts:{ total:1, remembered:1, fuzzy:0, forgotten:0 } } },
      { id:'unreviewed', status:'verified', createdAt:'2026-10-01T00:00:00.000Z', reviewCount:1, reviewIntervalDays:1, reviewStats:{ count:1, ratingCounts:{ total:1, remembered:0, fuzzy:1, forgotten:0 } }, spacingStudy:{priorReviewCount:0,observedReviews:1,firstReviewedAt:'2026-10-20T00:00:00.000Z',lastReviewedAt:'2026-10-20T00:00:00.000Z',lastRating:'fuzzy'} },
    ],
  };
  const stats = getAnalogyReviewStats(data);
  assert.equal(stats.reviewCount, 5);
  assert.equal(stats.rememberedCount, 2);
  assert.equal(stats.fuzzyCount, 2);
  assert.equal(stats.forgottenCount, 1);
  assert.equal(stats.accuracy, 40);
  assert.equal(stats.averageIntervalDays, 60.5);
  assert.equal(stats.graduatedCards, 1);
  assert.equal(stats.reviewedCards, 2);
  assert.equal(stats.spacingComparison.spaced.accuracy, 100);
  assert.equal(stats.spacingComparison.spaced.cards, 1);
  assert.equal(stats.spacingComparison.notRepeated.accuracy, 0);
  assert.equal(stats.spacingComparison.notRepeated.cards, 1);
});

test('spacing comparison separates repeated reviews from one-time self-ratings', () => {
  const stats=getAnalogyReviewStats({analogies:[
    {status:'verified',createdAt:'2026-10-01T00:00:00.000Z',reviewCount:2,reviewStats:{count:2,ratingCounts:{total:2,remembered:1,fuzzy:1,forgotten:0}},spacingStudy:{priorReviewCount:0,observedReviews:2,firstReviewedAt:'2026-10-02T00:00:00.000Z',lastReviewedAt:'2026-10-20T00:00:00.000Z',lastRating:'remembered'}},
    {status:'verified',createdAt:'2026-10-01T00:00:00.000Z',reviewCount:1,reviewStats:{count:1,ratingCounts:{total:1,remembered:1,fuzzy:0,forgotten:0}},spacingStudy:{priorReviewCount:0,observedReviews:1,firstReviewedAt:'2026-10-20T00:00:00.000Z',lastReviewedAt:'2026-10-20T00:00:00.000Z',lastRating:'remembered'}},
    {status:'verified',createdAt:'2026-10-01T00:00:00.000Z',reviewCount:4,spacingStudy:{priorReviewCount:4,observedReviews:1,firstReviewedAt:'2026-10-20T00:00:00.000Z',lastReviewedAt:'2026-10-20T00:00:00.000Z',lastRating:'forgotten'}},
  ]});
  assert.equal(stats.spacingComparison.spaced.accuracy,100);
  assert.equal(stats.spacingComparison.spaced.cards,1);
  assert.equal(stats.spacingComparison.notRepeated.accuracy,100);
  assert.equal(stats.spacingComparison.notRepeated.reviews,1);
});

test('review completion tracks rollout ratings and identifies 14-day spaced reviews', () => {
  const repo=new MockRepository(new MemoryStorage(),()=>now);
  const card=repo.load().analogies.find((item)=>item.id==='analogy-queue');
  completeAnalogyReview(card.id,{rating:'fuzzy'},now,repo);
  const later=new Date(now.getTime()+14*24*60*60*1000);
  completeAnalogyReview(card.id,{rating:'remembered'},later,repo);
  const saved=repo.load().analogies.find((item)=>item.id===card.id);
  assert.equal(saved.spacingStudy.observedReviews,2);
  assert.equal(Date.parse(saved.spacingStudy.lastReviewedAt)-Date.parse(saved.spacingStudy.firstReviewedAt),14*24*60*60*1000);
  assert.equal(getAnalogyReviewStats(repo.load()).spacingComparison.spaced.accuracy,100);
});

test('review rating counts extend legacy totals without discarding remembered-rate history', () => {
  const repo = new MockRepository(new MemoryStorage(), () => now);
  const card = repo.load().analogies.find((item) => item.id === 'analogy-queue');
  repo.transact((state) => {
    const saved = state.analogies.find((item) => item.id === card.id);
    saved.reviewStats = { count:4, rememberedCount:3, ratingCounts:null };
    saved.reviewCount = 4;
  });
  completeAnalogyReview(card.id, { rating:'fuzzy' }, now, repo);
  const saved = repo.load().analogies.find((item) => item.id === card.id);
  assert.deepEqual(saved.reviewStats.ratingCounts, { total:5, remembered:3, fuzzy:1, forgotten:0 });
  const stats = getAnalogyReviewStats({ analogies:[saved] });
  assert.equal(stats.reviewCount, 5);
  assert.equal(stats.rememberedCount, 3);
  assert.equal(stats.accuracy, 60);
});

test('local updatedAt is compared to the remote committed timestamp before replacing device data', () => {
  const remoteTimestamp = '2026-12-04T12:00:00.000Z';
  assert.equal(isLocalStateNewer({ updatedAt: '2026-12-04T12:00:01.000Z' }, remoteTimestamp), true);
  assert.equal(isLocalStateNewer({ updatedAt: '2026-12-04T11:59:59.000Z' }, remoteTimestamp), false);
  assert.equal(isLocalStateNewer({ activityLogs: [{ updatedAt: '2026-12-04T12:00:01.000Z' }] }, remoteTimestamp), true);
});

test('lecture batch indicator stays clear of the desktop sidebar and returns to the left on mobile', async () => {
  const css=await readFile(new URL('../styles.css',import.meta.url),'utf8');
  assert.match(css,/\.lecture-batch-floating\s*\{[^}]*left:\s*calc\(252px \+ 22px\)/);
  assert.match(css,/@media\(max-width:1240px\) and \(min-width:981px\)\s*\{\.lecture-batch-floating\{left:calc\(226px \+ 22px\)/);
  assert.match(css,/@media\(max-width:980px\) and \(min-width:761px\)\s*\{\.lecture-batch-floating\{left:calc\(76px \+ 22px\)/);
  assert.match(css,/@media\(max-width:760px\)\s*\{\.lecture-batch-floating\{left:12px/);
});

test('iOS and PWA icon metadata points to generated PNG sizes', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.match(html, /apple-touch-icon[^>]+app-icon-180\.png/);
  for (const size of [180, 192, 512]) {
    const png = await readFile(new URL(`../icons/app-icon-${size}.png`, import.meta.url));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(manifest.icons.some((item) => item.src.endsWith('app-icon-192.png') && item.sizes === '192x192'));
  assert.ok(manifest.icons.some((item) => item.src.endsWith('app-icon-512.png') && item.sizes === '512x512'));
});

test('activity forms hide draft analogies, leave unrelated quest unselected, and Google settings expose backup controls', () => {
  const data = new MockRepository(new MemoryStorage(), () => now).load();
  const draft = structuredClone(data.analogies[0]);
  draft.id = 'draft-card';
  draft.status = 'draft';
  data.analogies.push(draft);
  data.analogies.find((item) => item.id === 'analogy-firestore').skillIds = [];
  data.quests.find((item) => item.id === 'quest-login-model').analogyId = '';
  const form = renderModal({ type: 'activity', analogyId: 'analogy-firestore' }, data);
  assert.doesNotMatch(form, /option value="draft-card"/);
  assert.match(form, /option value="" selected>不關聯任務/);
  assert.match(form, /name="directAnalogy"/);
  assert.match(form, /不選任務，直接記錄類比驗證/);
  assert.match(form, /id="modal-title">記錄類比驗證/);
  assert.ok(form.indexOf('name="analogyId"') < form.indexOf('name="verificationType"'));
  assert.ok(form.indexOf('name="verificationType"') < form.indexOf('name="verificationEvidence"'));
  assert.ok(form.indexOf('name="verificationEvidence"') < form.indexOf('name="questId"'));
  assert.doesNotMatch(form, /option value="quest-login-model" selected/);
  const relatedForm = renderModal({ type: 'activity', analogyId: 'analogy-firestore', questId: 'quest-login-model' }, data);
  assert.match(relatedForm, /option value="quest-login-model" selected/);
  const settings = renderApp({ page: 'settings', data, now, isGoogleUser: true });
  assert.match(settings, /匯出 JSON/);
  assert.match(settings, /匯入 JSON/);
  assert.match(settings, /尚未同步到 Firestore/);
  assert.match(settings, /只影響畫面上的等級顯示；等級成就與稱號依標準等級計算/);
  assert.match(settings, /本機資料使用量估算/);
  assert.match(settings, /<progress value="[0-9.]+" max="110"/);
  assert.match(settings, /data-action="test-notification"/);
  assert.doesNotMatch(settings, /data-action="enable-notifications"/);
});

test('archived analogies can be found, restored, and retain their prior state', () => {
  const repo = new MockRepository(new MemoryStorage(), () => now);
  const before = repo.load().analogies.find((item) => item.id === 'analogy-firestore');
  archiveAnalogy(before.id, repo);
  const archived = structuredClone(repo.load());
  const archivePage = renderApp({ page: 'analogies', data: archived, now, filters: { analogyStatus: 'archived' } });
  assert.match(archivePage, /已封存/);
  assert.match(archivePage, /data-action="restore-analogy"/);
  restoreAnalogy(before.id, repo);
  assert.equal(repo.load().analogies.find((item) => item.id === before.id).status, before.status);
});

test('task list marks overdue items explicitly and dashboard uses rolling seven-day labels', () => {
  const data = new MockRepository(new MemoryStorage(), () => now).load();
  data.quests[0].dueAt = '2026-12-03';
  const tasks = renderApp({ page: 'tasks', data, now, filters: { taskScope: 'all' } });
  assert.match(tasks, /已逾期/);
  const dashboard = renderApp({ page: 'today', data, now });
  assert.match(dashboard, /連續練習/);
  assert.match(dashboard, /近 7 日/);
  assert.doesNotMatch(dashboard, /本週連續練習|本週已練習/);
});

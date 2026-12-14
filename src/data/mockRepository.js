import { dateKey, daysAgoIso, shiftDateKey } from '../domain/date.js';
import { DEFAULT_DECAY_RULES, DEFAULT_XP_RULES } from '../domain/xpEngine.js';
import { getAchievementCatalog, migrateAchievementUnlocks } from '../domain/achievements.js';
import { localizeDemoData } from '../domain/localization.js';
import { sortByCreatedAtDescending } from '../services/syncState.js';
import { persistSkillUnlocks } from '../domain/skillUnlocks.js';
import { cleanupStorage, getBrowserStorage, invalidateStorageUsage } from '../services/storageMaintenance.js';
import { parseDirectionSuggestion, parseLearnerProfile, serializeDirectionSuggestion, serializeLearnerProfile } from '../domain/directionSuggestion.js';

const STORAGE_KEY = 'analogy-rpg.mock-data.v1';
const SESSION_KEY = 'analogy-rpg.mock-session.v1';
const XP_RULES_VERSION = 3;
const ACHIEVEMENT_RULES_VERSION = 2;
export const USER_SEED_CLEANUP_VERSION = 2;
const SEEDED_ATTRIBUTE_IDS = new Set(['attr-programming', 'attr-analysis', 'attr-communication', 'attr-fitness']);
const SEEDED_SKILL_XP = new Map([
  ['skill-js', 360],
  ['skill-data-structures', 220],
  ['skill-system-analysis', 280],
  ['skill-speaking', 120],
  ['skill-strength', 80],
]);
const SEEDED_ANALOGY_IDS = new Set([
  'analogy-queue', 'analogy-http', 'analogy-firestore',
  'analogy-demo-array', 'analogy-demo-stack', 'analogy-demo-tree', 'analogy-demo-hash', 'analogy-demo-graph',
]);
const SEEDED_QUEST_IDS = new Set(['quest-login-model', 'quest-queue-card', 'quest-speaking-weekly', 'quest-js-example', 'quest-strength']);
const DEMO_BOSS_SHOWCASE_VERSION = 2;

export function isQuotaExceededError(error) {
  return Boolean(error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22 || error.code === 1014));
}

export class StorageFullError extends Error {
  constructor(cause, requiredChars = 0) {
    super('瀏覽器儲存空間已滿，這次變更沒有保存。', { cause });
    this.name = 'StorageFullError';
    this.code = 'STORAGE_FULL';
    this.requiredChars = Math.max(0, Number(requiredChars) || 0);
  }
}

function estimateAdditionalStorageChars(storage, key, raw) {
  let existingChars = 0;
  try {
    const existing = storage?.getItem(key);
    if (existing !== null && existing !== undefined) existingChars = key.length + String(existing).length;
  } catch { /* Use the conservative full-entry estimate when storage cannot be read. */ }
  return Math.max(1, key.length + raw.length - existingChars);
}

function createProfile(now, identity = {}) {
  const detectedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei';
  return {
    uid: identity.uid || '',
    displayName: identity.displayName || '',
    email: identity.email || '',
    photoURL: identity.photoURL || '',
    timezone: detectedTimezone,
    reminderTime: '20:00',
    reminderEnabled: true,
    weeklyGoalDays: 0,
    weeklyReviewGoal: '',
    learnerProfile: null,
    directionSuggestion: null,
    equippedAchievementId: '',
    bossBonusXp: 0,
    quizBonusXp: 0,
    undoCount: 0,
    achievementUnlockIds: [],
    achievementRulesVersion: ACHIEVEMENT_RULES_VERSION,
    onboardingDismissedAt: '',
    xpRules: structuredClone(DEFAULT_XP_RULES),
    xpRulesVersion: XP_RULES_VERSION,
    decayDefaults: structuredClone(DEFAULT_DECAY_RULES),
    createdAt: now.toISOString(),
  };
}

function createEmptyUserData(now = new Date()) {
  return {
    profile: createProfile(now),
    attributes: [],
    skills: [],
    analogies: [],
    quests: [],
    activityLogs: [],
    bossBattles: [],
    quizSets: [],
    dailyProgress: {},
    updatedAt: now.toISOString(),
    schemaVersion: 2,
    userSeedCleanupVersion: USER_SEED_CLEANUP_VERSION,
  };
}

function removeDemoSeedContent(state) {
  const before = JSON.stringify(state);
  const migratedFullDemo = Number(state.profile?.demoBossShowcaseVersion) > 0;
  state.attributes = Array.isArray(state.attributes) ? state.attributes : [];
  state.skills = Array.isArray(state.skills) ? state.skills : [];
  state.analogies = Array.isArray(state.analogies) ? state.analogies : [];
  state.quests = Array.isArray(state.quests) ? state.quests : [];
  state.activityLogs = Array.isArray(state.activityLogs) ? state.activityLogs : [];
  state.bossBattles = Array.isArray(state.bossBattles) ? state.bossBattles : [];
  state.quizSets = Array.isArray(state.quizSets) ? state.quizSets : [];

  state.activityLogs = state.activityLogs.filter((log) => !String(log.id || '').startsWith('seed-log-'));
  if (migratedFullDemo) {
    state.bossBattles = state.bossBattles.filter((boss) => boss.id !== 'boss-demo-data-structures');
    state.profile.bossBonusXp = state.bossBattles
      .filter((boss) => boss.status === 'defeated')
      .reduce((sum, boss) => sum + Math.max(0, Number(boss.rewardXp) || 0), 0);
    state.quests = state.quests.filter((quest) => !SEEDED_QUEST_IDS.has(quest.id));
    state.analogies = state.analogies.filter((analogy) => !SEEDED_ANALOGY_IDS.has(analogy.id));
  } else {
    const referencedQuestIds = new Set(state.activityLogs.map((log) => log.questId).filter(Boolean));
    state.quests = state.quests.filter((quest) => !SEEDED_QUEST_IDS.has(quest.id) || referencedQuestIds.has(quest.id));
  }

  const referencedSkillIds = new Set([
    ...state.quests.map((quest) => quest.skillId),
    ...state.activityLogs.map((log) => log.skillId),
    ...state.analogies.flatMap((analogy) => analogy.skillIds || []),
    ...state.skills.map((skill) => skill.prerequisiteSkillId),
  ].filter(Boolean));
  state.skills = state.skills.filter((skill) => !SEEDED_SKILL_XP.has(skill.id) || referencedSkillIds.has(skill.id));
  state.skills.forEach((skill) => {
    const seedXp = SEEDED_SKILL_XP.get(skill.id);
    if (seedXp) skill.totalXp = Math.max(0, Number(skill.totalXp || 0) - seedXp);
    if (migratedFullDemo && seedXp) {
      const personalLogs = state.activityLogs.filter((log) => log.skillId === skill.id)
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
      skill.lastActiveAt = personalLogs.at(-1)?.createdAt || '';
      if (!personalLogs.length && Number(skill.totalXp) === 0) {
        skill.activityScore = 0;
        skill.activityStatus = 'unstarted';
        delete skill.unlockedAt;
      }
    }
  });

  const referencedAttributeIds = new Set(state.skills.map((skill) => skill.attributeId).filter(Boolean));
  state.attributes = state.attributes.filter((attribute) => !SEEDED_ATTRIBUTE_IDS.has(attribute.id) || referencedAttributeIds.has(attribute.id));

  if (!migratedFullDemo) {
    const referencedAnalogyIds = new Set([
      ...state.quests.map((quest) => quest.analogyId),
      ...state.activityLogs.map((log) => log.analogyId),
    ].filter(Boolean));
    state.analogies = state.analogies.filter((analogy) => !SEEDED_ANALOGY_IDS.has(analogy.id) || referencedAnalogyIds.has(analogy.id));
  }

  if (migratedFullDemo) {
    const questIds = new Set(state.quests.map((quest) => quest.id));
    const analogyIds = new Set(state.analogies.map((analogy) => analogy.id));
    const skillIds = new Set(state.skills.map((skill) => skill.id));
    state.quests.forEach((quest) => { if (!analogyIds.has(quest.analogyId)) quest.analogyId = ''; });
    state.activityLogs.forEach((log) => {
      if (!questIds.has(log.questId)) log.questId = '';
      if (!analogyIds.has(log.analogyId)) log.analogyId = '';
      if (!skillIds.has(log.skillId)) log.skillId = '';
      delete log.undoSnapshot;
      delete log.levelAfter;
    });
    state.skills.forEach((skill) => { if (!skillIds.has(skill.prerequisiteSkillId)) skill.prerequisiteSkillId = ''; });
    state.dailyProgress = {};
    const logsByDate = new Map();
    for (const log of state.activityLogs) {
      const timestamp = log.createdAt && !Number.isNaN(Date.parse(log.createdAt)) ? new Date(log.createdAt) : null;
      const date = log.localDate || (timestamp ? dateKey(timestamp, state.profile.timezone) : '');
      if (!date) continue;
      log.localDate ||= date;
      const rows = logsByDate.get(date) || [];
      rows.push(log);
      logsByDate.set(date, rows);
    }
    for (const [date, rows] of logsByDate) {
      rows.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
      state.dailyProgress[date] = {
        localDate:date,
        activityCount:rows.length,
        streakBonusAwarded:rows.some((log) => Number(log.xpBreakdown?.streakBonus) > 0),
        streakDays:Math.max(0, ...rows.map((log) => Number(log.xpBreakdown?.streakDays) || 0)),
        firstActivityId:rows[0].id,
        updatedAt:rows.at(-1).updatedAt || rows.at(-1).createdAt || '',
      };
    }
    state.profile.undoCount = 0;
    delete state.profile.demoBossShowcaseVersion;
    state.profile.demoTransferCleanupVersion = 1;

    state.profile.achievementUnlockIds = [];
    const achievementLogs = state.activityLogs.filter((log) => log.localDate
      || (log.createdAt && Number.isFinite(Date.parse(log.createdAt))));
    const catalog = getAchievementCatalog({ ...state, activityLogs:achievementLogs });
    const stillEarned = [...catalog.level, ...catalog.specialty].filter((item) => item.unlocked).map((item) => item.id);
    state.profile.achievementUnlockIds = stillEarned;
    const personalBossTitleStillEarned = state.bossBattles.some((boss) => boss.status === 'defeated'
      && state.profile.equippedAchievementId === `boss-title:${boss.id}`);
    if (state.profile.equippedAchievementId && !stillEarned.includes(state.profile.equippedAchievementId) && !personalBossTitleStillEarned) {
      state.profile.equippedAchievementId = '';
    }
  }
  return before !== JSON.stringify(state);
}

function migrateXpRules(profile) {
  if (!profile || Number(profile.xpRulesVersion) >= XP_RULES_VERSION) return false;
  profile.xpRules ||= structuredClone(DEFAULT_XP_RULES);
  // The previous app default capped duration XP at 8. Raise that untouched
  // default for existing accounts while preserving other personal settings.
  if (Number(profile.xpRules.durationCap) === 8) profile.xpRules.durationCap = 16;
  profile.xpRules.baseXpBlockMinutes ||= DEFAULT_XP_RULES.baseXpBlockMinutes;
  profile.xpRules.sameQuestDailyMultipliers ||= [...DEFAULT_XP_RULES.sameQuestDailyMultipliers];
  profile.xpRules.dailyXpSoftCap ??= DEFAULT_XP_RULES.dailyXpSoftCap;
  profile.xpRules.dailyXpOverCapMultiplier ??= DEFAULT_XP_RULES.dailyXpOverCapMultiplier;
  delete profile.xpRules.minimumBaseXpMinutes;
  profile.xpRulesVersion = XP_RULES_VERSION;
  return true;
}

function migrateAnalogyReviewSchedule(state) {
  let changed = false;
  for (const analogy of state.analogies || []) {
    if (analogy.status !== 'verified' || analogy.nextReviewAt) continue;
    const timestamp = analogy.firstVerifiedAt || analogy.updatedAt || analogy.createdAt;
    const reviewedOn = timestamp && !Number.isNaN(new Date(timestamp).getTime())
      ? dateKey(new Date(timestamp), state.profile.timezone)
      : dateKey(new Date(), state.profile.timezone);
    analogy.reviewIntervalDays = 1;
    analogy.reviewCount = Number(analogy.reviewCount) || 0;
    analogy.nextReviewAt = shiftDateKey(reviewedOn, 1);
    changed = true;
  }
  return changed;
}

function createDemoBossShowcase(now = new Date(), timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei') {
  const today = dateKey(now, timezone);
  const previousDate = (days) => shiftDateKey(today, -days);
  const createdAt = daysAgoIso(6, now);
  const updatedAt = daysAgoIso(1, now);
  const lecture = '資料結構 第二章';
  const shared = { sourceLecture: lecture, skillIds: ['skill-data-structures'], status: 'verified', verifiedCount: 2,
    verificationNote: '已用熟悉情境解釋核心概念。', verificationRewardGranted: true,
    createdAt, updatedAt, firstVerifiedAt: daysAgoIso(5, now), reviewIntervalDays: 3, reviewCount: 2 };
  const cards = [
    { ...shared, id: 'analogy-demo-array', concept: '陣列（Array）', summary: '用索引快速存取依序排列的資料。', sourceContext: '一排編號置物櫃', analogyText: '陣列像一排有編號的置物櫃，可以用位置快速找到物品。', mapping: [{ conceptElement: '索引', familiarElement: '櫃子編號', relationship: '指出資料所在位置' }, { conceptElement: '元素', familiarElement: '櫃內物品', relationship: '存放在指定編號的位置' }], limitations: ['插入中間資料時，後續元素可能需要移動。'], confusionPoints: ['索引通常從 0 開始，第一格不是索引 1。'], selfCheckQuestion: '為什麼用索引找陣列元素很快？插入到中間時為什麼比較慢？', selfCheckAnswer: '索引可直接定位位置，因此隨機存取通常是 O(1)。中間插入可能要把後續元素逐一移動，時間通常是 O(n)。', tags: ['資料結構', '索引'] },
    { ...shared, id: 'analogy-demo-stack', concept: '堆疊（Stack）', summary: '依後進先出原則新增與移除資料。', sourceContext: '一疊餐盤', analogyText: '堆疊像一疊餐盤，最後放上去的盤子會最先拿走。', mapping: [{ conceptElement: 'Push', familiarElement: '放上新餐盤', relationship: '把資料加到頂端' }, { conceptElement: 'Pop', familiarElement: '拿走最上層餐盤', relationship: '移除最後加入的資料' }], limitations: ['只能直接操作頂端，不能任意抽出中間項目。'], confusionPoints: ['堆疊是後進先出，和佇列的先進先出相反。'], selfCheckQuestion: '依照堆疊的規則，先 Push A、再 Push B，接著 Pop 會拿到哪個值？為什麼？', selfCheckAnswer: '會拿到 B。堆疊遵守後進先出，最後加入的元素位於頂端，因此先被取出。', tags: ['資料結構', '後進先出'] },
    { ...shared, id: 'analogy-demo-tree', concept: '二元搜尋樹', summary: '利用節點大小關係逐層縮小搜尋範圍。', sourceContext: '圖書館書架的分類索引', analogyText: '二元搜尋樹像依分類一路往左或往右查找的索引，每次比較都能排除一側。', mapping: [{ conceptElement: '根節點', familiarElement: '第一層分類', relationship: '作為搜尋的起點' }, { conceptElement: '左右子樹', familiarElement: '較小與較大的分類區', relationship: '依比較結果選擇下一步' }], limitations: ['若樹形偏斜，搜尋可能退化成逐項檢查。'], confusionPoints: ['一般二元搜尋樹不保證自動平衡。'], selfCheckQuestion: '在二元搜尋樹中，搜尋值比目前節點小時該往哪邊走？樹偏斜時搜尋成本會如何變化？', selfCheckAnswer: '往左子樹走。若樹偏斜，搜尋高度可能接近節點數，成本會從平衡時約 O(log n) 退化到 O(n)。', tags: ['資料結構', '樹'] },
    { ...shared, id: 'analogy-demo-hash', concept: '雜湊表（Hash Table）', summary: '用雜湊函式把鍵轉成儲存位置，支援快速查找。', sourceContext: '依姓名首字母分格的索引櫃', analogyText: '雜湊表像先用索引規則找到抽屜，再從抽屜取出對應資料。', mapping: [{ conceptElement: 'Key', familiarElement: '查詢名稱', relationship: '提供要尋找的資料標記' }, { conceptElement: 'Hash function', familiarElement: '分格規則', relationship: '把標記轉成儲存位置' }], limitations: ['不同鍵可能落在同一位置，需要碰撞處理。'], confusionPoints: ['平均查找很快，但不代表任何情況都固定為 O(1)。'], selfCheckQuestion: '雜湊表為什麼平均查找很快？發生碰撞時又需要處理什麼？', selfCheckAnswer: '雜湊函式通常能直接把鍵映射到位置，平均查找可接近 O(1)。不同鍵可能映射到同一位置，必須用鏈結或開放定址等方法處理碰撞。', tags: ['資料結構', '查找'] },
    { sourceLecture: lecture, skillIds: ['skill-data-structures'], id: 'analogy-demo-graph', concept: '圖形（Graph）', summary: '以頂點和邊表示物件及其連結關係。', sourceContext: '社群中的好友與關係', analogyText: '社群好友關係：每個人是頂點，好友關係是邊；有向圖像追蹤關係，無向圖像互加好友。', mapping: [{ conceptElement:'頂點', familiarElement:'社群中的人', relationship:'代表一個物件或使用者。' }, { conceptElement:'邊', familiarElement:'好友關係', relationship:'代表兩個頂點之間的連結。' }], limitations: ['圖形不只用於社群關係，也能表示道路、流程或依賴等不同連結。'], confusionPoints: [], tags: ['資料結構', '關係'], status: 'draft', verifiedCount: 0, verificationNote: '', verificationRewardGranted: false, createdAt, updatedAt },
  ];
  const boss = {
    id: 'boss-demo-data-structures', name: '資料結構第二章期中考', lectures: [lecture], cardIds: cards.map((card) => card.id),
    deadline: shiftDateKey(today, 5), status: 'active',
    hits: {
      'analogy-demo-array': [previousDate(4)],
      'analogy-demo-stack': [previousDate(7), previousDate(3)],
      'analogy-demo-tree': [previousDate(3)],
    },
    weakCardIds: ['analogy-demo-array'], scratchCounts: {},
    attackLog: [
      { date: previousDate(7), analogyId: 'analogy-demo-stack', rating: 'remembered', damage: 1, createdAt: daysAgoIso(7, now) },
      { date: previousDate(4), analogyId: 'analogy-demo-array', rating: 'remembered', damage: 1, createdAt: daysAgoIso(4, now) },
      { date: previousDate(3), analogyId: 'analogy-demo-stack', rating: 'remembered', damage: 1, createdAt: daysAgoIso(3, now) },
      { date: previousDate(3), analogyId: 'analogy-demo-tree', rating: 'remembered', damage: 1, createdAt: daysAgoIso(3, now) },
      { date: previousDate(1), analogyId: 'analogy-demo-array', rating: 'forgotten', damage: 0, createdAt: daysAgoIso(1, now) },
    ],
    totalAttacks: 5, forgottenCounts: { 'analogy-demo-array': 1 },
    createdAt, updatedAt, defeatedAt: '', retreatedAt: '', abandonedAt: '', rewardXp: 0,
  };
  return { cards, boss };
}

function backfillBossLifetimeCounters(boss) {
  if (!boss || Number.isFinite(Number(boss.totalAttacks))) return false;
  const successfulHits = Object.values(boss.hits || {}).reduce((sum, dates) => sum + new Set(dates || []).size, 0);
  const nonDamageAttempts = (boss.attackLog || []).filter((entry) => entry.rating !== 'remembered' || !entry.damage).length;
  boss.totalAttacks = Math.max((boss.attackLog || []).length, successfulHits + nonDamageAttempts);
  boss.forgottenCounts = {};
  for (const entry of boss.attackLog || []) {
    if (entry.rating === 'forgotten') boss.forgottenCounts[entry.analogyId] = (Number(boss.forgottenCounts[entry.analogyId]) || 0) + 1;
  }
  return true;
}

function migrateDemoBossShowcase(state, now) {
  const previousVersion = Number(state.profile.demoBossShowcaseVersion) || 0;
  if (previousVersion >= DEMO_BOSS_SHOWCASE_VERSION) {
    const existingBoss = (state.bossBattles || []).find((boss) => boss.id === 'boss-demo-data-structures');
    return backfillBossLifetimeCounters(existingBoss);
  }
  state.analogies = Array.isArray(state.analogies) ? state.analogies : [];
  state.bossBattles = Array.isArray(state.bossBattles) ? state.bossBattles : [];
  const showcase = createDemoBossShowcase(now, state.profile?.timezone);
  const targetLanguage = state.profile?.demoDataLanguage || 'zh-TW';
  const sampleCards = targetLanguage === 'en'
    ? showcase.cards.map((card) => localizeDemoData(card, 'en', 'zh-TW'))
    : showcase.cards;
  for (const sampleCard of sampleCards) {
    const existing = state.analogies.find((card) => card.id === sampleCard.id);
    if (!existing) {
      state.analogies.push(sampleCard);
      continue;
    }
    for (const field of ['selfCheckQuestion', 'selfCheckAnswer']) {
      if (!existing[field] && sampleCard[field]) existing[field] = sampleCard[field];
    }
  }
  if (previousVersion === 0 && !state.bossBattles.length && !state.bossBattles.some((boss) => boss.id === showcase.boss.id)) {
    state.bossBattles.push(targetLanguage === 'en' ? localizeDemoData(showcase.boss, 'en', 'zh-TW') : showcase.boss);
  }
  const existingShowcaseBoss = state.bossBattles.find((boss) => boss.id === showcase.boss.id);
  backfillBossLifetimeCounters(existingShowcaseBoss);
  state.profile.demoBossShowcaseVersion = DEMO_BOSS_SHOWCASE_VERSION;
  return true;
}

function refreshExpiredDemoBoss(state, now) {
  const boss = (state.bossBattles || []).find((item) => item.id === 'boss-demo-data-structures');
  if (!boss) return false;
  const timezone = state.profile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei';
  const today = dateKey(now, timezone);
  if (['defeated', 'abandoned'].includes(boss.status)) {
    const completedAt = (boss.status === 'defeated' ? boss.defeatedAt : boss.abandonedAt) || boss.updatedAt;
    const completedDate = completedAt && Number.isFinite(Date.parse(completedAt))
      ? dateKey(new Date(completedAt), timezone)
      : today;
    if (today <= completedDate) return false;
    if (boss.status === 'defeated') {
      state.profile.bossBonusXp = Math.max(0, (Number(state.profile.bossBonusXp) || 0) - (Number(boss.rewardXp) || 0));
      if (state.profile.equippedAchievementId === `boss-title:${boss.id}`) state.profile.equippedAchievementId = '';
    }
    boss.status = 'active';
    boss.deadline = shiftDateKey(today, 5);
    boss.hits = {};
    boss.weakCardIds = [];
    boss.scratchCounts = {};
    boss.attackLog = [];
    boss.totalAttacks = 0;
    boss.forgottenCounts = {};
    boss.rewardXp = 0;
    boss.defeatedAt = '';
    boss.retreatedAt = '';
    boss.abandonedAt = '';
    boss.updatedAt = now.toISOString();
    return true;
  }
  if (!boss.deadline) return false;
  if (today <= boss.deadline) {
    if (boss.status !== 'retreated') return false;
    boss.status = 'active';
    boss.retreatedAt = '';
    boss.updatedAt = now.toISOString();
    return true;
  }
  boss.deadline = shiftDateKey(today, 5);
  boss.status = 'active';
  boss.retreatedAt = '';
  boss.updatedAt = now.toISOString();
  return true;
}

function createSeedData(now = new Date()) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei';
  const attributes = [
    { id: 'attr-programming', name: '程式設計', description: '用程式將想法轉成可執行的作品。', sortOrder: 0, archived: false },
    { id: 'attr-analysis', name: '系統分析', description: '理解問題、需求與系統之間的關係。', sortOrder: 1, archived: false },
    { id: 'attr-communication', name: '溝通', description: '清楚說明想法並理解他人。', sortOrder: 2, archived: false },
    { id: 'attr-fitness', name: '體能', description: '建立可持續的身體練習。', sortOrder: 3, archived: false },
  ];
  const skills = [
    { id: 'skill-js', attributeId: 'attr-programming', name: 'JavaScript', description: '以 JavaScript 實作互動式網頁。', totalXp: 360, lastActiveAt: daysAgoIso(3, now), decayDays: 14, archived: false },
    { id: 'skill-data-structures', attributeId: 'attr-programming', name: '資料結構', description: '理解常用資料結構及其取捨。', totalXp: 220, lastActiveAt: daysAgoIso(7, now), decayDays: 14, archived: false },
    { id: 'skill-system-analysis', attributeId: 'attr-analysis', name: '系統分析', description: '將使用者問題整理成可驗收的系統需求。', totalXp: 280, lastActiveAt: daysAgoIso(14, now), decayDays: 14, archived: false },
    { id: 'skill-speaking', attributeId: 'attr-communication', name: '口語表達', description: '用簡明結構說明複雜概念。', totalXp: 120, lastActiveAt: daysAgoIso(6, now), decayDays: 14, archived: false },
    { id: 'skill-strength', attributeId: 'attr-fitness', name: '肌力訓練', description: '維持規律的基礎肌力練習。', totalXp: 80, lastActiveAt: daysAgoIso(10, now), decayDays: 14, archived: false },
  ];
  const analogies = [
    { id: 'analogy-queue', concept: '佇列（Queue）', summary: '依照先進先出的順序處理資料。', sourceContext: '咖啡店取餐隊伍', analogyText: '像咖啡店的取餐隊伍：先到的人先拿到餐點。', mapping: [{ conceptElement: '資料項目', familiarElement: '排隊顧客', relationship: '依加入順序等待處理' }, { conceptElement: '出隊', familiarElement: '取餐離開', relationship: '最早加入的項目先離開' }], limitations: ['緊急插隊需要額外的優先規則。'], confusionPoints: ['佇列不同於後進先出的堆疊。'], tags: ['資料結構', '先進先出'], skillIds: ['skill-data-structures'], status: 'verified', verifiedCount: 2, verificationNote: '曾用於講解列印工作如何排隊。', verificationRewardGranted: true, createdAt: daysAgoIso(9, now), updatedAt: daysAgoIso(1, now) },
    { id: 'analogy-http', concept: 'HTTP 請求與回應', summary: '用戶端提出請求，伺服器回傳結果。', sourceContext: '郵局寄送包裹', analogyText: '瀏覽器像寄件人送出包裹，伺服器像收件單位處理後回覆。', mapping: [{ conceptElement: 'Request', familiarElement: '寄件單', relationship: '描述希望伺服器處理的內容' }, { conceptElement: 'Response', familiarElement: '回郵或收件結果', relationship: '回傳狀態與資料' }], limitations: ['網路請求不一定同步完成，也可能逾時或失敗。'], confusionPoints: ['HTTP 狀態碼不是回應本文本身。'], tags: ['網路', 'Web'], skillIds: ['skill-system-analysis', 'skill-js'], status: 'verified', verifiedCount: 1, verificationNote: '用於說明前後端資料交換。', verificationRewardGranted: true, createdAt: daysAgoIso(13, now), updatedAt: daysAgoIso(2, now) },
    { id: 'analogy-firestore', concept: 'Firestore 文件資料庫', summary: '把相關欄位收在文件中，再放進集合管理。', sourceContext: '有標籤的個人資料夾', analogyText: '像把一個人的資料放進有名稱的資料夾，再依使用者分區。', mapping: [{ conceptElement: 'Document', familiarElement: '單一資料夾', relationship: '保存一筆結構化資料' }], limitations: ['文件資料庫的查詢與關聯方式不同於傳統 SQL。'], confusionPoints: ['資料夾比喻不代表文件可以無限巢狀。'], tags: ['Firebase', '資料庫'], skillIds: ['skill-system-analysis'], status: 'organized', verifiedCount: 0, verificationNote: '', verificationRewardGranted: false, createdAt: daysAgoIso(2, now), updatedAt: daysAgoIso(2, now) },
  ];
  const today = dateKey(now, timezone);
  const bossShowcase = createDemoBossShowcase(now, timezone);
  const quests = [
    { id: 'quest-login-model', title: '完成登入流程資料模型', description: '釐清 Google 登入後個人資料如何建立與同步。', skillId: 'skill-system-analysis', analogyId: 'analogy-firestore', type: 'practice', difficulty: 'medium', estimatedDurationMin: 25, baseXp: 10, priority: 5, dueAt: today, recurrence: 'none', isBlocked: false, status: 'todo', createdAt: daysAgoIso(1, now), updatedAt: daysAgoIso(1, now) },
    { id: 'quest-queue-card', title: '整理演算法類比卡', description: '補完整佇列類比的對應點與限制。', skillId: 'skill-data-structures', analogyId: 'analogy-queue', type: 'practice', difficulty: 'easy', estimatedDurationMin: 20, baseXp: 10, priority: 3, dueAt: '', recurrence: 'none', isBlocked: false, status: 'todo', createdAt: daysAgoIso(2, now), updatedAt: daysAgoIso(2, now) },
    { id: 'quest-speaking-weekly', title: '完成每週溝通練習', description: '用三分鐘講解一個本週學到的概念。', skillId: 'skill-speaking', analogyId: '', type: 'practice', difficulty: 'medium', estimatedDurationMin: 15, baseXp: 10, priority: 2, dueAt: today, recurrence: 'weekly', isBlocked: false, status: 'todo', createdAt: daysAgoIso(4, now), updatedAt: daysAgoIso(4, now) },
    { id: 'quest-js-example', title: '為陣列方法補一個實作例子', description: '用一個小範例檢查自己對 map 與 filter 的理解。', skillId: 'skill-js', analogyId: '', type: 'practice', difficulty: 'easy', estimatedDurationMin: 20, baseXp: 10, priority: 2, dueAt: '', recurrence: 'none', isBlocked: false, status: 'todo', createdAt: daysAgoIso(2, now), updatedAt: daysAgoIso(2, now) },
    { id: 'quest-strength', title: '完成短版肌力練習', description: '依自己的安全範圍完成一次基礎練習。', skillId: 'skill-strength', analogyId: '', type: 'practice', difficulty: 'easy', estimatedDurationMin: 15, baseXp: 10, priority: 1, dueAt: '', recurrence: 'weekly', isBlocked: false, status: 'todo', createdAt: daysAgoIso(8, now), updatedAt: daysAgoIso(8, now) },
  ];
  const activityLogs = [1, 2, 3, 4].map((days, index) => {
    const timestamp = daysAgoIso(days, now);
    const quest = index % 2 ? quests[1] : quests[3];
    const streakBonus = [6, 6, 4, 2][index];
    const analogyBonus = index === 1 ? 5 : 0;
    const xpBreakdown = { baseXp: 10, durationBonus: 2, difficultyBonus: 0, streakBonus, analogyBonus };
    return { id: `seed-log-${index + 1}`, questId: quest.id, skillId: quest.skillId, analogyId: index === 1 ? 'analogy-queue' : '', durationMin: 20, result: '完成一段練習並整理重點。', reflection: '', verificationType: index === 1 ? 'explanation' : '', verificationEvidence: index === 1 ? '口頭說明先進先出規則。' : '', xpGained: Object.values(xpBreakdown).reduce((sum,value)=>sum+value,0), xpBreakdown, xpRuleSnapshot: structuredClone(DEFAULT_XP_RULES), localDate: dateKey(new Date(timestamp), timezone), createdAt: timestamp };
  });
  for (const skill of skills) {
    const latestLogAt = activityLogs.filter((log) => log.skillId === skill.id)
      .reduce((latest, log) => !latest || Date.parse(log.createdAt) > Date.parse(latest) ? log.createdAt : latest, '');
    if (latestLogAt && Date.parse(latestLogAt) > Date.parse(skill.lastActiveAt || '')) skill.lastActiveAt = latestLogAt;
  }
  return {
    profile: { ...createProfile(now, { uid: 'demo-user', displayName: '測試者', email: 'demo@example.test' }), demoBossShowcaseVersion: DEMO_BOSS_SHOWCASE_VERSION },
    attributes,
    skills,
    analogies: [...analogies, ...bossShowcase.cards],
    quests,
    activityLogs,
    bossBattles: [bossShowcase.boss],
    quizSets: [],
    dailyProgress: {},
    schemaVersion: 2,
  };
}

export class MockRepository {
  constructor(storage = globalThis.localStorage, now = () => new Date()) {
    this.storage = storage;
    this.now = now;
    this.memory = null;
    this.revision = 0;
    this.persistenceMode = 'local';
    this.protectedStorageKeys = [];
    this.persistedRaw = undefined;
    this.lastLoadedDate = '';
    this.storageKey = STORAGE_KEY;
    this.saveListener = null;
  }

  setSaveListener(listener = null) { this.saveListener = listener; }

  setNamespace(namespace = 'demo') {
    const nextKey = namespace && namespace !== 'demo'
      ? `${STORAGE_KEY}.user.${encodeURIComponent(namespace)}`
      : STORAGE_KEY;
    if (nextKey !== this.storageKey) {
      this.storageKey = nextKey;
      this.memory = null;
      this.persistedRaw = undefined;
      this.lastLoadedDate = '';
    }
  }

  setDemoLanguage(language = 'zh-TW') {
    if (this.storageKey !== STORAGE_KEY || !['zh-TW', 'en'].includes(language)) return this.load();
    const state = this.load();
    const currentLanguage = state.profile.demoDataLanguage || 'zh-TW';
    if (currentLanguage === language) return state;
    const localized = localizeDemoData(state, language, currentLanguage);
    localized.profile.demoDataLanguage = language;
    return this.save(localized);
  }

  load() {
    const isDemoNamespace = this.storageKey === STORAGE_KEY;
    let saved = null;
    try { saved = this.storage?.getItem(this.storageKey); } catch { /* use the in-memory adapter when storage is blocked */ }
    const cachedToday = this.memory ? dateKey(this.now(),this.memory.profile?.timezone||'Asia/Taipei') : '';
    if (this.memory && saved === this.persistedRaw && this.lastLoadedDate === cachedToday) return structuredClone(this.memory);
    if (this.memory && this.persistenceMode === 'memory') {
      const state = structuredClone(this.memory);
      if (isDemoNamespace && refreshExpiredDemoBoss(state, this.now())) {
        this.memory = structuredClone(state);
        try { this.writeLocalState(state, { throwOnQuota: false }); } catch (error) { if (error instanceof StorageFullError) throw error; }
        this.revision += 1;
      }
      migrateAnalogyReviewSchedule(state);
      this.memory = structuredClone(state);
      this.lastLoadedDate = dateKey(this.now(),state.profile?.timezone||'Asia/Taipei');
      return structuredClone(state);
    }
    if (this.memory && saved !== this.persistedRaw) this.revision += 1;
    if (saved) {
      try {
        const state = JSON.parse(saved);
        let changed = false;
        state.profile ||= createProfile(this.now());
        if (state.profile.learnerProfile) {
          const learnerProfile=parseLearnerProfile(state.profile.learnerProfile);
          try {
            const compact=learnerProfile?serializeLearnerProfile(learnerProfile):null;
            if(JSON.stringify(compact)!==JSON.stringify(state.profile.learnerProfile)){state.profile.learnerProfile=compact;changed=true;}
          } catch { state.profile.learnerProfile=null; changed=true; }
        }
        if (state.profile.directionSuggestion) {
          const suggestion=parseDirectionSuggestion(state.profile.directionSuggestion);
          try {
            const compact=suggestion?serializeDirectionSuggestion(suggestion):null;
            if(JSON.stringify(compact)!==JSON.stringify(state.profile.directionSuggestion)){state.profile.directionSuggestion=compact;changed=true;}
          } catch { state.profile.directionSuggestion=null; changed=true; }
        }
        state.bossBattles = Array.isArray(state.bossBattles) ? state.bossBattles : [];
        if (!Array.isArray(state.quizSets)) { state.quizSets = []; changed = true; }
        if (!Number.isFinite(Number(state.profile.quizBonusXp))) { state.profile.quizBonusXp = 0; changed = true; }
        if (Number(state.schemaVersion) < 2) { state.schemaVersion = 2; changed = true; }
        state.syncTombstones = (state.syncTombstones || []).map((entry) => {
          const id = entry.id || `${entry.collection}__${encodeURIComponent(entry.itemId)}`;
          const updatedAt = entry.updatedAt || entry.deletedAt;
          if (entry.id !== id || entry.updatedAt !== updatedAt) changed = true;
          return { ...entry, id, updatedAt };
        });
        if (isDemoNamespace && state.profile) {
          changed = changed || state.profile.uid !== 'demo-user' || state.profile.displayName !== '測試者' || state.profile.email !== 'demo@example.test';
          state.profile.uid = 'demo-user';
          state.profile.displayName = '測試者';
          state.profile.email = 'demo@example.test';
        } else if (!isDemoNamespace && (Number(state.userSeedCleanupVersion) || 0) < USER_SEED_CLEANUP_VERSION) {
          changed = removeDemoSeedContent(state);
          state.userSeedCleanupVersion = USER_SEED_CLEANUP_VERSION;
          changed = true;
        }
        if (isDemoNamespace && migrateDemoBossShowcase(state, this.now())) changed = true;
        if (isDemoNamespace && refreshExpiredDemoBoss(state, this.now())) changed = true;
        if (migrateXpRules(state.profile)) changed = true;
        if ((Number(state.profile.achievementRulesVersion) || 0) < ACHIEVEMENT_RULES_VERSION) {
          const previousUnlocks = new Set(state.profile.achievementUnlockIds || []);
          if (state.profile.equippedAchievementId === 'level_100') state.profile.equippedAchievementId = 'boss_defeated_20';
          state.profile.achievementUnlockIds = migrateAchievementUnlocks(state, this.now());
          const retainedUnlocks = new Set(state.profile.achievementUnlockIds);
          if (state.profile.equippedAchievementId && previousUnlocks.has(state.profile.equippedAchievementId) && !retainedUnlocks.has(state.profile.equippedAchievementId)) {
            state.profile.equippedAchievementId = '';
          }
          state.profile.achievementRulesVersion = ACHIEVEMENT_RULES_VERSION;
          changed = true;
        }
        const latestActivity = sortByCreatedAtDescending(state.activityLogs || []).find((log) => log?.undoSnapshot);
        state.activityLogs?.forEach((log) => {
          if (log?.undoSnapshot && log.id !== latestActivity?.id) {
            delete log.undoSnapshot;
            changed = true;
          }
        });
        if (migrateAnalogyReviewSchedule(state)) changed = true;
        if (changed) { this.writeLocalState(state, { throwOnQuota: false }); this.revision += 1; }
        this.memory = structuredClone(state);
        if (!changed) this.persistedRaw = saved;
        this.lastLoadedDate = dateKey(this.now(),state.profile?.timezone||'Asia/Taipei');
        return state;
      } catch (error) {
        if (error instanceof StorageFullError || error?.code === 'STORAGE_FULL') throw error;
        // Fall through to a fresh namespace if saved data is invalid.
      }
    }
    if (!this.memory) this.memory = isDemoNamespace ? createSeedData(this.now()) : createEmptyUserData(this.now());
    this.persistedRaw = saved;
    migrateAnalogyReviewSchedule(this.memory);
    this.lastLoadedDate = dateKey(this.now(),this.memory.profile?.timezone||'Asia/Taipei');
    return structuredClone(this.memory);
  }

  writeLocalState(state, { throwOnQuota = true } = {}) {
    if (!this.storage?.setItem) { this.persistenceMode = 'memory'; return false; }
    try {
      const raw = JSON.stringify(state);
      this.storage.setItem(this.storageKey, raw);
      this.persistedRaw = raw;
      this.persistenceMode = 'local';
      invalidateStorageUsage(this.storage);
      return true;
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        this.persistenceMode = 'memory';
        if (throwOnQuota) return false;
        return false;
      }
      invalidateStorageUsage(this.storage);
      const requiredChars = estimateAdditionalStorageChars(this.storage, this.storageKey, JSON.stringify(state));
      cleanupStorage({ storage: this.storage, aggressive: true, now: this.now(), protectedKeys: this.protectedStorageKeys });
      try {
        const raw = JSON.stringify(state);
        this.storage.setItem(this.storageKey, raw);
        this.persistedRaw = raw;
        this.persistenceMode = 'local';
        invalidateStorageUsage(this.storage);
        return true;
      } catch (retryError) {
        invalidateStorageUsage(this.storage);
        if (isQuotaExceededError(retryError) && throwOnQuota) throw new StorageFullError(retryError, requiredChars);
        if (!isQuotaExceededError(retryError)) { this.persistenceMode = 'memory'; return false; }
        throw new StorageFullError(retryError, requiredChars);
      }
    }
  }

  save(state, options = {}) {
    return this.saveWithSource(state, options.source || 'local');
  }

  saveWithSource(state, source = 'local') {
    const previousState = this.memory ? structuredClone(this.memory) : structuredClone(this.load());
    persistSkillUnlocks(state, previousState, this.now());
    if (source !== 'remote') {
      const updatedAt = this.now().toISOString();
      state.updatedAt = updatedAt;
      state.syncTombstones = Array.isArray(state.syncTombstones) ? state.syncTombstones : [];
      for (const collection of ['attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'quizSets']) {
        const before = new Map((previousState[collection] || []).map((item) => [item.id, item]));
        const after = new Map((state[collection] || []).map((item) => [item.id, item]));
        for (const [id, item] of after) {
          if (JSON.stringify(before.get(id)) !== JSON.stringify(item)) item.updatedAt = updatedAt;
        }
        for (const id of before.keys()) {
          if (after.has(id)) continue;
          if (!state.syncTombstones.some((entry) => entry.collection === collection && entry.itemId === id)) {
            state.syncTombstones.push({ id: `${collection}__${encodeURIComponent(id)}`, collection, itemId: id, deletedAt: updatedAt, updatedAt });
          }
        }
      }
      if (JSON.stringify(previousState.profile) !== JSON.stringify(state.profile)) state.profile.updatedAt = updatedAt;
      for (const [date, value] of Object.entries(state.dailyProgress || {})) {
        if (JSON.stringify(previousState.dailyProgress?.[date]) !== JSON.stringify(value)) value.updatedAt = updatedAt;
      }
    }
    state.profile ||= createProfile(this.now());
    state.bossBattles = Array.isArray(state.bossBattles) ? state.bossBattles : [];
    state.quizSets = Array.isArray(state.quizSets) ? state.quizSets : [];
    state.profile.quizBonusXp = Math.max(0, Number(state.profile.quizBonusXp) || 0);
    state.profile.achievementUnlockIds = Array.isArray(state.profile.achievementUnlockIds) ? state.profile.achievementUnlockIds : [];
    if ((Number(state.profile.achievementRulesVersion) || 0) < ACHIEVEMENT_RULES_VERSION) {
      const previousUnlocks = new Set(state.profile.achievementUnlockIds);
      if (state.profile.equippedAchievementId === 'level_100') state.profile.equippedAchievementId = 'boss_defeated_20';
      state.profile.achievementUnlockIds = migrateAchievementUnlocks(state, this.now());
      const retainedUnlocks = new Set(state.profile.achievementUnlockIds);
      if (state.profile.equippedAchievementId && previousUnlocks.has(state.profile.equippedAchievementId) && !retainedUnlocks.has(state.profile.equippedAchievementId)) {
        state.profile.equippedAchievementId = '';
      }
      state.profile.achievementRulesVersion = ACHIEVEMENT_RULES_VERSION;
    }
    const catalog = getAchievementCatalog(state, this.now());
    const unlockedIds = new Set(state.profile.achievementUnlockIds);
    [...catalog.level, ...catalog.specialty].filter((item) => item.unlocked).forEach((item) => unlockedIds.add(item.id));
    state.profile.achievementUnlockIds = [...unlockedIds];
    if (source !== 'remote' && JSON.stringify(previousState.profile) !== JSON.stringify(state.profile)) state.profile.updatedAt = this.now().toISOString();
    const persisted = this.writeLocalState(state);
    this.memory = structuredClone(state);
    if (!persisted) this.persistenceMode = 'memory';
    this.lastLoadedDate = dateKey(this.now(),state.profile?.timezone||'Asia/Taipei');
    this.revision += 1;
    try { this.saveListener?.(structuredClone(state), this.storageKey, previousState, source); } catch { /* local storage remains authoritative when remote sync is unavailable */ }
    return this.load();
  }

  transact(mutator) {
    const draft = this.load();
    const result = mutator(draft);
    this.save(draft);
    return { state: this.load(), result };
  }

  reset() {
    try { this.storage?.removeItem(this.storageKey); } catch { /* memory fallback */ }
    invalidateStorageUsage(this.storage);
    this.memory = this.storageKey === STORAGE_KEY ? createSeedData(this.now()) : createEmptyUserData(this.now());
    this.persistedRaw = undefined;
    this.lastLoadedDate = '';
    return this.load();
  }

  clear() {
    try { this.storage?.removeItem(this.storageKey); } catch { /* memory fallback */ }
    invalidateStorageUsage(this.storage);
    this.memory = null;
    this.persistedRaw = undefined;
    this.lastLoadedDate = '';
  }
}

export const repository = new MockRepository();
export const DEMO_SESSION_KEY = SESSION_KEY;
export const MOCK_DATA_KEY = STORAGE_KEY;

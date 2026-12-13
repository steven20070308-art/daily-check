import { repository, DEMO_SESSION_KEY, USER_SEED_CLEANUP_VERSION } from '../data/mockRepository.js';
import { isValidTimeZone } from '../domain/date.js';
import { DEFAULT_XP_RULES } from '../domain/xpEngine.js';
import { validateQuizSetRecord } from '../domain/lectureQuiz.js';
import { getAchievementCatalog } from '../domain/achievements.js';

const IMPORT_SNAPSHOT_PREFIX = 'analogy-rpg.import-snapshot.v1.';

export function importSnapshotKey(storageKey) {
  return `${IMPORT_SNAPSHOT_PREFIX}${encodeURIComponent(storageKey || 'demo')}`;
}

export function readImportSnapshot(storageKey, storage = globalThis.localStorage) {
  try {
    const snapshot = JSON.parse(storage?.getItem(importSnapshotKey(storageKey)) || 'null');
    if (snapshot?.version !== 1 || snapshot.storageKey !== storageKey || !snapshot.data || typeof snapshot.data !== 'object') return null;
    return { savedAt: snapshot.savedAt || '', data: structuredClone(snapshot.data) };
  } catch { return null; }
}

export function readImportSnapshotInfo(storageKey, storage = globalThis.localStorage) {
  try {
    const snapshot = JSON.parse(storage?.getItem(importSnapshotKey(storageKey)) || 'null');
    if (snapshot?.version !== 1 || snapshot.storageKey !== storageKey || !snapshot.data || typeof snapshot.data !== 'object') return null;
    return { savedAt: snapshot.savedAt || '' };
  } catch { return null; }
}

export function saveImportSnapshot(storageKey, state, storage = globalThis.localStorage) {
  if (!storageKey || !state || typeof state !== 'object' || !storage?.setItem) throw new Error('無法建立匯入前快照，匯入已取消。');
  try {
    storage?.setItem(importSnapshotKey(storageKey), JSON.stringify({
      version: 1,
      storageKey,
      savedAt: new Date().toISOString(),
      data: state,
    }));
  } catch {
    throw new Error('無法在瀏覽器保存匯入前快照，請先匯出目前資料後再試。');
  }
}

export function clearImportSnapshot(storageKey, storage = globalThis.localStorage) {
  try { storage?.removeItem(importSnapshotKey(storageKey)); } catch { /* Snapshot cleanup is best effort. */ }
}

export function updateProfile(values, dataRepository = repository) {
  if (Object.hasOwn(values, 'weeklyReviewGoal') && typeof values.weeklyReviewGoal !== 'string') {
    throw new Error('下週目標必須是文字。');
  }
  const weeklyReviewGoal = Object.hasOwn(values, 'weeklyReviewGoal')
    ? values.weeklyReviewGoal.trim()
    : undefined;
  if (weeklyReviewGoal !== undefined && weeklyReviewGoal.length > 200) {
    throw new Error('下週目標最多 200 個字。');
  }
  return dataRepository.transact((state) => {
    if (values.timezone && !isValidTimeZone(values.timezone)) throw new Error('請選擇有效的時區。');
    if (values.reminderTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.reminderTime)) throw new Error('提醒時間格式不正確。');
    if (Object.hasOwn(values, 'equippedAchievementId')) {
      const catalog = getAchievementCatalog(state);
      const bossTitleOwned = (state.bossBattles || []).some((boss) => boss.status === 'defeated' && values.equippedAchievementId === `boss-title:${boss.id}`);
      const owned = bossTitleOwned || [...catalog.specialty, ...catalog.level].some((item) => item.id === values.equippedAchievementId && item.unlocked);
      if (values.equippedAchievementId && !owned) throw new Error('只能裝備已解鎖的稱號。');
    }
    state.profile = {
      ...state.profile,
      timezone: values.timezone || state.profile.timezone,
      reminderTime: values.reminderTime ?? state.profile.reminderTime,
      reminderEnabled: values.reminderEnabled ?? state.profile.reminderEnabled,
      ...(Object.hasOwn(values, 'equippedAchievementId') ? { equippedAchievementId: values.equippedAchievementId || '' } : {}),
      ...(Object.hasOwn(values, 'onboardingDismissedAt') ? { onboardingDismissedAt: values.onboardingDismissedAt || '' } : {}),
      ...(weeklyReviewGoal !== undefined ? { weeklyReviewGoal } : {}),
      xpRules: {
        ...state.profile.xpRules,
        ...(values.xpRules || {}),
        difficultyBonus: { ...state.profile.xpRules.difficultyBonus, ...(values.xpRules?.difficultyBonus || {}) },
      },
      decayDefaults: { ...state.profile.decayDefaults, ...(values.decayDefaults || {}) },
      updatedAt: new Date().toISOString(),
    };
  }).state;
}

export function exportUserData(state) {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    formatVersion: 1,
    data: state,
  }, null, 2);
}

export function prepareUserDataImport(contents, currentState) {
  let payload;
  try { payload = JSON.parse(contents); } catch { throw new Error('JSON 檔案格式無法讀取。'); }
  if (!payload || payload.formatVersion !== 1 || !payload.data || typeof payload.data !== 'object') {
    throw new Error('這不是喻見支援的 JSON 備份檔。');
  }
  const imported = payload.data;
  const collections = ['attributes', 'skills', 'analogies', 'quests', 'activityLogs'];
  if (!imported.profile || typeof imported.profile !== 'object'
    || collections.some((key) => !Array.isArray(imported[key]))
    || (imported.dailyProgress !== undefined && (!imported.dailyProgress || typeof imported.dailyProgress !== 'object' || Array.isArray(imported.dailyProgress)))) {
    throw new Error('備份資料結構不完整，未匯入任何資料。');
  }
  if (imported.profile.weeklyReviewGoal !== undefined
    && (typeof imported.profile.weeklyReviewGoal !== 'string' || imported.profile.weeklyReviewGoal.length > 200)) {
    throw new Error('備份中的下週目標格式不正確（最多 200 個字），未匯入任何資料。');
  }
  if (imported.analogies.some((card) => typeof card?.concept !== 'string' || !card.concept.trim())
    || imported.quests.some((quest) => typeof quest?.title !== 'string' || !quest.title.trim())) {
    throw new Error('備份中的類比卡缺少知識點，或任務缺少標題；未匯入任何資料。');
  }
  const rules = imported.profile.xpRules;
  const decay = imported.profile.decayDefaults;
  const xpFields = ['baseXp', 'durationStepMinutes', 'durationStepXp', 'durationCap', 'streakBonusPerDay', 'streakBonusCap', 'analogyVerificationXp', 'levelStepXp'];
  if (!isValidTimeZone(imported.profile.timezone)
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(imported.profile.reminderTime || '')
    || !rules || typeof rules !== 'object'
    || (rules.baseXpBlockMinutes !== undefined && !Number.isFinite(Number(rules.baseXpBlockMinutes)))
    || (rules.baseXpBlockCap !== undefined && !Number.isFinite(Number(rules.baseXpBlockCap)))
    || (rules.dailyXpSoftCap !== undefined && !Number.isFinite(Number(rules.dailyXpSoftCap)))
    || (rules.dailyXpOverCapMultiplier !== undefined && !Number.isFinite(Number(rules.dailyXpOverCapMultiplier)))
    || xpFields.some((key) => !Number.isFinite(Number(rules[key])))
    || !rules.difficultyBonus || !['easy', 'medium', 'hard'].every((key) => Number.isFinite(Number(rules.difficultyBonus[key])))
    || !decay || typeof decay !== 'object'
    || !['decayDays', 'warningDays', 'dailyLoss', 'floor'].every((key) => Number.isFinite(Number(decay[key])))
    || collections.some((key) => imported[key].some((item) => !item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id.trim()))) {
    throw new Error('備份內容的設定或資料項目不完整，未匯入任何資料。');
  }
  if (Number(rules.durationStepMinutes) <= 0 || Number(rules.levelStepXp) <= 0) {
    throw new Error('備份中的 XP 規則數值無效，未匯入任何資料。');
  }
  if (rules.baseXpBlockMinutes !== undefined && Number(rules.baseXpBlockMinutes) <= 0) {
    throw new Error('備份中的 XP 規則數值無效，未匯入任何資料。');
  }
  if (rules.baseXpBlockCap !== undefined && Number(rules.baseXpBlockCap) <= 0) {
    throw new Error('備份中的 XP 規則數值無效，未匯入任何資料。');
  }
  if ((rules.dailyXpSoftCap !== undefined && Number(rules.dailyXpSoftCap) <= 0)
    || (rules.dailyXpOverCapMultiplier !== undefined && (Number(rules.dailyXpOverCapMultiplier) < 0 || Number(rules.dailyXpOverCapMultiplier) > 1))) {
    throw new Error('備份中的 XP 規則數值無效，未匯入任何資料。');
  }
  if (imported.profile.bossBattleRepairVersion !== undefined
    && (!Number.isInteger(Number(imported.profile.bossBattleRepairVersion))
      || Number(imported.profile.bossBattleRepairVersion) < 0 || Number(imported.profile.bossBattleRepairVersion) > 1)) {
    throw new Error('備份中的 Boss 修復版本無效，未匯入任何資料。');
  }
  const identity = currentState?.profile || {};
  const safeData = structuredClone(imported);
  safeData.quizSets = Array.isArray(imported.quizSets) ? imported.quizSets : [];
  if (safeData.quizSets.some((quizSet) => !validateQuizSetRecord(quizSet))) {
    throw new Error('備份中的講義測驗資料格式不正確，未匯入任何資料。');
  }
  safeData.profile.xpRules = {
    ...DEFAULT_XP_RULES,
    ...safeData.profile.xpRules,
    difficultyBonus: { ...DEFAULT_XP_RULES.difficultyBonus, ...(safeData.profile.xpRules.difficultyBonus || {}) },
  };
  safeData.profile = {
    ...safeData.profile,
    weeklyReviewGoal: String(safeData.profile.weeklyReviewGoal || '').trim(),
    uid: identity.uid || '',
    displayName: identity.displayName || '',
    email: identity.email || '',
    photoURL: identity.photoURL || '',
    // One-time repairs belong to the current account, not an older backup.
    // Restoring a backup must not make completed migrations run again.
    bossBattleRepairVersion: Math.max(
      Number(identity.bossBattleRepairVersion) || 0,
      Number(safeData.profile.bossBattleRepairVersion) || 0,
    ),
  };
  safeData.dailyProgress ||= {};
  safeData.bossBattles = Array.isArray(safeData.bossBattles) ? safeData.bossBattles : [];
  if (safeData.bossBattles.some((boss) => !boss || typeof boss !== 'object' || Array.isArray(boss)
    || typeof boss.id !== 'string' || !boss.id.trim()
    || typeof boss.name !== 'string' || boss.name.length > 120
    || !Array.isArray(boss.cardIds) || boss.cardIds.length === 0 || boss.cardIds.length > 500
    || !Array.isArray(boss.lectures) || boss.lectures.length > 20
    || !/^\d{4}-\d{2}-\d{2}$/.test(boss.deadline || '')
    || !['active', 'defeated', 'retreated', 'abandoned'].includes(boss.status)
    || !boss.hits || typeof boss.hits !== 'object' || Array.isArray(boss.hits))) {
    throw new Error('備份中的 Boss 戰資料不完整，未匯入任何資料。');
  }
  const analogyIds = new Set(safeData.analogies.map((card) => card.id));
  if (safeData.bossBattles.some((boss) => boss.cardIds.some((id) => typeof id !== 'string' || !analogyIds.has(id)))) {
    throw new Error('備份中的 Boss 戰引用了不存在的類比卡，未匯入任何資料。');
  }
  if (safeData.profile.bossBonusXp !== undefined
    && (!Number.isFinite(Number(safeData.profile.bossBonusXp)) || Number(safeData.profile.bossBonusXp) < 0)) {
    throw new Error('備份中的 Boss XP 數值無效，未匯入任何資料。');
  }
  safeData.profile.bossBonusXp = Number(safeData.profile.bossBonusXp) || 0;
  if (safeData.profile.quizBonusXp !== undefined
    && (!Number.isFinite(Number(safeData.profile.quizBonusXp)) || Number(safeData.profile.quizBonusXp) < 0)) {
    throw new Error('備份中的講義測驗 XP 數值無效，未匯入任何資料。');
  }
  safeData.profile.quizBonusXp = Number(safeData.profile.quizBonusXp) || 0;
  // Imported backups may intentionally contain demo seed records. Mark the
  // current cleanup migration as complete so MockRepository.load() does not
  // mistake those imported records for disposable starter content.
  safeData.userSeedCleanupVersion = USER_SEED_CLEANUP_VERSION;
  return safeData;
}

export function importUserData(contents, currentState, dataRepository = repository) {
  const prepared = prepareUserDataImport(contents, currentState);
  dataRepository.save(prepared);
  return prepared;
}

export function restoreImportSnapshot(storageKey, dataRepository = repository, storage = globalThis.localStorage) {
  if (dataRepository.storageKey !== storageKey) throw new Error('目前資料空間已變更，請重新整理後再試。');
  const snapshot = readImportSnapshot(storageKey, storage);
  if (!snapshot) throw new Error('找不到可還原的匯入前快照。');
  if (!snapshot.data.profile || !Array.isArray(snapshot.data.analogies) || !Array.isArray(snapshot.data.quests)) {
    throw new Error('匯入前快照資料不完整，無法還原。');
  }
  const restored = dataRepository.save(snapshot.data);
  clearImportSnapshot(storageKey, storage);
  return restored;
}

export function deleteDemoAccount(storage = globalThis.localStorage) {
  repository.clear();
  try { storage?.removeItem(DEMO_SESSION_KEY); } catch { /* mock session fallback */ }
}

export function resetDemoData() {
  return repository.reset();
}

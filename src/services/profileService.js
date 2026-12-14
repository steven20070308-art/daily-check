import { repository, DEMO_SESSION_KEY, MOCK_DATA_KEY, USER_SEED_CLEANUP_VERSION } from '../data/mockRepository.js';
import { isValidTimeZone } from '../domain/date.js';
import { clampXpRules, clampXpValue, DEFAULT_XP_RULES, getXpRuleAdjustments, MAX_ACTIVITY_MINUTES, XP_RULE_LIMITS, validateXpRules } from '../domain/xpEngine.js';
import { validateQuizSetRecord } from '../domain/lectureQuiz.js';
import { getAchievementCatalog } from '../domain/achievements.js';
import { t } from '../domain/localization.js';
import { cleanupStorage, estimateAdditionalStorageChars, invalidateStorageUsage, writeStorageBackup } from './storageMaintenance.js';
import { isQuotaExceededError, StorageFullError } from '../data/mockRepository.js';
import { cleanLearnerProfile, parseDirectionSuggestion, serializeDirectionSuggestion, serializeLearnerProfile, validateDirectionSuggestion } from '../domain/directionSuggestion.js';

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
    writeStorageBackup(storage,importSnapshotKey(storageKey),{
      version: 1,
      storageKey,
      data: state,
    });
  } catch (error) {
    if (isQuotaExceededError(error)) {
      cleanupStorage({storage,aggressive:true});
      try {
        writeStorageBackup(storage,importSnapshotKey(storageKey),{version:1,storageKey,data:state});
        return;
      } catch (retryError) {
        if (isQuotaExceededError(retryError)) {
          const requiredChars = retryError.requiredChars || estimateAdditionalStorageChars(storage, importSnapshotKey(storageKey), { version:1, storageKey, data:state, savedAt:new Date().toISOString() });
          throw new StorageFullError(retryError, requiredChars);
        }
        throw new Error('無法在瀏覽器保存匯入前快照，請先匯出目前資料後再試。',{cause:retryError});
      }
    }
    throw new Error('無法在瀏覽器保存匯入前快照，請先匯出目前資料後再試。');
  }
}

export function clearImportSnapshot(storageKey, storage = globalThis.localStorage) {
  try { storage?.removeItem(importSnapshotKey(storageKey)); } catch { /* Snapshot cleanup is best effort. */ }
  invalidateStorageUsage(storage);
}

export function findDecayWarningConflicts(warningDays, skills = [], globalDecayDays = Infinity) {
  const warning = Number(warningDays);
  return (Array.isArray(skills) ? skills : [])
    .filter((skill) => skill && !skill.archived)
    .map((skill) => ({ name: String(skill.name || '未命名技能'), days: Number(skill.decayDays ?? globalDecayDays) }))
    .filter((skill) => Number.isFinite(skill.days) && skill.days <= warning);
}

export function validateDecayDefaults(decayDefaults, skills = []) {
  const warningDays = Number(decayDefaults?.warningDays);
  const decayDays = Number(decayDefaults?.decayDays);
  if (!Number.isFinite(warningDays) || !Number.isFinite(decayDays) || warningDays < 0 || decayDays <= warningDays) {
    throw new Error(`警告天數必須小於衰減天數（目前衰減天數為 ${Number.isFinite(decayDays) ? decayDays : 0} 天）`);
  }
  const conflicts = findDecayWarningConflicts(warningDays, skills, decayDays);
  if (conflicts.length) {
    const shown = conflicts.slice(0, 3).map(({ name, days }) => `「${name}」目前為 ${days} 天`);
    if (conflicts.length > 3) shown.push(`等 ${conflicts.length - 3} 項`);
    const error = new Error(`警告天數必須小於所有技能的衰減天數；${shown.join('；')}。`);
    error.code = 'DECAY_SKILL_WARNING_CONFLICT';
    error.conflicts = conflicts;
    throw error;
  }
}

export function updateProfile(values, dataRepository = repository) {
  const learnerProfile = Object.hasOwn(values, 'learnerProfile') ? serializeLearnerProfile(validateLearnerProfile(values.learnerProfile)) : undefined;
  const directionSuggestion = Object.hasOwn(values, 'directionSuggestion') ? validateStoredDirectionSuggestion(values.directionSuggestion) : undefined;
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
    const xpRules = {
      ...state.profile.xpRules,
      ...(values.xpRules || {}),
      difficultyBonus: { ...state.profile.xpRules.difficultyBonus, ...(values.xpRules?.difficultyBonus || {}) },
    };
    if (Object.hasOwn(values, 'xpRules')) validateXpRules(xpRules);
    const decayDefaults = { ...state.profile.decayDefaults, ...(values.decayDefaults || {}) };
    if (Object.hasOwn(values, 'decayDefaults')) validateDecayDefaults(decayDefaults, state.skills);
    state.profile = {
      ...state.profile,
      timezone: values.timezone || state.profile.timezone,
      reminderTime: values.reminderTime ?? state.profile.reminderTime,
      reminderEnabled: values.reminderEnabled ?? state.profile.reminderEnabled,
      ...(Object.hasOwn(values, 'equippedAchievementId') ? { equippedAchievementId: values.equippedAchievementId || '' } : {}),
      ...(Object.hasOwn(values, 'onboardingDismissedAt') ? { onboardingDismissedAt: values.onboardingDismissedAt || '' } : {}),
      ...(weeklyReviewGoal !== undefined ? { weeklyReviewGoal } : {}),
      ...(learnerProfile !== undefined ? { learnerProfile } : {}),
      ...(directionSuggestion !== undefined ? { directionSuggestion } : {}),
      xpRules,
      decayDefaults,
      updatedAt: new Date().toISOString(),
    };
  }).state;
}

export function validateLearnerProfile(value) {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('學習方向問卷格式不正確。');
  if(value.updatedAt!==undefined&&(typeof value.updatedAt!=='string'||value.updatedAt.length>40))throw new Error('學習方向問卷更新時間格式不正確。');
  const profileKeys=typeof value.fieldsJson==='string'?['updatedAt','fieldsJson']:['updatedAt','fields'];
  if(Object.keys(value).some((key)=>!profileKeys.includes(key)))throw new Error('學習方向問卷包含不支援的欄位。');
  const source=(()=>{
    if(typeof value.fieldsJson==='string') {
      if(value.fieldsJson.length>4000)throw new Error('學習方向問卷資料超過允許大小。');
      try { return JSON.parse(value.fieldsJson); } catch { throw new Error('學習方向問卷格式不正確。'); }
    }
    return value.fields&&typeof value.fields==='object'&&!Array.isArray(value.fields)?value.fields:value;
  })();
  const allowedKeys=['ageRange','identity','education','workArea','interests','goals','goalNote','improvement','weeklyTime','learningStyles','other'];
  if(Object.keys(source).some((key)=>!allowedKeys.includes(key))) throw new Error('學習方向問卷包含不支援的欄位。');
  for(const [key,field] of Object.entries(source)) {
    if(!field||typeof field!=='object'||Array.isArray(field)||!Object.hasOwn(field,'value')||Object.keys(field).some((name)=>!['value','includeInAi'].includes(name))||('includeInAi' in field&&typeof field.includeInAi!=='boolean')) throw new Error('學習方向問卷欄位格式不正確。');
    const arrayField=['interests','goals','learningStyles'].includes(key);
    if(arrayField ? !Array.isArray(field.value) || field.value.some((item)=>typeof item!=='string') : typeof field.value!=='string') throw new Error('學習方向問卷答案格式不正確。');
  }
  const cleaned = cleanLearnerProfile({fields:source,updatedAt:value.updatedAt});
  const allowed = {
    ageRange:['under18','18-22','23-29','30-39','40-49','50plus'],
    identity:['secondary','university','graduate','employed','job-seeking','other'],
    weeklyTime:['under1','1-3','3-7','7plus'],
    goals:['exam','certificate','career','grades','hobby','habit','other'],
    learningStyles:['video','reading','hands-on','discussion','quiz'],
  };
  for (const [key, choices] of Object.entries(allowed)) {
    const answer = cleaned.fields[key]?.value;
    const values=Array.isArray(answer)?answer:(answer?[answer]:[]);
    if (values.some((item)=>!choices.includes(item))) throw new Error('學習方向問卷的選項不正確。');
  }
  if (JSON.stringify(cleaned.fields).length > 4000) throw new Error('學習方向問卷資料超過允許大小。');
  return cleaned;
}

export function validateStoredDirectionSuggestion(value) {
  if (value === null) return null;
  const cleaned=parseDirectionSuggestion(value);
  if(!cleaned)throw new Error('學習方向建議格式不正確。');
  return serializeDirectionSuggestion({
    ...cleaned,
    content:validateDirectionSuggestion(cleaned.content),
  });
}

export function exportUserData(state) {
  const exportState=structuredClone(state);
  if(exportState.profile.learnerProfile!=null)exportState.profile.learnerProfile=serializeLearnerProfile(validateLearnerProfile(exportState.profile.learnerProfile));
  if(exportState.profile.directionSuggestion!=null)exportState.profile.directionSuggestion=validateStoredDirectionSuggestion(exportState.profile.directionSuggestion);
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    formatVersion: 1,
    data: exportState,
  }, null, 2);
}

export function getXpImportAdjustments(contents) {
  const payload = typeof contents === 'string' ? JSON.parse(contents) : contents;
  const data = payload?.data || payload;
  const adjustments = [];
  for (const adjustment of getXpRuleAdjustments(data?.profile?.xpRules || {})) {
    adjustments.push({ type: 'rule', key: adjustment.key, original: adjustment.original, value: adjustment.value });
  }
  for (const quest of data?.quests || []) {
    const original = Number(quest?.baseXp);
    const range = XP_RULE_LIMITS.taskBaseXp;
    if (quest?.baseXp !== undefined && Number.isFinite(original) && original >= 0 && (original < range.min || original > range.max)) {
      adjustments.push({ type: 'quest', questTitle: String(quest.title || ''), original, value: clampXpValue(original, 'taskBaseXp') });
    }
  }
  return adjustments;
}

export function formatXpImportAdjustmentPreview(adjustments, language = 'zh-TW') {
  if (!adjustments?.length) return '';
  const labels = {
    baseXp: ['新任務預設 XP', 'Default XP for new tasks'],
    baseXpBlockMinutes: ['基礎 XP 時間段', 'Base XP block duration'],
    baseXpBlockCap: ['基礎 XP 段數上限', 'Base XP block cap'],
    durationStepMinutes: ['時長加成時間段', 'Duration bonus interval'],
    durationStepXp: ['每段時長加成 XP', 'XP per duration step'],
    durationCap: ['時長加成 XP 上限', 'Duration bonus cap'],
    dailyXpSoftCap: ['每日 XP 軟上限', 'Daily XP soft cap'],
    dailyXpOverCapMultiplier: ['超額 XP 比例', 'Over-cap XP multiplier'],
    streakBonusPerDay: ['每日連續練習加成', 'Daily streak bonus'],
    streakBonusCap: ['連續練習加成上限', 'Streak bonus cap'],
    analogyVerificationXp: ['類比驗證 XP', 'Analogy verification XP'],
    levelStepXp: ['每級 XP 步距', 'XP per level'],
    'difficultyBonus.easy': ['簡單難度加成', 'Easy difficulty bonus'],
    'difficultyBonus.medium': ['中等難度加成', 'Medium difficulty bonus'],
    'difficultyBonus.hard': ['困難難度加成', 'Hard difficulty bonus'],
  };
  const preview = adjustments.slice(0, 5).map((adjustment) => {
    if (adjustment.type === 'quest') return t('xp-import-task-adjustment', { title: adjustment.questTitle, from: adjustment.original, to: adjustment.value }, language);
    const label = labels[adjustment.key]?.[language === 'en' ? 1 : 0] || adjustment.key;
    return t('xp-import-rule-adjustment', { label, from: adjustment.original, to: adjustment.value }, language);
  });
  if (adjustments.length > 5) preview.push(t('xp-import-adjustment-more', { n: adjustments.length - 5 }, language));
  return `${t('xp-import-adjustment-heading', {}, language)} ${preview.join(language === 'en' ? '; ' : '；')}`;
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
  if (Object.hasOwn(imported.profile, 'learnerProfile')) validateLearnerProfile(imported.profile.learnerProfile);
  if (Object.hasOwn(imported.profile, 'directionSuggestion')) validateStoredDirectionSuggestion(imported.profile.directionSuggestion);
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
    || (rules.baseXpBlockMinutes !== undefined && (typeof rules.baseXpBlockMinutes !== 'number' || !Number.isFinite(rules.baseXpBlockMinutes)))
    || (rules.baseXpBlockCap !== undefined && (typeof rules.baseXpBlockCap !== 'number' || !Number.isFinite(rules.baseXpBlockCap)))
    || (rules.dailyXpSoftCap !== undefined && (typeof rules.dailyXpSoftCap !== 'number' || !Number.isFinite(rules.dailyXpSoftCap)))
    || (rules.dailyXpOverCapMultiplier !== undefined && (typeof rules.dailyXpOverCapMultiplier !== 'number' || !Number.isFinite(rules.dailyXpOverCapMultiplier)))
    || xpFields.some((key) => typeof rules[key] !== 'number' || !Number.isFinite(rules[key]))
    || !rules.difficultyBonus || !['easy', 'medium', 'hard'].every((key) => typeof rules.difficultyBonus[key] === 'number' && Number.isFinite(rules.difficultyBonus[key]))
    || !decay || typeof decay !== 'object'
    || !['decayDays', 'warningDays', 'dailyLoss', 'floor'].every((key) => Number.isFinite(Number(decay[key])))
    || collections.some((key) => imported[key].some((item) => !item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id.trim()))) {
    throw new Error('備份內容的設定或資料項目不完整，未匯入任何資料。');
  }
  if (Number(decay.warningDays) < 0 || Number(decay.decayDays) <= Number(decay.warningDays)
    || findDecayWarningConflicts(decay.warningDays, imported.skills, decay.decayDays).length) {
    throw new Error('備份中的技能衰減設定無效（警告天數必須小於所有技能的衰減天數），未匯入任何資料。');
  }
  const xpNumericValues = [
    ...xpFields.map((key) => rules?.[key]),
    rules?.baseXpBlockMinutes, rules?.baseXpBlockCap, rules?.dailyXpSoftCap, rules?.dailyXpOverCapMultiplier,
    ...['easy', 'medium', 'hard'].map((key) => rules?.difficultyBonus?.[key]),
  ].filter((value) => value !== undefined);
  if (xpNumericValues.some((value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
    throw new Error('備份中的 XP 規則數值無效（須為非負數字），未匯入任何資料。');
  }
  for (const quest of imported.quests) {
    if (quest.baseXp === undefined) continue;
    const numeric = quest.baseXp;
    if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric < 0) throw new Error('備份中的任務基礎 XP 數值無效（須為非負數字），未匯入任何資料。');
  }
  if (imported.profile.bossBattleRepairVersion !== undefined
    && (!Number.isInteger(Number(imported.profile.bossBattleRepairVersion))
      || Number(imported.profile.bossBattleRepairVersion) < 0 || Number(imported.profile.bossBattleRepairVersion) > 1)) {
    throw new Error('備份中的 Boss 修復版本無效，未匯入任何資料。');
  }
  const identity = currentState?.profile || {};
  const safeData = structuredClone(imported);
  safeData.quizSets = Array.isArray(imported.quizSets) ? imported.quizSets : [];
  const validNonnegativeNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (safeData.skills.some((skill) => !validNonnegativeNumber(skill.totalXp))) {
    throw new Error('備份中的技能 XP 數值無效（不可為負數），未匯入任何資料。');
  }
  if (safeData.activityLogs.some((log) => !validNonnegativeNumber(log.xpGained))) {
    throw new Error('備份中的練習紀錄 XP 數值無效（不可為負數），未匯入任何資料。');
  }
  if (safeData.activityLogs.some((log) => !validNonnegativeNumber(log.durationMin) || log.durationMin > MAX_ACTIVITY_MINUTES)) {
    throw new Error(`備份中的練習紀錄時間無效（須為 0 到 ${MAX_ACTIVITY_MINUTES} 分鐘），未匯入任何資料。`);
  }
  if (safeData.quizSets.some((quizSet) => (quizSet?.attempts || []).some((attempt) => !validNonnegativeNumber(attempt?.xpGained)))) {
    throw new Error('備份中的講義測驗 XP 數值無效（不可為負數），未匯入任何資料。');
  }
  if (safeData.quizSets.some((quizSet) => !validateQuizSetRecord(quizSet))) {
    throw new Error('備份中的講義測驗資料格式不正確，未匯入任何資料。');
  }
  if ((Array.isArray(imported.bossBattles) ? imported.bossBattles : []).some((boss) => !validNonnegativeNumber(boss?.rewardXp))) {
    throw new Error('備份中的 Boss 獎勵 XP 數值無效（不可為負數），未匯入任何資料。');
  }
  for (const [field, label] of [['bossBonusXp', 'Boss'], ['quizBonusXp', '講義測驗']]) {
    if (safeData.profile[field] !== undefined && !validNonnegativeNumber(safeData.profile[field])) {
      throw new Error(`備份中的${label} XP 數值無效（不可為負數），未匯入任何資料。`);
    }
  }
  safeData.profile.xpRules = clampXpRules({
    ...DEFAULT_XP_RULES,
    ...safeData.profile.xpRules,
    difficultyBonus: { ...DEFAULT_XP_RULES.difficultyBonus, ...(safeData.profile.xpRules.difficultyBonus || {}) },
  });
  for (const quest of safeData.quests) {
    if (quest.baseXp !== undefined) quest.baseXp = clampXpValue(quest.baseXp, 'taskBaseXp');
  }
  safeData.profile = {
    ...safeData.profile,
    weeklyReviewGoal: String(safeData.profile.weeklyReviewGoal || '').trim(),
    ...(Object.hasOwn(safeData.profile,'learnerProfile') ? { learnerProfile:safeData.profile.learnerProfile===null?null:serializeLearnerProfile(validateLearnerProfile(safeData.profile.learnerProfile)) } : {}),
    ...(Object.hasOwn(safeData.profile,'directionSuggestion') ? { directionSuggestion:validateStoredDirectionSuggestion(safeData.profile.directionSuggestion) } : {}),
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
  if (safeData.profile.equippedAchievementId === 'level_100') safeData.profile.equippedAchievementId = 'boss_defeated_20';
  if (Array.isArray(safeData.profile.achievementUnlockIds) && safeData.profile.achievementUnlockIds.includes('level_100')) {
    safeData.profile.achievementUnlockIds = [...new Set(safeData.profile.achievementUnlockIds.filter((id) => id !== 'level_100').concat('boss_defeated_20'))];
  }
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

export function deleteDemoAccount(storage = globalThis.localStorage, dataRepository = repository) {
  clearImportSnapshot(MOCK_DATA_KEY, storage);
  dataRepository.clear();
  try { storage?.removeItem(DEMO_SESSION_KEY); } catch { /* mock session fallback */ }
}

export function resetDemoData(storage = globalThis.localStorage, dataRepository = repository) {
  clearImportSnapshot(MOCK_DATA_KEY, storage);
  return dataRepository.reset();
}

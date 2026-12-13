import { repository } from '../data/mockRepository.js';
import { dateKey, shiftDateKey } from '../domain/date.js';
import { calculateXp, getLevel, MAX_ACTIVITY_MINUTES } from '../domain/xpEngine.js';
import { nextWeeklyDueDate } from './questService.js';
import { getAvailableSkills } from '../domain/skillUnlocks.js';
import { getDailyQuizXpBefore } from '../domain/lectureQuiz.js';

export const MAX_DAILY_ACTIVITY_MINUTES = 24 * 60;

const SKILL_UNDO_FIELDS = ['totalXp', 'lastActiveAt', 'activityScore', 'activityStatus'];
const ANALOGY_UNDO_FIELDS = ['status', 'verifiedCount', 'firstVerifiedAt', 'verificationNote', 'verificationRewardGranted', 'reviewIntervalDays', 'nextReviewAt', 'lastReviewedAt', 'lastRecallRating', 'lastRecallAnswer', 'reviewCount', 'reviewStats'];
const QUEST_UNDO_FIELDS = ['status', 'completionCount', 'lastCompletedAt', 'dueAt'];

function snapshotFields(item, fields) {
  return Object.fromEntries(fields.map((key) => [key, {
    exists: Object.hasOwn(item, key),
    value: Object.hasOwn(item, key) ? structuredClone(item[key]) : null,
  }]));
}

function matchesSnapshot(item, snapshot) {
  return Object.entries(snapshot).every(([key, entry]) => Object.hasOwn(item, key) === entry.exists
    && (!entry.exists || JSON.stringify(item[key]) === JSON.stringify(entry.value)));
}

function restoreSnapshot(item, snapshot) {
  for (const [key, entry] of Object.entries(snapshot)) {
    if (entry.exists) item[key] = structuredClone(entry.value);
    else delete item[key];
  }
}

export function getLatestActivityLog(logs = []) {
  const undoable = logs.filter((item) => item?.undoSnapshot);
  return (undoable.length ? undoable : logs).reduce((latest, item) => {
    if (!latest) return item;
    const itemTime = Date.parse(item.createdAt || item.updatedAt || '') || 0;
    const latestTime = Date.parse(latest.createdAt || latest.updatedAt || '') || 0;
    return itemTime > latestTime ? item : latest;
  }, null);
}

function withoutSyncMetadata(value) {
  if (Array.isArray(value)) return value.map(withoutSyncMetadata);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== 'updatedAt' && key !== 'ownerUid')
    .map(([key, item]) => [key, withoutSyncMetadata(item)]));
}

export function createActivity(values, now = new Date(), dataRepository = repository) {
  const durationMin = Number(values.durationMin);
  if (!Number.isInteger(durationMin) || durationMin <= 0) throw new Error('實際練習時間請填寫大於 0 的整數分鐘。');
  if (durationMin > MAX_ACTIVITY_MINUTES) throw new Error(`單筆練習時間不可超過 ${MAX_ACTIVITY_MINUTES} 分鐘。`);
  if (!values.questId && !values.analogyId) throw new Error('請選擇一項任務，或選擇類比卡直接記錄驗證。');
  const directAnalogyEnabled = values.directAnalogy === true || values.directAnalogy === 'true' || values.directAnalogy === 'on';
  if (!values.questId && values.analogyId && !directAnalogyEnabled) throw new Error('請在類比驗證區勾選「直接記錄類比驗證」，或選擇一項任務。');
  const verificationType = String(values.verificationType || '').trim();
  const verificationEvidence = String(values.verificationEvidence || '').trim();
  if (verificationType === 'other') throw new Error('請填寫自訂驗證方式。');
  if (values.analogyId && !verificationType) throw new Error('使用類比卡時請選擇驗證方式。');
  if (values.analogyId && !verificationEvidence) throw new Error('類比驗證需要填寫證據摘要。');
  return dataRepository.transact((state) => {
    const quest = values.questId ? state.quests.find((item) => item.id === values.questId) : null;
    if (values.questId && !quest) throw new Error('找不到這項任務。');
    if (quest?.status === 'archived') throw new Error('封存的任務無法新增練習紀錄。');
    const analogy = values.analogyId ? state.analogies.find((item) => item.id === values.analogyId) : null;
    if (values.analogyId && !analogy) throw new Error('找不到選取的類比卡。');
    if (analogy?.status === 'archived') throw new Error('封存的類比卡無法用於新的練習紀錄。');
    if (verificationType && analogy?.status === 'draft') throw new Error('請先確認並整理類比草稿，再記錄驗證。');
    const availableSkills = getAvailableSkills(state);
    const skillId = quest?.skillId || values.skillId || analogy?.skillIds?.find((id) => availableSkills.some((skill) => skill.id === id));
    const skill = state.skills.find((item) => item.id === skillId);
    const taskBoundArchivedSkill = Boolean(quest && quest.status !== 'archived' && quest.skillId === skill?.id && skill?.archived);
    if (!skill || (!taskBoundArchivedSkill && !getAvailableSkills(state).some((item) => item.id === skill.id))) throw new Error('請先選擇已解鎖技能，或將類比卡連結至可用技能。');
    if (!quest && analogy && !analogy.skillIds?.includes(skill.id)) throw new Error('直接驗證時，請選擇這張類比卡已關聯的技能。');
    const localDate = dateKey(now, state.profile.timezone);
    const minutesToday = state.activityLogs
      .filter((log) => log.localDate === localDate)
      .reduce((sum, log) => sum + (Number(log.durationMin) || 0), 0);
    if (minutesToday + durationMin > MAX_DAILY_ACTIVITY_MINUTES) {
      throw new Error('每日練習時間不可超過 24 小時。');
    }
    const skillBefore = snapshotFields(skill, SKILL_UNDO_FIELDS);
    const analogyBefore = analogy && verificationType ? snapshotFields(analogy, ANALOGY_UNDO_FIELDS) : null;
    const questBefore = quest && values.markComplete ? snapshotFields(quest, QUEST_UNDO_FIELDS) : null;
    const progressBefore = Object.hasOwn(state.dailyProgress, localDate)
      ? { exists: true, value: structuredClone(state.dailyProgress[localDate]) }
      : { exists: false, value: null };
    const xpQuest = quest || { baseXp: 0, difficulty: 'easy' };
    const quizXpToday = getDailyQuizXpBefore(state.quizSets || [], [], localDate, state.profile.timezone);
    const { totalXp, breakdown, xpRuleSnapshot } = calculateXp({ quest: xpQuest, durationMinutes: durationMin, logs: state.activityLogs, analogy, verificationType, preferences: state.profile, now, dailyBonusXp:quizXpToday });
    const completedOverdue = Boolean(values.markComplete && quest?.dueAt && quest.dueAt < localDate);
    const log = {
      id: `log-${globalThis.crypto?.randomUUID?.() || Date.now()}`,
      questId: quest?.id || '',
      skillId: skill.id,
      analogyId: analogy?.id || '',
      durationMin,
      result: String(values.result || '').trim(),
      reflection: String(values.reflection || '').trim(),
      verificationType,
      verificationEvidence,
      taskCompleted: Boolean(quest && values.markComplete),
      completedOverdue,
      xpGained: totalXp,
      xpBreakdown: breakdown,
      xpRuleSnapshot,
      localDate,
      createdAt: now.toISOString(),
    };
    state.activityLogs.forEach((existingLog) => { delete existingLog.undoSnapshot; });
    state.activityLogs.unshift(log);
    skill.totalXp = (Number(skill.totalXp) || 0) + totalXp;
    skill.lastActiveAt = now.toISOString();
    skill.activityScore = 100;
    skill.activityStatus = 'active';
    if (analogy && values.verificationType) {
      if (analogy.status !== 'verified' && !analogy.firstVerifiedAt) analogy.firstVerifiedAt = now.toISOString();
      analogy.verifiedCount = (Number(analogy.verifiedCount) || 0) + 1;
      analogy.status = 'verified';
      if (!analogy.nextReviewAt) {
        analogy.reviewIntervalDays = 1;
        analogy.nextReviewAt = shiftDateKey(localDate, 1);
      }
      analogy.verificationNote = log.verificationEvidence;
      if (breakdown.analogyBonus > 0) analogy.verificationRewardGranted = true;
      analogy.updatedAt = now.toISOString();
    }
    if (quest && values.markComplete) {
      quest.completionCount = (quest.completionCount || 0) + 1;
      quest.lastCompletedAt = now.toISOString();
      if (quest.recurrence === 'weekly') {
        quest.status = 'todo';
        quest.dueAt = nextWeeklyDueDate(quest.dueAt, localDate);
      } else {
        quest.status = 'completed';
      }
      quest.updatedAt = now.toISOString();
    }
    const progress = state.dailyProgress[localDate] || { localDate, activityCount: 0, streakBonusAwarded: false };
    progress.activityCount += 1;
    progress.streakBonusAwarded ||= breakdown.streakBonus > 0;
    progress.streakDays = breakdown.streakDays || progress.streakDays || 0;
    progress.firstActivityId ||= log.id;
    progress.updatedAt = now.toISOString();
    state.dailyProgress[localDate] = progress;
    log.levelAfter = getLevel(skill.totalXp, state.profile.xpRules.levelStepXp);
    log.undoSnapshot = {
      skill: { before: skillBefore, after: snapshotFields(skill, SKILL_UNDO_FIELDS) },
      analogy: analogyBefore ? { id: analogy.id, before: analogyBefore, after: snapshotFields(analogy, ANALOGY_UNDO_FIELDS) } : null,
      quest: questBefore ? { id: quest.id, before: questBefore, after: snapshotFields(quest, QUEST_UNDO_FIELDS) } : null,
      dailyProgress: {
        localDate,
        before: progressBefore,
        after: { exists: true, value: structuredClone(state.dailyProgress[localDate]) },
      },
    };
    return structuredClone(log);
  }).result;
}

export function undoActivity(logId, dataRepository = repository) {
  return dataRepository.transact((state) => {
    const log = getLatestActivityLog(state.activityLogs);
    if (!log || log.id !== logId) throw new Error('為避免影響後續結算，只能撤銷最新一筆練習紀錄。');
    const logIndex = state.activityLogs.findIndex((item) => item.id === logId);
    const snapshot = log.undoSnapshot;
    if (!snapshot) throw new Error('這筆舊紀錄沒有完整的撤銷資料，為避免造成錯誤，無法安全撤銷。');
    const skill = state.skills.find((item) => item.id === log.skillId);
    if (!skill || !matchesSnapshot(skill, snapshot.skill.after)) throw new Error('這項技能的 XP 或活躍時間已在紀錄後變更。請先保留目前資料，再撤銷其他紀錄或修正相關項目。');
    const analogy = snapshot.analogy && state.analogies.find((item) => item.id === snapshot.analogy.id);
    if (snapshot.analogy && (!analogy || !matchesSnapshot(analogy, snapshot.analogy.after))) {
      throw new Error('類比卡的驗證狀態或驗證次數已在紀錄後變更；編輯標題和內容不會阻止撤銷。');
    }
    const quest = snapshot.quest && state.quests.find((item) => item.id === snapshot.quest.id);
    if (snapshot.quest && (!quest || !matchesSnapshot(quest, snapshot.quest.after))) {
      throw new Error('任務的完成狀態或截止日已在紀錄後變更；編輯任務標題和描述不會阻止撤銷。');
    }
    const progress = snapshot.dailyProgress;
    const currentProgress = Object.hasOwn(state.dailyProgress, progress.localDate)
      ? { exists: true, value: state.dailyProgress[progress.localDate] }
      : { exists: false, value: null };
    if (JSON.stringify(withoutSyncMetadata(currentProgress)) !== JSON.stringify(withoutSyncMetadata(progress.after))) {
      throw new Error('每日進度已在紀錄後改變，可能已有其他練習紀錄，請先確認最新紀錄。');
    }

    restoreSnapshot(skill, snapshot.skill.before);
    if (snapshot.analogy) restoreSnapshot(analogy, snapshot.analogy.before);
    if (snapshot.quest) restoreSnapshot(quest, snapshot.quest.before);
    if (progress.before.exists) state.dailyProgress[progress.localDate] = structuredClone(progress.before.value);
    else delete state.dailyProgress[progress.localDate];
    state.profile.undoCount = (Number(state.profile.undoCount) || 0) + 1;
    state.activityLogs.splice(logIndex, 1);
    return structuredClone(log);
  }).result;
}

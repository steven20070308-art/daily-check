import { dateKey, daysSince, shiftDateKey } from './date.js';

export const DEFAULT_XP_RULES = Object.freeze({
  baseXp: 10,
  baseXpBlockMinutes: 25,
  baseXpBlockCap: 4,
  durationStepMinutes: 15,
  durationStepXp: 2,
  durationCap: 16,
  difficultyBonus: { easy: 0, medium: 3, hard: 6 },
  streakBonusPerDay: 2,
  streakBonusCap: 6,
  analogyVerificationXp: 5,
  dailyXpSoftCap: 150,
  dailyXpOverCapMultiplier: 0.5,
  levelStepXp: 100,
  sameQuestDailyMultipliers: [1, 0.5, 0.25],
});

export const MAX_ACTIVITY_MINUTES = 600;

export const DEFAULT_DECAY_RULES = Object.freeze({
  decayDays: 14,
  warningDays: 3,
  dailyLoss: 4,
  floor: 20,
});

export function getLevel(totalXp, levelStepXp = 100) {
  const xp = Math.max(0, Number(totalXp) || 0);
  const level = Math.floor((1 + Math.sqrt(1 + (8 * xp) / levelStepXp)) / 2);
  return Math.max(1, level);
}

export function levelThreshold(level, levelStepXp = 100) {
  const n = Math.max(1, Math.floor(level));
  return (levelStepXp * (n - 1) * n) / 2;
}

export function getDailyStreak(logs = [], timeZone = 'Asia/Taipei', now = new Date()) {
  const days = new Set(logs.map((log) => log.localDate || dateKey(new Date(log.createdAt), timeZone)));
  const today = dateKey(now, timeZone);
  let cursor = days.has(today) ? today : shiftDateKey(today, -1);
  if (!days.has(cursor)) return 0;
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export function getActivityStatus(skill, preferences = {}, now = new Date()) {
  const rules = { ...DEFAULT_DECAY_RULES, ...(preferences.decayDefaults || {}) };
  const decayDays = Math.max(1, Number(skill.decayDays) || rules.decayDays);
  const inactiveDays = daysSince(skill.lastActiveAt, now, preferences.timezone || 'Asia/Taipei');
  if (!skill.lastActiveAt || inactiveDays < decayDays - rules.warningDays) {
    return { inactiveDays, score: 100, status: 'active', decayDays };
  }
  if (inactiveDays < decayDays) {
    return { inactiveDays, score: 100, status: 'warning', decayDays };
  }
  const score = Math.max(rules.floor, 100 - rules.dailyLoss * (inactiveDays - decayDays + 1));
  return { inactiveDays, score, status: 'decaying', decayDays };
}

export function calculateXp({
  quest,
  durationMinutes,
  logs = [],
  analogy,
  verificationType = '',
  preferences = {},
  now = new Date(),
  dailyBonusXp = 0,
}) {
  const rules = { ...DEFAULT_XP_RULES, ...(preferences.xpRules || {}) };
  const difficulty = { ...DEFAULT_XP_RULES.difficultyBonus, ...(rules.difficultyBonus || {}) };
  const localDate = dateKey(now, preferences.timezone || 'Asia/Taipei');
  const alreadyPracticedToday = logs.some((log) => (log.localDate || dateKey(new Date(log.createdAt), preferences.timezone)) === localDate);
  const durationBonus = Math.min(
    Math.floor(Math.max(0, Number(durationMinutes) || 0) / rules.durationStepMinutes) * rules.durationStepXp,
    rules.durationCap,
  );
  const configuredDifficultyBonus = Number(difficulty[quest.difficulty]) || 0;
  const sameQuestCount = quest.id
    ? logs.filter((log) => log.questId === quest.id
      && (log.localDate || dateKey(new Date(log.createdAt), preferences.timezone || 'Asia/Taipei')) === localDate).length
    : 0;
  const multipliers = Array.isArray(rules.sameQuestDailyMultipliers) && rules.sameQuestDailyMultipliers.length
    ? rules.sameQuestDailyMultipliers
    : DEFAULT_XP_RULES.sameQuestDailyMultipliers;
  const taskXpMultiplier = Number(multipliers[Math.min(sameQuestCount, multipliers.length - 1)]) || 0;
  const priorStreak = alreadyPracticedToday ? 0 : getDailyStreak(logs, preferences.timezone, now);
  const streakDays = alreadyPracticedToday ? 0 : priorStreak + 1;
  const streakBonus = alreadyPracticedToday
    ? 0
    : Math.min(streakDays * rules.streakBonusPerDay, rules.streakBonusCap);
  const analogyBonus = verificationType && analogy && !analogy.verificationRewardGranted
    ? rules.analogyVerificationXp
    : 0;
  const requestedBaseXp = Math.max(0, Number(quest.baseXp ?? rules.baseXp) || 0);
  const blockMinutes = Math.max(1, Number(rules.baseXpBlockMinutes) || 25);
  const difficultyBonus = Math.max(0, Number(durationMinutes) || 0) >= blockMinutes ? configuredDifficultyBonus : 0;
  const baseXpBlockCap = Math.max(1, Number(rules.baseXpBlockCap) || DEFAULT_XP_RULES.baseXpBlockCap);
  const baseXpBlocks = Math.min(Math.max(0, Number(durationMinutes) || 0) / blockMinutes, baseXpBlockCap);
  const baseXp = Math.floor(requestedBaseXp * baseXpBlocks);
  const awardedTaskXp = Math.floor((baseXp + difficultyBonus) * taskXpMultiplier);
  const awardedDifficultyBonus = difficultyBonus;
  const repeatTaskReduction = awardedTaskXp - baseXp - awardedDifficultyBonus;
  const breakdown = {
    baseXp,
    durationBonus,
    difficultyBonus: awardedDifficultyBonus,
    streakBonus,
    analogyBonus,
    repeatTaskReduction,
    taskXpMultiplier,
    sameQuestCount,
    streakDays,
  };
  const rawTotalXp = Object.entries(breakdown)
    .filter(([key]) => !['streakDays', 'taskXpMultiplier', 'sameQuestCount'].includes(key))
    .reduce((sum, [, value]) => sum + value, 0);
  const dailyXpSoftCap = Math.max(0, Number(rules.dailyXpSoftCap ?? DEFAULT_XP_RULES.dailyXpSoftCap));
  const dailyXpOverCapMultiplier = Math.max(0, Math.min(1, Number(rules.dailyXpOverCapMultiplier ?? DEFAULT_XP_RULES.dailyXpOverCapMultiplier)));
  const dailyXpBefore = logs
    .filter((log) => (log.localDate || dateKey(new Date(log.createdAt), preferences.timezone || 'Asia/Taipei')) === localDate)
    .reduce((sum, log) => sum + Math.max(0, Number(log.xpGained) || 0), 0)
    + Math.max(0, Number(dailyBonusXp) || 0);
  const fullRateRoom = Math.max(0, dailyXpSoftCap - dailyXpBefore);
  const totalXp = Math.min(rawTotalXp, fullRateRoom)
    + Math.floor(Math.max(0, rawTotalXp - fullRateRoom) * dailyXpOverCapMultiplier);
  breakdown.dailySoftCapReduction = totalXp - rawTotalXp;
  breakdown.dailyXpBefore = dailyXpBefore;
  breakdown.dailyXpSoftCap = dailyXpSoftCap;
  breakdown.dailyXpOverCapMultiplier = dailyXpOverCapMultiplier;
  return {
    totalXp,
    breakdown,
    localDate,
    xpRuleSnapshot: structuredClone({ ...rules, difficultyBonus: difficulty }),
  };
}

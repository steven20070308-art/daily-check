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

export const XP_RULE_LIMITS = Object.freeze({
  taskBaseXp: Object.freeze({ min: 0, max: 50 }),
  baseXp: Object.freeze({ min: 0, max: 50 }),
  baseXpBlockMinutes: Object.freeze({ min: 5, max: 120 }),
  baseXpBlockCap: Object.freeze({ min: 1, max: 8 }),
  durationStepMinutes: Object.freeze({ min: 5, max: 120 }),
  durationStepXp: Object.freeze({ min: 0, max: 10 }),
  durationCap: Object.freeze({ min: 0, max: 50 }),
  dailyXpSoftCap: Object.freeze({ min: 50, max: 1000 }),
  dailyXpOverCapMultiplier: Object.freeze({ min: 0, max: 1 }),
  streakBonusPerDay: Object.freeze({ min: 0, max: 10 }),
  streakBonusCap: Object.freeze({ min: 0, max: 30 }),
  analogyVerificationXp: Object.freeze({ min: 0, max: 20 }),
  levelStepXp: Object.freeze({ min: 10, max: 1000 }),
  difficultyBonus: Object.freeze({
    easy: Object.freeze({ min: 0, max: 20 }),
    medium: Object.freeze({ min: 0, max: 20 }),
    hard: Object.freeze({ min: 0, max: 20 }),
  }),
});

export function getXpRuleAdjustments(rules = {}) {
  const adjustments = [];
  for (const [key, range] of Object.entries(XP_RULE_LIMITS)) {
    if (key === 'taskBaseXp') continue;
    if (key === 'difficultyBonus') {
      for (const [difficulty, bounds] of Object.entries(range)) {
        const original = Number(rules.difficultyBonus?.[difficulty]);
        if (Number.isFinite(original) && (original < bounds.min || original > bounds.max)) {
          adjustments.push({ key: `difficultyBonus.${difficulty}`, original, value: Math.max(bounds.min, Math.min(bounds.max, original)), min: bounds.min, max: bounds.max });
        }
      }
      continue;
    }
    const original = Number(rules[key]);
    if (Number.isFinite(original) && (original < range.min || original > range.max)) {
      adjustments.push({ key, original, value: Math.max(range.min, Math.min(range.max, original)), min: range.min, max: range.max });
    }
  }
  return adjustments;
}

export function clampXpRules(rules = {}) {
  const normalized = { ...rules, difficultyBonus: { ...(rules.difficultyBonus || {}) } };
  for (const adjustment of getXpRuleAdjustments(normalized)) {
    if (adjustment.key.startsWith('difficultyBonus.')) normalized.difficultyBonus[adjustment.key.slice('difficultyBonus.'.length)] = adjustment.value;
    else normalized[adjustment.key] = adjustment.value;
  }
  return normalized;
}

const XP_RULE_FIELDS = Object.keys(XP_RULE_LIMITS).filter((key) => !['taskBaseXp', 'difficultyBonus'].includes(key));
const XP_RULE_FORM_FIELDS = Object.freeze({ easy: 'easyBonus', medium: 'mediumBonus', hard: 'hardBonus' });

export function clampXpValue(value, ruleKey, fallback = 0) {
  const range = ruleKey.startsWith('difficultyBonus.')
    ? XP_RULE_LIMITS.difficultyBonus[ruleKey.slice('difficultyBonus.'.length)]
    : XP_RULE_LIMITS[ruleKey];
  if (!range) return Number(value) || fallback;
  const numeric = Number(value);
  return Math.max(range.min, Math.min(range.max, Number.isFinite(numeric) ? numeric : fallback));
}

export function assertXpValueInRange(value, ruleKey, { field = ruleKey, label = ruleKey, min, max } = {}) {
  const range = min !== undefined && max !== undefined ? { min, max } : XP_RULE_LIMITS[ruleKey];
  const numeric = Number(value);
  if (!range || !Number.isFinite(numeric) || numeric < range.min || numeric > range.max) {
    const error = new Error(`${label} 必須介於 ${range?.min ?? 0}–${range?.max ?? 0}。`);
    error.code = 'XP_VALUE_OUT_OF_RANGE';
    error.field = field;
    error.min = range?.min ?? 0;
    error.max = range?.max ?? 0;
    error.ruleKey = ruleKey;
    throw error;
  }
  return numeric;
}

export function validateXpRules(rules) {
  for (const key of XP_RULE_FIELDS) assertXpValueInRange(rules?.[key], key);
  for (const [key, range] of Object.entries(XP_RULE_LIMITS.difficultyBonus)) {
    assertXpValueInRange(rules?.difficultyBonus?.[key], 'difficultyBonus', { field: XP_RULE_FORM_FIELDS[key], label: `difficultyBonus.${key}`, ...range });
  }
}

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
  for (const key of XP_RULE_FIELDS) rules[key] = clampXpValue(rules[key], key, DEFAULT_XP_RULES[key]);
  const difficulty = { ...DEFAULT_XP_RULES.difficultyBonus, ...(rules.difficultyBonus || {}) };
  for (const key of Object.keys(XP_RULE_LIMITS.difficultyBonus)) {
    difficulty[key] = clampXpValue(difficulty[key], `difficultyBonus.${key}`, DEFAULT_XP_RULES.difficultyBonus[key]);
  }
  const localDate = dateKey(now, preferences.timezone || 'Asia/Taipei');
  const alreadyPracticedToday = logs.some((log) => (log.localDate || dateKey(new Date(log.createdAt), preferences.timezone)) === localDate);
  const durationBonus = Math.min(
    Math.floor(Math.max(0, Number(durationMinutes) || 0) / rules.durationStepMinutes) * rules.durationStepXp,
    rules.durationCap,
  );
  const configuredDifficultyBonus = difficulty[quest.difficulty] ?? 0;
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
  const requestedBaseXp = clampXpValue(quest.baseXp ?? rules.baseXp, 'taskBaseXp', rules.baseXp);
  const blockMinutes = rules.baseXpBlockMinutes;
  const difficultyBonus = Math.max(0, Number(durationMinutes) || 0) >= blockMinutes ? configuredDifficultyBonus : 0;
  const baseXpBlockCap = rules.baseXpBlockCap;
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
  const dailyXpSoftCap = rules.dailyXpSoftCap;
  const dailyXpOverCapMultiplier = rules.dailyXpOverCapMultiplier;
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

import { dateKey, shiftDateKey } from '../domain/date.js';
import { getActivityStatus, getDailyStreak, getLevel, levelThreshold } from '../domain/xpEngine.js';
import { getAvailableSkills } from '../domain/skillUnlocks.js';

export function buildStats(data, now = new Date()) {
  const { timezone } = data.profile;
  const today = dateKey(now, timezone);
  const weekStart = shiftDateKey(today, -6);
  const thisWeekLogs = data.activityLogs.filter((log) => log.localDate >= weekStart && log.localDate <= today);
  const activeSkills = getAvailableSkills(data);
  const scoredSkills = activeSkills.map((skill) => ({ ...skill, ...getActivityStatus(skill, data.profile, now), level: getLevel(skill.totalXp, data.profile.xpRules.levelStepXp) }));
  const totalXp = data.skills.reduce((sum, skill) => sum + Number(skill.totalXp || 0), (Number(data.profile.bossBonusXp) || 0) + (Number(data.profile.quizBonusXp) || 0));
  const levelStepXp = data.profile.xpRules.levelStepXp;
  const playerLevel = getLevel(totalXp, levelStepXp);
  const currentLevelXp = levelThreshold(playerLevel, levelStepXp);
  const nextLevelXp = levelThreshold(playerLevel + 1, levelStepXp);
  const verifiedAnalogies = data.analogies.filter((item) => item.status === 'verified');
  const weekStartDate = new Date(`${today}T00:00:00.000Z`);
  const weekDay = (weekStartDate.getUTCDay() + 6) % 7;
  const calendarWeekStart = shiftDateKey(today, -weekDay);
  const firstVerificationByAnalogy = new Map();
  for (const log of data.activityLogs) {
    if (!log.analogyId || !log.verificationType) continue;
    const current = firstVerificationByAnalogy.get(log.analogyId);
    if (!current || String(log.createdAt || '').localeCompare(current) < 0) firstVerificationByAnalogy.set(log.analogyId, String(log.createdAt || ''));
  }
  const activeCount = scoredSkills.filter((skill) => skill.status === 'active').length;
  const perDay = Array.from({ length: 7 }, (_, index) => {
    const key = shiftDateKey(today, index - 6);
    return { date: key, minutes: thisWeekLogs.filter((log) => log.localDate === key).reduce((sum, log) => sum + log.durationMin, 0) };
  });
  const recentXp = thisWeekLogs.reduce((sum, log) => sum + log.xpGained, 0);
  return {
    streakDays: getDailyStreak(data.activityLogs, timezone, now),
    weekMinutes: thisWeekLogs.reduce((sum, log) => sum + log.durationMin, 0),
    weekXp: recentXp,
    weekActiveDays: new Set(thisWeekLogs.map((log) => log.localDate)).size,
    totalXp,
    playerLevel,
    currentLevelXp,
    nextLevelXp,
    xpToNextLevel: Math.max(0, nextLevelXp - totalXp),
    playerLevelProgress: Math.max(0, Math.min(100, ((totalXp - currentLevelXp) / Math.max(1, nextLevelXp - currentLevelXp)) * 100)),
    verifiedCount: verifiedAnalogies.length,
    newVerifiedThisWeek: verifiedAnalogies.filter((item) => {
      const firstVerifiedAt = item.firstVerifiedAt || firstVerificationByAnalogy.get(item.id);
      if (!firstVerifiedAt) return false;
      const verifiedAt = new Date(firstVerifiedAt);
      if (Number.isNaN(verifiedAt.getTime())) return false;
      const verifiedDate = dateKey(verifiedAt, timezone);
      return verifiedDate >= calendarWeekStart && verifiedDate <= today;
    }).length,
    activeRatio: scoredSkills.length ? activeCount / scoredSkills.length : 0,
    activeSkills: scoredSkills,
    activityDays: perDay,
    lastSevenLogs: [...data.activityLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 7),
  };
}

export function buildLearningHeatmap(data, now = new Date(), days = 365) {
  const today = dateKey(now, data.profile.timezone);
  const start = shiftDateKey(today, -(days - 1));
  const activityByDate = new Map();
  for (const log of data.activityLogs) {
    if (!log.localDate || log.localDate < start || log.localDate > today) continue;
    const day = activityByDate.get(log.localDate) || { count: 0, minutes: 0, xp: 0 };
    day.count += 1;
    day.minutes += Number(log.durationMin) || 0;
    day.xp += Number(log.xpGained) || 0;
    activityByDate.set(log.localDate, day);
  }
  const entries = Array.from({ length: days }, (_, index) => {
    const date = shiftDateKey(start, index);
    const value = activityByDate.get(date) || { count: 0, minutes: 0, xp: 0 };
    return { date, ...value, intensity: value.count ? Math.min(4, Math.ceil(value.minutes / 25)) : 0 };
  });
  const firstDate = new Date(`${start}T00:00:00.000Z`);
  const leadingBlanks = firstDate.getUTCDay();
  const cells = [...Array.from({ length: leadingBlanks }, () => null), ...entries];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  return { entries, weeks, totalDays: entries.filter((day) => day.count > 0).length, totalMinutes: entries.reduce((sum, day) => sum + day.minutes, 0) };
}

export function buildWeeklyReview(data, now = new Date()) {
  const today = dateKey(now, data.profile.timezone);
  const todayUtc = new Date(`${today}T00:00:00.000Z`);
  const weekdayFromMonday = (todayUtc.getUTCDay() + 6) % 7;
  const thisWeekStart = shiftDateKey(today, -weekdayFromMonday);
  const reviewingCurrentWeek = todayUtc.getUTCDay() === 0;
  const from = reviewingCurrentWeek ? thisWeekStart : shiftDateKey(thisWeekStart, -7);
  const to = reviewingCurrentWeek ? today : shiftDateKey(thisWeekStart, -1);
  const logs = data.activityLogs.filter((log) => log.localDate >= from && log.localDate <= to);
  const xpBySkill = new Map();
  for (const log of logs) xpBySkill.set(log.skillId, (xpBySkill.get(log.skillId) || 0) + (Number(log.xpGained) || 0));
  const mostPracticedSkills = [...xpBySkill.entries()]
    .map(([id, xp]) => ({ skill: data.skills.find((item) => item.id === id), xp }))
    .filter((item) => item.skill)
    .sort((a, b) => b.xp - a.xp)
    .slice(0, 3);
  const firstVerifiedAt = new Map();
  for (const log of data.activityLogs) {
    if (!log.analogyId || !log.verificationType) continue;
    const previous = firstVerifiedAt.get(log.analogyId);
    if (!previous || log.createdAt < previous) firstVerifiedAt.set(log.analogyId, log.createdAt);
  }
  const newVerifications = data.analogies.filter((item) => {
    const timestamp = item.firstVerifiedAt || firstVerifiedAt.get(item.id);
    if (!timestamp) return false;
    const verifiedDate = dateKey(new Date(timestamp), data.profile.timezone);
    return verifiedDate >= from && verifiedDate <= to;
  }).length;
  const practicedSkillIds = new Set(logs.map((log) => log.skillId).filter(Boolean));
  const inactiveSkills = getAvailableSkills(data).filter((skill) => !practicedSkillIds.has(skill.id)).slice(0, 5);
  return {
    from,
    to,
    period: reviewingCurrentWeek ? 'current' : 'previous',
    activeDays: new Set(logs.map((log) => log.localDate)).size,
    minutes: logs.reduce((sum, log) => sum + (Number(log.durationMin) || 0), 0),
    xp: logs.reduce((sum, log) => sum + (Number(log.xpGained) || 0), 0),
    completedTasks: logs.filter((log) => log.taskCompleted).length,
    newVerifications,
    mostPracticedSkills,
    inactiveSkills,
    goal: data.profile.weeklyReviewGoal || '',
  };
}

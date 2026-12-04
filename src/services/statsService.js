import { dateKey, dayDifference, shiftDateKey } from '../domain/date.js';
import { getActivityStatus, getDailyStreak, getLevel, levelThreshold } from '../domain/xpEngine.js';

export function buildStats(data, now = new Date()) {
  const { timezone } = data.profile;
  const today = dateKey(now, timezone);
  const weekStart = shiftDateKey(today, -6);
  const thisWeekLogs = data.activityLogs.filter((log) => log.localDate >= weekStart && log.localDate <= today);
  const activeSkills = data.skills.filter((skill) => !skill.archived);
  const scoredSkills = activeSkills.map((skill) => ({ ...skill, ...getActivityStatus(skill, data.profile, now), level: getLevel(skill.totalXp, data.profile.xpRules.levelStepXp) }));
  const totalXp = data.skills.reduce((sum, skill) => sum + Number(skill.totalXp || 0), 0);
  const levelStepXp = data.profile.xpRules.levelStepXp;
  const playerLevel = getLevel(totalXp, levelStepXp);
  const currentLevelXp = levelThreshold(playerLevel, levelStepXp);
  const nextLevelXp = levelThreshold(playerLevel + 1, levelStepXp);
  const verifiedAnalogies = data.analogies.filter((item) => item.status === 'verified');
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
    newVerifiedThisWeek: verifiedAnalogies.filter((item) => item.updatedAt && dayDifference(item.updatedAt.slice(0, 10), today) <= 7).length,
    activeRatio: scoredSkills.length ? activeCount / scoredSkills.length : 0,
    activeSkills: scoredSkills,
    activityDays: perDay,
    lastSevenLogs: [...data.activityLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 7),
  };
}

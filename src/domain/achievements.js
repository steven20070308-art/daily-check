import { dateKey, dayDifference } from './date.js';
import { DEFAULT_XP_RULES, getDailyStreak, getLevel } from './xpEngine.js';
import { getAvailableSkills } from './skillUnlocks.js';
import { getBossState } from '../services/bossBattleService.js';

const levelTitles = [
  [1, '見習冒險者'], [5, '初階探索者'], [10, '技能追尋者'], [15, '成長旅行家'],
  [20, '知識獵人'], [25, '學習騎士'], [30, '技藝專家'], [35, '智識大師'],
  [40, '傳奇學者'], [45, '傳承守護者'], [50, '知識賢者'], [60, '星界導師'],
  [70, '創世智者'], [80, '神話紀錄者'], [90, '世界觀察者'], [100, '全知冒險王'],
];

export const ACHIEVEMENT_LEVEL_STEP_XP = DEFAULT_XP_RULES.levelStepXp;

const specialtyDefinitions = [
  ['first_skill', '覺醒者', 'beginner', '建立第一個技能', 'spark', 1, 'skillCreatedCount'],
  ['first_quest_completed', '啟程學徒', 'beginner', '完成第一個任務', 'tasks', 1, 'tasksCompleted'],
  ['first_analogy', '知識旅人', 'beginner', '建立第一張類比卡', 'book', 1, 'analogyCreated'],
  ['xp_100', '初級冒險者', 'beginner', '累積 100 XP', 'trophy', 100, 'totalXp'],
  ['first_log', '記錄者', 'beginner', '建立第一筆學習紀錄', 'history', 1, 'logCount'],
  ['analogy_created_10', '故事編織者', 'analogy', '建立 10 張類比卡', 'book', 10, 'analogyCreated'],
  ['analogy_created_30', '類比工匠', 'analogy', '建立 30 張類比卡', 'analogy', 30, 'analogyCreated'],
  ['analogy_created_50', '思維煉金術師', 'analogy', '建立 50 張類比卡', 'spark', 50, 'analogyCreated'],
  ['analogy_verified_20', '概念翻譯官', 'analogy', '驗證 20 張不同類比卡', 'book', 20, 'analogyVerified'],
  ['analogy_verified_50', '記憶建築師', 'analogy', '驗證 50 張不同類比卡', 'skills', 50, 'analogyVerified'],
  ['analogy_verified_100', '知識鍛造師', 'analogy', '驗證 100 張不同類比卡', 'trophy', 100, 'analogyVerified'],
  ['analogy_created_verified_150', '喻見賢者', 'analogy', '建立並驗證 150 張不同類比卡', 'spark', 150, 'analogyBoth'],
  ['analogy_created_verified_300', '世界模型創造者', 'analogy', '建立並驗證 300 張不同類比卡', 'trophy', 300, 'analogyBoth'],
  ['streak_3', '晨光冒險者', 'streak', '連續練習 3 天', 'history', 3, 'streak'],
  ['streak_7', '習慣培養者', 'streak', '連續練習 7 天', 'history', 7, 'streak'],
  ['streak_30', '不滅意志', 'streak', '連續練習 30 天', 'spark', 30, 'streak'],
  ['streak_100', '百日修行者', 'streak', '連續練習 100 天', 'trophy', 100, 'streak'],
  ['streak_365', '千錘百鍊', 'streak', '連續練習 365 天', 'trophy', 365, 'streak'],
  ['tasks_10', '行動者', 'tasks', '完成 10 次任務', 'check', 10, 'tasksCompleted'],
  ['tasks_50', '實踐家', 'tasks', '完成 50 次任務', 'check', 50, 'tasksCompleted'],
  ['tasks_100', '執行專家', 'tasks', '完成 100 次任務', 'skills', 100, 'tasksCompleted'],
  ['tasks_300', '高效勇者', 'tasks', '完成 300 次任務', 'trophy', 300, 'tasksCompleted'],
  ['tasks_1000', '傳奇完成者', 'tasks', '完成 1000 次任務', 'trophy', 1000, 'tasksCompleted'],
  ['skills_5', '多才學徒', 'skills', '擁有 5 項未封存且至少累積 50 XP 的技能', 'skills', 5, 'skillCount'],
  ['skills_10', '全能冒險者', 'skills', '擁有 10 項未封存且至少累積 50 XP 的技能', 'skills', 10, 'skillCount'],
  ['skills_20', '百科挑戰者', 'skills', '擁有 20 項未封存且至少累積 50 XP 的技能', 'book', 20, 'skillCount'],
  ['skills_30', '萬象研究者', 'skills', '擁有 30 項未封存且至少累積 50 XP 的技能', 'spark', 30, 'skillCount'],
  ['skill_level_10', '初窺門徑', 'skills', '任一技能達到 Lv. 10', 'skills', 10, 'maxSkillLevel'],
  ['skill_level_20', '專業修習者', 'skills', '任一技能達到 Lv. 20', 'skills', 20, 'maxSkillLevel'],
  ['skill_level_30', '領域專家', 'skills', '任一技能達到 Lv. 30', 'trophy', 30, 'maxSkillLevel'],
  ['skill_level_50', '大師級人物', 'skills', '任一技能達到 Lv. 50', 'trophy', 50, 'maxSkillLevel'],
  ['skill_level_80', '宗師', 'skills', '任一技能達到 Lv. 80', 'trophy', 80, 'maxSkillLevel'],
  ['night_logs_30', '夜貓研究員', 'hidden', '凌晨 1–4 點建立 30 筆紀錄', 'history', 30, 'nightLogs', true],
  ['dawn_logs_30', '黎明先知', 'hidden', '早上 5–7 點建立 30 筆紀錄', 'spark', 30, 'dawnLogs', true],
  ['first_xp', '第一滴血', 'hidden', '第一次獲得 XP', 'spark', 1, 'totalXp', true],
  ['return_after_30', '復活者', 'hidden', '中斷練習 30 天後再次回歸', 'history', 1, 'returnedAfterBreak', true],
  ['cross_skill_5', '時空旅人', 'hidden', '同一天完成跨技能任務 5 次', 'tasks', 5, 'crossSkillDays', true],
  ['overdue_completed_50', '永不放棄', 'hidden', '延期後最終完成 50 次', 'trophy', 50, 'overdueCompleted', true],
  ['boss_defeated_20', 'RPG 主角', 'legendary', '擊敗 20 場考前 Boss', 'trophy', 20, 'bossDefeated'],
  ['analogy_500', '第二大腦', 'legendary', '建立 500 張類比卡', 'book', 500, 'analogyCreated'],
  ['logs_1000', '人形圖書館', 'legendary', '累積 1000 次學習紀錄', 'history', 1000, 'logCount'],
  ['skills_50', '世界樹守護者', 'legendary', '擁有 50 項未封存且至少累積 50 XP 的技能', 'skills', 50, 'skillCount'],
  ['streak_500_legendary', '不朽賢者', 'legendary', '連續練習 500 天', 'trophy', 500, 'streak'],
  ['knowledge_god', '知識之神', 'legendary', '玩家達到 Lv. 100，並驗證 300 張不同類比卡', 'spark'],
  ['all_achievements', '無限成長者', 'legendary', '解鎖所有其他成就', 'trophy'],
];

// These achievements had eligibility rules tightened in a previous release.
// They are rechecked once during migration; earned titles are permanent after that.
const stateBasedAchievementIds = new Set([
  'first_analogy', 'analogy_created_10', 'analogy_created_30', 'analogy_created_50',
  'analogy_verified_20', 'analogy_verified_50', 'analogy_verified_100',
  'analogy_created_verified_150', 'analogy_created_verified_300', 'analogy_500',
  'skills_5', 'skills_10', 'skills_20', 'skills_30', 'skills_50',
]);

function currentMeasures(data, now) {
  const profile = data.profile || {};
  const logs = [...(data.activityLogs || [])].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const skills = getAvailableSkills(data);
  const analogies = data.analogies || [];
  const establishedAnalogies = analogies.filter((item) => ['organized', 'verified'].includes(item.status));
  const practicedSkills = skills.filter((skill) => !skill.archived && Number(skill.totalXp || 0) >= 50);
  const quests = data.quests || [];
  const countableAnalogyIds = new Set(analogies.filter((item) => item.status !== 'archived').map((item) => item.id));
  const verifiedIds = new Set([
    ...analogies.filter((item) => item.status === 'verified').map((item) => item.id),
    ...logs.filter((log) => log.analogyId && log.verificationType && countableAnalogyIds.has(log.analogyId)).map((log) => log.analogyId),
  ]);
  const createdIds = new Set(establishedAnalogies.map((item) => item.id));
  const verifiedCreatedIds = new Set([...verifiedIds].filter((id) => createdIds.has(id)));
  const distinctVerified = verifiedIds.size;
  const completedTasks = quests.reduce((sum, quest) => sum + Math.max(Number(quest.completionCount) || 0, quest.status === 'completed' && !quest.completionCount ? 1 : 0), 0);
  const skillCount = practicedSkills.length;
  const totalXp = (data.skills || []).reduce((sum, skill) => sum + (Number(skill.totalXp) || 0), (Number(profile.bossBonusXp) || 0) + (Number(profile.quizBonusXp) || 0));
  const levelStep = ACHIEVEMENT_LEVEL_STEP_XP;
  const today = dateKey(now, profile.timezone || 'Asia/Taipei');
  const bossDefeated = (data.bossBattles || []).filter((boss) => /^\d{4}-\d{2}-\d{2}$/.test(boss?.deadline || '')
    && getBossState(boss, analogies, today).status === 'defeated').length;
  const byDay = new Map();
  for (const log of logs.filter((item) => item.taskCompleted && item.skillId)) {
    const ids = byDay.get(log.localDate) || new Set();
    ids.add(log.skillId);
    byDay.set(log.localDate, ids);
  }
  const completedOverdue = logs.filter((log) => log.taskCompleted && log.completedOverdue).length;
  const breakDateKeys = logs.map((log) => log.localDate || '').filter(Boolean);
  const returnedAfterBreak = breakDateKeys.some((key, index) => index > 0 && dayDifference(breakDateKeys[index - 1], key) >= 30);
  let hourFormatter = null;
  try { hourFormatter = new Intl.DateTimeFormat('en', { timeZone:profile.timezone||'Asia/Taipei', hour:'2-digit', hourCycle:'h23' }); } catch { /* Use the runtime's local clock below. */ }
  const hourFor = (log) => {
    const instant = new Date(log.createdAt);
    if (Number.isNaN(instant.getTime())) return -1;
    if (!hourFormatter) return instant.getHours();
    const hour = hourFormatter.format(instant);
    return Number.parseInt(hour,10);
  };
  const nightLogs = logs.filter((log) => hourFor(log) >= 1 && hourFor(log) < 5).length;
  const dawnLogs = logs.filter((log) => hourFor(log) >= 5 && hourFor(log) < 8).length;
  const practiceDates = [...new Set(logs.map((log) => log.localDate).filter(Boolean))].sort();
  let longestStreak = 0;
  let runningStreak = 0;
  for (let index = 0; index < practiceDates.length; index += 1) {
    runningStreak = index === 0 || dayDifference(practiceDates[index - 1], practiceDates[index]) === 1 ? runningStreak + 1 : 1;
    longestStreak = Math.max(longestStreak, runningStreak);
  }
  const measures = {
    analogyCreated: establishedAnalogies.length,
    analogyVerified: distinctVerified,
    analogyBoth: verifiedCreatedIds.size,
    streak: Math.max(longestStreak, getDailyStreak(logs, profile.timezone || 'Asia/Taipei', now)),
    tasksCompleted: completedTasks,
    skillCount,
    skillCreatedCount: skills.length,
    maxSkillLevel: Math.max(0, ...(data.skills || []).map((skill) => getLevel(skill.totalXp, levelStep))),
    nightLogs,
    dawnLogs,
    totalXp,
    returnedAfterBreak,
    crossSkillDays: Math.max(0, ...[...byDay.values()].map((ids) => ids.size)),
    overdueCompleted: completedOverdue,
    playerLevel: getLevel(totalXp, levelStep),
    bossDefeated,
    logCount: logs.length,
  };
  measures.analogyBoth = verifiedCreatedIds.size;
  const earned = (definition) => {
    const [id, , , , , target, metric] = definition;
    if (id === 'first_skill') return skills.length > 0;
    if (id === 'first_quest_completed') return completedTasks > 0;
    if (id === 'first_analogy') return measures.analogyCreated > 0;
    if (id === 'xp_100') return totalXp >= 100;
    if (id === 'first_log') return logs.length > 0;
    if (id === 'first_xp') return totalXp > 0;
    if (id === 'return_after_30') return returnedAfterBreak;
    if (id === 'knowledge_god') return measures.playerLevel >= 100 && distinctVerified >= 300;
    if (id === 'all_achievements') return false;
    if (metric === 'crossSkillDays') return measures.crossSkillDays >= target;
    return Number(measures[metric]) >= Number(target);
  };
  return { measures, earned };
}

export function migrateAchievementUnlocks(data, now = new Date()) {
  const profile = data.profile || {};
  const previouslyUnlocked = new Set(Array.isArray(profile.achievementUnlockIds) ? profile.achievementUnlockIds : []);
  if (previouslyUnlocked.delete('level_100')) previouslyUnlocked.add('boss_defeated_20');
  const { earned } = currentMeasures(data, now);
  const currentlyEligible = new Set(specialtyDefinitions.filter((definition) => earned(definition)).map(([id]) => id));
  const levelStep = ACHIEVEMENT_LEVEL_STEP_XP;
  const totalXp = (data.skills || []).reduce((sum, skill) => sum + (Number(skill.totalXp) || 0), (Number(profile.bossBonusXp) || 0) + (Number(profile.quizBonusXp) || 0));
  levelTitles.forEach(([threshold]) => {
    if (getLevel(totalXp, levelStep) >= threshold) currentlyEligible.add(`player-level-${threshold}`);
  });

  for (const id of stateBasedAchievementIds) {
    if (!currentlyEligible.has(id)) previouslyUnlocked.delete(id);
  }
  const allOtherIds = [
    ...specialtyDefinitions.map(([id]) => id),
    ...levelTitles.map(([threshold]) => `player-level-${threshold}`),
  ].filter((id) => id !== 'all_achievements');
  if (previouslyUnlocked.has('all_achievements') && !allOtherIds.every((id) => previouslyUnlocked.has(id) || currentlyEligible.has(id))) {
    previouslyUnlocked.delete('all_achievements');
  }
  return [...previouslyUnlocked];
}

export function getPlayerAchievement(level) {
  const currentLevel = Math.max(0, Number(level) || 0);
  const milestone = [...levelTitles].reverse().find(([threshold]) => currentLevel >= threshold);
  return milestone ? { id: `player-level-${milestone[0]}`, level: milestone[0], title: milestone[1], icon: 'trophy', category: 'level' } : null;
}

export function getNextPlayerAchievement(level) {
  const currentLevel = Math.max(0, Number(level) || 0);
  const milestone = levelTitles.find(([threshold]) => threshold > currentLevel);
  return milestone ? { id: `player-level-${milestone[0]}`, level: milestone[0], title: milestone[1], icon: 'trophy', category: 'level' } : null;
}

export function getUnlockedAchievements(level) {
  const currentLevel = Math.max(0, Number(level) || 0);
  return levelTitles.filter(([threshold]) => threshold <= currentLevel)
    .map(([threshold, title]) => ({ id: `player-level-${threshold}`, level: threshold, title, icon: 'trophy', category: 'level' }));
}

export function getAchievementCatalog(data, now = new Date()) {
  const { measures, earned } = currentMeasures(data, now);
  const previouslyUnlocked = new Set(Array.isArray(data.profile?.achievementUnlockIds) ? data.profile.achievementUnlockIds : []);
  const specialty = specialtyDefinitions.map((definition) => {
    const [id, title, category, condition, iconName, target, metric, hidden = false] = definition;
    const unlocked = earned(definition) || previouslyUnlocked.has(id);
    const value = metric ? Number(measures[metric]) || 0 : 0;
    return {
      id, title, category, condition, icon: iconName, hidden, unlocked,
      progress: unlocked ? 100 : hidden ? null : target ? Math.min(100, Math.round(value / target * 100)) : 0,
      current: hidden && !unlocked ? null : value,
      target: target || null,
    };
  });
  const level = levelTitles.map(([threshold, title]) => ({
    id: `player-level-${threshold}`, level: threshold, title, category: 'level', condition: `玩家達到 Lv. ${threshold}`,
    icon: 'trophy', hidden: false, unlocked: measures.playerLevel >= threshold || previouslyUnlocked.has(`player-level-${threshold}`),
    progress: Math.min(100, Math.round(measures.totalXp / (threshold * ACHIEVEMENT_LEVEL_STEP_XP) * 100)),
    current: measures.playerLevel, target: threshold,
  }));
  for (const item of specialty.filter((row) => row.id === 'all_achievements')) {
    const otherAchievements = [...level, ...specialty].filter((row) => row.id !== 'all_achievements');
    item.unlocked = item.unlocked || otherAchievements.every((row) => row.unlocked);
    item.progress = otherAchievements.length ? Math.round(otherAchievements.filter((row) => row.unlocked).length / otherAchievements.length * 100) : 100;
    item.current = otherAchievements.filter((row) => row.unlocked).length;
    item.target = otherAchievements.length;
  }
  return { level, specialty, measures };
}

export function getEquippedAchievement(data, now = new Date(), existingCatalog = null) {
  const catalog = existingCatalog || getAchievementCatalog(data, now);
  const unlocked = catalog.specialty.filter((item) => item.unlocked);
  const selectedId = data.profile?.equippedAchievementId;
  const bossTitle = (data.bossBattles || []).find((boss) => boss.status === 'defeated' && `boss-title:${boss.id}` === selectedId);
  if (bossTitle) return { id: selectedId, title: `${bossTitle.name} 討伐者`, icon: 'trophy', category: 'boss' };
  const unlockedTitles = [...unlocked, ...catalog.level.filter((item) => item.unlocked)];
  const categoryPriority = { beginner: 0, streak: 1, tasks: 2, skills: 3, analogy: 4, legendary: 5 };
  const defaultSpecialty = unlocked.filter((item) => !item.hidden && item.category !== 'beginner')
    .sort((a, b) => categoryPriority[a.category] - categoryPriority[b.category])
    .at(-1);
  return unlockedTitles.find((item) => item.id === selectedId)
    || defaultSpecialty
    || unlocked.slice().reverse().find((item) => !item.hidden)
    || unlocked.at(-1)
    || getPlayerAchievement(catalog.measures.playerLevel);
}

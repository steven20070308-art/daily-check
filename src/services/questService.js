import { repository } from '../data/mockRepository.js';
import { assertXpValueInRange, getActivityStatus } from '../domain/xpEngine.js';
import { dateKey, shiftDateKey } from '../domain/date.js';
import { t } from '../domain/localization.js';
import { getAvailableSkills } from '../domain/skillUnlocks.js';

export function nextWeeklyDueDate(originalDueAt, today) {
  let next = originalDueAt || shiftDateKey(today, 7);
  if (originalDueAt) {
    do { next = shiftDateKey(next, 7); } while (next <= today);
  }
  return next;
}

function sortDue(a, b) {
  if (!a.dueAt && b.dueAt) return 1;
  if (a.dueAt && !b.dueAt) return -1;
  return String(a.dueAt || '').localeCompare(String(b.dueAt || ''));
}

export function getRecommendations(data, now = new Date(), language = 'zh-TW') {
  const activeSkills = getAvailableSkills(data);
  const skillMap = new Map(activeSkills.map((skill) => [skill.id, { ...skill, ...getActivityStatus(skill, data.profile, now) }]));
  const candidates = data.quests
    .filter((quest) => !quest.archived && quest.status !== 'archived' && quest.status !== 'completed')
    .filter((quest) => skillMap.has(quest.skillId))
    .map((quest) => ({ ...quest, skill: skillMap.get(quest.skillId) }));
  candidates.sort((a, b) => {
    const risk = (skill) => skill.status === 'decaying' ? 3 : skill.status === 'warning' ? 2 : 0;
    return risk(b.skill) - risk(a.skill)
      || Number(b.isBlocked) - Number(a.isBlocked)
      || sortDue(a, b)
      || Number(b.priority || 0) - Number(a.priority || 0)
      || Number(a.estimatedDurationMin || 0) - Number(b.estimatedDurationMin || 0)
      || String(a.updatedAt).localeCompare(String(b.updatedAt));
  });
  return candidates.slice(0, 3).map((quest, index) => ({ ...quest, slot: index, reason: recommendationReason(quest, now, data.profile.timezone, language) }));
}

export function recommendationReason(quest, now = new Date(), timezone = 'Asia/Taipei', language = 'zh-TW') {
  if (quest.dueAt && quest.dueAt < dateKey(now, timezone)) return t('reason-overdue', { date: quest.dueAt }, language);
  const days = quest.skill?.inactiveDays || 0;
  if (quest.skill?.status === 'decaying') return t('reason-skill-decaying', { skill: quest.skill.name, n: days }, language);
  if (quest.skill?.status === 'warning') return t('reason-skill-warning', { skill: quest.skill.name }, language);
  if (quest.isBlocked) return t('reason-blocked', {}, language);
  if (quest.dueAt) return t('reason-due', {}, language);
  if (quest.priority >= 4) return t('reason-priority', {}, language);
  return t('reason-estimated', { n: quest.estimatedDurationMin || 15 }, language);
}

export function saveQuest(values, dataRepository = repository, now = new Date()) {
  return dataRepository.transact((state) => {
    const timestamp = now.toISOString();
    const existing = state.quests.find((quest) => quest.id === values.id);
    const keepArchivedSkill = Boolean(existing && existing.skillId === values.skillId
      && state.skills.some((skill) => skill.id === values.skillId && skill.archived));
    if (!keepArchivedSkill && !getAvailableSkills(state).some((skill) => skill.id === values.skillId)) throw new Error('請選擇已解鎖的技能。');
    const baseXp = assertXpValueInRange(values.baseXp, 'taskBaseXp', { field:'baseXp', label:'任務基礎 XP' });
    const today = dateKey(now, state.profile.timezone || 'Asia/Taipei');
    if (values.dueAt && values.dueAt < today && (!existing || values.dueAt !== existing.dueAt)) {
      const error = new Error('截止日不能早於今天');
      error.code = 'TASK_DUE_BEFORE_TODAY';
      error.field = 'dueAt';
      throw error;
    }
    const payload = { ...values, estimatedDurationMin: Number(values.estimatedDurationMin), baseXp, priority: Number(values.priority), updatedAt: timestamp };
    if (existing) Object.assign(existing, payload);
    else state.quests.unshift({ ...payload, id: `quest-${globalThis.crypto?.randomUUID?.() || Date.now()}`, status: 'todo', createdAt: timestamp });
  }).state;
}

export function setQuestStatus(id, status) {
  return repository.transact((state) => {
    const quest = state.quests.find((item) => item.id === id);
    if (!quest) throw new Error('找不到這項任務。');
    quest.status = status;
    quest.updatedAt = new Date().toISOString();
  }).state;
}

export function archiveQuest(id) {
  return repository.transact((state) => {
    const quest = state.quests.find((item) => item.id === id);
    if (!quest) throw new Error('找不到這項任務。');
    quest.status = 'archived';
    quest.updatedAt = new Date().toISOString();
  }).state;
}

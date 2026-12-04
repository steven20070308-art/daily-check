import { repository } from '../data/mockRepository.js';
import { getActivityStatus } from '../domain/xpEngine.js';
import { dateKey, shiftDateKey } from '../domain/date.js';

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

export function getRecommendations(data, now = new Date()) {
  const activeSkills = data.skills.filter((skill) => !skill.archived);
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
  return candidates.slice(0, 3).map((quest, index) => ({ ...quest, slot: index, reason: recommendationReason(quest, now, data.profile.timezone) }));
}

export function recommendationReason(quest, now = new Date(), timezone = 'Asia/Taipei') {
  if (quest.dueAt && quest.dueAt < dateKey(now, timezone)) return `任務已逾期（截止 ${quest.dueAt}），可調整安排後完成。`;
  const days = quest.skill?.inactiveDays || 0;
  if (quest.skill?.status === 'decaying') return `${quest.skill.name} 已 ${days} 天未練習，安排短練習可恢復手感。`;
  if (quest.skill?.status === 'warning') return `${quest.skill.name} 接近預警門檻，適合今天安排練習。`;
  if (quest.isBlocked) return '這項任務標記為卡關，可先拆成一小步。';
  if (quest.dueAt) return '這項任務已有截止日，今天完成有助於按時推進。';
  if (quest.priority >= 4) return '這是你設定的高優先級任務。';
  return `預估 ${quest.estimatedDurationMin || 15} 分鐘，可用一小段時間完成。`;
}

export function saveQuest(values) {
  return repository.transact((state) => {
    const now = new Date().toISOString();
    const existing = state.quests.find((quest) => quest.id === values.id);
    const payload = { ...values, estimatedDurationMin: Number(values.estimatedDurationMin), baseXp: Number(values.baseXp), priority: Number(values.priority), updatedAt: now };
    if (existing) Object.assign(existing, payload);
    else state.quests.unshift({ ...payload, id: `quest-${globalThis.crypto?.randomUUID?.() || Date.now()}`, status: 'todo', createdAt: now });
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

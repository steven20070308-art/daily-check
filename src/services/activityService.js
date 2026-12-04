import { repository } from '../data/mockRepository.js';
import { dateKey } from '../domain/date.js';
import { calculateXp, getLevel } from '../domain/xpEngine.js';

export function createActivity(values, now = new Date(), dataRepository = repository) {
  const durationMin = Number(values.durationMin);
  if (!Number.isInteger(durationMin) || durationMin <= 0) throw new Error('實際練習時間請填寫大於 0 的整數分鐘。');
  if (!values.questId) throw new Error('請選擇一項任務。');
  const verificationType = String(values.verificationType || '').trim();
  const verificationEvidence = String(values.verificationEvidence || '').trim();
  if (verificationType === 'other') throw new Error('請填寫自訂驗證方式。');
  if (values.analogyId && !verificationType) throw new Error('使用類比卡時請選擇驗證方式。');
  if (values.analogyId && !verificationEvidence) throw new Error('類比驗證需要填寫證據摘要。');
  return dataRepository.transact((state) => {
    const quest = state.quests.find((item) => item.id === values.questId);
    if (!quest) throw new Error('找不到這項任務。');
    if (quest.status === 'archived') throw new Error('封存的任務無法新增練習紀錄。');
    const skill = state.skills.find((item) => item.id === quest.skillId);
    if (!skill || skill.archived) throw new Error('這項任務所屬技能目前無法使用。');
    const analogy = values.analogyId ? state.analogies.find((item) => item.id === values.analogyId) : null;
    if (values.analogyId && !analogy) throw new Error('找不到選取的類比卡。');
    if (analogy?.status === 'archived') throw new Error('封存的類比卡無法用於新的練習紀錄。');
    if (verificationType && analogy?.status === 'draft') throw new Error('請先確認並整理類比草稿，再記錄驗證。');
    const localDate = dateKey(now, state.profile.timezone);
    const { totalXp, breakdown, xpRuleSnapshot } = calculateXp({ quest, durationMinutes: durationMin, logs: state.activityLogs, analogy, verificationType, preferences: state.profile, now });
    const log = {
      id: `log-${globalThis.crypto?.randomUUID?.() || Date.now()}`,
      questId: quest.id,
      skillId: skill.id,
      analogyId: analogy?.id || '',
      durationMin,
      result: String(values.result || '').trim(),
      reflection: String(values.reflection || '').trim(),
      verificationType,
      verificationEvidence,
      xpGained: totalXp,
      xpBreakdown: breakdown,
      xpRuleSnapshot,
      localDate,
      createdAt: now.toISOString(),
    };
    state.activityLogs.unshift(log);
    skill.totalXp = (Number(skill.totalXp) || 0) + totalXp;
    skill.lastActiveAt = now.toISOString();
    skill.activityScore = 100;
    skill.activityStatus = 'active';
    if (analogy && values.verificationType) {
      if (analogy.status !== 'verified' && !analogy.firstVerifiedAt) analogy.firstVerifiedAt = now.toISOString();
      analogy.verifiedCount = (Number(analogy.verifiedCount) || 0) + 1;
      analogy.status = 'verified';
      analogy.verificationNote = log.verificationEvidence;
      if (breakdown.analogyBonus > 0) analogy.verificationRewardGranted = true;
      analogy.updatedAt = now.toISOString();
    }
    const progress = state.dailyProgress[localDate] || { localDate, activityCount: 0, streakBonusAwarded: false };
    progress.activityCount += 1;
    progress.streakBonusAwarded ||= breakdown.streakBonus > 0;
    progress.streakDays = breakdown.streakDays || progress.streakDays || 0;
    progress.firstActivityId ||= log.id;
    progress.updatedAt = now.toISOString();
    state.dailyProgress[localDate] = progress;
    log.levelAfter = getLevel(skill.totalXp, state.profile.xpRules.levelStepXp);
    return structuredClone(log);
  }).result;
}

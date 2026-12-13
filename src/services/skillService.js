import { repository } from '../data/mockRepository.js';
import { getLevel } from '../domain/xpEngine.js';
import { dateKey } from '../domain/date.js';
import { getBossState } from './bossBattleService.js';

function id(prefix) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

export function saveAttribute(values) {
  return repository.transact((state) => {
    if (!values.name?.trim()) throw new Error('請輸入領域名稱。');
    const existing = state.attributes.find((item) => item.id === values.id);
    const payload = { name: values.name.trim(), description: String(values.description || '').trim(), updatedAt: new Date().toISOString() };
    if (existing) Object.assign(existing, payload);
    else state.attributes.push({ ...payload, id: id('attr'), sortOrder: state.attributes.length, archived: false, createdAt: new Date().toISOString() });
  }).state;
}

export function archiveAttribute(attributeId, archived = true) {
  return repository.transact((state) => {
    const attribute = state.attributes.find((item) => item.id === attributeId);
    if (!attribute) throw new Error('找不到這個領域。');
    attribute.archived = archived;
    state.skills.filter((skill) => skill.attributeId === attributeId).forEach((skill) => { skill.archived = archived; });
  }).state;
}

export function moveAttribute(attributeId, direction) {
  return repository.transact((state) => {
    const ordered = [...state.attributes].sort((a, b) => a.sortOrder - b.sortOrder);
    const index = ordered.findIndex((item) => item.id === attributeId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= ordered.length) return;
    [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
    ordered.forEach((item, order) => { item.sortOrder = order; });
  }).state;
}

export function saveSkill(values, dataRepository = repository) {
  return dataRepository.transact((state) => {
    if (!values.name?.trim()) throw new Error('請輸入技能名稱。');
    if (!state.attributes.some((item) => item.id === values.attributeId && !item.archived)) throw new Error('請選擇有效的領域。');
    const existing = state.skills.find((item) => item.id === values.id);
    const decayDays = Number(values.decayDays ?? existing?.decayDays ?? state.profile.decayDefaults.decayDays);
    const warningDays = Number(state.profile.decayDefaults.warningDays);
    const decayWasChanged = !existing || decayDays !== Number(existing.decayDays ?? state.profile.decayDefaults.decayDays);
    if (!Number.isFinite(decayDays) || (decayWasChanged && decayDays <= warningDays)) {
      throw new Error(`技能衰減天數必須大於警告天數（目前警告天數為 ${warningDays} 天）`);
    }
    const prerequisiteSkillId = String(values.prerequisiteSkillId || '').trim();
    let unlockRequiredLevel = 0;
    if (prerequisiteSkillId) {
      const prerequisite = state.skills.find((item) => item.id === prerequisiteSkillId);
      if (!prerequisite || (prerequisite.archived && prerequisiteSkillId !== existing?.prerequisiteSkillId)) throw new Error('請選擇有效的前置技能。');
      const visited = new Set();
      let cursor = prerequisite;
      while (cursor) {
        if (cursor.id === existing?.id) throw new Error('前置技能不能形成循環依賴。');
        if (visited.has(cursor.id)) throw new Error('技能已有循環前置條件，請先修正後再編輯。');
        visited.add(cursor.id);
        cursor = state.skills.find((item) => item.id === cursor.prerequisiteSkillId);
      }
      unlockRequiredLevel = Number(values.unlockRequiredLevel);
      if (!Number.isInteger(unlockRequiredLevel) || unlockRequiredLevel < 2 || unlockRequiredLevel > 100) throw new Error('解鎖等級請填寫 2 到 100 的整數。');
      if (existing && Number(existing.totalXp || 0) > 0 && prerequisiteSkillId !== existing.prerequisiteSkillId) {
        throw new Error('已有練習 XP 的技能不能新增或更換前置技能；可以移除前置條件，避免隱藏既有進度。');
      }
      if (existing && Number(existing.totalXp || 0) > 0 && prerequisiteSkillId === existing.prerequisiteSkillId
        && unlockRequiredLevel > (Number(existing.unlockRequiredLevel) || 2)
        && getLevel(prerequisite.totalXp, state.profile.xpRules.levelStepXp) < unlockRequiredLevel) {
        throw new Error('這個技能已有練習 XP，不能提高到尚未達成的解鎖等級。');
      }
    }
    const unlockConditionsChanged = Boolean(existing && (
      (existing.prerequisiteSkillId || '') !== prerequisiteSkillId
      || (prerequisiteSkillId && (Number(existing.unlockRequiredLevel) || 2) !== unlockRequiredLevel)
    ));
    const payload = {
      attributeId: values.attributeId,
      name: values.name.trim(),
      description: String(values.description || '').trim(),
      decayDays,
      prerequisiteSkillId,
      unlockRequiredLevel,
      updatedAt: new Date().toISOString(),
    };
    if (existing) {
      Object.assign(existing, payload);
      if (unlockConditionsChanged && Number(existing.totalXp || 0) <= 0) delete existing.unlockedAt;
    } else state.skills.push({ ...payload, id: id('skill'), totalXp: 0, lastActiveAt: '', activityScore: 100, activityStatus: 'active', archived: false, createdAt: new Date().toISOString() });
  }).state;
}

export function setSkillArchived(skillId, archived = true) {
  return repository.transact((state) => {
    const skill = state.skills.find((item) => item.id === skillId);
    if (!skill) throw new Error('找不到這項技能。');
    skill.archived = archived;
    skill.updatedAt = new Date().toISOString();
  }).state;
}

export function getSkillArchiveImpact(state, skillId, today = dateKey(new Date(),state.profile?.timezone)) {
  const cardIds = new Set((state.analogies || [])
    .filter((card) => card.status !== 'archived' && (card.skillIds || []).includes(skillId))
    .map((card) => card.id));
  return {
    tasks: (state.quests || []).filter((quest) => quest.skillId === skillId && !['completed', 'archived'].includes(quest.status)).length,
    analogies: cardIds.size,
    bossBattles: (state.bossBattles || []).filter((boss) => getBossState(boss,state.analogies,today).status === 'active'
      && (boss.cardIds || []).some((cardId) => cardIds.has(cardId))).length,
  };
}

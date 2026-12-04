import { repository } from '../data/mockRepository.js';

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

export function saveSkill(values) {
  return repository.transact((state) => {
    if (!values.name?.trim()) throw new Error('請輸入技能名稱。');
    if (!state.attributes.some((item) => item.id === values.attributeId && !item.archived)) throw new Error('請選擇有效的領域。');
    const existing = state.skills.find((item) => item.id === values.id);
    const payload = {
      attributeId: values.attributeId,
      name: values.name.trim(),
      description: String(values.description || '').trim(),
      decayDays: Math.max(1, Number(values.decayDays) || state.profile.decayDefaults.decayDays),
      updatedAt: new Date().toISOString(),
    };
    if (existing) Object.assign(existing, payload);
    else state.skills.push({ ...payload, id: id('skill'), totalXp: 0, lastActiveAt: '', activityScore: 100, activityStatus: 'active', archived: false, createdAt: new Date().toISOString() });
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

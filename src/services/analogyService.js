import { repository } from '../data/mockRepository.js';

function makeId(prefix) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

export function saveAnalogy(values, { confirm = false, dataRepository = repository } = {}) {
  return dataRepository.transact((state) => {
    const existing = state.analogies.find((item) => item.id === values.id);
    const now = new Date().toISOString();
    const analogy = {
      ...values,
      id: existing?.id || values.id || makeId('analogy'),
      concept: values.concept.trim(),
      tags: Array.isArray(values.tags) ? values.tags : String(values.tags || '').split(/[，,]/).map((tag) => tag.trim()).filter(Boolean),
      skillIds: Array.isArray(values.skillIds) ? values.skillIds : (values.skillIds ? [values.skillIds] : []),
      sourceLecture: values.sourceLecture ?? existing?.sourceLecture ?? '',
      mapping: Array.isArray(values.mapping) ? values.mapping : [{ conceptElement: values.concept, familiarElement: values.sourceContext, relationship: values.mapping || '' }],
      limitations: Array.isArray(values.limitations) ? values.limitations : String(values.limitations || '').split('\n').filter(Boolean),
      confusionPoints: Array.isArray(values.confusionPoints) ? values.confusionPoints : String(values.confusionPoints || '').split('\n').filter(Boolean),
      status: confirm
        ? (existing?.status === 'verified' ? 'verified' : 'organized')
        : (values.status || 'draft'),
      updatedAt: now,
    };
    if (existing) Object.assign(existing, analogy);
    else state.analogies.unshift({ ...analogy, createdAt: analogy.createdAt || now });
    return analogy.id;
  }).result;
}

export function parseAnalogyMapping(text = '') {
  return String(text).split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const arrow = line.match(/→|->/);
    if (!arrow) return { conceptElement: line.trim(), familiarElement: '', relationship: '' };
    const left = line.slice(0, arrow.index).trim();
    const right = line.slice(arrow.index + arrow[0].length).trim();
    const separator = right.search(/[：:]/);
    return {
      conceptElement: left,
      familiarElement: (separator < 0 ? right : right.slice(0, separator)).trim(),
      relationship: (separator < 0 ? '' : right.slice(separator + 1)).trim(),
    };
  }).filter((row) => row.conceptElement || row.familiarElement || row.relationship);
}

export function archiveAnalogy(id, dataRepository = repository) {
  return dataRepository.transact((state) => {
    const item = state.analogies.find((analogy) => analogy.id === id);
    if (!item) throw new Error('找不到這張類比卡。');
    if ((state.bossBattles || []).some((boss) => ['active', 'retreated'].includes(boss.status) && (boss.cardIds || []).includes(id))) {
      throw new Error('這張卡仍在可恢復的 Boss 名單內，請先完成、放棄戰鬥或恢復卡片，再封存。');
    }
    if (item.status !== 'archived') item.archivedFromStatus = item.status;
    item.status = 'archived';
    item.updatedAt = new Date().toISOString();
  }).state;
}

export function restoreAnalogy(id, dataRepository = repository) {
  return dataRepository.transact((state) => {
    const item = state.analogies.find((analogy) => analogy.id === id);
    if (!item) throw new Error('找不到這張類比卡。');
    item.status = ['draft', 'organized', 'verified'].includes(item.archivedFromStatus)
      ? item.archivedFromStatus
      : item.verifiedCount > 0 ? 'verified' : 'organized';
    delete item.archivedFromStatus;
    item.updatedAt = new Date().toISOString();
  }).state;
}

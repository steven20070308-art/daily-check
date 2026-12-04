import { repository } from '../data/mockRepository.js';

function makeId(prefix) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

export function generateMockAnalogy({ concept, sourceContext }) {
  const cleanConcept = concept.trim();
  const cleanContext = sourceContext.trim() || '日常生活中的排隊與分工';
  return {
    id: makeId('analogy'),
    concept: cleanConcept,
    summary: `「${cleanConcept}」的核心，是理解它如何運作、與其他要素如何互動。`,
    sourceContext: cleanContext,
    analogyText: `可以先把「${cleanConcept}」想成「${cleanContext}」：先找出兩者相似的運作關係，再檢查情境在哪裡不適用。`,
    mapping: [{ conceptElement: cleanConcept, familiarElement: cleanContext, relationship: '比較運作順序、角色與結果的對應關係。' }],
    limitations: ['這個比喻只協助建立直覺；實際規則仍以概念定義為準。'],
    confusionPoints: ['留意比喻中看起來相似、但概念定義不同的部分。'],
    tags: [],
    skillIds: [],
    status: 'draft',
    verifiedCount: 0,
    verificationNote: '',
    verificationRewardGranted: false,
    origin: 'mock-ai',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function saveAnalogy(values, { confirm = false } = {}) {
  return repository.transact((state) => {
    const existing = state.analogies.find((item) => item.id === values.id);
    const now = new Date().toISOString();
    const analogy = {
      ...values,
      id: existing?.id || values.id || makeId('analogy'),
      concept: values.concept.trim(),
      tags: Array.isArray(values.tags) ? values.tags : String(values.tags || '').split(/[，,]/).map((tag) => tag.trim()).filter(Boolean),
      skillIds: Array.isArray(values.skillIds) ? values.skillIds : (values.skillIds ? [values.skillIds] : []),
      mapping: Array.isArray(values.mapping) ? values.mapping : [{ conceptElement: values.concept, familiarElement: values.sourceContext, relationship: values.mapping || '' }],
      limitations: Array.isArray(values.limitations) ? values.limitations : String(values.limitations || '').split('\n').filter(Boolean),
      confusionPoints: Array.isArray(values.confusionPoints) ? values.confusionPoints : String(values.confusionPoints || '').split('\n').filter(Boolean),
      status: confirm ? 'organized' : (values.status || 'draft'),
      updatedAt: now,
    };
    if (existing) Object.assign(existing, analogy);
    else state.analogies.unshift({ ...analogy, createdAt: analogy.createdAt || now });
    return analogy.id;
  }).result;
}

export function archiveAnalogy(id) {
  return repository.transact((state) => {
    const item = state.analogies.find((analogy) => analogy.id === id);
    if (!item) throw new Error('找不到這張類比卡。');
    item.status = 'archived';
    item.updatedAt = new Date().toISOString();
  }).state;
}

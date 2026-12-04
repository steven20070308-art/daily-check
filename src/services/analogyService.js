import { repository } from '../data/mockRepository.js';

function makeId(prefix) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

const familiarTerms = [
  '電子郵件','咖啡店','收銀台','借書證','寄件人','收件人','購物車','資料夾','點餐','出餐','取餐','排隊','叫號','隊伍',
  '餐廳','顧客','菜單','店員','廚房','廚師','郵局','包裹','郵差','分揀','配送','圖書館','讀者','書本','書架','借書','還書',
  '老師','學生','教室','作業','測驗','學校','超市','商品','貨架','結帳','公車','乘客','車站','司機','路線','站牌',
  '銀行','帳戶','存款','提款','轉帳','球隊','球員','教練','球門','食材','食譜','料理','廚房','信箱','寄件','收件',
];
const analogyRoles = ['參與角色','輸入或需求','處理步驟','輸出或結果'];

export function extractContextElements(sourceContext) {
  const context = String(sourceContext || '').trim();
  if (!context) return [];
  const matches = familiarTerms
    .map((term) => ({ term, index: context.indexOf(term) }))
    .filter((item) => item.index >= 0)
    .sort((a, b) => a.index - b.index || b.term.length - a.term.length);
  const selected = [];
  let lastEnd = -1;
  for (const match of matches) {
    if (match.index < lastEnd || selected.includes(match.term)) continue;
    selected.push(match.term);
    lastEnd = match.index + match.term.length;
  }
  if (selected.length) return selected.slice(0, 8);

  const segments = context
    .split(/[，,、；;：:.!?\n→]+|(?:然後|接著|之後|最後|完成後|再來)/)
    .map((part) => part.replace(/^(例如|像是|我熟悉的情境是|在)/, '').trim())
    .filter((part) => part.length > 1);
  const uniqueSegments = [...new Set(segments)].slice(0, 8);
  return uniqueSegments.length ? uniqueSegments : [context];
}

export function generateMockAnalogy({ concept, sourceContext }) {
  const cleanConcept = String(concept || '').trim();
  const cleanContext = String(sourceContext || '').trim();
  if (!cleanConcept) throw new Error('請先輸入想學習的知識點。');
  if (!cleanContext) throw new Error('請描述一個你熟悉的情境。');
  const contextElements = extractContextElements(cleanContext);
  const mapping = contextElements.map((element, index) => ({
    conceptElement: analogyRoles[Math.min(index, analogyRoles.length - 1)],
    familiarElement: element,
    relationship: `在「${cleanContext}」中觀察「${element}」的作用，再對照「${cleanConcept}」中功能相近的部分；這是理解線索，需依知識點定義確認。`,
  }));
  const mappingSummary = mapping.map((item) => `${item.conceptElement}「${item.familiarElement}」`).join('，');
  const elementList = contextElements.join('、');
  const startElement = contextElements[0];
  const nextElement = contextElements[1] || contextElements[0];
  const resultElement = contextElements.at(-1);
  return {
    id: makeId('analogy'),
    concept: cleanConcept,
    summary: `用「${cleanContext}」中的${elementList}作為具體線索，逐步理解「${cleanConcept}」的角色與運作方式。`,
    sourceContext: cleanContext,
    analogyText: `把「${cleanConcept}」放進你熟悉的「${cleanContext}」來看。想像${elementList}各自在流程中有不同作用：${mappingSummary}。先用這些熟悉的角色和步驟建立直覺，再回到知識點本身核對定義。`,
    mapping,
    workedExample: `帶著情境走一次：\n1. 從「${startElement}」開始，找出它在「${cleanContext}」中做了什麼。\n2. 追蹤「${nextElement}」以及其他元素如何接續或互相影響。\n3. 看最後的「${resultElement}」有什麼結果，再對照「${cleanConcept}」中的條件、規則與結果。\n4. 改變一個情境元素，觀察結果是否改變；若情境和知識點對不上，就修正這個類比。`,
    memoryHook: `先看「${startElement}」如何開始，再追「${resultElement}」如何收尾；用這段熟悉流程記住「${cleanConcept}」的運作。`,
    selfCheckQuestion: `如果「${startElement}」改變了，「${cleanConcept}」中相應的規則或結果會怎麼變？試著用情境中的「${nextElement}」解釋。`,
    limitations: [`這是模擬生成的初步對照；「${cleanContext}」中的元素不一定與「${cleanConcept}」完全相同，請依課程定義修正角色與流程。`],
    confusionPoints: [`不要只因「${contextElements.at(-1)}」看起來像結果，就假設它等同「${cleanConcept}」的實際結果；請核對概念條件與限制。`],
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

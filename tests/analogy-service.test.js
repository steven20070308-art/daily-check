import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMockAnalogy } from '../src/services/analogyService.js';

test('mock AI analogy uses items from the learner supplied familiar scenario', () => {
  const draft = generateMockAnalogy({
    concept: '資料結構中的佇列',
    sourceContext: '餐廳點餐情境：顧客、菜單、廚房、店員、出餐',
  });
  const familiarElements = draft.mapping.map((item) => item.familiarElement);
  for (const element of ['顧客', '菜單', '廚房', '店員', '出餐']) assert.ok(familiarElements.includes(element));
  assert.match(draft.analogyText, /資料結構中的佇列/);
  assert.match(draft.analogyText, /顧客、菜單、廚房、店員、出餐/);
  assert.match(draft.mapping[0].relationship, /餐廳點餐情境/);
  assert.match(draft.workedExample, /帶著情境走一次/);
  assert.match(draft.memoryHook, /佇列/);
  assert.match(draft.selfCheckQuestion, /如果/);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.origin, 'mock-ai');
});

test('mock AI analogy splits a described scenario into context elements and requires both inputs', () => {
  const draft = generateMockAnalogy({ concept: '非同步程式設計', sourceContext: '手作流程：準備材料、組裝、等待乾燥、完成作品' });
  assert.deepEqual(draft.mapping.map((item) => item.familiarElement), ['手作流程', '準備材料', '組裝', '等待乾燥', '完成作品']);
  assert.throws(() => generateMockAnalogy({ concept: '佇列', sourceContext: '' }), /描述一個你熟悉的情境/);
  assert.throws(() => generateMockAnalogy({ concept: '', sourceContext: '排隊' }), /輸入想學習的知識點/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalogyDraft, validateAnalogyInput } from '../src/domain/analogyDraft.js';
import { parseStructuredJson } from '../src/domain/structuredJson.js';
import { buildStudyConceptPrompt, generateAnalogyDraftWithModel } from '../src/services/firebaseAiService.js';

const generated = {
  summary: '奈許均衡是每位參與者在其他人策略固定時，都沒有單方面改變策略來改善自身結果的狀態。',
  analogyText: '球員依局勢選擇傳球或投籃；若隊友和對手的選擇固定，自己單獨換策略都不會更好，就呈現類似的穩定性。比賽與賽局模型的報酬和資訊假設仍不同。',
  mapping: [
    { conceptElement: '參與者', familiarElement: '球員', relationship: '雙方都會選擇行動並考慮彼此策略。' },
    { conceptElement: '策略', familiarElement: '傳球或投籃', relationship: '都是參與者可以採取的行動方案。' },
  ],
  workedExample: '帶著情境走一次：\n1. 球員依位置選擇傳球或投籃。\n2. 固定隊友與對手的選擇後，檢查自己單獨改變會不會得分更多。\n3. 若單獨改變都沒有更好的結果，便像奈許均衡的穩定條件。',
  confusionPoints: ['均衡不代表每個人的結果都最好。'],
  selfCheckQuestion: '若只有一名球員改變選擇，其他人的策略固定，什麼條件下目前狀態才符合均衡？',
  selfCheckAnswer: '若有人能單方面改變策略而改善結果，目前狀態就不是均衡。',
  memoryHook: '別人不動時，自己單改也占不到便宜。',
  limitations: ['真實籃球包含團隊配合、機率與訊息不完整，不一定符合簡化賽局模型。'],
  tags: ['賽局理論', '策略'],
};

test('AI analogy draft keeps the supplied concept and scenario and provides teachable mappings', () => {
  const draft = createAnalogyDraft({
    concept: '奈許均衡',
    sourceContext: '體育運動：籃球；球員、隊友、對手、傳球、投籃',
    generated,
    now: new Date('2026-12-04T05:00:00.000Z'),
  });
  assert.equal(draft.concept, '奈許均衡');
  assert.match(draft.sourceContext, /籃球/);
  assert.equal(draft.mapping.length, 2);
  assert.match(draft.mapping[0].relationship, /選擇/);
  assert.match(draft.analogyText, /比賽與賽局模型的.*不同/);
  assert.match(draft.limitations[0], /不一定符合/);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.origin, 'firebase-ai');
});

test('AI input validation rejects missing and oversized user input', () => {
  assert.throws(() => validateAnalogyInput({ concept: '奈許均衡', sourceContext: '' }), /描述一個你熟悉的情境/);
  assert.throws(() => validateAnalogyInput({ concept: '', sourceContext: '籃球' }), /輸入想學習的知識點/);
  assert.throws(() => validateAnalogyInput({ concept: '概念'.repeat(201), sourceContext: '情境' }), /200 字以內/);
});

test('AI output validation rejects weak mappings or incomplete teaching drafts', () => {
  assert.throws(() => createAnalogyDraft({ concept: '概念', sourceContext: '情境', generated: { ...generated, mapping: [] } }), /對照不足/);
  assert.throws(() => createAnalogyDraft({ concept: '概念', sourceContext: '情境', generated: { ...generated, memoryHook: '' } }), /草稿不完整/);
  assert.throws(() => createAnalogyDraft({ concept: '概念', sourceContext: '情境', generated: { ...generated, selfCheckAnswer: '' } }), /草稿不完整/);
});

test('structured Gemini responses accept JSON fences and surrounding prose', () => {
  assert.deepEqual(parseStructuredJson('```json\n{"summary":"核心定義"}\n```'), { summary: '核心定義' });
  assert.deepEqual(parseStructuredJson('結果如下：\n{"summary":"核心定義","text":"含有 } 字元"}\n完成'), { summary: '核心定義', text: '含有 } 字元' });
});

test('structured Gemini responses reject incomplete or non-object JSON clearly', () => {
  assert.throws(() => parseStructuredJson('{"summary":"截斷'), /不是完整 JSON/);
  assert.throws(() => parseStructuredJson('["not", "an object"]'), /格式不正確/);
});

test('AI draft generation retries once with a shorter prompt after truncated JSON', async () => {
  const prompts = [];
  const model = {
    async generateContent(prompt) {
      prompts.push(prompt);
      const text = prompts.length === 1 ? '{"summary":"截斷' : JSON.stringify(generated);
      return { response: { candidates: [{ finishReason: prompts.length === 1 ? 'MAX_TOKENS' : 'STOP' }], text: () => text } };
    },
  };

  const draft = await generateAnalogyDraftWithModel(model, { concept: '奈許均衡', sourceContext: '籃球比賽中的球員和策略' });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /上一份回覆被截斷/);
  assert.match(prompts[0], /來源摘要與依據僅供生成時參考/);
  assert.match(prompts[0], /不要在摘要、類比說明或範例中提及提示詞規則/);
  assert.equal(draft.concept, '奈許均衡');
  assert.equal(draft.mapping.length, 2);
});

test('study concept extraction asks for neutral contexts without revealing concept mappings', () => {
  const prompt=buildStudyConceptPrompt();
  assert.match(prompt,/情境描述；可用人物、物件、規則或流程/);
  assert.match(prompt,/不要提及知識點名稱、解答、機制解釋或情境元素與知識點之間的對應/);
});

test('AI draft generation gives a clear message if the recovery response is also truncated', async () => {
  let calls = 0;
  const model = {
    async generateContent() {
      calls += 1;
      return { response: { candidates: [{ finishReason: 'MAX_TOKENS' }], text: () => '{"summary":"截斷' } };
    },
  };
  await assert.rejects(
    generateAnalogyDraftWithModel(model, { concept: '奈許均衡', sourceContext: '籃球比賽中的球員和策略' }),
    /連續回傳不完整草稿.*縮短情境描述.*原輸入仍保留/,
  );
  assert.equal(calls, 2);
});

test('AI generation forwards AbortSignal and stops without retrying after cancellation', async () => {
  const controller = new AbortController();
  let receivedSignal;
  let calls = 0;
  const model = {
    generateContent(_prompt, options) {
      calls += 1;
      receivedSignal = options.signal;
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
      });
    },
  };
  const pending = generateAnalogyDraftWithModel(model, { concept: '奈許均衡', sourceContext: '籃球比賽中的球員和策略' }, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error) => error.name === 'AbortError');
  assert.equal(receivedSignal, controller.signal);
  assert.equal(calls, 1);
});

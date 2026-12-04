import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderApp, renderLogin, renderModal, renderSearchResults } from '../src/ui/view.js';
import { createAnalogyDraft } from '../src/domain/analogyDraft.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const data = new MockRepository(new MemoryStorage(), () => new Date('2026-12-04T05:00:00.000Z')).load();
const now = new Date('2026-12-04T05:00:00.000Z');

test('signed-out view and all six application routes render complete shells', () => {
  const login = renderLogin();
  assert.match(login, /data-action="google-login"/);
  assert.match(login, /data-action="demo-login"/);
  assert.match(login, /使用流程/);
  assert.match(login, /比較相似處與差異/);
  const expected = {
    today: '今天值得做什麼',
    skills: '技能樹',
    analogies: '類比卡庫',
    tasks: '任務',
    history: '練習紀錄',
    settings: '個人偏好',
  };
  for (const [page, label] of Object.entries(expected)) {
    const html = renderApp({ page, data, now });
    assert.match(html, new RegExp(label));
    assert.match(html, /class="demo-guide"/);
    assert.match(html, /本頁教學指引/);
    assert.match(html, /查看操作步驟/);
    assert.match(html, /class="sidebar"/);
    assert.doesNotMatch(html, /undefined/);
  }
  const googleApp = renderApp({ page: 'today', data, now, isGoogleUser: true });
  assert.match(googleApp, /登出 Google 帳號/);
  assert.doesNotMatch(googleApp, /class="demo-guide"/);
  assert.match(googleApp, /class="player-level-card"/);
  assert.match(googleApp, /player-achievement-next/);
  assert.match(googleApp, /下一封號 Lv\. 10/);
  assert.match(googleApp, /player-title-icon/);
  assert.match(googleApp, /role="progressbar"/);
  assert.match(renderApp({ page: 'settings', data, now, isGoogleUser: true }), /尚未同步到 Firestore/);
});

test('modal views cover task, skill, attribute, AI, analogy, activity and record details', () => {
  const modals = [
    { type: 'quest' },
    { type: 'skill' },
    { type: 'attribute' },
    { type: 'ai' },
    { type: 'analogy' },
    { type: 'activity', questId: 'quest-login-model', markComplete: true },
    { type: 'skill-detail', item: data.skills[0] },
    { type: 'log-detail', item: data.activityLogs[0] },
    { type: 'confirm', title: '確認', message: '請確認。' },
  ];
  for (const modal of modals) {
    const html = renderModal(modal, data);
    assert.match(html, /role="dialog"/);
    assert.doesNotMatch(html, /undefined/);
  }
});

test('skill creation can preselect its parent attribute and archive actions expose current state', () => {
  const skillHtml = renderModal({ type: 'skill', attributeId: 'attr-analysis' }, data);
  assert.match(skillHtml, /<option value="attr-analysis" selected>/);

  const archivedData = structuredClone(data);
  archivedData.attributes.find((item) => item.id === 'attr-analysis').archived = true;
  archivedData.skills.find((item) => item.id === 'skill-system-analysis').archived = true;
  const html = renderApp({ page: 'skills', data: archivedData, now, filters: { showArchivedSkills: true } });
  assert.match(html, /data-action="toggle-attribute" data-id="attr-analysis" data-archived="true"/);
  assert.match(html, /data-action="toggle-skill" data-id="skill-system-analysis" data-archived="true"/);
  assert.match(html, /data-action="toggle-skill" data-id="skill-js" data-archived="false"/);
});

test('activity form follows required-field rules and supports a custom verification method', () => {
  const html = renderModal({ type: 'activity', questId: 'quest-login-model' }, data);
  assert.match(html, /name="durationMin"[^>]*required[^>]*max="600"/);
  assert.match(html, /data-xp-preview/);
  assert.match(html, /填入分鐘數後，這裡會即時顯示 XP 預估/);
  assert.match(html, /name="result"/);
  assert.doesNotMatch(html, /name="result"[^>]*required/);
  assert.match(html, /data-verification-custom hidden/);
  assert.match(html, /name="verificationTypeOther"[^>]*disabled/);
  assert.match(html, /name="verificationEvidence"/);
  assert.match(html, /驗證方式（選填）/);
  assert.match(html, /關聯類比卡（選填）/);
  assert.match(html, /日常任務不必選/);
  assert.doesNotMatch(html, /name="analogyId" required/);
  assert.doesNotMatch(html, /name="verificationEvidence"[^>]*required/);
});

test('latest activity details offer safe undo and show repeat-task XP reductions', () => {
  const latestData = structuredClone(data);
  const log = { ...structuredClone(latestData.activityLogs[0]), id: 'log-undoable', xpBreakdown: { baseXp: 10, repeatTaskReduction: -5 }, undoSnapshot: {} };
  latestData.activityLogs.unshift(log);
  const html = renderModal({ type: 'log-detail', item: log }, latestData);
  assert.match(html, /data-action="undo-log" data-id="log-undoable"/);
  assert.match(html, /同任務當日遞減/);
  assert.match(html, /-5 XP/);
});

test('settings expose the base XP time block and explain repeat-task reductions', () => {
  const html = renderApp({ page: 'settings', data, now });
  assert.match(html, /name="baseXpBlockMinutes"/);
  assert.match(html, /任務基礎 XP 每滿設定分鐘累積一段/);
});

test('analogy generator clearly asks for a knowledge point and familiar context elements', () => {
  const input = renderModal({ type: 'ai' }, data);
  assert.match(input, /想學習的知識點/);
  assert.match(input, /熟悉的情境與其中元素/);
  assert.match(input, /Firebase AI Logic 傳給 Gemini/);
  assert.match(input, /不會自動保存或確認/);

  const draft = createAnalogyDraft({
    concept: '奈許均衡',
    sourceContext: '籃球比賽，球員選擇傳球或投籃',
    generated: {
      summary: '其他參與者策略固定時，沒有單方面改變策略就能改善自身結果的狀態。',
      analogyText: '球員選擇傳球或投籃；在隊友與對手策略固定時，單獨改變若不能改善結果，就類似均衡。真實比賽與模型條件不同。',
      mapping: [
        { conceptElement: '參與者', familiarElement: '球員', relationship: '各自選擇行動。' },
        { conceptElement: '策略', familiarElement: '傳球或投籃', relationship: '是可選的行動方案。' },
      ],
      workedExample: '帶著情境走一次：\n1. 球員依局勢選擇傳球或投籃。\n2. 隊友與對手固定時，檢查自己改變是否更好。',
      confusionPoints: ['均衡不表示結果最好。'],
      selfCheckQuestion: '其他策略固定時，什麼情況下單獨改變會更好？',
      memoryHook: '別人不動時，自己單改也沒有好處。',
      limitations: ['真實比賽的規則比簡化模型複雜。'],
      tags: ['賽局理論'],
    },
  });
  const editor = renderModal({ type: 'analogy', item: draft }, data);
  assert.match(editor, /Gemini 已分析知識點/);
  assert.match(editor, /先釐清知識點/);
  assert.match(editor, /用熟悉情境對比/);
  assert.match(editor, /逐項對照/);
  assert.match(editor, /帶例子走一次/);
  assert.match(editor, /換你想想/);
  assert.match(editor, /一句話記住/);
  assert.match(editor, /類比限制/);
  assert.match(editor, /知識點與情境元素對應/);

  const analogyData = structuredClone(data);
  analogyData.analogies.push(draft);
  const cardList = renderApp({ page: 'analogies', data: analogyData, now, filters: {} });
  assert.match(cardList, /帶例子練習與記憶提示/);
});

test('task and activity history screens filter by skill, and history filters by date and task', () => {
  const tasks = renderApp({ page: 'tasks', data, now, filters: { taskScope: 'all', taskSkill: 'skill-system-analysis' } });
  assert.match(tasks, /完成登入流程資料模型/);
  assert.doesNotMatch(tasks, /整理演算法類比卡/);
  assert.match(tasks, /name="taskSkill"/);

  const history = renderApp({ page: 'history', data, now, filters: { historySkill: 'skill-data-structures', historyFrom: '2026-12-02', historyTo: '2026-12-02', historyQuest: 'quest-queue-card' } });
  assert.match(history, /seed-log-2/);
  assert.doesNotMatch(history, /seed-log-4/);
  assert.match(history, /name="historyFrom"/);
  assert.match(history, /name="historyQuest"/);
});

test('global search finds seeded task, skill and analogy content', () => {
  assert.match(renderSearchResults('登入', data), /完成登入流程資料模型/);
  assert.match(renderSearchResults('JavaScript', data), /JavaScript/);
  assert.match(renderSearchResults('佇列', data), /佇列/);
  assert.equal(renderSearchResults('x', data), '');
});

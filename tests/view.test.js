import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderApp, renderLogin, renderModal, renderSearchResults } from '../src/ui/view.js';
import { generateMockAnalogy } from '../src/services/analogyService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const data = new MockRepository(new MemoryStorage(), () => new Date('2026-12-04T05:00:00.000Z')).load();
const now = new Date('2026-12-04T05:00:00.000Z');

test('signed-out view and all six application routes render complete shells', () => {
  assert.match(renderLogin(), /使用 Google 登入（模擬）/);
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
    assert.match(html, /class="sidebar"/);
    assert.doesNotMatch(html, /undefined/);
  }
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
  assert.match(html, /name="durationMin"[^>]*required/);
  assert.match(html, /name="result"/);
  assert.doesNotMatch(html, /name="result"[^>]*required/);
  assert.match(html, /data-verification-custom hidden/);
  assert.match(html, /name="verificationTypeOther"[^>]*disabled/);
  assert.match(html, /name="verificationEvidence"/);
});

test('analogy generator clearly asks for a knowledge point and familiar context elements', () => {
  const input = renderModal({ type: 'ai' }, data);
  assert.match(input, /想學習的知識點/);
  assert.match(input, /熟悉的情境與其中元素/);
  assert.match(input, /顧客、菜單、廚房、店員、出餐/);
  assert.match(input, /不會將內容送到外部 AI/);

  const draft = generateMockAnalogy({ concept: '佇列', sourceContext: '顧客、菜單、廚房、店員、出餐' });
  const editor = renderModal({ type: 'analogy', item: draft }, data);
  assert.match(editor, /依你的知識點與情境元素建立逐項對照/);
  assert.match(editor, /逐項對照/);
  assert.match(editor, /帶例子走一次/);
  assert.match(editor, /換你想想/);
  assert.match(editor, /一句話記住/);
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

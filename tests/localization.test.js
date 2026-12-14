import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGE_OPTIONS, t, translateText } from '../src/domain/localization.js';
import { formatDate } from '../src/domain/date.js';
import { normalizeUiPreferences, readUiPreferences, writeUiPreferences, UI_PREFERENCES_KEY } from '../src/domain/uiPreferences.js';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderApp } from '../src/ui/view.js';

test('language menu offers Traditional Chinese and all eight requested languages', () => {
  assert.deepEqual(LANGUAGE_OPTIONS.map(([code]) => code), ['zh-TW', 'en', 'de', 'ja', 'ko', 'fr', 'id', 'es', 'pt-BR']);
});

test('offline session notices and network requirement are translated in every language', () => {
  for (const [language] of LANGUAGE_OPTIONS) {
    for (const key of ['auth-checking-account','offline-session-unconfirmed','auth-offline','offline-session-banner','local-session-loading','network-required']) {
      assert.ok(t(key,{},language), `${key} should have a ${language} translation`);
      if (language !== 'zh-TW') assert.notEqual(t(key,{},language), t(key,{},'zh-TW'), `${key} should not fall back to Chinese for ${language}`);
    }
  }
});

test('import snapshot restore confirmation includes its saved time and explains later progress is lost', () => {
  const date = '12/8/2026, 9:15 PM';
  const chinese = t('restore-import-snapshot-confirm', { date }, 'zh-TW');
  const english = t('restore-import-snapshot-confirm', { date }, 'en');
  assert.ok(chinese.includes(date));
  assert.match(chinese, /之後的進度會消失/);
  assert.ok(english.includes(date));
  assert.match(english, /progress made afterward will be lost/);
});

test('daily XP soft-cap labels are translated in every supported language', () => {
  for (const [language] of LANGUAGE_OPTIONS.filter(([code]) => code !== 'zh-TW')) {
    assert.notEqual(translateText('每日 XP 軟上限', language), '每日 XP 軟上限');
    assert.notEqual(translateText('超出上限後按設定比例計算：', language), '超出上限後按設定比例計算：');
    assert.notEqual(translateText('每日 XP 軟上限調整', language), '每日 XP 軟上限調整');
  }
});

test('AI daily usage reminders are translated and interpolate the shared account count', () => {
  for (const language of ['zh-TW','en','de','ja','ko','fr','id','es','pt-BR']) {
    const demo = t('ai-demo-usage-note',{},language);
    const account = t('ai-account-usage-note',{count:17},language);
    assert.doesNotMatch(demo,/undefined/);
    assert.doesNotMatch(account,/undefined|\{count\}/);
    assert.match(account,/17/);
    assert.doesNotMatch(t('demo-clear-ai-usage-note',{},language),/undefined/);
    assert.doesNotMatch(t('demo-login-ai-note',{},language),/undefined/);
  }
});

test('lecture batch end and cleanup notices are translated in every supported language', () => {
  for (const [language] of LANGUAGE_OPTIONS) {
    assert.doesNotMatch(t('lecture-batch-end',{},language), /undefined/);
    assert.doesNotMatch(t('lecture-batch-ended',{saved:2},language), /undefined/);
    assert.match(t('lecture-batch-ended',{saved:2},language), /2/);
  }
});

test('lecture grouping, duplicate notices, and review comparison are localized', () => {
  for (const [language] of LANGUAGE_OPTIONS) {
    for (const [key, params] of [
      ['analogy-lecture-filter-label',{}],
      ['analogy-lecture-group-label',{}],
      ['lecture-duplicate-existing',{concept:'Queue'}],
      ['lecture-review-result',{remembered:7,total:10}],
      ['review-comparison-note',{}],
    ]) assert.doesNotMatch(t(key,params,language),/undefined|\{(?:concept|remembered|total)\}/);
  }
});

test('appearance preferences normalize, persist, and recover from invalid stored values', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.deepEqual(normalizeUiPreferences({ theme: 'neon', language: 'xx' }), { theme: 'system', language: 'zh-TW' });
  assert.deepEqual(normalizeUiPreferences({ theme: 'light' }), { theme: 'light', language: 'zh-TW' });
  assert.deepEqual(normalizeUiPreferences({ theme: 'dark' }), { theme: 'dark', language: 'zh-TW' });
  assert.deepEqual(writeUiPreferences(storage, { theme: 'dark', language: 'pt-BR' }), { theme: 'dark', language: 'pt-BR' });
  assert.deepEqual(readUiPreferences(storage), { theme: 'dark', language: 'pt-BR' });
  values.set(UI_PREFERENCES_KEY, '{bad json');
  assert.deepEqual(readUiPreferences(storage), { theme: 'system', language: 'zh-TW' });
});

test('interface phrases and formatted dates use the selected locale', () => {
  assert.equal(translateText('深色模式', 'en'), 'Dark mode');
  assert.equal(translateText('介面語言', 'ja'), '表示言語');
  assert.equal(translateText('驗證方式（選填）', 'en'), 'Verification method (optional)');
  for (const [language] of LANGUAGE_OPTIONS.slice(1)) {
    assert.doesNotMatch(translateText('日常任務不必選；只有這次練習要用類比卡學習或驗證知識時才選。選擇後需填寫驗證證據。', language), /undefined/);
  }
  const date = new Date('2026-12-04T12:00:00Z');
  assert.equal(formatDate(date, 'UTC', { weekday: undefined, month: 'long', day: 'numeric' }, 'en'), 'December 4');
});

test('demo page guide headings and instructions are translated in every supported language', () => {
  assert.equal(translateText('本頁教學指引', 'en'), 'Guide to this page');
  assert.equal(translateText('查看操作步驟', 'ja'), '操作手順を見る');
  assert.equal(translateText('從今日建議開始，完成一小段練習即可累積技能經驗。', 'fr'), 'Commencez par la suggestion du jour. Une courte séance rapporte de l’expérience.');
  for (const language of ['en', 'de', 'ja', 'ko', 'fr', 'id']) {
    assert.notEqual(translateText('新增任務，填寫標題、關聯技能、難度和預估時間。', language), '新增任務，填寫標題、關聯技能、難度和預估時間。');
  }
});

test('Spanish and Portuguese translate key UI and demo instructions without undefined text', () => {
  assert.equal(translateText('今日儀表板', 'es'), 'Panel de hoy');
  assert.equal(translateText('深色模式', 'pt-BR'), 'Modo escuro');
  assert.equal(translateText('本頁教學指引', 'es'), 'Guía de esta página');
  assert.equal(translateText('本頁教學指引', 'pt-BR'), 'Guia desta página');
  assert.equal(translateText('從今日建議開始，完成一小段練習即可累積技能經驗。', 'es'), 'Empieza con la recomendación de hoy. Completa una práctica breve para ganar experiencia.');
  assert.equal(translateText('查看操作步驟', 'pt-BR'), 'Ver as etapas');
  assert.doesNotMatch(translateText('新的任意內容', 'es'), /undefined/);
  assert.equal(translateText('已驗證類比', 'es'), 'Analogías verificadas');
});

test('time-based greetings and rolling seven-day labels are localized', () => {
  assert.match(translateText('午安，測試者', 'en'), /Good afternoon/);
  assert.match(translateText('晚安，測試者', 'es'), /Buenas noches/);
  assert.match(translateText('連續練習', 'de'), /Übungsserie/);
  assert.match(translateText('近 7 日有效練習', 'pt-BR'), /últimos 7 dias/);
});

test('Spanish translates newly verified cards as verified, not analyzed', () => {
  const translated = translateText('2 張本週新驗證', 'es');
  assert.match(translated, /verificadas/);
  assert.doesNotMatch(translated, /analizadas/);
});

test('new XP and undo guidance is translated across every supported locale', () => {
  for (const [language] of LANGUAGE_OPTIONS.slice(1)) {
    const guidance = translateText('單筆練習最多 600 分鐘。未滿 10 分鐘不給任務基礎 XP；同一任務當日第 2 次起，任務 XP 依序為 50%、25%。', language);
    assert.doesNotMatch(guidance, /undefined/);
    assert.notEqual(guidance, '單筆練習最多 600 分鐘。未滿 10 分鐘不給任務基礎 XP；同一任務當日第 2 次起，任務 XP 依序為 50%、25%。');
  }
  for (const [language] of LANGUAGE_OPTIONS.slice(1)) {
    assert.notEqual(translateText('預計獲得', language), '預計獲得');
    assert.notEqual(translateText('基礎 XP 每段分鐘', language), '基礎 XP 每段分鐘');
  }
});

test('local-storage usage notices are translated in all supported locales', () => {
  for (const [language] of LANGUAGE_OPTIONS.slice(1)) {
    assert.notEqual(translateText('本機資料使用量估算', language), '本機資料使用量估算');
    assert.doesNotMatch(translateText('資料量接近估算容量，請先匯出 JSON 備份。', language), /undefined/);
  }
});

test('English rendered pages contain no untranslated Chinese UI text', () => {
  const data = new MockRepository({ getItem: () => null, setItem() {} }, () => new Date('2026-12-04T05:00:00.000Z')).load();
  const pages = ['today', 'skills', 'analogies', 'tasks', 'history', 'achievements', 'settings'];
  const cjk = /[\u3400-\u9fff]/;
  for (const page of pages) {
    let html = renderApp({ page, data, now: new Date('2026-12-04T05:00:00.000Z'), uiPreferences: { theme: 'light', language: 'en' } });
    html = html.replace(/<select data-ui-language[\s\S]*?<\/select>/, ''); // Language names stay in their native script.
    html = html.replace(/>([^<>]+)</g, (_, text) => `>${translateText(text, 'en').replaceAll('喻見', '')}<`);
    html = html.replace(/\b(aria-label|placeholder|title)="([^"]*)"/g, (_, name, value) => `${name}="${translateText(value, 'en').replaceAll('喻見', '')}"`);
    const untranslated = [...html.matchAll(/>([^<>]+)</g)].map((match) => match[1].trim()).filter((text) => text && cjk.test(text));
    const untranslatedAttributes = [...html.matchAll(/\b(?:aria-label|placeholder|title)="([^"]*)"/g)].map((match) => match[1]).filter((value) => cjk.test(value));
    assert.deepEqual([...untranslated, ...untranslatedAttributes], [], `${page} page has untranslated fixed UI text`);
  }
});

test('English attention copy uses singular and plural grammar', () => {
  assert.equal(t('skills-need-attention', { n: 1 }, 'en'), '1 skill needs attention');
  assert.equal(t('skills-need-attention', { n: 2 }, 'en'), '2 skills need attention');
});

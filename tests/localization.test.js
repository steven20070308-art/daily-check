import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGE_OPTIONS, translateText } from '../src/domain/localization.js';
import { formatDate } from '../src/domain/date.js';
import { normalizeUiPreferences, readUiPreferences, writeUiPreferences, UI_PREFERENCES_KEY } from '../src/domain/uiPreferences.js';

test('language menu offers Traditional Chinese and all six requested languages', () => {
  assert.deepEqual(LANGUAGE_OPTIONS.map(([code]) => code), ['zh-TW', 'en', 'de', 'ja', 'ko', 'fr', 'id']);
});

test('appearance preferences normalize, persist, and recover from invalid stored values', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.deepEqual(normalizeUiPreferences({ theme: 'neon', language: 'xx' }), { theme: 'light', language: 'zh-TW' });
  assert.deepEqual(writeUiPreferences(storage, { theme: 'dark', language: 'ja' }), { theme: 'dark', language: 'ja' });
  assert.deepEqual(readUiPreferences(storage), { theme: 'dark', language: 'ja' });
  values.set(UI_PREFERENCES_KEY, '{bad json');
  assert.deepEqual(readUiPreferences(storage), { theme: 'light', language: 'zh-TW' });
});

test('interface phrases and formatted dates use the selected locale', () => {
  assert.equal(translateText('深色模式', 'en'), 'Dark mode');
  assert.equal(translateText('介面語言', 'ja'), '表示言語');
  const date = new Date('2026-12-04T12:00:00Z');
  assert.equal(formatDate(date, 'UTC', { weekday: undefined, month: 'long', day: 'numeric' }, 'en'), 'December 4');
});

export const UI_PREFERENCES_KEY = 'analogy-rpg-ui-preferences-v1';
export const DEFAULT_UI_PREFERENCES = Object.freeze({ theme: 'light', language: 'zh-TW' });

export function normalizeUiPreferences(value = {}) {
  return {
    theme: value.theme === 'dark' ? 'dark' : 'light',
    language: ['zh-TW', 'en', 'de', 'ja', 'ko', 'fr', 'id', 'es', 'pt-BR'].includes(value.language) ? value.language : 'zh-TW',
  };
}

export function readUiPreferences(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem(UI_PREFERENCES_KEY);
    return normalizeUiPreferences(saved ? JSON.parse(saved) : DEFAULT_UI_PREFERENCES);
  } catch {
    return { ...DEFAULT_UI_PREFERENCES };
  }
}

export function writeUiPreferences(storage = globalThis.localStorage, value = {}) {
  const normalized = normalizeUiPreferences(value);
  try {
    storage?.setItem(UI_PREFERENCES_KEY, JSON.stringify(normalized));
  } catch {
    // The interface still works if browser storage is unavailable.
  }
  return normalized;
}

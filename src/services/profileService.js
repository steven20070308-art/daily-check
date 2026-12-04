import { repository, DEMO_SESSION_KEY } from '../data/mockRepository.js';
import { isValidTimeZone } from '../domain/date.js';

export function updateProfile(values) {
  return repository.transact((state) => {
    if (values.timezone && !isValidTimeZone(values.timezone)) throw new Error('請選擇有效的時區。');
    if (values.reminderTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.reminderTime)) throw new Error('提醒時間格式不正確。');
    state.profile = {
      ...state.profile,
      timezone: values.timezone || state.profile.timezone,
      reminderTime: values.reminderTime ?? state.profile.reminderTime,
      reminderEnabled: values.reminderEnabled ?? state.profile.reminderEnabled,
      xpRules: {
        ...state.profile.xpRules,
        ...(values.xpRules || {}),
        difficultyBonus: { ...state.profile.xpRules.difficultyBonus, ...(values.xpRules?.difficultyBonus || {}) },
      },
      decayDefaults: { ...state.profile.decayDefaults, ...(values.decayDefaults || {}) },
      updatedAt: new Date().toISOString(),
    };
  }).state;
}

export function exportUserData(state) {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    formatVersion: 1,
    data: state,
  }, null, 2);
}

export function deleteDemoAccount(storage = globalThis.localStorage) {
  repository.clear();
  try { storage?.removeItem(DEMO_SESSION_KEY); } catch { /* mock session fallback */ }
}

export function resetDemoData() {
  return repository.reset();
}

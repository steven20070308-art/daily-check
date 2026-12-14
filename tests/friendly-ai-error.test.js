import test from 'node:test';
import assert from 'node:assert/strict';
import { friendlyAiError } from '../src/services/friendlyAiError.js';

test('Gemini quota, App Check, network, and unknown errors use safe localized copy', () => {
  const cases = [
    [{ message:'[GoogleGenerativeAI Error] https://firebasevertexai.googleapis.com/v1/projects/daily-check-rpg-20261204 [429] RESOURCE_EXHAUSTED quota exceeded' }, /目前使用的人比較多，請約 30 秒後再試/],
    [{ message:'AppCheck: reCAPTCHA error.' }, /安全驗證沒有通過，請重新整理頁面再試/],
    [{ message:'Failed to fetch https://private.example/api/projects/daily-check-rpg' }, /連線不穩，請確認網路後再試/],
    [{ message:'unexpected private server detail https://private.example/projects/daily-check-rpg' }, /AI 暫時無法回應，請稍後再試/],
  ];
  for (const [error, expected] of cases) {
    const message = friendlyAiError(error);
    assert.match(message, expected);
    assert.doesNotMatch(message, /https?:|projects\/|daily-check-rpg|Failed to execute|GoogleGenerativeAI/);
  }
  assert.match(friendlyAiError({code:'RESOURCE_EXHAUSTED',retryDelay:'12s'},'en'), /12 seconds/);
  assert.match(friendlyAiError({code:'429',details:{retryDelay:{seconds:7}}}), /約 7 秒/);
  assert.match(friendlyAiError({message:'[429 RESOURCE_EXHAUSTED] Please retry in 37.2s'}), /約 38 秒/);
  assert.match(friendlyAiError({code:'UNAVAILABLE'}), /AI 目前忙碌/);
  assert.match(friendlyAiError({status:503,message:'overloaded'},'en'), /AI is busy/);
});

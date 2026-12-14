import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDirectionQuestionnaire } from '../src/services/directionQuestionnaireFlow.js';

test('save-only questionnaire saves answers, closes its dialog, and gives clear feedback', () => {
  const answers = { fields:{ interests:{value:['繪畫'],includeInAi:true} }, updatedAt:'2026-12-15T00:00:00.000Z' };
  const profile = {};
  let modalOpen = true;
  let toast = '';
  saveDirectionQuestionnaire(answers, {
    updateProfile:(patch) => Object.assign(profile,patch),
    closeDialog:() => { modalOpen=false; },
    notify:(message) => { toast=message; },
  });
  assert.deepEqual(profile.learnerProfile,answers);
  assert.equal(modalOpen,false);
  assert.equal(toast,'已保存你的回答，之後可在設定頁修改或刪除。');
});

test('save-only questionnaire confirmation is translated', () => {
  let toast='';
  saveDirectionQuestionnaire({}, {notify:(message)=>{toast=message;},language:'en'});
  assert.equal(toast,'Your answers are saved. You can edit or delete them later in Settings.');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { getTodaySetupState } from '../src/domain/onboarding.js';

const empty = () => ({ skills:[], analogies:[], bossBattles:[], quizSets:[], activityLogs:[] });

test('today setup state separates empty accounts from content without active skills', () => {
  assert.equal(getTodaySetupState(empty()),'empty');

  const withAnalogy=empty();
  withAnalogy.analogies=[{id:'card',status:'draft'}];
  assert.equal(getTodaySetupState(withAnalogy),'no-skills');

  const withBoss=empty();
  withBoss.bossBattles=[{id:'boss',status:'active'}];
  assert.equal(getTodaySetupState(withBoss),'no-skills');

  const withQuiz=empty();
  withQuiz.quizSets=[{id:'quiz-set'}];
  assert.equal(getTodaySetupState(withQuiz),'no-skills');

  const withPractice=empty();
  withPractice.activityLogs=[{id:'practice-log'}];
  assert.equal(getTodaySetupState(withPractice),'no-skills');

  const archivedSkillsAndDueCard=empty();
  archivedSkillsAndDueCard.skills=[{id:'old-skill',archived:true}];
  archivedSkillsAndDueCard.analogies=[{id:'due-card',status:'verified',nextReviewAt:'2026-12-04'}];
  assert.equal(getTodaySetupState(archivedSkillsAndDueCard),'no-skills');

  const withSkill=empty();
  withSkill.skills=[{id:'skill',archived:false}];
  assert.equal(getTodaySetupState(withSkill),'normal');
});

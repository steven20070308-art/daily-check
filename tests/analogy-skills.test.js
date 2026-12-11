import test from 'node:test';
import assert from 'node:assert/strict';
import { getAnalogyVerificationSkills } from '../src/domain/analogySkills.js';

test('verification uses linked active skills when available and falls back to all active skills otherwise', () => {
  const skills=[
    {id:'skill-a',name:'A'},
    {id:'skill-b',name:'B'},
    {id:'skill-archived',name:'Archived',archived:true},
  ];
  assert.deepEqual(getAnalogyVerificationSkills(skills,{skillIds:['skill-b']}),[skills[1]]);
  assert.deepEqual(getAnalogyVerificationSkills(skills,{skillIds:[]}),skills.slice(0,2));
  assert.deepEqual(getAnalogyVerificationSkills(skills,{skillIds:['skill-archived']}),skills.slice(0,2));
});

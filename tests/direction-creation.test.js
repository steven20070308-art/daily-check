import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirectionSelection, undoDirectionCreation } from '../src/services/directionCreationService.js';

function memoryRepository(overrides={}) {
  const repository={state:{profile:{decayDefaults:{decayDays:14,warningDays:3},xpRules:{baseXp:17}},attributes:[],skills:[],quests:[],...structuredClone(overrides)}};
  repository.load=()=>structuredClone(repository.state);
  repository.transact=(mutator)=>{const draft=structuredClone(repository.state);const result=mutator(draft);repository.state=draft;return {state:structuredClone(draft),result};};
  return repository;
}

function suggestion() {
  return {areas:[
    {selected:true,name:'程式設計',reason:'r',skills:[{selected:true,name:'JavaScript',description:'d',tasks:[{selected:true,title:'練習變數',description:'d',estimatedDurationMin:20,cadence:'weekly',difficulty:'easy'},{selected:true,title:'建立小範例',description:'d',estimatedDurationMin:15,cadence:'once',difficulty:'medium'}]}]},
    {selected:true,name:'語言',reason:'r',skills:[{selected:true,name:'日文',description:'d',tasks:[{selected:true,title:'學五個單字',description:'d',estimatedDurationMin:10,cadence:'weekly',difficulty:'easy'}]},{selected:true,name:'英文',description:'d',tasks:[{selected:true,title:'聽一段英文',description:'d',estimatedDurationMin:15,cadence:'weekly',difficulty:'medium'},{selected:true,title:'寫三句摘要',description:'d',estimatedDurationMin:20,cadence:'once',difficulty:'hard'}]}]},
  ],routineTips:[]};
}

test('one direction creation transaction can create 2 areas, 3 skills and 5 quests with configured XP',()=>{
  const repository=memoryRepository();
  const created=createDirectionSelection(suggestion(),repository,new Date('2026-12-14T00:00:00Z'));
  assert.deepEqual([created.attributes,created.skills,created.quests],[2,3,5]);
  assert.equal(repository.state.quests.length,5);
  assert.ok(repository.state.quests.every((quest)=>quest.baseXp===17));
  assert.equal(repository.state.quests[0].recurrence,'none');
  assert.ok(repository.state.quests.filter((quest)=>quest.title==='練習變數'||quest.title==='學五個單字').every((quest)=>quest.recurrence==='weekly'));
});

test('normalized existing areas and skills are reused and identical tasks are not duplicated',()=>{
  const repository=memoryRepository({
    attributes:[{id:'area-existing',name:' 程式　設計 ',archived:false}],
    skills:[{id:'skill-existing',attributeId:'area-existing',name:'javascript',archived:false}],
    quests:[{id:'quest-existing',skillId:'skill-existing',title:'練習變數'}],
  });
  const selected={areas:[{selected:true,name:'程式設計',skills:[{selected:true,name:'JavaScript',tasks:[{selected:true,title:'練習變數',cadence:'weekly'},{selected:true,title:'新的練習',cadence:'weekly'}]}]}],routineTips:[]};
  const created=createDirectionSelection(selected,repository);
  assert.deepEqual([created.attributes,created.skills,created.quests],[0,0,1]);
  assert.equal(repository.state.quests.filter((item)=>item.skillId==='skill-existing').length,2);
  assert.equal(repository.state.quests.find((item)=>item.title==='新的練習').skillId,'skill-existing');
});

test('a validation error rolls back the whole direction batch',()=>{
  const repository=memoryRepository();
  const before=repository.load();
  assert.throws(()=>createDirectionSelection({areas:[{selected:true,name:'Good',skills:[{selected:true,name:'Skill',tasks:[{selected:true,title:'Task'}]}]},{selected:true,name:'Bad',skills:[{selected:true,name:'',tasks:[]}]}]},repository),/技能名稱不可空白/);
  assert.deepEqual(repository.load(),before);
});

test('undo removes only this batch and leaves pre-existing records untouched',()=>{
  const repository=memoryRepository({attributes:[{id:'keep-area',name:'Existing'}],skills:[{id:'keep-skill',attributeId:'keep-area',name:'Existing skill'}]});
  const created=createDirectionSelection(suggestion(),repository);
  undoDirectionCreation(created.ids,repository);
  assert.deepEqual(repository.state.attributes.map((item)=>item.id),['keep-area']);
  assert.deepEqual(repository.state.skills.map((item)=>item.id),['keep-skill']);
  assert.equal(repository.state.quests.length,0);
});

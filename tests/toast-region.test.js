import test from 'node:test';
import assert from 'node:assert/strict';
import { captureToastMarkup, restoreToastMarkup } from '../src/ui/toastRegion.js';
import { createDirectionSelection, undoDirectionCreation } from '../src/services/directionCreationService.js';

test('route rendering preserves a direction creation toast and its undo action',()=>{
  const toast={innerHTML:'<span>Created learning items.</span><button data-action="undo-direction-creation">Undo</button>'};
  const root={querySelector:(selector)=>selector==='#toast-region'?toast:null};
  const savedMarkup=captureToastMarkup(root);
  toast.innerHTML='';
  assert.equal(restoreToastMarkup(root,savedMarkup),true);
  assert.match(toast.innerHTML,/data-action="undo-direction-creation"/);

  const repo={state:{profile:{decayDefaults:{decayDays:14,warningDays:3},xpRules:{baseXp:10}},attributes:[],skills:[],quests:[]}};
  repo.load=()=>structuredClone(repo.state);
  repo.transact=(mutator)=>{const draft=repo.load();const result=mutator(draft);repo.state=draft;return {state:draft,result};};
  const created=createDirectionSelection({areas:[{selected:true,name:'Area',skills:[{selected:true,name:'Skill',tasks:[{selected:true,title:'Task',estimatedDurationMin:15,cadence:'once'}]}]}]},repo);
  undoDirectionCreation(created.ids,repo);
  assert.deepEqual([repo.state.attributes.length,repo.state.skills.length,repo.state.quests.length],[0,0,0]);
});

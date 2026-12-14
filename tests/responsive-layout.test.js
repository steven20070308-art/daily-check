import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderApp, renderModal } from '../src/ui/view.js';
import { MockRepository } from '../src/data/mockRepository.js';

const cssPromise=readFile(new URL('../styles.css',import.meta.url),'utf8');
const data=new MockRepository({getItem:()=>null,setItem:()=>{},removeItem:()=>{}},()=>new Date('2026-12-04T05:00:00.000Z')).load();

test('small-screen buttons have 44px touch targets and shield actions stay on one line',async()=>{
  const css=await cssPromise;
  assert.match(css,/@media\s*\(max-width:\s*640px\)[\s\S]*?\.button\s*\{[^}]*min-height:\s*44px/);
  assert.match(css,/\.icon-button\s*\{[^}]*width:\s*44px;\s*height:\s*44px;\s*min-width:\s*44px;\s*min-height:\s*44px/);
  assert.match(css,/\.boss-card-row>\.button\s*\{[^}]*grid-column:\s*2\s*\/\s*-1;[^}]*justify-self:\s*start;[^}]*white-space:\s*nowrap;[^}]*min-width:\s*max-content/);
  assert.match(css,/@media\s*\(max-width:\s*640px\)[\s\S]*?\.boss-card-row\.is-shield>\.button\s*\{[^}]*grid-column:\s*2;[^}]*min-height:\s*44px/);
  assert.match(css,/html\[data-theme="dark"\] \.boss-card-row\.is-shield\{[^}]*color:/);
  const bosses=renderApp({page:'bosses',data,now:new Date('2026-12-04T05:00:00.000Z')});
  assert.match(bosses,/class="boss-card-row [^"]*is-shield/);
  assert.match(bosses,/data-action="edit-analogy"[^>]*>檢查草稿/);
  assert.match(css,/\.attribute-actions \.icon-button,\.skill-card-menu \.icon-button\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/);
  assert.match(css,/\.analogy-title-button\s*\{[^}]*min-height:\s*44px/);
  assert.match(css,/\.boss-shield-count\s*\{[^}]*min-height:\s*44px/);
});

test('review comparison panel uses consistent desktop and mobile padding',async()=>{
  const css=await cssPromise;
  assert.match(css,/\.review-comparison\s*\{[^}]*padding:\s*18px/);
  assert.match(css,/@media\s*\(max-width:\s*640px\)[\s\S]*?\.review-comparison\s*\{\s*padding:\s*13px/);
  const history=renderApp({page:'history',data,now:new Date('2026-12-04T05:00:00.000Z')});
  assert.match(history,/<section class="panel review-comparison">/);
});

test('skill icon controls retain accessible labels',()=>{
  const html=renderApp({page:'skills',data,now:new Date('2026-12-04T05:00:00.000Z')});
  for(const action of ['move-attribute','edit-attribute','toggle-attribute','edit-skill','toggle-skill']) {
    const element=html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`));
    assert.ok(element,`${action} is rendered`);
    assert.match(element[0],/aria-label="[^"]+"/);
  }
});

test('direction finder questionnaire and result use scrollable mobile layouts and 44px controls',async()=>{
  const css=await cssPromise;
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.modal-card:has\(\.direction-form\)[\s\S]*?max-height:calc\(100dvh - 20px\)/);
  assert.match(css,/\.direction-form-scroll,\.direction-tree-scroll\s*\{[^}]*overflow:auto/);
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.direction-result \.modal-actions \.button,\.direction-form \.modal-actions \.button \{ min-height:44px;/);
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.direction-personal-info \.modal-actions \.button \{ min-height:44px;/);
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.direction-answer-field \.check-field,\.direction-routine \.check-field \{ min-height:44px;/);
  const questionnaire=renderModal({type:'direction-finder',learnerProfile:null,aiAvailable:true,aiDailyLimit:15,aiUsageCount:0},data);
  assert.match(questionnaire,/class="direction-form-scroll"/);
  assert.match(questionnaire,/class="direction-answer-field"/);
  const result=renderModal({type:'direction-result',suggestion:{content:{summary:'Start small.',areas:[{name:'Math',reason:'Interest fit.',skills:[{name:'Algebra',description:'Practice.',reason:'Build basics.',tasks:[{title:'Solve five problems',description:'Start simply.',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:['Review before bed.']},usedFields:[]}},data);
  assert.match(result,/class="direction-tree-scroll"/);
  assert.match(result,/data-direction-create-submit/);
});

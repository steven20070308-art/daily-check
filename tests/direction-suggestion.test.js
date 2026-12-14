import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDirectionInput, cleanLearnerProfile, validateDirectionSuggestion } from '../src/domain/directionSuggestion.js';
import { suggestLearningDirectionsWithModel } from '../src/services/firebaseAiService.js';
import { consumeAiQuotaRequest, finishAiQuotaRequest } from '../src/services/aiQuotaFlow.js';

class MemoryStorage { constructor(){this.map=new Map();} getItem(key){return this.map.get(key)||null;} setItem(key,value){this.map.set(key,String(value));} removeItem(key){this.map.delete(key);} }

test('direction questionnaire only sends filled, opted-in answers',()=>{
  const learner=cleanLearnerProfile({fields:{
    interests:{value:[' 畫畫 ','日文'],includeInAi:true},
    ageRange:{value:'18-22',includeInAi:false},
    improvement:{value:'拖延',includeInAi:true},
    other:{value:'private detail',includeInAi:false},
  }});
  const built=buildDirectionInput({...learner,displayName:'Alice',email:'alice@example.com'});
  assert.deepEqual(built.input,{interests:['畫畫','日文'],improvement:'拖延'});
  assert.deepEqual(built.usedFields.map((item)=>item.key),['interests','improvement']);
  assert.equal(JSON.stringify(built).includes('alice@example.com'),false);
  assert.equal(JSON.stringify(built).includes('Alice'),false);
});

test('direction suggestion validator bounds counts and lengths and clamps task times',()=>{
  const tasks=Array.from({length:4},(_,index)=>({title:`Task ${index}`+'x'.repeat(40),description:'d'.repeat(150),estimatedDurationMin:index===0?1:100,difficulty:'invalid',cadence:'daily'}));
  const skills=Array.from({length:4},(_,index)=>({name:`Skill ${index}`+'n'.repeat(30),description:'d'.repeat(100),reason:'r'.repeat(100),tasks}));
  const areas=Array.from({length:4},(_,index)=>({name:`Area ${index}`+'n'.repeat(30),reason:'r'.repeat(120),skills}));
  const result=validateDirectionSuggestion({summary:'s'.repeat(250),areas,routineTips:Array.from({length:4},()=>`tip${'x'.repeat(90)}`)});
  assert.equal(result.areas.length,3);
  assert.equal(result.areas[0].name.length,20);
  assert.equal(result.areas[0].skills.length,3);
  assert.equal(result.areas[0].skills[0].name.length,20);
  assert.equal(result.areas[0].skills[0].tasks.length,3);
  assert.equal(result.areas[0].skills[0].tasks[0].estimatedDurationMin,5);
  assert.equal(result.areas[0].skills[0].tasks[1].estimatedDurationMin,60);
  assert.equal(result.areas[0].skills[0].tasks[0].difficulty,'medium');
  assert.equal(result.areas[0].skills[0].tasks[0].cadence,'once');
  assert.equal(result.summary.length,200);
  assert.equal(result.routineTips.length,3);
  assert.equal(result.routineTips[0].length,60);
});

test('direction suggestion rejects empty areas and malformed typed content',()=>{
  assert.throws(()=>validateDirectionSuggestion({summary:'empty',areas:[],routineTips:[]}),/沒有可用的學習領域/);
  assert.throws(()=>validateDirectionSuggestion({summary:'bad',areas:[{name:'A',reason:'r',skills:[]}],routineTips:[]}),/缺少可用技能/);
  assert.throws(()=>validateDirectionSuggestion({summary:'bad',areas:[{name:'A',reason:'r',skills:[{name:'S',description:'',reason:'',tasks:[{title:'T',description:'',estimatedDurationMin:'15'}]}]}],routineTips:[]}),/時間格式不正確/);
});

test('invalid AI direction output fails and returns the reserved demo quota',async()=>{
  const storage=new MemoryStorage();
  const request=await consumeAiQuotaRequest({storage,date:'2026-12-14',dailyLimit:50,demoLimit:15});
  const model={generateContent:async()=>({response:{text:()=>JSON.stringify({summary:'bad',areas:[],routineTips:[]})}})};
  await assert.rejects(suggestLearningDirectionsWithModel(model,{interests:['drawing']}),/沒有可用的學習領域/);
  await finishAiQuotaRequest(request,'failed',{storage});
  const next=await consumeAiQuotaRequest({storage,date:'2026-12-14',dailyLimit:50,demoLimit:15});
  assert.equal(next.count,1);
});

test('a sparse direction request adds the reminder that more answers improve relevance',async()=>{
  const suggestion={summary:'從興趣開始探索。',areas:[{name:'藝術',reason:'符合興趣',skills:[{name:'繪畫',description:'配色練習',reason:'容易開始',tasks:[{title:'畫色彩卡',description:'觀察三種配色',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:[]};
  const model={generateContent:async()=>({response:{text:()=>JSON.stringify(suggestion)}})};
  const result=await suggestLearningDirectionsWithModel(model,{interests:['drawing']});
  assert.match(result.summary,/提供更多資訊可以得到更貼近你的建議/);
  const english=await suggestLearningDirectionsWithModel(model,{interests:['drawing']},{language:'en'});
  assert.match(english.summary,/More information can help make these suggestions a better fit/);
});

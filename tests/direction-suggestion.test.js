import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDirectionInput, buildDirectionPrivacyCheck, cleanLearnerProfile, detectPersonalInfo, parseDirectionSuggestion, redactDirectionProfilePersonalInfo, serializeDirectionSuggestion, serializeLearnerProfile, validateDirectionSuggestion } from '../src/domain/directionSuggestion.js';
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

test('direction profiles and suggestions use compact Firestore-safe JSON strings and expand on read',()=>{
  const learner=cleanLearnerProfile({fields:Object.fromEntries(['ageRange','identity','education','workArea','interests','goals','goalNote','improvement','weeklyTime','learningStyles','other'].map((key)=>[key,{value:['interests','goals','learningStyles'].includes(key)?['x'.repeat(20)]: 'x'.repeat(key==='other'?200:key==='goalNote'||key==='improvement'?120:key==='workArea'?60:key==='education'?40:20),includeInAi:true}]))});
  const storedLearner=serializeLearnerProfile(learner);
  assert.deepEqual(Object.keys(storedLearner).sort(),['fieldsJson','updatedAt']);
  assert.ok(storedLearner.fieldsJson.length<=4000);
  const usedFields=Object.keys(learner.fields).map((key)=>({key,label:`direction-finder-${key}`}));
  const stored=serializeDirectionSuggestion({createdAt:'2026-12-14T00:00:00.000Z',usedFields,content:{summary:'Start small.',areas:[{name:'Art',reason:'Interest',skills:[{name:'Drawing',description:'Practice',reason:'Start small',tasks:[{title:'Draw',description:'One picture',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:[]}});
  assert.equal(stored.usedFields.length,10);
  assert.ok(stored.contentJson.length<=12000);
  assert.equal(parseDirectionSuggestion(stored).usedFields.length,11);
  assert.equal(parseDirectionSuggestion({...stored,contentJson:'not json'}),null);
});

test('personal information detector finds contact details while ignoring ordinary study details',()=>{
  const cases=[
    ['Email: test@example.com','email'],
    ['電話 0912 345 678','taiwan-mobile'],
    ['手機 0912-345-678','taiwan-mobile'],
    ['家裡電話 02-12345678','taiwan-landline'],
    ['身分證 A123456789','taiwan-id'],
    ['instagram.com/steven','personal-url'],
    ['https://www.facebook.com/steven.lin','personal-url'],
    ['fb.com/steven','personal-url'],
    ['threads.net/@steven','personal-url'],
    ['x.com/steven','personal-url'],
    ['twitter.com/steven','personal-url'],
    ['tiktok.com/@steven','personal-url'],
    ['linkedin.com/in/steven','personal-url'],
    ['github.com/steven20070308-art','personal-url'],
    ['youtube.com/@steven','personal-url'],
    ['youtube.com/channel/UC123','personal-url'],
    ['line.me/ti/p/abc','personal-url'],
    ['lin.ee/abc','personal-url'],
    ['t.me/steven','personal-url'],
    ['discord.gg/abc123','personal-url'],
    ['dcard.tw/@steven','personal-url'],
    ['bit.ly/3abcd','personal-url'],
    ['reurl.cc/abc','personal-url'],
    ['tinyurl.com/abc','personal-url'],
    ['example.com/profile?id=123','personal-url'],
    ['example.org/page?uid=123','personal-url'],
    ['我的 IG 是 @steven','social-handle'],
    ['IG：@steven_01','social-handle'],
    ['IG @steven','social-handle'],
    ['Instagram 帳號 steven_01','social-handle'],
    ['Line ID：abc123','social-handle'],
    ['LINE：abc123','social-handle'],
    ['Discord：name#1234','social-handle'],
    ['Threads @abc','social-handle'],
  ];
  for(const [value,type] of cases)assert.ok(detectPersonalInfo(value).some((item)=>item.types.includes(type)),value);
  for(const value of [
    '常看 YouTube.com 的教學','python.org 文件','https://www.khanacademy.org/','用 Notion.so 做筆記','想上 Hahow.in 的課',
    'www.coursera.org','python.org/3/tutorial','youtube.com/watch?v=abc123','我想學 Python 3.12','每週 3–7 小時',
    '學號 112403001','2026-12-14 要期中考','Python 的 @decorator 用法','寄信用 @ 符號','IG 是一個社群平台',
  ])assert.deepEqual(detectPersonalInfo(value),[],value);
});

test('privacy check identifies personal snippets while preserving the original opted-in input',()=>{
  const learner=cleanLearnerProfile({fields:{
    other:{value:'我的 IG 是 @steven，常看 YouTube.com 的教學',includeInAi:true},
    improvement:{value:'Email test@example.com',includeInAi:false},
  }});
  const checked=buildDirectionPrivacyCheck(learner);
  assert.equal(checked.input.other,'我的 IG 是 @steven，常看 YouTube.com 的教學');
  assert.deepEqual(checked.detectedMatches.map(({key,value,type})=>({key,value,type})),[{key:'other',value:'@steven',type:'social-handle'}]);
  assert.equal(redactDirectionProfilePersonalInfo(learner).fields.other.value,'我的 IG 是 〔已移除〕，常看 YouTube.com 的教學');
});

test('sending a flagged answer as-is preserves both the AI request text and saved answer',async()=>{
  const learner=cleanLearnerProfile({fields:{other:{value:'我的 IG 是 @steven',includeInAi:true}}});
  const savedAnswer=learner.fields.other.value;
  const privacy=buildDirectionPrivacyCheck(learner);
  let prompt='';
  const suggestion={summary:'Start with one small step.',areas:[{name:'學習',reason:'依照提供資訊探索。',skills:[{name:'基礎探索',description:'開始探索主題。',reason:'低門檻開始。',tasks:[{title:'列出感興趣的主題',description:'寫下三個主題。',estimatedDurationMin:15,difficulty:'easy',cadence:'once'}]}]}],routineTips:[]};
  const model={generateContent:async(value)=>{
    prompt=value;
    return {response:{text:()=>JSON.stringify(suggestion)}};
  }};
  await suggestLearningDirectionsWithModel(model,privacy.input);
  assert.match(prompt,/我的 IG 是 @steven/);
  assert.equal(learner.fields.other.value,savedAnswer);
  assert.equal(privacy.input.other,savedAnswer);
});

test('redacting detected contact details updates only opted-in free-text answers',()=>{
  const result=redactDirectionProfilePersonalInfo(cleanLearnerProfile({fields:{
    other:{value:'我的 Email 是 test@example.com，請聯絡我',includeInAi:true},
    improvement:{value:'大二常拖延',includeInAi:true},
    workArea:{value:'電話 0912-345-678',includeInAi:false},
  }}));
  const built=buildDirectionInput(result);
  assert.equal(built.input.other,'我的 Email 是 〔已移除〕，請聯絡我');
  assert.equal(built.input.improvement,'大二常拖延');
  assert.equal(Object.hasOwn(built.input,'workArea'),false);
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

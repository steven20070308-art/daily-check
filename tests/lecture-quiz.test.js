import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analogyVerificationEntryAction, calculateQuizScore, calculateQuizXp, defaultQuizQuestionCount, getDailyQuizXpBefore, getQuizXpCapSettings, gradeObjectiveQuizQuestion,
  allocateQuestionTypeBatches, allocateQuestionTypes, findCardForQuizConcept, formatQuizAnswerResponse, hasQuizReviewForCardToday, makeQuizResultState, markQuizAnswerReviewAdded, quizAttemptEarnsXpToday, quizResultReturnTarget, shuffleSingleChoiceQuestions, summarizeQuizMastery, validateGeneratedLectureQuiz, validateQuizSetRecord,
} from '../src/domain/lectureQuiz.js';
import { generateLectureQuizWithModel, buildLectureQuizPrompt, buildLectureQuizResponseSchema } from '../src/services/firebaseAiService.js';

const question = (overrides = {}) => ({
  id:'q1', type:'single', question:'Queue 的特性是？', options:['FIFO','LIFO','隨機','無順序'], answer:0,
  explanation:'先進先出。', concept:'Queue', evidence:'先進先出', difficulty:'standard', ...overrides,
});

test('verification entry routes drafts to edit, active cards to verification, and archived cards nowhere', () => {
  assert.equal(analogyVerificationEntryAction({status:'draft'}),'edit-draft');
  assert.equal(analogyVerificationEntryAction({status:'organized'}),'verify');
  assert.equal(analogyVerificationEntryAction({status:'verified'}),'verify');
  assert.equal(analogyVerificationEntryAction({status:'archived'}),'unavailable');
  assert.equal(analogyVerificationEntryAction(null),'unavailable');
  assert.deepEqual(quizResultReturnTarget({type:'quiz-result',quizSetId:'set-1',attempt:{id:'attempt-2'}}),{
    type:'quiz-result',quizSetId:'set-1',attemptId:'attempt-2',
  });
  assert.equal(quizResultReturnTarget({type:'quiz-result',quizSetId:'set-1'}),null);
});

test('generated quiz filters missing evidence, bad option counts, out-of-range answers and duplicate questions', () => {
  const result = validateGeneratedLectureQuiz({ questions:[
    question({ id:'missing-evidence', evidence:'' }),
    question({ id:'wrong-options', options:['FIFO','LIFO'] }),
    question({ id:'bad-answer', answer:4 }),
    question({ id:'valid-1' }),
    question({ id:'duplicate', question:'Queue 的特性是？' }),
    question({ id:'valid-2', question:'Queue 移除元素的順序為何？', answer:0 }),
    question({ id:'valid-3', question:'Queue 遵循哪個原則？', answer:0 }),
  ] }, { questionCount:5, questionTypes:['single'] });
  assert.equal(result.length,3);
  assert.throws(() => validateGeneratedLectureQuiz({ questions:[question({ evidence:'' }), question({ id:'bad', answer:8 })] }, { questionCount:5 }), { code:'AI_INSUFFICIENT_QUIZ_QUESTIONS' });
});

test('quiz concept lookup normalizes parentheses and case and prefers the same lecture', () => {
  const elsewhere={id:'other',concept:'Graph (graph)',sourceLecture:'Other',status:'verified'};
  const sameLecture={id:'same',concept:' Graph（Graph） ',sourceLecture:'Chapter 2',status:'verified'};
  const draft={id:'draft',concept:'Graph (GRAPH)',sourceLecture:'Chapter 2',status:'draft'};
  assert.equal(findCardForQuizConcept([elsewhere,sameLecture,draft],'Graph（graph）','Chapter 2').id,'same');
  assert.equal(findCardForQuizConcept([elsewhere],'Graph (Graph)','Missing').id,'other');
  assert.equal(findCardForQuizConcept([{...sameLecture,status:'archived'}],'Graph (Graph)','Chapter 2'),null);
  assert.equal(findCardForQuizConcept([{...sameLecture,status:'verified'}],'Not Graph','Chapter 2'),null);
});

test('attempt validation permits only a valid reviewAddedAt marker for the answer', () => {
  const set={id:'quiz',title:'Chapter',sourceLecture:'Chapter',sourceType:'cards',sourceFileId:'',sourceCardIds:[],createdAt:'2026-12-12T00:00:00.000Z',updatedAt:'2026-12-12T00:00:00.000Z',settings:{questionCount:5,questionTypes:['single'],difficulty:'standard',selectedItemIds:['Queue']},questions:[question()],attempts:[{id:'attempt',startedAt:'2026-12-12T00:00:00.000Z',finishedAt:'2026-12-12T00:00:00.000Z',answers:[{questionId:'q1',response:'1',score:0,feedback:'',selfAssessed:false,reviewAddedAt:'2026-12-12T01:00:00.000Z'}],score:0,xpGained:10}]};
  assert.equal(validateQuizSetRecord(set),true);
  set.attempts[0].answers[0].reviewCardId='card-1';
  assert.equal(validateQuizSetRecord(set),true);
  set.attempts[0].answers[0].reviewCardId='c'.repeat(81);
  assert.equal(validateQuizSetRecord(set),false);
  delete set.attempts[0].answers[0].reviewCardId;
  set.attempts[0].answers[0].reviewAddedAt='not-a-date';
  assert.equal(validateQuizSetRecord(set),false);
});

test('marking an answer as added to review is persistent and idempotent', () => {
  const quizSet={attempts:[{id:'attempt-1',answers:[{questionId:'q1',response:'0'}]}]};
  assert.equal(markQuizAnswerReviewAdded(quizSet,'attempt-1','q1','2026-12-12T01:00:00.000Z','card-1'),true);
  assert.equal(quizSet.attempts[0].answers[0].reviewAddedAt,'2026-12-12T01:00:00.000Z');
  assert.equal(quizSet.attempts[0].answers[0].reviewCardId,'card-1');
  assert.equal(markQuizAnswerReviewAdded(quizSet,'attempt-1','q1','2026-12-12T01:00:00.000Z','card-1'),false);
  assert.equal(quizSet.attempts[0].answers[0].reviewAddedAt,'2026-12-12T01:00:00.000Z');
});

test('one card can be added to quiz review only once per local day across quiz sets and attempts', () => {
  const card={id:'card-queue',concept:'Queue',sourceLecture:'Chapter',status:'verified'};
  const first={sourceLecture:'Chapter',questions:[question()],attempts:[{answers:[{questionId:'q1',response:'1',reviewAddedAt:'2026-12-13T01:00:00.000Z',reviewCardId:card.id}]}]};
  const second={sourceLecture:'Chapter',questions:[question({id:'q2'})],attempts:[{answers:[{questionId:'q2',response:'1',reviewAddedAt:'2026-12-13T02:00:00.000Z'}]}]};
  assert.equal(hasQuizReviewForCardToday([first],card.id,'2026-12-13','Asia/Taipei',[card]),true);
  assert.equal(hasQuizReviewForCardToday([first,second],card.id,'2026-12-13','Asia/Taipei',[card]),true);
  assert.equal(hasQuizReviewForCardToday([first,second],card.id,'2026-12-14','Asia/Taipei',[card]),false);
});

test('default quiz question count uses five for at most five sources and ten otherwise', () => {
  assert.equal(defaultQuizQuestionCount(4),5);
  assert.equal(defaultQuizQuestionCount(5),5);
  assert.equal(defaultQuizQuestionCount(6),10);
  assert.equal(defaultQuizQuestionCount(12),10);
});

test('question type allocation is even, prioritizes single then true-false then short, and remains balanced across batches', () => {
  const types=['short','true-false','single'];
  assert.deepEqual(allocateQuestionTypes(5,types),{single:2,'true-false':2,short:1});
  assert.deepEqual(allocateQuestionTypes(2,types),{single:1,'true-false':1,short:0});
  assert.deepEqual(allocateQuestionTypes(5,['single','true-false']),{single:3,'true-false':2});
  const batches=allocateQuestionTypeBatches(10,['single','true-false']);
  assert.deepEqual(batches,[{single:3,'true-false':2},{single:2,'true-false':3}]);
  assert.deepEqual(allocateQuestionTypeBatches(6,['single','true-false']),[{single:2,'true-false':3},{single:1,'true-false':0}]);
  const totals=batches.reduce((sum,item)=>({single:sum.single+item.single,'true-false':sum['true-false']+item['true-false']}),{single:0,'true-false':0});
  assert.deepEqual(totals,{single:5,'true-false':5});
  const threeTypeBatches=allocateQuestionTypeBatches(15,['short','true-false','single']);
  assert.deepEqual(threeTypeBatches,[{single:2,'true-false':2,short:1},{single:2,'true-false':1,short:2},{single:1,'true-false':2,short:2}]);
  const prompt=buildLectureQuizPrompt({type:'cards',cards:[]},{questionCount:5,questionTypes:['single','true-false'],typeAllocation:{single:3,'true-false':2}});
  assert.match(prompt,/單選題 3 題、是非題 2 題/);
});

test('Gemini quiz adapter parses strict JSON and applies the output validator', async () => {
  const payload={questions:[question({evidence:''}),question({id:'valid',question:'Queue 如何移除資料？'})]};
  let sentRequest;
  const model={generateContent:async(request)=>{sentRequest=request;return {response:{text:()=>JSON.stringify(payload)}};}};
  const result=await generateLectureQuizWithModel(model,{type:'cards',lectureName:'資料結構',cards:[{concept:'Queue',summary:'先進先出'}]},{questionCount:1,questionTypes:['single']});
  assert.equal(result.length,1);
  assert.match(String(sentRequest),/Queue/);
  assert.match(buildLectureQuizPrompt({type:'cards',cards:[{concept:'Queue',summary:'先進先出'}]},{questionCount:5}),/不可引入外部知識/);
});

test('quiz response schema limits the structured output to the supported question fields', () => {
  const Schema={
    string:()=>({kind:'string'}),
    array:(options)=>({kind:'array',...options}),
    object:(options)=>({kind:'object',...options}),
  };
  const schema=buildLectureQuizResponseSchema(Schema);
  assert.equal(schema.properties.questions.kind,'array');
  assert.equal(schema.properties.questions.maxItems,5);
  assert.deepEqual(Object.keys(schema.properties.questions.items.properties),[
    'id','type','question','options','answer','explanation','concept','evidence','difficulty',
  ]);
});

test('long generated quiz fields are truncated and the item remains usable', () => {
  const long=validateGeneratedLectureQuiz({questions:[question({
    question:'題'.repeat(260),
    options:['選'.repeat(90),'第二個','第三個','第四個'],
    explanation:'解析'.repeat(140),
    concept:'概念'.repeat(50),
    evidence:'證據'.repeat(70),
  })]},{questionCount:1,questionTypes:['single']});
  assert.equal(long.length,1);
  assert.equal(long[0].question.length,250);
  assert.equal(long[0].options[0].length,80);
  assert.equal(long[0].explanation.length,250);
  assert.equal(long[0].concept.length,80);
  assert.equal(long[0].evidence.length,120);
});

test('numeric answer strings from the strict response schema normalize to option indices', async () => {
  const model={generateContent:async()=>({response:{text:()=>JSON.stringify({questions:[question({answer:'2'})]})}})};
  const result=await generateLectureQuizWithModel(model,{type:'cards',cards:[{concept:'Queue'}]},{questionCount:1,questionTypes:['single']});
  assert.equal(result[0].options[result[0].answer],'隨機');
});

test('Gemini quiz adapter retries once with a compact prompt after truncated JSON', async () => {
  const payload={questions:[
    question({id:'q1'}),
    question({id:'q2',question:'Queue 如何依序取出元素？'}),
    question({id:'q3',question:'Queue 的移除規則為何？'}),
  ]};
  const requests=[];
  const model={generateContent:async(request)=>{
    requests.push(String(request));
    const text=requests.length===1?'{"questions":[{"id":"q1"':JSON.stringify(payload);
    return {response:{text:()=>text}};
  }};
  const result=await generateLectureQuizWithModel(model,{type:'cards',lectureName:'Queue',cards:[{concept:'Queue',summary:'先進先出'}]},{questionCount:5,questionTypes:['single']});
  assert.equal(requests.length,2);
  assert.match(requests[1],/回覆曾被截斷/);
  assert.equal(result.length,3);
  const prompt=buildLectureQuizPrompt({type:'cards',cards:[{concept:'Queue',summary:'先進先出'}]},{questionCount:5});
  assert.match(prompt,/explanation 最多 120 字/);
  assert.match(prompt,/evidence 最多 80 字/);
  assert.match(prompt,/不可用「選項X」、字母或編號指稱選項/);
});

test('a missing requested question type triggers a compact retry that names the missing type', async () => {
  const requests=[];
  const make=(types)=>types.map((type,index)=>type==='single'
    ? question({id:`s${index}`,question:`Single ${index}`,answer:0})
    : question({id:`tf${index}`,type:'true-false',question:`True false ${index}`,options:['正確','錯誤'],answer:0}));
  const model={generateContent:async(request)=>{
    requests.push(String(request));
    const payload=requests.length===1?make(['single','single','single','single','single']):make(['single','single','single','true-false','true-false']);
    return {response:{text:()=>JSON.stringify({questions:payload})}};
  }};
  const result=await generateLectureQuizWithModel(model,{type:'cards',cards:[{concept:'Queue'}]},{questionCount:5,questionTypes:['single','true-false']},{random:()=>0});
  assert.equal(requests.length,2);
  assert.match(requests[1],/缺少題型：是非題/);
  assert.ok(result.some((item)=>item.type==='single'));
  assert.ok(result.some((item)=>item.type==='true-false'));
});

test('quiz generation batches requests above five, reports progress, removes duplicates, and shuffles without changing correct answers', async () => {
  const createQuestions=(offset)=>Array.from({length:5},(_,index)=>question({
    id:`q${index+1}`,
    question:`第 ${offset+index+1} 題的 Queue 規則是什麼？`,
    options:[`正確答案 ${offset+index+1}`,'錯誤選項 B','錯誤選項 C','錯誤選項 D'],
    answer:0,
  }));
  const requests=[];
  const progress=[];
  const model={generateContent:async(request)=>{
    requests.push(request);
    const batch=requests.length;
    const batchQuestions=createQuestions((batch-1)*5);
    if (batch===2) batchQuestions[0]={...createQuestions(0)[0],id:'q1'};
    return {response:{text:()=>JSON.stringify({questions:batchQuestions})}};
  }};
  const result=await generateLectureQuizWithModel(model,{type:'cards',cards:[{concept:'Queue'}]},{questionCount:10,questionTypes:['single']},{random:()=>0,onProgress:(item)=>progress.push([item.batchIndex,item.batchCount])});
  assert.equal(requests.length,2);
  assert.equal(result.length,9);
  assert.deepEqual(progress,[[1,2],[2,2]]);
  for (const item of result) {
    const number=item.question.match(/第 (\d+) 題/)[1];
    assert.equal(item.options[item.answer],`正確答案 ${number}`);
  }
  assert.equal(new Set(result.map((item)=>item.id)).size,9);
  assert.equal(new Set(result.map((item)=>item.question)).size,9);
});

test('a failed quiz batch rejects the full generation instead of returning partial questions', async () => {
  let calls=0;
  const model={generateContent:async()=>{
    calls+=1;
    if (calls===2) throw new Error('second batch failed');
    return {response:{text:()=>JSON.stringify({questions:Array.from({length:5},(_,index)=>question({id:`q${index}`,question:`Batch one question ${index}`}))})}};
  }};
  await assert.rejects(generateLectureQuizWithModel(model,{type:'cards',cards:[{concept:'Queue'}]},{questionCount:10,questionTypes:['single']}),/second batch failed/);
  assert.equal(calls,2);
});

test('quiz overload retries report their wait seconds through the full batch flow', async () => {
  const originalWindow=globalThis.window;
  globalThis.window={setInterval,clearInterval};
  const waits=[];
  let calls=0;
  const model={generateContent:async()=>{
    calls+=1;
    if (calls===1) { const error=new Error('overloaded'); error.status=429; throw error; }
    return {response:{text:()=>JSON.stringify({questions:[question()]})}};
  }};
  try {
    const result=await generateLectureQuizWithModel(model,{type:'cards',cards:[{concept:'Queue'}]},{questionCount:1,questionTypes:['single']},{onRetryWait:(seconds)=>waits.push(seconds)});
    assert.equal(result.length,1);
    assert.equal(calls,2);
    assert.deepEqual(waits,[1,2,3,4]);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window=originalWindow;
  }
});

test('single choice shuffle keeps the original correct option and answer rendering handles 0 and invalid values', () => {
  const original=question({answer:2});
  const [shuffled]=shuffleSingleChoiceQuestions([original],()=>0);
  assert.equal(shuffled.options[shuffled.answer],original.options[original.answer]);
  const trueFalse={...question({type:'true-false',options:['正確','錯誤'],answer:0})};
  assert.equal(shuffleSingleChoiceQuestions([trueFalse],()=>0)[0],trueFalse);
  assert.equal(formatQuizAnswerResponse(original,0),'FIFO');
  assert.equal(formatQuizAnswerResponse(original,'9'),'（無效回答）');
  assert.equal(formatQuizAnswerResponse(original,''),'（未作答）');
  assert.equal(formatQuizAnswerResponse({type:'short'},'some answer'),'some answer');
});

test('objective grading, total score and concept mastery are calculated locally', () => {
  const questions = [question(), question({ id:'q2', question:'第二題', concept:'Queue' }), question({ id:'q3', type:'short', question:'說明 Queue', answer:'先進先出', options:[], concept:'Queue' })];
  assert.equal(gradeObjectiveQuizQuestion(questions[0], '0'), 1);
  assert.equal(gradeObjectiveQuizQuestion(questions[0], '1'), 0);
  const answers = [{ questionId:'q1', response:'0' }, { questionId:'q2', response:'1' }, { questionId:'q3', score:0.5 }];
  assert.deepEqual(calculateQuizScore(questions, answers), {
    score:50, correct:1.5, total:3,
    outcomes:[{ questionId:'q1', concept:'Queue', score:1, correct:true }, { questionId:'q2', concept:'Queue', score:0, correct:false }, { questionId:'q3', concept:'Queue', score:0.5, correct:false }],
  });
  assert.deepEqual(summarizeQuizMastery(questions, answers).map(({ concept, mastery }) => ({ concept, mastery })), [{ concept:'Queue', mastery:50 }]);
});

test('reopening a finished quiz restores the saved answers and result state', () => {
  const savedAnswer={questionId:'q1',response:'1',score:0,feedback:'Missed this item.',selfAssessed:false,reviewAddedAt:'2026-12-13T01:00:00.000Z',reviewCardId:'card-queue'};
  const quizSet={id:'saved-quiz',questions:[question()],attempts:[{id:'saved-attempt',finishedAt:'2026-12-13T02:00:00.000Z',answers:[savedAnswer],score:0,xpGained:0}]};
  const restored=makeQuizResultState([quizSet],'saved-quiz','saved-attempt');
  assert.equal(restored.type,'quiz-result');
  assert.equal(restored.score.score,0);
  assert.equal(restored.attempt.answers[0].feedback,'Missed this item.');
  assert.equal(restored.attempt.answers[0].reviewCardId,'card-queue');
  assert.deepEqual(restored.mastery.map(({concept,mastery})=>({concept,mastery})),[{concept:'Queue',mastery:0}]);
  assert.equal(makeQuizResultState([quizSet],'saved-quiz','not-finished'),null);
});

test('quiz XP is awarded only once per set per local day and counts against the daily soft cap', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const quizSet = { attempts:[{ finishedAt:'2026-12-11T01:00:00Z', xpGained:12 }] };
  assert.equal(quizAttemptEarnsXpToday(quizSet, now, 'UTC'), false);
  assert.equal(quizAttemptEarnsXpToday({ attempts:[] }, now, 'UTC'), true);
  assert.deepEqual(calculateQuizXp({ accuracy:0.8, dailyXpBefore:145 }), { rawXp:18, xpGained:11 });
  assert.equal(getDailyQuizXpBefore([{ attempts:[{ finishedAt:'2026-12-11T02:00:00Z', xpGained:12 }] }], [], '2026-12-11', 'UTC'), 12);
  const repeatedQuiz={attempts:[{finishedAt:'2026-12-11T01:00:00Z',xpGained:5}]};
  const repeatedXp=quizAttemptEarnsXpToday(repeatedQuiz,now,'UTC')?calculateQuizXp({accuracy:0,dailyXpBefore:5}).xpGained:0;
  assert.equal(repeatedXp,0);
});

test('lecture quiz XP reduces the base below 40 percent accuracy', () => {
  const cases=[[0,5],[0.2,7],[0.4,14],[0.8,18],[1,20]];
  for(const [accuracy,rawXp] of cases) {
    assert.deepEqual(calculateQuizXp({accuracy}),{rawXp,xpGained:rawXp},`${accuracy*100}% accuracy`);
  }
});

test('lecture quiz XP uses the profile daily cap and over-cap multiplier, with defaults for missing settings', () => {
  const higherCap = getQuizXpCapSettings({ dailyXpSoftCap:300 });
  assert.deepEqual(higherCap,{softCap:300,overCapMultiplier:0.5});
  assert.deepEqual(calculateQuizXp({accuracy:0.8,dailyXpBefore:200,...higherCap}),{rawXp:18,xpGained:18});

  const lowerCap = getQuizXpCapSettings({dailyXpSoftCap:100,dailyXpOverCapMultiplier:0.2});
  assert.deepEqual(calculateQuizXp({accuracy:0.8,dailyXpBefore:100,...lowerCap}),{rawXp:18,xpGained:3});
  assert.deepEqual(getQuizXpCapSettings(),{softCap:150,overCapMultiplier:0.5});
  assert.equal(getQuizXpCapSettings({dailyXpSoftCap:0,dailyXpOverCapMultiplier:0}).softCap,0);
});

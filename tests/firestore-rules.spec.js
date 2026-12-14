import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deleteDoc, doc, getDoc, increment, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

const projectId = 'demo-yujian-rules';
const timestamp = '2026-12-07T00:00:00.000Z';
let environment;

before(async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  environment = await initializeTestEnvironment({ projectId, firestore: { rules } });
});

beforeEach(async () => environment.clearFirestore());
after(async () => environment?.cleanup());

function boss(overrides = {}) {
  return {
    id: 'boss-economics',
    ownerUid: 'alice',
    updatedAt: timestamp,
    name: 'Economics midterm',
    lectures: ['Economics Chapter 3'],
    cardIds: ['analogy-1'],
    deadline: '2026-12-20',
    status: 'active',
    hits: {},
    weakCardIds: [],
    scratchCounts: {},
    attackLog: [],
    totalAttacks: 0,
    forgottenCounts: {},
    createdAt: timestamp,
    defeatedAt: '',
    retreatedAt: '',
    abandonedAt: '',
    rewardXp: 0,
    ...overrides,
  };
}

function bossRef(db, id = 'boss-economics') {
  return doc(db, 'users/alice/bossBattles', id);
}

function aiUsageRef(db, date = '2026-12-07') {
  return doc(db, 'users/alice/aiUsage', date);
}

function aiUsageWrite(count = 1) {
  return { count, updatedAt:serverTimestamp() };
}

function quizSet(overrides = {}) {
  return {
    id:'quiz-1', ownerUid:'alice', updatedAt:timestamp, title:'Chapter 1', sourceLecture:'Chapter 1.pdf', sourceType:'cards', sourceFileId:'', sourceCardIds:['card-1'], createdAt:timestamp,
    settings:{ questionCount:5, questionTypes:['single','short'], difficulty:'standard', selectedItemIds:['card-1'] },
    questions:[{ id:'q1', type:'single', question:'Queue 的特性？', options:['FIFO','LIFO','隨機','無序'], answer:0, explanation:'先進先出', concept:'Queue', evidence:'先進先出', difficulty:'standard' }],
    attempts:[],
    ...overrides,
  };
}

function quizRef(db, id = 'quiz-1') { return doc(db, 'users/alice/quizSets', id); }

test('an owner can create a Boss and save an attack update', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = bossRef(db);
  await assertSucceeds(setDoc(reference, boss()));
  await assertSucceeds(updateDoc(reference, {
    hits: { 'analogy-1': ['2026-12-07'] },
    attackLog: [{ date: '2026-12-07', analogyId: 'analogy-1', rating: 'remembered', damage: 1, createdAt: timestamp }],
    updatedAt: timestamp,
  }));
  const saved = await assertSucceeds(getDoc(reference));
  assert.deepEqual(saved.data().hits['analogy-1'], ['2026-12-07']);
});

test('an owner can defeat a Boss and receive its reward state', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = bossRef(db);
  await assertSucceeds(setDoc(reference, boss()));
  await assertSucceeds(updateDoc(reference, {
    status: 'defeated',
    defeatedAt: timestamp,
    rewardXp: 55,
    hits: { 'analogy-1': ['2026-12-06', '2026-12-07'] },
    updatedAt: timestamp,
  }));
});

test('an owner can abandon a Boss without a reward', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = bossRef(db);
  await assertSucceeds(setDoc(reference, boss()));
  await assertSucceeds(updateDoc(reference, {
    status: 'abandoned',
    abandonedAt: timestamp,
    updatedAt: timestamp,
  }));
});

test('a legacy defeated Boss can be repaired to active or retreated only when its reward is cleared', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const activeReference = bossRef(db, 'boss-reopen');
  await assertSucceeds(setDoc(activeReference, boss({ id: 'boss-reopen', status: 'defeated', defeatedAt: timestamp, rewardXp: 55 })));
  await assertSucceeds(updateDoc(activeReference, { status: 'active', defeatedAt: '', retreatedAt: '', rewardXp: 0, updatedAt: timestamp }));

  const retreatedReference = bossRef(db, 'boss-retreat-repair');
  await assertSucceeds(setDoc(retreatedReference, boss({ id: 'boss-retreat-repair', status: 'defeated', defeatedAt: timestamp, rewardXp: 55 })));
  await assertSucceeds(updateDoc(retreatedReference, { status: 'retreated', defeatedAt: '', retreatedAt: timestamp, rewardXp: 0, updatedAt: timestamp }));
});

test('a defeated Boss cannot be reopened while keeping its reward or defeat timestamp', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = bossRef(db);
  await assertSucceeds(setDoc(reference, boss({ status: 'defeated', defeatedAt: timestamp, rewardXp: 55 })));
  await assertFails(updateDoc(reference, { status: 'active', updatedAt: timestamp }));
  await assertFails(updateDoc(reference, { status: 'active', defeatedAt: '', rewardXp: 55, updatedAt: timestamp }));
});

test('Boss documents remain private to their owner', async () => {
  await assertSucceeds(setDoc(bossRef(environment.authenticatedContext('alice').firestore()), boss()));
  const otherUserDb = environment.authenticatedContext('bob').firestore();
  await assertFails(getDoc(bossRef(otherUserDb)));
});

test('a Boss selected by skill or tag may have no lecture group and counters are bounded', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const selectedByMetadata = boss({ id:'boss-skill-tag', lectures:[] });
  await assertSucceeds(setDoc(bossRef(db, 'boss-skill-tag'), selectedByMetadata));
  await assertFails(setDoc(bossRef(db, 'boss-invalid-counter'), boss({ id:'boss-invalid-counter', totalAttacks:1000001 })));
});

test('the one-time Boss repair marker is accepted on the owner profile', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  await assertSucceeds(setDoc(doc(db, 'users/alice/profile/current'), {
    id: 'current', ownerUid: 'alice', uid: 'alice', timezone: 'Asia/Taipei', reminderTime: '20:00',
    xpRules: {}, decayDefaults: {}, updatedAt: timestamp, bossBattleRepairVersion: 1,
  }));
});

test('weekly review goals sync to the owner profile with a 200-character limit', async () => {
  const db=environment.authenticatedContext('alice').firestore();
  const profile=doc(db,'users/alice/profile/current');
  const base={id:'current',ownerUid:'alice',uid:'alice',timezone:'Asia/Taipei',reminderTime:'20:00',xpRules:{},decayDefaults:{},updatedAt:timestamp};
  await assertSucceeds(setDoc(profile,{...base,weeklyReviewGoal:'Review two cards'}));
  await assertSucceeds(updateDoc(profile,{weeklyReviewGoal:'x'.repeat(200),updatedAt:timestamp}));
  await assertFails(updateDoc(profile,{weeklyReviewGoal:'x'.repeat(201),updatedAt:timestamp}));
  await assertFails(updateDoc(profile,{weeklyReviewGoal:12,updatedAt:timestamp}));
});

test('maximum compact learning direction profile writes stay below the Firestore expression ceiling',async()=>{
  const db=environment.authenticatedContext('alice').firestore();
  const profile=doc(db,'users/alice/profile/current');
  const base={id:'current',ownerUid:'alice',uid:'alice',timezone:'Asia/Taipei',reminderTime:'20:00',xpRules:{},decayDefaults:{},updatedAt:timestamp};
  const makeAnswer=(value)=>({value,includeInAi:true});
  const fields={
    ageRange:makeAnswer('50plus'),identity:makeAnswer('job-seeking'),education:makeAnswer('e'.repeat(40)),workArea:makeAnswer('w'.repeat(60)),
    interests:makeAnswer(Array.from({length:10},()=> 'i'.repeat(20))),goals:makeAnswer(['exam','certificate','career','grades','hobby','habit','other']),
    goalNote:makeAnswer('g'.repeat(120)),improvement:makeAnswer('m'.repeat(120)),weeklyTime:makeAnswer('7plus'),
    learningStyles:makeAnswer(['video','reading','hands-on','discussion','quiz']),other:makeAnswer('o'.repeat(200)),
  };
  const learnerProfile={updatedAt:timestamp,fieldsJson:JSON.stringify(fields)};
  const task=()=>({title:'t'.repeat(30),description:'d'.repeat(100),estimatedDurationMin:60,difficulty:'hard',cadence:'weekly'});
  const skill=()=>({name:'s'.repeat(20),description:'d'.repeat(80),reason:'r'.repeat(80),tasks:[task(),task(),task()]});
  const area=()=>({name:'a'.repeat(20),reason:'r'.repeat(100),skills:[skill(),skill(),skill()]});
  const content={summary:'s'.repeat(200),areas:[area(),area(),area()],routineTips:['r'.repeat(60),'r'.repeat(60),'r'.repeat(60)]};
  const contentJson=JSON.stringify(content);
  assert.ok(learnerProfile.fieldsJson.length<=4000);
  assert.ok(contentJson.length<=12000);
  const directionSuggestion={createdAt:timestamp,usedFields:Array.from({length:10},(_,i)=>({key:`field-${i}`,label:'l'.repeat(40)})),contentJson};
  await assertSucceeds(setDoc(profile,{...base,learnerProfile,directionSuggestion}));
  await assertFails(updateDoc(profile,{directionSuggestion:{...directionSuggestion,contentJson:'x'.repeat(12001)},updatedAt:timestamp}));
  await assertFails(updateDoc(profile,{directionSuggestion:{...directionSuggestion,usedFields:[...directionSuggestion.usedFields,{key:'extra',label:'Extra'}]},updatedAt:timestamp}));
  await assertFails(updateDoc(profile,{directionSuggestion:{...directionSuggestion,unknown:'not allowed'},updatedAt:timestamp}));
  await assertFails(updateDoc(profile,{learnerProfile:{...learnerProfile,unknown:'not allowed'},updatedAt:timestamp}));
  await assertFails(updateDoc(profile,{learnerProfile:{...learnerProfile,fieldsJson:'x'.repeat(4001)},updatedAt:timestamp}));
});

test('an owner can create daily AI usage at one and increment it by exactly one', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = aiUsageRef(db);
  await assertSucceeds(setDoc(reference, aiUsageWrite()));
  await assertSucceeds(updateDoc(reference, { count:increment(1), updatedAt:serverTimestamp() }));
  const saved = await assertSucceeds(getDoc(reference));
  assert.equal(saved.data().count, 2);
});

test('daily AI usage cannot be reduced, incremented by more than one, or extended with fields', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = aiUsageRef(db);
  await assertSucceeds(setDoc(reference, aiUsageWrite()));
  await assertSucceeds(updateDoc(reference, { count:increment(1), updatedAt:serverTimestamp() }));

  await assertFails(updateDoc(reference, { count:increment(-1), updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(reference, { count:increment(2), updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(reference, { count:increment(1), updatedAt:serverTimestamp(), note:'extra' }));
  await assertFails(setDoc(aiUsageRef(db, 'not-a-date'), aiUsageWrite()));
  await assertFails(setDoc(aiUsageRef(db, '2026-12-08'), { ...aiUsageWrite(), extra:true }));
});

test('daily AI usage is private and deletable only by its owner', async () => {
  const ownerDb = environment.authenticatedContext('alice').firestore();
  const reference = aiUsageRef(ownerDb);
  await assertSucceeds(setDoc(reference, aiUsageWrite()));

  const otherUserDb = environment.authenticatedContext('bob').firestore();
  const otherUserReference = aiUsageRef(otherUserDb);
  await assertFails(getDoc(otherUserReference));
  await assertFails(setDoc(otherUserReference, aiUsageWrite()));
  await assertFails(deleteDoc(otherUserReference));
  await assertSucceeds(deleteDoc(reference));
});

test('an owner can create, read, update, and delete a valid quiz set', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  const reference = quizRef(db);
  await assertSucceeds(setDoc(reference, quizSet()));
  await assertSucceeds(getDoc(reference));
  await assertSucceeds(updateDoc(reference, {
    title:'Chapter 1 review',
    updatedAt:timestamp,
    attempts:[{ id:'attempt-1', startedAt:timestamp, finishedAt:timestamp, answers:[{ questionId:'q1', response:'0', score:1, feedback:'正確', selfAssessed:false }], score:100, xpGained:20 }],
  }));
  await assertSucceeds(deleteDoc(reference));
});

test('quiz rules reject oversized or malformed records and another user cannot access them', async () => {
  const db = environment.authenticatedContext('alice').firestore();
  await assertFails(setDoc(quizRef(db), quizSet({ extraField:'not allowed' })));
  await assertFails(setDoc(quizRef(db,'too-many'), quizSet({ id:'too-many', questions:Array.from({ length:101 }, (_,index)=>({ ...quizSet().questions[0], id:`q${index}` })) })));
  await assertFails(setDoc(quizRef(db,'bad-settings'), quizSet({ id:'bad-settings', settings:{ ...quizSet().settings, difficulty:'expert' } })));
  await assertFails(setDoc(quizRef(db,'bad-source'), quizSet({ id:'bad-source', sourceLecture:'x'.repeat(121) })));

  await assertSucceeds(setDoc(quizRef(db), quizSet()));
  const otherDb = environment.authenticatedContext('bob').firestore();
  await assertFails(getDoc(quizRef(otherDb)));
  await assertFails(setDoc(quizRef(otherDb), quizSet()));
  await assertFails(deleteDoc(quizRef(otherDb)));
});

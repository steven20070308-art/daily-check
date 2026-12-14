import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collection, deleteDoc, doc, documentId, getDoc, getDocs, increment, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, writeBatch } from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteUserCloudData, FIRESTORE_USER_CLOUD_DATA_COLLECTIONS, readUserData, writeUserData } from '../src/services/firestoreSyncService.js';
import { isCloudDeletionPending } from '../src/services/syncState.js';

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

function splitRoot(overrides = {}) {
  return { ownerUid:'alice', schemaVersion:2, storageMode:'split-v2', updatedAt:timestamp, revision:'revision-before-delete', ...overrides };
}

function cloudClient(db, sdkOverrides = {}) {
  return { db, firestoreSdk:{ collection, deleteDoc, doc, documentId, getDoc, getDocs, increment, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, writeBatch, ...sdkOverrides } };
}

async function seedCloudAccount(uid = 'alice') {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `users/${uid}/appData/current`), { ...splitRoot(), ownerUid:uid });
    await setDoc(doc(db, `users/${uid}/attributes/area-1`), { id:'area-1', ownerUid:uid, updatedAt:timestamp, name:'Math' });
    await setDoc(doc(db, `users/${uid}/skills/skill-1`), { id:'skill-1', ownerUid:uid, updatedAt:timestamp, name:'Algebra' });
    await setDoc(doc(db, `users/${uid}/quests/quest-1`), { id:'quest-1', ownerUid:uid, updatedAt:timestamp, title:'Practice equations' });
    await setDoc(doc(db, `users/${uid}/activityLogs/log-1`), { id:'log-1', ownerUid:uid, updatedAt:timestamp, minutes:20 });
    await setDoc(doc(db, `users/${uid}/profile/current`), { uid, learnerProfile:{ fieldsJson:'{}', updatedAt:timestamp }, updatedAt:timestamp });
    await setDoc(doc(db, `users/${uid}/aiUsage/2026-12-07`), { count:2, updatedAt:timestamp });
  });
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
  const ownerList = await assertSucceeds(getDocs(query(collection(ownerDb, 'users/alice/aiUsage'), orderBy(documentId()), limit(400))));
  assert.equal(ownerList.size, 1);

  const otherUserDb = environment.authenticatedContext('bob').firestore();
  const otherUserReference = aiUsageRef(otherUserDb);
  await assertFails(getDoc(otherUserReference));
  await assertFails(getDocs(query(collection(otherUserDb, 'users/alice/aiUsage'), orderBy(documentId()), limit(400))));
  await assertFails(setDoc(otherUserReference, aiUsageWrite()));
  await assertFails(deleteDoc(otherUserReference));
  await assertSucceeds(deleteDoc(reference));
});

test('deleteUserCloudData removes account collections, profile and AI usage and keeps a completed deletion marker', async () => {
  await seedCloudAccount();
  const db = environment.authenticatedContext('alice').firestore();
  const client = cloudClient(db);

  const deletedCount = await deleteUserCloudData('alice', client);
  assert.ok(deletedCount >= 6);
  const root = await assertSucceeds(getDoc(doc(db, 'users/alice/appData/current')));
  assert.equal(root.data().storageMode, 'deleted');
  assert.equal(root.data().deletionPending, false);
  assert.equal((await assertSucceeds(getDoc(doc(db, 'users/alice/profile/current')))).exists(), false);
  for (const collectionName of FIRESTORE_USER_CLOUD_DATA_COLLECTIONS) {
    const records = await assertSucceeds(getDocs(collection(db, `users/alice/${collectionName}`)));
    assert.equal(records.size, 0, `${collectionName} must be empty after cloud deletion`);
  }
});

test('a partial cloud deletion stays pending, blocks local reupload and can be retried to completion', async () => {
  await seedCloudAccount();
  const db = environment.authenticatedContext('alice').firestore();
  let getDocsCalls = 0;
  const interruptedClient = cloudClient(db, {
    getDocs:async (reference) => {
      getDocsCalls += 1;
      if (getDocsCalls === 2) throw new Error('simulated interruption after the first collection');
      return getDocs(reference);
    },
  });

  await assert.rejects(deleteUserCloudData('alice', interruptedClient), /simulated interruption/);
  const client = cloudClient(db);
  const pending = await readUserData('alice', client);
  assert.equal(pending.deleted, true);
  assert.equal(pending.deletionPending, true);
  assert.equal(isCloudDeletionPending(pending), true, 'initializeUserSync must pause before the deleted-account reinitialization branch');
  assert.equal((await assertSucceeds(getDocs(collection(db, 'users/alice/attributes')))).size, 0);
  assert.equal((await assertSucceeds(getDocs(collection(db, 'users/alice/skills')))).size, 1);

  const staleLocalState = {
    profile:{ timezone:'Asia/Taipei' }, attributes:[{ id:'old-area' }], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], quizSets:[], dailyProgress:{}, syncTombstones:[], schemaVersion:2,
  };
  await assert.rejects(writeUserData('alice', staleLocalState, { expectedRevision:pending.revision, firestoreClient:client }), { code:'CLOUD_DELETION_PENDING' });
  assert.equal((await readUserData('alice', client)).deletionPending, true);

  await deleteUserCloudData('alice', client);
  const completed = await readUserData('alice', client);
  assert.equal(completed.deleted, true);
  assert.equal(completed.deletionPending, false);
  for (const collectionName of FIRESTORE_USER_CLOUD_DATA_COLLECTIONS) {
    assert.equal((await assertSucceeds(getDocs(collection(db, `users/alice/${collectionName}`)))).size, 0);
  }
  assert.equal((await assertSucceeds(getDoc(doc(db, 'users/alice/profile/current')))).exists(), false);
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

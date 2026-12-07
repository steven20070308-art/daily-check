import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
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

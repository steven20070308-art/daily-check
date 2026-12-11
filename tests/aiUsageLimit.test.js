import test from 'node:test';
import assert from 'node:assert/strict';
import { canUseSharedAiQuota, clearAiUsage, clearDemoAiUsageAfterDataReset, consumeAiUsage, refundAiUsage, releaseAiUsageReservation, reserveSharedAiUsage, settleSharedAiUsage } from '../src/domain/aiUsageLimit.js';
import { dateKey } from '../src/domain/date.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

test('AI usage limits are daily and isolated by namespace', () => {
  const storage = new MemoryStorage();
  assert.equal(consumeAiUsage(storage,'demo','2026-12-07',2).allowed,true);
  assert.equal(consumeAiUsage(storage,'demo','2026-12-07',2).allowed,true);
  assert.deepEqual(consumeAiUsage(storage,'demo','2026-12-07',2),{allowed:false,count:2,limit:2});
  assert.equal(consumeAiUsage(storage,'user-1','2026-12-07',2).allowed,true);
  assert.equal(consumeAiUsage(storage,'demo','2026-12-08',2).allowed,true);
});

test('clearing account data clears that namespace AI usage counter', () => {
  const storage = new MemoryStorage();
  consumeAiUsage(storage,'user-2','2026-12-07',1);
  clearAiUsage(storage,'user-2');
  assert.equal(consumeAiUsage(storage,'user-2','2026-12-07',1).allowed,true);
});

test('failed or cancelled AI requests can refund a reservation once', () => {
  const storage = new MemoryStorage();
  const request = consumeAiUsage(storage,'refund-user','2026-12-07',1);
  assert.equal(request.count,1);
  assert.equal(refundAiUsage(storage,request.reservation),true);
  assert.equal(refundAiUsage(storage,request.reservation),false);
  const retry = consumeAiUsage(storage,'refund-user','2026-12-07',1);
  assert.equal(retry.allowed,true);
  assert.equal(retry.count,1);
});

test('a late refund from yesterday cannot overwrite today’s AI usage', () => {
  const storage = new MemoryStorage();
  const yesterday = consumeAiUsage(storage,'midnight-user','2026-12-07',2);
  const today = consumeAiUsage(storage,'midnight-user','2026-12-08',2);
  assert.equal(refundAiUsage(storage,yesterday.reservation),false);
  assert.equal(consumeAiUsage(storage,'midnight-user','2026-12-08',2).count,2);
});

test('clearing demo data resets its AI reminder, while ending demo without clearing keeps it', () => {
  const storage = new MemoryStorage();
  assert.equal(consumeAiUsage(storage,'demo','2026-12-07',1).allowed,true);
  assert.equal(clearDemoAiUsageAfterDataReset(storage,false),false);
  assert.equal(consumeAiUsage(storage,'demo','2026-12-07',1).allowed,false);

  assert.equal(clearDemoAiUsageAfterDataReset(storage,true),true);
  const afterClear = consumeAiUsage(storage,'demo','2026-12-07',1);
  assert.equal(afterClear.allowed,true);
  assert.equal(afterClear.count,1);
});

test('resetting demo data clears the demo AI reminder counter', () => {
  const storage = new MemoryStorage();
  consumeAiUsage(storage,'demo','2026-12-07',1);
  clearDemoAiUsageAfterDataReset(storage,true);
  const afterReset = consumeAiUsage(storage,'demo','2026-12-07',1);
  assert.equal(afterReset.allowed,true);
  assert.equal(afterReset.count,1);
});

test('shared quota counts Firestore usage plus local in-flight reservations', () => {
  assert.equal(canUseSharedAiQuota(48,1,50),true);
  assert.equal(canUseSharedAiQuota(49,1,50),false);
  assert.equal(canUseSharedAiQuota(null,0,50),false);
});

test('a second device sees the Firestore count and can use only the remaining quota', async () => {
  const deviceB = new MemoryStorage();
  let firestoreCount = 30;
  for (let index=0; index<20; index+=1) {
    const reservation = reserveSharedAiUsage(deviceB,'shared-user','2026-12-07',firestoreCount,50);
    assert.equal(reservation.allowed,true);
    await settleSharedAiUsage(reservation.reservation,'success',async () => { firestoreCount += 1; },(value) => releaseAiUsageReservation(deviceB,value));
  }
  assert.equal(firestoreCount,50);
  assert.deepEqual(reserveSharedAiUsage(deviceB,'shared-user','2026-12-07',firestoreCount,50),{ allowed:false, count:50, limit:50 });
});

test('successful shared AI requests increment Firestore once; failures, cancellation, and timeouts do not', async () => {
  let increments = 0;
  let releases = 0;
  const reservation = { namespace:'user-1', date:'2026-12-07' };
  const increment = async () => { increments += 1; };
  const release = () => { releases += 1; };

  await settleSharedAiUsage(reservation,'success',increment,release);
  await settleSharedAiUsage(reservation,'failed',increment,release);
  await settleSharedAiUsage(reservation,'cancelled',increment,release);
  await settleSharedAiUsage(reservation,'timeout',increment,release);

  assert.equal(increments,1);
  assert.equal(releases,4);
});

test('a Firestore read failure cannot create a local shared reservation', () => {
  assert.deepEqual(reserveSharedAiUsage(new MemoryStorage(),'user-1','2026-12-07',null,50),{ allowed:false, count:0, limit:50 });
});

test('an abandoned in-flight reservation expires instead of blocking the device all day', () => {
  const storage = new MemoryStorage();
  const originalNow = Date.now;
  let now = 1_000;
  Date.now = () => now;
  try {
    assert.equal(reserveSharedAiUsage(storage,'user-1','2026-12-07',49,50).allowed,true);
    now += 3 * 60 * 1000 + 1;
    assert.equal(reserveSharedAiUsage(storage,'user-1','2026-12-07',49,50).allowed,true);
  } finally {
    Date.now = originalNow;
  }
});

test('Taipei midnight selects a new Firestore AI usage document', () => {
  const beforeMidnight = dateKey(new Date('2026-12-07T15:59:00.000Z'),'Asia/Taipei');
  const afterMidnight = dateKey(new Date('2026-12-07T16:00:00.000Z'),'Asia/Taipei');
  assert.equal(beforeMidnight,'2026-12-07');
  assert.equal(afterMidnight,'2026-12-08');
  assert.equal(reserveSharedAiUsage(new MemoryStorage(),'user-1',afterMidnight,0,50).allowed,true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { clearAiUsage, consumeAiUsage, refundAiUsage } from '../src/domain/aiUsageLimit.js';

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

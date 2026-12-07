import test from 'node:test';
import assert from 'node:assert/strict';
import { clearAiUsage, consumeAiUsage } from '../src/domain/aiUsageLimit.js';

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

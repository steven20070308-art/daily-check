import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLectureBatch, lectureBatchPendingCount, lectureBatchStorageKey, readLectureBatch, writeLectureBatch } from '../src/domain/lectureBatchState.js';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

test('unfinished lecture batches survive reload and generating concepts return to waiting', () => {
  const storage = new MemoryStorage();
  const batch = {
    type:'lecture-batch', storageKey:'user-a', fileName:'notes.pdf', selectedCount:3,
    concepts:[
      { key:'0', concept:'Saved', status:'saved' },
      { key:'1', concept:'In flight', status:'generating' },
      { key:'2', concept:'Waiting', status:'waiting' },
    ],
  };

  assert.equal(writeLectureBatch(storage, batch), true);
  const restored = readLectureBatch(storage, 'user-a');
  assert.equal(restored.running, false);
  assert.deepEqual(restored.concepts.map((item) => item.status), ['saved','waiting','waiting']);
  assert.equal(lectureBatchPendingCount(restored), 2);
  assert.equal(restored.progress.completed, 1);
  assert.equal(readLectureBatch(storage, 'user-b'), null);
});

test('completed lecture batches can be removed without affecting other namespaces', () => {
  const storage = new MemoryStorage();
  writeLectureBatch(storage, { storageKey:'user-a', concepts:[] });
  writeLectureBatch(storage, { storageKey:'user-b', concepts:[] });
  clearLectureBatch(storage, 'user-a');
  assert.equal(storage.getItem(lectureBatchStorageKey('user-a')), null);
  assert.ok(storage.getItem(lectureBatchStorageKey('user-b')));
});

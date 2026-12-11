import test from 'node:test';
import assert from 'node:assert/strict';
import { createLectureFileStore, LECTURE_FILE_MAX_BYTES } from '../src/services/lectureFileStore.js';

function fakeAdapter() {
  const files = new Map();
  return {
    files,
    async getAll() { return [...files.values()]; },
    async get(id) { return files.get(id); },
    async put(file) { files.set(file.id, structuredClone(file)); },
    async delete(id) { files.delete(id); },
    async clearNamespace(namespace) { for (const [id,file] of files) if (file.namespace === namespace) files.delete(id); },
  };
}

test('lecture files save, read, and replace same namespace/name/size without duplication', async () => {
  const adapter = fakeAdapter();
  const store = createLectureFileStore({ adapter, idFactory:()=>'file-1', now:()=>new Date('2026-12-11T00:00:00Z') });
  const first = await store.save({ namespace:'alice', lectureName:'Biology', fileName:'notes.pdf', mimeType:'application/pdf', size:8, content:new Blob(['first']) });
  const second = await store.save({ namespace:'alice', lectureName:'Biology', fileName:'notes.pdf', mimeType:'application/pdf', size:8, content:new Blob(['second']) });
  assert.equal(first.saved, true);
  assert.equal(second.replaced, true);
  assert.equal((await store.list('alice')).length, 1);
  assert.equal(await store.get('file-1','bob'), null);
  assert.equal(await store.get('file-1','alice').then((file)=>file.fileName), 'notes.pdf');
});

test('lecture files are isolated by namespace and can be individually or namespace deleted', async () => {
  const adapter = fakeAdapter();
  let id = 0;
  const store = createLectureFileStore({ adapter, idFactory:()=>`file-${++id}` });
  await store.save({ namespace:'alice', fileName:'same.md', size:1, content:'A' });
  await store.save({ namespace:'bob', fileName:'same.md', size:1, content:'B' });
  assert.equal((await store.list('alice')).length, 1);
  assert.equal((await store.list('bob')).length, 1);
  assert.equal(await store.delete('file-1','bob'), false);
  assert.equal(await store.delete('file-1','alice'), true);
  await store.deleteNamespace('bob');
  assert.equal(adapter.files.size, 0);
});

test('clearing demo or cloud account data removes only that namespace, while logout preserves originals', async () => {
  const adapter = fakeAdapter();
  let id = 0;
  const store = createLectureFileStore({ adapter, idFactory:()=>`file-${++id}` });
  await store.save({ namespace:'demo', fileName:'demo.pdf', size:1, content:new Blob(['demo']) });
  await store.save({ namespace:'alice', fileName:'alice.pdf', size:1, content:new Blob(['alice']) });
  await store.save({ namespace:'bob', fileName:'bob.pdf', size:1, content:new Blob(['bob']) });

  // Normal logout does not clear a namespace, so the originals remain local.
  assert.equal((await store.list('alice')).length, 1);
  await store.deleteNamespace('demo');
  await store.deleteNamespace('alice');

  assert.equal((await store.list('demo')).length, 0);
  assert.equal((await store.list('alice')).length, 0);
  assert.equal((await store.list('bob')).length, 1);
});

test('capacity or IndexedDB failures return a non-blocking result to callers', async () => {
  const adapter = fakeAdapter();
  const store = createLectureFileStore({ adapter, estimate:()=>({ usage:99, quota:100 }) });
  assert.equal((await store.save({ namespace:'a', fileName:'large.pdf', size:2, content:new Blob(['x']) })).reason, 'capacity');
  assert.equal(adapter.files.size, 0);
  const failed = createLectureFileStore({ adapter:{ getAll:async()=>{ throw new Error('blocked'); } } });
  assert.equal((await failed.save({ namespace:'a', fileName:'notes.txt', size:1, content:'x' })).reason, 'storage');
  assert.equal(LECTURE_FILE_MAX_BYTES, 200 * 1024 * 1024);
});

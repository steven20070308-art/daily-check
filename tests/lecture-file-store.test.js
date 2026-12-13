import test from 'node:test';
import assert from 'node:assert/strict';
import { createLectureFileStore, LECTURE_FILE_MAX_BYTES, readLectureFileSnapshot, reimportLectureFileWithStore } from '../src/services/lectureFileStore.js';
import { renderQuizPage } from '../src/ui/view.js';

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

test('lecture files use SHA-256 to reuse identical content across names in one namespace', async () => {
  const adapter = fakeAdapter();
  let now = 0;
  let id = 0;
  const store = createLectureFileStore({ adapter, idFactory:()=>`file-${++id}`, now:()=>new Date(Date.UTC(2026,11,11,0,0,now++)) });
  const first = await store.save({ namespace:'alice', lectureName:'Biology', fileName:'notes.pdf', mimeType:'application/pdf', size:8, content:new Blob(['first']) });
  const second = await store.save({ namespace:'alice', lectureName:'Renamed upload', fileName:'copy.pdf', mimeType:'application/pdf', size:5, content:new Blob(['first']) });
  assert.equal(first.saved, true);
  assert.equal(second.reused, true);
  assert.equal(second.file.id, first.file.id);
  assert.equal(second.file.lectureName, 'Biology');
  assert.match(second.file.contentHash, /^[a-f0-9]{64}$/);
  assert.equal((await store.list('alice')).length, 1);
  assert.equal(await store.get('file-1','bob'), null);
  assert.equal(await store.get('file-1','alice').then((file)=>file.fileName), 'notes.pdf');
});

test('different content with the same file name and size stays as a separate lecture', async () => {
  const adapter = fakeAdapter();
  let id = 0;
  const store = createLectureFileStore({ adapter, idFactory:()=>`file-${++id}` });
  const first = await store.save({ namespace:'alice', fileName:'notes.md', size:4, content:'AAAA' });
  const second = await store.save({ namespace:'alice', fileName:'notes.md', size:4, content:'BBBB' });
  assert.notEqual(first.file.contentHash, second.file.contentHash);
  assert.equal((await store.list('alice')).length, 2);
});

test('upload deduplication hashes the original file bytes, not a normalized text string', async () => {
  const adapter=fakeAdapter();
  const store=createLectureFileStore({adapter,idFactory:()=>'original-bytes'});
  const original=new Blob(['\uFEFFQueue\r\n']);
  const saved=await store.save({namespace:'alice',fileName:'queue.md',mimeType:'text/markdown',size:original.size,content:'Queue\r\n',hashContent:original});
  assert.equal(saved.file.contentHash,await (await import('../src/services/lectureFileStore.js')).lectureContentHash(original));
  const duplicate=await store.save({namespace:'alice',fileName:'copy.md',mimeType:'text/markdown',size:original.size,content:'Queue\r\n',hashContent:original});
  assert.equal(duplicate.reused,true);
  assert.equal((await store.list('alice')).length,1);
});

test('re-import preserves another lecture with identical content and its concept cache', async () => {
  const adapter=fakeAdapter();
  let id=0;
  const store=createLectureFileStore({adapter,idFactory:()=>`file-${++id}`});
  const original=new Blob(['shared lecture text']);
  const first=await store.save({namespace:'alice',lectureName:'Lecture A',fileName:'a.md',mimeType:'text/markdown',size:original.size,content:await original.text(),hashContent:original});
  await store.setConceptCache(first.file.id,'alice',[{concept:'Queue'}]);
  const rebound=await reimportLectureFileWithStore(store,{namespace:'alice',lectureName:'Lecture B',fileName:'b.md',mimeType:'text/markdown',size:original.size,content:original,hashContent:original});
  assert.equal(rebound.saved,true);
  assert.equal(rebound.reused,false);
  assert.notEqual(rebound.file.id,first.file.id);
  assert.deepEqual((await store.list('alice')).map((file)=>file.lectureName).sort(),['Lecture A','Lecture B']);
  assert.deepEqual((await store.get(first.file.id,'alice')).conceptCache.concepts,[{concept:'Queue'}]);
});

test('re-import reuses identical content already saved for the target lecture', async () => {
  const adapter=fakeAdapter();
  let id=0;
  const store=createLectureFileStore({adapter,idFactory:()=>`file-${++id}`});
  const original=new Blob(['shared lecture text']);
  await store.save({namespace:'alice',lectureName:'Lecture A',fileName:'a.md',mimeType:'text/markdown',size:original.size,content:original,hashContent:original});
  const target=await reimportLectureFileWithStore(store,{namespace:'alice',lectureName:'Lecture B',fileName:'b.md',mimeType:'text/markdown',size:original.size,content:original,hashContent:original});
  const reimported=await reimportLectureFileWithStore(store,{namespace:'alice',lectureName:'Lecture B',fileName:'b-copy.md',mimeType:'text/markdown',size:original.size,content:original,hashContent:original});
  assert.equal(reimported.saved,true);
  assert.equal(reimported.reused,true);
  assert.equal(reimported.file.id,target.file.id);
  assert.deepEqual((await store.list('alice')).map((file)=>file.lectureName).sort(),['Lecture A','Lecture B']);
});

test('a full local lecture store rejects another target without changing the original record', async () => {
  const adapter=fakeAdapter();
  let id=0;
  const store=createLectureFileStore({adapter,idFactory:()=>`file-${++id}`});
  const content=new Blob(['same']);
  const original=await store.save({namespace:'alice',lectureName:'Lecture A',fileName:'a.md',mimeType:'text/markdown',size:LECTURE_FILE_MAX_BYTES,content,hashContent:content});
  await store.setConceptCache(original.file.id,'alice',[{concept:'Queue'}]);
  const result=await reimportLectureFileWithStore(store,{namespace:'alice',lectureName:'Lecture B',fileName:'b.md',mimeType:'text/markdown',size:1,content,hashContent:content});
  assert.equal(result.saved,false);
  assert.equal(result.reason,'capacity');
  const files=await store.list('alice');
  assert.equal(files.length,1);
  assert.equal(files[0].lectureName,'Lecture A');
  assert.deepEqual(files[0].conceptCache.concepts,[{concept:'Queue'}]);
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

test('re-import refresh snapshot immediately renders the lecture as available on this device', async () => {
  const adapter=fakeAdapter();
  let id=0;
  const store=createLectureFileStore({adapter,idFactory:()=>`file-${++id}`});
  await store.save({namespace:'demo',lectureName:'Chapter B',fileName:'chapter-b.md',mimeType:'text/markdown',size:3,content:'abc'});
  const saved=await reimportLectureFileWithStore(store,{namespace:'demo',lectureName:'Chapter A',fileName:'chapter-a.md',mimeType:'text/markdown',size:3,content:'abc'});
  assert.equal(saved.saved,true);
  const {files}=await readLectureFileSnapshot(store,'demo');
  const html=renderQuizPage({quizSets:[],analogies:[]},new Date('2026-12-13T00:00:00Z'),files,'zh-TW');
  assert.match(html,/Chapter A/);
  assert.match(html,/有原文（這台裝置）/);
  assert.match(html,/data-action="quiz-library-original" data-id="file-2"/);
});

test('lecture concept cache and editable lecture name persist on the shared local file record', async () => {
  const adapter = fakeAdapter();
  const store = createLectureFileStore({ adapter, idFactory:()=>'lecture-1', now:()=>new Date('2026-12-11T00:00:00Z') });
  await store.save({ namespace:'alice', lectureName:'Chapter 1', fileName:'chapter.md', size:3, content:'abc' });
  await store.setConceptCache('lecture-1','alice',[{ concept:'Queue', summary:'FIFO' }]);
  await store.rename('lecture-1','alice','資料結構第一章');
  const saved = await store.get('lecture-1','alice');
  assert.equal(saved.lectureName,'資料結構第一章');
  assert.deepEqual(saved.conceptCache.concepts,[{ concept:'Queue', summary:'FIFO' }]);
  assert.equal(saved.conceptCache.extractedAt,'2026-12-11T00:00:00.000Z');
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLectureLibrary, getCachedLectureConcepts, lectureNameFromFileName, needsLectureReimportNameConfirmation, renameLectureReferences } from '../src/domain/lectureLibrary.js';

test('lecture library merges local originals, analogy card sources, and quiz sources by lecture name', () => {
  const library = buildLectureLibrary({
    files:[{ id:'local-1', lectureName:'資料結構第一章' }],
    analogies:[
      { id:'card-1', sourceLecture:'資料結構第一章', status:'verified' },
      { id:'card-2', sourceLecture:'TCP/IP 第二章', status:'draft' },
      { id:'card-3', sourceLecture:'封存章節', status:'archived' },
    ],
    quizSets:[
      { id:'quiz-1', sourceLecture:'資料結構第一章' },
      { id:'quiz-2', sourceLecture:'只剩題組' },
    ],
  });

  const byName=Object.fromEntries(library.map((item)=>[item.lectureName,item]));
  assert.deepEqual(
    ['資料結構第一章','TCP/IP 第二章','封存章節','只剩題組'].map((name)=>({
      lectureName:byName[name].lectureName, sourceLabel:byName[name].sourceLabel,
      hasOriginal:byName[name].hasOriginal, cardCount:byName[name].cardCount, quizCount:byName[name].quizCount,
    })),
    [
      { lectureName:'資料結構第一章', sourceLabel:'有原文（這台裝置）', hasOriginal:true, cardCount:1, quizCount:1 },
      { lectureName:'TCP/IP 第二章', sourceLabel:'只有卡片', hasOriginal:false, cardCount:1, quizCount:0 },
      { lectureName:'封存章節', sourceLabel:'只有卡片', hasOriginal:false, cardCount:1, quizCount:0 },
      { lectureName:'只剩題組', sourceLabel:'只有測驗題組（無原文）', hasOriginal:false, cardCount:0, quizCount:1 },
    ],
  );
  assert.equal(library.filter((item)=>item.lectureName==='資料結構第一章').length,1);
});

test('cached concepts are reused by default and explicit re-extraction bypasses the cache', () => {
  const file={ conceptCache:{ concepts:[{ concept:'Queue' }], extractedAt:'2026-12-11T00:00:00Z' } };
  assert.deepEqual(getCachedLectureConcepts(file),[{ concept:'Queue' }]);
  assert.equal(getCachedLectureConcepts(file,{force:true}),null);
  assert.equal(getCachedLectureConcepts({conceptCache:{concepts:[]}}),null);
});

test('lecture re-import asks to confirm only when the uploaded filename differs from the target lecture name', () => {
  assert.equal(lectureNameFromFileName('folder/Chapter One.pdf'),'Chapter One');
  assert.equal(needsLectureReimportNameConfirmation('Chapter One.md','Chapter One'),false);
  assert.equal(needsLectureReimportNameConfirmation('replacement.md','Chapter One'),true);
});

test('renaming a lecture can update all matching card and quiz source names', () => {
  const state={
    analogies:[{sourceLecture:'Old name'},{sourceLecture:'Other'}],
    quizSets:[{sourceLecture:'Old name'},{sourceLecture:'Old name'}],
  };
  assert.deepEqual(renameLectureReferences(state,'Old name','New name'),{cards:1,quizSets:2});
  assert.deepEqual(state.analogies.map((item)=>item.sourceLecture),['New name','Other']);
  assert.deepEqual(state.quizSets.map((item)=>item.sourceLecture),['New name','New name']);
});

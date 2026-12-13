export function buildLectureLibrary({ files = [], analogies = [], quizSets = [] } = {}) {
  const entries = new Map();
  const getEntry = (value) => {
    const name = String(value || '').trim();
    if (!name) return null;
    if (!entries.has(name)) entries.set(name, {
      lectureName:name, file:null, hasOriginal:false, cardCount:0, activeCardCount:0, draftCardCount:0, quizCount:0,
    });
    return entries.get(name);
  };

  for (const file of files) {
    const entry = getEntry(file?.lectureName || file?.fileName);
    if (!entry) continue;
    entry.hasOriginal = true;
    if (!entry.file || String(file.lastUsedAt || file.savedAt || '').localeCompare(String(entry.file.lastUsedAt || entry.file.savedAt || '')) > 0) {
      entry.file = file;
    }
  }
  for (const card of analogies) {
    const entry = getEntry(card?.sourceLecture);
    if (entry) {
      entry.cardCount += 1;
      if (['organized','verified'].includes(card.status)) entry.activeCardCount += 1;
      if (card.status === 'draft') entry.draftCardCount += 1;
    }
  }
  for (const quiz of quizSets) {
    const entry = getEntry(quiz?.sourceLecture);
    if (entry) entry.quizCount += 1;
  }

  return [...entries.values()]
    .map((entry) => ({
      ...entry,
      sourceLabel:entry.hasOriginal ? '有原文（這台裝置）' : entry.cardCount ? '只有卡片' : '只有測驗題組（無原文）',
    }))
    .sort((a, b) => a.lectureName.localeCompare(b.lectureName, 'zh-TW'));
}

export function lectureNameFromFileName(fileName = '') {
  const name=String(fileName||'').split(/[\\/]/).pop()||'';
  return name.replace(/\.[^.]+$/,'')||name;
}

export function needsLectureReimportNameConfirmation(fileName, lectureName) {
  return Boolean(String(lectureName||'').trim()) && lectureNameFromFileName(fileName)!==String(lectureName).trim();
}

export function getCachedLectureConcepts(file, { force = false } = {}) {
  if (force || !Array.isArray(file?.conceptCache?.concepts) || !file.conceptCache.concepts.length) return null;
  return file.conceptCache.concepts;
}

export function renameLectureReferences(state, oldName, newName, updatedAt = '') {
  const from = String(oldName || '').trim();
  const to = String(newName || '').trim().slice(0, 120);
  if (!from || !to) return { cards:0, quizSets:0 };
  let cards = 0;
  let quizSets = 0;
  for (const item of state?.analogies || []) {
    if (item.sourceLecture !== from) continue;
    item.sourceLecture = to;
    if (updatedAt && item.updatedAt !== undefined) item.updatedAt = updatedAt;
    cards += 1;
  }
  for (const item of state?.quizSets || []) {
    if (item.sourceLecture !== from) continue;
    item.sourceLecture = to;
    if (updatedAt && item.updatedAt !== undefined) item.updatedAt = updatedAt;
    quizSets += 1;
  }
  return { cards, quizSets };
}

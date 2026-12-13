import { dateKey } from './date.js';
import { DEFAULT_XP_RULES } from './xpEngine.js';

export const LECTURE_QUIZ_MAX_QUESTIONS = 100;
export const LECTURE_QUIZ_ATTEMPT_LIMIT = 20;
export const LECTURE_QUIZ_XP_BASE = 10;
export const LECTURE_QUIZ_XP_ACCURACY_MAX = 10;
export const LECTURE_QUIZ_LOW_ACCURACY_THRESHOLD = 0.4;
export const LECTURE_QUIZ_LOW_ACCURACY_BASE = 5;
export const LECTURE_QUIZ_DAILY_SOFT_CAP = DEFAULT_XP_RULES.dailyXpSoftCap;
export const LECTURE_QUIZ_OVER_CAP_MULTIPLIER = DEFAULT_XP_RULES.dailyXpOverCapMultiplier;

const VALID_TYPES = new Set(['single', 'true-false', 'short']);
const VALID_DIFFICULTIES = new Set(['basic', 'standard', 'challenge']);
const QUESTION_TYPE_ORDER = ['single', 'true-false', 'short'];
export const QUIZ_OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function analogyVerificationEntryAction(analogy) {
  if (analogy?.status === 'draft') return 'edit-draft';
  if (analogy && ['organized','verified'].includes(analogy.status)) return 'verify';
  return 'unavailable';
}

export function quizResultReturnTarget(modal) {
  return modal?.type === 'quiz-result' && modal.quizSetId && modal.attempt?.id
    ? { type:'quiz-result', quizSetId:modal.quizSetId, attemptId:modal.attempt.id }
    : null;
}

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function validateLectureQuizQuestion(raw, allowedTypes = ['single', 'short']) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const type = raw.type;
  if (typeof raw.id !== 'string' || typeof raw.question !== 'string'
    || typeof raw.explanation !== 'string' || typeof raw.concept !== 'string'
    || typeof raw.evidence !== 'string') return null;
  if (!VALID_TYPES.has(type) || !allowedTypes.includes(type)) return null;
  const id = cleanText(raw.id, 40);
  const question = cleanText(raw.question, 250);
  const explanation = cleanText(raw.explanation, 250);
  const concept = cleanText(raw.concept, 80);
  const evidence = cleanText(raw.evidence, 120);
  const difficulty = raw.difficulty;
  const options = Array.isArray(raw.options) ? raw.options.map((item) => typeof item === 'string' ? cleanText(item, 80) : '') : null;
  if (Array.isArray(raw.options) && raw.options.some((item)=>typeof item!=='string')) return null;
  if (!id || !question || !explanation || !concept || !evidence || !VALID_DIFFICULTIES.has(difficulty) || !options) return null;
  if (type === 'single' && (options.length !== 4 || options.some((item) => !item) || !Number.isInteger(raw.answer) || raw.answer < 0 || raw.answer > 3)) return null;
  if (type === 'true-false' && (options.length !== 2 || options.some((item) => !item) || !Number.isInteger(raw.answer) || raw.answer < 0 || raw.answer > 1)) return null;
  if (type === 'short' && (options.length !== 0 || typeof raw.answer !== 'string' || !raw.answer.trim())) return null;
  return { id, type, question, options, answer:type === 'short' ? cleanText(raw.answer, 200) : raw.answer, explanation, concept, evidence, difficulty };
}

export function normalizeQuizQuestionKey(question) {
  return cleanText(question, 500).normalize('NFKC').toLocaleLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
}

export function normalizeQuizConcept(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s*([()])\s*/g,'$1').replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function findCardForQuizConcept(analogies = [], concept, sourceLecture = '') {
  const target = normalizeQuizConcept(concept);
  if (!target) return null;
  const matches = analogies.filter((item) => item?.status !== 'archived' && normalizeQuizConcept(item.concept) === target);
  return matches.find((item) => item.sourceLecture === sourceLecture) || matches[0] || null;
}

export function hasQuizReviewForCardToday(quizSets = [], cardId, today, timezone = 'Asia/Taipei', analogies = []) {
  if (!cardId || !today) return false;
  for (const quizSet of quizSets || []) {
    const questions = new Map((quizSet.questions || []).map((question) => [question.id, question]));
    for (const attempt of quizSet.attempts || []) {
      for (const answer of attempt.answers || []) {
        if (!answer.reviewAddedAt) continue;
        const reviewedAt = new Date(answer.reviewAddedAt);
        if (Number.isNaN(reviewedAt.getTime()) || dateKey(reviewedAt, timezone) !== today) continue;
        const reviewedCardId = answer.reviewCardId || findCardForQuizConcept(analogies, questions.get(answer.questionId)?.concept, quizSet.sourceLecture)?.id;
        if (reviewedCardId === cardId) return true;
      }
    }
  }
  return false;
}

export function defaultQuizQuestionCount(sourceCount) {
  const count = Math.max(0, Math.floor(Number(sourceCount) || 0));
  return count <= 5 ? 5 : 10;
}

export function allocateQuestionTypes(questionCount, types = []) {
  const count = Math.max(0, Math.floor(Number(questionCount) || 0));
  const selected = QUESTION_TYPE_ORDER.filter((type) => types.includes(type));
  const allocation = Object.fromEntries(selected.map((type) => [type, 0]));
  if (!selected.length || !count) return allocation;
  const each = Math.floor(count / selected.length);
  let remainder = count % selected.length;
  for (const type of selected) {
    allocation[type] = each + (remainder > 0 ? 1 : 0);
    if (remainder) remainder -= 1;
  }
  return allocation;
}

export function allocateQuestionTypeBatches(questionCount, types = [], batchSize = 5) {
  const total = Math.max(0, Math.floor(Number(questionCount) || 0));
  const capacity = Math.max(1, Math.floor(Number(batchSize) || 5));
  const overall = allocateQuestionTypes(total, types);
  const sequence = [];
  const remaining = { ...overall };
  const finalBatchSize=total%capacity;
  const finalBatch=finalBatchSize?allocateQuestionTypes(finalBatchSize,types):null;
  if(finalBatch) for(const [type,count] of Object.entries(finalBatch)) remaining[type]-=count;
  const fullBatchQuestionCount=total-finalBatchSize;
  while (sequence.length < fullBatchQuestionCount) {
    for (const type of QUESTION_TYPE_ORDER) {
      if (remaining[type] > 0) {
        sequence.push(type);
        remaining[type] -= 1;
      }
    }
  }
  const batches = [];
  for (let offset = 0; offset < sequence.length; offset += capacity) {
    const allocation = Object.fromEntries(Object.keys(overall).map((type) => [type, 0]));
    for (const type of sequence.slice(offset, offset + capacity)) allocation[type] += 1;
    batches.push(allocation);
  }
  if(finalBatch) batches.push(finalBatch);
  return batches;
}

export function missingQuizQuestionTypes(questions = [], allocation = {}) {
  const present = new Set(questions.map((item) => item.type));
  return Object.entries(allocation).filter(([, count]) => count > 0).map(([type]) => type).filter((type) => !present.has(type));
}

export function shuffleSingleChoiceQuestions(questions = [], random = Math.random) {
  return questions.map((question) => {
    if (question?.type !== 'single' || !Array.isArray(question.options) || !Number.isInteger(question.answer)) return question;
    const options = question.options.map((text, originalIndex) => ({ text, originalIndex }));
    for (let index = options.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.max(0, Math.min(index, Math.floor(Number(random()) * (index + 1))));
      [options[index], options[swapIndex]] = [options[swapIndex], options[index]];
    }
    return {
      ...question,
      options: options.map((item) => item.text),
      answer: options.findIndex((item) => item.originalIndex === question.answer),
    };
  });
}

export function formatQuizAnswerResponse(question, response) {
  if (response === undefined || response === null || response === '') return '（未作答）';
  if (question?.type === 'single' || question?.type === 'true-false') {
    const index = typeof response === 'number'
      ? response
      : typeof response === 'string' && /^\d+$/.test(response) ? Number(response) : NaN;
    return Number.isInteger(index) && index >= 0 && index < (question.options?.length || 0)
      ? String(question.options[index])
      : '（無效回答）';
  }
  return String(response);
}

export function markQuizAnswerReviewAdded(quizSet, attemptId, questionId, timestamp = new Date().toISOString(), reviewCardId = '') {
  const attempt=(quizSet?.attempts||[]).find((item)=>item.id===attemptId);
  const answer=attempt?.answers?.find((item)=>item.questionId===questionId);
  if(!answer||answer.reviewAddedAt===timestamp) return false;
  answer.reviewAddedAt=timestamp;
  if(typeof reviewCardId==='string'&&reviewCardId) answer.reviewCardId=reviewCardId.slice(0,80);
  return true;
}

export function validateGeneratedLectureQuiz(payload, { questionCount = 10, questionTypes = ['single', 'short'] } = {}) {
  const requested = Math.max(1, Math.min(15, Number(questionCount) || 10));
  if (!Array.isArray(payload?.questions)) throw new Error('AI 沒有回傳有效的測驗題目。');
  const questions = [];
  const seenIds = new Set();
  const seenQuestions = new Set();
  for (const raw of payload.questions) {
    const item = validateLectureQuizQuestion(raw, questionTypes);
    if (!item) continue;
    const key = normalizeQuizQuestionKey(item.question);
    if (!key || seenIds.has(item.id) || seenQuestions.has(key)) continue;
    seenIds.add(item.id);
    seenQuestions.add(key);
    questions.push(item);
    if (questions.length === requested) break;
  }
  if (questions.length < requested / 2) {
    const error = new Error('有效題目不足，請調整範圍或講義內容後重試。');
    error.code = 'AI_INSUFFICIENT_QUIZ_QUESTIONS';
    throw error;
  }
  return questions;
}

export function gradeObjectiveQuizQuestion(question, response) {
  if (!question || question.type === 'short') return null;
  const value = response === '' || response === null || response === undefined ? null : Number(response);
  return Number.isInteger(value) && value === question.answer ? 1 : 0;
}

export function calculateQuizScore(questions = [], answers = []) {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const outcomes = questions.map((question) => {
    const answer = byId.get(question.id);
    const score = question.type === 'short'
      ? (Number.isFinite(Number(answer?.score)) ? Math.max(0, Math.min(1, Number(answer.score))) : 0)
      : gradeObjectiveQuizQuestion(question, answer?.response);
    return { questionId:question.id, concept:question.concept, score, correct:score === 1 };
  });
  const raw = outcomes.reduce((sum, item) => sum + item.score, 0);
  return { score:questions.length ? Math.round(raw / questions.length * 100) : 0, correct:raw, total:questions.length, outcomes };
}

export function makeQuizResultState(quizSets = [], quizSetId, attemptId) {
  const quizSet=(quizSets||[]).find((item)=>item.id===quizSetId);
  const attempt=quizSet?.attempts?.find((item)=>item.id===attemptId&&item.finishedAt);
  if(!quizSet||!attempt) return null;
  return {
    type:'quiz-result',
    quizSetId:quizSet.id,
    attempt,
    score:calculateQuizScore(quizSet.questions,attempt.answers||[]),
    mastery:summarizeQuizMastery(quizSet.questions,attempt.answers||[]),
  };
}

export function summarizeQuizMastery(questions = [], answers = []) {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const concepts = new Map();
  for (const question of questions) {
    const bucket = concepts.get(question.concept) || { concept:question.concept, earned:0, total:0, questions:0 };
    const answer = byId.get(question.id);
    const score = question.type === 'short'
      ? (Number.isFinite(Number(answer?.score)) ? Math.max(0, Math.min(1, Number(answer.score))) : 0)
      : gradeObjectiveQuizQuestion(question, answer?.response);
    bucket.earned += score;
    bucket.total += 1;
    bucket.questions += 1;
    concepts.set(question.concept, bucket);
  }
  return [...concepts.values()].map((item) => ({ ...item, mastery:Math.round(item.earned / item.total * 100) }));
}

export function calculateQuizXp({ accuracy = 0, dailyXpBefore = 0, softCap = LECTURE_QUIZ_DAILY_SOFT_CAP, overCapMultiplier = LECTURE_QUIZ_OVER_CAP_MULTIPLIER } = {}) {
  const normalizedAccuracy = Math.max(0, Math.min(1, Number(accuracy) || 0));
  const baseXp = normalizedAccuracy < LECTURE_QUIZ_LOW_ACCURACY_THRESHOLD ? LECTURE_QUIZ_LOW_ACCURACY_BASE : LECTURE_QUIZ_XP_BASE;
  const rawXp = baseXp + Math.round(normalizedAccuracy * LECTURE_QUIZ_XP_ACCURACY_MAX);
  const room = Math.max(0, Number(softCap) - Math.max(0, Number(dailyXpBefore) || 0));
  const xpGained = Math.min(rawXp, room) + Math.floor(Math.max(0, rawXp - room) * Math.max(0, Math.min(1, Number(overCapMultiplier))));
  return { rawXp, xpGained };
}

export function getQuizXpCapSettings(xpRules = {}) {
  return {
    softCap:xpRules.dailyXpSoftCap ?? DEFAULT_XP_RULES.dailyXpSoftCap,
    overCapMultiplier:xpRules.dailyXpOverCapMultiplier ?? DEFAULT_XP_RULES.dailyXpOverCapMultiplier,
  };
}

export function getDailyQuizXpBefore(quizSets = [], activityLogs = [], today, timeZone = 'Asia/Taipei') {
  const activityXp = activityLogs.filter((item) => (item.localDate || (item.createdAt ? dateKey(new Date(item.createdAt), timeZone) : '')) === today)
    .reduce((sum, item) => sum + Math.max(0, Number(item.xpGained) || 0), 0);
  const quizXp = quizSets.flatMap((set) => set.attempts || [])
    .filter((attempt) => attempt.finishedAt && dateKey(new Date(attempt.finishedAt), timeZone) === today)
    .reduce((sum, attempt) => sum + Math.max(0, Number(attempt.xpGained) || 0), 0);
  return activityXp + quizXp;
}

export function quizAttemptEarnsXpToday(quizSet, now = new Date(), timeZone = 'Asia/Taipei') {
  const today = dateKey(now, timeZone);
  return !(quizSet?.attempts || []).some((attempt) => attempt.finishedAt && dateKey(new Date(attempt.finishedAt), timeZone) === today);
}

export function trimQuizAttempts(attempts = []) {
  return [...attempts].sort((a, b) => String(b.finishedAt || b.startedAt || '').localeCompare(String(a.finishedAt || a.startedAt || '')))
    .slice(0, LECTURE_QUIZ_ATTEMPT_LIMIT);
}

export function quizSetArchiveStatus(quizSet, analogies = []) {
  const cards = new Map(analogies.map((card) => [card.id, card]));
  const missing = (quizSet?.sourceCardIds || []).filter((id) => !cards.has(id) || cards.get(id)?.status === 'archived');
  return { partial:missing.length > 0, missingCount:missing.length, total:(quizSet?.sourceCardIds || []).length };
}

export function validateQuizSetRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)
    || typeof record.id !== 'string' || !record.id.trim() || record.id.length > 80
    || typeof record.title !== 'string' || !record.title.trim() || record.title.length > 120
    || typeof record.sourceLecture !== 'string' || record.sourceLecture.length > 120
    || !['file','cards'].includes(record.sourceType)
    || typeof record.sourceFileId !== 'string' || record.sourceFileId.length > 80
    || !Array.isArray(record.sourceCardIds) || record.sourceCardIds.length > 100
    || record.sourceCardIds.some((id) => typeof id !== 'string' || !id || id.length > 80)
    || typeof record.createdAt !== 'string' || record.createdAt.length > 40
    || typeof record.updatedAt !== 'string' || record.updatedAt.length > 40
    || !record.settings || typeof record.settings !== 'object' || Array.isArray(record.settings)
    || !Array.isArray(record.questions) || !record.questions.length || record.questions.length > LECTURE_QUIZ_MAX_QUESTIONS
    || !Array.isArray(record.attempts) || record.attempts.length > LECTURE_QUIZ_ATTEMPT_LIMIT) return false;
  const allowedSettingKeys = ['questionCount','questionTypes','difficulty','selectedItemIds'];
  if (Object.keys(record.settings).some((key) => !allowedSettingKeys.includes(key))
    || ![5,10,15].includes(record.settings.questionCount)
    || !Array.isArray(record.settings.questionTypes) || !record.settings.questionTypes.length || record.settings.questionTypes.length > 3
    || record.settings.questionTypes.some((type) => !VALID_TYPES.has(type))
    || !VALID_DIFFICULTIES.has(record.settings.difficulty)
    || !Array.isArray(record.settings.selectedItemIds) || record.settings.selectedItemIds.length > 100
    || record.settings.selectedItemIds.some((id) => typeof id !== 'string' || id.length > 80)) return false;
  const normalizedQuestions = record.questions.map((question) => validateLectureQuizQuestion(question, [...VALID_TYPES]));
  if (normalizedQuestions.some((question) => !question)) return false;
  const ids = new Set(normalizedQuestions.map((item) => item.id));
  if (ids.size !== normalizedQuestions.length) return false;
  const validAttempts = record.attempts.every((attempt) => {
    if (!attempt || typeof attempt !== 'object' || Array.isArray(attempt)
      || typeof attempt.id !== 'string' || !attempt.id || attempt.id.length > 80
      || typeof attempt.startedAt !== 'string' || attempt.startedAt.length > 40
      || typeof attempt.finishedAt !== 'string' || attempt.finishedAt.length > 40
      || !Array.isArray(attempt.answers) || attempt.answers.length > 15
      || !Number.isFinite(Number(attempt.score)) || Number(attempt.score) < 0 || Number(attempt.score) > 100
      || !Number.isInteger(attempt.xpGained) || attempt.xpGained < 0 || attempt.xpGained > 20) return false;
    const questionIds = new Set(normalizedQuestions.map((question)=>question.id));
    const answerIds = new Set();
    return attempt.answers.every((answer) => answer && typeof answer.questionId === 'string' && answer.questionId.length <= 40
      && questionIds.has(answer.questionId) && !answerIds.has(answer.questionId) && answerIds.add(answer.questionId)
      && typeof answer.response === 'string' && answer.response.length <= 500
      && [0,0.5,1,null].includes(answer.score)
      && typeof answer.feedback === 'string' && answer.feedback.length <= 500
      && typeof answer.selfAssessed === 'boolean'
      && (answer.reviewAddedAt === undefined || (typeof answer.reviewAddedAt === 'string' && answer.reviewAddedAt.length <= 40 && !Number.isNaN(Date.parse(answer.reviewAddedAt))))
      && (answer.reviewCardId === undefined || (typeof answer.reviewCardId === 'string' && answer.reviewCardId.length <= 80)));
  });
  if (!validAttempts) return false;
  if (typeof TextEncoder !== 'undefined' && new TextEncoder().encode(JSON.stringify(record)).length > 1_000_000) return false;
  return true;
}

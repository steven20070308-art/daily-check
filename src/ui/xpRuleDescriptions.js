import {
  calculateQuizXp,
  LECTURE_QUIZ_LOW_ACCURACY_BASE,
  LECTURE_QUIZ_LOW_ACCURACY_THRESHOLD,
  LECTURE_QUIZ_XP_ACCURACY_MAX,
  LECTURE_QUIZ_XP_BASE,
} from '../domain/lectureQuiz.js';
import { DEFAULT_XP_RULES } from '../domain/xpEngine.js';
import {
  BOSS_CARD_HP,
  BOSS_CARD_REQUIRED_REVIEW_DAYS,
  BOSS_DEFEAT_BASE_XP,
  BOSS_XP_EXAMPLE_VERIFIED_CARD_COUNT,
  BOSS_XP_PER_VERIFIED_CARD,
  calculateBossBattleRewardXp,
} from '../services/bossBattleService.js';
import { t } from '../domain/localization.js';

const copyLanguage = (language) => language === 'zh-TW' ? 'zh-TW' : 'en';

export function buildXpRuleDescriptions({
  language = 'zh-TW',
  xpRules = {},
  quizConstants = {},
  bossConstants = {},
  calculateQuiz = calculateQuizXp,
  calculateBossReward = calculateBossBattleRewardXp,
} = {}) {
  const lang = copyLanguage(language);
  const quiz = {
    threshold: LECTURE_QUIZ_LOW_ACCURACY_THRESHOLD,
    base: LECTURE_QUIZ_XP_BASE,
    lowBase: LECTURE_QUIZ_LOW_ACCURACY_BASE,
    accuracyMax: LECTURE_QUIZ_XP_ACCURACY_MAX,
    softCap: xpRules.dailyXpSoftCap ?? DEFAULT_XP_RULES.dailyXpSoftCap,
    overCapMultiplier: xpRules.dailyXpOverCapMultiplier ?? DEFAULT_XP_RULES.dailyXpOverCapMultiplier,
    ...quizConstants,
  };
  const boss = {
    cardHp: BOSS_CARD_HP,
    reviewDays: BOSS_CARD_REQUIRED_REVIEW_DAYS,
    base: BOSS_DEFEAT_BASE_XP,
    perVerifiedCard: BOSS_XP_PER_VERIFIED_CARD,
    exampleCards: BOSS_XP_EXAMPLE_VERIFIED_CARD_COUNT,
    ...bossConstants,
  };
  const quizParams = { accuracy: 0.8, dailyXpBefore: 0, softCap: quiz.softCap, overCapMultiplier: quiz.overCapMultiplier };
  const highAccuracyXp = calculateQuiz(quizParams);
  const lowAccuracyXp = calculateQuiz({ ...quizParams, accuracy: 0 });
  const highBase = 0.8 < quiz.threshold ? quiz.lowBase : quiz.base;
  const highAccuracyBonus = Math.round(0.8 * quiz.accuracyMax);
  const bossReward = calculateBossReward(boss.exampleCards, { baseXp: boss.base, xpPerVerifiedCard: boss.perVerifiedCard });

  return {
    rangeNote: t('xp-rule-range-note', {}, lang),
    practiceTitle: t('xp-section-practice-title', {}, lang),
    lectureTitle: t('xp-section-quiz-title', {}, lang),
    bossTitle: t('xp-section-boss-title', {}, lang),
    quizFormula: t('xp-quiz-formula', {
      threshold: Math.round(quiz.threshold * 100), base: quiz.base, lowBase: quiz.lowBase, accuracyMax: quiz.accuracyMax,
    }, lang),
    quizExamples: t('xp-quiz-examples', {
      correct: 4, total: 5, accuracy: 80, base: highBase, bonus: highAccuracyBonus,
      highTotal: highAccuracyXp.xpGained, allWrong: lowAccuracyXp.xpGained,
    }, lang),
    quizDailyLimit: t('xp-quiz-daily-limit', {}, lang),
    quizRescore: t('xp-quiz-rescore', {}, lang),
    quizSoftCap: t('xp-quiz-soft-cap', {
      cap: quiz.softCap, multiplier: Math.round(quiz.overCapMultiplier * 100),
    }, lang),
    bossHealth: t('xp-boss-health', { hp: boss.cardHp, days: boss.reviewDays }, lang),
    bossReward: t('xp-boss-reward', {
      base: boss.base, cards: boss.exampleCards, perCard: boss.perVerifiedCard, total: bossReward,
    }, lang),
    bossRevoke: t('xp-boss-revoke', {}, lang),
    bossSoftCap: t('xp-boss-soft-cap', {}, lang),
  };
}

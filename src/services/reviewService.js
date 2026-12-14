import { repository } from '../data/mockRepository.js';
import { dateKey, shiftDateKey } from '../domain/date.js';
import { recordBossBattleReviewInState } from './bossBattleService.js';
import { t } from '../domain/localization.js';

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60, 120];

export function buildBossReviewFeedback(outcomes = [], concept = '', language = 'zh-TW') {
  const damaged = outcomes.filter((item) => Number(item.damage) > 0);
  if (!damaged.length) return '';
  const details = damaged.map((item) => t('review-boss-hit-detail', { name:item.bossName, hp:item.hp, maxHp:item.maxHp }, language)).join(language === 'en' ? ', ' : '、');
  if (damaged.some((item) => item.cardBroken)) {
    const damageSummary = damaged.length === 1
      ? t('review-boss-hit-single', { name:damaged[0].bossName, damage:damaged[0].damage, hp:damaged[0].hp, maxHp:damaged[0].maxHp }, language)
      : t('review-boss-hit-multiple', { count:damaged.length, details }, language);
    return `${t('review-boss-card-broken', { concept }, language)} ${damageSummary}`;
  }
  if (damaged.length === 1) {
    const [item] = damaged;
    return t('review-boss-hit-single', { name:item.bossName, damage:item.damage, hp:item.hp, maxHp:item.maxHp }, language);
  }
  return t('review-boss-hit-multiple', { count:damaged.length, details }, language);
}

export function getDueAnalogyReviews(data, now = new Date()) {
  const today = dateKey(now, data.profile.timezone);
  return data.analogies
    .filter((item) => item.status === 'verified' && item.nextReviewAt && item.nextReviewAt <= today)
    .sort((a, b) => a.nextReviewAt.localeCompare(b.nextReviewAt));
}

export function getAnalogyReviewStats(data) {
  const cards = data.analogies || [];
  const reviewCount = cards.reduce((sum, item) => sum + Math.max(0, Number(item.reviewStats?.ratingCounts?.total ?? item.reviewStats?.count) || 0), 0);
  const rememberedCount = cards.reduce((sum, item) => sum + Math.max(0, Number(item.reviewStats?.ratingCounts?.remembered ?? item.reviewStats?.rememberedCount) || 0), 0);
  const fuzzyCount = cards.reduce((sum, item) => sum + Math.max(0, Number(item.reviewStats?.ratingCounts?.fuzzy) || 0), 0);
  const forgottenCount = cards.reduce((sum, item) => sum + Math.max(0, Number(item.reviewStats?.ratingCounts?.forgotten) || 0), 0);
  const practiceRatingTotals = cards.reduce((totals, item) => {
    const practice = item.practiceRatings || {};
    totals.total += Math.max(0, Number(practice.total) || 0);
    totals.remembered += Math.max(0, Number(practice.remembered) || 0);
    totals.fuzzy += Math.max(0, Number(practice.fuzzy) || 0);
    totals.forgotten += Math.max(0, Number(practice.forgotten) || 0);
    return totals;
  }, { total:0, remembered:0, fuzzy:0, forgotten:0 });
  const activeReviewedCards = cards.filter((item) => item.status === 'verified'
    && (Number(item.reviewCount) > 0 || Number(item.reviewStats?.count) > 0 || item.lastReviewedAt));
  const comparison = (group) => {
    const remembered=group.filter((item)=>item.spacingStudy?.lastRating==='remembered').length;
    const reviews=group.reduce((sum,item)=>sum+Math.max(1,Number(item.spacingStudy?.observedReviews)||0),0);
    return { cards:group.length, reviews, remembered, accuracy:group.length?Math.round(remembered/group.length*100):null };
  };
  const verifiedCards=cards.filter((item)=>item.status==='verified');
  const timeZone=data.profile?.timezone||'Asia/Taipei';
  const dateCache=new Map();
  const dateFrom=(value)=>{
    if(!value)return '';
    if(dateCache.has(value))return dateCache.get(value);
    let result='';try{result=dateKey(new Date(value),timeZone);}catch{/* invalid date */}
    dateCache.set(value,result);return result;
  };
  const intervalCache=new Map();
  const atLeastTwoWeeks=(start,end)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')||!/^\d{4}-\d{2}-\d{2}$/.test(end||''))return false;
    const key=`${start}:${end}`;
    if(!intervalCache.has(key))intervalCache.set(key,shiftDateKey(start,14)<=end);
    return intervalCache.get(key);
  };
  const tracked=(item)=>item.spacingStudy||{};
  const spacedCards=verifiedCards.filter((item)=>{
    const study=tracked(item);
    const first=study.firstReviewDate||dateFrom(study.firstReviewedAt);
    const last=study.lastReviewDate||dateFrom(study.lastReviewedAt);
    return Number(study.observedReviews)>=2 && atLeastTwoWeeks(first,last);
  });
  const notRepeatedCards=verifiedCards.filter((item)=>{
    const study=tracked(item);
    const first=study.firstReviewDate||dateFrom(study.firstReviewedAt);
    const created=dateFrom(item.createdAt);
    return Number(study.observedReviews)===1 && Number(study.priorReviewCount)===0 && atLeastTwoWeeks(created,first);
  });
  const spacingComparison={
    spaced:comparison(spacedCards),
    notRepeated:comparison(notRepeatedCards),
  };
  const intervals = activeReviewedCards.map((item) => REVIEW_INTERVALS.includes(Number(item.reviewIntervalDays))
    ? Number(item.reviewIntervalDays)
    : 1);
  return {
    reviewCount,
    practiceRatingTotals,
    rememberedCount,
    fuzzyCount,
    forgottenCount,
    accuracy: reviewCount ? Math.round(rememberedCount / reviewCount * 100) : null,
    averageIntervalDays: intervals.length ? intervals.reduce((sum, value) => sum + value, 0) / intervals.length : null,
    graduatedCards: activeReviewedCards.filter((item) => Number(item.reviewIntervalDays) >= 120).length,
    trackedCards: cards.length,
    reviewedCards: activeReviewedCards.length,
    spacingComparison,
  };
}

export function completeAnalogyReview(id, { rating, answer = '', advanceOnlyWhenDue = false } = {}, now = new Date(), dataRepository = repository) {
  if (!['remembered', 'fuzzy', 'forgotten'].includes(rating)) throw new Error('請選擇這次的回想狀況。');
  return dataRepository.transact((state) => {
    const analogy = state.analogies.find((item) => item.id === id && item.status === 'verified');
    if (!analogy) throw new Error('找不到可複習的已驗證類比卡。');
    const intervalIndex = REVIEW_INTERVALS.indexOf(Number(analogy.reviewIntervalDays) || 1);
    const currentIndex = Math.max(0, intervalIndex);
    const nextIndex = rating === 'remembered'
      ? Math.min(REVIEW_INTERVALS.length - 1, currentIndex + 1)
      : rating === 'forgotten' ? 0 : Math.max(0, currentIndex - 1);
    const interval = REVIEW_INTERVALS[nextIndex];
    const today = dateKey(now, state.profile.timezone);
    const shouldAdvanceSchedule = !advanceOnlyWhenDue || !analogy.nextReviewAt || analogy.nextReviewAt <= today;
    if (shouldAdvanceSchedule) {
      analogy.lastReviewedAt = now.toISOString();
      analogy.lastRecallRating = rating;
      analogy.lastRecallAnswer = String(answer).trim().slice(0, 4000);
      const previousReviewCount=Math.max(0,Number(analogy.reviewCount ?? analogy.reviewStats?.count)||0);
      analogy.reviewCount = previousReviewCount + 1;
      const spacingStudy=analogy.spacingStudy||{priorReviewCount:previousReviewCount,observedReviews:0,firstReviewedAt:'',lastReviewedAt:'',lastRating:''};
      const todayKey=dateKey(now,state.profile.timezone);
      if (!spacingStudy.observedReviews) {
        spacingStudy.priorReviewCount=previousReviewCount;
        spacingStudy.firstReviewedAt=now.toISOString();
        spacingStudy.firstReviewDate=todayKey;
      }
      spacingStudy.observedReviews=(Number(spacingStudy.observedReviews)||0)+1;
      spacingStudy.lastReviewedAt=now.toISOString();
      spacingStudy.lastReviewDate=todayKey;
      spacingStudy.lastRating=rating;
      analogy.spacingStudy=spacingStudy;
      const reviewStats = analogy.reviewStats || {};
      const ratingCounts = reviewStats.ratingCounts || {
        total:Math.max(0, Number(reviewStats.count) || 0),
        remembered:Math.max(0, Number(reviewStats.rememberedCount) || 0),
        fuzzy:0,
        forgotten:0,
      };
      ratingCounts.total = Math.max(0, Number(ratingCounts.total) || 0) + 1;
      ratingCounts[rating] = Math.max(0, Number(ratingCounts[rating]) || 0) + 1;
      reviewStats.count = Math.max(0, Number(reviewStats.count) || 0) + 1;
      reviewStats.rememberedCount = Math.max(0, Number(reviewStats.rememberedCount) || 0) + (rating === 'remembered' ? 1 : 0);
      reviewStats.ratingCounts = ratingCounts;
      analogy.reviewStats = reviewStats;
      analogy.reviewIntervalDays = interval;
      analogy.nextReviewAt = shiftDateKey(today, interval);
    } else {
      const practiceRatings = analogy.practiceRatings || { total:0, remembered:0, fuzzy:0, forgotten:0 };
      practiceRatings.total = Math.max(0, Number(practiceRatings.total) || 0) + 1;
      practiceRatings[rating] = Math.max(0, Number(practiceRatings[rating]) || 0) + 1;
      analogy.practiceRatings = practiceRatings;
      analogy.lastPracticeAt = now.toISOString();
      analogy.lastPracticeRating = rating;
      analogy.lastPracticeAnswer = String(answer).trim().slice(0, 4000);
    }
    const bossOutcomes = recordBossBattleReviewInState(state, id, rating, now);
    analogy.updatedAt = now.toISOString();
    const result = structuredClone(analogy);
    Object.defineProperty(result, 'bossOutcomes', { value:bossOutcomes });
    return result;
  }).result;
}

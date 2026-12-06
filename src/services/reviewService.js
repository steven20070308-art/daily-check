import { repository } from '../data/mockRepository.js';
import { dateKey, shiftDateKey } from '../domain/date.js';

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60, 120];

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
  const activeReviewedCards = cards.filter((item) => item.status === 'verified'
    && (Number(item.reviewCount) > 0 || Number(item.reviewStats?.count) > 0 || item.lastReviewedAt));
  const intervals = activeReviewedCards.map((item) => REVIEW_INTERVALS.includes(Number(item.reviewIntervalDays))
    ? Number(item.reviewIntervalDays)
    : 1);
  return {
    reviewCount,
    rememberedCount,
    fuzzyCount,
    forgottenCount,
    accuracy: reviewCount ? Math.round(rememberedCount / reviewCount * 100) : null,
    averageIntervalDays: intervals.length ? intervals.reduce((sum, value) => sum + value, 0) / intervals.length : null,
    graduatedCards: activeReviewedCards.filter((item) => Number(item.reviewIntervalDays) >= 120).length,
    trackedCards: cards.length,
    reviewedCards: activeReviewedCards.length,
  };
}

export function completeAnalogyReview(id, { rating, answer = '' } = {}, now = new Date(), dataRepository = repository) {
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
    analogy.lastReviewedAt = now.toISOString();
    analogy.lastRecallRating = rating;
    analogy.lastRecallAnswer = String(answer).trim().slice(0, 4000);
    analogy.reviewCount = (Number(analogy.reviewCount) || 0) + 1;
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
    analogy.updatedAt = now.toISOString();
    return structuredClone(analogy);
  }).result;
}

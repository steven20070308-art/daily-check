import { repository } from '../data/mockRepository.js';
import { dateKey, shiftDateKey } from '../domain/date.js';

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60, 120];

export function getDueAnalogyReviews(data, now = new Date()) {
  const today = dateKey(now, data.profile.timezone);
  return data.analogies
    .filter((item) => item.status === 'verified' && item.nextReviewAt && item.nextReviewAt <= today)
    .sort((a, b) => a.nextReviewAt.localeCompare(b.nextReviewAt));
}

export function completeAnalogyReview(id, { rating, answer = '' } = {}, now = new Date(), dataRepository = repository) {
  if (!['remembered', 'fuzzy', 'forgotten'].includes(rating)) throw new Error('請選擇這次的回想狀況。');
  return dataRepository.transact((state) => {
    const analogy = state.analogies.find((item) => item.id === id && item.status === 'verified');
    if (!analogy) throw new Error('找不到可複習的已驗證類比卡。');
    const currentIndex = Math.max(0, REVIEW_INTERVALS.indexOf(Number(analogy.reviewIntervalDays) || 1));
    const nextIndex = rating === 'remembered'
      ? Math.min(REVIEW_INTERVALS.length - 1, currentIndex + 1)
      : rating === 'forgotten' ? 0 : Math.max(0, currentIndex - 1);
    const interval = REVIEW_INTERVALS[nextIndex];
    const today = dateKey(now, state.profile.timezone);
    analogy.lastReviewedAt = now.toISOString();
    analogy.lastRecallRating = rating;
    analogy.lastRecallAnswer = String(answer).trim().slice(0, 4000);
    analogy.reviewCount = (Number(analogy.reviewCount) || 0) + 1;
    analogy.reviewIntervalDays = interval;
    analogy.nextReviewAt = shiftDateKey(today, interval);
    analogy.updatedAt = now.toISOString();
    return structuredClone(analogy);
  }).result;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { buildBossReviewFeedback, completeAnalogyReview } from '../src/services/reviewService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

function createReviewRepository(withBoss = true) {
  const repository = new MockRepository(new MemoryStorage(),()=>new Date('2026-12-13T04:00:00.000Z'));
  const state = repository.load();
  const card = state.analogies.find((item)=>item.status==='verified');
  state.bossBattles = withBoss ? [{
    id:'boss-review-feedback',name:'Data Structures Midterm',status:'active',cardIds:[card.id],lectures:[],deadline:'2026-12-20',
    hits:{},weakCardIds:[],scratchCounts:{},attackLog:[],totalAttacks:0,forgottenCounts:{},rewardXp:0,
  }] : [];
  repository.save(state);
  return { repository, card:repository.load().analogies.find((item)=>item.id===card.id) };
}

test('a remembered review reports the Boss damage and remaining armor; a card outside the roster keeps the original message', () => {
  const {repository,card}=createReviewRepository(true);
  const reviewed=completeAnalogyReview(card.id,{rating:'remembered'},new Date('2026-12-13T04:00:00.000Z'),repository);
  assert.equal(reviewed.bossOutcomes[0].damage,1);
  assert.equal(reviewed.bossOutcomes[0].hp,1);
  assert.match(buildBossReviewFeedback(reviewed.bossOutcomes,card.concept),/Data Structures Midterm/);
  assert.match(buildBossReviewFeedback(reviewed.bossOutcomes,card.concept),/剩 1 \/ 2 護甲/);

  const outside=createReviewRepository(false);
  const noBossReview=completeAnalogyReview(outside.card.id,{rating:'remembered'},new Date('2026-12-13T04:00:00.000Z'),outside.repository);
  assert.equal(buildBossReviewFeedback(noBossReview.bossOutcomes,outside.card.concept),'');
});

test('same-day review damage is not duplicated and fuzzy or forgotten reviews add no Boss damage message', () => {
  const {repository,card}=createReviewRepository(true);
  const date=new Date('2026-12-13T04:00:00.000Z');
  const first=completeAnalogyReview(card.id,{rating:'remembered'},date,repository);
  const repeated=completeAnalogyReview(card.id,{rating:'remembered'},date,repository);
  assert.equal(first.bossOutcomes[0].damage,1);
  assert.equal(repeated.bossOutcomes[0].damage,0);
  assert.equal(buildBossReviewFeedback(repeated.bossOutcomes,card.concept),'');

  const second={repository:repository};
  const afterFuzzy=completeAnalogyReview(card.id,{rating:'fuzzy'},date,second.repository);
  assert.equal(buildBossReviewFeedback(afterFuzzy.bossOutcomes,card.concept),'');
});

test('Boss review feedback is translated in English', () => {
  const feedback=buildBossReviewFeedback([{bossName:'Midterm Boss',damage:1,hp:1,maxHp:2,cardBroken:false}],'Array','en');
  assert.equal(feedback,'Also dealt 1 damage to Boss “Midterm Boss” (1 / 2 armor left).');
  const multiple=buildBossReviewFeedback([
    {bossName:'Midterm A',damage:1,hp:3,maxHp:10,cardBroken:false},
    {bossName:'Midterm B',damage:1,hp:7,maxHp:12,cardBroken:false},
  ],'Array','en');
  assert.match(multiple,/2 Boss battles/);
  assert.match(multiple,/3 \/ 10 armor left/);
  assert.match(multiple,/7 \/ 12 armor left/);
});

test('breaking a card final armor point is described as a break, and Boss defeat is returned to the caller', () => {
  const {repository,card}=createReviewRepository(true);
  repository.transact((state)=>{ state.bossBattles[0].hits[card.id]=['2026-12-12']; });
  const review=completeAnalogyReview(card.id,{rating:'remembered'},new Date('2026-12-14T04:00:00.000Z'),repository);
  assert.equal(review.bossOutcomes[0].cardBroken,true);
  assert.equal(review.bossOutcomes[0].status,'defeated');
  const feedback=buildBossReviewFeedback(review.bossOutcomes,card.concept);
  assert.match(feedback,/擊破/);
  assert.match(feedback,new RegExp(card.concept));
});

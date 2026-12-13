import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { abandonBossBattle, BOSS_DEFEAT_BASE_XP, BOSS_XP_PER_VERIFIED_CARD, calculateBossBattleRewardXp, createBossBattle, getBossState, settleBossBattles, summarizeBossAttackResults, updateBossBattleDeadline } from '../src/services/bossBattleService.js';
import { completeAnalogyReview } from '../src/services/reviewService.js';
import { archiveAnalogy } from '../src/services/analogyService.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const today = new Date('2026-12-04T12:15:00.000Z');

test('Boss defeat XP reward is calculated from its named base and per-verified-card constants', () => {
  assert.equal(BOSS_DEFEAT_BASE_XP, 50);
  assert.equal(BOSS_XP_PER_VERIFIED_CARD, 5);
  assert.equal(calculateBossBattleRewardXp(6), 80);
  assert.equal(calculateBossBattleRewardXp(6, { baseXp:70, xpPerVerifiedCard:8 }), 118);
});

test('boss shields due today reflect the exact minimum days required before the deadline', () => {
  const tomorrow=createBattleRepository({deadline:'2026-12-05',includeDraft:true});
  const due=getBossState(tomorrow.boss,tomorrow.repository.load().analogies,'2026-12-04');
  assert.equal(due.shieldsDueToday.length,1);
  const later=createBattleRepository({deadline:'2026-12-09',includeDraft:true});
  assert.equal(getBossState(later.boss,later.repository.load().analogies,'2026-12-04').shieldsDueToday.length,0);
});

test('empty boss selections identify the selected source in Chinese and English', () => {
  const repository=new MockRepository(new MemoryStorage(),()=>today);
  const data=repository.load();
  const request={name:'Empty battle',lectures:[],skillIds:['skill-speaking'],tags:[],deadline:'2026-12-20'};
  assert.throws(()=>createBossBattle(request,data,today,repository),/選取的技能「口語表達」目前沒有可用的類比卡/);
  assert.throws(()=>createBossBattle(request,data,today,repository,'en'),/selected skills “口語表達”/);
});

test('boss attack summary classifies complete breaks, partial damage, and missed reviews', () => {
  const result=summarizeBossAttackResults([
    {concept:'Queue',rating:'remembered',damage:1,afterHits:2},
    {concept:'Stack',rating:'remembered',damage:1,afterHits:1},
    {concept:'Tree',rating:'fuzzy',damage:0,afterHits:0},
  ]);
  assert.deepEqual(result,{fullyBrokenCards:['Queue'],weakenedCards:['Stack'],needsReinforcement:['Tree']});
});

function createBattleRepository({ deadline = '2026-12-20', includeDraft = false } = {}) {
  const repository = new MockRepository(new MemoryStorage(), () => today);
  repository.transact((state) => {
    state.bossBattles = state.bossBattles.filter((item) => item.id !== 'boss-demo-data-structures');
    const verified = state.analogies.find((card) => card.status === 'verified');
    verified.sourceLecture = 'Economics · Chapter 3';
    verified.nextReviewAt = '2026-12-31';
    if (includeDraft) {
      const draft = { ...verified, id:'draft-shield-test-card', concept:'Shield card', status:'draft' };
      draft.sourceLecture = verified.sourceLecture;
      state.analogies.push(draft);
    }
  });
  const data = repository.load();
  const boss = createBossBattle({
    name: 'Economics Midterm',
    lectures: ['Economics · Chapter 3'],
    deadline,
  }, data, today, repository);
  const card = repository.load().analogies.find((item) => item.status === 'verified' && item.sourceLecture === boss.lectures[0]);
  return { repository, boss, card };
}

test('Boss armor needs remembered ratings on two distinct days and gives a one-time uncapped reward', () => {
  const { repository, boss, card } = createBattleRepository();
  const initialInterval = card.reviewIntervalDays;

  completeAnalogyReview(card.id, { rating:'remembered', advanceOnlyWhenDue:true }, today, repository);
  let state = repository.load();
  let savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.hits[card.id], ['2026-12-04']);
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-04').hp, 1);
  assert.equal(state.analogies.find((item) => item.id === card.id).reviewCount, card.reviewCount || 0);
  assert.equal(state.analogies.find((item) => item.id === card.id).practiceRatings.remembered, 1);

  completeAnalogyReview(card.id, { rating:'remembered', advanceOnlyWhenDue:true }, today, repository);
  state = repository.load();
  savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.hits[card.id], ['2026-12-04']);
  assert.equal(savedBoss.status, 'active');

  completeAnalogyReview(card.id, { rating:'remembered', advanceOnlyWhenDue:true }, new Date('2026-12-05T12:15:00.000Z'), repository);
  state = repository.load();
  savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.hits[card.id], ['2026-12-04','2026-12-05']);
  assert.equal(savedBoss.status, 'defeated');
  assert.equal(savedBoss.rewardXp, 55);
  assert.equal(state.profile.bossBonusXp, 55);
  assert.equal(state.analogies.find((item) => item.id === card.id).reviewIntervalDays, initialInterval);
});

test('unverified cards remain shields while forgotten and fuzzy ratings mark weak points without armor damage', () => {
  const { repository, boss, card } = createBattleRepository({ includeDraft:true });
  let state = repository.load();
  let battleState = getBossState(boss,state.analogies,'2026-12-04');
  assert.equal(battleState.maxHp, 4);
  assert.equal(battleState.hp, 4);
  assert.equal(battleState.shields.length, 1);

  completeAnalogyReview(card.id, { rating:'forgotten', advanceOnlyWhenDue:true }, today, repository);
  state = repository.load();
  let savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(savedBoss.weakCardIds, [card.id]);
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-04').hp, 4);

  completeAnalogyReview(card.id, { rating:'fuzzy', advanceOnlyWhenDue:true }, today, repository);
  state = repository.load();
  savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.equal(savedBoss.scratchCounts[card.id], 1);
  assert.equal(savedBoss.status, 'active');
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-04').hp, 4);
});

test('lifetime Boss counters preserve attacks and forgotten counts after the 120-entry log rolls over', () => {
  const { repository, boss, card } = createBattleRepository();
  for (let index = 0; index < 125; index += 1) {
    completeAnalogyReview(card.id, { rating:'forgotten', advanceOnlyWhenDue:true }, today, repository);
  }
  const saved = repository.load().bossBattles.find((item) => item.id === boss.id);
  assert.equal(saved.attackLog.length, 120);
  assert.equal(saved.totalAttacks, 125);
  assert.equal(saved.forgottenCounts[card.id], 125);
});

test('Boss creation can select cards by skill and tag without a lecture group', () => {
  const { repository, card } = createBattleRepository();
  const data = repository.load();
  const battle = createBossBattle({
    name:'Skill and tag challenge', lectures:[], skillIds:card.skillIds, tags:card.tags, deadline:'2026-12-20',
  }, data, today, repository);
  assert.ok(battle.cardIds.includes(card.id));
  assert.equal(battle.lectures.length, 0);
});

test('a Boss cannot be defeated or rewarded while any shield remains', () => {
  const { repository, boss, card } = createBattleRepository({ includeDraft:true });

  completeAnalogyReview(card.id,{rating:'remembered'},new Date('2026-12-04T12:00:00.000Z'),repository);
  completeAnalogyReview(card.id,{rating:'remembered'},new Date('2026-12-05T12:00:00.000Z'),repository);

  const state = repository.load();
  const savedBoss = state.bossBattles.find((item)=>item.id===boss.id);
  const battleState = getBossState(savedBoss,state.analogies,'2026-12-05');
  assert.equal(savedBoss.status,'active');
  assert.equal(savedBoss.rewardXp,0);
  assert.equal(state.profile.bossBonusXp,0);
  assert.equal(battleState.status,'active');
  assert.equal(battleState.hp,2);
  assert.equal(battleState.maxHp,4);
  assert.equal(battleState.progress,50);
  assert.equal(battleState.shields.length,1);
});

test('an unresolved archived Boss card cannot be archived during battle or count as a victory', () => {
  const { repository, boss } = createBattleRepository();
  const cardId = boss.cardIds[0];
  assert.throws(() => archiveAnalogy(cardId, repository), /仍在可恢復的 Boss 名單內/);

  // A legacy or imported state can still contain an archived card in an active roster.
  repository.transact((state) => {
    state.analogies.find((card) => card.id === cardId).status = 'archived';
    state.bossBattles.find((item) => item.id === boss.id).hits = {};
  });
  const current = repository.load();
  const battleState = getBossState(current.bossBattles.find((item) => item.id === boss.id), current.analogies, '2026-12-04');
  assert.equal(battleState.status, 'active');
  assert.equal(battleState.unresolvedUnavailableCardCount, 1);
  assert.equal(settleBossBattles(today, repository).some((item) => item.status === 'defeated'), false);
  assert.equal(repository.load().profile.bossBonusXp, current.profile.bossBonusXp);
});

test('cards in a retreated Boss roster cannot be archived before the battle is resumed or abandoned', () => {
  const { repository, boss } = createBattleRepository();
  repository.transact((state) => { state.bossBattles.find((item) => item.id === boss.id).status = 'retreated'; });
  assert.throws(() => archiveAnalogy(boss.cardIds[0], repository), /仍在可恢復的 Boss 名單內/);
});

test('verifying a shield does not increase max armor or make progress go backwards', () => {
  const { repository, boss, card } = createBattleRepository({ includeDraft:true });
  completeAnalogyReview(card.id,{rating:'remembered'},today,repository);
  const before = repository.load();
  const beforeState = getBossState(before.bossBattles[0],before.analogies,'2026-12-04');
  const draftId = before.bossBattles[0].cardIds.find((id)=>id!==card.id);
  repository.transact((state)=>{ state.analogies.find((item)=>item.id===draftId).status='verified'; });
  const after = repository.load();
  const afterState = getBossState(after.bossBattles[0],after.analogies,'2026-12-04');
  assert.equal(beforeState.maxHp,4);
  assert.equal(afterState.maxHp,4);
  assert.equal(beforeState.progress,25);
  assert.equal(afterState.progress,25);
});

test('daily recommendation is capped at ready cards and flags cards that need more days than remain', () => {
  const { repository, boss } = createBattleRepository({ deadline:'2026-12-05' });
  repository.transact((state)=>{
    const original=state.analogies.find((item)=>item.id===boss.cardIds[0]);
    for(let index=1;index<10;index+=1) state.analogies.push({...original,id:`verified-${index}`,concept:`Verified ${index}`,hits:undefined});
    state.bossBattles[0].cardIds=state.analogies.filter((item)=>item.sourceLecture===boss.lectures[0]&&item.status==='verified').map((item)=>item.id);
  });
  const state=repository.load();
  const battleState=getBossState(state.bossBattles[0],state.analogies,'2026-12-05');
  assert.equal(battleState.status,'active');
  assert.equal(battleState.readyCards.length,10);
  assert.equal(battleState.dailyTarget,10);
  assert.equal(battleState.unfinishableCards.length,10);
  assert.equal(battleState.canAttack,true);
});

test('daily progress counts armor damage, not fuzzy or forgotten attacks', () => {
  const { repository, boss } = createBattleRepository({ deadline:'2026-12-06' });
  repository.transact((state)=>{
    const original=state.analogies.find((item)=>item.id===boss.cardIds[0]);
    for(let index=1;index<6;index+=1) state.analogies.push({...original,id:`damage-test-${index}`,concept:`Damage test ${index}`});
    const savedBoss=state.bossBattles.find((item)=>item.id===boss.id);
    savedBoss.cardIds=state.analogies.filter((item)=>item.sourceLecture===boss.lectures[0]&&item.status==='verified').map((item)=>item.id);
    savedBoss.attackLog=savedBoss.cardIds.slice(0,4).map((analogyId,index)=>({
      date:'2026-12-04',analogyId,rating:index===3?'fuzzy':'forgotten',damage:0,
    }));
  });

  let state=repository.load();
  let battleState=getBossState(state.bossBattles.find((item)=>item.id===boss.id),state.analogies,'2026-12-04');
  assert.equal(battleState.dailyTarget,4);
  assert.equal(battleState.damageToday,0);

  const hitCardId=state.bossBattles.find((item)=>item.id===boss.id).cardIds[4];
  completeAnalogyReview(hitCardId,{rating:'remembered'},today,repository);
  state=repository.load();
  battleState=getBossState(state.bossBattles.find((item)=>item.id===boss.id),state.analogies,'2026-12-04');
  assert.equal(battleState.dailyTarget,4);
  assert.equal(battleState.damageToday,1);
});

test('Boss remains active on exam date, then retreats the following day', () => {
  const { repository, boss, card } = createBattleRepository({ deadline:'2026-12-05' });
  assert.deepEqual(settleBossBattles(new Date('2026-12-05T02:00:00.000Z'),repository),[]);
  assert.equal(getBossState(repository.load().bossBattles[0],repository.load().analogies,'2026-12-05').status,'active');
  const settled = settleBossBattles(new Date('2026-12-06T02:00:00.000Z'), repository);
  const state = repository.load();
  const savedBoss = state.bossBattles.find((item) => item.id === boss.id);
  assert.deepEqual(settled, [{ id:boss.id, status:'retreated' }]);
  assert.equal(savedBoss.status, 'retreated');
  assert.equal(savedBoss.rewardXp, 0);
  assert.equal(state.profile.bossBonusXp, 0);
  assert.equal(getBossState(savedBoss,state.analogies,'2026-12-06').hp, 2);
  assert.equal(savedBoss.hits[card.id], undefined);
});

test('legacy false victories with shields are reopened and their boss XP is reversed', () => {
  const { repository, boss } = createBattleRepository({ includeDraft:true });
  repository.transact((state)=>{
    const saved=state.bossBattles.find((item)=>item.id===boss.id);
    saved.status='defeated';
    saved.defeatedAt='2026-12-04T12:00:00.000Z';
    saved.rewardXp=55;
    state.profile.bossBonusXp=55;
  });
  const settled=settleBossBattles(today,repository);
  const state=repository.load();
  const saved=state.bossBattles.find((item)=>item.id===boss.id);
  assert.deepEqual(settled,[{id:boss.id,status:'active',repaired:true}]);
  assert.equal(saved.status,'active');
  assert.equal(saved.rewardXp,0);
  assert.equal(state.profile.bossBonusXp,0);
});

test('legacy victory repair runs once and never revokes a valid Boss victory later', () => {
  const { repository, boss, card } = createBattleRepository();
  repository.transact((state)=>{
    const saved=state.bossBattles.find((item)=>item.id===boss.id);
    saved.status='defeated';
    saved.hits[card.id]=['2026-12-03','2026-12-04'];
    saved.defeatedAt='2026-12-04T12:00:00.000Z';
    saved.rewardXp=55;
    state.profile.bossBonusXp=55;
  });
  settleBossBattles(today,repository);
  assert.equal(repository.load().profile.bossBattleRepairVersion,1);
  repository.transact((state)=>{ state.analogies.find((item)=>item.id===card.id).status='draft'; });
  assert.deepEqual(settleBossBattles(new Date('2026-12-06T12:00:00.000Z'),repository),[]);
  const state=repository.load();
  const saved=state.bossBattles.find((item)=>item.id===boss.id);
  assert.equal(saved.status,'defeated');
  assert.equal(saved.rewardXp,55);
  assert.equal(state.profile.bossBonusXp,55);
  assert.equal(getBossState(saved,state.analogies,'2026-12-06').status,'defeated');
});

test('a retreated Boss can resume with a future date, or be abandoned without rewards', () => {
  const { repository, boss } = createBattleRepository({ deadline:'2026-12-05' });
  settleBossBattles(new Date('2026-12-06T12:00:00.000Z'),repository);
  assert.throws(()=>updateBossBattleDeadline(boss.id,'2026-12-06',new Date('2026-12-06T12:00:00.000Z'),repository),/今天之後/);
  const resumed=updateBossBattleDeadline(boss.id,'2026-12-10',new Date('2026-12-06T12:00:00.000Z'),repository);
  assert.equal(resumed.status,'active');
  assert.equal(resumed.deadline,'2026-12-10');
  const abandoned=abandonBossBattle(boss.id,new Date('2026-12-06T13:00:00.000Z'),repository);
  assert.equal(abandoned.status,'abandoned');
  assert.equal(abandoned.rewardXp,0);
  assert.equal(repository.load().profile.bossBonusXp,0);
  assert.equal(getBossState(abandoned,repository.load().analogies,'2026-12-06').status,'abandoned');
});

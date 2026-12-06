import { dateKey, dayDifference } from '../domain/date.js';
import { repository } from '../data/mockRepository.js';

export const MAX_ACTIVE_BOSS_BATTLES = 3;
const MAX_ATTACK_HISTORY = 120;

function activeCards(boss, analogies) {
  const ids = new Set(boss.cardIds || []);
  return (analogies || []).filter((card) => ids.has(card.id) && card.status !== 'archived');
}

function rememberedDates(boss, cardId) {
  return [...new Set((boss.hits?.[cardId] || []).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))].slice(0, 2);
}

export function getBossState(boss, analogies, today) {
  const cards = activeCards(boss, analogies);
  const verified = cards.filter((card) => card.status === 'verified');
  const shields = cards.filter((card) => card.status !== 'verified');
  const hp = verified.reduce((sum, card) => sum + Math.max(0, 2 - rememberedDates(boss, card.id).length), 0);
  const weakCards = verified.filter((card) => (boss.weakCardIds || []).includes(card.id));
  const daysLeft = Math.max(0, dayDifference(today, boss.deadline));
  const defeated = boss.status === 'defeated' || (verified.length > 0 && hp === 0);
  const status = defeated ? 'defeated'
    : boss.status === 'retreated' || (boss.status === 'active' && today >= boss.deadline) ? 'retreated'
      : boss.status;
  const readyCards = verified.filter((card) => rememberedDates(boss, card.id).length < 2 && !rememberedDates(boss, card.id).includes(today));
  return {
    cards,
    verified,
    readyCards,
    shields,
    weakCards,
    hp,
    maxHp: verified.length * 2,
    damagedArmor: verified.length * 2 - hp,
    daysLeft,
    dailyTarget: daysLeft > 0 ? Math.ceil(hp / daysLeft) : hp,
    status,
    canAttack: status === 'active' && readyCards.length > 0,
    progress: verified.length ? Math.round((verified.length * 2 - hp) / (verified.length * 2) * 100) : 0,
  };
}

export function createBossBattle({ name, lectures, deadline, cardIds: requestedCardIds = null }, data, now = new Date(), dataRepository = repository) {
  const today = dateKey(now, data.profile.timezone);
  const selectedLectures = [...new Set((lectures || []).map((value) => String(value).trim()).filter(Boolean))];
  if (!name?.trim()) throw new Error('請輸入 Boss 名稱。');
  if (name.trim().length > 120) throw new Error('Boss 名稱最多 120 個字。');
  if (selectedLectures.length > 20) throw new Error('每場 Boss 戰最多選擇 20 份講義。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline || '') || deadline <= today) throw new Error('考試日期請選擇今天之後的日期。');
  if (!selectedLectures.length && !requestedCardIds?.length) throw new Error('至少選擇一份講義。');
  const requested = requestedCardIds ? new Set(requestedCardIds) : null;
  const cardIds = [...new Set(data.analogies.filter((card) => (requested ? requested.has(card.id) : selectedLectures.includes(card.sourceLecture))
    && card.status !== 'archived').map((card) => card.id))];
  if (!cardIds.length) throw new Error('選取的講義目前沒有可用的類比卡。');
  if (cardIds.length > 500) throw new Error('每場 Boss 戰最多包含 500 張類比卡。');
  const { result } = dataRepository.transact((state) => {
    state.bossBattles ||= [];
    if (state.bossBattles.filter((item) => getBossState(item, state.analogies, today).status === 'active').length >= MAX_ACTIVE_BOSS_BATTLES) {
      throw new Error(`同時最多進行 ${MAX_ACTIVE_BOSS_BATTLES} 場 Boss 戰。`);
    }
    const battle = {
      id: `boss-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
      name: name.trim(), lectures: selectedLectures, cardIds, deadline,
      status: 'active', hits: {}, weakCardIds: [], scratchCounts: {}, attackLog: [],
      createdAt: now.toISOString(), updatedAt: now.toISOString(), defeatedAt: '', retreatedAt: '', rewardXp: 0,
    };
    state.bossBattles.push(battle);
    return battle;
  });
  return result;
}

export function recordBossBattleReviewInState(state, analogyId, rating, now = new Date()) {
  const today = dateKey(now, state.profile.timezone);
  const outcomes = [];
  state.bossBattles ||= [];
  for (const boss of state.bossBattles) {
    if (boss.status !== 'active' || !(boss.cardIds || []).includes(analogyId)) continue;
    const battleState = getBossState(boss, state.analogies, today);
    if (battleState.status === 'retreated') {
      boss.status = 'retreated';
      boss.retreatedAt ||= now.toISOString();
      boss.updatedAt = now.toISOString();
      outcomes.push({ bossId: boss.id, status: 'retreated', damage: 0, rewardXp: 0 });
      continue;
    }
    const card = state.analogies.find((item) => item.id === analogyId && item.status === 'verified');
    if (!card) continue;
    boss.hits ||= {};
    boss.weakCardIds ||= [];
    boss.scratchCounts ||= {};
    boss.attackLog ||= [];
    let damage = 0;
    if (rating === 'remembered') {
      const dates = rememberedDates(boss, analogyId);
      if (!dates.includes(today) && dates.length < 2) {
        dates.push(today);
        boss.hits[analogyId] = dates;
        damage = 1;
      }
      boss.weakCardIds = boss.weakCardIds.filter((id) => id !== analogyId);
    } else if (rating === 'forgotten') {
      if (!boss.weakCardIds.includes(analogyId)) boss.weakCardIds.push(analogyId);
    } else {
      boss.scratchCounts[analogyId] = Math.min(9999,(Number(boss.scratchCounts[analogyId]) || 0) + 1);
    }
    boss.attackLog.push({ date: today, analogyId, rating, damage, createdAt: now.toISOString() });
    boss.attackLog = boss.attackLog.slice(-MAX_ATTACK_HISTORY);
    boss.updatedAt = now.toISOString();
    let after = getBossState(boss, state.analogies, today);
    let rewardXp = 0;
    if (after.status === 'defeated' && boss.status !== 'defeated') {
      boss.status = 'defeated';
      boss.defeatedAt = now.toISOString();
      boss.rewardXp = 50 + after.verified.length * 5;
      state.profile.bossBonusXp = (Number(state.profile.bossBonusXp) || 0) + boss.rewardXp;
      rewardXp = boss.rewardXp;
      after = getBossState(boss, state.analogies, today);
    }
    outcomes.push({ bossId: boss.id, status: after.status, damage, rewardXp });
  }
  return outcomes;
}

export function settleBossBattles(now = new Date(), dataRepository = repository) {
  const data = dataRepository.load();
  const today = dateKey(now, data.profile.timezone);
  const hasSettlements = (data.bossBattles || []).some((boss) => boss.status === 'active'
    && ['retreated','defeated'].includes(getBossState(boss, data.analogies, today).status));
  if (!hasSettlements) return [];
  return dataRepository.transact((state) => {
    const settled = [];
    for (const boss of state.bossBattles || []) {
      if (boss.status !== 'active') continue;
      const status = getBossState(boss, state.analogies, today).status;
      if (status === 'defeated') {
        boss.status = 'defeated';
        boss.defeatedAt ||= now.toISOString();
        if (!(Number(boss.rewardXp) > 0)) {
          boss.rewardXp = 50 + getBossState(boss, state.analogies, today).verified.length * 5;
          state.profile.bossBonusXp = (Number(state.profile.bossBonusXp) || 0) + boss.rewardXp;
        }
      } else if (status === 'retreated') {
        boss.status = 'retreated';
        boss.retreatedAt ||= now.toISOString();
      } else continue;
      boss.updatedAt = now.toISOString();
      settled.push({ id:boss.id, status:boss.status });
    }
    return settled;
  }).result;
}

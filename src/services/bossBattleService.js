import { dateKey, dayDifference } from '../domain/date.js';
import { repository } from '../data/mockRepository.js';

export const MAX_ACTIVE_BOSS_BATTLES = 3;
export const BOSS_CARD_HP = 2;
export const BOSS_CARD_REQUIRED_REVIEW_DAYS = 2;
export const BOSS_DEFEAT_BASE_XP = 50;
export const BOSS_XP_PER_VERIFIED_CARD = 5;
export const BOSS_XP_EXAMPLE_VERIFIED_CARD_COUNT = 6;
const MAX_ATTACK_HISTORY = 120;

export function calculateBossBattleRewardXp(verifiedCardCount, {
  baseXp = BOSS_DEFEAT_BASE_XP,
  xpPerVerifiedCard = BOSS_XP_PER_VERIFIED_CARD,
} = {}) {
  return Number(baseXp) + Math.max(0, Number(verifiedCardCount) || 0) * Number(xpPerVerifiedCard);
}

export function summarizeBossAttackResults(reviewResults = []) {
  const uniqueNames = (items) => [...new Set(items.map((item) => item.concept).filter(Boolean))];
  return {
    fullyBrokenCards: uniqueNames(reviewResults.filter((item) => Number(item.afterHits) >= BOSS_CARD_REQUIRED_REVIEW_DAYS)),
    weakenedCards: uniqueNames(reviewResults.filter((item) => Number(item.damage) > 0 && Number(item.afterHits) < BOSS_CARD_REQUIRED_REVIEW_DAYS)),
    needsReinforcement: uniqueNames(reviewResults.filter((item) => ['forgotten', 'fuzzy'].includes(item.rating))),
  };
}

function activeCards(boss, analogies) {
  const ids = new Set(boss.cardIds || []);
  return (analogies || []).filter((card) => ids.has(card.id) && card.status !== 'archived');
}

function rememberedDates(boss, cardId) {
  return [...new Set((boss.hits?.[cardId] || []).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))].slice(0, BOSS_CARD_REQUIRED_REVIEW_DAYS);
}

function isValidDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getBossState(boss, analogies, today) {
  const cards = activeCards(boss, analogies);
  const cardIds = new Set(boss.cardIds || []);
  const allRosterCards = (analogies || []).filter((card) => cardIds.has(card.id));
  const existingCardIds = new Set(allRosterCards.map((card) => card.id));
  const unresolvedArchivedCards = allRosterCards.filter((card) => card.status === 'archived'
    && rememberedDates(boss, card.id).length < BOSS_CARD_REQUIRED_REVIEW_DAYS);
  const unresolvedMissingCardIds = [...cardIds].filter((id) => !existingCardIds.has(id)
    && rememberedDates(boss, id).length < BOSS_CARD_REQUIRED_REVIEW_DAYS);
  const unresolvedUnavailableCardCount = unresolvedArchivedCards.length + unresolvedMissingCardIds.length;
  const verified = cards.filter((card) => card.status === 'verified');
  const shields = cards.filter((card) => card.status !== 'verified');
  const armorLeft = (card) => card.status === 'verified' ? Math.max(0, BOSS_CARD_HP - rememberedDates(boss, card.id).length) : BOSS_CARD_HP;
  const hp = cards.reduce((sum, card) => sum + armorLeft(card), 0);
  const maxHp = cards.length * BOSS_CARD_HP;
  const weakCards = verified.filter((card) => (boss.weakCardIds || []).includes(card.id));
  const daysLeft = Math.max(0, dayDifference(today, boss.deadline));
  const hasDefeated = boss.status === 'defeated' || (!unresolvedUnavailableCardCount && shields.length === 0 && hp === 0 && cards.length > 0);
  const status = hasDefeated ? 'defeated'
    : boss.status === 'abandoned' ? 'abandoned'
      : boss.status === 'retreated' || (boss.status === 'active' && today > boss.deadline) ? 'retreated'
        : 'active';
  const readyCards = status === 'active'
    ? verified.filter((card) => rememberedDates(boss, card.id).length < BOSS_CARD_REQUIRED_REVIEW_DAYS && !rememberedDates(boss, card.id).includes(today))
    : [];
  const availableAttackDays = status === 'active' ? Math.max(1, dayDifference(today, boss.deadline) + 1) : 0;
  const eligibleAtStartOfDay = status === 'active'
    ? verified.filter((card) => rememberedDates(boss, card.id).filter((date) => date !== today).length < BOSS_CARD_REQUIRED_REVIEW_DAYS)
    : [];
  const damageToday = verified.filter((card) => rememberedDates(boss, card.id).includes(today)).length;
  const hpAtStartOfDay = Math.min(maxHp, hp + damageToday);
  const unfinishableCards = status === 'active'
    ? verified.filter((card) => BOSS_CARD_REQUIRED_REVIEW_DAYS - rememberedDates(boss, card.id).length > availableAttackDays)
    : [];
  const unfinishableShields = status === 'active' && availableAttackDays < BOSS_CARD_REQUIRED_REVIEW_DAYS ? shields : [];
  const shieldsDueToday = status === 'active' && availableAttackDays === BOSS_CARD_REQUIRED_REVIEW_DAYS ? shields : [];
  const dailyTarget = eligibleAtStartOfDay.length && availableAttackDays
    ? Math.min(eligibleAtStartOfDay.length, Math.ceil(hpAtStartOfDay / availableAttackDays))
    : 0;
  return {
    cards,
    verified,
    readyCards,
    shields,
    weakCards,
    unfinishableCards,
    unfinishableShields,
    shieldsDueToday,
    unresolvedArchivedCards,
    unresolvedMissingCardIds,
    unresolvedUnavailableCardCount,
    damageToday,
    hp,
    maxHp,
    damagedArmor: maxHp - hp,
    daysLeft,
    dailyTarget,
    status,
    canAttack: status === 'active' && readyCards.length > 0,
    progress: maxHp ? Math.round((maxHp - hp) / maxHp * 100) : 0,
  };
}

export function createBossBattle({ name, lectures, skillIds: requestedSkillIds = [], tags: requestedTags = [], deadline, cardIds: requestedCardIds = null }, data, now = new Date(), dataRepository = repository, language = 'zh-TW') {
  const today = dateKey(now, data.profile.timezone);
  const selectedLectures = [...new Set((lectures || []).map((value) => String(value).trim()).filter(Boolean))];
  const selectedSkills = new Set((requestedSkillIds || []).map(String).filter(Boolean));
  const selectedTags = new Set((requestedTags || []).map((value) => String(value).trim()).filter(Boolean));
  if (!name?.trim()) throw new Error('請輸入 Boss 名稱。');
  if (name.trim().length > 120) throw new Error('Boss 名稱最多 120 個字。');
  if (selectedLectures.length > 20) throw new Error('每場 Boss 戰最多選擇 20 份講義。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline || '') || deadline <= today) throw new Error('考試日期請選擇今天之後的日期。');
  if (!selectedLectures.length && !requestedCardIds?.length && !selectedSkills.size && !selectedTags.size) throw new Error('請選擇講義、技能或標籤來挑選卡片。');
  const requested = requestedCardIds ? new Set(requestedCardIds) : null;
  const cardIds = [...new Set(data.analogies.filter((card) => (requested?.has(card.id)
    || selectedLectures.includes(card.sourceLecture)
    || (card.skillIds || []).some((id) => selectedSkills.has(id))
    || (card.tags || []).some((tag) => selectedTags.has(tag)))
    && card.status !== 'archived').map((card) => card.id))];
  if (!cardIds.length) {
    const conditions = [];
    if (selectedLectures.length) conditions.push(language === 'en'
      ? `lecture${selectedLectures.length === 1 ? '' : 's'} ${selectedLectures.map((name) => `“${name}”`).join(', ')}`
      : `講義${selectedLectures.length === 1 ? `「${selectedLectures[0]}」` : `「${selectedLectures.join('」、「')}」`}`);
    if (selectedSkills.size) {
      const names = [...selectedSkills].map((id) => data.skills.find((skill) => skill.id === id)?.name || id);
      conditions.push(language === 'en' ? `skills ${names.map((name) => `“${name}”`).join(', ')}` : `技能${names.length === 1 ? `「${names[0]}」` : `「${names.join('」、「')}」`}`);
    }
    if (selectedTags.size) {
      const names=[...selectedTags];
      conditions.push(language === 'en'
        ? `tags ${names.map((name) => `“${name}”`).join(', ')}`
        : `標籤${names.length === 1 ? `「${names[0]}」` : `「${names.join('」、「')}」`}`);
    }
    const source = conditions.length > 1
      ? language === 'en' ? 'lectures, skills, or tags' : '講義、技能或標籤'
      : conditions[0] || (language === 'en' ? 'selected items' : '選取項目');
    throw new Error(language === 'en'
      ? `No available analogy cards match the selected ${source}.`
      : `選取的${source}目前沒有可用的類比卡。`);
  }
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
      totalAttacks: 0, forgottenCounts: {},
      createdAt: now.toISOString(), updatedAt: now.toISOString(), defeatedAt: '', retreatedAt: '', abandonedAt: '', rewardXp: 0,
    };
    state.bossBattles.push(battle);
    return battle;
  });
  return result;
}

export function updateBossBattleDeadline(id, deadline, now = new Date(), dataRepository = repository) {
  const data = dataRepository.load();
  const today = dateKey(now, data.profile.timezone);
  if (!isValidDateKey(deadline) || deadline <= today) {
    throw new Error('考試日期請選擇今天之後的有效日期。');
  }
  const { result } = dataRepository.transact((state) => {
    const boss = (state.bossBattles || []).find((item) => item.id === id);
    if (!boss || !['active', 'retreated'].includes(boss.status)) throw new Error('只有進行中或已撤退的 Boss 可以修改考試日期。');
    boss.deadline = deadline;
    boss.status = 'active';
    boss.retreatedAt = '';
    boss.updatedAt = now.toISOString();
    return boss;
  });
  return result;
}

export function abandonBossBattle(id, now = new Date(), dataRepository = repository) {
  const { result } = dataRepository.transact((state) => {
    const boss = (state.bossBattles || []).find((item) => item.id === id);
    if (!boss || !['active', 'retreated'].includes(boss.status)) throw new Error('這場 Boss 戰目前不能放棄。');
    boss.status = 'abandoned';
    boss.abandonedAt = now.toISOString();
    boss.retreatedAt = '';
    boss.defeatedAt = '';
    boss.rewardXp = 0;
    boss.updatedAt = now.toISOString();
    return boss;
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
      outcomes.push({ bossId: boss.id, bossName:boss.name, status: 'retreated', damage: 0, rewardXp: 0 });
      continue;
    }
    const card = state.analogies.find((item) => item.id === analogyId && item.status === 'verified');
    if (!card) continue;
    boss.hits ||= {};
    boss.weakCardIds ||= [];
    boss.scratchCounts ||= {};
    boss.attackLog ||= [];
    // Keep lifetime counters separate from the bounded activity preview. For
    // older battles, recover the best available count from retained attacks
    // and remembered hit dates before adding this attack.
    boss.forgottenCounts ||= {};
    if (!Number.isFinite(Number(boss.totalAttacks))) {
      const rememberedCount = Object.values(boss.hits).reduce((sum, dates) => sum + new Set(dates || []).size, 0);
      const nonDamageAttempts = boss.attackLog.filter((entry) => entry.rating !== 'remembered' || !entry.damage).length;
      boss.totalAttacks = Math.max(boss.attackLog.length, rememberedCount + nonDamageAttempts);
    }
    if (!Object.keys(boss.forgottenCounts).length) {
      for (const entry of boss.attackLog) {
        if (entry.rating === 'forgotten') boss.forgottenCounts[entry.analogyId] = (Number(boss.forgottenCounts[entry.analogyId]) || 0) + 1;
      }
    }
    let damage = 0;
    if (rating === 'remembered') {
      const dates = rememberedDates(boss, analogyId);
      if (!dates.includes(today) && dates.length < BOSS_CARD_REQUIRED_REVIEW_DAYS) {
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
    boss.totalAttacks = Math.min(1000000, Math.max(0, Number(boss.totalAttacks) || 0) + 1);
    if (rating === 'forgotten') boss.forgottenCounts[analogyId] = Math.min(1000000, (Number(boss.forgottenCounts[analogyId]) || 0) + 1);
    boss.updatedAt = now.toISOString();
    let after = getBossState(boss, state.analogies, today);
    let rewardXp = 0;
    if (after.status === 'defeated' && boss.status !== 'defeated') {
      boss.status = 'defeated';
      boss.defeatedAt = now.toISOString();
      boss.rewardXp = calculateBossBattleRewardXp(after.verified.length);
      state.profile.bossBonusXp = (Number(state.profile.bossBonusXp) || 0) + boss.rewardXp;
      rewardXp = boss.rewardXp;
      after = getBossState(boss, state.analogies, today);
    }
    const cardBroken = rememberedDates(boss, analogyId).length >= BOSS_CARD_REQUIRED_REVIEW_DAYS;
    outcomes.push({ bossId: boss.id, bossName:boss.name, status: after.status, damage, rewardXp, hp:after.hp, maxHp:after.maxHp, cardBroken });
  }
  return outcomes;
}

export function settleBossBattles(now = new Date(), dataRepository = repository) {
  const data = dataRepository.load();
  const today = dateKey(now, data.profile.timezone);
  const needsLegacyVictoryMigration = (Number(data.profile.bossBattleRepairVersion) || 0) < 1;
  const hasSettlements = needsLegacyVictoryMigration || (data.bossBattles || []).some((boss) => {
    const state = getBossState(boss, data.analogies, today);
    return boss.status === 'active' && ['retreated','defeated'].includes(state.status);
  });
  if (!hasSettlements) return [];
  return dataRepository.transact((state) => {
    const settled = [];
    if ((Number(state.profile.bossBattleRepairVersion) || 0) < 1) {
      for (const boss of state.bossBattles || []) {
        if (boss.status !== 'defeated') continue;
        const battleState = getBossState(boss, state.analogies, today);
        if (!battleState.shields.length && battleState.hp === 0) continue;
        state.profile.bossBonusXp = Math.max(0, (Number(state.profile.bossBonusXp) || 0) - (Number(boss.rewardXp) || 0));
        boss.status = today > boss.deadline ? 'retreated' : 'active';
        boss.defeatedAt = '';
        boss.rewardXp = 0;
        boss.retreatedAt = boss.status === 'retreated' ? now.toISOString() : '';
        boss.updatedAt = now.toISOString();
        settled.push({ id:boss.id, status:boss.status, repaired:true });
      }
      state.profile.bossBattleRepairVersion = 1;
    }
    for (const boss of state.bossBattles || []) {
      const battleState = getBossState(boss, state.analogies, today);
      if (boss.status !== 'active') continue;
      const status = battleState.status;
      if (status === 'defeated') {
        boss.status = 'defeated';
        boss.defeatedAt ||= now.toISOString();
        if (!(Number(boss.rewardXp) > 0)) {
          boss.rewardXp = calculateBossBattleRewardXp(getBossState(boss, state.analogies, today).verified.length);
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

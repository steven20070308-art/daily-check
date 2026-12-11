const SEEDED_ATTRIBUTE_IDS = new Set(['attr-programming', 'attr-analysis', 'attr-communication', 'attr-fitness']);
const SEEDED_SKILL_XP = new Map([
  ['skill-js', 360], ['skill-data-structures', 220], ['skill-system-analysis', 280],
  ['skill-speaking', 120], ['skill-strength', 80],
]);
const SEEDED_ANALOGY_IDS = new Set([
  'analogy-queue', 'analogy-http', 'analogy-firestore',
  'analogy-demo-array', 'analogy-demo-stack', 'analogy-demo-tree', 'analogy-demo-hash', 'analogy-demo-graph',
]);
const SEEDED_QUEST_IDS = new Set(['quest-login-model', 'quest-queue-card', 'quest-speaking-weekly', 'quest-js-example', 'quest-strength']);
const DEMO_BOSS_ID = 'boss-demo-data-structures';

export function hasCustomDemoContent(state) {
  const seeded = {
    attributes:SEEDED_ATTRIBUTE_IDS,
    skills:new Set(SEEDED_SKILL_XP.keys()),
    analogies:SEEDED_ANALOGY_IDS,
    quests:SEEDED_QUEST_IDS,
  };
  if (Object.entries(seeded).some(([key,ids]) => (state?.[key] || []).some((item) => !ids.has(item.id)))) return true;
  if ((state?.activityLogs || []).some((item) => !String(item.id || '').startsWith('seed-log-'))) return true;
  if ((state?.bossBattles || []).some((item) => item.id !== DEMO_BOSS_ID)) return true;
  if ((state?.quizSets || []).some((item) => !String(item.id || '').startsWith('seed-'))) return true;
  const showcaseBoss = (state?.bossBattles || []).find((item) => item.id === DEMO_BOSS_ID);
  if (showcaseBoss && (showcaseBoss.status !== 'active' || Number(showcaseBoss.totalAttacks) > 5 || (showcaseBoss.attackLog || []).length > 1
    || Object.values(showcaseBoss.hits || {}).reduce((sum, dates) => sum + new Set(dates || []).size, 0) > 4)) return true;
  return Object.keys(state?.dailyProgress || {}).length > 0;
}

function importedId(prefix, id) { return `${prefix}-from-demo-${id}`; }

export function buildPersonalDemoTransfer(demoState, accountState) {
  const transfer = structuredClone(accountState);
  const attributes = (demoState.attributes || []).filter((item) => !SEEDED_ATTRIBUTE_IDS.has(item.id));
  const skills = (demoState.skills || []).filter((item) => !SEEDED_SKILL_XP.has(item.id));
  const analogies = (demoState.analogies || []).filter((item) => !SEEDED_ANALOGY_IDS.has(item.id));
  const quests = (demoState.quests || []).filter((item) => !SEEDED_QUEST_IDS.has(item.id));
  const activityLogs = (demoState.activityLogs || []).filter((item) => !String(item.id || '').startsWith('seed-log-'));

  const skillMap = new Map(skills.map((skill) => [skill.id, skill.id]));
  const requiredSkillIds = new Set([
    ...skills.flatMap((skill) => skill.prerequisiteSkillId ? [skill.prerequisiteSkillId] : []),
    ...analogies.flatMap((card) => card.skillIds || []),
    ...quests.map((quest) => quest.skillId).filter(Boolean),
    ...activityLogs.map((log) => log.skillId).filter(Boolean),
  ]);
  const demoSkillsById = new Map((demoState.skills || []).map((skill) => [skill.id, skill]));
  const pendingSkillIds = [...requiredSkillIds];
  while (pendingSkillIds.length) {
    const id = pendingSkillIds.pop();
    if (skillMap.has(id)) continue;
    const source = demoSkillsById.get(id);
    if (!source) continue;
    if (source.prerequisiteSkillId) pendingSkillIds.push(source.prerequisiteSkillId);
    skillMap.set(id, SEEDED_SKILL_XP.has(id) ? importedId('skill', id) : id);
    if (!SEEDED_SKILL_XP.has(id)) skills.push(structuredClone(source));
  }

  const selectedSkills = [...skillMap.keys()].map((id) => demoSkillsById.get(id)).filter(Boolean);
  const seededAttributeIds = new Set(selectedSkills.map((skill) => skill.attributeId).filter((id) => SEEDED_ATTRIBUTE_IDS.has(id)));
  const attributeMap = new Map(attributes.map((attribute) => [attribute.id, attribute.id]));
  const demoAttributesById = new Map((demoState.attributes || []).map((attribute) => [attribute.id, attribute]));
  for (const id of seededAttributeIds) attributeMap.set(id, importedId('attribute', id));
  for (const skill of selectedSkills) {
    if (!SEEDED_ATTRIBUTE_IDS.has(skill.attributeId) || attributeMap.has(skill.attributeId)) continue;
    attributeMap.set(skill.attributeId, skill.attributeId);
    const dependency = demoAttributesById.get(skill.attributeId);
    if (dependency) attributes.push(structuredClone(dependency));
  }
  for (const id of seededAttributeIds) {
    const dependency = demoAttributesById.get(id);
    if (dependency) attributes.push({ ...structuredClone(dependency), id:attributeMap.get(id), description:'' });
  }

  const copiedSkills = [...skillMap.entries()].map(([sourceId, targetId]) => {
    const source = demoSkillsById.get(sourceId);
    if (!source) return null;
    const isSeedDependency = SEEDED_SKILL_XP.has(sourceId);
    const skill = structuredClone(source);
    skill.id = targetId;
    skill.attributeId = attributeMap.get(source.attributeId) || source.attributeId;
    skill.prerequisiteSkillId = skillMap.get(source.prerequisiteSkillId) || '';
    if (isSeedDependency) {
      skill.totalXp = Math.max(0, (Number(source.totalXp) || 0) - SEEDED_SKILL_XP.get(sourceId));
      skill.lastActiveAt = '';
      skill.activityScore = 0;
      skill.activityStatus = 'unstarted';
      delete skill.unlockedAt;
    }
    return skill;
  }).filter(Boolean);

  const analogyIds = new Set(analogies.map((card) => card.id));
  const questIds = new Set(quests.map((quest) => quest.id));
  transfer.attributes = [...new Map(attributes.map((item) => [item.id,item])).values()];
  transfer.skills = copiedSkills;
  transfer.analogies = analogies.map((card) => ({
    ...card,
    skillIds:(card.skillIds || []).map((id) => skillMap.get(id)).filter(Boolean),
  }));
  transfer.quests = quests.filter((quest) => skillMap.has(quest.skillId)).map((quest) => ({
    ...quest,
    skillId:skillMap.get(quest.skillId),
    analogyId:analogyIds.has(quest.analogyId) ? quest.analogyId : '',
  }));
  transfer.activityLogs = activityLogs.filter((log) => skillMap.has(log.skillId)).map((log) => {
    const copy = { ...log, skillId:skillMap.get(log.skillId) };
    copy.questId = questIds.has(log.questId) ? log.questId : '';
    copy.analogyId = analogyIds.has(log.analogyId) ? log.analogyId : '';
    delete copy.undoSnapshot;
    delete copy.levelAfter;
    return copy;
  });
  transfer.bossBattles = [];
  transfer.quizSets = [
    ...(accountState.quizSets || []),
    ...(demoState.quizSets || []).filter((item) => !String(item.id || '').startsWith('seed-')).map((item) => ({
      ...structuredClone(item),
      id:importedId('quiz', item.id),
      sourceFileId:'',
      sourceCardIds:(item.sourceCardIds || []).filter((id) => analogyIds.has(id)),
    })),
  ];
  transfer.dailyProgress = {};
  transfer.syncTombstones = accountState.syncTombstones || [];
  transfer.userSeedCleanupVersion = 2;
  transfer.profile = { ...accountState.profile };
  transfer.profile.quizBonusXp = Math.max(0,Number(accountState.profile?.quizBonusXp)||0)
    + transfer.quizSets.filter((item)=>!(accountState.quizSets||[]).some((current)=>current.id===item.id))
      .flatMap((item)=>item.attempts||[]).reduce((sum,attempt)=>sum+Math.max(0,Number(attempt.xpGained)||0),0);
  delete transfer.profile.demoBossShowcaseVersion;
  delete transfer.profile.demoTransferCleanupVersion;
  return transfer;
}

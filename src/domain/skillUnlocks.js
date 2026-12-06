import { getLevel } from './xpEngine.js';

export function isSkillUnlocked(skill, data, visited = new Set()) {
  if (!skill) return false;
  if (skill.unlockedAt || Number(skill.totalXp) > 0) return true;
  if (!skill.prerequisiteSkillId) return true;
  if (visited.has(skill.id)) return false;

  const prerequisite = (data.skills || []).find((item) => item.id === skill.prerequisiteSkillId);
  if (!prerequisite) return false;
  const nextVisited = new Set(visited);
  nextVisited.add(skill.id);
  if (!isSkillUnlocked(prerequisite, data, nextVisited)) return false;

  const requiredLevel = Math.max(2, Number(skill.unlockRequiredLevel) || 2);
  return getLevel(prerequisite.totalXp, data.profile?.xpRules?.levelStepXp) >= requiredLevel;
}

export function getAvailableSkills(data) {
  return (data.skills || []).filter((skill) => !skill.archived && isSkillUnlocked(skill, data));
}

export function getSkillUnlockRequirement(skill, data) {
  if (!skill?.prerequisiteSkillId) return null;
  const prerequisite = (data.skills || []).find((item) => item.id === skill.prerequisiteSkillId);
  const levelStepXp = data.profile?.xpRules?.levelStepXp;
  return {
    skill: prerequisite,
    currentLevel: prerequisite ? getLevel(prerequisite.totalXp, levelStepXp) : 0,
    requiredLevel: Math.max(2, Number(skill.unlockRequiredLevel) || 2),
    unlocked: isSkillUnlocked(skill, data),
  };
}

export function persistSkillUnlocks(data, previousData, now = new Date()) {
  const previousSkills = new Map((previousData?.skills || []).map((skill) => [skill.id, skill]));
  const unlockedAt = now.toISOString();
  for (const skill of data.skills || []) {
    if (!skill.prerequisiteSkillId) continue;
    if (skill.unlockedAt) continue;
    const previousSkill = previousSkills.get(skill.id);
    const conditionsUnchanged = previousSkill
      && previousSkill.prerequisiteSkillId === skill.prerequisiteSkillId
      && (Number(previousSkill.unlockRequiredLevel) || 2) === (Number(skill.unlockRequiredLevel) || 2);
    if (conditionsUnchanged && isSkillUnlocked(previousSkill, previousData)) skill.unlockedAt = previousSkill.unlockedAt || unlockedAt;
    else if (isSkillUnlocked(skill, data)) skill.unlockedAt = unlockedAt;
  }
  return data;
}

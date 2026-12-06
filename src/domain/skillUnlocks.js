import { getLevel } from './xpEngine.js';

export function isSkillUnlocked(skill, data, visited = new Set()) {
  if (!skill) return false;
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
  return {
    skill: prerequisite,
    requiredLevel: Math.max(2, Number(skill.unlockRequiredLevel) || 2),
    unlocked: isSkillUnlocked(skill, data),
  };
}

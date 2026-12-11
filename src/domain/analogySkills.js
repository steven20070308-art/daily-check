export function getAnalogyVerificationSkills(availableSkills = [], analogy = null) {
  const skills = availableSkills.filter((skill) => skill && !skill.archived);
  const linkedIds = new Set(Array.isArray(analogy?.skillIds) ? analogy.skillIds : []);
  const linkedSkills = skills.filter((skill) => linkedIds.has(skill.id));
  return linkedSkills.length ? linkedSkills : skills;
}

const titleMilestones = [
  { title: '冒險新星', icon: 'spark' },
  { title: '知識探索者', icon: 'book' },
  { title: '技能鍛造師', icon: 'skills' },
  { title: '類比大師', icon: 'analogy' },
  { title: '成長勇者', icon: 'trophy' },
  { title: '知識守護者', icon: 'book' },
  { title: '傳奇學者', icon: 'spark' },
  { title: '智慧導師', icon: 'skills' },
  { title: '巔峰賢者', icon: 'trophy' },
  { title: '永恆傳說', icon: 'trophy' },
];

function romanNumeral(value) {
  const numerals = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let remaining = value;
  let result = '';
  for (const [number, numeral] of numerals) {
    while (remaining >= number) {
      result += numeral;
      remaining -= number;
    }
  }
  return result;
}

export function getPlayerAchievement(level) {
  const milestone = Math.floor(Math.max(0, Number(level) || 0) / 5) * 5;
  if (milestone < 5) return null;
  const milestoneIndex = milestone / 5 - 1;
  const cycle = Math.floor(milestoneIndex / titleMilestones.length);
  const achievement = titleMilestones[milestoneIndex % titleMilestones.length];
  return {
    id: `player-level-${milestone}`,
    level: milestone,
    title: cycle ? `${achievement.title} ${romanNumeral(cycle + 1)}` : achievement.title,
    icon: achievement.icon,
  };
}

export function getNextPlayerAchievement(level) {
  const nextMilestone = Math.floor(Math.max(0, Number(level) || 0) / 5) * 5 + 5;
  return getPlayerAchievement(nextMilestone);
}

export function getUnlockedAchievements(level) {
  const currentMilestone = Math.floor(Math.max(0, Number(level) || 0) / 5) * 5;
  return Array.from({ length: currentMilestone / 5 }, (_, index) => getPlayerAchievement((index + 1) * 5));
}

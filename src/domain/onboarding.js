export function canRestartOnboarding(isGoogleUser) {
  return Boolean(isGoogleUser);
}

export function getTodaySetupState(data) {
  const skills = data.skills || [];
  if (skills.some((skill) => !skill.archived)) return 'normal';

  const hasUnarchivedAnalogy = (data.analogies || []).some((card) => card.status !== 'archived');
  const hasActiveBoss = (data.bossBattles || []).some((boss) => boss.status === 'active');
  const hasLectureQuiz = (data.quizSets || []).length > 0;
  const hasPractice = (data.activityLogs || []).length > 0;
  return hasUnarchivedAnalogy || hasActiveBoss || hasLectureQuiz || hasPractice ? 'no-skills' : 'empty';
}

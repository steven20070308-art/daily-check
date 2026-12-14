export function saveDirectionQuestionnaire(answers, { updateProfile, closeDialog, notify, language = 'zh-TW' } = {}) {
  updateProfile?.({ learnerProfile:answers });
  closeDialog?.();
  notify?.(language === 'en'
    ? 'Your answers are saved. You can edit or delete them later in Settings.'
    : '已保存你的回答，之後可在設定頁修改或刪除。');
}

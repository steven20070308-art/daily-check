export function reviewAnswerForGrading(modal, submittedAnswer = '') {
  return modal?.revealed
    ? String(modal.answer || '').trim()
    : String(submittedAnswer || '').trim();
}

export function normalizeConceptName(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

export function findExistingConceptCard(concept, analogies = []) {
  const normalized = normalizeConceptName(concept);
  if (!normalized) return null;
  return analogies.find((item) => item.status !== 'archived' && normalizeConceptName(item.concept) === normalized) || null;
}

const STORAGE_PREFIX = 'analogy-rpg.ai-usage.v1.';
const memoryUsage = new Map();

export function clearAiUsage(storage, namespace) {
  const key = `${STORAGE_PREFIX}${encodeURIComponent(namespace || 'demo')}`;
  memoryUsage.delete(key);
  try { storage?.removeItem(key); } catch { /* usage data contains no learning content */ }
}

export function consumeAiUsage(storage, namespace, date, dailyLimit) {
  const key = `${STORAGE_PREFIX}${encodeURIComponent(namespace || 'demo')}`;
  const limit = Math.max(0, Math.floor(Number(dailyLimit) || 0));
  let usage;
  try { usage = JSON.parse(storage?.getItem(key) || 'null'); } catch { usage = null; }
  if (!usage || usage.date !== date || !Number.isFinite(Number(usage.count))) usage = memoryUsage.get(key)?.date === date ? memoryUsage.get(key) : { date, count: 0 };
  const count = Math.max(0, Number(usage.count) || 0);
  if (count >= limit) {
    memoryUsage.set(key, { date, count });
    return { allowed: false, count, limit };
  }
  const next = { date, count: count + 1 };
  memoryUsage.set(key, next);
  try { storage?.setItem(key, JSON.stringify(next)); } catch { /* keep this tab's in-memory limit active */ }
  return { allowed: true, count: next.count, limit };
}

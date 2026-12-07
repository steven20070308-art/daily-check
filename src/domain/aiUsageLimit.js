const STORAGE_PREFIX = 'analogy-rpg.ai-usage.v1.';
const memoryUsage = new Map();

function usageKey(namespace) {
  return `${STORAGE_PREFIX}${encodeURIComponent(namespace || 'demo')}`;
}

function readUsage(storage, key, date) {
  let usage;
  try { usage = JSON.parse(storage?.getItem(key) || 'null'); } catch { usage = null; }
  if (!usage || usage.date !== date || !Number.isFinite(Number(usage.count))) {
    usage = memoryUsage.get(key)?.date === date ? memoryUsage.get(key) : { date, count: 0, reservations: [] };
  }
  return {
    date,
    count: Math.max(0, Number(usage.count) || 0),
    reservations: Array.isArray(usage.reservations) ? usage.reservations : [],
  };
}

function saveUsage(storage, key, usage) {
  memoryUsage.set(key, usage);
  try { storage?.setItem(key, JSON.stringify(usage)); } catch { /* keep this tab's in-memory limit active */ }
}

export function clearAiUsage(storage, namespace) {
  const key = usageKey(namespace);
  memoryUsage.delete(key);
  try { storage?.removeItem(key); } catch { /* usage data contains no learning content */ }
}

export function consumeAiUsage(storage, namespace, date, dailyLimit) {
  const key = usageKey(namespace);
  const limit = Math.max(0, Math.floor(Number(dailyLimit) || 0));
  const usage = readUsage(storage, key, date);
  if (usage.count >= limit) return { allowed: false, count: usage.count, limit };
  const reservationId = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const next = { ...usage, count: usage.count + 1, reservations: [...usage.reservations, reservationId] };
  saveUsage(storage, key, next);
  return { allowed: true, count: next.count, limit, reservation: { key, date, reservationId } };
}

export function refundAiUsage(storage, reservation) {
  if (!reservation?.key || !reservation?.date || !reservation?.reservationId) return false;
  let storedUsage;
  try { storedUsage = JSON.parse(storage?.getItem(reservation.key) || 'null'); } catch { storedUsage = null; }
  if (storedUsage?.date && storedUsage.date !== reservation.date) return false;
  if (!storedUsage && memoryUsage.get(reservation.key)?.date
    && memoryUsage.get(reservation.key).date !== reservation.date) return false;
  const usage = readUsage(storage, reservation.key, reservation.date);
  if (!usage.reservations.includes(reservation.reservationId)) return false;
  const next = {
    ...usage,
    count: Math.max(0, usage.count - 1),
    reservations: usage.reservations.filter((id) => id !== reservation.reservationId),
  };
  saveUsage(storage, reservation.key, next);
  return true;
}

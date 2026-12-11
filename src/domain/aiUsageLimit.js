const STORAGE_PREFIX = 'analogy-rpg.ai-usage.v1.';
const SHARED_RESERVATION_TTL_MS = 3 * 60 * 1000;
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

globalThis.addEventListener?.('storage', (event) => {
  if (event.key?.startsWith(STORAGE_PREFIX) && event.newValue === null) memoryUsage.delete(event.key);
});

export function clearDemoAiUsageAfterDataReset(storage, clearData) {
  if (!clearData) return false;
  clearAiUsage(storage, 'demo');
  return true;
}

export function canUseSharedAiQuota(firestoreCount, localReservationCount, dailyLimit) {
  if (!Number.isInteger(firestoreCount) || firestoreCount < 0
    || !Number.isInteger(localReservationCount) || localReservationCount < 0
    || !Number.isInteger(dailyLimit) || dailyLimit < 0) return false;
  return firestoreCount + localReservationCount < dailyLimit;
}

function isSharedReservation(item) {
  return item && typeof item === 'object' && item.kind === 'shared';
}

function reservationMatches(item, reservationId) {
  return item === reservationId || (isSharedReservation(item) && item.id === reservationId);
}

export function reserveSharedAiUsage(storage, namespace, date, firestoreCount, dailyLimit) {
  if (!Number.isInteger(firestoreCount) || firestoreCount < 0) {
    return { allowed:false, count:0, limit:dailyLimit };
  }
  const key = usageKey(namespace);
  const usage = readUsage(storage, key, date);
  const now = Date.now();
  const reservations = usage.reservations.filter((item) => !isSharedReservation(item)
    || (Number.isFinite(item.createdAt) && now - item.createdAt < SHARED_RESERVATION_TTL_MS));
  const localReservationCount = reservations.filter(isSharedReservation).length;
  if (!canUseSharedAiQuota(firestoreCount, localReservationCount, dailyLimit)) {
    if (reservations.length !== usage.reservations.length) saveUsage(storage, key, { ...usage, reservations });
    return { allowed:false, count:firestoreCount + localReservationCount, limit:dailyLimit };
  }
  const reservationId = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const next = { ...usage, reservations:[...reservations, { kind:'shared', id:reservationId, createdAt:now }] };
  saveUsage(storage, key, next);
  return {
    allowed:true,
    count:firestoreCount + localReservationCount + 1,
    limit:dailyLimit,
    reservation:{ key, namespace, date, reservationId, firestoreCount },
  };
}

export function releaseAiUsageReservation(storage, reservation) {
  if (!reservation?.key || !reservation?.date || !reservation?.reservationId) return false;
  let storedUsage;
  try { storedUsage = JSON.parse(storage?.getItem(reservation.key) || 'null'); } catch { storedUsage = null; }
  if (storedUsage?.date && storedUsage.date !== reservation.date) return false;
  if (!storedUsage && memoryUsage.get(reservation.key)?.date
    && memoryUsage.get(reservation.key).date !== reservation.date) return false;
  const usage = readUsage(storage, reservation.key, reservation.date);
  if (!usage.reservations.some((item) => reservationMatches(item, reservation.reservationId))) return false;
  saveUsage(storage, reservation.key, {
    ...usage,
    reservations:usage.reservations.filter((item) => !reservationMatches(item, reservation.reservationId)),
  });
  return true;
}

export function commitAiUsage(storage, reservation) {
  return releaseAiUsageReservation(storage, reservation);
}

export async function settleSharedAiUsage(reservation, outcome, incrementCount, releaseReservation) {
  if (!reservation || typeof incrementCount !== 'function' || typeof releaseReservation !== 'function') return false;
  if (outcome === 'success') await incrementCount(reservation.namespace, reservation.date);
  else if (!['failed', 'cancelled', 'timeout'].includes(outcome)) throw new Error('Unknown AI usage outcome.');
  releaseReservation(reservation);
  return true;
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
  if (!usage.reservations.some((item) => reservationMatches(item, reservation.reservationId))) return false;
  const next = {
    ...usage,
    count: Math.max(0, usage.count - 1),
    reservations: usage.reservations.filter((item) => !reservationMatches(item, reservation.reservationId)),
  };
  saveUsage(storage, reservation.key, next);
  return true;
}

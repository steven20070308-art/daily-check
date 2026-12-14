import {
  commitAiUsage,
  consumeAiUsage,
  refundAiUsage,
  releaseAiUsageReservation,
  reserveSharedAiUsage,
} from '../domain/aiUsageLimit.js';

const NETWORK_BLOCK = { blocked:'network' };
const NO_RESERVATION = null;

function callSafely(callback, value) {
  try { callback?.(value); } catch { /* UI callbacks must not strand a quota reservation. */ }
}

async function callSafelyAsync(callback, value) {
  try { await callback?.(value); } catch { /* UI refresh failures must not strand a quota reservation. */ }
}

export function releaseAiQuotaReservation(request, { storage, outcome = 'failed' } = {}) {
  if (!request?.reservation) return false;
  if (request.backend !== 'firestore') {
    const settled = outcome === 'success'
      ? commitAiUsage(storage, request.reservation)
      : refundAiUsage(storage, request.reservation);
    if (settled) return true;
  }
  return releaseAiUsageReservation(storage, request.reservation);
}

export async function consumeAiQuotaRequest({
  storage,
  firebaseUser = null,
  getFirebaseUser = () => firebaseUser,
  date,
  readAiUsageCount,
  dailyLimit = 50,
  demoLimit = 15,
  offline = false,
  cloudDataDeletionInProgress = false,
  onUsageCount,
  onReservation,
  onLimitReached,
  onNetworkRequired,
  logger = console,
} = {}) {
  if (cloudDataDeletionInProgress || offline) {
    callSafely(onNetworkRequired);
    return NETWORK_BLOCK;
  }

  if (!firebaseUser) {
    const result = consumeAiUsage(storage, 'demo', date, demoLimit);
    if (!result.allowed) {
      callSafely(onLimitReached, result);
      return null;
    }
    return { ...result, backend:'local', uid:'demo', date };
  }

  const uid = firebaseUser.uid;
  let reservation = NO_RESERVATION;
  try {
    const firestoreCount = await readAiUsageCount(uid, date);
    callSafely(onUsageCount, { uid, date, count:firestoreCount });
    const result = reserveSharedAiUsage(storage, uid, date, firestoreCount, dailyLimit);
    if (!result.allowed) {
      callSafely(onLimitReached, result);
      return null;
    }

    reservation = result.reservation;
    reservation.namespace = uid;
    if (getFirebaseUser()?.uid !== uid) {
      releaseAiUsageReservation(storage, reservation);
      reservation = NO_RESERVATION;
      callSafely(onNetworkRequired);
      return NETWORK_BLOCK;
    }

    callSafely(onReservation, { uid, date, count:firestoreCount });
    return { ...result, backend:'firestore', uid, date, firestoreCount };
  } catch (error) {
    if (reservation) releaseAiUsageReservation(storage, reservation);
    logger?.warn?.('Reading or reserving Firestore AI usage failed:', error);
    callSafely(onNetworkRequired);
    return NETWORK_BLOCK;
  }
}

export function applyAiUsageDisplayExact({ display, modal, activeUid = '', uid, date, count } = {}) {
  const nextDisplay = { uid, date, count:Math.max(0, Number(count) || 0) };
  const updateModal = ['ai','direction-finder'].includes(modal?.type) && modal.aiUsageDate === date
    && (!activeUid || activeUid === uid);
  if (updateModal) modal.aiUsageCount = nextDisplay.count;
  return { display:nextDisplay, updateModal };
}

export async function finishAiQuotaRequest(request, outcome, {
  storage,
  incrementAiUsageCount,
  retryDelayMs = 1500,
  sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  onSuccess,
  onRefund,
  onWriteFailure,
  logger = console,
} = {}) {
  if (!request?.reservation) return false;

  if (request.backend !== 'firestore') {
    if (!['success', 'failed', 'cancelled', 'timeout'].includes(outcome)) {
      logger?.warn?.('Finishing local AI usage failed: unknown outcome.');
      releaseAiQuotaReservation(request, { storage });
      return false;
    }
    try {
      const settled = releaseAiQuotaReservation(request, { storage, outcome });
      if (outcome !== 'success') await callSafelyAsync(onRefund, request);
      return settled;
    }
    catch (error) {
      releaseAiQuotaReservation(request, { storage });
      logger?.warn?.('Finishing local AI usage failed:', error);
      return false;
    }
  }

  try {
    if (outcome === 'success') {
      try {
        await incrementAiUsageCount(request.uid, request.date);
      } catch (firstError) {
        await sleep(retryDelayMs);
        await incrementAiUsageCount(request.uid, request.date);
      }
      callSafely(onSuccess, request);
      return true;
    }
    if (['failed', 'cancelled', 'timeout'].includes(outcome)) return true;
    throw new Error('Unknown AI usage outcome.');
  } catch (error) {
    logger?.warn?.('Saving Firestore AI usage failed after retry:', error);
    callSafely(onWriteFailure, error);
    return false;
  } finally {
    // Release even when the server write fails twice or a callback throws.
    releaseAiQuotaReservation(request, { storage, outcome:'success' });
    if (['failed','cancelled','timeout'].includes(outcome)) await callSafelyAsync(onRefund, request);
  }
}

export async function runAiQuotaBatch(jobs, {
  consume,
  run,
  onBlocked,
  onError,
  onComplete,
  cancelRequest,
  concurrency = 2,
  shouldContinue = () => true,
  logger = console,
} = {}) {
  let cursor = 0;
  const reportError = async (job, error, request, stage) => {
    try { await onError?.(job, error, request, stage); }
    catch (callbackError) { logger?.warn?.('AI batch error handler failed:', callbackError); }
  };
  const reportBlocked = async (job, request) => {
    try { await onBlocked?.(job, request); }
    catch (error) { await reportError(job, error, request, 'blocked'); }
  };

  async function worker() {
    while (cursor < jobs.length && shouldContinue()) {
      const job = jobs[cursor++];
      let request;
      try {
        request = await consume(job);
      } catch (error) {
        await reportError(job, error, null, 'consume');
        continue;
      }

      if (!request || request.blocked) {
        await reportBlocked(job, request);
        continue;
      }
      if (!shouldContinue()) {
        try { await cancelRequest?.(request); }
        catch (error) { await reportError(job, error, request, 'cancel'); }
        await reportBlocked(job, { blocked:'cancelled' });
        continue;
      }

      try { await run(job, request); }
      catch (error) { await reportError(job, error, request, 'run'); }
    }
  }

  try {
    await Promise.all(Array.from({ length:Math.max(1, Math.min(jobs.length || 1, concurrency)) }, () => worker()));
  } finally {
    try { await onComplete?.(); }
    catch (error) { logger?.warn?.('AI batch completion handler failed:', error); }
  }
}

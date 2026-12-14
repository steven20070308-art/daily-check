import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAiUsageDisplayExact, consumeAiQuotaRequest, finishAiQuotaRequest, runAiQuotaBatch } from '../src/services/aiQuotaFlow.js';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderModal } from '../src/ui/view.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

function reservationCount(storage, uid = 'user-a') {
  const value = JSON.parse(storage.getItem(`analogy-rpg.ai-usage.v1.${encodeURIComponent(uid)}`) || 'null');
  return value?.reservations?.length || 0;
}

async function signedInRequest(storage, overrides = {}) {
  const { uid = 'user-a', ...options } = overrides;
  return consumeAiQuotaRequest({
    storage,
    firebaseUser:{ uid },
    date:'2026-12-11',
    readAiUsageCount:async () => 10,
    ...options,
  });
}

test('signed-in quota flow returns a reservation when Firestore usage is below the limit', async () => {
  const storage = new MemoryStorage();
  let countShownToUi = null;
  const request = await signedInRequest(storage, {
    uid:'quota-enough',
    readAiUsageCount:async () => 12,
    onUsageCount:({ count }) => { countShownToUi = count; },
  });

  assert.equal(request.backend, 'firestore');
  assert.equal(request.uid, 'quota-enough');
  assert.equal(request.firestoreCount, 12);
  assert.equal(countShownToUi, 12);
  assert.ok(request.reservation);
  assert.equal(reservationCount(storage, 'quota-enough'), 1);
});

test('a full Firestore quota returns null without reserving a request', async () => {
  const storage = new MemoryStorage();
  const request = await signedInRequest(storage, { uid:'quota-full', readAiUsageCount:async () => 50 });

  assert.equal(request, null);
  assert.equal(reservationCount(storage, 'quota-full'), 0);
});

test('a Firestore read failure blocks the request and leaves no reservation', async () => {
  const storage = new MemoryStorage();
  const request = await signedInRequest(storage, { uid:'quota-offline', readAiUsageCount:async () => { throw new Error('offline'); }, logger:{ warn() {} } });

  assert.deepEqual(request, { blocked:'network' });
  assert.equal(reservationCount(storage, 'quota-offline'), 0);
});

test('successful completion increments once and releases the local reservation', async () => {
  const storage = new MemoryStorage();
  let count = 8;
  const request = await signedInRequest(storage, { uid:'quota-success', readAiUsageCount:async () => count });
  const saved = await finishAiQuotaRequest(request, 'success', {
    storage,
    incrementAiUsageCount:async () => { count += 1; },
    sleep:async () => {},
    logger:{ warn() {} },
  });

  assert.equal(saved, true);
  assert.equal(count, 9);
  assert.equal(reservationCount(storage, 'quota-success'), 0);
});

test('failed and cancelled requests do not increment and release their reservations', async () => {
  const storage = new MemoryStorage();
  let increments = 0;
  let refunds = 0;
  for (const outcome of ['failed', 'cancelled', 'timeout']) {
    const request = await signedInRequest(storage, { uid:'quota-no-increment' });
    const settled = await finishAiQuotaRequest(request, outcome, {
      storage,
      incrementAiUsageCount:async () => { increments += 1; },
      onRefund:async () => { refunds += 1; assert.equal(reservationCount(storage,'quota-no-increment'),0); },
      logger:{ warn() {} },
    });
    assert.equal(settled, true);
    assert.equal(reservationCount(storage, 'quota-no-increment'), 0);
  }
  assert.equal(increments, 0);
  assert.equal(refunds, 3);
});

test('cancelling lecture quiz generation refunds the reserved AI usage', async () => {
  const storage=new MemoryStorage();
  let increments=0;
  const request=await signedInRequest(storage,{uid:'lecture-quiz-cancel'});
  const result=await finishAiQuotaRequest(request,'cancelled',{storage,incrementAiUsageCount:async()=>{increments+=1;},logger:{warn(){}}});
  assert.equal(result,true);
  assert.equal(increments,0);
  assert.equal(reservationCount(storage,'lecture-quiz-cancel'),0);
});

test('a failed Firestore increment is retried once and releases the reservation after success', async () => {
  const storage = new MemoryStorage();
  const request = await signedInRequest(storage, { uid:'quota-retry', readAiUsageCount:async () => 20 });
  let attempts = 0;
  let count = 20;
  const delays = [];
  const saved = await finishAiQuotaRequest(request, 'success', {
    storage,
    incrementAiUsageCount:async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('temporary network error');
      count += 1;
    },
    sleep:async (milliseconds) => { delays.push(milliseconds); },
    logger:{ warn() {} },
  });

  assert.equal(saved, true);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [1500]);
  assert.equal(count, 21);
  assert.equal(reservationCount(storage, 'quota-retry'), 0);
});

test('two failed Firestore increments log and notify failure, then release the reservation', async () => {
  const storage = new MemoryStorage();
  const request = await signedInRequest(storage, { uid:'quota-retry-fail' });
  let attempts = 0;
  let notified = 0;
  let logged = 0;
  const saved = await finishAiQuotaRequest(request, 'success', {
    storage,
    incrementAiUsageCount:async () => { attempts += 1; throw new Error('still offline'); },
    sleep:async () => {},
    onWriteFailure:() => { notified += 1; },
    logger:{ warn() { logged += 1; } },
  });

  assert.equal(saved, false);
  assert.equal(attempts, 2);
  assert.equal(notified, 1);
  assert.equal(logged, 1);
  assert.equal(reservationCount(storage, 'quota-retry-fail'), 0);
});

test('an exception after reserving is converted to a blocked result and releases the reservation', async () => {
  const storage = new MemoryStorage();
  const request = await signedInRequest(storage, { uid:'quota-auth-change', getFirebaseUser:() => { throw new Error('auth changed'); }, logger:{ warn() {} } });

  assert.deepEqual(request, { blocked:'network' });
  assert.equal(reservationCount(storage, 'quota-auth-change'), 0);
});

test('lecture quota batch marks a thrown consume as failed, continues other jobs, and always completes', async () => {
  const items = [{ key:'broken', status:'pending' }, { key:'good', status:'pending' }];
  let running = true;
  let consumeAttempts = 0;

  await runAiQuotaBatch(items, {
    concurrency:1,
    consume:async () => {
      consumeAttempts += 1;
      if (consumeAttempts === 1) throw new Error('quota flow failed');
      return { reservation:{ reservationId:'reserved' } };
    },
    run:async (item) => { item.status = 'saved'; },
    onError:async (item) => { item.status = 'failed'; },
    onComplete:() => { running = false; },
    logger:{ warn() {} },
  });

  assert.deepEqual(items.map((item) => item.status), ['failed', 'saved']);
  assert.equal(running, false);
});

test('failed demo and Google requests refresh the open direction dialog to the pre-request quota', async () => {
  const date = '2026-12-15';
  for (const mode of [
    { name:'demo', activeUid:'', uid:'demo', initialCount:0, limit:15 },
    { name:'Google', activeUid:'google-user', uid:'google-user', initialCount:8, limit:50 },
  ]) {
    const storage = new MemoryStorage();
    const readCloudCount = async () => mode.initialCount;
    const request = await consumeAiQuotaRequest({
      storage,
      firebaseUser:mode.activeUid ? { uid:mode.activeUid } : null,
      date,
      readAiUsageCount:readCloudCount,
    });
    assert.equal(request.uid, mode.uid, `${mode.name} request namespace`);
    assert.equal(request.date, date, `${mode.name} request date must be retained for refund refresh`);

    const modal = { type:'direction-finder', aiUsageDate:date, aiUsageCount:mode.initialCount, aiDailyLimit:mode.limit };
    modal.aiUsageCount = Math.max(modal.aiUsageCount, request.count);
    let display = { uid:mode.uid, date, count:modal.aiUsageCount };
    await finishAiQuotaRequest(request, 'failed', {
      storage,
      incrementAiUsageCount:async () => assert.fail('failed request must not increment Firestore usage'),
      onRefund:async (refundedRequest) => {
        let currentCount;
        if (refundedRequest.backend === 'firestore') currentCount = await readCloudCount();
        else currentCount = JSON.parse(storage.getItem('analogy-rpg.ai-usage.v1.demo') || 'null')?.count || 0;
        const update = applyAiUsageDisplayExact({ display, modal, activeUid:mode.activeUid, uid:refundedRequest.uid, date:refundedRequest.date, count:currentCount });
        display = update.display;
      },
      logger:{ warn() {} },
    });

    assert.equal(modal.aiUsageCount, mode.initialCount, `${mode.name} dialog count should return to its previous value`);
    assert.equal(display.count, mode.initialCount);
    const html = renderModal(modal, new MockRepository(new MemoryStorage()).load());
    assert.match(html, new RegExp(`今日剩餘 ${mode.limit - mode.initialCount} 次`), `${mode.name} remaining quota should refresh in the dialog`);
  }
});

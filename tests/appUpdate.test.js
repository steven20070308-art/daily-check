import test from 'node:test';
import assert from 'node:assert/strict';
import { getAppUpdateReloadBlocker, isAppUpdateVersionMismatch } from '../src/domain/appUpdate.js';

test('app update reload waits for unsaved forms, lecture batches, and active AI work', () => {
  assert.equal(getAppUpdateReloadBlocker({ hasUnsavedForm:true, lectureBatchRunning:true, aiWorkRunning:true }), 'unsaved');
  assert.equal(getAppUpdateReloadBlocker({ lectureBatchRunning:true, aiWorkRunning:true }), 'lecture-batch');
  assert.equal(getAppUpdateReloadBlocker({ aiWorkRunning:true }), 'ai');
  assert.equal(getAppUpdateReloadBlocker(), '');
});

test('app update notice only appears when page and service worker versions differ', () => {
  assert.equal(isAppUpdateVersionMismatch('fdb6071', 'fdb6071'), false);
  assert.equal(isAppUpdateVersionMismatch('fdb6071', 'a1b2c3d'), true);
  assert.equal(isAppUpdateVersionMismatch('', 'a1b2c3d'), false);
  assert.equal(isAppUpdateVersionMismatch('fdb6071', ''), false);
  assert.equal(isAppUpdateVersionMismatch('dev', 'fdb6071'), false);
  assert.equal(isAppUpdateVersionMismatch('fdb6071', 'dev'), false);
});

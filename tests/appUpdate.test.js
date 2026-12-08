import test from 'node:test';
import assert from 'node:assert/strict';
import { getAppUpdateReloadBlocker } from '../src/domain/appUpdate.js';

test('app update reload waits for unsaved forms, lecture batches, and active AI work', () => {
  assert.equal(getAppUpdateReloadBlocker({ hasUnsavedForm:true, lectureBatchRunning:true, aiWorkRunning:true }), 'unsaved');
  assert.equal(getAppUpdateReloadBlocker({ lectureBatchRunning:true, aiWorkRunning:true }), 'lecture-batch');
  assert.equal(getAppUpdateReloadBlocker({ aiWorkRunning:true }), 'ai');
  assert.equal(getAppUpdateReloadBlocker(), '');
});

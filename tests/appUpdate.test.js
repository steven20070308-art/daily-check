import test from 'node:test';
import assert from 'node:assert/strict';
import { getAppUpdateReloadBlocker, isAppUpdateVersionMismatch, parseDeployedAppVersion } from '../src/domain/appUpdate.js';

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

test('deployed app version parser finds the bundled script version and ignores absent or matching versions', () => {
  assert.equal(parseDeployedAppVersion('<script type="module" src="./src/app.js?v=abc123"></script>'), 'abc123');
  assert.equal(parseDeployedAppVersion('<script src="./src/main.js"></script>'), '');
  const pageVersion='abc123';
  const deployedVersion=parseDeployedAppVersion('<script type="module" src="./src/app.js?v=abc123"></script>');
  assert.equal(isAppUpdateVersionMismatch(pageVersion,deployedVersion),false);
  assert.equal(isAppUpdateVersionMismatch(pageVersion,'def456'),true);
});

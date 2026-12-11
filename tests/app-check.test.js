import test from 'node:test';
import assert from 'node:assert/strict';
import { enableLocalAppCheckDebugToken, isLocalAppCheckDebugHost } from '../src/domain/appCheck.js';

test('App Check debug mode is limited to localhost and loopback hosts', () => {
  assert.equal(isLocalAppCheckDebugHost('localhost'), true);
  assert.equal(isLocalAppCheckDebugHost('127.0.0.1'), true);
  assert.equal(isLocalAppCheckDebugHost('[::1]'), true);
  assert.equal(isLocalAppCheckDebugHost('steven20070308-art.github.io'), false);
  assert.equal(isLocalAppCheckDebugHost('example.com'), false);
  assert.equal(isLocalAppCheckDebugHost(''), false);
});

test('App Check debug token is enabled only on a local host', () => {
  const localGlobal = {};
  assert.equal(enableLocalAppCheckDebugToken(localGlobal, 'localhost'), true);
  assert.equal(localGlobal.FIREBASE_APPCHECK_DEBUG_TOKEN, true);

  const productionGlobal = {};
  assert.equal(enableLocalAppCheckDebugToken(productionGlobal, 'steven20070308-art.github.io'), false);
  assert.equal('FIREBASE_APPCHECK_DEBUG_TOKEN' in productionGlobal, false);
});

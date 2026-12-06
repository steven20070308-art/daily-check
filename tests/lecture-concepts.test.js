import test from 'node:test';
import assert from 'node:assert/strict';
import { findExistingConceptCard, normalizeConceptName } from '../src/domain/lectureConcepts.js';

test('duplicate lecture concepts match case, Unicode width, and punctuation variations', () => {
  assert.equal(normalizeConceptName('  HTTP：請求-與 回應 '), normalizeConceptName('http 請求與回應'));
  const existing = [{ id:'old-card', concept:'Queue (FIFO)' }];
  assert.equal(findExistingConceptCard('queue FIFO', existing)?.id, 'old-card');
  assert.equal(findExistingConceptCard('Stack (LIFO)', existing), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestedPickup } from '../src/utils/pickup.js';

test('outstation pickup leaves a buffer beyond the configured cutoff', () => {
  const now = new Date(2026, 11, 29, 11, 58);
  assert.deepEqual(suggestedPickup(now, 2), { date: '2026-12-29', time: '14:15' });
  assert.equal(suggestedPickup(now, 3.5).time, '15:45');
});

test('late evening pickup advances the local calendar date', () => {
  assert.deepEqual(suggestedPickup(new Date(2026, 11, 31, 22, 8), 2),
    { date: '2027-01-01', time: '00:15' });
});

test('zero lead time keeps the current local minute', () => {
  assert.deepEqual(suggestedPickup(new Date(2026, 0, 1, 0, 3), 0),
    { date: '2026-01-01', time: '00:03' });
});

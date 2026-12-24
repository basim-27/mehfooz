import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBackoffMs,
  enqueueOfflinePingRecord,
  markAttemptFailed,
} from './offlineQueue';
import type { GpsPing } from '../types/mehfooz';

test('calculateBackoffMs doubles exponentially and caps at maxMs', () => {
  assert.equal(calculateBackoffMs(1), 1000);
  assert.equal(calculateBackoffMs(2), 2000);
  assert.equal(calculateBackoffMs(3), 4000);
  assert.equal(calculateBackoffMs(4), 8000);
  assert.equal(calculateBackoffMs(10), 30000);
});

test('enqueueOfflinePingRecord avoids duplicates and sets syncedFromOffline', () => {
  const ping: GpsPing = {
    id: 'ping_1',
    incidentId: 'inc_1',
    lat: 28.63,
    lng: 77.21,
    accuracy: 10,
    timestamp: '2026-12-24T12:00:00.000Z',
  };

  const q1 = enqueueOfflinePingRecord([], ping, 1000);
  assert.equal(q1.length, 1);
  assert.equal(q1[0].ping.syncedFromOffline, true);

  const q2 = enqueueOfflinePingRecord(q1, ping, 2000);
  assert.equal(q2.length, 1);
});

test('markAttemptFailed increments attempts and sets nextRetryAt using backoff', () => {
  const ping: GpsPing = {
    id: 'ping_2',
    incidentId: 'inc_1',
    lat: 28.63,
    lng: 77.21,
    accuracy: 12,
    timestamp: '2026-12-24T12:01:00.000Z',
  };

  const q1 = enqueueOfflinePingRecord([], ping, 10_000);
  const q2 = markAttemptFailed(q1, 'ping_2', 10_000);
  assert.equal(q2[0].attempts, 1);
  assert.equal(q2[0].nextRetryAt, 11_000);

  const q3 = markAttemptFailed(q2, 'ping_2', 11_000);
  assert.equal(q3[0].attempts, 2);
  assert.equal(q3[0].nextRetryAt, 13_000);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidTransition,
  canTransitionIncident,
  sortIncidentsByPriority,
} from './stateMachine';
import { sha256Hex, sha256PureTs, verifyPinHash } from './crypto';
import { safeJsonParse } from './storage';

test('state machine allows documented lifecycle transitions', () => {
  assert.equal(canTransitionIncident('CREATED', 'ACK_BY_CONTACT'), true);
  assert.equal(canTransitionIncident('CREATED', 'FALSE_ALARM_REVIEW'), true);
  assert.equal(canTransitionIncident('ACK_BY_CONTACT', 'DISPATCHED'), true);
  assert.equal(canTransitionIncident('ACK_BY_CONTACT', 'FALSE_ALARM_REVIEW'), true);
  assert.equal(canTransitionIncident('DISPATCHED', 'RESOLVED'), true);
  assert.equal(canTransitionIncident('FALSE_ALARM_REVIEW', 'RESOLVED'), true);
});

test('state machine rejects invalid skips and transitions from RESOLVED', () => {
  assert.equal(canTransitionIncident('CREATED', 'RESOLVED'), false);
  assert.equal(canTransitionIncident('CREATED', 'DISPATCHED'), false);
  assert.equal(canTransitionIncident('RESOLVED', 'CREATED'), false);
  assert.throws(() => assertValidTransition('CREATED', 'RESOLVED'));
});

test('sortIncidentsByPriority pins open DURESS ALERT at top and RESOLVED at bottom', () => {
  const sorted = sortIncidentsByPriority([
    {
      id: 'resolved_duress',
      status: 'RESOLVED',
      duressTriggered: true,
      createdAt: '2026-12-24T12:50:00.000Z',
    },
    {
      id: 'open_normal_new',
      status: 'CREATED',
      duressTriggered: false,
      createdAt: '2026-12-24T12:45:00.000Z',
    },
    {
      id: 'open_duress_older',
      status: 'ACK_BY_CONTACT',
      duressTriggered: true,
      createdAt: '2026-12-24T12:10:00.000Z',
    },
    {
      id: 'open_dispatched',
      status: 'DISPATCHED',
      duressTriggered: false,
      createdAt: '2026-12-24T12:40:00.000Z',
    },
  ]);

  assert.deepEqual(
    sorted.map((item) => item.id),
    ['open_duress_older', 'open_normal_new', 'open_dispatched', 'resolved_duress']
  );
});

test('SHA-256 PIN hashing and verification validate exact 4-digit codes', async () => {
  const cancelHash = await sha256Hex('1234');
  const duressHash = await sha256Hex('9999');

  assert.notEqual(cancelHash, duressHash);
  assert.equal(await verifyPinHash('1234', cancelHash), true);
  assert.equal(await verifyPinHash('9999', cancelHash), false);
  assert.equal(await verifyPinHash('9999', duressHash), true);
  assert.equal(await verifyPinHash('123', cancelHash), false);
});

test('pure-TS SHA-256 fallback matches Web Crypto SHA-256 exactly', async () => {
  const subtleHash1234 = await sha256Hex('1234');
  const pureHash1234 = sha256PureTs('mehfooz-pin-v1:1234');
  assert.equal(pureHash1234, subtleHash1234);

  const subtleHash9999 = await sha256Hex('9999');
  const pureHash9999 = sha256PureTs('mehfooz-pin-v1:9999');
  assert.equal(pureHash9999, subtleHash9999);
});

test('safeJsonParse safely handles malformed JSON and failed schema validation', () => {
  const isUser = (v: unknown): v is { name: string } =>
    Boolean(v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string');

  assert.equal(safeJsonParse('{broken json', isUser), null);
  assert.equal(safeJsonParse('{"age":22}', isUser), null);
  assert.deepEqual(safeJsonParse('{"name":"Aisha"}', isUser), { name: 'Aisha' });
});

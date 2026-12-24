import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmsFallbackUri,
  evaluateHazardDeduplication,
  haversineDistanceMeters,
  offsetCoordinates,
} from './geo';
import {
  PAKISTAN_CENTER,
  PAKISTAN_EMERGENCY_SERVICES,
  formatPktDateTime,
  isValidPakistanPhone,
  normalizePakistanPhone,
} from './pakistan';
import type { HazardReport } from '../types/mehfooz';

test('haversineDistanceMeters returns 0 for identical coordinates', () => {
  assert.equal(
    haversineDistanceMeters(PAKISTAN_CENTER.lat, PAKISTAN_CENTER.lng, PAKISTAN_CENTER.lat, PAKISTAN_CENTER.lng),
    0
  );
});

test('haversineDistanceMeters calculates ~100m offset accurately', () => {
  const shifted = offsetCoordinates(PAKISTAN_CENTER.lat, PAKISTAN_CENTER.lng, 100, 0);
  const dist = haversineDistanceMeters(PAKISTAN_CENTER.lat, PAKISTAN_CENTER.lng, shifted.lat, shifted.lng);
  assert.ok(dist >= 98 && dist <= 102, `Expected ~100m, got ${dist}`);
});

test('deduplication merges same-category hazard within 150m and 30 minutes and upgrades to VERIFIED_CLUSTER', () => {
  const nowIso = '2026-12-24T12:30:00.000Z';
  const existing: HazardReport[] = [
    {
      id: 'haz_1',
      category: 'FIRE',
      title: 'Transformer sparks',
      description: 'First report',
      lat: 24.8607,
      lng: 67.0011,
      status: 'UNVERIFIED',
      reportCount: 1,
      verifiedBy: ['user_a'],
      createdAt: '2026-12-24T12:20:00.000Z',
      updatedAt: '2026-12-24T12:20:00.000Z',
      lastReportedAt: '2026-12-24T12:20:00.000Z',
    },
  ];

  const nearby = offsetCoordinates(24.8607, 67.0011, 80, 40);
  const result = evaluateHazardDeduplication(existing, {
    id: 'haz_2',
    category: 'FIRE',
    title: 'Electrical fire',
    description: 'Second report',
    lat: nearby.lat,
    lng: nearby.lng,
    reporterId: 'user_b',
    nowIso,
  });

  assert.equal(result.action, 'MERGED');
  assert.equal(result.hazard.id, 'haz_1');
  assert.equal(result.hazard.reportCount, 2);
  assert.equal(result.hazard.status, 'VERIFIED_CLUSTER');
  assert.deepEqual(result.hazard.verifiedBy, ['user_a', 'user_b']);
});

test('deduplication creates new marker when outside 150m radius', () => {
  const existing: HazardReport[] = [
    {
      id: 'haz_1',
      category: 'FIRE',
      title: 'Smoke',
      description: 'First',
      lat: 31.5204,
      lng: 74.3587,
      status: 'UNVERIFIED',
      reportCount: 1,
      verifiedBy: ['user_a'],
      createdAt: '2026-12-24T12:20:00.000Z',
      updatedAt: '2026-12-24T12:20:00.000Z',
      lastReportedAt: '2026-12-24T12:20:00.000Z',
    },
  ];

  const far = offsetCoordinates(31.5204, 74.3587, 250, 0);
  const result = evaluateHazardDeduplication(existing, {
    id: 'haz_2',
    category: 'FIRE',
    title: 'Different fire',
    description: 'Far report',
    lat: far.lat,
    lng: far.lng,
    reporterId: 'user_b',
    nowIso: '2026-12-24T12:30:00.000Z',
  });

  assert.equal(result.action, 'CREATED');
});

test('deduplication creates new marker when older than 30 minutes', () => {
  const existing: HazardReport[] = [
    {
      id: 'haz_1',
      category: 'FLOOD',
      title: 'Waterlogging',
      description: 'Old',
      lat: 33.6844,
      lng: 73.0479,
      status: 'UNVERIFIED',
      reportCount: 1,
      verifiedBy: ['user_a'],
      createdAt: '2026-12-24T11:00:00.000Z',
      updatedAt: '2026-12-24T11:00:00.000Z',
      lastReportedAt: '2026-12-24T11:00:00.000Z',
    },
  ];

  const result = evaluateHazardDeduplication(existing, {
    id: 'haz_2',
    category: 'FLOOD',
    title: 'Waterlogging again',
    description: 'New',
    lat: 33.6844,
    lng: 73.0479,
    reporterId: 'user_b',
    nowIso: '2026-12-24T11:45:00.000Z',
  });

  assert.equal(result.action, 'CREATED');
});

test('Pakistani mobile validation and +92 normalization', () => {
  assert.equal(isValidPakistanPhone('+92 300 1234567'), true);
  assert.equal(isValidPakistanPhone('0300-1234567'), true);
  assert.equal(isValidPakistanPhone('03211234567'), true);
  assert.equal(isValidPakistanPhone('+919810011223'), false);
  assert.equal(isValidPakistanPhone('021-1234567'), false);
  assert.equal(normalizePakistanPhone('0300-1234567'), '+923001234567');
  assert.equal(normalizePakistanPhone('+92 321 9876543'), '+923219876543');
});

test('buildSmsFallbackUri formats +92 number, Google Maps link, and PKT timestamp', () => {
  const uri = buildSmsFallbackUri({
    phone: '0300-1234567',
    reporterName: 'Citizen',
    lat: 30.375312,
    lng: 69.345134,
    timestampIso: '2026-12-24T12:00:00.000Z',
    duress: true,
  });

  assert.ok(uri.startsWith('sms:+923001234567?body='));
  const decoded = decodeURIComponent(uri.split('?body=')[1]);
  assert.ok(decoded.includes('DURESS'));
  assert.ok(decoded.includes('30.375312, 69.345134'));
  assert.ok(decoded.includes('https://maps.google.com/?q=30.375312,69.345134'));
  assert.ok(decoded.includes('PKT'));
});

test('Pakistan emergency directory includes all 7 verified helplines', () => {
  const numbers = PAKISTAN_EMERGENCY_SERVICES.map((s) => s.number);
  for (const required of ['1122', '15', '130', '115', '1020', '1102', '1991']) {
    assert.ok(numbers.includes(required), `Missing emergency number ${required}`);
  }
  assert.ok(formatPktDateTime('2026-12-24T12:00:00.000Z').endsWith('PKT'));
});

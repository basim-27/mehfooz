import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAKISTAN_SIM_BANK_CHECKLIST,
  buildCplcSmsUri,
  buildStolenDeviceReportSummary,
  isValidOptionalImei,
} from './snatchKit.ts';

test('isValidOptionalImei allows empty string or 15-digit IMEI and rejects malformed length', () => {
  assert.equal(isValidOptionalImei(''), true);
  assert.equal(isValidOptionalImei('356938035643809'), true);
  assert.equal(isValidOptionalImei('356938-035643-809'), true);
  assert.equal(isValidOptionalImei('12345'), false);
});

test('buildStolenDeviceReportSummary formats IMEI, carrier, frozen GPS, and CPLC/15 guidance', () => {
  const summary = buildStolenDeviceReportSummary({
    reporterName: 'Ayesha Khan',
    reporterPhone: '0300-5550199',
    deviceMetadata: {
      model: 'Samsung Galaxy A54',
      imei1: '356938035643809',
      imei2: '356938035643817',
      carrier: 'Jazz',
    },
    frozenPing: {
      lat: 24.860734,
      lng: 67.001136,
      accuracy: 12,
      timestamp: '2026-12-24T12:00:00.000Z',
    },
    incidentId: 'inc_test_123',
    shareUrl: 'https://mehfooz.pk/track/inc_test_123?token=abc',
    reportedAtIso: '2026-12-24T12:00:00.000Z',
  });

  assert.match(summary, /DEVICE_STOLEN REPORT/);
  assert.match(summary, /\+923005550199/);
  assert.match(summary, /Samsung Galaxy A54/);
  assert.match(summary, /IMEI 1: 356938035643809 \| IMEI 2: 356938035643817/);
  assert.match(summary, /24\.860734, 67\.001136/);
  assert.match(summary, /CPLC \(1102\) & Police \(15\)/);

  const sms = buildCplcSmsUri({ targetPhone: '0321-5550144', summaryText: summary });
  assert.ok(sms.startsWith('sms:+923215550144?body='));
  assert.ok(PAKISTAN_SIM_BANK_CHECKLIST.length >= 5);
});

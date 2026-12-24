import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyGeminiFailure, extractHttpStatusFromError } from './geminiPrompts';

test('classifyGeminiFailure reports exact diagnostic states for missing key, HTTP 401/403/404/429, timeout, and offline', () => {
  assert.equal(classifyGeminiFailure({ isOffline: true }).code, 'OFFLINE');
  assert.equal(classifyGeminiFailure({ isMissingKey: true }).code, 'MISSING_KEY');
  assert.equal(classifyGeminiFailure({ isTimeout: true }).code, 'TIMEOUT');

  const e401 = classifyGeminiFailure({ httpStatus: 401 });
  assert.equal(e401.code, 'HTTP_401');
  assert.equal(e401.label, 'HTTP 401');
  assert.equal(e401.httpStatus, 401);

  const e403 = classifyGeminiFailure({ httpStatus: 403 });
  assert.equal(e403.code, 'HTTP_403');
  assert.equal(e403.label, 'HTTP 403');

  const e404 = classifyGeminiFailure({ httpStatus: 404 });
  assert.equal(e404.code, 'HTTP_404');
  assert.equal(e404.label, 'HTTP 404');

  const e429 = classifyGeminiFailure({ httpStatus: 429 });
  assert.equal(e429.code, 'HTTP_429');
  assert.equal(e429.label, 'HTTP 429');

  const e503 = classifyGeminiFailure({ httpStatus: 503, message: 'High demand' });
  assert.equal(e503.code, 'HTTP_ERROR');
  assert.equal(e503.label, 'HTTP 503');
});

test('extractHttpStatusFromError extracts HTTP codes from SDK error objects and strings', () => {
  assert.equal(extractHttpStatusFromError({ status: 403, message: 'Forbidden' }), 403);
  assert.equal(extractHttpStatusFromError(new Error('503 model overloaded')), 503);
  assert.equal(extractHttpStatusFromError('HTTP 429 RESOURCE_EXHAUSTED'), 429);
  assert.equal(extractHttpStatusFromError(new Error('Unknown error')), undefined);
});

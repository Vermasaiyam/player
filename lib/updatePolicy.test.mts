import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  forcedAfter,
  MAX_UPDATE_WAITS,
  NEVER_FORCE,
  parseUpdatePolicy,
  STANDARD_POLICY,
  waitsFor,
  waitsSentence,
} from './updatePolicy.ts';

/**
 * The merchant's answer to "when does Mehfil stop letting you say later".
 *
 * A forced update takes someone's music away until they install something, so
 * a document that is half-written, hostile or simply absent must never make
 * the app MORE aggressive than its built-in rule. The app's twin is
 * test/update_policy_test.dart and these two must agree.
 */
const MAJOR = 3, MINOR = 2, PATCH = 1;

test('the standard policy is the app’s old hardcoded rule', () => {
  assert.equal(STANDARD_POLICY.enabled, true);
  assert.equal(waitsFor(STANDARD_POLICY, MAJOR), 0);
  assert.equal(waitsFor(STANDARD_POLICY, MINOR), 6);
  assert.equal(waitsFor(STANDARD_POLICY, PATCH), 12);
  assert.equal(forcedAfter(STANDARD_POLICY, MINOR, 6), false);
  assert.equal(forcedAfter(STANDARD_POLICY, MINOR, 7), true);
});

test('what an admin writes is what happens', () => {
  const p = parseUpdatePolicy({ minorWaits: 20 });
  assert.equal(forcedAfter(p, MINOR, 20), false);
  assert.equal(forcedAfter(p, MINOR, 21), true);
  assert.equal(forcedAfter(parseUpdatePolicy({ patchWaits: 0 }), PATCH, 1), true);
});

test('never means never, at any number of launches', () => {
  const p = parseUpdatePolicy({ majorWaits: -1 });
  assert.equal(forcedAfter(p, MAJOR, 1), false);
  assert.equal(forcedAfter(p, MAJOR, 10000), false);
});

test('the master switch is off only when it says false', () => {
  assert.equal(parseUpdatePolicy({ enabled: false }).enabled, false);
  assert.equal(parseUpdatePolicy({}).enabled, true);
  assert.equal(parseUpdatePolicy({ enabled: 'yes' }).enabled, true);
});

test('a document that cannot be trusted falls back, never forward', () => {
  const p = parseUpdatePolicy({ minorWaits: 'soon', patchWaits: 30 });
  assert.equal(waitsFor(p, MINOR), 6);
  assert.equal(waitsFor(p, PATCH), 30);
  assert.equal(waitsFor(parseUpdatePolicy(null), MINOR), 6);
  assert.equal(waitsFor(parseUpdatePolicy('nope'), MINOR), 6);
  assert.equal(waitsFor(parseUpdatePolicy({ patchWaits: 99999999 }), PATCH), MAX_UPDATE_WAITS);
  assert.equal(waitsFor(parseUpdatePolicy({ minorWaits: '3' }), MINOR), 3);
});

test('the sentence under the field says what the number does', () => {
  assert.match(waitsSentence(NEVER_FORCE), /Always a choice/);
  assert.match(waitsSentence(0), /first time/);
  assert.match(waitsSentence(6), /forced on launch 7/);
});

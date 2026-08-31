import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tourMayStart, type FirstRunState } from './firstRun.ts';

const state = (over: Partial<FirstRunState> = {}): FirstRunState => ({
  tasteDecided: false,
  onboardingOpen: false,
  authOpen: false,
  ...over,
});

test('the bug: the tour cannot start before the taste decision is made', () => {
  // The decision is async. A tour that starts here is the spotlight landing on
  // a page the genre wizard is about to cover.
  assert.equal(tourMayStart(state()), false);
});

test('the tour waits for the genre wizard to close', () => {
  assert.equal(tourMayStart(state({ tasteDecided: true, onboardingOpen: true })), false);
});

test('the tour waits for the sign-in nudge the wizard fires', () => {
  assert.equal(tourMayStart(state({ tasteDecided: true, authOpen: true })), false);
});

test('once the visitor is looking at the home screen, the tour may run', () => {
  assert.equal(tourMayStart(state({ tasteDecided: true })), true);
});

test('a returning visitor, already onboarded, is not made to wait', () => {
  // PlayerHost marks the decision immediately for anyone with taste already —
  // without that this predicate would block the tour for everyone, forever.
  assert.equal(tourMayStart(state({ tasteDecided: true })), true);
});

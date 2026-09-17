import assert from 'node:assert/strict';
import test from 'node:test';
import {
  afterAsking,
  decodeReviewState,
  shouldAskForReview,
  NEVER_ASKED,
  type ReviewState,
} from './reviewPrompt.ts';

/**
 * Asking for a review at the wrong moment is worse than not asking, so the rule
 * that decides it is the part that gets a check. It has to match the app's
 * lib/services/review_prompt.dart, which has the same four.
 */

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

test('nobody is asked before they have heard anything', () => {
  assert.equal(shouldAskForReview(0, NEVER_ASKED, NOW), false);
  assert.equal(shouldAskForReview(1, NEVER_ASKED, NOW), true);
});

test('not twice in a day — but it does come back the next one', () => {
  const after = afterAsking(NEVER_ASKED, NOW);
  assert.equal(shouldAskForReview(5, after, NOW + DAY / 2), false);
  assert.equal(shouldAskForReview(5, after, NOW + DAY), true);
});

test('a pass is not a refusal: it keeps coming back, more slowly', () => {
  let state: ReviewState = NEVER_ASKED;
  let t = NOW;
  const gaps: number[] = [];
  for (let i = 0; i < 8; i++) {
    assert.equal(shouldAskForReview(5, state, t), true, `ask ${i + 1} should still be made`);
    const was = t;
    state = afterAsking(state, t);
    t = state.next; // the earliest the next one can come
    gaps.push((t - was) / DAY);
  }
  assert.deepEqual(gaps, [1, 3, 7, 14, 30, 30, 30, 30]); // grows, then holds
});

test('somebody who has written never hears about it again', () => {
  const sent: ReviewState = { asks: 1, next: 0, done: true };
  assert.equal(shouldAskForReview(500, sent, NOW + 365 * DAY), false);
});

test('unreadable storage reads as never asked, not as asked', () => {
  assert.deepEqual(decodeReviewState(null), NEVER_ASKED);
  assert.deepEqual(decodeReviewState('{{'), NEVER_ASKED);
  assert.deepEqual(decodeReviewState('{"asks":2,"next":7,"done":true}'), {
    asks: 2,
    next: 7,
    done: true,
  });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { useBackgroundVideoSuspended } from './backgroundVideo.ts';

test('starts unsuspended, and the setter flips it either way', () => {
  assert.equal(useBackgroundVideoSuspended.getState().suspended, false);
  useBackgroundVideoSuspended.getState().setSuspended(true);
  assert.equal(useBackgroundVideoSuspended.getState().suspended, true);
  useBackgroundVideoSuspended.getState().setSuspended(false);
  assert.equal(useBackgroundVideoSuspended.getState().suspended, false);
});

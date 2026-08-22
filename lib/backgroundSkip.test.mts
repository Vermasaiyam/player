import assert from 'node:assert/strict';
import test from 'node:test';
import { unplayableAction } from './backgroundSkip.ts';

const at = (o: Partial<Parameters<typeof unplayableAction>[0]>) =>
  unplayableAction({ hidden: true, backgroundEngine: true, queueLength: 10, streak: 1, ...o });

test('in front of the listener nothing changes', () => {
  assert.equal(at({ hidden: false }), 'retry');
  assert.equal(at({ hidden: false, streak: 9 }), 'retry');
});

test('on the embed there is no point skipping — it cannot play in the background either', () => {
  assert.equal(at({ backgroundEngine: false }), 'retry');
});

test('a queue of one has nowhere to skip to', () => {
  assert.equal(at({ queueLength: 1 }), 'retry');
});

test('hidden, a track that will not play is passed over', () => {
  assert.equal(at({ streak: 1 }), 'skip');
  assert.equal(at({ streak: 9 }), 'skip');
});

test('one sweep of the queue, then stop rather than spin', () => {
  // Ten tracks, ten failures: every one has been tried, so there is nothing
  // left to find and looping again would just do it all over.
  assert.equal(at({ queueLength: 10, streak: 10 }), 'stop');
  assert.equal(at({ queueLength: 10, streak: 11 }), 'stop');
});

test('the sweep is longer than the old six-in-a-row give-up', () => {
  // The point of the change: a 16-track list with 7 bad tracks used to stop at
  // the sixth and never reach the playable ones behind them.
  assert.equal(at({ queueLength: 16, streak: 7 }), 'skip');
});

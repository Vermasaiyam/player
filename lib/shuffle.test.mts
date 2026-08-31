import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shufflePick, resetShuffle } from './shuffle.ts';

const none = () => false;

test('shuffle plays every song once before any repeat', () => {
  resetShuffle();
  const N = 6;
  let cur = 0;
  const seen = new Set<number>([0]);
  // One full cycle: N-1 picks should cover every OTHER index exactly once.
  for (let k = 0; k < N - 1; k++) {
    cur = shufflePick(N, cur, none, 'sig');
    assert.ok(!seen.has(cur), `repeat before the cycle finished: ${cur}`);
    seen.add(cur);
  }
  assert.equal(seen.size, N, 'every song was served once');
});

test('never returns the current index', () => {
  resetShuffle();
  let cur = 3;
  for (let k = 0; k < 50; k++) {
    const next = shufflePick(8, cur, none, 'sig');
    assert.notEqual(next, cur);
    cur = next;
  }
});

test('a new queue signature starts a fresh cycle', () => {
  resetShuffle();
  shufflePick(4, 0, none, 'a');
  shufflePick(4, 1, none, 'a');
  // Switching signature must not carry the old bag over — with only 2 songs
  // and a fresh cycle, the pick is forced to the other index.
  const pick = shufflePick(2, 0, none, 'b');
  assert.equal(pick, 1);
});

test('skips missing tracks', () => {
  resetShuffle();
  const missing = (i: number) => i === 2 || i === 3;
  for (let k = 0; k < 20; k++) {
    const pick = shufflePick(4, 0, missing, 'sig');
    assert.equal(pick, 1, 'only index 1 is playable besides current');
  }
});

test('shuffleExhausted: true only after a full pass, reset by a new signature', async () => {
  const { shuffleExhausted, recycleShuffle } = await import('./shuffle.ts');
  resetShuffle();
  const N = 4;
  let cur = 0;
  assert.equal(shuffleExhausted(N, cur, none, 'sig'), false, 'fresh bag is not exhausted');
  // Serve the whole pass.
  for (let k = 0; k < N - 1; k++) cur = shufflePick(N, cur, none, 'sig');
  assert.equal(shuffleExhausted(N, cur, none, 'sig'), true, 'exhausted after every song served');
  // A new queue signature is never exhausted (a full pass lies ahead).
  assert.equal(shuffleExhausted(2, 0, none, 'other'), false);
  // recycle starts a fresh pass, so it's no longer exhausted.
  resetShuffle();
  cur = 0;
  for (let k = 0; k < N - 1; k++) cur = shufflePick(N, cur, none, 'sig');
  recycleShuffle(cur);
  assert.equal(shuffleExhausted(N, cur, none, 'sig'), false, 'recycle opens a fresh pass');
});

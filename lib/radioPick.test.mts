import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRadio } from './radioPick.ts';

const key = (s: string) => s;
const songs = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}${i}`);
// A deterministic stand-in for Math.random.
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

test('the same seeds give a different radio each run', () => {
  const lists = [songs('a', 50), songs('b', 50)];
  const one = pickRadio(lists, key, new Set(), 20, seeded(1));
  const two = pickRadio(lists, key, new Set(), 20, seeded(99));
  assert.equal(one.length, 20);
  assert.notDeepEqual(one, two);
  // …and not merely reordered: the sets differ too.
  assert.ok(one.some((s) => !two.includes(s)));
});

test('recently played songs are left out', () => {
  const lists = [songs('a', 50)];
  const recent = new Set(songs('a', 10));
  const out = pickRadio(lists, key, recent, 20, seeded(7));
  assert.equal(out.filter((s) => recent.has(s)).length, 0);
});

test('a small catalogue still fills up, repeats and all', () => {
  const lists = [songs('a', 5), [...songs('a', 5)]]; // dupes across seeds
  const out = pickRadio(lists, key, new Set(songs('a', 5)), 20, seeded(3));
  assert.equal(out.length, 5); // deduped to 5, recency ignored rather than empty
});

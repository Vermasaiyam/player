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

// A song is "<artist>:<n>" so the artist is readable straight off the item.
const byArtists = (names: string[], each: number) =>
  names.map((a) => Array.from({ length: each }, (_, i) => `${a}:${i}`));
const artistOf = (s: string) => s.split(':')[0];

test('a song they walked out of never comes back', () => {
  const skipped = new Set(songs('a', 10));
  const out = pickRadio([songs('a', 50)], key, new Set(), 20, seeded(7), { skipped });
  assert.equal(out.length, 20);
  assert.equal(out.filter((s) => skipped.has(s)).length, 0);
});

test('a skip outranks "fill the radio" — a thin pool stays short, not wrong', () => {
  const all = songs('a', 6);
  const skipped = new Set(all.slice(0, 4));
  const out = pickRadio([all], key, new Set(), 20, seeded(3), { skipped });
  assert.equal(out.length, 2);
  assert.equal(out.filter((s) => skipped.has(s)).length, 0);
});

test('the same artist never plays twice in a row', () => {
  const out = pickRadio(byArtists(['A', 'B', 'C', 'D'], 20), key, new Set(), 20, seeded(5), {
    artistOf,
  });
  assert.equal(out.length, 20);
  for (let i = 1; i < out.length; i++) {
    assert.notEqual(artistOf(out[i]), artistOf(out[i - 1]), `position ${i} repeats the artist`);
  }
});

test('no artist takes over a station with plenty of voices', () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const out = pickRadio(byArtists(names, 20), key, new Set(), 20, seeded(11), { artistOf });
  const per = new Map<string, number>();
  for (const s of out) per.set(artistOf(s), (per.get(artistOf(s)) ?? 0) + 1);
  assert.ok([...per.values()].every((n) => n <= 3), `${[...per]}`);
});

test('four voices share twenty slots evenly rather than running short', () => {
  const out = pickRadio(byArtists(['A', 'B', 'C', 'D'], 20), key, new Set(), 20, seeded(11), {
    artistOf,
  });
  assert.equal(out.length, 20);
  const per = new Map<string, number>();
  for (const s of out) per.set(artistOf(s), (per.get(artistOf(s)) ?? 0) + 1);
  // An even share would be five each, and the last slot or two can go over it:
  // when the only artist still under the share is the one just played, the
  // no-repeat rule wins and somebody else gets an extra song. That is the
  // right trade — a repeated artist is what a listener actually notices.
  assert.ok([...per.values()].every((n) => n <= 6), `${[...per]}`);
});

test('spacing gives way rather than handing back a short radio', () => {
  const out = pickRadio([songs('a', 50)], key, new Set(), 20, seeded(2), {
    artistOf: () => 'A',
  });
  assert.equal(out.length, 20);
});

test('a quarter of the radio goes to somebody they have not played', () => {
  const out = pickRadio(
    byArtists(['Known1', 'Known2', 'New1', 'New2'], 20),
    key,
    new Set(),
    20,
    seeded(4),
    { artistOf, known: new Set(['Known1', 'Known2']) },
  );
  assert.ok(out.filter((s) => artistOf(s).startsWith('New')).length >= 5);
});

test('with no history nobody is "known", so nothing is forced', () => {
  const out = pickRadio(byArtists(['A', 'B'], 20), key, new Set(), 20, seeded(8), {
    artistOf,
    known: new Set(),
  });
  assert.equal(out.length, 20);
});

test('a small catalogue still fills up, repeats and all', () => {
  const lists = [songs('a', 5), [...songs('a', 5)]]; // dupes across seeds
  const out = pickRadio(lists, key, new Set(songs('a', 5)), 20, seeded(3));
  assert.equal(out.length, 5); // deduped to 5, recency ignored rather than empty
});

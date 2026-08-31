import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SONGS_HISTORY_MAX,
  SONGS_TOMB_MAX,
  laterLike,
  mergeSongMaps,
  newer,
  recentSongs,
  trimSongs,
  type SongEntry,
} from './songsMerge.ts';

const map = (...es: SongEntry[]): Record<string, SongEntry> =>
  Object.fromEntries(es.map((e) => [e.v, e]));

test('newer / laterLike pick the more recent action', () => {
  assert.equal(newer(1, 2), 2);
  assert.equal(newer(undefined, 5), 5);
  assert.equal(newer(5, undefined), 5);
  // laterLike keeps the larger magnitude, sign and all → an unlike out-votes an
  // older like.
  assert.equal(laterLike(1000, -2000), -2000);
  assert.equal(laterLike(-1000, 2000), 2000);
  assert.equal(laterLike(-3000, 1000), -3000);
});

test('a later unlike wins over an earlier like across devices', () => {
  const local = map({ v: 'a', t: 'A', l: 1000 }); // liked at 1000
  const merged = mergeSongMaps(local, [{ v: 'a', t: 'A', l: -2000 }]); // unliked later
  assert.equal(merged.a.l, -2000);
});

test('a later like wins over an earlier unlike across devices', () => {
  const local = map({ v: 'a', t: 'A', l: -1000 });
  const merged = mergeSongMaps(local, [{ v: 'a', t: 'A', l: 2000 }]);
  assert.equal(merged.a.l, 2000);
});

test('removal tombstone hides from history until a newer play restores it', () => {
  // played at 100, removed at 200 → not recent.
  const removed = map({ v: 'a', t: 'A', p: 100, r: 200 });
  assert.equal(recentSongs(removed).length, 0);
  // a play at 300 (newer than the removal) brings it back.
  const replayed = mergeSongMaps(removed, [{ v: 'a', t: 'A', p: 300 }]);
  assert.equal(recentSongs(replayed).length, 1);
});

test('merge keeps the later removal, so a remote removal takes locally', () => {
  const local = map({ v: 'a', t: 'A', p: 100 }); // in history locally
  const merged = mergeSongMaps(local, [{ v: 'a', t: 'A', p: 100, r: 500 }]);
  assert.equal(merged.a.r, 500);
  assert.equal(recentSongs(merged).length, 0);
});

test('trimSongs keeps every currently-liked song regardless of count', () => {
  const songs: Record<string, SongEntry> = {};
  for (let i = 0; i < SONGS_HISTORY_MAX + 200; i++) {
    songs[`l${i}`] = { v: `l${i}`, t: `L${i}`, l: 1000 + i }; // all liked, no play
  }
  const kept = trimSongs(songs);
  assert.equal(Object.keys(kept).length, SONGS_HISTORY_MAX + 200);
});

test('trimSongs caps play history at SONGS_HISTORY_MAX, newest kept', () => {
  const songs: Record<string, SongEntry> = {};
  for (let i = 0; i < SONGS_HISTORY_MAX + 50; i++) {
    songs[`p${i}`] = { v: `p${i}`, t: `P${i}`, p: 1000 + i }; // p grows → newer
  }
  const kept = trimSongs(songs);
  const recents = recentSongs(kept);
  assert.equal(recents.length, SONGS_HISTORY_MAX);
  assert.equal(recents[0].v, `p${SONGS_HISTORY_MAX + 49}`); // newest survives
  assert.ok(!kept['p0']); // oldest evicted
});

test('trimSongs caps tombstones at SONGS_TOMB_MAX, newest kept', () => {
  const songs: Record<string, SongEntry> = {};
  // Pure unlike tombstones (negative l, no play) — nothing else retains them.
  for (let i = 0; i < SONGS_TOMB_MAX + 100; i++) {
    songs[`u${i}`] = { v: `u${i}`, t: `U${i}`, l: -(1000 + i) };
  }
  const kept = trimSongs(songs);
  assert.equal(Object.keys(kept).length, SONGS_TOMB_MAX);
  assert.ok(kept[`u${SONGS_TOMB_MAX + 99}`]); // newest unlike survives
  assert.ok(!kept['u0']); // oldest unlike GC'd
});

test('a tombstone also kept as liked/history does not count against the tomb cap', () => {
  const songs: Record<string, SongEntry> = {};
  // A song both removed AND currently liked stays via the liked path.
  songs['x'] = { v: 'x', t: 'X', l: 5000, r: 4000 };
  for (let i = 0; i < SONGS_TOMB_MAX + 10; i++) {
    songs[`u${i}`] = { v: `u${i}`, t: `U${i}`, l: -(1000 + i) };
  }
  const kept = trimSongs(songs);
  assert.ok(kept['x']); // liked, retained
  // x didn't consume a tomb slot → still SONGS_TOMB_MAX unlikes kept.
  const unlikes = Object.keys(kept).filter((k) => k.startsWith('u'));
  assert.equal(unlikes.length, SONGS_TOMB_MAX);
});

test('mergeSongs preserves title/art from whichever side has it', () => {
  const local = map({ v: 'a', t: 'A', p: 100 });
  const merged = mergeSongMaps(local, [{ v: 'a', t: '', a: 'Artist', u: 'art.jpg', p: 50 }]);
  assert.equal(merged.a.t, 'A'); // local title kept
  assert.equal(merged.a.a, 'Artist'); // remote artist filled in
  assert.equal(merged.a.u, 'art.jpg');
  assert.equal(merged.a.p, 100); // newer play kept
});

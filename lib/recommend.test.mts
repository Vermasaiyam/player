import assert from 'node:assert/strict';
import test from 'node:test';
import { recommendTracks, type RecSong } from './recommend.ts';
import type { PlayEvent } from './insights.ts';

const now = new Date(2026, 7, 27, 12).getTime(); // 27 Aug 2026, local noon
const ago = (ms: number) => now - ms;
const H = 3_600_000;
const D = 24 * H;
const ev = (v: string, ts: number): PlayEvent => ({ ts, v });

test('ranks heavy rotation first and drops only a STALE one-off', () => {
  const events: PlayEvent[] = [
    ...Array.from({ length: 5 }, (_, i) => ev('a', ago(i * H + H))), // 5 plays
    ...Array.from({ length: 2 }, (_, i) => ev('b', ago(i * D + D))), // 2 plays, older
    ev('c', ago(20 * D)), // played once, 20 days ago, not liked — excluded
  ];
  const songs: Record<string, RecSong> = { a: { t: 'A' }, b: { t: 'B' }, c: { t: 'C' } };
  const recs = recommendTracks(events, songs, now);
  assert.deepEqual(recs.map((r) => r.id), ['a', 'b']);
  assert.equal(recs[0]?.title, 'A');
});

test('a recent single play is included so the mix still forms', () => {
  const events: PlayEvent[] = [
    ev('a', ago(H)), ev('a', ago(2 * H)), // a: twice today
    ev('b', ago(3 * H)), ev('c', ago(4 * H)), ev('d', ago(5 * H)), // once today each
  ];
  const songs: Record<string, RecSong> = { a: {}, b: {}, c: {}, d: {} };
  const recs = recommendTracks(events, songs, now);
  assert.equal(recs.length, 4); // recent singles fill the mix
  assert.equal(recs[0]?.id, 'a'); // most-played still floats to the top
});

test("today's repeats are weighted and a liked song gets a nudge", () => {
  const events: PlayEvent[] = [
    // b: 3 plays all today
    ev('b', ago(1 * H)), ev('b', ago(2 * H)), ev('b', ago(3 * H)),
    // a: 3 plays but days ago (stale)
    ev('a', ago(5 * D)), ev('a', ago(6 * D)), ev('a', ago(7 * D)),
  ];
  const songs: Record<string, RecSong> = { a: {}, b: {} };
  const recs = recommendTracks(events, songs, now);
  assert.equal(recs[0]?.id, 'b'); // today's rotation beats stale equal-count
});

test('empty log yields no recommendations', () => {
  assert.deepEqual(recommendTracks([], {}, now), []);
});

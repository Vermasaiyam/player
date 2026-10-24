import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildTasteProfile,
  isCooled,
  listened,
  tasteScore,
  topTasteArtists,
  type LoggedPlay,
} from './tasteProfile.ts';

// The real identity helpers, copied in rather than imported so this test runs
// standalone: lib/format's artistNames splits a credit on commas/&/feat, and
// songTitleKey lowercases and strips the bracketed tail.
const namesOf = (credit?: string | null) =>
  (credit ?? '')
    .split(/,|&|feat\.?|ft\.?|\bwith\b/i)
    .map((n) => n.trim())
    .filter(Boolean);
const keyOf = (title: string) => title.trim().toLowerCase();
const build = (events: LoggedPlay[], opts: Record<string, unknown> = {}) =>
  buildTasteProfile(events, { namesOf, keyOf, nowMs: NOW, ...opts });

const NOW = 1700000000000;
const DAY = 86400000;

/** A play `ageDays` old. `heard`/`length` in seconds; heard undefined = an
 *  event from before the app measured listening. */
const play = (
  a: string,
  { t = 'song', ageDays = 0, heard, length = 200 }: {
    t?: string;
    ageDays?: number;
    heard?: number;
    length?: number;
  } = {},
): LoggedPlay => ({
  ts: NOW - ageDays * DAY,
  v: `${a}-${t}`,
  t,
  a,
  ...(heard == null ? {} : { ms: heard * 1000, d: length * 1000 }),
});

test('playing a song through is positive, walking out is negative', () => {
  assert.ok(tasteScore(build([play('Arijit', { heard: 180 })]), 'Arijit') > 0);
  assert.ok(tasteScore(build([play('Badshah', { heard: 4 })]), 'Badshah') < 0);
});

test('half a minute counts, and so does half the song', () => {
  assert.equal(listened(play('A', { heard: 31, length: 600 })), true);
  assert.equal(listened(play('A', { heard: 25, length: 600 })), false);
  assert.equal(listened(play('A', { heard: 16, length: 30 })), true);
  assert.equal(listened(play('A')), null);
});

test('a play from before this existed still counts, just less', () => {
  const old = tasteScore(build([play('A')]), 'A');
  const heard = tasteScore(build([play('A', { heard: 180 })]), 'A');
  assert.ok(old > 0 && old < heard);
});

test('one bad tap cannot outweigh a week of listening', () => {
  const events = [
    ...Array.from({ length: 7 }, (_, i) => play('Arijit', { t: `s${i}`, ageDays: i, heard: 200 })),
    play('Arijit', { t: 'bad', heard: 3 }),
  ];
  const p = build(events);
  assert.ok(tasteScore(p, 'Arijit') > 0);
  assert.equal(isCooled(p, 'Arijit'), false);
});

test('an artist skipped again and again stops being seeded', () => {
  const events = Array.from({ length: 4 }, (_, i) => play('Noise', { t: `n${i}`, ageDays: i, heard: 3 }));
  const p = build(events);
  assert.equal(isCooled(p, 'Noise'), true);
  assert.ok(!topTasteArtists(p).includes('Noise'));
});

test('three skips with real listens between them is not a verdict', () => {
  const events = [
    ...Array.from({ length: 3 }, (_, i) => play('Mix', { t: `x${i}`, heard: 3 })),
    ...Array.from({ length: 6 }, (_, i) => play('Mix', { t: `y${i}`, ageDays: i, heard: 200 })),
  ];
  assert.equal(isCooled(build(events), 'Mix'), false);
});

test('a song sat through once, or liked, is never a skipped song', () => {
  const both = build([play('A', { t: 'Kesariya', heard: 2 }), play('A', { t: 'Kesariya', heard: 200 })]);
  assert.equal(both.skippedSongs.size, 0);

  const liked = build([play('A', { t: 'Kesariya', heard: 2 })], {
    likedSongKeys: new Set(['kesariya']),
  });
  assert.equal(liked.skippedSongs.size, 0);

  const plain = build([play('A', { t: 'Thump', heard: 2 })]);
  assert.ok(plain.skippedSongs.has('thump'));
});

test('this month outweighs last year', () => {
  const p = build([
    play('Fresh', { heard: 200 }),
    ...Array.from({ length: 3 }, (_, i) => play('Stale', { t: `s${i}`, ageDays: 200, heard: 200 })),
  ]);
  assert.equal(topTasteArtists(p)[0], 'Fresh');
});

test('a like counts for more than a listen, and does not fade', () => {
  const liked = build([], { likedArtists: ['Shreya Ghoshal'] });
  const played = build([play('Shreya Ghoshal', { heard: 200 })]);
  assert.ok(tasteScore(liked, 'Shreya Ghoshal') > tasteScore(played, 'Shreya Ghoshal'));
});

test('a shared credit counts for both singers, not for the joined string', () => {
  const p = build([play('Arijit Singh, Shreya Ghoshal', { heard: 200 })]);
  assert.ok(tasteScore(p, 'Arijit Singh') > 0);
  assert.ok(tasteScore(p, 'Shreya Ghoshal') > 0);
  assert.equal(p.artists.has('Arijit Singh, Shreya Ghoshal'), false);
});

test("a device with tomorrow's clock does not outrank today", () => {
  const p = build([play('Future', { ageDays: -30, heard: 200 }), play('Today', { heard: 200 })]);
  assert.ok(Math.abs(tasteScore(p, 'Future') - tasteScore(p, 'Today')) < 0.0001);
});

test('nothing listened to is an empty profile, not an opinion', () => {
  const p = build([]);
  assert.equal(p.artists.size, 0);
  assert.deepEqual(topTasteArtists(p), []);
  assert.equal(isCooled(p, 'anyone'), false);
});

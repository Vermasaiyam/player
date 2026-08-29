import assert from 'node:assert/strict';
import test from 'node:test';
import { computeInsights, humanTime, type InsightsSong } from './insights.ts';

const now = new Date(2026, 7, 26, 12); // 26 Aug 2026, local noon
const ago = (ms: number) => now.getTime() - ms;
const H = 3_600_000;
const D = 24 * H;
const song = (v: string, a: string, o: { p?: number; l?: number } = {}): InsightsSong => ({
  v, t: v, a, p: o.p, l: o.l,
});

test('all-time headline figures come straight from stats', () => {
  const s = computeInsights([], { songs: 42, seconds: 3600, days: 7, since: 0 }, 'all', now);
  assert.equal(s.allTimeSongs, 42);
  assert.equal(s.allTimeSeconds, 3600);
  assert.equal(s.isEmpty, false);
  assert.equal(computeInsights([], { songs: 0, seconds: 0, days: 0, since: 0 }, 'all', now).isEmpty, true);
});

test('top artists rank by distinct songs played in the range', () => {
  const s = computeInsights(
    [song('a', 'Arijit Singh', { p: ago(H) }), song('b', 'Arijit Singh', { p: ago(2 * H) }), song('c', 'The Weeknd', { p: ago(3 * H) })],
    { songs: 0, seconds: 0, days: 0, since: 0 },
    'all',
    now,
  );
  assert.equal(s.topArtists[0]?.artist, 'Arijit Singh');
  assert.equal(s.topArtists[0]?.songs, 2);
  assert.equal(s.uniqueArtists, 2);
});

test('a range excludes plays before its window', () => {
  const s = computeInsights(
    [song('today', 'A', { p: ago(2 * H) }), song('old', 'B', { p: ago(8 * D) })],
    { songs: 0, seconds: 0, days: 0, since: 0 },
    'today',
    now,
  );
  assert.equal(s.songsInRange, 1);
  assert.equal(s.recentlyPlayed[0]?.v, 'today');
});

test('liked count uses the signed like time: positive and in range only', () => {
  const s = computeInsights(
    [song('x', 'A', { l: ago(H) }), song('y', 'B', { l: -ago(H) }), song('z', 'C', { l: ago(40 * D) })],
    { songs: 0, seconds: 0, days: 0, since: 0 },
    'month',
    now,
  );
  assert.equal(s.likedCount, 1); // x only: y is an unlike, z is older than a month
});

test('play events give true counts, hours and sessions', () => {
  const at = (h: number, m = 0) => new Date(2026, 7, 26, h, m).getTime();
  const events = [
    { ts: at(9), v: 'a', t: 'Song A', a: 'Arijit' },
    { ts: at(9, 4), v: 'b', t: 'Song B', a: 'Arijit' },
    { ts: at(22), v: 'a', t: 'Song A', a: 'Arijit' }, // 13h later → new session
  ];
  const s = computeInsights([], { songs: 0, seconds: 0, days: 0, since: 0 }, 'all', now, events);
  const p = s.plays!;
  assert.equal(p.plays, 3);
  assert.equal(p.topSongs[0]?.videoId, 'a');
  assert.equal(p.topSongs[0]?.count, 2);
  assert.equal(p.topArtists[0]?.artist, 'Arijit');
  assert.equal(p.topArtists[0]?.songs, 3); // true play count
  assert.equal(p.hourly[9], 2);
  assert.equal(p.hourly[22], 1);
  assert.equal(p.sessions, 2);
  assert.equal(p.favoriteHour, 9);
  assert.equal(p.discoveries, 2); // two distinct songs first-seen (a, b)
  assert.equal(p.currentStreak, 1); // all plays are today
  assert.equal(p.longestStreak, 1);

  // Biggest listening day: all three plays are Aug 26. Durations = 4m (a→b),
  // 8m (b's 13h gap capped), 3.5m (a, the last play) = 15.5m → 15.
  assert.equal(p.longestDayMs, new Date(2026, 7, 26).getTime());
  assert.equal(p.longestDayMinutes, 15);
  // Minutes ≠ plays: 'a' was played more, but 'b' holds the 8-min capped gap,
  // so by TIME 'b' is the most-listened.
  assert.equal(p.topByMinutes[0]?.videoId, 'b');
});

test('streaks count consecutive local days, current counts back from today', () => {
  const day = (d: number) => new Date(2026, 7, d, 10).getTime(); // Aug d, 2026
  // 24,25,26 = a 3-day run ending today; 20 = an isolated earlier day.
  const events = [
    { ts: day(20), v: 'x' },
    { ts: day(24), v: 'a' },
    { ts: day(25), v: 'b' },
    { ts: day(26), v: 'c' },
  ];
  const p = computeInsights([], { songs: 0, seconds: 0, days: 0, since: 0 }, 'all', now, events).plays!;
  assert.equal(p.currentStreak, 3); // 24-25-26, today is the 26th
  assert.equal(p.longestStreak, 3);
});

test('no events means null play stats but the rest still computes', () => {
  const s = computeInsights([], { songs: 5, seconds: 60, days: 1, since: 0 }, 'all', now);
  assert.equal(s.plays, null);
  assert.equal(s.allTimeSongs, 5);
});

test('humanTime formats hours and minutes', () => {
  assert.equal(humanTime(3600), '1h 0m');
  assert.equal(humanTime(150), '2m');
  assert.equal(humanTime(0), '0m');
});

test('mergeDeviceStats sums device deltas onto the frozen baseline (no double-count)', async () => {
  const { mergeDeviceStats } = await import('./insights.ts');
  const baseline = { seconds: 3600, songs: 40, days: 5, since: 1000, migratedAt: ago(10 * D) };
  const { stats, events } = mergeDeviceStats(baseline, [
    { dSeconds: 1800, dSongs: 10, since: 900, events: [{ ts: ago(1 * D), v: 'x' }] },
    { dSeconds: 600, dSongs: 4, since: 2000, events: [{ ts: ago(2 * D), v: 'y' }, { ts: ago(1 * D), v: 'z' }] },
  ]);
  // seconds/songs = baseline + both devices' deltas.
  assert.equal(stats.seconds, 3600 + 1800 + 600);
  assert.equal(stats.songs, 40 + 10 + 4);
  // since = earliest across baseline and devices.
  assert.equal(stats.since, 900);
  // days = baseline count + distinct post-baseline event days (3 events on 2 days).
  assert.equal(stats.days, 5 + 2);
  // events unioned across devices for the pattern computation.
  assert.equal(events.length, 3);
});

test('mergeDeviceStats ignores negative deltas and empty devices', async () => {
  const { mergeDeviceStats } = await import('./insights.ts');
  const baseline = { seconds: 100, songs: 2, days: 1, since: 0, migratedAt: ago(D) };
  const { stats } = mergeDeviceStats(baseline, [{ dSeconds: -50, dSongs: -1 }, {}]);
  assert.equal(stats.seconds, 100); // a glitchy negative never subtracts
  assert.equal(stats.songs, 2);
});

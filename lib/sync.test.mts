import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeLibraries, mergeTotals, type MergeableList, type MergeableTotals } from './syncMerge.ts';

/**
 * Merging is the part of syncing that can silently destroy something a listener
 * spent time on — a name they typed, a playlist they kept, a play count. It has
 * no I/O in it precisely so it can be tested here.
 */

const list = (over: Partial<MergeableList> & { list: string }): MergeableList => ({
  title: 'Untitled',
  count: 0,
  savedAt: 1000,
  ...over,
});

test('nothing is lost when a guest device signs in for the first time', () => {
  // Months of local listening, an empty account. Everything must survive.
  const local = [list({ list: 'PL1' }), list({ list: 'PL2' }), list({ list: 'PL3' })];
  const merged = mergeLibraries(local, []);
  assert.equal(merged.length, 3);
  assert.deepEqual(merged.map((l) => l.list).sort(), ['PL1', 'PL2', 'PL3']);
});

test('a second device brings its playlists without dropping this one\'s', () => {
  const merged = mergeLibraries([list({ list: 'PL1' })], [list({ list: 'PL2' })]);
  assert.equal(merged.length, 2);
});

test('the name you typed survives, even on the older copy', () => {
  /**
   * The commonest way a sync loses work: you rename a playlist on your phone,
   * open your laptop where it still has the source's title, and the laptop's
   * copy — being more recently PLAYED — overwrites the name with "Untitled".
   */
  const remote = [list({ list: 'PL1', name: 'Night drive', playedAt: 100 })];
  const local = [list({ list: 'PL1', title: 'My playlist #1', playedAt: 999 })];
  const [merged] = mergeLibraries(local, remote);
  assert.equal(merged.name, 'Night drive');
  assert.equal(merged.title, 'My playlist #1', 'the newer copy still wins on everything else');
});

test('pinning on either device counts as pinned', () => {
  const [a] = mergeLibraries([list({ list: 'PL1', playedAt: 2 })], [list({ list: 'PL1', pinned: true, playedAt: 1 })]);
  assert.equal(a.pinned, true);
  const [b] = mergeLibraries([list({ list: 'PL1', pinned: true, playedAt: 1 })], [list({ list: 'PL1', playedAt: 2 })]);
  assert.equal(b.pinned, true);
});

test('play counts take the higher, and the first-saved date the earlier', () => {
  const [merged] = mergeLibraries(
    [list({ list: 'PL1', plays: 3, savedAt: 5000, playedAt: 9 })],
    [list({ list: 'PL1', plays: 11, savedAt: 200, playedAt: 1 })],
  );
  assert.equal(merged.plays, 11, 'the account knows about listening this device never saw');
  assert.equal(merged.savedAt, 200, 'kept since the earlier of the two');
});

test('merging is stable however the two sides are ordered', () => {
  const a = list({ list: 'PL1', name: 'Mine', plays: 4, playedAt: 50 });
  const b = list({ list: 'PL1', plays: 9, playedAt: 80 });
  const one = mergeLibraries([a], [b])[0];
  const two = mergeLibraries([b], [a])[0];
  assert.deepEqual(one, two);
});

const totals = (over: Partial<MergeableTotals> = {}): MergeableTotals => ({
  songs: 0,
  seconds: 0,
  days: 0,
  lastDay: '',
  lastSong: '',
  since: 0,
  ...over,
});

test('stats never go backwards after signing in elsewhere', () => {
  /**
   * A fresh phone signing into an account with months of listening, and the
   * reverse. Neither may reduce a figure the listener has already seen.
   */
  const heavy = totals({ songs: 900, seconds: 200_000, days: 40, lastDay: '2026-08-15', since: 1000 });
  const fresh = totals({ songs: 2, seconds: 300, days: 1, lastDay: '2026-08-01', since: 9000 });

  const a = mergeTotals(fresh, heavy);
  assert.equal(a.songs, 900);
  assert.equal(a.seconds, 200_000);
  assert.equal(a.days, 40);
  assert.equal(a.lastDay, '2026-08-15');
  assert.equal(a.since, 1000, 'listening since the earlier of the two');

  const b = mergeTotals(heavy, fresh);
  assert.deepEqual(b, a, 'the same however round it is merged');
});

test('an account with no totals yet leaves this device alone', () => {
  const mine = totals({ songs: 12, seconds: 4000, days: 3, lastDay: '2026-08-15', since: 500 });
  assert.deepEqual(mergeTotals(mine, {}), mine);
});

test('since is never zero, even when neither side has one', () => {
  assert.ok(mergeTotals(totals(), {}).since > 0);
});

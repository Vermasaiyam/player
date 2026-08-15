import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeLibraries, mergeTotals, type MergeableList, type MergeableTotals } from './syncMerge.ts';
import { EMPTY_PUSHED, MIN_INTERVAL_MS, orphans, planPush } from './syncPlan.ts';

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

// ── what actually gets written ──────────────────────────────────────────────


const counts = (over = {}) => ({ songs: 5, seconds: 900, days: 2, lastDay: '2026-08-15', ...over });

test('the first push sends everything, and records it', () => {
  const lib = [list({ list: 'PL1' }), list({ list: 'PL2' })];
  const plan = planPush(lib, counts(), EMPTY_PUSHED, 10_000, true);
  assert.equal(plan.writes, 3, 'two playlists plus the user document');
  assert.equal(plan.lists.length, 2);
  assert.ok(plan.totals);
});

test('hiding the tab again writes NOTHING when nothing changed', () => {
  /**
   * The bug this test exists for: the first version rewrote the user document
   * and every playlist on every tab hide. A library of sixty, hidden twenty
   * times, was ~1,220 writes — six per cent of a day's free-tier allowance for
   * a listener who only changed tabs.
   */
  const lib = Array.from({ length: 60 }, (_, i) => list({ list: `PL${i}` }));
  const first = planPush(lib, counts(), EMPTY_PUSHED, 0, true);
  assert.equal(first.writes, 61);

  let pushed = first.next;
  let total = 0;
  for (let hide = 1; hide <= 20; hide++) {
    const plan = planPush(lib, counts(), pushed, hide * 5_000, false);
    total += plan.writes;
    pushed = plan.next;
  }
  assert.equal(total, 0, 'twenty tab hides with no change must cost nothing');
});

test('only the playlist that changed is written', () => {
  const lib = [list({ list: 'PL1' }), list({ list: 'PL2' }), list({ list: 'PL3' })];
  const pushed = planPush(lib, counts(), EMPTY_PUSHED, 0, true).next;

  const changed = [lib[0], { ...lib[1], name: 'Night drive' }, lib[2]];
  const plan = planPush(changed, counts(), pushed, MIN_INTERVAL_MS + 1, false);
  assert.equal(plan.lists.length, 1);
  assert.equal(plan.lists[0].list, 'PL2');
  assert.equal(plan.totals, null, 'unchanged totals are not rewritten');
  assert.equal(plan.writes, 1);
});

test('a change inside the interval waits rather than being lost', () => {
  const lib = [list({ list: 'PL1' })];
  const pushed = planPush(lib, counts(), EMPTY_PUSHED, 0, true).next;

  const changed = [{ ...lib[0], plays: 9 }];
  const early = planPush(changed, counts(), pushed, 5_000, false);
  assert.equal(early.writes, 0, 'too soon');
  assert.deepEqual(early.next, pushed, 'a skipped push must not advance the clock');

  // …and the same change still goes up once the interval has passed. Advancing
  // `at` on the skipped push would have starved it forever under rapid hides.
  const later = planPush(changed, counts(), early.next, MIN_INTERVAL_MS + 1, false);
  assert.equal(later.writes, 1);
});

test('sign-in is never rate limited', () => {
  const lib = [list({ list: 'PL1', name: 'x' })];
  const pushed = planPush([list({ list: 'PL1' })], counts(), EMPTY_PUSHED, 0, true).next;
  assert.equal(planPush(lib, counts(), pushed, 1, true).writes, 1);
});

test('listening alone costs exactly one write', () => {
  const lib = [list({ list: 'PL1' })];
  const pushed = planPush(lib, counts(), EMPTY_PUSHED, 0, true).next;
  const plan = planPush(lib, counts({ songs: 6, seconds: 1200 }), pushed, MIN_INTERVAL_MS + 1, false);
  assert.equal(plan.writes, 1, 'the user document only');
  assert.equal(plan.lists.length, 0);
});

test('a playlist missing from this device is never deleted from the account', () => {
  // It usually means another device has it, or the local cap trimmed it.
  // Deleting on that basis would let one device erase another's collection.
  const pushed = planPush(
    [list({ list: 'PL1' }), list({ list: 'PL2' })], counts(), EMPTY_PUSHED, 0, true,
  ).next;
  assert.deepEqual(orphans(pushed, [list({ list: 'PL1' })]), ['PL2']);
  const plan = planPush([list({ list: 'PL1' })], counts(), pushed, MIN_INTERVAL_MS + 1, false);
  assert.equal(plan.writes, 0, 'and nothing is written to remove it');
});

test('a playlist nobody renamed carries no undefined fields up', () => {
  /**
   * Firestore THROWS on an undefined field value rather than skipping it, and
   * `rememberList` sets `name: entry.name ?? existing?.name` — present and
   * undefined on every playlist nobody has renamed. That one throw took the
   * whole batch with it, so a device with three playlists synced none of them
   * and said nothing.
   */
  const plan = planPush(
    [{ ...list({ list: 'PL1' }), name: undefined, pinned: undefined, seed: undefined }],
    counts(),
    EMPTY_PUSHED,
    0,
    true,
  );
  const sent = plan.lists[0] as Record<string, unknown>;
  assert.deepEqual(
    Object.entries(sent).filter(([, v]) => v === undefined),
    [],
    'no key may be present with an undefined value',
  );
  assert.equal('name' in sent, false, 'an absent name is absent, not undefined');
  assert.equal(sent.list, 'PL1', 'and the real fields still go');
});

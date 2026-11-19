import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeArtists, activeSongs, blockRow, blockedSignature, capTombstones, emptyBlockedLog,
  foldBlocked, liftAll, liftRows, logFromLegacy, MIGRATED_AT, parseRows, type BlockedLog,
} from './blockedSync.ts';

/**
 * THE MERGE RULE IS THE WHOLE FEATURE.
 *
 * Get it wrong in the easy direction — a union — and an unblock silently comes
 * back on the next sync, which is the worst possible failure for a list whose
 * entire job is "never play this again". These tests are the rule.
 */
const log = (songs = [], artists = []): BlockedLog => ({ songs, artists });

test('nothing blocked to begin with', () => {
  const l = emptyBlockedLog();
  assert.deepEqual(activeSongs(l), []);
  assert.deepEqual(activeArtists(l), []);
});

test('a block is positive, an unblock is a negative row and not a deletion', () => {
  const blocked = blockRow([], { k: 'abc', t: 'One', a: 'Arijit Singh' }, 1000);
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].b, 1000);
  assert.deepEqual(activeSongs(log(blocked)), [{ id: 'abc', title: 'One', artist: 'Arijit Singh' }]);

  const lifted = liftRows(blocked, ['abc'], 2000);
  assert.equal(lifted.length, 1, 'the row stays — it is how another device hears about it');
  assert.equal(lifted[0].b, -2000);
  assert.deepEqual(activeSongs(log(lifted)), []);
});

test('blocking something already blocked changes nothing', () => {
  const once = blockRow([], { k: 'abc', t: 'One' }, 1000);
  assert.equal(blockRow(once, { k: 'abc', t: 'One' }, 9999), once);
});

test('a block after an unblock is a fresh, newer block', () => {
  const lifted = liftRows(blockRow([], { k: 'abc', t: 'One' }, 1000), ['abc'], 2000);
  const again = blockRow(lifted, { k: 'abc', t: 'One' }, 3000);
  assert.equal(again.length, 1);
  assert.equal(again[0].b, 3000);
});

test('the more recent decision wins, both ways round', () => {
  const mine = log([{ k: 'abc', t: 'One', b: 5000 }]);

  // An OLDER unblock elsewhere must not undo a newer block here.
  const older = foldBlocked(mine, { songs: [{ k: 'abc', t: 'One', b: -4000 }] });
  assert.equal(older.changed, false);
  assert.equal(activeSongs(older.log).length, 1);

  // A NEWER unblock must.
  const newer = foldBlocked(mine, { songs: [{ k: 'abc', t: 'One', b: -6000 }] });
  assert.equal(newer.changed, true);
  assert.deepEqual(activeSongs(newer.log), []);

  // And a newer block after that puts it back.
  const back = foldBlocked(newer.log, { songs: [{ k: 'abc', t: 'One', b: 7000 }] });
  assert.equal(activeSongs(back.log).length, 1);
});

test('our own copy coming back is not a change, so it causes no write', () => {
  const mine = log(
    [{ k: 'abc', t: 'One', a: 'X', b: 5000 }],
    [{ k: 'honey singh', t: 'Honey Singh', b: 5000 }],
  );
  const round = foldBlocked(mine, { songs: mine.songs, artists: mine.artists });
  assert.equal(round.changed, false);
  assert.equal(blockedSignature(round.log), blockedSignature(mine));
});

test('a tie keeps what is already here', () => {
  const mine = log([{ k: 'abc', t: 'Mine', b: 5000 }]);
  const tie = foldBlocked(mine, { songs: [{ k: 'abc', t: 'Theirs', b: -5000 }] });
  assert.equal(tie.changed, false);
  assert.equal(activeSongs(tie.log)[0].title, 'Mine');
});

test('a row from the account arrives, keys and names intact', () => {
  const got = foldBlocked(emptyBlockedLog(), {
    songs: [{ k: 'q:one|arijit singh', t: 'One', a: 'Arijit Singh', b: 10 }],
    artists: [{ k: 'honey singh', t: 'Honey Singh', b: 10 }],
  });
  assert.equal(got.changed, true);
  assert.deepEqual(activeArtists(got.log), ['Honey Singh']);
  assert.equal(activeSongs(got.log)[0].id, 'q:one|arijit singh');
});

test('junk from the account is dropped, not rendered half-built', () => {
  assert.deepEqual(parseRows('nope'), []);
  assert.deepEqual(parseRows([null, 42, {}, { k: '' }]), []);
  // A row with no timestamp is a block made before timestamps existed.
  assert.deepEqual(parseRows([{ k: 'abc' }]), [{ k: 'abc', t: '', b: MIGRATED_AT }]);
});

test('a migrated block survives, and loses to any later decision', () => {
  const migrated = logFromLegacy([{ id: 'abc', title: 'One', artist: 'X' }], ['Honey Singh']);
  assert.deepEqual(activeArtists(migrated), ['Honey Singh']);
  assert.equal(activeSongs(migrated).length, 1);
  const after = foldBlocked(migrated, { artists: [{ k: 'honey singh', t: 'Honey Singh', b: -2 }] });
  assert.equal(after.changed, true, 'any real timestamp beats a migrated one');
  assert.deepEqual(activeArtists(after.log), []);
});

test('clearing lifts every block and leaves every tombstone', () => {
  const rows = blockRow(blockRow([], { k: 'a', t: 'A' }, 1), { k: 'b', t: 'B' }, 2);
  const cleared = liftAll(rows, 9);
  assert.equal(cleared.length, 2);
  assert.ok(cleared.every((r) => r.b === -9));
  assert.deepEqual(activeSongs(log(cleared)), []);
});

test('tombstones are capped, blocks never are', () => {
  const rows = [
    ...Array.from({ length: 400 }, (_, i) => ({ k: `dead${i}`, t: '', b: -(i + 1) })),
    ...Array.from({ length: 400 }, (_, i) => ({ k: `live${i}`, t: '', b: i + 1 })),
  ];
  const capped = capTombstones(rows, 300);
  assert.equal(capped.filter((r) => r.b < 0).length, 300);
  assert.equal(capped.filter((r) => r.b > 0).length, 400, 'four hundred blocks meant four hundred');
  assert.ok(capped.some((r) => r.k === 'dead399'), 'the newest tombstone is kept');
  assert.ok(!capped.some((r) => r.k === 'dead0'), 'the oldest is dropped');
});

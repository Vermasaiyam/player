import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addToOwn,
  isLikedSong,
  isNameKey,
  newOwnList,
  ownHas,
  removeFromOwn,
  sameSong,
  songArt,
  songEntryKey,
  songKey,
  songTrack,
  OWN_TRACK_MAX,
} from './ownLists.ts';

/**
 * The same song arriving twice is the whole difficulty with a playlist you
 * build yourself: it comes from a queue, from history, from a search, and it
 * does not look the same in each.
 */

const list = () => newOwnList('Evening', 1_700_000_000_000, 0.123456);

test('a new list starts empty and is its own kind', () => {
  const l = list();
  assert.equal(l.source, 'own');
  assert.deepEqual(l.tracks, []);
  assert.equal(l.count, 0);
  assert.match(l.list, /^own:/);
  assert.equal(l.title, 'Evening');
});

test('an unnamed list still gets a name', () => {
  assert.equal(newOwnList('   ').title, 'New playlist');
});

test('the same video id is the same song', () => {
  assert.ok(sameSong({ id: 'abc', title: 'One' }, { id: 'abc', title: 'Something else' }));
  assert.ok(!sameSong({ id: 'abc', title: 'One' }, { id: 'xyz', title: 'One' }));
});

test('without an id, the title AND the artist have to agree', () => {
  assert.ok(sameSong({ title: 'Kesariya', artist: 'Arijit Singh' }, { title: 'kesariya!', artist: 'ARIJIT SINGH' }));
  // A cover shares the title and nothing else. Matching on the title alone
  // would silently swallow it as a duplicate of the original.
  assert.ok(!sameSong({ title: 'Kesariya', artist: 'Arijit Singh' }, { title: 'Kesariya', artist: 'Someone Else' }));
});

test('one side knowing the artist and the other not is NOT a match', () => {
  // A same-titled song by a different artist often arrives with no artist (a
  // history row). Matching it against a known-artist track would merge the two —
  // adding one is refused as a duplicate, removing one removes the wrong one.
  assert.ok(!sameSong({ title: 'Kesariya', artist: 'Arijit Singh' }, { title: 'Kesariya' }));
  // With NEITHER side knowing the artist, a shared title is all there is to go on.
  assert.ok(sameSong({ title: 'Kesariya' }, { title: 'kesariya!' }));
});

test('adding the same song twice leaves one of it', () => {
  const first = addToOwn(list(), { id: 'abc', title: 'Kesariya', artist: 'Arijit Singh' });
  assert.equal(first.outcome, 'added');
  const again = addToOwn(first.list, { id: 'abc', title: 'Kesariya', artist: 'Arijit Singh' });
  assert.equal(again.outcome, 'duplicate');
  assert.equal(again.list.tracks?.length, 1);
});

test('the same song from a queue and from an import is one song', () => {
  // The import entry has no video id yet; the queue entry does.
  const withId = addToOwn(list(), { id: 'abc', title: 'Kesariya', artist: 'Arijit Singh' });
  const noId = addToOwn(withId.list, { title: 'Kesariya', artist: 'Arijit Singh' });
  assert.equal(noId.outcome, 'duplicate');
  assert.equal(noId.list.tracks?.length, 1);
});

test('adding never mutates the list it was given', () => {
  // The store holds these; a mutated array does not re-render.
  const l = list();
  const after = addToOwn(l, { id: 'abc', title: 'One' });
  assert.equal(l.tracks?.length, 0);
  assert.equal(after.list.tracks?.length, 1);
  assert.notEqual(after.list, l);
});

test('count follows the songs, both ways', () => {
  const one = addToOwn(list(), { id: 'a', title: 'A' }).list;
  const two = addToOwn(one, { id: 'b', title: 'B' }).list;
  assert.equal(two.count, 2);
  assert.equal(removeFromOwn(two, { id: 'a', title: 'A' }).count, 1);
});

test('a full list says so rather than silently dropping the song', () => {
  let l = list();
  for (let i = 0; i < OWN_TRACK_MAX; i++) l = addToOwn(l, { id: `v${i}`, title: `T${i}` }).list;
  const over = addToOwn(l, { id: 'one-too-many', title: 'Late' });
  assert.equal(over.outcome, 'full');
  assert.equal(over.list.tracks?.length, OWN_TRACK_MAX);
});

test('ownHas is what ticks the box in the picker', () => {
  const l = addToOwn(list(), { id: 'abc', title: 'Kesariya' }).list;
  assert.ok(ownHas(l, { id: 'abc', title: 'Kesariya' }));
  assert.ok(!ownHas(l, { id: 'zzz', title: 'Other' }));
});

test('a queue merge dedupes by song, not by whichever key each side happens to have', () => {
  // The case a merge is FOR. The same song met in a YouTube list knows its
  // video id; arriving from a Spotify import it knows only a title and an
  // artist until the queue reaches it. Keyed on `id ?? query ?? title` those
  // are two different strings, and every overlapping song came through twice.
  const fromYouTube = { id: 'abc', title: 'Tum Se Hi', artist: 'Mohit Chauhan' };
  const fromSpotify = { title: 'Tum Se Hi', artist: 'Mohit Chauhan' };
  assert.equal(sameSong(fromYouTube, fromSpotify), true);

  // And still never the title alone: a cover shares it, and swallowing a cover
  // as a duplicate of the song it covers is its own bug.
  assert.equal(sameSong(fromSpotify, { title: 'Tum Se Hi', artist: 'Someone Else' }), false);

  // A queue entry may have no title at all yet. That is not a match for
  // everything.
  assert.equal(sameSong({ id: 'abc' }, { title: 'Tum Se Hi' }), false);
});

/**
 * A catalogue song has no video id until something resolves one, and on the
 * phone that search is often refused outright. Both the play and the like used
 * to be dropped on the floor — the "it isn't in my history / the heart does
 * nothing" report. They file under the song's name instead.
 */
test('a song with no id still has a key, and it is never a video id', () => {
  assert.equal(songKey({ id: 'abc' }), 'abc');
  assert.equal(songKey({ title: 'Kesariya', artist: 'Arijit Singh' }), 'q:kesariya|arijit singh');
  assert.equal(songKey({ title: '  Kesariya!  ' }), 'q:kesariya');
  assert.equal(songKey({}), null); // nothing to file it under
  assert.equal(isNameKey('q:kesariya'), true);
  assert.equal(isNameKey('dQw4w9WgXcQ'), false);
});

test('one song, one entry — whichever way it arrives', () => {
  const named = { title: 'Kesariya', artist: 'Arijit Singh' };
  const withId = { id: 'abc', ...named };

  // Liked before an id was known, then played once one resolved.
  const stored = { 'q:kesariya|arijit singh': { t: 'Kesariya', a: 'Arijit Singh', l: 1 } };
  assert.equal(songEntryKey(stored, withId), 'q:kesariya|arijit singh');

  // And the other way round: played with an id, met again without one.
  const byId = { abc: { t: 'Kesariya', a: 'Arijit Singh', l: 1 } };
  assert.equal(songEntryKey(byId, named), 'abc');
  assert.equal(isLikedSong(byId, named), true);

  // Two songs that share a title are still two songs.
  assert.equal(songEntryKey(byId, { title: 'Kesariya', artist: 'Someone Else' }), 'q:kesariya|someone else');
  assert.equal(isLikedSong(byId, { title: 'Kesariya', artist: 'Someone Else' }), false);
});

test('a stored song is playable, and a name key never reaches the player', () => {
  assert.deepEqual(songTrack({ v: 'abc', t: 'Kesariya', a: 'Arijit Singh' }), {
    id: 'abc',
    title: 'Kesariya',
    artist: 'Arijit Singh',
  });
  assert.deepEqual(songTrack({ v: 'q:kesariya', t: 'Kesariya' }), { title: 'Kesariya' });
  assert.equal(songArt({ v: 'abc' }), 'https://i.ytimg.com/vi/abc/mqdefault.jpg');
  assert.equal(songArt({ v: 'q:kesariya' }), ''); // not a video — no thumbnail to ask for
  assert.equal(songArt({ v: 'q:kesariya', u: 'https://art' }), 'https://art');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockReason, isBlockedTrack, nextAllowedIndex, withoutBlocked, artistKey } from './blocked.ts';

const song = (id: string, title = 'Song', artist = '') => ({ id, title, artist });

test('nothing blocked lets everything play', () => {
  assert.equal(isBlockedTrack({ id: 'a1', artist: 'Arijit Singh' }, [], []), false);
});

test('a blocked song blocks only that song', () => {
  const blocked = [song('a1')];
  assert.equal(isBlockedTrack({ id: 'a1', artist: 'Arijit Singh' }, blocked, []), true);
  assert.equal(isBlockedTrack({ id: 'a2', artist: 'Arijit Singh' }, blocked, []), false);
});

test('a blocked artist blocks every song credited to them', () => {
  assert.equal(isBlockedTrack({ id: 'a1', artist: 'Arijit Singh' }, [], ['Arijit Singh']), true);
  assert.equal(isBlockedTrack({ id: 'a2', artist: 'Someone Else' }, [], ['Arijit Singh']), false);
});

// "Arijit Singh, Pritam" is two artists. Blocking one must not depend on who
// else is on the credit — the app's twin test says the same.
test('a name anywhere in the credit is enough', () => {
  const a = ['Pritam'];
  assert.equal(isBlockedTrack({ artist: 'Arijit Singh, Pritam' }, [], a), true);
  assert.equal(isBlockedTrack({ artist: 'Pritam & Shreya Ghoshal' }, [], a), true);
  assert.equal(isBlockedTrack({ artist: 'Arijit Singh feat. Pritam' }, [], a), true);
});

test('case and padding do not matter', () => {
  assert.equal(artistKey('  ARIJIT singh '), 'arijit singh');
  assert.equal(isBlockedTrack({ artist: 'Arijit Singh' }, [], ['  ARIJIT singh ']), true);
});

// No fuzzy matching on purpose: hiding songs the listener never chose to hide
// is worse than making them block a second spelling.
test('a different name is a different artist', () => {
  assert.equal(isBlockedTrack({ artist: 'Yo Yo Honey Singh' }, [], ['Honey Singh']), false);
});

test('a track with no id is not matched by a song block', () => {
  assert.equal(isBlockedTrack({ artist: 'X' }, [song('a1')], []), false);
});

test('withoutBlocked drops them from a queue being built', () => {
  const tracks = [
    { id: 'a1', artist: 'Blocked One' },
    { id: 'a2', artist: 'Fine' },
    { id: 'a3', artist: 'Blocked One' },
  ];
  const left = withoutBlocked(tracks, [], ['Blocked One']);
  assert.deepEqual(left.map((t) => t.id), ['a2']);
});

test('withoutBlocked returns a copy, never the same array', () => {
  const tracks = [{ id: 'a1' }];
  assert.notEqual(withoutBlocked(tracks, [], []), tracks);
});

test('nextAllowedIndex finds the next one that may play', () => {
  const tracks = [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }];
  assert.equal(nextAllowedIndex(tracks, 0, [song('a2')], []), 2);
});

test('nextAllowedIndex wraps to the front', () => {
  const tracks = [{ id: 'a1' }, { id: 'a2' }];
  assert.equal(nextAllowedIndex(tracks, 1, [], []), 0);
});

// Blocking an artist and then opening their page is a real way to reach a
// queue where everything is blocked. It has to stop, not spin.
test('nextAllowedIndex gives up when everything is blocked', () => {
  const tracks = [{ artist: 'X' }, { artist: 'X' }];
  assert.equal(nextAllowedIndex(tracks, 0, [], ['X']), null);
});

test('nextAllowedIndex on an empty queue is null', () => {
  assert.equal(nextAllowedIndex([], 0, [], []), null);
});


/**
 * WHY a track is blocked, which decides what the listener is offered. Getting
 * this wrong means offering "unblock this song" for a song held back by its
 * artist — a button that leaves the row exactly as grey as it was.
 */
test('blockReason: the song itself', () => {
  assert.deepEqual(blockReason(song('a1'), [song('a1')], []), { song: true, artists: [] });
});

test('blockReason: the artist, not the song', () => {
  assert.deepEqual(
    blockReason({ id: 'a1', artist: 'Arijit Singh' }, [], ['Arijit Singh']),
    { song: false, artists: ['Arijit Singh'] },
  );
});

test('blockReason: both at once', () => {
  assert.deepEqual(
    blockReason({ id: 'a1', artist: 'Arijit Singh' }, [song('a1')], ['Arijit Singh']),
    { song: true, artists: ['Arijit Singh'] },
  );
});

test('blockReason: only the blocked half of a two-artist credit', () => {
  assert.deepEqual(
    blockReason({ id: 'a1', artist: 'Pritam, Arijit Singh' }, [], ['Arijit Singh']),
    { song: false, artists: ['Arijit Singh'] },
  );
});

test('blockReason: both halves when both are blocked', () => {
  assert.deepEqual(
    blockReason({ id: 'a1', artist: 'Pritam, Arijit Singh' }, [], ['Pritam', 'Arijit Singh']),
    { song: false, artists: ['Pritam', 'Arijit Singh'] },
  );
});

test('blockReason: nothing in the way', () => {
  assert.deepEqual(blockReason({ id: 'a1', artist: 'X' }, [], ['Y']), { song: false, artists: [] });
});

// The name comes back as the listener BLOCKED it, not as the credit spells it,
// because that is the spelling shown in the library's Blocked list.
test('blockReason: matched case-insensitively, reported as blocked', () => {
  assert.deepEqual(
    blockReason({ id: 'a1', artist: 'ARIJIT SINGH' }, [], ['Arijit Singh']),
    { song: false, artists: ['Arijit Singh'] },
  );
});

test('blockReason: a track with no id is never the blocked SONG', () => {
  assert.deepEqual(blockReason({ artist: 'X' }, [song('a1')], []), { song: false, artists: [] });
});

test('blockReason: a track with no artist has no blocked artists', () => {
  assert.deepEqual(blockReason({ id: 'a1' }, [], ['X']), { song: false, artists: [] });
});

// A credit that names the same artist twice must not offer to unblock them
// twice, which would read as two different people.
test('blockReason: a repeated credit names the artist once', () => {
  assert.deepEqual(
    blockReason({ id: 'a1', artist: 'Pritam, Pritam' }, [], ['Pritam']),
    { song: false, artists: ['Pritam'] },
  );
});

/**
 * COLLABORATIONS ARE THE LOOPHOLE. A blocked artist turns up as a guest on
 * someone else's song, and the credit spells it a different way every time.
 * Every one of these is the blocked artist, so every one of them is blocked.
 */
test('a blocked artist is blocked on every form of a shared credit', () => {
  const a = ['Pritam'];
  for (const credit of [
    'Arijit Singh, Pritam',
    'Pritam, Arijit Singh',
    'Pritam & Shreya Ghoshal',
    'Arijit Singh; Pritam',
    'Arijit Singh x Pritam',
    'Arijit Singh feat. Pritam',
    'Arijit Singh feat Pritam',
    'Arijit Singh ft. Pritam',
    'Arijit Singh FT Pritam',
    '  pritam  ',
    'Pritam, Arijit Singh, Shreya Ghoshal',
  ]) {
    assert.equal(isBlockedTrack({ id: 'x', artist: credit }, [], a), true, credit);
  }
});

test('a queue of collaborations with a blocked guest has nothing to play', () => {
  const q = [
    { id: 'a', artist: 'Arijit Singh feat. Pritam' },
    { id: 'b', artist: 'Pritam & Shreya Ghoshal' },
    { id: 'c', artist: 'Pritam' },
  ];
  assert.equal(nextAllowedIndex(q, 0, [], ['Pritam']), null);
  assert.deepEqual(withoutBlocked(q, [], ['Pritam']), []);
});

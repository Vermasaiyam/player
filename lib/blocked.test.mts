import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBlockedTrack, nextAllowedIndex, withoutBlocked, artistKey } from './blocked.ts';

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

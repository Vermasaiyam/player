import assert from 'node:assert/strict';
import test from 'node:test';
import { coverArtists, creditedTo, dailyMixId, dailyMixOrder, dailyMixTitle, isDailyMix, isRecPlaylist, recGenreOrder, recPlaylistId, recPlaylistTitle } from './dailyMix.ts';

test('a mix id is stable, readable, and never collides on an empty slug', () => {
  assert.equal(dailyMixId('Arijit Singh'), 'mehfil:mix:arijit-singh');
  assert.equal(dailyMixId('  arijit  SINGH '), 'mehfil:mix:arijit-singh');
  assert.equal(dailyMixId('A.R. Rahman'), 'mehfil:mix:a-r-rahman');
  const a = dailyMixId('अरिजीत सिंह');
  const b = dailyMixId('श्रेया घोषाल');
  assert.ok(a.startsWith('mehfil:mix:') && a.length > 'mehfil:mix:'.length);
  assert.notEqual(a, b);
  assert.ok(isDailyMix(a));
  assert.ok(!isDailyMix('mehfil:mixes'));
  assert.equal(dailyMixTitle(' Arijit Singh '), 'Daily Mix · Arijit Singh');
});

test('the order holds for a day, changes the next, and keeps every song', () => {
  const songs = Array.from({ length: 12 }, (_, i) => `s${i}`);
  const today = dailyMixOrder(songs, 'Arijit Singh', 20_000);
  assert.deepEqual(today, dailyMixOrder(songs, 'Arijit Singh', 20_000));
  assert.deepEqual([...today].sort(), [...songs].sort());
  assert.notDeepEqual(today, dailyMixOrder(songs, 'Arijit Singh', 20_001));
  // Two artists on the same day do not share an order either.
  assert.notDeepEqual(today, dailyMixOrder(songs, 'Diljit Dosanjh', 20_000));
});

test('recommended playlists: their own ids, picked genres first', () => {
  assert.equal(recPlaylistId('punjabi'), 'mehfil:rec:punjabi');
  assert.ok(isRecPlaylist('mehfil:rec:punjabi'));
  assert.ok(!isRecPlaylist(dailyMixId('Punjabi')));
  assert.equal(recPlaylistTitle('Punjabi'), 'Best of Punjabi');
  const all = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(recGenreOrder(['c', 'zzz'], all).map((g) => g.id), ['c', 'a', 'b']);
  assert.deepEqual(recGenreOrder([], all).map((g) => g.id), ['a', 'b', 'c']);
});

test('each genre fronts a different artist for its cover', () => {
  const picks = coverArtists([
    { artists: ['Arijit Singh', 'Pritam'] },
    { artists: ['Arijit Singh', 'Atif Aslam'] },
    { artists: ['Arijit Singh'] }, // nothing else left — keeps its own lead
  ]);
  assert.deepEqual(picks, ['Arijit Singh', 'Atif Aslam', 'Arijit Singh']);
});

test('an artist seed keeps that artist\'s songs; a phrase seed keeps everything', () => {
  const hits = [
    { t: 'BTS', a: 'Harkirat Sangha' },
    { t: 'Dynamite', a: 'BTS' },
    { t: 'Butter', a: 'BTS' },
  ];
  const artist = (h: { a: string }) => h.a;
  assert.deepEqual(creditedTo(hits, 'BTS', artist).map((h) => h.t), ['Dynamite', 'Butter']);
  // A phrase matches no credit — keep the search as it came.
  assert.equal(creditedTo(hits, 'bhajan', artist).length, 3);
  // An artist nobody in the list is credited to — keep them rather than nothing.
  assert.equal(creditedTo(hits, 'Adele', artist).length, 3);
});

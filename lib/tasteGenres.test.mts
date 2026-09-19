import assert from 'node:assert/strict';
import test from 'node:test';
import { GENRES, GENRE_QUERIES, genreQueries, tasteForEditing } from './tasteGenres.ts';

test('every genre has its own search terms for its "Best of" playlist', () => {
  for (const g of GENRES) {
    const q = GENRE_QUERIES[g.id];
    assert.ok(q && q.length >= 3, `${g.id} needs search terms`);
    assert.ok(q.every((s) => s.trim().length > 0), `${g.id} has an empty term`);
    assert.deepEqual(genreQueries(g), q);
  }
  // No stray terms for a genre that does not exist.
  for (const id of Object.keys(GENRE_QUERIES)) assert.ok(GENRES.some((g) => g.id === id), id);
  // The bug: a devotional list must not be built from film singers' names.
  assert.ok(!GENRE_QUERIES.devotional.some((s) => /Kailash|Hariharan|Paudwal/i.test(s)));
});

/**
 * Reopening "Update your taste" must start from what is already saved —
 * otherwise changing one genre means re-ticking every other, and a stray Done
 * replaces a full taste with an empty one.
 */
test('editing starts from the saved taste, in the order it was left', () => {
  const seed = tasteForEditing(['punjabi', 'bollywood'], ['Karan Aujla', 'Arijit Singh']);
  assert.deepEqual(seed.genres, ['punjabi', 'bollywood'], 'order is preserved');
  assert.deepEqual(seed.artists, ['Karan Aujla', 'Arijit Singh']);
});

test('first run still opens on an empty picker', () => {
  assert.deepEqual(tasteForEditing([], []), { genres: [], artists: [] });
});

test('a genre that no longer exists is dropped, not written back', () => {
  // The saved taste outlives the seed list: a retired genre would render as
  // nothing yet be saved again on Done, haunting the taste forever.
  const seed = tasteForEditing(['bollywood', 'genre-we-retired'], []);
  assert.deepEqual(seed.genres, ['bollywood']);
});

test('an artist no longer offered by any kept genre is dropped', () => {
  // The wizard already prunes these on Next, so pre-ticking one would show a
  // selection that silently vanishes a screen later.
  const seed = tasteForEditing(['bollywood'], ['Arijit Singh', 'BTS']);
  assert.deepEqual(seed.artists, ['Arijit Singh'], 'BTS is K-Pop, not Bollywood');
});

test('duplicates in a saved taste collapse', () => {
  const seed = tasteForEditing(['pop', 'pop'], ['Dua Lipa', 'Dua Lipa']);
  assert.deepEqual(seed.genres, ['pop']);
  assert.deepEqual(seed.artists, ['Dua Lipa']);
});

test('what the wizard saves survives a round trip unchanged', () => {
  // The property that matters end to end: open, press through, nothing moved.
  const genres = GENRES.slice(0, 3).map((g) => g.id);
  const artists = genres.flatMap((id) => GENRES.find((g) => g.id === id).artists.slice(0, 2));
  const once = tasteForEditing(genres, artists);
  const twice = tasteForEditing(once.genres, once.artists);
  assert.deepEqual(twice, once);
  assert.deepEqual(once.genres, genres);
});

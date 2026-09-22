import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GENRES,
  GENRE_QUERIES,
  genreQueries,
  genresFor,
  genresFromArtists,
  popularSeedsFor,
  tasteForEditing,
} from './tasteGenres.ts';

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

/**
 * The global picker is the same genres in another order — never a shorter
 * list. Somebody in Toronto looking for Bollywood must still find it.
 */
test('every genre survives the trip abroad, in a different order', () => {
  const here = genresFor('in');
  const away = genresFor('global');
  assert.equal(here, GENRES, 'the Indian order is the list itself, untouched');
  assert.deepEqual(
    [...away.map((g) => g.id)].sort(),
    [...here.map((g) => g.id)].sort(),
    'same genres, both markets',
  );
  assert.equal(away[0].id, 'pop', 'global leads with global pop');
  assert.ok(away.some((g) => g.id === 'bollywood'), 'Bollywood is still offered');
  assert.ok(away.findIndex((g) => g.id === 'bollywood') > 5, 'just not first');
});

test('the genres whose artists were Indian get global ones', () => {
  const away = new Map(genresFor('global').map((g) => [g.id, g.artists]));
  assert.ok(away.get('hiphop')?.includes('Kendrick Lamar'));
  assert.ok(!away.get('hiphop')?.includes('Divine'));
  // A genre that was already global is left alone.
  assert.deepEqual(away.get('kpop'), GENRES.find((g) => g.id === 'kpop')?.artists);
  // And the Indian list is untouched by any of it.
  assert.ok(GENRES.find((g) => g.id === 'hiphop')?.artists.includes('Divine'));
});

/**
 * JioSaavn's search is weighted to India: "top english songs" returns Kiya
 * Kiya, "pop hits" returns Popat Bole. So a global seed has to be somebody's
 * NAME — a description searches as a Hindi phrase.
 */
test('global seeds are artist names, never descriptions', () => {
  const described = /\b(hits|songs|top|trending|party|best|new|latest)\b/i;
  for (const seed of popularSeedsFor('global')) {
    assert.ok(!described.test(seed), `"${seed}" reads as a search, not an artist`);
  }
  for (const g of genresFor('global')) {
    if (GENRES.find((x) => x.id === g.id)?.artists === g.artists) continue; // unchanged genre
    for (const q of genreQueries(g, 'global')) {
      assert.ok(g.artists.includes(q), `${g.id} should search its own artists, got "${q}"`);
    }
  }
});

test('an Indian genre keeps its own words in both markets', () => {
  const devotional = genresFor('global').find((g) => g.id === 'devotional')!;
  assert.deepEqual(genreQueries(devotional, 'global'), GENRE_QUERIES.devotional);
});

test('a taste picked in one market still edits in the other', () => {
  // Picked in Delhi (Divine, from the Indian hip-hop list), reopened in Toronto
  // where that list is Kendrick Lamar's. It must come back ticked, not dropped.
  const seed = tasteForEditing(['hiphop'], ['Divine', 'Kendrick Lamar']);
  assert.deepEqual(seed.artists, ['Divine', 'Kendrick Lamar']);
});

/**
 * Somebody who skipped the wizard has picked nothing, so the only thing that
 * can personalise their Recommended row is what they actually played.
 */
test('the genres somebody plays are read back from their artists', () => {
  assert.deepEqual(genresFromArtists(['Kendrick Lamar']), ['hiphop']);
  // Most-played genre first: two hip-hop artists outrank one rock one.
  const ranked = genresFromArtists(['Coldplay', 'Kendrick Lamar', 'Travis Scott']);
  assert.equal(ranked[0], 'hiphop');
  assert.ok(ranked.includes('rock'));
});

test('an artist is matched in EVERY market, not just this one', () => {
  // An American playing Divine is listening to hip-hop; the global hip-hop
  // list has never heard of him.
  assert.ok(genresFromArtists(['Divine']).includes('hiphop'));
  assert.ok(genresFromArtists(['Arijit Singh']).includes('bollywood'));
});

test('listening to nobody implies nothing', () => {
  assert.deepEqual(genresFromArtists([]), []);
  assert.deepEqual(genresFromArtists(['', '   ']), []);
  assert.deepEqual(genresFromArtists(['Somebody Nobody Has Heard Of']), []);
});

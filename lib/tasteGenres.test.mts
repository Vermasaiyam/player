import assert from 'node:assert/strict';
import test from 'node:test';
import { GENRES, GENRE_QUERIES, genreQueries } from './tasteGenres.ts';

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

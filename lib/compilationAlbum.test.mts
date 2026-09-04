import assert from 'node:assert/strict';
import test from 'node:test';
import { isCompilationAlbum } from './format.ts';

// Dedup prefers an original album over a compilation for the same song, so the
// cover is the film/album art, not a "best of" collage (the "Tum Hi Ho" showed
// a World Music Day cover bug). Kept in step with the app's
// test/compilation_album_test.dart.

test('compilation / "best of" releases are recognised', () => {
  for (const a of [
    'World Music Day - Best Of Bollywood Hits',
    'Best Of Arijit Singh - Collection',
    'Trending Love Songs',
    'Romantic Classics Hits',
    'Sachin Jigar Bollywood Hits',
    'Non Stop Party Mashup',
  ]) {
    assert.equal(isCompilationAlbum(a), true, a);
  }
});

test('real album/film releases are NOT compilations', () => {
  for (const a of ['Aashiqui 2', 'Dhurandhar', 'Bhediya', 'Race 2', '']) {
    assert.equal(isCompilationAlbum(a), false, a);
  }
  assert.equal(isCompilationAlbum(undefined), false);
});

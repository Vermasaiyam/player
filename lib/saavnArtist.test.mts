import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArtistToken } from './saavnArtist.ts';

const results = [
  {
    title: 'Tum Hi Ho',
    more_info: {
      artistMap: {
        primary_artists: [
          { name: 'Mithoon', perma_url: 'https://www.jiosaavn.com/artist/mithoon/aaa_' },
          { name: 'Arijit Singh', perma_url: 'https://www.jiosaavn.com/artist/arijit-singh-songs/LlRWpHzy3Hk_' },
        ],
      },
    },
  },
];

test('exact-name match returns the perma_url token', () => {
  assert.equal(parseArtistToken(results, 'Arijit Singh'), 'LlRWpHzy3Hk_');
  assert.equal(parseArtistToken(results, '  arijit singh '), 'LlRWpHzy3Hk_'); // trimmed, case-insensitive
});

test('no exact-name match returns null (caller falls back to plain search)', () => {
  assert.equal(parseArtistToken(results, 'Arijit'), null); // partial, not exact
  assert.equal(parseArtistToken(results, 'Unknown Person'), null);
});

test('hostile / empty shapes never throw, just null', () => {
  assert.equal(parseArtistToken(null, 'x'), null);
  assert.equal(parseArtistToken('not-an-array', 'x'), null);
  assert.equal(parseArtistToken([{}], 'x'), null);
  assert.equal(parseArtistToken([{ more_info: { artistMap: {} } }], 'x'), null);
  assert.equal(parseArtistToken(results, ''), null);
  // credited but no perma_url → skip, don't crash
  assert.equal(
    parseArtistToken([{ more_info: { artistMap: { primary_artists: [{ name: 'X' }] } } }], 'X'),
    null,
  );
});

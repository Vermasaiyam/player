import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanTitle, fmtTime, splitArtist } from './format.ts';
import { isRadioList, parsePlaylistId, parseVideoId } from './yt.ts';

/**
 * The parsers are the only branchy logic in the app and every one of them sits
 * on user-pasted input. Run with `npm test` (node's built-in runner).
 */

test('parsePlaylistId accepts the shapes people actually paste', () => {
  const id = 'PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG';
  assert.equal(parsePlaylistId(`https://www.youtube.com/playlist?list=${id}`), id);
  assert.equal(parsePlaylistId(`https://youtube.com/watch?v=dQw4w9WgXcQ&list=${id}&index=3`), id);
  assert.equal(parsePlaylistId(`  music.youtube.com/playlist?list=${id}  `), id);
  assert.equal(parsePlaylistId(id), id);
});

test('parsePlaylistId rejects non-playlists', () => {
  assert.equal(parsePlaylistId(''), null);
  assert.equal(parsePlaylistId('https://youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parsePlaylistId('dQw4w9WgXcQ'), null, 'an 11-char video id is not a list id');
  assert.equal(parsePlaylistId('hello world'), null);
});

test('YouTube Music links resolve to a plain embeddable list id', () => {
  const id = 'PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG';
  // Music prefixes its playlist ids with VL; the embed only takes the bare id.
  assert.equal(parsePlaylistId(`https://music.youtube.com/playlist?list=VL${id}`), id);
  assert.equal(parsePlaylistId(`https://music.youtube.com/browse/VL${id}`), id);
  assert.equal(parsePlaylistId(`VL${id}`), id);
  // Auto-generated album playlists embed as-is.
  const album = 'OLAK5uy_kmPRjHDECIcuVwnKsx2NgQrJmVvBv1lXo';
  assert.equal(parsePlaylistId(`https://music.youtube.com/playlist?list=${album}`), album);
  assert.equal(isRadioList(album), false, 'albums are playable, unlike mixes');
});

test('radio and private lists are flagged before we try to embed them', () => {
  assert.equal(isRadioList('RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng'), true);
  assert.equal(isRadioList('WL'), true);
  assert.equal(isRadioList('PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG'), false);
});

test('parseVideoId handles watch urls, short links and bare ids', () => {
  assert.equal(parseVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://youtube.com/watch?v=short'), null);
});

test('cleanTitle strips the promo tax but never empties the title', () => {
  assert.equal(cleanTitle('Jab Koi Baat (Official Video) [HD]'), 'Jab Koi Baat');
  assert.equal(cleanTitle('Tum Hi Ho | Full Song'), 'Tum Hi Ho');
  assert.equal(cleanTitle('(Official Video)'), '(Official Video)', 'falls back to the original');
});

test('splitArtist prefers an inline artist and falls back to the channel', () => {
  assert.deepEqual(splitArtist('Kumar Sanu - Jab Koi Baat'), {
    artist: 'Kumar Sanu',
    title: 'Jab Koi Baat',
  });
  assert.deepEqual(splitArtist('Jab Koi Baat', 'Venus Records - Topic'), {
    artist: 'Venus Records',
    title: 'Jab Koi Baat',
  });
});

test('fmtTime survives the values a player really reports', () => {
  assert.equal(fmtTime(0), '0:00');
  assert.equal(fmtTime(159), '2:39');
  assert.equal(fmtTime(3725), '1:02:05');
  assert.equal(fmtTime(Number.NaN), '0:00');
  assert.equal(fmtTime(-5), '0:00');
});

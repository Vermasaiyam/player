import assert from 'node:assert/strict';
import test from 'node:test';
import { pickBest } from './saavnMatch.ts';

/**
 * The match scorer decides which JioSaavn hit actually plays. Getting it wrong
 * means the wrong song — a cover, a remix, or a different track that happens to
 * share a title — so it is worth pinning down. `enc` only needs to be present
 * for a hit to be considered playable.
 */

const song = (title: string, primary: string, opts: { enc?: string } = {}) => ({
  title,
  more_info: {
    encrypted_media_url: opts.enc ?? 'x',
    artistMap: { primary_artists: [{ name: primary }] },
  },
});

test('artist disambiguates two hits with the same title', () => {
  const results = [
    song('Long Way From Home', 'The Lumineers'), // ranked first, wrong artist
    song('Long Way From Home', 'MC Square'),
  ];
  const best = pickBest(results, 'Long Way from Home', 'MC Square');
  assert.equal(best?.more_info?.artistMap?.primary_artists?.[0]?.name, 'MC Square');
});

test('a remix does not win over the plain track', () => {
  const results = [
    song('Kesariya (Remix)', 'DJ Someone'), // ranked first
    song('Kesariya', 'Arijit Singh'),
  ];
  const best = pickBest(results, 'Kesariya', 'Arijit Singh');
  assert.equal(best?.title, 'Kesariya');
});

test('skips a hit with no playable media', () => {
  const results = [
    { title: 'Kesariya', more_info: { artistMap: { primary_artists: [{ name: 'Arijit Singh' }] } } },
    song('Kesariya', 'Arijit Singh', { enc: 'yes' }),
  ];
  const best = pickBest(results, 'Kesariya', 'Arijit Singh');
  assert.equal(best?.more_info?.encrypted_media_url, 'yes');
});

test('returns nothing when no hit matches well (so the caller uses YouTube)', () => {
  // A YouTube Short's title matches no real song — playing the top hit anyway
  // was a completely wrong song. Nothing should come back.
  const results = [song('Totally Different Song', 'Someone Else')];
  assert.equal(pickBest(results, 'Nothing Like It', 'Nobody'), undefined);
  // And a non-song title (a Short's caption) yields nothing, not a bogus hit.
  const shorts = [song('War', 'Vishal-Shekhar'), song('Movie Song', 'Someone')];
  assert.equal(pickBest(shorts, 'Best War Movie Dunkirk Christopher Nolan', 'Cinema Darshan'), undefined);
});

test('empty results yield nothing', () => {
  assert.equal(pickBest([], 'x', 'y'), undefined);
});

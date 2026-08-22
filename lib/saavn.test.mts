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

/**
 * Regression: a Spotify import of "Tere Vaaste" played 55 seconds and stopped.
 *
 * These are the real hits JioSaavn returns for that query, in its own order.
 * "Unplugged" beat the actual song by half a point — its shorter title earned
 * the substring bonus that the full official title, with its "(From …)" tail,
 * was too long to qualify for.
 */
const timed = (title: string, primary: string, duration: number) => {
  const s = song(title, primary) as ReturnType<typeof song> & {
    more_info: { duration?: number };
  };
  s.more_info.duration = duration;
  return s;
};

test('a short unplugged cut does not beat the full track', () => {
  const results = [
    timed('Tere Vaaste (From &quot;Zara Hatke Zara Bachke&quot;)', 'Varun Jain', 189),
    timed('Tere Vaaste - Unplugged', 'Varun Jain', 55),
    timed('Tere Vaaste - Akbar Sami Techno Mix', 'Varun Jain', 295),
    timed('Tere Vaaste - Chill Lofi', 'Varun Jain', 157),
    timed('Tere Vaaste - Jhankar Beats', 'Varun Jain', 189),
    timed('Tere Vaaste - Club Mix', 'Varun Jain', 169),
  ];
  const best = pickBest(results, 'Tere Vaaste', 'Varun Jain, Sachin-Jigar');
  assert.match(best?.title ?? '', /Zara Hatke/);
});

test('a snippet loses to the full track even when nothing in its title says so', () => {
  const results = [
    timed('Kesariya', 'Arijit Singh', 41), // ranked first, but 41 seconds
    timed('Kesariya', 'Arijit Singh', 268),
  ];
  assert.equal(pickBest(results, 'Kesariya', 'Arijit Singh')?.more_info?.duration, 268);
});

test('a genuinely short song still wins when it is the only match', () => {
  // An album interlude is honestly 50 seconds. The penalty must not bury it.
  const results = [timed('Interlude', 'Some Artist', 50)];
  assert.equal(pickBest(results, 'Interlude', 'Some Artist')?.title, 'Interlude');
});

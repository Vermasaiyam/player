import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanTitle, fmtTime, splitArtist } from './format.ts';
import { explainBadLink, isRadioList, parsePlaylistId, parseVideoId } from './yt.ts';
import { parseArtistLink, spotifyArtistId, spotifyShortLink, unwrapSelfLink } from './importParse.ts';
import { greetingFor } from './greeting.ts';
import { QUOTES, nextQuote } from './quotes.ts';
import { pickLyrics, songName } from './lyricsMatch.ts';
import { humanTime } from './stats.ts';
import { fold, rank, score } from './fuzzy.ts';
import { shareBlob, shareText, shortTitle } from './share.ts';
import { authMessage, isCancelled } from './authErrors.ts';
import { dismissToast, resetToasts, subscribeToasts, toast } from './toast.ts';
import { findMix, parseListData, parseListPage } from './ytlistParse.ts';
import { isMix, mixSeed } from './yt.ts';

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
  // Shorts, embed and premiere/live paths — no ?v=, so these used to be rejected.
  assert.equal(parseVideoId('https://www.youtube.com/shorts/y5o6X2EE8L4'), 'y5o6X2EE8L4');
  assert.equal(parseVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://www.youtube.com/shorts/tooshort'), null);
});

/**
 * The bug: "Mockingbird" is eleven characters of [A-Za-z0-9_-], so searching
 * for it was read as a video id. No such video, so the track became a nameless
 * placeholder and something else played while the screen said Mockingbird.
 */
test('a word somebody typed is a search, not an id', () => {
  assert.equal(parseVideoId('Mockingbird'), null); // the reported one
  assert.equal(parseVideoId('Nightingale'), null);
  assert.equal(parseVideoId('heartbreaks'), null);
  assert.equal(parseVideoId('CELEBRATION'), null);
  // Twelve letters is a playlist id's length, and just as much a word.
  assert.equal(parsePlaylistId('Shubhaarambh'), null);
  // Real ids still open as ids.
  assert.equal(parseVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('_OBlgSz8sSM'), '_OBlgSz8sSM');
  assert.equal(parseVideoId('abcDefGhiJk'), 'abcDefGhiJk'); // capitals inside
  assert.equal(
    parsePlaylistId('PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG'),
    'PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG',
  );
  // And an id inside a real URL is an id whatever it spells.
  assert.equal(parseVideoId('https://youtu.be/Mockingbird'), 'Mockingbird');
});

test('unwrapSelfLink turns a Mehfil share link back into its source', () => {
  // The exact WhatsApp-shared shape: our host + an ?im= Spotify playlist.
  assert.equal(
    unwrapSelfLink(
      'https://mehfilmusic.vercel.app/?im=https%3A%2F%2Fopen.spotify.com%2Fplaylist%2F7jGqfbyLToA2UBoxHzBvkh%3Fsi%3Dx',
    ),
    'https://open.spotify.com/playlist/7jGqfbyLToA2UBoxHzBvkh?si=x',
  );
  // The old ?sp= form.
  assert.equal(
    unwrapSelfLink('https://mehfil.app/?sp=playlist/37i9dQ'),
    'https://open.spotify.com/playlist/37i9dQ',
  );
  // A YouTube video/list wrapped in our link.
  assert.equal(
    unwrapSelfLink('https://mehfil.app/?v=dQw4w9WgXcQ&list=PL123'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
  );
  // A genuine YouTube link is left alone — loadList already handles it.
  assert.equal(unwrapSelfLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123'), null);
  // Not one of ours.
  assert.equal(unwrapSelfLink('https://open.spotify.com/playlist/37i9dQ'), null);
  assert.equal(unwrapSelfLink('not a url'), null);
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

/**
 * The paste field is the app's only untrusted input, and whatever comes out of
 * these parsers is handed to an iframe parameter, written to the address bar
 * and saved to localStorage. Nothing that is not an id may escape.
 */
const CRLF = String.fromCharCode(13, 10);
const NUL = String.fromCharCode(0);

test('junk, scripts and other schemes all parse to nothing', () => {
  for (const junk of [
    'hello how are you',
    '   ',
    'javascript:alert(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '<img src=x onerror=alert(1)>',
    "'; DROP TABLE users;--",
    '__proto__',
    'A'.repeat(200_000),
  ]) {
    assert.equal(parsePlaylistId(junk), null, `playlist: ${junk.slice(0, 40)}`);
    assert.equal(parseVideoId(junk), null, `video: ${junk.slice(0, 40)}`);
  }

  // 'constructor' is 11 characters of the video-id alphabet, so it used to be
  // accepted as a bare id; it is a lower-case word, so it is now a search (see
  // looksLikeWord — the same change that stopped "Mockingbird" playing
  // something else). The separate danger of such a name is being used as an
  // object KEY, which is why the maps it reaches have a null prototype; that
  // is unaffected either way.
  assert.equal(parseVideoId('constructor'), null);
  assert.equal(parsePlaylistId('constructor'), null, 'still too short for a list id');
});

test('a list id is validated on every path, not just the bare-id one', () => {
  // REGRESSION: `new URL()` strips CR/LF per the WHATWG spec, so this arrived
  // looking like one token and was returned verbatim as a "playlist id".
  assert.equal(
    parsePlaylistId(`https://www.youtube.com/playlist?list=PL123456789012${CRLF}X-Evil: 1`),
    null,
  );
  assert.equal(parsePlaylistId('https://www.youtube.com/playlist?list=<script>'), null);
  assert.equal(parsePlaylistId('https://www.youtube.com/playlist?list=../../etc/passwd'), null);
  assert.equal(parsePlaylistId(`PLbpi6ZahtOH6Blmm5DDpk2XCoZ${NUL}`), null);
  assert.equal(parsePlaylistId('https://www.youtube.com/playlist?list=short'), null);
});

test('only YouTube hosts yield a playlist id', () => {
  // REGRESSION: the path-tail fallback read the last segment of ANY url, so a
  // Spotify artist link became the "playlist" 1234567890abcdefghijkl and the
  // app sat loading a list that could never exist.
  assert.equal(parsePlaylistId('https://open.spotify.com/artist/1234567890abcdefghijkl'), null);
  assert.equal(parsePlaylistId('https://evil.com/PLbpi6ZahtOH6Blmm5DDpk2XCoZ'), null);
  assert.equal(parsePlaylistId('https://evil.com/x?list=PLbpi6ZahtOH6Blmm5DDpk2XCoZ'), null);

  // …while every host YouTube actually serves playlists from still works.
  const id = 'PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG';
  for (const host of ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com']) {
    assert.equal(parsePlaylistId(`https://${host}/playlist?list=${id}`), id, host);
  }
  assert.equal(parsePlaylistId(`youtube.com/playlist?list=${id}`), id, 'scheme is optional');
});

test('a lookalike host cannot pose as youtu.be', () => {
  // REGRESSION: the check was `hostname.includes('youtu.be')`.
  assert.equal(parseVideoId('https://youtu.be.evil.com/kJQP7kiw5Fk'), null);
  assert.equal(parseVideoId('https://evil-youtu.be.co/kJQP7kiw5Fk'), null);
  assert.equal(parseVideoId('https://youtu.be/kJQP7kiw5Fk'), 'kJQP7kiw5Fk');
});

test('SSRF-flavoured targets are not playlists', () => {
  for (const url of [
    'http://localhost:3000/api/enc/public-key',
    'http://169.254.169.254/latest/meta-data/',
    'http://192.168.1.1/admin',
    'http://[::1]:8080/',
  ]) {
    assert.equal(parsePlaylistId(url), null, url);
    assert.equal(parseVideoId(url), null, url);
  }
});

test('a rejected link says which mistake was made, in plain words', () => {
  assert.match(explainBadLink(''), /Paste a playlist link/);
  assert.match(explainBadLink('just some words'), /does not look like a link/i);
  assert.match(explainBadLink('https://open.spotify.com/artist/1234'), /Spotify/);
  assert.match(explainBadLink('https://www.youtube.com/@somechannel'), /YouTube link/);
  assert.match(explainBadLink('https://soundcloud.com/artist/track'), /cannot open links from/i);
  assert.match(explainBadLink('https://example.com/song'), /example\.com/);
  assert.match(explainBadLink('A'.repeat(5000)), /too long/);

  // No jargon reaches the listener. These are the words that were there before
  // and that a non-technical person has no reason to know.
  const messages = [
    explainBadLink('just some words'),
    explainBadLink('https://open.spotify.com/artist/1234'),
    explainBadLink('https://www.youtube.com/@somechannel'),
    explainBadLink('https://soundcloud.com/artist/track'),
    explainBadLink('https://example.com/song'),
  ];
  for (const message of messages) {
    for (const jargon of ['URL', 'embed', 'address bar', 'API', 'playable']) {
      assert.ok(!message.includes(jargon), `"${jargon}" should not be shown to a listener: ${message}`);
    }
  }
});

// ── greetings ──────────────────────────────────────────────────────────────
// The greeting reads the visitor's own clock, so the only thing worth pinning
// down is that each part of the day and each listed festival resolves.

test('greeting names the part of the day', () => {
  const at = (h: number) => greetingFor(new Date(2026, 5, 10, h, 0, 0)).hello;
  assert.equal(at(2), 'Still up');
  assert.equal(at(9), 'Good morning');
  assert.equal(at(14), 'Good afternoon');
  assert.equal(at(19), 'Good evening');
  assert.equal(at(23), 'Good night');
});

test('a festival wins over the time of day', () => {
  // Fixed-date, so it holds every year.
  assert.equal(greetingFor(new Date(2026, 0, 1, 9, 0, 0)).hello, 'Happy New Year');
  // Dated entry for one year only.
  assert.equal(greetingFor(new Date(2026, 10, 8, 9, 0, 0)).hello, 'Happy Diwali');
  // The same date in a year with no entry falls back.
  assert.equal(greetingFor(new Date(2029, 10, 8, 9, 0, 0)).hello, 'Good morning');
});

test('the line under it rotates without running off the end', () => {
  const morning = new Date(2026, 5, 10, 9, 0, 0);
  const lines = new Set([0, 1, 2, 3, 4, 5].map((n) => greetingFor(morning, n).line));
  assert.ok(lines.size > 1, 'rotation should produce more than one line');
  for (const n of [0, 7, 99, -3]) assert.ok(greetingFor(morning, n).line.length > 0);
});

// ── reading a YouTube playlist page ────────────────────────────────────────
// This is the one parser that fails SILENTLY when YouTube rearranges its data:
// an empty list looks exactly like a private playlist. Both shapes the page has
// used are pinned here, plus the failure modes.

const page = (data: unknown) =>
  `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;

test('parseListPage reads the current (lockup) shape', () => {
  const html = page({
    contents: {
      sections: [
        {
          items: [
            {
              lockupViewModel: {
                contentId: 'fOT0BUpITw8',
                metadata: { lockupMetadataViewModel: { title: { content: 'BELLAKEO' } } },
              },
            },
            {
              lockupViewModel: {
                contentId: 'NFvDHYMzj9U',
                metadata: { lockupMetadataViewModel: { title: { content: 'FN8' } } },
              },
            },
          ],
        },
      ],
    },
  });

  assert.deepEqual(parseListPage(html), [
    { id: 'fOT0BUpITw8', title: 'BELLAKEO' },
    { id: 'NFvDHYMzj9U', title: 'FN8' },
  ]);
});

test('parseListPage still reads the older (renderer) shape', () => {
  const html = page({
    a: { playlistVideoRenderer: { videoId: 'dQw4w9WgXcQ', title: { runs: [{ text: 'Never' }] } } },
    b: { playlistVideoRenderer: { videoId: 'jNQXAC9IVRw', title: { simpleText: 'Zoo' } } },
  });
  assert.deepEqual(parseListPage(html), [
    { id: 'dQw4w9WgXcQ', title: 'Never' },
    { id: 'jNQXAC9IVRw', title: 'Zoo' },
  ]);
});

test('parseListPage drops duplicates and anything that is not a video id', () => {
  const html = page({
    x: { lockupViewModel: { contentId: 'fOT0BUpITw8' } },
    y: { lockupViewModel: { contentId: 'fOT0BUpITw8' } }, // same song twice
    z: { lockupViewModel: { contentId: 'PLtooShortOrAPlaylistId' } },
  });
  assert.deepEqual(parseListPage(html), [{ id: 'fOT0BUpITw8', title: '' }]);
});

test('parseListPage returns nothing rather than throwing on rubbish', () => {
  assert.deepEqual(parseListPage('<html>no data here</html>'), []);
  assert.deepEqual(parseListPage('<script>var ytInitialData = {not json;</script>'), []);
});

test('parseListData reads a mix, which arrives as a queue panel', () => {
  // The shape YouTube's own endpoint returns for `list=RD…`. A mix has no
  // playlist page, so this renderer is the only place its songs appear.
  const data = {
    contents: {
      playlist: {
        contents: [
          { playlistPanelVideoRenderer: { videoId: 'dQw4w9WgXcQ', title: { simpleText: 'Never' } } },
          { playlistPanelVideoRenderer: { videoId: 'yPYZpwSpKmA', title: { runs: [{ text: 'Together' }] } } },
        ],
      },
    },
  };
  assert.deepEqual(parseListData(data), [
    { id: 'dQw4w9WgXcQ', title: 'Never' },
    { id: 'yPYZpwSpKmA', title: 'Together' },
  ]);
});

test('parseListData returns nothing rather than throwing on an error response', () => {
  // What actually comes back when the seed video has been taken down — it must
  // read as "could not open this", never as an empty mix.
  assert.deepEqual(parseListData({ contents: { backgroundPromoRenderer: { title: 'gone' } } }), []);
  assert.deepEqual(parseListData(null), []);
});

test('isMix separates mixes from the lists that really are closed', () => {
  assert.equal(isMix('RDdQw4w9WgXcQ'), true);
  assert.equal(isMix('RDCLAK5uy_kset8DisdE7LSD4TNjcSYpxnPxIz64x-1'), true);
  assert.equal(isMix('WL'), false, 'Watch Later is private, not a mix');
  assert.equal(isMix('PLbpi6ZahtOH6Blmm5DDpk2XCoZRRJUXCG'), false);
});

test('mixSeed finds the video a mix was built around', () => {
  // An auto mix carries its seed in the id; a curated one does not, so the
  // `v=` from the pasted link is the only way to reopen it.
  assert.equal(mixSeed('RDdQw4w9WgXcQ', null), 'dQw4w9WgXcQ');
  assert.equal(mixSeed('RDCLAK5uy_kset8DisdE7LSD4TNjcSY', null), null);
  assert.equal(mixSeed('RDCLAK5uy_kset8DisdE7LSD4TNjcSY', 'jNQXAC9IVRw'), 'jNQXAC9IVRw');
});

test('findMix takes the mix and leaves the recommendations rail alone', () => {
  /**
   * The bug this exists for: a watch response carries the recommendations rail
   * in the SAME renderer shapes as the mix, so walking the whole thing built a
   * 44-song queue out of whatever YouTube felt like suggesting — with the real
   * mix buried inside it, plausible enough on screen to go unnoticed.
   */
  const response = {
    contents: {
      twoColumnWatchNextResults: {
        secondaryResults: {
          results: [{ lockupViewModel: { contentId: 'aaaaaaaaaaa' } }],
        },
        playlist: {
          playlist: {
            playlistId: 'RDdQw4w9WgXcQ',
            title: 'Mix - Never Gonna Give You Up',
            contents: [
              { playlistPanelVideoRenderer: { videoId: 'dQw4w9WgXcQ', title: { simpleText: 'Never' } } },
            ],
          },
        },
      },
    },
  };
  const mix = findMix(response, 0);
  assert.equal(mix?.title, 'Mix - Never Gonna Give You Up');
  assert.deepEqual(parseListData(mix?.contents), [{ id: 'dQw4w9WgXcQ', title: 'Never' }]);
});

test('findMix returns nothing when there is no mix in the response', () => {
  assert.equal(findMix({ contents: { backgroundPromoRenderer: { title: 'gone' } } }, 0), null);
  assert.equal(findMix(null, 0), null);
});

test('nextQuote never hands back the quote already on screen', () => {
  // Random genuinely repeats, and a repeat is exactly what the button exists to
  // avoid — so every roll, at every position, must land somewhere else.
  for (let at = 0; at < QUOTES.length; at++) {
    for (const roll of [0, 0.25, 0.5, 0.75, 0.999999]) {
      const next = nextQuote(at, roll);
      assert.notEqual(next, at, `roll ${roll} at ${at} repeated`);
      assert.ok(next >= 0 && next < QUOTES.length, `roll ${roll} at ${at} went out of range: ${next}`);
    }
  }
});

test('every quote has something to show', () => {
  for (const q of QUOTES) assert.ok(q.text.trim().length > 0);
  assert.ok(QUOTES.some((q) => q.hi), 'Hindi quotes are half the point');
  assert.ok(QUOTES.some((q) => !q.hi));
});

test('fixed-date festivals fire in any year, including ones nobody listed', () => {
  // The whole point of a `*` entry: it must still be right in 2031, long after
  // the dated lunar ones have expired and stopped matching.
  for (const year of [2026, 2031, 2044]) {
    assert.match(greetingFor(new Date(year, 7, 15, 10)).hello, /Independence Day/);
    assert.match(greetingFor(new Date(year, 0, 26, 10)).hello, /Republic Day/);
    assert.match(greetingFor(new Date(year, 9, 2, 10)).hello, /Gandhi Jayanti/);
    assert.match(greetingFor(new Date(year, 11, 25, 10)).hello, /Christmas/);
  }
  // And an ordinary day still gets the time of day, not a stray festival.
  assert.equal(greetingFor(new Date(2031, 6, 7, 10)).hello, 'Good morning');
});

test('songName digs the song out of a label upload', () => {
  // Real titles. Searching for these as given matches nothing at all, which is
  // why most songs had no lyrics.
  assert.equal(
    songName('Kesariya - Full Video | Brahmastra | Ranbir Kapoor | Alia Bhatt | Pritam'),
    'Kesariya',
  );
  assert.equal(
    songName('Tere Vaaste Full Video | Zara Hatke Zara Bachke | Vicky Kaushal, Sara Ali Khan'),
    'Tere Vaaste',
  );
  assert.equal(songName('Tum Hi Ho Aashiqui 2 Full Video Song | Aditya Roy Kapur'), 'Tum Hi Ho Aashiqui 2');
  assert.equal(songName('OBSESSED (Official Video) Riar Saab'), 'OBSESSED Riar Saab');
  assert.equal(songName('Tere Vaaste (From "Zara Hatke Zara Bachke")'), 'Tere Vaaste');
  // Ordinary titles must survive untouched.
  assert.equal(songName('Never Gonna Give You Up'), 'Never Gonna Give You Up');
  // And a title made entirely of noise still returns something searchable.
  assert.equal(songName('Official Video'), 'Official Video');
});

test('pickLyrics prefers the right artist over the closest duration', () => {
  /**
   * "Shayad" is a Hindi song and also an unrelated Persian one. Taking the
   * first result, or the closest duration, returned the wrong lyrics with
   * complete confidence — the artist named in the video title settles it.
   */
  const candidates = [
    { trackName: 'Shayad', artistName: 'Reza Sadeghi', duration: 202, plainLyrics: 'x' },
    { trackName: 'Shayad', artistName: 'Arijit Singh', duration: 218, plainLyrics: 'y' },
  ];
  const pick = pickLyrics(candidates, 200, 'Shayad – Love Aaj Kal | Pritam | Arijit Singh');
  assert.equal(pick?.artistName, 'Arijit Singh');
});

test('pickLyrics rejects a recording of a completely different length', () => {
  const candidates = [{ trackName: 'Kesariya', artistName: 'Someone Else', duration: 45, plainLyrics: 'x' }];
  assert.equal(pickLyrics(candidates, 268, 'Kesariya | Brahmastra'), null);
  // Unless the artist agrees — then it is a legitimate edit of the same song.
  assert.ok(pickLyrics(candidates, 268, 'Kesariya by Someone Else'));
});

test('pickLyrics ignores entries with no lyrics in them at all', () => {
  const candidates = [
    { trackName: 'Kesariya', artistName: 'Pritam', duration: 268, syncedLyrics: null, plainLyrics: null },
    { trackName: 'Kesariya', artistName: 'Pritam', duration: 268, syncedLyrics: '[00:01.00] a' },
  ];
  assert.ok(pickLyrics(candidates, 268, 'Kesariya | Pritam')?.syncedLyrics);
});

test('humanTime never says "0 hours 0 minutes"', () => {
  // Compact units (the Recap/Insights display), never "0 hours 0 minutes".
  assert.equal(humanTime(0), 'under a minute');
  assert.equal(humanTime(59), 'under a minute');
  assert.equal(humanTime(60), '1 min');
  assert.equal(humanTime(120), '2 min');
  assert.equal(humanTime(3600), '1 hr');
  assert.equal(humanTime(3660), '1 hr 1 min');
  assert.equal(humanTime(11_520), '3 hr 12 min');
});

test('fold makes searching ignore case, accents and punctuation', () => {
  assert.equal(fold('Tere Vaaste (From "Zara Hatke")'), 'tere vaaste from zara hatke');
  assert.equal(fold('Mi Amóur!'), 'mi amour');
  /**
   * Devanagari must survive INTACT. Its vowel signs are Unicode marks rather
   * than letters, so a fold that keeps only letters and numbers deleted every
   * one of them — "सुर में डूबा" became "स र म ड ब" and Hindi was unsearchable.
   */
  assert.equal(fold('सुर में डूबा'), 'सुर में डूबा');
  assert.ok(score('डूबा', 'सुर में डूबा') > 0, 'searching in Hindi must match');
});

test('score ranks a real match above a lucky one', () => {
  const exact = score('kesariya', 'Kesariya');
  const prefix = score('kesa', 'Kesariya');
  const word = score('vaaste', 'Tere Vaaste');
  const middle = score('aste', 'Tere Vaaste');
  const loose = score('tvs', 'Tere Vaaste');
  assert.ok(exact > prefix, 'an exact title beats a prefix');
  assert.ok(prefix > word, 'a prefix beats a word match');
  assert.ok(word > middle, 'a word start beats a mid-word hit');
  assert.ok(middle > loose, 'a substring beats scattered letters');
  assert.ok(loose > 0, 'scattered letters still count');
  assert.equal(score('zzz', 'Tere Vaaste'), 0);
  assert.equal(score('', 'Tere Vaaste'), 0);
});

test('rank says WHERE it matched, so a lyrics hit is explainable', () => {
  const songs = [
    { title: 'Kesariya', artist: 'Arijit Singh', words: 'love is in the air tonight' },
    { title: 'Something Else', artist: 'Nobody', words: 'kesariya appears only here' },
  ];
  const out = rank('kesariya', songs, (s) => [
    { text: s.title, where: '' },
    { text: s.artist, where: s.artist },
    { text: s.words, where: 'in the lyrics', weight: 0.55 },
  ]);
  assert.equal(out.length, 2);
  // The song actually CALLED Kesariya must come first, not the one that
  // mentions the word in a verse.
  assert.equal(out[0].item.title, 'Kesariya');
  assert.equal(out[0].where, '');
  assert.equal(out[1].where, 'in the lyrics');
});

test('rank returns nothing for a blank query rather than everything', () => {
  assert.deepEqual(rank('   ', [{ title: 'x' }], (s) => [{ text: s.title, where: '' }]), []);
});

test('shortTitle gives a share a name, not a credit list', () => {
  assert.equal(
    shortTitle('Kesariya - Full Video | Brahmastra | Ranbir Kapoor | Alia Bhatt'),
    'Kesariya - Full Video',
  );
  assert.equal(shortTitle('Never Gonna Give You Up'), 'Never Gonna Give You Up');
  /**
   * A real mix title. Truncating it blind produced "…Never Gonna Give You Up
   * (Official…", which is a share that looks broken. Dropping the production
   * note leaves it comfortably under the limit and intact.
   */
  assert.equal(
    shortTitle('Mix - Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)'),
    'Mix - Rick Astley - Never Gonna Give You Up',
  );
  // But a bracket that identifies the song is part of its name and stays.
  assert.equal(
    shortTitle('Tere Vaaste (From "Zara Hatke Zara Bachke")'),
    'Tere Vaaste (From "Zara Hatke Zara Bachke")',
  );
  // A long title with no separator is cut at a word, never mid-word.
  const long = shortTitle('A'.repeat(20) + ' ' + 'B'.repeat(80));
  assert.ok(long.length <= 61, long);
  assert.ok(long.endsWith('…'));
});

test('a shared message reads properly on its own', () => {
  const list = shareText({ kind: 'playlist', url: 'https://x/?list=PL1', listTitle: 'Late night', count: 24 });
  assert.equal(list.title, 'Late night');
  assert.match(list.text, /Late night · 24 songs/);
  assert.equal(list.url, 'https://x/?list=PL1');

  // Nothing known should never become "0 songs" or an empty name.
  const bare = shareText({ kind: 'playlist', url: 'https://x/' });
  assert.doesNotMatch(bare.text, /0 songs|undefined|null/);
  assert.match(bare.text, /A playlist/);

  const song = shareText({ kind: 'song', url: 'https://x/', song: 'Kesariya', artist: 'Arijit Singh' });
  assert.match(song.text, /Kesariya by Arijit Singh/);

  const app = shareText({ kind: 'app', url: 'https://x/' });
  assert.equal(app.title, 'Mehfil');
  assert.doesNotMatch(app.text, /undefined|null/);

  // The clipboard form must carry the link, since there is no share sheet to
  // attach it separately.
  assert.ok(shareBlob(list).includes('https://x/?list=PL1'));
});

test('auth errors are sentences, never Firebase codes', () => {
  assert.match(authMessage({ code: 'auth/invalid-email' }), /email address/);
  assert.match(authMessage({ code: 'auth/weak-password' }), /six characters/);
  // A wrong password and an unknown account must read identically, or the form
  // becomes a way to discover which emails are registered.
  assert.equal(authMessage({ code: 'auth/wrong-password' }), authMessage({ code: 'auth/user-not-found' }));
  // Closing the Google window is not an error and must say nothing at all.
  assert.equal(authMessage({ code: 'auth/popup-closed-by-user' }), '');
  assert.ok(isCancelled({ code: 'auth/cancelled-popup-request' }));
  assert.ok(!isCancelled({ code: 'auth/invalid-email' }));
  // Anything unknown still reads like English, and never leaks a raw code.
  const unknown = authMessage({ code: 'auth/some-new-thing' });
  assert.match(unknown, /some new thing/);
  assert.doesNotMatch(unknown, /auth\//);
  assert.match(authMessage(new Error('boom')), /try again/i);
});

test('toasts do not stack duplicates', () => {
  resetToasts();
  const seen = [];
  subscribeToasts((t) => seen.push(t.length));
  toast('Link copied');
  toast('Link copied');
  toast('Link copied');
  const last = [];
  subscribeToasts((t) => last.push(...t));
  assert.equal(last.length, 1, 'the same message three times is still one toast');
  resetToasts();
});

test('toasts keep at most three, newest kept', () => {
  resetToasts();
  let current = [];
  subscribeToasts((t) => { current = t; });
  const first = toast('one');
  toast('two');
  toast('three');
  toast('four');
  assert.equal(current.length, 3);
  assert.deepEqual(current.map((t) => t.text), ['two', 'three', 'four']);
  dismissToast(first);
  assert.equal(current.length, 3, 'dismissing an already-dropped toast changes nothing');
  resetToasts();
});

test('a mix seed is read from the id, My-Mix (RDMM) prefix included', () => {
  // A plain auto-mix: RD + the 11-char seed video.
  assert.equal(mixSeed('RDY3_eC0MkkJY', null), 'Y3_eC0MkkJY');
  // A "My Mix": RDMM + the 11-char seed video — the MM must not be swallowed
  // into the seed (this is the bare-list case, no v= in the URL).
  assert.equal(mixSeed('RDMMY3_eC0MkkJY', null), 'Y3_eC0MkkJY');
  // A pasted v= always wins over the id.
  assert.equal(mixSeed('RDMMY3_eC0MkkJY', 'abcdefghijk'), 'abcdefghijk');
  // Curated lists carry no bare seed, so without a v= there is nothing to read.
  assert.equal(mixSeed('RDCLAK5uy_kLWtDPHYt5MvXypQjV6d7A8Zf0abc123', null), null);
});

test('spotifyArtistId — matches artist links, rejects other Spotify links', () => {
  // The exact link from the report (with tracking params).
  assert.equal(
    spotifyArtistId(
      'https://open.spotify.com/artist/1yMP2gzEFgUkib4khXN6hi?si=-YY_40J5SAey7LBWkG3WKw&utm_source=copy-link',
    ),
    '1yMP2gzEFgUkib4khXN6hi',
  );
  // Localised path and the URI form.
  assert.equal(
    spotifyArtistId('https://open.spotify.com/intl-de/artist/1yMP2gzEFgUkib4khXN6hi'),
    '1yMP2gzEFgUkib4khXN6hi',
  );
  assert.equal(spotifyArtistId('spotify:artist:1yMP2gzEFgUkib4khXN6hi'), '1yMP2gzEFgUkib4khXN6hi');
  // Not an artist link → null (these go through the normal import/track path).
  assert.equal(spotifyArtistId('https://open.spotify.com/track/1yMP2gzEFgUkib4khXN6hi'), null);
  assert.equal(spotifyArtistId('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'), null);
  assert.equal(spotifyArtistId('not a link'), null);
});

test('parseArtistLink — every platform, name from slug or a resolve target', () => {
  // Spotify + Deezer use opaque ids → a resolve target for the caller.
  assert.deepEqual(parseArtistLink('https://open.spotify.com/artist/1yMP2gzEFgUkib4khXN6hi?si=x'), {
    resolve: 'spotify',
    id: '1yMP2gzEFgUkib4khXN6hi',
  });
  assert.deepEqual(parseArtistLink('https://www.deezer.com/en/artist/119'), {
    resolve: 'deezer',
    id: '119',
  });
  // Apple / JioSaavn / Gaana carry the name in the slug → no network needed.
  assert.deepEqual(parseArtistLink('https://music.apple.com/us/artist/arijit-singh/1116931439'), {
    name: 'Arijit Singh',
  });
  assert.deepEqual(parseArtistLink('https://www.jiosaavn.com/artist/arijit-singh/ABC123'), {
    name: 'Arijit Singh',
  });
  assert.deepEqual(parseArtistLink('https://gaana.com/artist/the-weeknd'), { name: 'The Weeknd' });
  // Not an artist link → null (these still go through the import/track path).
  assert.equal(parseArtistLink('https://open.spotify.com/track/1yMP2gzEFgUkib4khXN6hi'), null);
  assert.equal(parseArtistLink('https://music.apple.com/us/album/x/123'), null);
  assert.equal(parseArtistLink('https://www.deezer.com/en/artist/not-numeric'), null);
  assert.equal(parseArtistLink('just some text'), null);
});

test('spotifyShortLink — matches the mobile share short link only', () => {
  assert.equal(spotifyShortLink('https://spotify.link/abc123XYZ'), 'https://spotify.link/abc123XYZ');
  assert.equal(spotifyShortLink('  https://spotify.link/abc123XYZ  '), 'https://spotify.link/abc123XYZ');
  // The canonical form is not a short link (it's parsed directly).
  assert.equal(spotifyShortLink('https://open.spotify.com/track/1yMP2gzEFgUkib4khXN6hi'), null);
  assert.equal(spotifyShortLink('https://spotify.link/'), null);
  assert.equal(spotifyShortLink('not a link'), null);
});

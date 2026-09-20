import test from 'node:test';
import assert from 'node:assert/strict';

import { decodeEntities, parseApple, parseDeezer, parseGaana, parseSaavn, parseSource, selfShareLink } from './importParse.ts';
import { findEntity } from './spotifyEntity.ts';
import { mapApiTrack } from './spotifyApi.ts';

/**
 * Every parser here reads a third party's page or endpoint, and all of them
 * fail the same silent way: AN EMPTY RESULT LOOKS EXACTLY LIKE A PRIVATE
 * PLAYLIST. So the shapes are pinned here, taken from real responses, together
 * with the traps each page carries — the recommendation rails built from the
 * same shapes as the track list, which is how a naive parser comes back with a
 * plausible list of the wrong songs.
 */

// ── Spotify embed entity ─────────────────────────────────────────────────────

test('a single Spotify track is found even though it has no trackList', () => {
  // Regression: a /track/ embed carries the track AS the entity (no trackList),
  // so findEntity used to return null and the import failed as "not a readable
  // playlist". A track URI with a title is a valid entity.
  const trackPage = {
    props: {
      pageProps: {
        state: {
          data: {
            entity: {
              uri: 'spotify:track:5yvxOWJcuqb8PiJxRHFKXx',
              title: 'Kar Do Kar Do Beda Paar Radhe Albeli Sarkar',
              subtitle: 'Some Artist',
              duration: 476682,
            },
          },
        },
      },
    },
  };
  const e = findEntity(trackPage);
  assert.equal(e?.title, 'Kar Do Kar Do Beda Paar Radhe Albeli Sarkar');
  assert.equal(e?.trackList, undefined);
});

test('a playlist entity still wins over any nested track node', () => {
  const playlistPage = {
    entity: {
      name: 'My List',
      trackList: [{ uri: 'spotify:track:a', title: 'One' }],
    },
  };
  const e = findEntity(playlistPage);
  assert.ok(Array.isArray(e?.trackList));
  assert.equal(e?.name, 'My List');
});

test('the official Spotify API track mapper joins artists and keeps the id', () => {
  const m = mapApiTrack({ name: 'Song A ', duration_ms: 200000, id: 'abc', artists: [{ name: 'X' }, { name: 'Y' }] });
  assert.equal(m?.title, 'Song A');
  assert.equal(m?.artist, 'X, Y');
  assert.equal(m?.durationMs, 200000);
  assert.equal(m?.sid, 'abc');
});

test('the API mapper skips an item with no track name (removed/unavailable)', () => {
  assert.equal(mapApiTrack({ duration_ms: 1000 }), null);
  assert.equal(mapApiTrack(null), null);
  assert.equal(mapApiTrack(undefined), null);
});

// ── links ───────────────────────────────────────────────────────────────────

test('a link names its service, its kind and its id', () => {
  assert.deepEqual(parseSource('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'), {
    platform: 'spotify',
    kind: 'playlist',
    id: '37i9dQZF1DXcBWIGoYBM5M',
  });

  assert.deepEqual(
    parseSource('https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb'),
    { platform: 'apple', kind: 'playlist', id: 'pl.f4d106fed2bd41149aaacabb233eb5eb', store: 'us' },
  );

  assert.deepEqual(
    parseSource('https://www.jiosaavn.com/featured/trending-today/I3kvhipIy73uCJW60TJk1Q__'),
    { platform: 'saavn', kind: 'playlist', id: 'I3kvhipIy73uCJW60TJk1Q__' },
  );

  assert.deepEqual(parseSource('https://gaana.com/playlist/gaana-dj-all-time-top-50'), {
    platform: 'gaana',
    kind: 'playlist',
    id: 'gaana-dj-all-time-top-50',
  });

  assert.deepEqual(parseSource('https://www.deezer.com/en/playlist/908622995'), {
    platform: 'deezer',
    kind: 'playlist',
    id: '908622995',
  });
});

test('albums and single songs are links too', () => {
  assert.equal(parseSource('https://music.apple.com/gb/album/the-art-of-loving/1817609404')?.kind, 'album');
  assert.equal(parseSource('https://music.apple.com/us/song/man-i-need/1817609509')?.kind, 'track');
  assert.equal(parseSource('https://www.deezer.com/track/3135556')?.kind, 'track');
  assert.equal(parseSource('https://gaana.com/song/dhurandhar-title-track')?.kind, 'track');
  // JioSaavn album tokens really do start with a comma.
  assert.deepEqual(parseSource('https://www.jiosaavn.com/album/saathiya/,yMDSprOAgE_'), {
    platform: 'saavn',
    kind: 'album',
    id: ',yMDSprOAgE_',
  });
});

test('Apple ?i= names the song, not the album it sits on', () => {
  // Apple's own share sheet writes this for a single track, and importing the
  // whole album instead would be a different thing from what was shared.
  assert.deepEqual(
    parseSource('https://music.apple.com/us/album/the-art-of-loving/1817609404?i=1817609509'),
    { platform: 'apple', kind: 'track', id: '1817609509', store: 'us' },
  );
});

test('Apple legacy itunes.apple.com and geo. hosts parse the same', () => {
  // Old share links (and Apple's storefront-redirect host) carry the same path;
  // the reader rebuilds a music.apple.com URL from the id, so they just work.
  assert.deepEqual(
    parseSource('https://itunes.apple.com/us/album/the-art-of-loving/1817609404'),
    { platform: 'apple', kind: 'album', id: '1817609404', store: 'us' },
  );
  assert.equal(
    parseSource('https://geo.music.apple.com/gb/album/x/1817609404?i=1817609509')?.id,
    '1817609509',
  );
});

test('the storefront is optional and never invented from a slug', () => {
  assert.equal(parseSource('https://music.apple.com/playlist/x/pl.abcdef123456')?.store, 'us');
  assert.equal(parseSource('https://music.apple.com/in/playlist/x/pl.abcdef123456')?.store, 'in');
});

test('a link to the right site but the wrong page is not a playlist', () => {
  assert.equal(parseSource('https://gaana.com/artist/arijit-singh'), null);
  assert.equal(parseSource('https://www.deezer.com/en/artist/384236'), null);
  assert.equal(parseSource('https://music.apple.com/us/artist/olivia-dean/1487253329'), null);
  assert.equal(parseSource('https://www.jiosaavn.com/'), null);
  assert.equal(parseSource('https://music.apple.com/us/playlist/todays-hits/notaplaylistid'), null);
});

test('a host that merely contains ours is rejected', () => {
  // Anchored host checks, for the same reason `lib/yt.ts` anchors its own: a
  // check that accepts an attacker's domain is not a check.
  assert.equal(parseSource('https://gaana.com.evil.test/playlist/x'), null);
  assert.equal(parseSource('https://deezer.com.evil.test/playlist/1'), null);
  assert.equal(parseSource('https://notmusic.apple.com/us/playlist/x/pl.abcdef123456'), null);
  assert.equal(parseSource('https://example.com/playlist/1'), null);
  assert.equal(parseSource(''), null);
  assert.equal(parseSource('not a link at all'), null);
});

test('a smuggled header is not an id', () => {
  // `new URL()` strips tabs and newlines while parsing, so this arrives looking
  // like one innocent token — the exact hole `lib/yt.ts` documents.
  assert.equal(parseSource('https://www.deezer.com/playlist/908622995\r\nX-Evil: 1'), null);
  assert.equal(parseSource('https://gaana.com/playlist/list\r\nX-Evil: 1'), null);
});

test('entities in titles are turned back into characters', () => {
  // Left alone these go into the YouTube search query, where they match nothing.
  assert.equal(decodeEntities('Tum Se Hi &amp; Tum'), 'Tum Se Hi & Tum');
  assert.equal(decodeEntities('It&#039;s My Life'), "It's My Life");
  assert.equal(decodeEntities('Caf&#xe9;'), 'Café');
  // A thing that only looks like an entity is left exactly as it was.
  assert.equal(decodeEntities('AT&T Rock &notanentity;'), 'AT&T Rock &notanentity;');
});

// ── Apple Music ─────────────────────────────────────────────────────────────

const applePage = (sections: unknown) =>
  `<html><body><script type="application/json" id="serialized-server-data">${JSON.stringify({
    data: [{ data: { sections, seoData: { pageTitle: 'Today’s Hits - Playlist - Apple Music' } } }],
  })}</script></body></html>`;

test('Apple: the track list is the track list, not the rail below it', () => {
  const list = parseApple(
    applePage([
      {
        itemKind: 'containerDetailHeaderLockup',
        items: [
          {
            title: 'Today’s Hits',
            artwork: { dictionary: { url: 'https://is1-ssl.mzstatic.com/a.png/{w}x{h}bb.{f}' } },
          },
        ],
      },
      {
        itemKind: 'trackLockup',
        items: [
          { title: 'Man I Need', artistName: 'Olivia Dean', duration: 184000 },
          { title: 'Golden', artistName: 'HUNTR/X', duration: 194000 },
        ],
      },
      // The trap: recommendations use item shapes indistinguishable from a track.
      { itemKind: 'bubbleLockup', items: [{ title: 'Sabrina Carpenter', artistName: 'Artist' }] },
      { itemKind: 'squareLockup', items: [{ title: 'Some Other Album', artistName: 'Someone' }] },
    ]),
    'playlist',
  );

  assert.equal(list?.title, 'Today’s Hits');
  assert.equal(list?.art, 'https://is1-ssl.mzstatic.com/a.png/300x300bb.jpg');
  assert.deepEqual(
    list?.tracks.map((t) => t.title),
    ['Man I Need', 'Golden'],
  );
  assert.equal(list?.tracks[0].artist, 'Olivia Dean');
  assert.equal(list?.tracks[0].durationMs, 184000);
});

test('Apple: a song page is one song, read from its header', () => {
  // A song page has no trackLockup at all — only the header and four rails of
  // "more like this", every one of which would otherwise be imported.
  const list = parseApple(
    applePage([
      { itemKind: 'songDetailHeader', items: [{ title: 'Man I Need', artists: 'Olivia Dean' }] },
      { itemKind: 'songDetailItemLockup', items: [{ title: 'Another Song', artists: 'Someone' }] },
    ]),
    'track',
  );
  assert.deepEqual(
    list?.tracks.map((t) => `${t.title} — ${t.artist}`),
    ['Man I Need — Olivia Dean'],
  );
});

test('Apple: a page with nothing in it is nothing, not an empty playlist', () => {
  assert.equal(parseApple('<html>no blob here</html>', 'playlist'), null);
  assert.equal(parseApple(applePage([]), 'playlist'), null);
  assert.equal(
    parseApple(
      '<script type="application/json" id="serialized-server-data">{ not json </script>',
      'playlist',
    ),
    null,
  );
});

// ── JioSaavn ────────────────────────────────────────────────────────────────

test('JioSaavn: a playlist answers with `list`, a song with `songs`', () => {
  const playlist = parseSaavn(
    {
      title: 'Trending Today',
      image: 'https://c.saavncdn.com/x-150x150.jpg',
      list: [
        {
          title: 'Saathiya',
          subtitle: 'Darshan Raval - Saathiya',
          image: 'https://c.saavncdn.com/694/a-150x150.jpg',
          more_info: { duration: '193', artistMap: { primary_artists: [{ name: 'Darshan Raval' }] } },
        },
      ],
    },
    'playlist',
  );
  assert.equal(playlist?.title, 'Trending Today');
  assert.equal(playlist?.tracks[0].artist, 'Darshan Raval');
  assert.equal(playlist?.tracks[0].durationMs, 193_000);
  // The cover is asked for at a size worth showing.
  assert.equal(playlist?.tracks[0].art, 'https://c.saavncdn.com/694/a-500x500.jpg');

  const song = parseSaavn({ songs: [{ title: 'Saathiya &amp; More' }] }, 'track');
  assert.equal(song?.tracks.length, 1);
  assert.equal(song?.tracks[0].title, 'Saathiya & More');
});

test('JioSaavn: without an artist map, the subtitle gives up only its artists', () => {
  // `subtitle` is "<artists> - <album>". Using it whole put the album name into
  // the search query twice over.
  const list = parseSaavn(
    { list: [{ title: 'Saathiya', subtitle: 'Darshan Raval - Saathiya' }] },
    'playlist',
  );
  assert.equal(list?.tracks[0].artist, 'Darshan Raval');
});

test('JioSaavn: an empty answer is null', () => {
  assert.equal(parseSaavn({}, 'playlist'), null);
  assert.equal(parseSaavn({ list: [{ title: '' }] }, 'playlist'), null);
});

// ── Gaana ───────────────────────────────────────────────────────────────────

const gaanaPage = (state: unknown) =>
  `<html><script id="preloaded-state" type="application/json">window.__PRELOADED_STATE__ = ${JSON.stringify(state)};</script></html>`;

test('Gaana: the playlist is read from its own branch, not from trending', () => {
  const list = parseGaana(
    gaanaPage({
      // Every one of these rails is a list of songs in exactly the shape below,
      // which is why the detail branch is addressed rather than searched for.
      global: { trendingSongs: [{ track_title: 'Not This One', artist: [{ name: 'Nobody' }] }] },
      playlist: {
        playlistDetail: {
          playlist: { title: 'All Time Top 100', atw: 'https://a10.gaanacdn.com/cover.jpg' },
          tracks: [
            {
              track_title: 'Headlights (feat. KIDDO)',
              duration: '158',
              atw: 'https://a10.gaanacdn.com/a.jpg',
              artist: [{ name: 'Alok' }, { name: 'Alan Walker' }],
            },
          ],
        },
      },
    }),
    'playlist',
  );

  assert.equal(list?.title, 'All Time Top 100');
  assert.deepEqual(
    list?.tracks.map((t) => t.title),
    ['Headlights (feat. KIDDO)'],
  );
  assert.equal(list?.tracks[0].artist, 'Alok, Alan Walker');
  assert.equal(list?.tracks[0].durationMs, 158_000);
});

test('Gaana: an album and a song each have their own branch', () => {
  const album = parseGaana(
    gaanaPage({ album: { albumDetail: { tracks: [{ track_title: 'Dhurandhar' }] } } }),
    'album',
  );
  assert.equal(album?.tracks[0].title, 'Dhurandhar');

  const song = parseGaana(
    gaanaPage({ song: { songDetail: { tracks: [{ track_title: 'Dhurandhar &#039;25' }] } } }),
    'track',
  );
  assert.equal(song?.tracks[0].title, "Dhurandhar '25");

  // The album's branch is empty on a playlist page and must not be borrowed.
  assert.equal(parseGaana(gaanaPage({ playlist: { playlistDetail: {} } }), 'album'), null);
  assert.equal(parseGaana('<html>nothing</html>', 'playlist'), null);
});

// ── Deezer ──────────────────────────────────────────────────────────────────

test('Deezer: a playlist, and a single track that is its own list', () => {
  const list = parseDeezer(
    {
      title: 'En mode 60',
      picture_medium: 'https://cdn-images.dzcdn.net/p.jpg',
      tracks: {
        data: [
          {
            title: 'Hey Jude',
            duration: 429,
            artist: { name: 'The Beatles' },
            album: { cover_medium: 'https://cdn-images.dzcdn.net/c.jpg' },
          },
        ],
      },
    },
    'playlist',
  );
  assert.equal(list?.title, 'En mode 60');
  assert.equal(list?.tracks[0].durationMs, 429_000);
  assert.equal(list?.tracks[0].art, 'https://cdn-images.dzcdn.net/c.jpg');

  const track = parseDeezer(
    { title: 'Harder, Better, Faster, Stronger', duration: 224, artist: { name: 'Daft Punk' } },
    'track',
  );
  assert.equal(track?.tracks.length, 1);
  assert.equal(track?.tracks[0].artist, 'Daft Punk');
});

test('Deezer: a 200 carrying an error is still a failure', () => {
  // Deezer answers a missing or private list with 200 and an `error` object,
  // which read as a successful empty playlist.
  assert.equal(parseDeezer({ error: { type: 'DataException' } }, 'playlist'), null);
  assert.equal(parseDeezer({ tracks: { data: [] } }, 'playlist'), null);
});

/**
 * Our own share links. Pasting one into the queue's merge box used to fail:
 * it rewrites to no source, so it fell through every branch and came back as
 * "could not read that link".
 */
test('a share link is recognised by its code or its bundle', () => {
  // Verbatim from the report.
  assert.deepEqual(selfShareLink('https://mehfilmusic.vercel.app/?s=ndi538cid'), {
    code: 'ndi538cid',
    bundle: null,
  });
  assert.deepEqual(selfShareLink('https://mehfil-mu.vercel.app/?s=ndi538cid'), {
    code: 'ndi538cid',
    bundle: null,
  });
  const inline = selfShareLink('https://mehfilmusic.vercel.app/?bundle=eyJ2IjoxfQ');
  assert.equal(inline?.bundle, 'eyJ2IjoxfQ');
  assert.equal(inline?.code, null);
});

test("another site's ?s= is not ours", () => {
  // The guard that stops this claiming every short query parameter on the web.
  assert.equal(selfShareLink('https://example.com/?s=hello'), null, 'wrong length');
  assert.equal(selfShareLink('https://example.com/?s=NDI538CID'), null, 'wrong case');
  assert.equal(selfShareLink('https://example.com/?s=ndi538ci0'), null, '0 is not in the alphabet');
  assert.equal(selfShareLink('https://example.com/?s=ndi538cil'), null, 'l is not in the alphabet');
  assert.equal(selfShareLink('https://open.spotify.com/playlist/abc?si=EXdiZRDJ'), null, 'si, not s');
});

test('a link with neither is left alone', () => {
  assert.equal(selfShareLink('https://open.spotify.com/playlist/5jsCtcQpuA8G5Awq289f7p'), null);
  assert.equal(selfShareLink('https://www.youtube.com/playlist?list=PL123'), null);
  assert.equal(selfShareLink('not a url at all'), null);
  assert.equal(selfShareLink(''), null);
});

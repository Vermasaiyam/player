/**
 * Reading a playlist from a service that is not YouTube.
 *
 * None of these is an official API and none of them needs a key, an account or
 * a token. Each one publishes the song list on a page (or an endpoint) its own
 * web player already reads, and that is what is read here:
 *
 *   - Apple Music — the `serialized-server-data` blob on the catalogue page.
 *   - JioSaavn    — `api.php?__call=webapi.get`, what their web player calls.
 *   - Gaana       — `window.__PRELOADED_STATE__` on the page.
 *   - Deezer      — `api.deezer.com`, which is public and unauthenticated.
 *   - Spotify     — see `lib/spotify.ts`; it is read the same way and joins in
 *                   here so every source has one door.
 *
 * NOTHING IS PLAYED FROM ANY OF THEM. What comes back is titles, artists,
 * durations and cover art; each song is then matched to a YouTube video (see
 * `lib/resolve.ts`) and played through the same embed as everything else. So a
 * reader's job is only ever to turn a link into a list of song names.
 *
 * Every one of these can break without notice, and — the dangerous part — an
 * empty result looks exactly like a private playlist. So the shapes are pinned
 * by `lib/import.test.mts`, and every lookup below addresses the track list
 * DIRECTLY rather than searching for it: these pages all carry recommendation
 * rails built from the same shapes, and a naive walk comes back with a
 * plausible list of the wrong songs.
 *
 * Server only — the link parsing that the browser also needs is in
 * `lib/importLinks.ts`.
 */

import { singleflight } from './singleflight';
import { fetchSpotifyList } from './spotify';
import type { ImportKind, ImportedList, Source } from './importLinks';
import { decodeEntities } from './importLinks';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * A page big enough to be a track list and small enough to buffer on a shared
 * instance. Apple's catalogue pages are the largest of these at ~450KB.
 */
const MAX_BYTES = 8_000_000;

// ── reading ─────────────────────────────────────────────────────────────────

/**
 * One shared fetch per list: a link doing the rounds in a group chat is the
 * exact case where everybody arrives within the same few seconds.
 */
export function fetchList(source: Source): Promise<ImportedList | null> {
  const key = `import:${source.platform}:${source.kind}:${source.id}`;
  return singleflight(key, () => read(source));
}

async function read(source: Source): Promise<ImportedList | null> {
  switch (source.platform) {
    case 'spotify': {
      const list = await fetchSpotifyList(source.kind, source.id);
      return list && { platform: 'spotify', ...list };
    }
    case 'apple':
      return readApple(source);
    case 'saavn':
      return readSaavn(source);
    case 'gaana':
      return readGaana(source);
    case 'deezer':
      return readDeezer(source);
  }
}

/**
 * Two attempts, briefly apart — the same rule as `lib/spotify.ts`.
 *
 * These hosts serve anyone, but not always a shared one: a single refused or
 * throttled request would otherwise fail the whole import, and the listener is
 * told their public playlist is not public. Most of those are transient.
 */
async function fetchText(url: string): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await new Promise((r) => setTimeout(r, 400));
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) continue;
      // The body has to be read fully to find the blob inside it. Anything
      // claiming far more than a page is not one, and is not worth buffering.
      if (Number(res.headers.get('content-length')) > MAX_BYTES) return null;
      return await res.text();
    } catch {
      /* try once more, then give up */
    }
  }
  return null;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const text = await fetchText(url);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function clean(value: unknown): string {
  return typeof value === 'string' ? decodeEntities(value).trim() : '';
}

/** Drops the untitled and gives up rather than returning an empty list. */
function assemble(list: ImportedList): ImportedList | null {
  const tracks = list.tracks.filter((t) => t.title);
  return tracks.length ? { ...list, tracks } : null;
}

// ── Apple Music ─────────────────────────────────────────────────────────────

type AppleSection = {
  itemKind?: string;
  items?: {
    title?: string;
    artistName?: string;
    artists?: string;
    duration?: number;
    trackCount?: number;
    artwork?: { dictionary?: { url?: string } };
  }[];
};

/**
 * Apple's catalogue page carries the whole thing in one JSON blob, and the SLUG
 * IN THE LINK IS DECORATIVE — `…/playlist/x/pl.abc` redirects to the real one,
 * which is why only the id is kept and the path is rebuilt here.
 *
 * `sections` is a flat list of rails, and the recommendations at the bottom
 * ("featured artists", "you might also like") are shaped like the track list.
 * Only `trackLockup` is the track list; a song page has no track list at all
 * and is read from its `songDetailHeader` instead.
 */
async function readApple(source: Source): Promise<ImportedList | null> {
  const kind = source.kind === 'track' ? 'song' : source.kind;
  const html = await fetchText(
    `https://music.apple.com/${source.store ?? 'us'}/${kind}/x/${encodeURIComponent(source.id)}`,
  );
  return html ? parseApple(html, source.kind) : null;
}

export function parseApple(html: string, kind: ImportKind): ImportedList | null {
  const blob = html.match(
    /<script type="application\/json" id="serialized-server-data">([\s\S]*?)<\/script>/,
  );
  if (!blob) return null;

  let sections: AppleSection[];
  let pageTitle = '';
  try {
    const data = JSON.parse(blob[1]) as {
      data?: { data?: { sections?: AppleSection[]; seoData?: { pageTitle?: string } } }[];
    };
    sections = data.data?.[0]?.data?.sections ?? [];
    pageTitle = data.data?.[0]?.data?.seoData?.pageTitle ?? '';
  } catch {
    return null;
  }

  const of = (itemKind: string) => sections.find((s) => s.itemKind === itemKind)?.items ?? [];
  const header = of('containerDetailHeaderLockup')[0] ?? of('songDetailHeader')[0];
  const rows = of('trackLockup');

  // A song page is one song: its header IS the track.
  const items = rows.length ? rows : header ? [header] : [];

  return assemble({
    platform: 'apple',
    kind,
    // The page title is "<name> - Playlist - Apple Music"; the header lockup
    // has the name on its own, so it is preferred.
    title: clean(header?.title) || clean(pageTitle.split(' - ')[0]) || 'Apple Music',
    art: appleArt(header?.artwork?.dictionary?.url),
    tracks: items.map((item) => ({
      title: clean(item.title),
      artist: clean(item.artistName ?? item.artists),
      durationMs: typeof item.duration === 'number' ? item.duration : 0,
      art: appleArt(item.artwork?.dictionary?.url),
    })),
  });
}

/**
 * Apple hands out a template — `…/{w}x{h}bb.{f}` — rather than a URL, and left
 * unfilled it is a 404. 300px covers a 56px row on a retina screen at a
 * fraction of the 3000px original.
 */
function appleArt(template: string | undefined): string | null {
  if (!template || !template.startsWith('https://')) return null;
  return template.replace('{w}x{h}', '300x300').replace('{f}', 'jpg');
}

// ── JioSaavn ────────────────────────────────────────────────────────────────

type SaavnSong = {
  title?: string;
  subtitle?: string;
  image?: string;
  more_info?: {
    duration?: string | number;
    artistMap?: { primary_artists?: { name?: string }[] };
  };
};

/**
 * The endpoint JioSaavn's own web player calls. `type` and the token come
 * straight from the link; everything else is the fixed preamble it sends.
 *
 * A playlist and an album answer with `list`, a song with `songs` — the only
 * difference between the three.
 */
async function readSaavn(source: Source): Promise<ImportedList | null> {
  const type = source.kind === 'track' ? 'song' : source.kind;
  const data = await fetchJson<{
    title?: string;
    image?: string;
    list?: SaavnSong[];
    songs?: SaavnSong[];
  }>(
    'https://www.jiosaavn.com/api.php?__call=webapi.get' +
      `&token=${encodeURIComponent(source.id)}&type=${type}` +
      // 500 is far past any playlist anyone actually keeps, and the response is
      // titles rather than audio, so it stays small.
      '&p=1&n=500&includeMetaTags=0&ctx=web6dot0&api_version=4&_format=json&_marker=0',
  );
  return data ? parseSaavn(data, source.kind) : null;
}

export function parseSaavn(
  data: { title?: string; image?: string; list?: SaavnSong[]; songs?: SaavnSong[] },
  kind: ImportKind,
): ImportedList | null {
  const songs = data.list ?? data.songs ?? [];
  const first = songs[0];

  return assemble({
    platform: 'saavn',
    kind,
    title: clean(data.title) || clean(first?.title) || 'JioSaavn',
    art: saavnArt(data.image ?? first?.image),
    tracks: songs.map((song) => ({
      title: clean(song.title),
      // `subtitle` is "<artists> - <album>", so the artist map is the honest
      // half of it — falling back only when the map is missing.
      artist:
        song.more_info?.artistMap?.primary_artists
          ?.map((a) => clean(a.name))
          .filter(Boolean)
          .join(', ') || clean(song.subtitle).split(' - ')[0],
      durationMs: Number(song.more_info?.duration ?? 0) * 1000 || 0,
      art: saavnArt(song.image),
    })),
  });
}

/** Their covers come as 150x150; the same file exists at 500. */
function saavnArt(url: string | undefined): string | null {
  if (!url || !url.startsWith('https://')) return null;
  return url.replace('150x150', '500x500');
}

// ── Gaana ───────────────────────────────────────────────────────────────────

type GaanaTrack = {
  track_title?: string;
  duration?: string | number;
  atw?: string;
  artwork?: string;
  artist?: { name?: string }[];
};

/**
 * Gaana renders on the server and leaves the state it rendered from in the
 * page. The state holds every rail on the page — trending, recommended, the
 * footer — all of them lists of songs shaped exactly like the one we want, so
 * the detail branch is addressed directly rather than searched for.
 */
async function readGaana(source: Source): Promise<ImportedList | null> {
  const kind = source.kind === 'track' ? 'song' : source.kind;
  const html = await fetchText(`https://gaana.com/${kind}/${encodeURIComponent(source.id)}`);
  return html ? parseGaana(html, source.kind) : null;
}

export function parseGaana(html: string, kind: ImportKind): ImportedList | null {
  const blob = html.match(/<script id="preloaded-state"[^>]*>([\s\S]*?)<\/script>/);
  if (!blob) return null;

  let state: Record<string, Record<string, { tracks?: GaanaTrack[]; playlist?: { title?: string; atw?: string }; album?: { title?: string; atw?: string }; atw?: string }>>;
  try {
    state = JSON.parse(blob[1].trim().replace(/^window\.__PRELOADED_STATE__\s*=\s*/, '').replace(/;$/, ''));
  } catch {
    return null;
  }

  const detail =
    kind === 'playlist'
      ? state.playlist?.playlistDetail
      : kind === 'album'
        ? state.album?.albumDetail
        : state.song?.songDetail;
  const tracks = detail?.tracks ?? [];
  const head = detail?.playlist ?? detail?.album;

  return assemble({
    platform: 'gaana',
    kind,
    title: clean(head?.title) || clean(tracks[0]?.track_title) || 'Gaana',
    art: gaanaArt(head?.atw ?? detail?.atw ?? tracks[0]?.atw),
    tracks: tracks.map((track) => ({
      title: clean(track.track_title),
      artist: (track.artist ?? [])
        .map((a) => clean(a.name))
        .filter(Boolean)
        .join(', '),
      durationMs: Number(track.duration ?? 0) * 1000 || 0,
      art: gaanaArt(track.atw ?? track.artwork),
    })),
  });
}

function gaanaArt(url: string | undefined): string | null {
  return url && url.startsWith('https://') ? url : null;
}

// ── Deezer ──────────────────────────────────────────────────────────────────

type DeezerTrack = {
  title?: string;
  duration?: number;
  artist?: { name?: string };
  album?: { cover_medium?: string };
};

/**
 * The one genuinely public API here: no key, no token, documented. What it
 * returns in one response is the ceiling on an import — a very long playlist is
 * paged, and following those pages is not worth the extra round trips for the
 * tail of a list nobody reaches.
 */
async function readDeezer(source: Source): Promise<ImportedList | null> {
  const data = await fetchJson<{
    title?: string;
    name?: string;
    picture_medium?: string;
    cover_medium?: string;
    tracks?: { data?: DeezerTrack[] };
    error?: unknown;
  } & DeezerTrack>(`https://api.deezer.com/${source.kind}/${encodeURIComponent(source.id)}`);
  return data ? parseDeezer(data, source.kind) : null;
}

export function parseDeezer(
  data: {
    title?: string;
    name?: string;
    picture_medium?: string;
    cover_medium?: string;
    tracks?: { data?: DeezerTrack[] };
    error?: unknown;
  } & DeezerTrack,
  kind: ImportKind,
): ImportedList | null {
  // Deezer answers a missing or private list with 200 and an `error` object.
  if (data.error) return null;

  const rows = data.tracks?.data ?? (data.title ? [data as DeezerTrack] : []);

  return assemble({
    platform: 'deezer',
    kind,
    title: clean(data.title ?? data.name) || 'Deezer',
    art: deezerArt(data.picture_medium ?? data.cover_medium ?? rows[0]?.album?.cover_medium),
    tracks: rows.map((track) => ({
      title: clean(track.title),
      artist: clean(track.artist?.name),
      durationMs: Number(track.duration ?? 0) * 1000 || 0,
      art: deezerArt(track.album?.cover_medium),
    })),
  });
}

function deezerArt(url: string | undefined): string | null {
  return url && url.startsWith('https://') ? url : null;
}

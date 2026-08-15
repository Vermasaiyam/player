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
import type { DeezerTrack, ImportedList, SaavnSong, Source } from './importParse';
import { parseApple, parseDeezer, parseGaana, parseSaavn } from './importParse';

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

// ── Apple Music ─────────────────────────────────────────────────────────────

async function readApple(source: Source): Promise<ImportedList | null> {
  const kind = source.kind === 'track' ? 'song' : source.kind;
  const html = await fetchText(
    `https://music.apple.com/${source.store ?? 'us'}/${kind}/x/${encodeURIComponent(source.id)}`,
  );
  return html ? parseApple(html, source.kind) : null;
}

// ── JioSaavn ────────────────────────────────────────────────────────────────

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

// ── Gaana ───────────────────────────────────────────────────────────────────

async function readGaana(source: Source): Promise<ImportedList | null> {
  const kind = source.kind === 'track' ? 'song' : source.kind;
  const html = await fetchText(`https://gaana.com/${kind}/${encodeURIComponent(source.id)}`);
  return html ? parseGaana(html, source.kind) : null;
}

// ── Deezer ──────────────────────────────────────────────────────────────────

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

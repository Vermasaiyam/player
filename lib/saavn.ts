import { desEcbDecrypt } from './des';
import { isCompilationAlbum, songTitleKey } from './format';
import { parseArtistToken } from './saavnArtist';
import { singleflight } from './singleflight';
import { parseSaavnLists, type SaavnListHit, listQueries, mergeSaavnLists } from './saavnLists';
import { clean, isShort, namesTheFilm, pickBest, titleSides, type SaavnSong } from './saavnMatch';

/**
 * A song name → a direct, playable audio URL from JioSaavn's own catalogue.
 *
 * WHY THIS EXISTS. The `<audio>` engine (lib/audioEngine) needs a real audio
 * URL to give a phone background playback, and YouTube does not hand those out
 * — which is what `/api/stream` used a self-hosted cobalt instance for. JioSaavn
 * returns one directly: search its public endpoint, and each hit carries an
 * `encrypted_media_url` that decrypts to a plain `aac.saavncdn.com` file. No
 * extraction service to run, no datacenter-IP blocking, and the URL plays
 * straight through `<audio>` (and so, in the background) on any network.
 *
 * Server-only: JioSaavn's endpoint sends no CORS headers, so a browser cannot
 * call it, and the DES step (lib/des) belongs on the server anyway. The match
 * scorer lives in lib/saavnMatch so it can be unit-tested on its own.
 *
 * Catalogue is Indian-music-heavy — a miss is normal and the caller falls back
 * to YouTube. Audio only.
 */

const SEARCH =
  'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6&p=1&q=';

// JioSaavn encrypts every media URL with single DES-ECB under this fixed,
// public key (the same one their own web player uses).
const DES_KEY = Buffer.from('38346591', 'utf8');

/**
 * Best direct audio URL for a song, or null when JioSaavn has no confident
 * match / the request failed (caller then falls back to YouTube). [title] may be
 * a messy YouTube-style title; [artist] disambiguates covers and remixes.
 * Coalesced so a shared playlist's simultaneous plays of one track make one
 * upstream call.
 */
export async function resolveSaavn(
  title: string,
  artist?: string,
  /** The video's length in seconds, so a cover of the right name loses. */
  seconds?: number,
  /**
   * We hold the EXACT video for this track (a YouTube-sourced play, not an
   * import). Then a JioSaavn substitute must be verifiably the same recording:
   * an exact length match, or — with no length to check — nothing, so the exact
   * video plays instead and the audio can never differ from what's on screen.
   */
  strict = false,
): Promise<string | null> {
  // A Short is never in a music catalogue, so the search cannot succeed —
  // and it runs before the video can start. See isShort.
  if (isShort(title)) return null;
  // Strict but no length to verify against (a bare ?v= video oEmbed carries no
  // duration): don't gamble on a same-title recording — let the exact video's
  // own audio play through the embed. Imports (strict=false) are unaffected.
  if (strict && !(seconds && seconds > 0)) return null;
  // Strict but no artist to disambiguate. A generic title ("Taare", "Farak") plus
  // a matching length still resolves the WRONG same-title recording — length and
  // title alone can't separate two different songs of the same name, only the
  // artist can. We hold the EXACT video, so play its own audio through the embed
  // rather than gamble. A YouTube single WITH a parsed artist still resolves;
  // imports (strict off) are unaffected.
  if (strict && !(artist && artist.trim())) return null;
  const wantTitle = clean(title);
  if (!wantTitle) return null;
  const found = await lookup(wantTitle, artist, seconds, title, undefined, strict);
  if (found) return found;

  /**
   * NOTHING UNDER THE WHOLE TITLE — so try it as "artist - song".
   *
   * See `titleSides`. Only on a miss, so the common case still costs one
   * search, and a miss is otherwise a song that loses background playback for
   * the rest of the list. Sequential rather than in parallel: the first side is
   * right about half the time, and the second search is then never made.
   */
  for (const side of titleSides(wantTitle)) {
    const hit = await lookup(side, artist, seconds, title, undefined, strict);
    if (hit) return hit;
  }

  /**
   * LAST RESORT: search by TITLE ALONE, but still SCORE with the artist.
   *
   * The imported credit is spliced into JioSaavn's search text, and a verbose
   * or oddly-tagged one ("Rasraj Ji Maharaj, Baljeet Singh Chahal", "Ravindra
   * Jain") dilutes the query enough to push the real recording out of the six
   * results the endpoint returns — so a song that IS in the catalogue is never
   * seen, and loses background playback for the rest of the list. The dilution
   * is purely a SEARCH-TEXT problem: the catalogue's credit for these tracks
   * still matches, so the artist stays in SCORING, where it keeps rejecting a
   * cover of an artist the catalogue lacks (Adele's "Someone Like You" is every
   * hit here, and none of them is her). Only after every artist-query attempt
   * missed, so nothing that resolves today pays the extra round trip.
   */
  if (artist) {
    const bare = await lookup(wantTitle, artist, seconds, title, '', strict);
    if (bare) return bare;
  }
  return null;
}

async function lookup(
  wantTitle: string,
  artist?: string,
  seconds?: number,
  /** The untouched title, for the film-name check in pickBest. */
  context?: string,
  /**
   * What goes in the SEARCH text, when it must differ from the scoring artist.
   * Defaults to `artist`; passed `''` by the last resort so the credit still
   * scores the results without narrowing the search that has to find them.
   */
  searchArtist: string | undefined = artist,
  /** Exact-video track: enforce the length, no film-cut forgiveness. */
  strict = false,
): Promise<string | null> {
  const q = searchArtist ? `${wantTitle} ${searchArtist}` : wantTitle;
  return singleflight(`saavn:${q.toLowerCase()}`, async () => {
    let results: SaavnSong[];
    try {
      const res = await fetch(SEARCH + encodeURIComponent(q), {
        headers: { Accept: 'application/json' },
        next: { revalidate: 604_800 }, // a song's match does not move
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { results?: SaavnSong[] };
      results = body.results ?? [];
    } catch {
      return null;
    }
    /**
     * Length first, then without it.
     *
     * Weighing the video's length is what stops a cover of the right name
     * playing over the top of the song — but it can also push the ONLY
     * recording there is below the bar, and on the website a track with no
     * audio is not a track with the wrong audio, it is a track that gets
     * skipped. So the strict pass runs first and a lenient one catches what it
     * dropped: the right length wins whenever a right-length option exists,
     * and nothing that would have played stops playing.
     */
    // The lenient second pass (no length) rescues the only recording when its
    // length is uncertain — but under strict we hold the exact video, so we'd
    // rather fall back to it than accept an off-length cut.
    const song =
      pickBest(results, wantTitle, artist, seconds, context, strict) ??
      (seconds && !strict ? pickBest(results, wantTitle, artist) : undefined);
    if (!song) return null;

    /**
     * THE LAST WORD ON "IS THIS THE SAME RECORDING", AND IT IS HERE.
     *
     * The lenient second pass above deliberately accepts a wrong length, so
     * the only recording there is still plays. That was right when nothing
     * downstream could tell a film cut from a cover — and the client answered
     * it by refusing anything out of tolerance once the file was open, which
     * threw away the good case along with the bad.
     *
     * `pickBest` now has better evidence than a duration: whether the video
     * names the film this recording comes from. So the decision belongs here,
     * once, with all of it — and the client trusts a URL it is given.
     *
     * Out of tolerance and no film in common: no audio. Out of tolerance and
     * the same soundtrack: the album cut of a song trimmed for the screen, and
     * worth playing.
     */
    if (seconds && seconds > 0) {
      const got = Number(song.more_info?.duration ?? 0);
      const off = got > 0 && Math.abs(got - seconds) > Math.max(12, seconds * 0.08);
      // strict (exact video held): no film-cut forgiveness — an off-length match
      // is refused so the exact video plays and audio can't differ from video.
      const forgiven = !strict && namesTheFilm(song, context ?? '', wantTitle);
      if (off && !forgiven) return null;
    }

    const enc = song.more_info?.encrypted_media_url;
    if (!enc) return null;
    let url: string;
    try {
      url = desEcbDecrypt(DES_KEY, Buffer.from(enc, 'base64')).toString('utf8');
    } catch {
      return null;
    }
    if (!/^https:\/\/\S+\.mp4$/.test(url)) return null; // not the shape we expect

    // URLs come back as _96; upgrade when the song offers 320 kbps.
    const has320 = song.more_info?.['320kbps'] === true || song.more_info?.['320kbps'] === 'true';
    return has320 ? url.replace('_96.mp4', '_320.mp4') : url;
  });
}

export type SaavnSearchHit = {
  title: string;
  artist?: string;
  image?: string;
  seconds?: number;
};

/**
 * A fast catalogue search for a LIST of songs (the onboarding wizard / a "Made
 * for you" shelf) — one JSON call, no YouTube scrape. Playable hits only, in
 * JioSaavn's own order. Display fields only: playback resolves each song on
 * demand exactly like an imported track, so no audio URL is returned. Empty on
 * any failure. Server-only (JioSaavn sends no CORS).
 */
export async function searchSaavn(query: string, limit = 20): Promise<SaavnSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const url =
    `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json` +
    `&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=1&q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { results?: unknown };
    if (!Array.isArray(body.results)) return [];
    return rowsToHits(body.results as Record<string, unknown>[]);
  } catch {
    return [];
  }
}

/**
 * WHAT IS ACTUALLY TRENDING, in one language — JioSaavn's own chart.
 *
 * The "Popular right now" shelf used to be a search for the word "trending",
 * which works in India (the catalogue answers to it) and fails everywhere else:
 * "top english songs" returns Kiya Kiya, "pop hits" returns Popat Bole, because
 * the search is weighted to India. This endpoint takes the language as a
 * parameter, so the chart is real on both sides — and it MOVES, which a fixed
 * list of five artist names never did.
 *
 * Same row shape as a search result, so it parses through rowsToHits. Empty on
 * any failure; the caller falls back to the market's artist seeds.
 */
export async function trendingSaavn(language: string, limit = 20): Promise<SaavnSearchHit[]> {
  const lang = language.trim().toLowerCase();
  if (!/^[a-z]+$/.test(lang)) return [];
  const url =
    `https://www.jiosaavn.com/api.php?__call=content.getTrending&_format=json` +
    `&_marker=0&api_version=4&ctx=web6dot0&entity_type=song&entity_language=${lang}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      // Six hours: a chart that moves daily, without asking for it per visitor.
      next: { revalidate: 21_600 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    // A bare array here, not the { results } a search returns.
    const body = (await res.json()) as unknown;
    if (!Array.isArray(body)) return [];
    return rowsToHits(body as Record<string, unknown>[]).slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Albums and playlists for a query — see lib/saavnLists. search.getResults is
 * songs only; autocomplete.get returns albums/playlists alongside, each with the
 * public URL the link import opens. Empty on any failure. Server-only.
 */
export async function searchSaavnLists(query: string): Promise<SaavnListHit[]> {
  const queries = listQueries(query);
  if (queries.length === 0) return [];
  // Fuzzy: the words as typed AND with the filler stripped ("dhurandar songs"
  // → "dhurandar"), so a typo or an extra word still finds the album.
  const found = mergeSaavnLists(await Promise.all(queries.map(fetchSaavnLists)));
  // Autocomplete forgives a misspelt ALBUM but not a misspelt playlist
  // ("dhurandar" → the Dhurandhar album, no playlists; "dhurandhar" → both).
  // With the album found, its proper title is the spelling that finds them.
  if (!found.some((l) => l.kind === 'playlist')) {
    const album = found.find((l) => l.kind === 'album');
    if (album && album.title.toLowerCase() !== queries[queries.length - 1].toLowerCase()) {
      const more = await fetchSaavnLists(album.title);
      return mergeSaavnLists([found, more.filter((l) => l.kind === 'playlist')]);
    }
  }
  return found;
}

async function fetchSaavnLists(q: string): Promise<SaavnListHit[]> {
  const url =
    `https://www.jiosaavn.com/api.php?__call=autocomplete.get&_format=json&_marker=0` +
    `&cursor=&ctx=web6dot0&query=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    return parseSaavnLists(await res.json());
  } catch {
    return [];
  }
}

/** JioSaavn song rows (search results OR an artist's topSongs — same shape) →
 * playable display hits, ONE per song name.
 *
 * JioSaavn returns the same song several times — compilation entries ("World
 * Music Day - Best Of Bollywood", "Best Of <artist>") often rank ABOVE the
 * original release, and their cover is a generic collage, not the film/album
 * art. Keep one per title, preferring an original over a compilation, so the
 * cover comes from the real release (the "Tum Hi Ho" showed a World Music Day
 * cover bug). */
function rowsToHits(rows: Record<string, unknown>[]): SaavnSearchHit[] {
  const out: SaavnSearchHit[] = [];
  const pos = new Map<string, number>(); // title key → index in out
  const keptAlbum = new Map<string, string>(); // album kept for that title
  for (const r of rows) {
    const info = r?.more_info as Record<string, unknown> | undefined;
    if (!info?.encrypted_media_url) continue; // unplayable
    const title = decodeEntities(String(r?.title ?? '')).trim();
    if (!title) continue;
    const album = decodeEntities(String(info?.album ?? ''));
    const hit: SaavnSearchHit = {
      title,
      artist: artistOf(r),
      image: hiRes(String(r?.image ?? '')),
      seconds: Number(info?.duration) || undefined,
    };
    const key = songTitleKey(title);
    if (!key) continue;
    const at = pos.get(key);
    if (at === undefined) {
      pos.set(key, out.length);
      keptAlbum.set(key, album);
      out.push(hit);
    } else if (isCompilationAlbum(keptAlbum.get(key)) && !isCompilationAlbum(album)) {
      keptAlbum.set(key, album);
      out[at] = hit; // swap the compilation entry for the original release
    }
  }
  return out;
}

/**
 * An ARTIST's real catalogue (top songs), for the artist screen. A plain
 * {@link searchSaavn} of a bare artist name is a relevance search of the SONG
 * index and returns the same 2–3 mega-hits repeated (e.g. "Arijit Singh" →
 * "Apna Bana Le" ×15), which collapses to almost nothing after title dedup.
 * This resolves the artist's URL token from a song's artistMap, then reads
 * their artist page, which lists many distinct songs. Empty on any failure —
 * the caller falls back to the plain search, so it is never *worse*.
 */
export async function artistSongsSaavn(name: string, page = 0): Promise<SaavnSearchHit[]> {
  const token = await artistToken(name);
  if (!token) return [];
  const url =
    `https://www.jiosaavn.com/api.php?__call=webapi.get&type=artist&p=${page}&n_song=50` +
    `&n_album=0&sub_type=&category=popularity&sort_order=desc&includeMetaTags=0` +
    `&ctx=web6dot0&api_version=4&_format=json&_marker=0&token=${encodeURIComponent(token)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { topSongs?: unknown };
    const top = body.topSongs as { songs?: unknown } | unknown[] | undefined;
    const songs = Array.isArray(top) ? top : (top as { songs?: unknown } | undefined)?.songs;
    if (!Array.isArray(songs)) return [];
    return rowsToHits(songs as Record<string, unknown>[]);
  } catch {
    return [];
  }
}

/** An artist's URL token (last path segment of their perma_url), from a song
 * search's artistMap by exact name. Null when no artist of that exact name is
 * credited — the caller then falls back to the plain song search. */
async function artistToken(name: string): Promise<string | null> {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  const url =
    `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json` +
    `&_marker=0&api_version=4&ctx=web6dot0&n=20&p=1&q=${encodeURIComponent(name)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { results?: unknown };
    return parseArtistToken(body.results, name);
  } catch {
    return null;
  }
}

function artistOf(r: Record<string, unknown>): string | undefined {
  const info = r?.more_info as Record<string, unknown> | undefined;
  const map = info?.artistMap as { primary_artists?: { name?: string }[] } | undefined;
  const primary = map?.primary_artists;
  if (Array.isArray(primary) && primary.length) {
    const names = primary
      .map((a) => decodeEntities(String(a?.name ?? '')).trim())
      .filter(Boolean);
    if (names.length) return names.slice(0, 2).join(', ');
  }
  const sub = decodeEntities(String(r?.subtitle ?? '')).trim();
  if (!sub) return undefined;
  const dash = sub.indexOf(' - ');
  return dash > 0 ? sub.slice(0, dash) : sub;
}

function hiRes(url: string): string | undefined {
  if (!url) return undefined;
  return url.replace('50x50', '500x500').replace('150x150', '500x500');
}

/** Minimal HTML-entity decode for JioSaavn's titles ("&amp;", "&#039;", …). */
function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

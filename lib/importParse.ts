/**
 * What a pasted link from a service that is not YouTube actually names.
 *
 * SEPARATE FROM `lib/importList.ts` ON PURPOSE, the same way `ytlistParse` is
 * split from `ytlist`: this half is pure, so it runs in the browser (the paste
 * box has to know whether a link is an import before sending it anywhere) and
 * in the test runner without a single upstream fetch being reachable from
 * either. The readers, which do fetch, live next door.
 *
 * All pasted text is hostile until parsed. Every branch here validates the id
 * against a strict pattern before returning it, because that id is interpolated
 * into an upstream URL by the readers.
 */

export type Platform = 'spotify' | 'apple' | 'saavn' | 'gaana' | 'deezer';
export type ImportKind = 'playlist' | 'album' | 'track';

export type Source = {
  platform: Platform;
  kind: ImportKind;
  id: string;
  /** Apple Music only: the two-letter storefront its catalogue is served from. */
  store?: string;
};

export type ImportedTrack = {
  title: string;
  artist: string;
  durationMs: number;
  /** Spotify's own track id, used to look its cover up later. Spotify only. */
  sid?: string | null;
  /** That song's own cover, where the source gives us one per track. */
  art?: string | null;
};

export type ImportedList = {
  platform: Platform;
  kind: ImportKind;
  title: string;
  /** The list's cover, used for songs that have no picture of their own. */
  art: string | null;
  tracks: ImportedTrack[];
};

/** Longer than any real link. Matches `MAX_INPUT` in `lib/yt.ts`. */
const MAX_INPUT = 2048;

/** Where the listener will see each service named. */
export const PLATFORM_NAME: Record<Platform, string> = {
  spotify: 'Spotify',
  apple: 'Apple Music',
  saavn: 'Playlist',
  gaana: 'Gaana',
  deezer: 'Deezer',
};

// ── links ───────────────────────────────────────────────────────────────────

/**
 * A pasted link → which service, what kind of thing, and its id.
 *
 * Every branch validates the id against a strict pattern before returning it,
 * for the same reason `lib/yt.ts` funnels through `asListId`: these ids are
 * interpolated into an upstream URL, so anything that is not the shape we
 * expect must not leave here. `new URL()` silently strips tabs and newlines
 * while parsing, so a pasted string carrying CRLF arrives looking innocent.
 */
/**
 * A Mehfil share link → the source it wraps.
 *
 * We hand out links like `https://<our-host>/?im=<source>` (or the older
 * `?sp=`), and `?v=`/`?list=` for YouTube. Opening the page with those works
 * (restoreSession reads them), but PASTING one into the box did not — the
 * parsers saw our host, not the inner link. This unwraps a self-link to the
 * source URL the rest of the pipeline already understands; returns null for
 * anything that is not one of ours (a genuine YouTube link is left alone, since
 * loadList handles those directly).
 */
/**
 * A MEHFIL SHARE LINK — the one shape `unwrapSelfLink` cannot return.
 *
 * Every other self-link rewrites to a source URL, so unwrapping is a pure
 * string swap. A share link does not: `?s=` is a nine-character code whose
 * playlists live in the account, and `?bundle=` carries them encoded in the
 * link itself. Both may hold SEVERAL lists. So they are recognised here and
 * resolved by the caller, which can await.
 *
 * Missing this is what made pasting one of our own share links into the
 * queue's merge box fail: it matched no source, fell through to a text search
 * of the URL, and came back as an error.
 *
 * The code must be exactly the nine characters the generator emits (see
 * SHARE_ALPHABET — no look-alikes). Anything looser would claim every other
 * site's `?s=` parameter as ours.
 *
 * Kept in step with the app's playlistBundle.dart `shareCodeOf`/`isShareCode`.
 */
const SHARE_CODE_RE = /^[abcdefghijkmnpqrstuvwxyz23456789]{9}$/;

export type SelfShare = { code: string | null; bundle: string | null };

export function selfShareLink(input: string): SelfShare | null {
  let url: URL;
  try {
    url = new URL(input.trim().slice(0, MAX_INPUT));
  } catch {
    return null;
  }
  const bundle = url.searchParams.get('bundle');
  if (bundle) return { code: null, bundle };
  const code = url.searchParams.get('s');
  if (code && SHARE_CODE_RE.test(code)) return { code, bundle: null };
  return null;
}

export function unwrapSelfLink(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim().slice(0, MAX_INPUT));
  } catch {
    return null;
  }
  const p = url.searchParams;

  // An import/share link. `im` is the current form; `sp` is the old Spotify one.
  const sp = p.get('sp');
  const im = p.get('im') ?? (sp ? `https://open.spotify.com/${sp}` : null);
  if (im) return im;

  // `?v=`/`?list=` wrapped in one of OUR links — but never a real YouTube URL,
  // which loadList already understands, so those pass straight through.
  const host = url.hostname.replace(/^www\./, '');
  if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) return null;
  const list = p.get('list');
  const v = p.get('v');
  if (list && v) return `https://www.youtube.com/watch?v=${v}&list=${list}`;
  if (list) return `https://www.youtube.com/playlist?list=${list}`;
  if (v) return `https://www.youtube.com/watch?v=${v}`;
  return null;
}

export function parseSource(input: string): Source | null {
  const raw = input.trim().slice(0, MAX_INPUT);
  if (!raw) return null;

  // `spotify:playlist:xxx`, an open.spotify.com URL, or a bare id.
  const uri = raw.match(/^spotify:(playlist|album|track):([A-Za-z0-9]{16,32})$/);
  if (uri) return { platform: 'spotify', kind: uri[1] as ImportKind, id: uri[2] };

  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.split('/').filter(Boolean).map(decodeSafe);

  if (/(^|\.)spotify\.com$/.test(host)) return spotify(url);
  // itunes.apple.com is Apple's legacy host and geo.music.apple.com is the
  // storefront-redirect host their share sheet sometimes emits — both carry the
  // same /<store>/<kind>/<slug>/<id> path, so the reader (which rebuilds a
  // music.apple.com URL from the parsed id) handles them once parsed.
  if (/^(music|embed\.music|beta\.music|geo\.music)\.apple\.com$/.test(host) ||
      host === 'itunes.apple.com') {
    return apple(url, path);
  }
  if (/^(m\.)?jiosaavn\.com$/.test(host)) return saavn(path);
  if (/^(m\.)?gaana\.com$/.test(host)) return gaana(path);
  if (/^deezer\.com$/.test(host)) return deezer(path);

  return null;
}

/** A path segment is percent-encoded; a malformed escape must not throw. */
function decodeSafe(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** `/playlist/<id>`, `/embed/playlist/<id>`, `/intl-de/playlist/<id>`. */
function spotify(url: URL): Source | null {
  const match = url.pathname.match(/\/(playlist|album|track)\/([A-Za-z0-9]{16,32})/);
  return match ? { platform: 'spotify', kind: match[1] as ImportKind, id: match[2] } : null;
}

/**
 * The Spotify artist id in a `.../artist/<id>` URL or a `spotify:artist:<id>`
 * URI, else null. An artist link carries no track list, so it is NOT a Source
 * to import — the caller resolves the id to a name (oEmbed) and opens the
 * name-driven artist screen instead. Pure, so the paste/search box can detect
 * it per keystroke.
 */
/**
 * A `spotify.link/xxxxx` mobile short link (the default the Spotify phone app
 * shares), else null. It hides the real entity behind a redirect, so the caller
 * expands it server-side (see /api/spotify/resolve) and re-parses the result.
 */
export function spotifyShortLink(value: string): string | null {
  const m = value.trim().match(/^https:\/\/spotify\.link\/[A-Za-z0-9]+$/);
  return m ? m[0] : null;
}

export function spotifyArtistId(value: string): string | null {
  const m =
    value.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?artist\/([A-Za-z0-9]{22})/) ??
    value.match(/^spotify:artist:([A-Za-z0-9]{22})$/);
  return m ? m[1] : null;
}

/**
 * An artist link across every platform we know, reduced to what's needed to
 * open the (name-driven, JioSaavn-powered) artist screen. An artist page has no
 * track list, so it's NOT a Source to import.
 *
 * Apple / JioSaavn / Gaana put the artist's NAME in the URL slug, so those need
 * no network at all. Spotify and Deezer use opaque ids, so those come back as a
 * `resolve` target the caller turns into a name (Spotify oEmbed / Deezer's
 * keyless API). Pure, so the paste/search box can detect it per keystroke.
 */
export type ArtistLink = { name: string } | { resolve: 'spotify' | 'deezer'; id: string };

export function parseArtistLink(input: string): ArtistLink | null {
  const raw = input.trim().slice(0, MAX_INPUT);
  if (!raw) return null;

  const sid = spotifyArtistId(raw);
  if (sid) return { resolve: 'spotify', id: sid };

  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.split('/').filter(Boolean).map(decodeSafe);
  const at = path.indexOf('artist');
  if (at < 0) return null;
  const slug = path[at + 1] ?? '';

  // Apple / JioSaavn / Gaana: the segment after /artist/ is a human name slug.
  const slugHost =
    /^(music|embed\.music|beta\.music|geo\.music)\.apple\.com$/.test(host) ||
    host === 'itunes.apple.com' ||
    /^(m\.)?jiosaavn\.com$/.test(host) ||
    /^(m\.)?gaana\.com$/.test(host);
  if (slugHost) {
    const name = slugToName(slug);
    return name ? { name } : null;
  }
  // Deezer: `/artist/<numeric id>`, needs a keyless api.deezer.com lookup.
  if (/^deezer\.com$/.test(host)) {
    return /^\d{1,18}$/.test(slug) ? { resolve: 'deezer', id: slug } : null;
  }
  return null;
}

/**
 * A URL name-slug (`arijit-singh`, `the-weeknd`) → a display name (`Arijit
 * Singh`, `The Weeknd`). The JioSaavn artist search that backs the screen is
 * case-insensitive, so this only has to be good enough to read as a heading.
 * Returns '' for anything that isn't a plausible name slug (an id, empty).
 */
function slugToName(slug: string): string {
  const s = slug.replace(/[_+]/g, '-').trim();
  if (!/^[\p{L}0-9][\p{L}0-9-]{0,80}$/u.test(s) || /^\d+$/.test(s)) return '';
  return s
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * `music.apple.com/<store>/<kind>/<slug>/<id>`, with or without the storefront,
 * and `…/album/<slug>/<id>?i=<song>` — the shape Apple's own share sheet
 * produces for a single song inside an album. That `i` names the song, so the
 * link means the song and not the album it happens to live on.
 */
function apple(url: URL, path: string[]): Source | null {
  const at = path.findIndex((p) => p === 'playlist' || p === 'album' || p === 'song');
  if (at < 0) return null;

  const store = /^[a-z]{2}$/.test(path[0] ?? '') ? path[0] : 'us';
  const id = path[path.length - 1] ?? '';
  const song = url.searchParams.get('i')?.trim() ?? '';

  if (path[at] === 'playlist') {
    // Editorial playlists are `pl.<hex>`; someone's own is `pl.u-<id>`.
    return /^pl\.[A-Za-z0-9_-]{4,64}$/.test(id) ? { platform: 'apple', kind: 'playlist', id, store } : null;
  }
  if (/^\d{4,15}$/.test(song)) return { platform: 'apple', kind: 'track', id: song, store };
  if (!/^\d{4,15}$/.test(id)) return null;
  return { platform: 'apple', kind: path[at] === 'song' ? 'track' : 'album', id, store };
}

/**
 * JioSaavn puts the id — they call it a token — at the end of every link:
 * `/featured/<slug>/<token>`, `/album/<slug>/<token>`, `/song/<slug>/<token>`,
 * and the `/s/<kind>/…` form the app's share sheet writes.
 *
 * Tokens are base64-ish and really do contain commas and slashes
 * (`,yMDSprOAgE_`), so the charset is wider than it looks.
 */
function saavn(path: string[]): Source | null {
  const parts = path[0] === 's' ? path.slice(1) : path;
  const head = parts[0] ?? '';
  const token = parts[parts.length - 1] ?? '';
  if (!/^[A-Za-z0-9_,\-+/=]{4,80}$/.test(token)) return null;

  // `featured` is what their playlist pages are called; `s/playlist/…` is the
  // share link for the same thing.
  if (head === 'featured' || head === 'playlist' || head === 's') {
    return { platform: 'saavn', kind: 'playlist', id: token };
  }
  if (head === 'album') return { platform: 'saavn', kind: 'album', id: token };
  if (head === 'song') return { platform: 'saavn', kind: 'track', id: token };
  return null;
}

/** `gaana.com/playlist|album|song/<seokey>` — the id is the slug itself. */
function gaana(path: string[]): Source | null {
  const [head, key] = path;
  if (!key || !/^[a-z0-9-]{2,120}$/i.test(key)) return null;
  if (head === 'playlist') return { platform: 'gaana', kind: 'playlist', id: key };
  if (head === 'album') return { platform: 'gaana', kind: 'album', id: key };
  if (head === 'song') return { platform: 'gaana', kind: 'track', id: key };
  return null;
}

/** `deezer.com/<language>/playlist|album|track/<numeric id>`. */
function deezer(path: string[]): Source | null {
  const at = path.findIndex((p) => p === 'playlist' || p === 'album' || p === 'track');
  if (at < 0) return null;
  const id = path[at + 1] ?? '';
  if (!/^\d{1,18}$/.test(id)) return null;
  const kind = path[at] as 'playlist' | 'album' | 'track';
  return { platform: 'deezer', kind, id };
}

/**
 * Named and numeric HTML entities, which JioSaavn and Gaana both return inside
 * titles (`Tum Se Hi &amp; …`, `&#039;`). Left as-is they end up in the YouTube
 * search query, where they match nothing.
 */
export function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const point = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      // Only real, printable code points — a bad escape stays a bad escape
      // rather than becoming a replacement character or throwing.
      return Number.isInteger(point) && point > 31 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : whole;
    }
    return named[code.toLowerCase()] ?? whole;
  });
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

export type SaavnSong = {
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

export type DeezerTrack = {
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

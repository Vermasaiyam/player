/**
 * Reading a Spotify playlist without a Spotify account, key or token.
 *
 * Spotify's own embed page (`open.spotify.com/embed/<kind>/<id>`) ships the
 * track list inside its `__NEXT_DATA__` payload — the same data the little
 * embedded player renders. We read titles, artists and durations from there.
 *
 * Nothing is played from Spotify: audio there is DRM-protected and only their
 * SDK can decode it. Each track is matched to its YouTube video (see
 * `lib/resolve.ts`) and played through the same embed as everything else.
 */

import { singleflight } from '@/lib/singleflight';

export type SpotifyKind = 'playlist' | 'album' | 'track';
export type SpotifyTrack = {
  title: string;
  artist: string;
  durationMs: number;
  /** Spotify's own id for the track, used to look its cover up later. */
  sid: string | null;
};
/**
 * `art` is the playlist's own cover, not each song's.
 *
 * Spotify's embed payload carries artwork for the list and nothing per track,
 * and a song only gets its own picture here once it has been matched to a video
 * — which happens when it plays. Until then the cover stands in, so a freshly
 * imported playlist reads as a playlist rather than a column of grey holes.
 */
export type SpotifyList = {
  kind: SpotifyKind;
  title: string;
  art: string | null;
  tracks: SpotifyTrack[];
};

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** `spotify:playlist:xxx`, an open.spotify.com URL, or a bare 22-char id. */
export function parseSpotify(input: string): { kind: SpotifyKind; id: string } | null {
  const raw = input.trim();

  const uri = raw.match(/^spotify:(playlist|album|track):([A-Za-z0-9]{16,32})$/);
  if (uri) return { kind: uri[1] as SpotifyKind, id: uri[2] };

  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (!/(^|\.)spotify\.com$/.test(url.hostname)) return null;
    // /playlist/<id>, /embed/playlist/<id>, /intl-de/playlist/<id>
    const match = url.pathname.match(/\/(playlist|album|track)\/([A-Za-z0-9]{16,32})/);
    if (match) return { kind: match[1] as SpotifyKind, id: match[2] };
  } catch {
    /* not a URL */
  }
  return null;
}

type EmbedEntity = {
  name?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
  coverArt?: { sources?: { url?: string; width?: number; height?: number }[] };
  uri?: string;
  trackList?: { title?: string; subtitle?: string; duration?: number; uri?: string }[];
};

/**
 * The smallest cover at least 200px wide — big enough for a 56px row on a
 * retina screen, and a fraction of the 640px original. Falls back to whatever
 * is on offer if the shapes are unexpected.
 */
function pickCover(entity: EmbedEntity): string | null {
  const sources = (entity.coverArt?.sources ?? []).filter((s) => typeof s.url === 'string');
  if (!sources.length) return null;
  const sorted = [...sources].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const chosen = sorted.find((s) => (s.width ?? 0) >= 200) ?? sorted[sorted.length - 1];
  return chosen.url ?? null;
}

/** `spotify:track:<id>` → the id, and nothing else through. */
export function trackId(uri: string | undefined): string | null {
  const match = /^spotify:track:([A-Za-z0-9]{22})$/.exec(uri ?? '');
  return match ? match[1] : null;
}

/** Bounded search for the entity blob, in case the page shape shifts. */
function findEntity(node: unknown, depth = 0): EmbedEntity | null {
  if (depth > 8 || !node || typeof node !== 'object') return null;

  if (!Array.isArray(node)) {
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.trackList)) return record as EmbedEntity;
    if (record.entity && typeof record.entity === 'object') {
      const found = findEntity(record.entity, depth + 1);
      if (found) return found;
    }
    for (const value of Object.values(record)) {
      const found = findEntity(value, depth + 1);
      if (found) return found;
    }
    return null;
  }

  for (const value of node) {
    const found = findEntity(value, depth + 1);
    if (found) return found;
  }
  return null;
}

export function fetchSpotifyList(
  kind: SpotifyKind,
  id: string,
  /** Unbounded by default — the embed page holds what it holds. */
  limit = Number.POSITIVE_INFINITY,
): Promise<SpotifyList | null> {
  // One shared fetch per playlist: a link doing the rounds in a group chat is
  // the exact case where everyone arrives within the same few seconds.
  return singleflight(`spotify:${kind}:${id}:${limit}`, () => readEmbed(kind, id, limit));
}

/**
 * Two attempts, briefly apart.
 *
 * Spotify serves this page to anyone, but not always to a shared host: a single
 * refused or throttled request used to fail the whole import, and the listener
 * was told their public playlist was not public. Most of those are transient,
 * and a second try a moment later gets it.
 */
async function readEmbed(
  kind: SpotifyKind,
  id: string,
  limit: number,
): Promise<SpotifyList | null> {
  const first = await readEmbedOnce(kind, id, limit);
  if (first) return first;
  await new Promise((r) => setTimeout(r, 400));
  return readEmbedOnce(kind, id, limit);
}

async function readEmbedOnce(
  kind: SpotifyKind,
  id: string,
  limit: number,
): Promise<SpotifyList | null> {
  let html: string;
  try {
    const res = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    // The body is read fully into memory to find __NEXT_DATA__. An embed page
    // is well under a megabyte; anything claiming far more is not one, and is
    // not worth buffering on a shared instance.
    if (Number(res.headers.get('content-length')) > 5_000_000) return null;
    html = await res.text();
  } catch {
    return null;
  }

  const blob = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
  );
  if (!blob) return null;

  let entity: EmbedEntity | null;
  try {
    entity = findEntity(JSON.parse(blob[1]));
  } catch {
    return null;
  }
  if (!entity) return null;

  const list = entity.trackList ?? [];
  const tracks: SpotifyTrack[] = list
    .map((t) => ({
      title: (t.title ?? '').trim(),
      artist: (t.subtitle ?? '').trim(),
      durationMs: typeof t.duration === 'number' ? t.duration : 0,
      sid: trackId(t.uri),
    }))
    .filter((t) => t.title)
    .slice(0, Number.isFinite(limit) ? limit : undefined);

  // A single-track embed carries no trackList — it IS the track.
  if (!tracks.length && kind === 'track' && entity.title) {
    tracks.push({
      title: entity.title.trim(),
      artist: (entity.subtitle ?? '').trim(),
      durationMs: entity.duration ?? 0,
      sid: trackId(entity.uri),
    });
  }
  if (!tracks.length) return null;

  return {
    kind,
    title: (entity.name ?? entity.title ?? 'Spotify playlist').trim(),
    art: pickCover(entity),
    tracks,
  };
}

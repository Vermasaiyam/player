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
export type SpotifyTrack = { title: string; artist: string; durationMs: number };
export type SpotifyList = { kind: SpotifyKind; title: string; tracks: SpotifyTrack[] };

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
  trackList?: { title?: string; subtitle?: string; duration?: number }[];
};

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
  limit = 100,
): Promise<SpotifyList | null> {
  // One shared fetch per playlist: a link doing the rounds in a group chat is
  // the exact case where everyone arrives within the same few seconds.
  return singleflight(`spotify:${kind}:${id}:${limit}`, () => readEmbed(kind, id, limit));
}

async function readEmbed(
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
    }))
    .filter((t) => t.title)
    .slice(0, limit);

  // A single-track embed carries no trackList — it IS the track.
  if (!tracks.length && kind === 'track' && entity.title) {
    tracks.push({
      title: entity.title.trim(),
      artist: (entity.subtitle ?? '').trim(),
      durationMs: entity.duration ?? 0,
    });
  }
  if (!tracks.length) return null;

  return { kind, title: (entity.name ?? entity.title ?? 'Spotify playlist').trim(), tracks };
}

/**
 * Finding the ONE object that is the thing you pasted inside Spotify's embed
 * `__NEXT_DATA__` — a playlist/album (has a `trackList`) or a single track (no
 * trackList; the track itself IS the entity).
 *
 * Kept import-free so it can be unit-tested under plain `node --test` without
 * dragging in the network code in lib/spotify. The shapes here come from real
 * embed pages and are exactly where a naive parser goes wrong: a /track/ page
 * has no trackList at all.
 */

export type EmbedEntity = {
  name?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
  coverArt?: { sources?: { url?: string; width?: number; height?: number }[] };
  uri?: string;
  trackList?: { title?: string; subtitle?: string; duration?: number; uri?: string }[];
};

export function findEntity(node: unknown, depth = 0): EmbedEntity | null {
  if (depth > 8 || !node || typeof node !== 'object') return null;

  if (!Array.isArray(node)) {
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.trackList)) return record as EmbedEntity;
    // A single-track embed carries NO trackList — the track itself is the
    // entity. Without this, findEntity returned null for every /track/ link and
    // the import failed as "not a readable playlist". Recognise it by a Spotify
    // track URI with a title; the single-track branch in fetchSpotifyList then
    // turns it into a one-song list.
    if (
      typeof record.uri === 'string' &&
      record.uri.startsWith('spotify:track:') &&
      typeof record.title === 'string' &&
      record.title.trim()
    ) {
      return record as EmbedEntity;
    }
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

/**
 * How a saved list travels inside a share bundle: as ONE URL that reopens it,
 * or — for a list the listener built, which has no source to re-read — as its
 * songs (the caller handles that case when this returns null).
 *
 * Before this, only a list whose key already started with `http` travelled as a
 * URL; a YouTube playlist (key = its id) or a mix (key = `RD…`, plus a seed)
 * fell into the "songs" branch with no songs stored and was silently dropped
 * from "share all playlists". Mirrors the app's playlist_bundle.dart.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

const PLAYLIST_ID = /^[A-Za-z0-9_-]{12,}$/;

export function bundleSourceUrl(input: {
  list: string;
  source?: string;
  seed?: string;
}): string | null {
  const key = input.list.trim();
  if (!key) return null;
  if (input.source === 'own') return null;
  if (/^https?:\/\//i.test(key) || key.startsWith('spotify:')) return key;
  if (input.source === 'mix' || key.startsWith('RD')) {
    return `https://www.youtube.com/watch?${input.seed ? `v=${input.seed}&` : ''}list=${key}`;
  }
  if (PLAYLIST_ID.test(key)) return `https://www.youtube.com/playlist?list=${key}`;
  return null;
}

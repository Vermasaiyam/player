import { artistNames } from '@/lib/format';

/**
 * ONE BLOCKED SONG, with enough of it kept to show in a list.
 *
 * The id alone is what the matching needs, but a list that can only show
 * `dQw4w9WgXcQ` is a list nobody can undo anything from — so the words are
 * stored beside it.
 */
export type BlockedSong = {
  id: string;
  title: string;
  artist: string;
};

/** What a track must look like to be matched. Narrower than the store's Track
 *  on purpose: nothing here needs the rest of it, and a narrow shape is what
 *  makes this testable without building a queue. */
type Matchable = { id?: string; artist?: string };

/**
 * The key an artist is stored and matched under: trimmed and lowercased.
 *
 * LOWERCASE IS THE WHOLE OF THE MATCHING. No fuzzy matching, no aliases: a
 * listener who blocks "Honey Singh" has not blocked "Yo Yo Honey Singh", and
 * pretending otherwise would silently hide songs they never chose to hide.
 */
export function artistKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Every artist on a credit, as keys.
 *
 * Split, not whole: "Arijit Singh, Pritam" is two artists, and blocking one of
 * them must not depend on the other being there. `artistNames` is the same
 * split the site shows artists with, so what gets blocked is what the listener
 * was looking at.
 */
export function creditKeys(artist?: string): string[] {
  return artistNames(artist).map(artistKey);
}

/**
 * Should this track never play?
 *
 * Both lists are passed in rather than read from a store, so this stays pure —
 * the store owns the state, this owns the rule, and the rule can be tested
 * without one.
 *
 * The twin in the app is `services/blocklist_service.dart`; change one, change
 * the other.
 */
export function isBlockedTrack(
  track: Matchable,
  blockedSongs: readonly BlockedSong[],
  blockedArtists: readonly string[],
): boolean {
  if (!blockedSongs.length && !blockedArtists.length) return false;
  if (track.id && blockedSongs.some((b) => b.id === track.id)) return true;
  if (!blockedArtists.length) return false;
  const keys = new Set(blockedArtists.map(artistKey));
  return creditKeys(track.artist).some((k) => keys.has(k));
}

/**
 * WHAT is keeping this track out — the song itself, the artists, or neither.
 *
 * The listener has to be told which, because "unblock this song" does nothing
 * for a song held back by its artist, and a button that leaves the row exactly
 * as grey as it was is worse than no button at all. Artist names come back in
 * the spelling they were BLOCKED in, which is the one shown in the library.
 */
export function blockReason(
  track: Matchable,
  blockedSongs: readonly BlockedSong[],
  blockedArtists: readonly string[],
): { song: boolean; artists: string[] } {
  const song = Boolean(track.id) && blockedSongs.some((b) => b.id === track.id);
  const keys = new Set(creditKeys(track.artist));
  const artists = blockedArtists.filter((name) => keys.has(artistKey(name)));
  return { song, artists };
}

/**
 * The next index in [tracks] that is allowed to play, starting after [from] and
 * wrapping once. Null when every single one is blocked.
 *
 * Bounded by the length on purpose: a scan that kept going would spin forever
 * on a queue where everything is blocked, which is exactly the state a listener
 * reaches by blocking an artist and then opening that artist's page.
 */
export function nextAllowedIndex(
  tracks: readonly Matchable[],
  from: number,
  blockedSongs: readonly BlockedSong[],
  blockedArtists: readonly string[],
): number | null {
  const n = tracks.length;
  if (!n) return null;
  for (let step = 1; step <= n; step++) {
    const i = (from + step) % n;
    if (!isBlockedTrack(tracks[i], blockedSongs, blockedArtists)) return i;
  }
  return null;
}

/** Drop everything blocked. Used when a queue is BUILT, so blocked songs are
 *  never in it rather than skipped over on the way past. */
export function withoutBlocked<T extends Matchable>(
  tracks: readonly T[],
  blockedSongs: readonly BlockedSong[],
  blockedArtists: readonly string[],
): T[] {
  if (!blockedSongs.length && !blockedArtists.length) return [...tracks];
  return tracks.filter((t) => !isBlockedTrack(t, blockedSongs, blockedArtists));
}

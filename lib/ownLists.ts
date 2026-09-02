import type { OwnTrack, SavedList } from '../store/player';

/**
 * Playlists the listener builds themselves, out of songs they meet anywhere —
 * a track in a queue, something in their history, a liked song, a search hit.
 *
 * Deliberately the SAME shape as a saved playlist (`SavedList`, `source: 'own'`)
 * rather than a parallel kind of thing. That one decision is what gives these
 * the library, the pinning, the renaming, the delete, the ordering and — the
 * part that would otherwise be days of work — the account sync, all of it
 * already written and already tested. What is new is only that the songs live
 * ON the list instead of being fetched from somewhere when it opens.
 */

/** Beyond this a list stops accepting songs. Firestore documents cap at 1MB. */
export const OWN_TRACK_MAX = 500;

/**
 * THE SAME SONG, TWICE, IS THE WHOLE PROBLEM HERE.
 *
 * A song arrives from several places and does not look the same in each. From
 * a YouTube queue it has a video id. From a Spotify import it has none until
 * the queue reaches it — only a title and an artist. So an id alone cannot
 * decide, and neither can a title: two different songs share a title all the
 * time, which is what a cover IS.
 *
 * Both, then: the same video id is the same song, and failing that the same
 * title AND artist, compared with the punctuation and capitals taken out.
 * Nothing is compared on the title alone.
 */
/**
 * Bare words, for comparing two songs the listener has in hand.
 *
 * Its own, not lib/saavnMatch's `norm`, and not only because a module a node
 * test can load has to stand alone: that one answers a different question —
 * which of JioSaavn's hits is this — and is tuned for it, down to collapsing
 * doubled letters across transliterations. Here both sides came from the
 * listener's own library, spelled however the source spelled them, and the
 * question is just whether they already have this.
 */
const bare = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function sameSong(
  /**
   * Loosened from OwnTrack to anything that names a song, so the QUEUE can be
   * deduped by the same rule a playlist is. A queue Track's title is optional
   * and an OwnTrack's is not; the body has always coped with a missing one.
   */
  a: { id?: string; title?: string; artist?: string },
  b: { id?: string; title?: string; artist?: string },
): boolean {
  if (a.id && b.id) return a.id === b.id;
  const title = bare(a.title ?? '');
  if (!title || title !== bare(b.title ?? '')) return false;
  const aa = bare(a.artist ?? '');
  const ba = bare(b.artist ?? '');
  // Both artists known → they must AGREE. If ONE side knows the artist and the
  // other doesn't, they are NOT the same song — otherwise a same-titled song by
  // a different artist merges (adding one is refused as a duplicate, removing
  // one removes the wrong one). Only when NEITHER knows does the title stand in.
  if (!aa && !ba) return true;
  return !!aa && !!ba && aa === ba;
}

/** A key stable enough for a Firestore document id and unique per list. */
export function newOwnId(now = Date.now(), rand = Math.random()): string {
  return `own:${now.toString(36)}${rand.toString(36).slice(2, 7)}`;
}

export function newOwnList(name: string, now = Date.now(), rand = Math.random()): SavedList {
  return {
    list: newOwnId(now, rand),
    title: name.trim() || 'New playlist',
    count: 0,
    savedAt: now,
    source: 'own',
    tracks: [],
  };
}

export type AddResult = {
  list: SavedList;
  /** 'added' · 'duplicate' (already there) · 'full' (at OWN_TRACK_MAX). */
  outcome: 'added' | 'duplicate' | 'full';
};

/**
 * Returns a NEW list rather than mutating: the store holds these and a mutated
 * array would not re-render, which is the classic way a list looks unchanged
 * until something else happens to touch it.
 */
export function addToOwn(list: SavedList, track: OwnTrack): AddResult {
  const tracks = list.tracks ?? [];
  if (tracks.some((t) => sameSong(t, track))) return { list, outcome: 'duplicate' };
  if (tracks.length >= OWN_TRACK_MAX) return { list, outcome: 'full' };
  const next = [...tracks, track];
  return { list: { ...list, tracks: next, count: next.length }, outcome: 'added' };
}

export function removeFromOwn(list: SavedList, track: OwnTrack): SavedList {
  const next = (list.tracks ?? []).filter((t) => !sameSong(t, track));
  return { ...list, tracks: next, count: next.length };
}

/** Whether this song is already on that list — for ticking it in the picker. */
export function ownHas(list: SavedList, track: OwnTrack): boolean {
  return (list.tracks ?? []).some((t) => sameSong(t, track));
}

export const isOwnList = (l: Pick<SavedList, 'source'>): boolean => l.source === 'own';

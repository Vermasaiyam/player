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

/**
 * WHERE A SONG'S HISTORY/LIKE ENTRY LIVES.
 *
 * A YouTube video id when one is known — but a like and a play are the
 * LISTENER'S, not YouTube's. A song met in the catalogue (a shelf, an artist
 * page, radio, a taste pick) has no video id until something plays it and the
 * matcher finds one, and the phone app often never gets one at all: its
 * YouTube search runs on the device and is routinely refused. Those songs used
 * to have no key, so the heart did nothing and the play was never written to
 * history — the intermittent "like doesn't work / it isn't in my history"
 * report, on both. They file under their NAME instead.
 *
 * The `q:` prefix keeps a name key apart from a video id (11 characters, never
 * a colon), so a name key is never handed to the player or to a thumbnail URL
 * — see `isNameKey`. Null only when the song has no title either.
 *
 * The app's `songKey` in lib/services/own_lists.dart is the same function; both
 * write to the same synced document, so they must agree on the key.
 */
export function songKey(t: { id?: string; title?: string; artist?: string }): string | null {
  if (t.id) return t.id;
  return nameKey(t.title, t.artist);
}

/** `songKey`'s name half, for a stored entry with no track around it. */
export function nameKey(title?: string, artist?: string): string | null {
  const t = bare(title ?? '');
  if (!t) return null;
  const a = bare(artist ?? '');
  return a ? `q:${t}|${a}` : `q:${t}`;
}

/** True for a key that is a NAME, not a video id — do not play or fetch it. */
export function isNameKey(key?: string): boolean {
  return !!key && key.startsWith('q:');
}

/**
 * A stored song (history / liked) as something playable.
 *
 * A NAME key is not a video id, so it is dropped rather than passed on: the
 * track then plays by name, exactly as an unresolved import does. Handing
 * `q:…` to the player would ask YouTube for a video that cannot exist.
 */
export function songTrack(e: { v: string; t: string; a?: string; u?: string }): {
  id?: string;
  title: string;
  artist?: string;
  art?: string;
} {
  return {
    ...(isNameKey(e.v) ? {} : { id: e.v }),
    title: e.t,
    ...(e.a ? { artist: e.a } : {}),
    ...(e.u ? { art: e.u } : {}),
  };
}

/** A stored song's cover — never a thumbnail URL built from a NAME key. */
export function songArt(e: { v: string; u?: string }): string {
  if (e.u) return e.u;
  return isNameKey(e.v) ? '' : `https://i.ytimg.com/vi/${e.v}/mqdefault.jpg`;
}

/**
 * Which stored entry this track is, given what is already stored.
 *
 * The same song arrives with an id on one play and without on the next — the
 * match that supplies one resolves sometimes and is refused other times. So
 * when nothing is filed under the key this play produced, an existing entry
 * for the same song under the OTHER kind of key is used, or one song would sit
 * in history twice with the like on only one of them.
 */
export function songEntryKey(
  songs: Record<string, { t?: string; a?: string }>,
  track: { id?: string; title?: string; artist?: string },
): string | null {
  const key = songKey(track);
  if (!key || songs[key]) return key;
  const name = nameKey(track.title, track.artist);
  if (!name) return key;
  if (track.id) return songs[name] ? name : key;
  // No id this time: the same song may be filed under one a luckier play
  // resolved. Only reached when its name key has no entry, and only for a
  // track with no id of its own to tell two recordings apart.
  return nameIndex(songs).get(name) ?? key;
}

/**
 * name key → the key that song's entry actually lives under, built once per
 * `songs` object. `isLikedSong` runs inside a store selector, so it is called
 * for every heart on the page on every tick; scanning the store there would
 * be a real cost. The store replaces `songs` whenever it changes, so keying
 * the cache on the object identity is enough to keep it honest.
 */
const indexes = new WeakMap<object, Map<string, string>>();

function nameIndex(songs: Record<string, { t?: string; a?: string }>): Map<string, string> {
  const cached = indexes.get(songs);
  if (cached) return cached;
  const m = new Map<string, string>();
  for (const [k, e] of Object.entries(songs)) {
    const n = nameKey(e.t, e.a);
    if (n && !m.has(n)) m.set(n, k);
  }
  indexes.set(songs, m);
  return m;
}

/** True when the song this track names is liked, by either kind of key. */
export function isLikedSong(
  songs: Record<string, { t?: string; a?: string; l?: number }>,
  track: { id?: string; title?: string; artist?: string } | null | undefined,
): boolean {
  if (!track) return false;
  const key = songEntryKey(songs, track);
  return !!key && (songs[key]?.l ?? 0) > 0;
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

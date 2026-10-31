/**
 * Every song this browser has had in a queue, so they can all be searched at
 * once — including songs from playlists that are not currently open.
 *
 * Built from what is already loaded rather than by fetching anything: a
 * playlist you have opened has already told us its tracks, so recording them
 * costs one small write per playlist and no network at all. A playlist you have
 * never opened is genuinely unknown, and the search says so rather than
 * pretending otherwise.
 *
 * Bounded and written coalesced — this must never be something the page waits
 * on.
 */

import type { Track } from '@/store/player';

const KEY = 'mehfil.songs.v1';

/** Roughly a dozen full playlists. Beyond this the oldest entries go. */
const MAX = 2500;

export type IndexedSong = {
  /**
   * The video, once it is known. An imported song has none until it has been
   * played — matching happens on demand — so this is empty for most of a
   * Spotify list, and the song is found in its playlist by title instead.
   */
  id: string;
  title: string;
  artist: string;
  /** The playlist it was found in: the library key, so it can be reopened. */
  list: string;
  /** That playlist's name at the time, for showing in results. */
  listTitle: string;
  at: number;
};

let memo: IndexedSong[] | null = null;

export function readSongs(): IndexedSong[] {
  if (memo) return memo;
  // No `typeof localStorage` pre-check: on a browser set to block site data,
  // READING the property is itself what throws, so the try has to be the guard.
  try {
    const raw = localStorage.getItem(KEY);
    memo = raw ? (JSON.parse(raw) as IndexedSong[]) : [];
    if (!Array.isArray(memo)) memo = [];
  } catch {
    memo = [];
  }
  return memo;
}

let pending = 0;

/**
 * Records a playlist's songs.
 *
 * Songs already known are refreshed rather than duplicated — the same song
 * genuinely appears in several playlists, and the newest sighting is the most
 * useful one to reopen from.
 */
export function indexPlaylist(list: string, listTitle: string, tracks: Track[]): void {
  if (!list || !tracks.length) return;

  const existing = readSongs();
  /**
   * Keyed by video where there is one, and by playlist-and-title where there is
   * not. Requiring an id skipped almost every imported song — a Spotify list of
   * sixteen contributed ONE, the track that happened to have been played — and
   * those are exactly the playlists people search.
   */
  const key = (song: { id?: string; title?: string; list?: string }) =>
    song.id || `${song.list}|${song.title}`;

  const byKey = new Map(existing.map((s) => [key(s), s]));
  const now = Date.now();
  let changed = false;

  for (const t of tracks) {
    if (!t.title) continue;
    const entry: IndexedSong = {
      id: t.id ?? '',
      title: t.title,
      artist: t.artist ?? '',
      list,
      listTitle,
      at: now,
    };
    const k = key(entry);
    /**
     * An imported song is first seen with no video and keyed by title, then
     * gains one when it plays and would be keyed by video — the same song
     * twice, and it showed up twice in the results. Retire the older key.
     */
    if (entry.id) byKey.delete(`${list}|${entry.title}`);

    const before = byKey.get(k);
    // A song only needs rewriting when something about it actually changed —
    // most of these calls are a list re-reporting what we already have.
    if (before && before.title === entry.title && before.id === entry.id && before.list === list) {
      continue;
    }
    byKey.set(k, entry);
    changed = true;
  }
  if (!changed) return;

  memo = [...byKey.values()].sort((a, b) => b.at - a.at).slice(0, MAX);

  // Coalesced: a playlist loading fills titles in over several batches, and
  // each one would otherwise be a full serialise-and-write.
  if (pending) clearTimeout(pending);
  pending = window.setTimeout(() => {
    pending = 0;
    try {
      localStorage.setItem(KEY, JSON.stringify(memo));
    } catch {
      // Full or unavailable. Halve it once and let the next write try again —
      // losing the oldest half of a search index is not worth an error.
      memo = (memo ?? []).slice(0, Math.floor((memo?.length ?? 0) / 2));
      try {
        localStorage.setItem(KEY, JSON.stringify(memo));
      } catch {
        /* give up quietly */
      }
    }
  }, 1500);
}

export function clearSongs(): void {
  memo = [];
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}

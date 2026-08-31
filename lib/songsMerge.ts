/**
 * The personal-song store's pure logic — history + liked + tombstones — with no
 * store, storage or React around it, so the cross-device merge and the caps can
 * be unit-tested. `store/player.ts` re-exports these and wires them to zustand.
 *
 * The compact keys (`v/t/a/u/p/l/r`) match the Flutter app's `SongEntry`
 * byte-for-byte, so both sync through the same `users/{uid}/data/songs` doc.
 */
export type SongEntry = {
  /** videoId */ v: string;
  /** title */ t: string;
  /** artist */ a?: string;
  /** artUrl */ u?: string;
  /** playedAt (ms) — present for a history entry */ p?: number;
  /**
   * Like state as a SIGNED timestamp: +ms = liked at that time, −ms = UNLIKED
   * at that time, absent = never touched. The sign lets an unlike travel between
   * devices; the merge keeps whichever action is more recent (larger |l|).
   */ l?: number;
  /**
   * removedAt (ms) — a history-removal tombstone. A song shows in history only
   * while its last play (`p`) is newer than this, so a removal on any device
   * out-votes a stale play on another; playing it again brings it back.
   */ r?: number;
};

/** History cap; liked songs are never evicted. Matches the app. */
export const SONGS_HISTORY_MAX = 500;

/** Newest-first liked songs (positive `l`; negative is an unlike tombstone). */
export function likedSongs(songs: Record<string, SongEntry>): SongEntry[] {
  return Object.values(songs)
    .filter((e) => (e.l ?? 0) > 0)
    .sort((a, b) => (b.l ?? 0) - (a.l ?? 0));
}

/** Newest-first play history (played, and not removed since). */
export function recentSongs(songs: Record<string, SongEntry>): SongEntry[] {
  return Object.values(songs)
    .filter((e) => e.p != null && e.p > (e.r ?? 0))
    .sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
}

/** The later of two optional timestamps (for merging two devices' songs). */
export function newer(a?: number, b?: number): number | undefined {
  if (a == null) return b;
  if (b == null) return a;
  return a > b ? a : b;
}

/**
 * Merge two signed like-timestamps: keep whichever action happened later (the
 * larger magnitude), sign and all. So a like at T1 and an unlike at T2 > T1
 * resolve to the unlike — which is how removing a liked song finally sticks
 * across devices instead of a stale like out-voting it forever.
 */
export function laterLike(a?: number, b?: number): number | undefined {
  if (a == null) return b;
  if (b == null) return a;
  return Math.abs(a) >= Math.abs(b) ? a : b;
}

/**
 * Keep every song with a like state (liked OR an unlike tombstone) or a
 * history-removal tombstone — both must survive to out-vote a stale like/play
 * from another device — plus the most-recent [SONGS_HISTORY_MAX] played ones.
 */
export function trimSongs(songs: Record<string, SongEntry>): Record<string, SongEntry> {
  const keep: Record<string, SongEntry> = {};
  for (const e of Object.values(songs)) if (e.l != null || e.r != null) keep[e.v] = e;
  for (const e of recentSongs(songs).slice(0, SONGS_HISTORY_MAX)) keep[e.v] = e;
  return keep;
}

/**
 * Fold a remote device's songs into the local map, newest-action-wins per
 * field, and trim. Pure — the store's `mergeSongs` is this plus a `set`.
 */
export function mergeSongMaps(
  local: Record<string, SongEntry>,
  remote: SongEntry[],
): Record<string, SongEntry> {
  const cur = { ...local };
  for (const r of remote) {
    if (!r.v) continue;
    const l = cur[r.v];
    cur[r.v] = l
      ? {
          v: r.v,
          t: l.t || r.t,
          a: l.a ?? r.a,
          u: l.u ?? r.u,
          p: newer(l.p, r.p),
          l: laterLike(l.l, r.l),
          r: newer(l.r, r.r),
        }
      : r;
  }
  return trimSongs(cur);
}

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

/** Newest unlike/removal tombstones kept, so the doc can't grow forever. */
export const SONGS_TOMB_MAX = 300;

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

/** The age of a tombstone entry — its removal time or the |unlike| — for capping. */
function tombTs(e: SongEntry): number {
  const r = e.r ?? 0;
  const u = (e.l ?? 0) < 0 ? -(e.l as number) : 0;
  return Math.max(r, u);
}

/**
 * Keep every currently-liked song and the most-recent [SONGS_HISTORY_MAX]
 * played ones, plus the newest [SONGS_TOMB_MAX] tombstones (an unlike or a
 * history removal) not already kept above. Tombstones out-vote a stale
 * like/play from another device, so they must survive a merge — but not
 * forever, or a device that unlikes/removes a lot grows the doc without bound.
 * An unlike older than the cap has reached every device, and re-liking or
 * replaying anything restores it anyway.
 */
export function trimSongs(songs: Record<string, SongEntry>): Record<string, SongEntry> {
  const keep: Record<string, SongEntry> = {};
  for (const e of Object.values(songs)) if ((e.l ?? 0) > 0) keep[e.v] = e;
  for (const e of recentSongs(songs).slice(0, SONGS_HISTORY_MAX)) keep[e.v] = e;
  const tombs = Object.values(songs)
    .filter((e) => !keep[e.v] && (e.r != null || (e.l ?? 0) < 0))
    .sort((a, b) => tombTs(b) - tombTs(a))
    .slice(0, SONGS_TOMB_MAX);
  for (const e of tombs) keep[e.v] = e;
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
    // Metadata (title/artist/cover) follows whichever side PLAYED it more
    // recently, so a corrected cover travels between devices instead of the
    // first-seen art pinning forever (a fresh browser used to adopt the remote's
    // stale `u` with no way to replace it). Fall back to the other side's value.
    const fresh = (l?.p ?? 0) >= (r.p ?? 0) ? l : r;
    const other = fresh === l ? r : l;
    cur[r.v] = l
      ? {
          v: r.v,
          t: fresh!.t || other!.t,
          a: fresh!.a ?? other!.a,
          u: fresh!.u ?? other!.u,
          p: newer(l.p, r.p),
          l: laterLike(l.l, r.l),
          r: newer(l.r, r.r),
        }
      : r;
  }
  return trimSongs(cur);
}

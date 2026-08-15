/**
 * Deciding what wins when two devices disagree.
 *
 * Split out of `lib/sync.ts` with NO imports, so it can be unit-tested without
 * Firebase, a browser, or the rest of the app compiling — the same reason
 * `ytlistParse`, `fuzzy` and `share` are split. This is the part of syncing
 * that can silently lose somebody's data, so it is the part that gets tests.
 */

export type MergeableList = {
  list: string;
  title: string;
  name?: string;
  count: number;
  savedAt: number;
  playedAt?: number;
  plays?: number;
  pinned?: boolean;
  source?: string;
  seed?: string;
};

export type MergeableTotals = {
  songs: number;
  seconds: number;
  days: number;
  lastDay: string;
  lastSong: string;
  since: number;
};

/** Playlists from both sides, most recently played copy of each winning. */
export function mergeLibraries<T extends MergeableList>(local: T[], remote: T[]): T[] {
  const byKey = new Map<string, T>();

  for (const entry of [...remote, ...local]) {
    const before = byKey.get(entry.list);
    if (!before) {
      byKey.set(entry.list, entry);
      continue;
    }
    const newer = (entry.playedAt ?? entry.savedAt ?? 0) >= (before.playedAt ?? before.savedAt ?? 0)
      ? entry
      : before;
    const older = newer === entry ? before : entry;
    byKey.set(entry.list, {
      ...older,
      ...newer,
      // A name the listener typed is never dropped because the other copy did
      // not have one, and pinning on either device counts as pinned.
      name: newer.name ?? older.name,
      pinned: newer.pinned || older.pinned,
      // Play counts are per device; the account's figure is the total.
      plays: Math.max(newer.plays ?? 0, older.plays ?? 0),
      savedAt: Math.min(newer.savedAt || Infinity, older.savedAt || Infinity) || newer.savedAt,
    });
  }

  return [...byKey.values()];
}

/**
 * Totals from both sides, the LARGER of each field winning.
 *
 * Two devices both counting is not a conflict to resolve — whichever has heard
 * more has the truer number. Letting the remote copy win outright would make a
 * listener's stats visibly go backwards after signing in on a second device,
 * for no reason they could see.
 */
export function mergeTotals(local: MergeableTotals, remote: Partial<MergeableTotals>): MergeableTotals {
  return {
    songs: Math.max(local.songs, remote.songs ?? 0),
    seconds: Math.max(local.seconds, remote.seconds ?? 0),
    days: Math.max(local.days, remote.days ?? 0),
    lastDay: local.lastDay > (remote.lastDay ?? '') ? local.lastDay : (remote.lastDay ?? ''),
    lastSong: local.lastSong || remote.lastSong || '',
    // The earliest first-listen either device saw, never zero.
    since: Math.min(local.since || Infinity, remote.since || Infinity) || Date.now(),
  };
}

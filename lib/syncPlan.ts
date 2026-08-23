/**
 * Deciding what is actually worth writing.
 *
 * THE BUG THIS EXISTS TO PREVENT: the first version of `pushEverything` wrote
 * the user document and EVERY playlist on every call, and it was called on
 * every tab hide. With a library of sixty, switching tabs twenty times in one
 * session was about 1,220 writes — six per cent of an entire day's free-tier
 * allowance, for somebody who did nothing but change tabs.
 *
 * So nothing is written unless it has actually changed. Each playlist carries a
 * fingerprint of its own contents; only the ones whose fingerprint moved are
 * sent, and if nothing moved the whole round trip is skipped.
 *
 * No imports, so it can be unit-tested without Firebase or a browser.
 */

export type PlannableList = {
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
  /** Only on a playlist the listener built: the songs themselves. */
  tracks?: { id?: string; title?: string }[];
};

/** What was last sent up, kept on the device so a reload does not re-send it. */
export type PushedState = {
  /** list key → fingerprint of the version already in the database. */
  lists: Record<string, string>;
  totals: string;
  at: number;
};

export const EMPTY_PUSHED: PushedState = { lists: {}, totals: '', at: 0 };

/**
 * A short, stable summary of the fields we actually store.
 *
 * `JSON.stringify` of the whole object would be unstable — key order is not
 * guaranteed across the paths an entry can take through the app, and an
 * incidental reorder would look like a change and cost a write.
 */
/**
 * A 32-bit hash of the songs on a playlist the listener built.
 *
 * Their contents have to count, or adding a song would never reach the account:
 * the length alone misses a swap, a reorder, and a remove-then-add. But a
 * fingerprint is KEPT on the device for every list, so it cannot be the songs
 * themselves — five hundred of them would be kilobytes of localStorage per
 * playlist, for a string nobody ever reads.
 */
function hashTracks(tracks: PlannableList['tracks']): string {
  if (!tracks?.length) return '';
  let h = 0;
  for (const t of tracks) {
    for (const ch of `${t.id ?? ''}${t.title ?? ''}|`) {
      h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    }
  }
  return `${tracks.length}.${(h >>> 0).toString(36)}`;
}

export function fingerprintList(entry: PlannableList): string {
  return [
    entry.title,
    entry.name ?? '',
    entry.count,
    entry.playedAt ?? 0,
    entry.plays ?? 0,
    entry.pinned ? 1 : 0,
    entry.source ?? '',
    entry.seed ?? '',
    hashTracks(entry.tracks),
  ].join('');
}

export function fingerprintTotals(totals: Record<string, unknown>): string {
  return [totals.songs, totals.seconds, totals.days, totals.lastDay].join('');
}

/**
 * THE BUG THIS EXISTS TO PREVENT, and it cost an entire library.
 *
 * Firestore refuses a field whose value is `undefined` — it throws, it does not
 * skip the field. And `rememberList` writes `name: entry.name ?? existing?.name`,
 * so every playlist nobody has renamed carries a `name` key that is present and
 * undefined. One throw inside `pushEverything`'s try block meant the whole batch
 * was lost, silently, for every playlist, forever: three playlists on the device
 * and an empty account, with no error anywhere.
 *
 * An absent key and an undefined one mean the same thing to us and opposite
 * things to Firestore, so the difference is erased here, at the one place the
 * payload is built.
 */
function defined<T extends object>(entry: T): T {
  return Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined)) as T;
}

export type PushPlan = {
  /** Only the playlists that differ from what the database already has. */
  lists: PlannableList[];
  /** Keys the listener deleted — remove these docs from the account. */
  remove: string[];
  /** Null when the totals are unchanged and must not be rewritten. */
  totals: Record<string, unknown> | null;
  /** What to record as pushed, once the write succeeds. */
  next: PushedState;
  /** Total documents this plan would write. */
  writes: number;
};

/**
 * How long between pushes, unless something forces one.
 *
 * A tab that is hidden and shown repeatedly is one listener doing one thing.
 * Sign-in and sign-out pass `force`, because those genuinely must not wait.
 */
export const MIN_INTERVAL_MS = 60_000;

export function planPush(
  library: PlannableList[],
  totals: Record<string, unknown>,
  pushed: PushedState,
  now: number,
  force = false,
  deleted: string[] = [],
): PushPlan {
  const next: PushedState = { lists: {}, totals: pushed.totals, at: pushed.at };
  const lists: PlannableList[] = [];

  for (const entry of library) {
    const print = fingerprintList(entry);
    next.lists[entry.list] = print;
    if (pushed.lists[entry.list] !== print) lists.push(defined(entry));
  }

  // Only lists the listener explicitly deleted (tombstones) are removed, and
  // only while they are genuinely gone from the library — a cap-trim never
  // tombstones, and re-adding an id cancels its pending delete. Without this
  // the account keeps the doc and the next pull merges it straight back.
  const here = new Set(library.map((l) => l.list));
  const remove = [...new Set(deleted)].filter((key) => !here.has(key));

  const totalsPrint = fingerprintTotals(totals);
  const totalsChanged = totalsPrint !== pushed.totals;
  next.totals = totalsPrint;

  const nothingChanged = lists.length === 0 && remove.length === 0 && !totalsChanged;
  const tooSoon = !force && now - pushed.at < MIN_INTERVAL_MS;

  /**
   * Nothing changed, or it is too soon — either way the plan is empty AND the
   * recorded state is left exactly as it was. Advancing `at` on a skipped push
   * would let a rapid series of hides starve a real change of ever going up.
   */
  if (nothingChanged || tooSoon) {
    return { lists: [], remove: [], totals: null, next: pushed, writes: 0 };
  }

  // A deleted key must not linger in the recorded-pushed state, or the next
  // push would think it is still up there.
  for (const key of remove) delete next.lists[key];

  return {
    lists,
    remove,
    totals: totalsChanged ? totals : null,
    next: { ...next, at: now },
    // The user document is one write, and only when the totals moved.
    writes: lists.length + remove.length + (totalsChanged ? 1 : 0),
  };
}

/**
 * Playlists in the database that are no longer on this device.
 *
 * Deliberately NOT deleted. A playlist missing here usually means this device
 * simply has not seen it — a second laptop, or a library trimmed to its cap —
 * and deleting on that basis would let one device quietly erase another's
 * collection. Removal is only ever the listener's explicit act.
 */
export function orphans(pushed: PushedState, library: PlannableList[]): string[] {
  const here = new Set(library.map((l) => l.list));
  return Object.keys(pushed.lists).filter((key) => !here.has(key));
}

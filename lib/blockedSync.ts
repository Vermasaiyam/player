import type { BlockedSong } from '@/lib/blocked';

/**
 * THE BLOCKLIST, IN A FORM THAT CAN TRAVEL BETWEEN DEVICES.
 *
 * Blocks were device-only on both the site and the app: "never play this" held
 * in one browser and nowhere else, and a new phone started hearing everything
 * again. They now ride in the SAME account document as history and liked songs
 * (`users/{uid}/data/songs`, field `blocked`), merged by the SAME rule — a
 * signed timestamp.
 *
 * THE SIGN IS THE WHOLE DESIGN. A present/absent set merges as a union, so a
 * block made anywhere would stick forever and lifting it would be undone by
 * the next sync — the bug likes already had, fixed the same way. A row with a
 * negative timestamp is a tombstone: it says "this was UNBLOCKED, at this
 * moment", and the more recent decision (larger magnitude) wins.
 *
 * Twin of the app's `services/blocklist_service.dart`; change one, change the
 * other, and the wire keys (`k`/`t`/`a`/`b`) are shared between them.
 */
export type BlockedRow = {
  /** The key: a song's id, or an artist's lowercased name. */
  k: string;
  /** What to show in a list — a song's title, or the artist as typed. */
  t: string;
  /** A song's artist. Absent on an artist row. */
  a?: string;
  /** Signed: +ms blocked then, −ms unblocked then. */
  b: number;
};

export type BlockedLog = { songs: BlockedRow[]; artists: BlockedRow[] };

export const emptyBlockedLog = (): BlockedLog => ({ songs: [], artists: [] });

/**
 * The timestamp a block carried before blocks had timestamps. Positive, so a
 * block made here before the account knew about blocks survives; tiny, so ANY
 * later action on any device out-votes it.
 */
export const MIGRATED_AT = 1;

/** Newest tombstones kept. Past a few hundred every device has long since seen
 *  them and they are only making the account document bigger. Blocks are never
 *  trimmed: somebody who blocked four hundred songs meant all four hundred. */
const TOMB_CAP = 300;

function isRow(v: unknown): v is BlockedRow {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.k === 'string' && r.k.length > 0;
}

/** A stored or remote row, cleaned up. Anything unreadable is dropped. */
export function parseRow(raw: unknown): BlockedRow | null {
  if (!isRow(raw)) return null;
  const r = raw as Record<string, unknown>;
  const b = typeof r.b === 'number' && Number.isFinite(r.b) && r.b !== 0 ? Math.trunc(r.b) : MIGRATED_AT;
  const row: BlockedRow = { k: r.k as string, t: typeof r.t === 'string' ? r.t : '', b };
  if (typeof r.a === 'string' && r.a) row.a = r.a;
  return row;
}

export function parseRows(raw: unknown): BlockedRow[] {
  if (!Array.isArray(raw)) return [];
  const out: BlockedRow[] = [];
  for (const e of raw) {
    const row = parseRow(e);
    if (row) out.push(row);
  }
  return out;
}

/** Drop all but the newest tombstones. */
export function capTombstones(rows: BlockedRow[], cap = TOMB_CAP): BlockedRow[] {
  // By MAGNITUDE, oldest first. Sorting by the signed value gets this exactly
  // backwards — the most negative row is the largest magnitude, which is the
  // NEWEST unblock — and the cap would then throw away the tombstones the
  // other devices have not seen yet and keep the ones they all have.
  const dead = rows.filter((r) => r.b < 0).sort((x, y) => Math.abs(x.b) - Math.abs(y.b));
  if (dead.length <= cap) return rows;
  const drop = new Set(dead.slice(0, dead.length - cap).map((r) => r.k));
  return rows.filter((r) => !drop.has(r.k));
}

/**
 * Fold the account's rows into ours. The more recent decision wins by
 * magnitude; a tie keeps what is already here (our own copy coming back is not
 * a change, so it must not cause a write).
 */
export function foldRows(mine: BlockedRow[], remote: unknown): { rows: BlockedRow[]; changed: boolean } {
  const by = new Map(mine.map((r) => [r.k, r]));
  let changed = false;
  for (const row of parseRows(remote)) {
    const have = by.get(row.k);
    if (have && Math.abs(have.b) >= Math.abs(row.b)) continue;
    by.set(row.k, row);
    changed = true;
  }
  return { rows: changed ? capTombstones([...by.values()]) : mine, changed };
}

export function foldBlocked(log: BlockedLog, remote: unknown): { log: BlockedLog; changed: boolean } {
  const r = (remote ?? {}) as Record<string, unknown>;
  const songs = foldRows(log.songs, r.songs);
  const artists = foldRows(log.artists, r.artists);
  if (!songs.changed && !artists.changed) return { log, changed: false };
  return { log: { songs: songs.rows, artists: artists.rows }, changed: true };
}

/** Add or re-add a block. Returns the rows unchanged when it is already on. */
export function blockRow(rows: BlockedRow[], row: Omit<BlockedRow, 'b'>, now: number): BlockedRow[] {
  const have = rows.find((r) => r.k === row.k);
  if (have && have.b > 0) return rows;
  const next: BlockedRow = { ...row, b: now };
  return have ? rows.map((r) => (r.k === row.k ? next : r)) : [...rows, next];
}

/** Lift blocks: a tombstone, NOT a deletion. A deleted row is one the next
 *  sync cannot tell from one we never heard of, so the account would hand the
 *  block straight back. */
export function liftRows(rows: BlockedRow[], keys: Iterable<string>, now: number): BlockedRow[] {
  const lift = new Set(keys);
  if (!lift.size) return rows;
  let touched = false;
  const out = rows.map((r) => {
    if (!lift.has(r.k) || r.b < 0) return r;
    touched = true;
    return { ...r, b: -now };
  });
  return touched ? capTombstones(out) : rows;
}

/** Lift everything currently blocked — the "forget all of it" button. */
export function liftAll(rows: BlockedRow[], now: number): BlockedRow[] {
  return liftRows(rows, rows.filter((r) => r.b > 0).map((r) => r.k), now);
}

/** What is blocked RIGHT NOW: the shape the matching and the lists expect. */
export function activeSongs(log: BlockedLog): BlockedSong[] {
  return log.songs.filter((r) => r.b > 0).map((r) => ({ id: r.k, title: r.t, artist: r.a ?? '' }));
}

/** Blocked artists, as the listener typed them. */
export function activeArtists(log: BlockedLog): string[] {
  return log.artists.filter((r) => r.b > 0).map((r) => r.t);
}

/** What the two copies would have to differ in for a write to be worth it:
 *  every key and its signed timestamp. */
export function blockedSignature(log: BlockedLog): string {
  const one = (rows: BlockedRow[]) => rows.map((r) => `${r.k}:${r.b}`).sort().join(',');
  return `${one(log.songs)}#${one(log.artists)}`;
}

/** The old device-only arrays, which had no timestamps, as a log. Used once,
 *  when a browser that blocked things before this existed is first read. */
export function logFromLegacy(
  songs: readonly BlockedSong[] = [],
  artists: readonly string[] = [],
): BlockedLog {
  return {
    songs: songs
      .filter((s) => s && s.id)
      .map((s) => ({ k: s.id, t: s.title ?? '', ...(s.artist ? { a: s.artist } : {}), b: MIGRATED_AT })),
    artists: artists
      .filter((n) => n && n.trim())
      .map((n) => ({ k: n.trim().toLowerCase(), t: n.trim(), b: MIGRATED_AT })),
  };
}

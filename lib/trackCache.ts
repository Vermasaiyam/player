/**
 * Everything about a song that CAN be cached, kept in localStorage so a second
 * visit on a bad connection is instant instead of a screen full of spinners.
 *
 * WHAT THIS IS NOT: the audio. Playback happens inside YouTube's cross-origin
 * iframe, so the media stream is not reachable from this origin — it cannot be
 * intercepted, stored or pre-buffered. Spotify and YouTube cache audio because
 * they own the stream; we do not, and pretending otherwise would just be a
 * cache that never fills. What is cached here is every round trip *around* the
 * audio, which is the part that actually keeps the UI waiting:
 *
 *   meta    video id      → title + artist   (else every id is re-fetched)
 *   resolve search query  → video id         (the ~1MB search, by far the worst)
 *   lyrics  title|artist  → LRC text
 *
 * On a revisit that means titles, Spotify matches and lyrics all render with no
 * network at all. Resolve entries matter most: without them, reopening an
 * imported Spotify playlist re-runs a YouTube search per track.
 *
 * Bounded, because localStorage is a shared ~5MB budget and lyrics are the
 * largest thing in here — overflowing it would break the saved library, which
 * lives in the same store. Insertion order is the eviction order: crude, but a
 * true LRU would mean a write on every read, and the whole point is to be cheap.
 */

type Json = Record<string, unknown>;

const PREFIX = 'mehfil:cache:';

/** Per-kind ceilings, chosen by how big one entry is. */
/**
 * Per-kind ceilings, chosen by how big one entry is. `splist` holds whole
 * imported Spotify playlists (a hundred titles), so it is deliberately small.
 */
const LIMITS = { meta: 1200, resolve: 1200, lyrics: 120, art: 600, splist: 30 } as const;

export type CacheKind = keyof typeof LIMITS;

function available(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false; // Safari private mode, or storage blocked by policy
  }
}

function read(kind: CacheKind): Json {
  if (!available()) return {};
  try {
    const raw = window.localStorage.getItem(PREFIX + kind);
    const parsed = raw ? JSON.parse(raw) : null;
    // Anything but a plain object means a corrupt or foreign value — drop it
    // rather than let it poison every lookup.
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Json) : {};
  } catch {
    return {};
  }
}

/**
 * In-memory mirror. Every lookup hits this, never the parser: JSON.parse of a
 * thousand entries on each track change would be its own performance bug.
 */
const memory = new Map<CacheKind, Json>();

function store(kind: CacheKind): Json {
  let map = memory.get(kind);
  if (!map) {
    map = read(kind);
    memory.set(kind, map);
  }
  return map;
}

/**
 * Writes are coalesced to one per kind per frame-ish. Loading a 200-track
 * playlist patches metadata in batches, and serialising the whole map on each
 * batch is exactly the kind of jank this cache exists to prevent.
 */
const pendingFlush = new Set<CacheKind>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush(kind: CacheKind): void {
  pendingFlush.add(kind);
  if (flushTimer) return;
  flushTimer = setTimeout(flush, 400);
}

function flush(): void {
  flushTimer = null;
  if (!available()) return;

  for (const kind of pendingFlush) {
    const map = store(kind);
    const keys = Object.keys(map);
    const limit = LIMITS[kind];

    // Trim the oldest insertions back to the ceiling before writing.
    if (keys.length > limit) {
      for (const key of keys.slice(0, keys.length - limit)) delete map[key];
    }

    try {
      window.localStorage.setItem(PREFIX + kind, JSON.stringify(map));
    } catch {
      /**
       * Almost always QuotaExceededError. Halve this kind and try once more —
       * a cache that gives up half its entries still works, whereas one that
       * throws on every write would also break the saved library sharing this
       * storage.
       */
      const half = Object.keys(map).slice(0, Math.floor(Object.keys(map).length / 2));
      for (const key of half) delete map[key];
      try {
        window.localStorage.setItem(PREFIX + kind, JSON.stringify(map));
      } catch {
        /* storage is unusable; the in-memory mirror still serves this session */
      }
    }
  }
  pendingFlush.clear();
}

/** Cached value, or undefined. Never throws, never touches the parser. */
export function cacheGet<T>(kind: CacheKind, key: string): T | undefined {
  return store(kind)[key] as T | undefined;
}

/**
 * Every entry of a kind. Only used by the search, which has to look across all
 * the lyrics that have been read rather than one known song's.
 */
export function cacheAll<T>(kind: CacheKind): Record<string, T> {
  return store(kind) as Record<string, T>;
}

export function cacheSet(kind: CacheKind, key: string, value: unknown): void {
  const map = store(kind);
  // Re-inserting moves a key to the end, so a re-read also refreshes its age.
  if (key in map) delete map[key];
  map[key] = value as never;
  scheduleFlush(kind);
}

export function cacheSetMany(kind: CacheKind, entries: Record<string, unknown>): void {
  const map = store(kind);
  for (const [key, value] of Object.entries(entries)) {
    if (key in map) delete map[key];
    map[key] = value as never;
  }
  scheduleFlush(kind);
}

/** Frees the space; the saved library is a separate key and is untouched. */
export function cacheClear(): void {
  memory.clear();
  if (!available()) return;
  for (const kind of Object.keys(LIMITS) as CacheKind[]) {
    try {
      window.localStorage.removeItem(PREFIX + kind);
    } catch {
      /* nothing to do */
    }
  }
}

/** Entry counts per kind, for the storage line in the UI. */
export function cacheStats(): Record<CacheKind, number> {
  return {
    meta: Object.keys(store('meta')).length,
    resolve: Object.keys(store('resolve')).length,
    lyrics: Object.keys(store('lyrics')).length,
    art: Object.keys(store('art')).length,
    splist: Object.keys(store('splist')).length,
  };
}

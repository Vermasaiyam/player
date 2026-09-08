import { apiFetch } from '@/lib/responseCipher';
import { cacheGet, cacheSet, cacheSetMany } from '@/lib/trackCache';

/**
 * Client half of query → YouTube video id. Kept apart from `lib/actions` so the
 * store can use it directly without an import cycle.
 *
 * These results are the most expensive thing the app asks for — each miss is a
 * ~1MB YouTube search page — and the most stable: the best video for a song
 * does not change. So they are cached across visits, which is what makes
 * reopening an imported Spotify playlist instant instead of one search per
 * track.
 */

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();

/**
 * Only successful matches are persisted. A null is usually "the search failed
 * just now" — a consent page, a timeout, a markup change — not "this song does
 * not exist, forever". Writing those to disk would make one bad afternoon
 * permanent for that listener.
 */
function remember(key: string, id: string | null): void {
  cache.set(key, id);
  if (id) cacheSet('resolve', key, id);
}

/** Session memory, then last visit's. */
function recall(key: string): string | null | undefined {
  if (cache.has(key)) return cache.get(key);
  const stored = cacheGet<string>('resolve', key);
  if (stored) {
    cache.set(key, stored);
    return stored;
  }
  return undefined;
}

/** The search query for a track: artist first, the way people search. */
export function trackQuery(title: string, artist?: string): string {
  return `${artist ?? ''} ${title}`.trim().replace(/\s+/g, ' ');
}

/**
 * Overwrites what a query remembers — used when a track's stored video turned
 * out to be unplayable and a replacement (possibly found under a variant
 * query) actually played. Without this, the next session would read the dead
 * id back from disk and walk the whole retry ladder again.
 */
export function rememberOverride(query: string, id: string): void {
  remember(query.toLowerCase(), id);
}

/**
 * Resolves one query. Deduped, memoised, null when nothing matched.
 *
 * `exclude` lists video ids already tried and refused by the embed (label
 * uploads blocked from embedding load their metadata and then ignore
 * playVideo() forever). It bypasses the memo — the memo IS the bad answer —
 * and the replacement overwrites it, so the fixed id is what every later
 * visit gets.
 */
export function resolveQuery(query: string, exclude?: readonly string[]): Promise<string | null> {
  const key = query.toLowerCase();
  if (!exclude?.length) {
    const remembered = recall(key);
    if (remembered !== undefined) return Promise.resolve(remembered);
  }

  const flightKey = exclude?.length ? `${key}!${exclude.join(',')}` : key;
  const existing = inFlight.get(flightKey);
  if (existing) return existing;

  const not = (exclude ?? []).map((id) => `&not=${encodeURIComponent(id)}`).join('');
  const request = apiFetch<{ results: Record<string, { id: string } | null> }>(
    `/api/resolve?q=${encodeURIComponent(query)}${not}`,
  )
    .then((data) => {
      const id = data?.results?.[query]?.id ?? null;
      // Never re-remember an id the caller just told us is unplayable.
      if (!exclude?.includes(id ?? '')) remember(key, id);
      return id;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(flightKey));

  inFlight.set(flightKey, request);
  return request;
}

/**
 * Ranked YouTube results for a free-text search — for songs JioSaavn's
 * India-heavy catalogue lacks, so the search box can still offer (and play)
 * international / less-famous artists. Each carries a videoId, so playing one
 * skips re-resolution. Never throws; empty on any failure.
 */
export async function searchYouTubeClient(
  q: string,
): Promise<{ id: string; title: string }[]> {
  try {
    const data = await apiFetch<{ items: { id: string; title: string }[] }>(
      `/api/resolve?list=1&q=${encodeURIComponent(q)}`,
    );
    return data?.items ?? [];
  } catch {
    return [];
  }
}

/** Warms the cache for upcoming tracks, one request, nothing awaited. */
export function prefetchQueries(queries: string[]): void {
  const fresh = queries.filter(
    (q) => q && recall(q.toLowerCase()) === undefined && !inFlight.has(q.toLowerCase()),
  );
  if (!fresh.length) return;

  const params = fresh.map((q) => `q=${encodeURIComponent(q)}`).join('&');
  const request = apiFetch<{ results: Record<string, { id: string } | null> }>(
    `/api/resolve?${params}`,
  )
    .then((data) => {
      const found: Record<string, string> = {};
      for (const [query, hit] of Object.entries(data?.results ?? {})) {
        const key = query.toLowerCase();
        cache.set(key, hit?.id ?? null);
        if (hit?.id) found[key] = hit.id;
      }
      if (Object.keys(found).length) cacheSetMany('resolve', found);
      return null;
    })
    .catch(() => null);

  // Registered under each key so a real resolve waits on this instead of
  // firing a duplicate search.
  for (const q of fresh) {
    const key = q.toLowerCase();
    inFlight.set(
      key,
      request.then(() => cache.get(key) ?? null).finally(() => inFlight.delete(key)),
    );
  }
}

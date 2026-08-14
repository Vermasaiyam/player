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

/** Resolves one query. Deduped, memoised, null when nothing matched. */
export function resolveQuery(query: string): Promise<string | null> {
  const key = query.toLowerCase();
  const remembered = recall(key);
  if (remembered !== undefined) return Promise.resolve(remembered);

  const existing = inFlight.get(key);
  if (existing) return existing;

  const request = apiFetch<{ results: Record<string, { id: string } | null> }>(
    `/api/resolve?q=${encodeURIComponent(query)}`,
  )
    .then((data) => {
      const id = data?.results?.[query]?.id ?? null;
      remember(key, id);
      return id;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(key));

  inFlight.set(key, request);
  return request;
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

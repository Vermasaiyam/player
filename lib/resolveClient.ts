import { apiFetch } from '@/lib/responseCipher';

/**
 * Client half of query → YouTube video id. Kept apart from `lib/actions` so the
 * store can use it directly without an import cycle.
 */

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();

/** The search query for a track: artist first, the way people search. */
export function trackQuery(title: string, artist?: string): string {
  return `${artist ?? ''} ${title}`.trim().replace(/\s+/g, ' ');
}

/** Resolves one query. Deduped, memoised, null when nothing matched. */
export function resolveQuery(query: string): Promise<string | null> {
  const key = query.toLowerCase();
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);

  const existing = inFlight.get(key);
  if (existing) return existing;

  const request = apiFetch<{ results: Record<string, { id: string } | null> }>(
    `/api/resolve?q=${encodeURIComponent(query)}`,
  )
    .then((data) => {
      const id = data?.results?.[query]?.id ?? null;
      cache.set(key, id);
      return id;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(key));

  inFlight.set(key, request);
  return request;
}

/** Warms the cache for upcoming tracks, one request, nothing awaited. */
export function prefetchQueries(queries: string[]): void {
  const fresh = queries.filter((q) => q && !cache.has(q.toLowerCase()) && !inFlight.has(q.toLowerCase()));
  if (!fresh.length) return;

  const params = fresh.map((q) => `q=${encodeURIComponent(q)}`).join('&');
  const request = apiFetch<{ results: Record<string, { id: string } | null> }>(
    `/api/resolve?${params}`,
  )
    .then((data) => {
      for (const [query, hit] of Object.entries(data?.results ?? {})) {
        cache.set(query.toLowerCase(), hit?.id ?? null);
      }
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

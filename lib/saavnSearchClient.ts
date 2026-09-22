import { apiFetch } from '@/lib/responseCipher';
import type { SaavnSearchHit } from '@/lib/saavn';
import type { SaavnListHit } from '@/lib/saavnLists';

/**
 * Client helper for the onboarding wizard / "Made for you" shelf: a genre or
 * artist name → a list of matching songs. Goes through the encrypted transport
 * like every other API call. Never throws — an empty list on any failure, so a
 * shelf just hides itself. Results cached per query for the session.
 */
const cache = new Map<string, SaavnSearchHit[]>();

export async function searchSaavnClient(query: string): Promise<SaavnSearchHit[]> {
  return fetchHits('/api/search', query, cache);
}

const artistCache = new Map<string, SaavnSearchHit[]>();

/**
 * An artist's real catalogue for the artist screen — many distinct songs, not
 * the same mega-hit repeated (see lib/saavn artistSongsSaavn). Separate cache
 * so it never collides with the plain search of the same name.
 */
export async function artistSongsClient(name: string, page = 0): Promise<SaavnSearchHit[]> {
  // Cache per page — the artist screen loads more as you scroll.
  return fetchHits('/api/artist', name, artistCache, page);
}

const trendingCache = new Map<string, SaavnSearchHit[]>();

/**
 * The catalogue's own chart for a language — what "Popular right now" shows a
 * listener who has told us nothing yet. The language goes in as the query; see
 * the route. Empty on failure, and the caller falls back to artist seeds.
 */
export async function trendingClient(language: string): Promise<SaavnSearchHit[]> {
  return fetchHits('/api/search', language, trendingCache, 0, '&kind=trending');
}

const listCache = new Map<string, SaavnListHit[]>();

/**
 * The albums and playlists matching a search ("dhurandhar songs" → the film's
 * album), each with the jiosaavn.com URL the link import opens. Empty on failure.
 */
export async function searchSaavnListsClient(query: string): Promise<SaavnListHit[]> {
  return fetchHits('/api/search', query, listCache, 0, '&kind=lists');
}

async function fetchHits<T>(
  path: string,
  query: string,
  store: Map<string, T[]>,
  page = 0,
  extra = '',
): Promise<T[]> {
  const q = query.trim();
  if (!q) return [];
  const key = `${page}|${q.toLowerCase()}`;
  const cached = store.get(key);
  if (cached) return cached;
  try {
    const data = await apiFetch<{ results?: T[] }>(
      `${path}?q=${encodeURIComponent(q)}${page ? `&p=${page}` : ''}${extra}`,
    );
    const results = Array.isArray(data?.results) ? data.results : [];
    store.set(key, results);
    return results;
  } catch {
    return [];
  }
}

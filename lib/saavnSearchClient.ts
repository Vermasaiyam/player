import { apiFetch } from '@/lib/responseCipher';
import type { SaavnSearchHit } from '@/lib/saavn';

/**
 * Client helper for the onboarding wizard / "Made for you" shelf: a genre or
 * artist name → a list of matching songs. Goes through the encrypted transport
 * like every other API call. Never throws — an empty list on any failure, so a
 * shelf just hides itself. Results cached per query for the session.
 */
const cache = new Map<string, SaavnSearchHit[]>();

export async function searchSaavnClient(query: string): Promise<SaavnSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const key = q.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;
  try {
    const data = await apiFetch<{ results?: SaavnSearchHit[] }>(
      `/api/saavn-search?q=${encodeURIComponent(q)}`,
    );
    const results = Array.isArray(data?.results) ? data.results : [];
    cache.set(key, results);
    return results;
  } catch {
    return [];
  }
}

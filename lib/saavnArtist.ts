/**
 * Pure parsing for the artist screen's JioSaavn data — kept in its own leaf
 * module (no crypto/network imports) so the hostile-JSON parsing is testable
 * under `node --test` without pulling in the whole saavn stack.
 */

/** Pick an artist's URL token out of song-search results by exact name.
 * Returns the last path segment of the matching artist's perma_url, or null
 * when no artist of that exact name is credited (caller falls back to search). */
export function parseArtistToken(results: unknown, name: string): string | null {
  const key = name.trim().toLowerCase();
  if (!key || !Array.isArray(results)) return null;
  for (const r of results) {
    const info = (r as Record<string, unknown>)?.more_info as Record<string, unknown> | undefined;
    const map = info?.artistMap as { primary_artists?: Record<string, unknown>[] } | undefined;
    for (const a of map?.primary_artists ?? []) {
      if (String(a?.name ?? '').trim().toLowerCase() === key) {
        const seg = String(a?.perma_url ?? '').split('/').filter(Boolean);
        if (seg.length) return seg[seg.length - 1];
      }
    }
  }
  return null;
}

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
    const map = info?.artistMap as Record<string, unknown> | undefined;
    // An artist can be credited as PRIMARY, FEATURED, or in the flat `artists`
    // list — check all three, not just primary. A singer who only features on the
    // songs that top their name search would otherwise miss their own page, and
    // lose its popularity-sorted order to the plain relevance fallback.
    for (const role of ['primary_artists', 'featured_artists', 'artists'] as const) {
      const list = map?.[role];
      if (!Array.isArray(list)) continue;
      for (const a of list as Record<string, unknown>[]) {
        if (String(a?.name ?? '').trim().toLowerCase() === key) {
          const seg = String(a?.perma_url ?? '').split('/').filter(Boolean);
          if (seg.length) return seg[seg.length - 1];
        }
      }
    }
  }
  return null;
}

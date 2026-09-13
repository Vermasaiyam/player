export type ArtistCircle = { name: string; art?: string };

/**
 * De-duplicate artist candidates by name (case-insensitive), keeping the FIRST
 * occurrence — so a played artist (carrying a cover) beats a later art-less seed
 * of the same name — and cap at `limit`. Empty names are dropped. Pure and
 * import-free, so it is unit-tested. Mirrors the app's dedupeArtists.
 *
 * The caller (ArtistRow) assembles the candidate list in priority order — the
 * artists this device plays (with a song cover), then the onboarding taste
 * artists, the picked genres' artists, and finally one artist per genre as a
 * never-empty fallback — exactly like the app's PlayerController.artistCircles.
 */
export function dedupeArtists(cands: ArtistCircle[], limit: number): ArtistCircle[] {
  const seen = new Set<string>();
  const out: ArtistCircle[] = [];
  for (const c of cands) {
    const n = c.name.trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(c.art ? { name: n, art: c.art } : { name: n });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The artist waterfall behind "Artists for you" AND the Daily Mixes — one
 * order, so the mixes are made of the same artists the row shows:
 *   1. artists just searched / opened, then artists this device plays (with a
 *      song cover) — even a single play counts;
 *   2. the onboarding taste artists, then the picked genres' artists;
 *   3. one lead artist per genre, so a brand-new listener is never left empty.
 * Mirrors the app's PlayerController.artistCircles.
 */
export function artistCandidates(
  src: {
    recent: ArtistCircle[];
    played: ArtistCircle[];
    tasteArtists: string[];
    tasteGenreArtists: string[];
    genreLeads: string[];
  },
  limit: number,
): ArtistCircle[] {
  return dedupeArtists(
    [
      ...src.recent,
      ...src.played,
      ...src.tasteArtists.map((name) => ({ name })),
      ...src.tasteGenreArtists.map((name) => ({ name })),
      ...src.genreLeads.map((name) => ({ name })),
    ],
    limit,
  );
}

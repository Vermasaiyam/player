/**
 * Daily Mixes — the auto-made playlists on the home screen: one per artist,
 * for EVERY listener (a brand-new one sees mixes seeded from the genres, a
 * one-song listener from that song's artist, a regular from their habits — the
 * same order the "Artists for you" row uses, see artistCandidates).
 *
 * Playing one SAVES it: the mix becomes an own playlist under a stable id, so
 * it sits in "Your playlists", syncs to the account, and can be renamed,
 * pinned, edited or removed like any other. Replaying refreshes its songs to
 * today's order. Pure helpers; the app's daily_mix.dart mirrors the id rule
 * exactly so both platforms share one saved copy through sync.
 */
export const DAILY_MIX_PREFIX = 'mehfil:mix:';

/** FNV-1a over UTF-16 code units — the same on both platforms. */
export function fnv1a(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * The saved playlist's id for an artist's mix. ASCII names slug ("Arijit
 * Singh" → arijit-singh); a name with no ASCII letters (Devanagari, say) hashes
 * instead, so two such artists never collide on an empty slug.
 */
export function dailyMixId(artist: string): string {
  const slug = artist
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return DAILY_MIX_PREFIX + (slug || fnv1a(artist.trim().toLowerCase()).toString(36));
}

export function isDailyMix(list: string): boolean {
  return list.startsWith(DAILY_MIX_PREFIX);
}

export function dailyMixTitle(artist: string): string {
  return `Daily Mix · ${artist.trim()}`;
}

/** Whole days since the epoch — the seed that keeps a mix's order for a day. */
export function dayStamp(now = Date.now()): number {
  return Math.floor(now / 86_400_000);
}

// Deterministic RNG so a mix's order is the same all day, different tomorrow.
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The artist's songs in today's order for this artist. */
export function dailyMixOrder<T>(tracks: T[], artist: string, day: number): T[] {
  const rnd = seeded(day ^ fnv1a(artist));
  const out = [...tracks];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Recommended playlists — the OTHER auto-made kind, one per genre ("Best of
 * Punjabi"), built from that genre's artists. A different section from the
 * per-artist Daily Mixes; same open / save / sync rules, own id prefix.
 */
export const REC_PREFIX = 'mehfil:rec:';

export function recPlaylistId(genreId: string): string {
  return REC_PREFIX + genreId;
}

export function isRecPlaylist(list: string): boolean {
  return list.startsWith(REC_PREFIX);
}

export function recPlaylistTitle(genreLabel: string): string {
  return `Best of ${genreLabel.trim()}`;
}

/** Genres with the listener's picked ones first, then the rest in seed order. */
export function recGenreOrder<T extends { id: string }>(picked: string[], all: T[]): T[] {
  const first = picked.map((id) => all.find((g) => g.id === id)).filter((g): g is T => Boolean(g));
  const rest = all.filter((g) => !picked.includes(g.id));
  return [...first, ...rest];
}

/**
 * One cover artist per genre, no two the same: the first of a genre's artists
 * not already fronting an earlier genre — Bollywood and Romance both lead with
 * Arijit Singh, and two tiles wearing one face read as a duplicate.
 */
export function coverArtists<T extends { artists: string[] }>(genres: T[]): string[] {
  const used = new Set<string>();
  return genres.map((g) => {
    const pick = g.artists.find((a) => !used.has(a.toLowerCase())) ?? g.artists[0] ?? '';
    used.add(pick.toLowerCase());
    return pick;
  });
}

/**
 * The hits actually CREDITED to [seed], when the seed names an artist and at
 * least one hit is theirs; otherwise the hits unchanged, because the seed was a
 * phrase ("bhajan", "90s hindi hits") that no artist field will match.
 *
 * A catalogue search matches titles as well as credits, so asking for "BTS"
 * returns a song merely called "BTS" by somebody else, and "Twice" returns
 * Christina Aguilera. Fine for a song search; wrong for "Best of K-Pop".
 */
export function creditedTo<T>(hits: T[], seed: string, artistOf: (h: T) => string | undefined): T[] {
  const want = seed.trim().toLowerCase();
  if (!want) return hits;
  const mine = hits.filter((h) => (artistOf(h) ?? '').toLowerCase().includes(want));
  return mine.length ? mine : hits;
}

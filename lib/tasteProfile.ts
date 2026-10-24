/**
 * WHAT THIS LISTENER ACTUALLY LIKES, worked out from what they do rather than
 * from what they once ticked in the onboarding wizard.
 *
 * Everything that recommends music used to count plays: a song became the
 * current one, so its artist gained weight. A song skipped after three seconds
 * counted exactly as much as one played to the end, and a twenty-song radio
 * left running in an empty room counted twenty times. One stray tap on a genre
 * you don't like could steer Daily Mixes, "Because you listened to…" and the
 * radio for weeks, with no way back.
 *
 * This turns the play log into a signed score per artist:
 *
 *  - a real listen (half a minute, or half the song) is positive,
 *  - a song left at once is NEGATIVE, not neutral,
 *  - a like is worth more than a listen and never fades,
 *  - everything else decays with a three-week half-life, so this month's taste
 *    outweighs last year's.
 *
 * Pure, with `nowMs` injected, so every rule here is testable without a clock.
 * The twin on the app is lib/services/taste_profile.dart — change one, change
 * the other.
 */
/**
 * A play as the log stores it (lib/insights' PlayEvent). Spelled out here
 * rather than imported so this module stays dependency-free and can be run
 * straight by `node --test`, the way its tested siblings are.
 */
export type LoggedPlay = { ts: number; t?: string; a?: string; ms?: number; d?: number };

export type TasteProfile = {
  /** Artist name → affinity. Negative means "they keep skipping this". */
  artists: Map<string, number>;
  /** `songTitleKey`s of songs walked out of and never sat through. */
  skippedSongs: Set<string>;
  /** Artists skipped so often that nothing should be seeded from them. */
  cooledArtists: Set<string>;
};

export const EMPTY_TASTE: TasteProfile = {
  artists: new Map(),
  skippedSongs: new Set(),
  cooledArtists: new Set(),
};

/** A real listen by the usual streaming rule: 30 s, or half the song. */
export function listened(e: LoggedPlay): boolean | null {
  if (e.ms == null) return null;
  return e.ms >= 30000 || (e.d != null && e.d > 0 && e.ms * 2 >= e.d);
}

/** Left almost at once: under 20 s AND under a third. That is a no. */
export function skipped(e: LoggedPlay): boolean {
  return e.ms != null && e.ms < 20000 && (e.d == null || e.d <= 0 || e.ms * 3 < e.d);
}

/**
 * How much one play says about taste. An UNKNOWN play — logged before this
 * existed, or by a tab closed mid-song — counts a little: unknown is not the
 * same as bad, and refusing to score it would throw away every listen recorded
 * before this release.
 */
export function playWeight(e: LoggedPlay): number {
  if (e.ms == null) return 0.5;
  if (listened(e)) return 1;
  if (skipped(e)) return -0.8;
  return 0.2;
}

const HALF_LIFE_DAYS = 21;
const LIKE_WEIGHT = 1.5;
const COOLED_AFTER_SKIPS = 3;

/**
 * `namesOf` and `keyOf` are the shared identity helpers (lib/format's
 * artistNames and songTitleKey), passed in for the same reason pickRadio takes
 * `keyOf`: this file must not import anything, so it can be tested on its own.
 */
export function buildTasteProfile(
  events: LoggedPlay[],
  {
    namesOf,
    keyOf,
    likedArtists = [],
    likedSongKeys = new Set<string>(),
    nowMs,
  }: {
    namesOf: (credit?: string | null) => string[];
    keyOf: (title: string) => string;
    likedArtists?: (string | null | undefined)[];
    likedSongKeys?: Set<string>;
    nowMs: number;
  },
): TasteProfile {
  const artists = new Map<string, number>();
  const skips = new Map<string, number>();
  const skippedSongs = new Set<string>();
  const sat = new Set<string>(); // song keys listened to at least once

  const bump = (artist: string, by: number) => {
    const name = artist.trim();
    if (!name) return;
    artists.set(name, (artists.get(name) ?? 0) + by);
  };

  for (const e of events) {
    if (!e.ts || e.ts <= 0) continue;
    const ageDays = (nowMs - e.ts) / 86400000;
    // A clock that went backwards (a device with the wrong date, an event
    // synced from the future) must not weigh MORE than today's listening.
    const decay = Math.pow(0.5, Math.max(0, ageDays) / HALF_LIFE_DAYS);
    const weight = playWeight(e) * decay;
    const names = namesOf(e.a);
    for (const n of names) bump(n, weight / names.length);
    const key = keyOf(e.t ?? '');
    if (!key) continue;
    if (listened(e)) {
      sat.add(key);
    } else if (skipped(e)) {
      skippedSongs.add(key);
      for (const n of names) skips.set(n, (skips.get(n) ?? 0) + 1);
    }
  }

  // A song you have sat through at least once is not a skipped song, whatever
  // happened the other times — some days you are not in the mood for a
  // favourite.
  for (const k of sat) skippedSongs.delete(k);
  for (const k of likedSongKeys) skippedSongs.delete(k);

  for (const credit of likedArtists) {
    const names = namesOf(credit);
    for (const n of names) bump(n, LIKE_WEIGHT / names.length);
  }

  const cooledArtists = new Set<string>();
  for (const [name, n] of skips) {
    if (n >= COOLED_AFTER_SKIPS && (artists.get(name) ?? 0) < 0) cooledArtists.add(name);
  }

  return { artists, skippedSongs, cooledArtists };
}

/** The artists worth building a shelf or a radio out of, best first. */
export function topTasteArtists(p: TasteProfile, limit = 5): string[] {
  return [...p.artists.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => name);
}

export function tasteScore(p: TasteProfile, artist: string): number {
  return p.artists.get(artist.trim()) ?? 0;
}

export function isCooled(p: TasteProfile, artist: string): boolean {
  return p.cooledArtists.has(artist.trim());
}

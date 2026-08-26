/**
 * MEHFIL Insights — your listening, summarised, any day. The web twin of the
 * app's services/insights.dart, computing the SAME figures from the SAME data:
 * the all-time Stats totals and the per-song history/likes the store already
 * keeps. Nothing is invented — a figure the data cannot support is not shown.
 *
 * Kept import-free (structural types only) so it unit-tests under plain
 * `node --test`, exactly like lib/saavnMatch and lib/trackEnd.
 *
 * HONEST LIMITS (kept identical to the app, so both platforms agree):
 *  - History keeps each song's LAST play, not every play → no true per-song
 *    play counts; "top artists" ranks by distinct songs of theirs you played.
 *  - Listening seconds is an all-time total → not splittable by range; per-range
 *    views count songs/artists played in the range.
 *  - Hourly patterns and sessions need a play-event log (the next step) and are
 *    deliberately absent rather than faked.
 */

/** A song as the store keeps it: v id, t title, a artist, u art, p last-play
 * ms, l SIGNED like time (positive = liked, negative = unlike tombstone). */
export type InsightsSong = { v: string; t?: string; a?: string; u?: string; p?: number; l?: number };
export type InsightsStats = { songs: number; seconds: number; days: number; since: number };

export type InsightsRange =
  | 'today'
  | 'week'
  | 'month'
  | 'threeMonths'
  | 'sixMonths'
  | 'year'
  | 'all';

export const RANGES: InsightsRange[] = [
  'today',
  'week',
  'month',
  'threeMonths',
  'sixMonths',
  'year',
  'all',
];

export const RANGE_LABEL: Record<InsightsRange, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  threeMonths: 'Last 3 months',
  sixMonths: 'Last 6 months',
  year: 'This year',
  all: 'All time',
};

export type ArtistCount = { artist: string; songs: number };

export type Insights = {
  range: InsightsRange;
  allTimeSeconds: number;
  allTimeSongs: number;
  activeDays: number;
  since: number;
  songsInRange: number;
  uniqueArtists: number;
  likedCount: number;
  topArtists: ArtistCount[];
  recentlyPlayed: InsightsSong[];
  mostRecentLiked: InsightsSong[];
  isEmpty: boolean;
};

/** Earliest epoch-ms still inside `range`, from `now` (local time). */
export function rangeStartMs(range: InsightsRange, now: Date): number {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  switch (range) {
    case 'today':
      return new Date(y, m, d).getTime();
    case 'week': {
      // Monday as the start of the week, matching the app.
      const dow = (now.getDay() + 6) % 7; // 0 = Monday
      return new Date(y, m, d - dow).getTime();
    }
    case 'month':
      return new Date(y, m, 1).getTime();
    case 'threeMonths':
      return new Date(y, m - 3, d).getTime();
    case 'sixMonths':
      return new Date(y, m - 6, d).getTime();
    case 'year':
      return new Date(y, 0, 1).getTime();
    case 'all':
      return 0;
  }
}

export function computeInsights(
  songs: InsightsSong[],
  stats: InsightsStats,
  range: InsightsRange,
  now: Date,
): Insights {
  const startMs = rangeStartMs(range, now);

  const playedInRange = songs
    .filter((s) => (s.p ?? 0) >= startMs && (s.p ?? 0) > 0)
    .sort((a, b) => (b.p ?? 0) - (a.p ?? 0));

  const byArtist = new Map<string, number>();
  for (const s of playedInRange) {
    const key = (s.a ?? '').trim();
    if (!key) continue;
    byArtist.set(key, (byArtist.get(key) ?? 0) + 1);
  }
  const topArtists = [...byArtist.entries()]
    .map(([artist, count]) => ({ artist, songs: count }))
    .sort((a, b) => b.songs - a.songs);

  const likedInRange = songs
    .filter((s) => (s.l ?? 0) > 0 && (s.l ?? 0) >= startMs)
    .sort((a, b) => (b.l ?? 0) - (a.l ?? 0));

  return {
    range,
    allTimeSeconds: stats.seconds,
    allTimeSongs: stats.songs,
    activeDays: stats.days,
    since: stats.since,
    songsInRange: playedInRange.length,
    uniqueArtists: byArtist.size,
    likedCount: likedInRange.length,
    topArtists: topArtists.slice(0, 20),
    recentlyPlayed: playedInRange.slice(0, 20),
    mostRecentLiked: likedInRange.slice(0, 20),
    isEmpty: stats.songs === 0 && playedInRange.length === 0 && likedInRange.length === 0,
  };
}

/** "3h 12m" / "45m" / "0m" — the app's StatsService.humanTime, in JS. */
export function humanTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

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

/** One play from the event log: ts ms, v id, t title, a artist. */
export type PlayEvent = { ts: number; v: string; t?: string; a?: string };
export type PlayStat = { videoId: string; title?: string; artist?: string; count: number };
export type PlayStats = {
  plays: number;
  topSongs: PlayStat[];
  /** Artists by TRUE play count (not the distinct-songs proxy). */
  topArtists: ArtistCount[];
  hourly: number[]; // 24 buckets, 0 = midnight
  weekday: number[]; // 7 buckets, 0 = Monday
  sessions: number;
  longestSessionMin: number;
  avgSessionMin: number;
  favoriteHour: number;
  favoriteWeekday: number;
  /** Consecutive days (ending today/yesterday) with a play — all-time. */
  currentStreak: number;
  longestStreak: number;
  /** Songs whose first-ever play falls in the range — new discoveries. */
  discoveries: number;
  hasData: boolean;
};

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
  /** Real play-count stats from the event log, or null when the log is empty. */
  plays: PlayStats | null;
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
  events: PlayEvent[] = [],
): Insights {
  const startMs = rangeStartMs(range, now);
  const plays = computePlayStats(events, startMs, now);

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
    plays,
    isEmpty:
      stats.songs === 0 &&
      playedInRange.length === 0 &&
      likedInRange.length === 0 &&
      !plays?.hasData,
  };
}

/** Day number (local) for an epoch-ms, for streak arithmetic. */
function dayIndex(ts: number): number {
  const d = new Date(ts);
  return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000);
}

/** Real play-count analytics from the event log, for events within `startMs`. */
function computePlayStats(events: PlayEvent[], startMs: number, now: Date): PlayStats | null {
  // Streaks (all-time) + discoveries (in range) come from ALL events.
  const firstSeen = new Map<string, number>();
  const days = new Set<number>();
  for (const e of events) {
    if (!(e.ts > 0)) continue;
    const cur = firstSeen.get(e.v);
    if (cur === undefined || e.ts < cur) firstSeen.set(e.v, e.ts);
    days.add(dayIndex(e.ts));
  }
  const discoveries = [...firstSeen.values()].filter((ts) => ts >= startMs).length;
  const sorted = [...days].sort((a, b) => a - b);
  let longestStreak = sorted.length ? 1 : 0;
  let run = longestStreak;
  for (let i = 1; i < sorted.length; i++) {
    run = sorted[i] - sorted[i - 1] === 1 ? run + 1 : 1;
    if (run > longestStreak) longestStreak = run;
  }
  const todayIdx = dayIndex(now.getTime());
  let cursor = days.has(todayIdx) ? todayIdx : todayIdx - 1;
  let currentStreak = 0;
  while (days.has(cursor)) {
    currentStreak++;
    cursor--;
  }

  const inRange = events
    .filter((e) => e.ts >= startMs && e.ts > 0)
    .sort((a, b) => a.ts - b.ts);
  if (!inRange.length) return null;

  const songCounts = new Map<string, PlayStat>();
  const artistCounts = new Map<string, number>();
  const hourly = new Array(24).fill(0) as number[];
  const weekday = new Array(7).fill(0) as number[];

  for (const e of inRange) {
    const prev = songCounts.get(e.v);
    songCounts.set(e.v, {
      videoId: e.v,
      title: e.t ?? prev?.title,
      artist: e.a ?? prev?.artist,
      count: (prev?.count ?? 0) + 1,
    });
    const a = (e.a ?? '').trim();
    if (a) artistCounts.set(a, (artistCounts.get(a) ?? 0) + 1);
    const dt = new Date(e.ts);
    hourly[dt.getHours()] += 1;
    weekday[(dt.getDay() + 6) % 7] += 1; // getDay: Sun=0 → Monday=0
  }

  const topSongs = [...songCounts.values()].sort((a, b) => b.count - a.count);
  const topArtists = [...artistCounts.entries()]
    .map(([artist, songs]) => ({ artist, songs }))
    .sort((a, b) => b.songs - a.songs);

  // Sessions: a gap of more than 30 minutes starts a new one.
  const gapMs = 30 * 60 * 1000;
  let sessions = 1;
  let sessionStart = inRange[0].ts;
  let longest = 0;
  const lengths: number[] = [];
  for (let i = 1; i < inRange.length; i++) {
    if (inRange[i].ts - inRange[i - 1].ts > gapMs) {
      const len = inRange[i - 1].ts - sessionStart;
      lengths.push(len);
      if (len > longest) longest = len;
      sessions += 1;
      sessionStart = inRange[i].ts;
    }
  }
  const lastLen = inRange[inRange.length - 1].ts - sessionStart;
  lengths.push(lastLen);
  if (lastLen > longest) longest = lastLen;
  const avg = lengths.length ? Math.floor(lengths.reduce((a, b) => a + b, 0) / lengths.length) : 0;

  const argmax = (arr: number[]) => arr.reduce((best, v, i) => (v > arr[best] ? i : best), 0);

  return {
    plays: inRange.length,
    topSongs: topSongs.slice(0, 20),
    topArtists: topArtists.slice(0, 20),
    hourly,
    weekday,
    sessions,
    longestSessionMin: Math.floor(longest / 60000),
    avgSessionMin: Math.floor(avg / 60000),
    favoriteHour: argmax(hourly),
    favoriteWeekday: argmax(weekday),
    currentStreak,
    longestStreak,
    discoveries,
    hasData: true,
  };
}

/** "3h 12m" / "45m" / "0m" — the app's StatsService.humanTime, in JS. */
export function humanTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

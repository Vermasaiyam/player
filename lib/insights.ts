/**
 * MEHFIL Insights — your listening, summarised, any day. The web twin of the
 * app's services/insights.dart, computing the SAME figures from the SAME data:
 * the all-time Stats totals and the per-song history/likes the store already
 * keeps. Nothing is invented — a figure the data cannot support is not shown.
 *
 * Kept dependency-light (structural types, plus the one pure title parser in
 * lib/artistTitle) so it unit-tests under plain `node --test`, exactly like
 * lib/saavnMatch and lib/trackEnd.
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

/**
 * The real singer/author hidden in a YouTube music title, or null.
 *
 * Channel-uploaded music videos title themselves "Song | Artist | Show/Album"
 * — "Chitthi | QK, UK Rapi Boy | Hustle 2.0" — where the UPLOADER is a label
 * ("T-Series"), not who sang it, and the middle segment is the credit. Only the
 * three-part shape is trusted: a two-part "Song | Label" would misread the label
 * as the artist, so it is left alone. The `uploader`, when known, is rejected as
 * a false middle segment ("Song | T-Series | Album").
 *
 * Lives here because insights.ts is the shared import-free module both Recap
 * (below) and the player's track-build (lib/actions adoptVideoData) can reach.
 * The Dart twin is mehfil_app models/track.dart — keep the two in step.
 */
const ARTIST_DESCRIPTORS = new Set([
  'audio', 'video', 'video song', 'full song', 'full video',
  'song', 'reprise', 'unplugged', 'cover', 'remix',
]);
export function artistFromVideoTitle(title: string, uploader?: string): string | null {
  const parts = title.split('|').map((p) => p.trim()).filter((p) => p.length > 0);
  if (parts.length < 3) return null;
  const candidate = parts[1];
  if (!candidate || candidate.length > 40) return null;
  const lc = candidate.toLowerCase();
  if (lc.includes('official') || lc.includes('lyric')) return null;
  if (ARTIST_DESCRIPTORS.has(lc)) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (uploader && norm(candidate) === norm(uploader)) return null;
  return candidate;
}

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

/**
 * One play from the event log: ts ms, v id, t title, a artist, and — once the
 * song stops being the current one — `ms` how much of it was actually heard
 * and `d` how long it was. Without those last two a song skipped after three
 * seconds and a song played to the end are the same event, which is what
 * lib/tasteProfile exists to tell apart. Absent on an event written before
 * this existed, or when the tab was closed mid-song.
 */
export type PlayEvent = {
  ts: number;
  v: string;
  t?: string;
  a?: string;
  ms?: number;
  d?: number;
};
export type PlayStat = {
  videoId: string;
  title?: string;
  artist?: string;
  count: number;
  /** Estimated listening seconds — each play taken as the gap to the next play,
   *  capped so idle gaps aren't counted. An estimate, not a stored duration. */
  seconds: number;
};
export type PlayStats = {
  plays: number;
  /** Songs by TRUE play count (how many times you pressed play). */
  topSongs: PlayStat[];
  /** Songs by ESTIMATED listening TIME — the song you spent the most minutes on. */
  topByMinutes: PlayStat[];
  /** Artists by TRUE play count (not the distinct-songs proxy). */
  topArtists: ArtistCount[];
  hourly: number[]; // 24 buckets, 0 = midnight
  weekday: number[]; // 7 buckets, 0 = Monday
  sessions: number;
  longestSessionMin: number;
  avgSessionMin: number;
  /** Biggest listening day: day-start epoch ms with the most estimated listening
   *  time, and how many minutes that was. 0 when there's no data. */
  longestDayMs: number;
  longestDayMinutes: number;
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

/**
 * The Recap needs a real top-five to be worth opening. With fewer distinct
 * played songs than this it reads as broken — a "recap" of one song — so the
 * entry point stays hidden until there is enough, exactly like Spotify only
 * offering Wrapped once you have listened enough. Kept here so app and web agree.
 */
export const RECAP_MIN_SONGS = 5;

/** Whether there is enough listening to show the Recap (see RECAP_MIN_SONGS). */
export function recapReady(i: Insights): boolean {
  return (i.plays?.topSongs.length ?? 0) >= RECAP_MIN_SONGS;
}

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

/**
 * COMBINING LISTENING ACROSS A LISTENER'S DEVICES — the account view.
 *
 * Totals used to merge by MAX (the biggest single device's number), so time on a
 * phone and time on a laptop never added up, and the play patterns (top songs,
 * hours, streaks) came from a device-local log that was never synced at all — so
 * a second device showed only its own. This makes both COMBINE, the way Spotify
 * does, without ever double-counting on re-sync.
 *
 * WHY A BASELINE. The old `totals` were already cross-polluted: signing in pulled
 * the account's max into a device's own local total, so every synced device now
 * holds roughly the SAME inflated number — summing them would multiply it. So the
 * existing max total is frozen ONCE as a baseline (all listening up to the
 * switch), and from then on each device contributes only its OWN deltas. The
 * account is `baseline + Σ device deltas`: exact for everything new, and the one
 * historical figure we could never reconstruct cleanly stays as the honest floor
 * we already had.
 *
 * Play events were never merged, so they are clean — unioned straight across
 * devices and fed through the same `computeInsights`, giving combined top songs,
 * hours, sessions and streaks for free.
 */
export type DeviceDoc = {
  /** Playback seconds on THIS device since the baseline was frozen. */
  dSeconds?: number;
  /** Songs counted on THIS device since the baseline. */
  dSongs?: number;
  /** This device's capped play log — unioned across devices for patterns. */
  events?: PlayEvent[];
  /** Earliest listen this device saw. */
  since?: number;
  /** 'web' | 'android' | 'ios' — which client wrote this device slot. */
  platform?: string;
  /** App version (app: semver; web: short deploy SHA) — for rollout visibility. */
  version?: string;
  /**
   * The app's build number (the CI run number, monotonic). Written by the app
   * only; it is how the website tells an out-of-date install from a current
   * one — see lib/appRelease.
   */
  build?: string;
};

export type Baseline = {
  seconds: number;
  songs: number;
  days: number;
  since: number;
  /** When per-device counting began; post-baseline event days add to `days`. */
  migratedAt: number;
};

/** The account's combined totals + the unioned event log, from every device. */
export function mergeDeviceStats(
  baseline: Baseline,
  docs: DeviceDoc[],
): { stats: InsightsStats; events: PlayEvent[] } {
  let seconds = baseline.seconds;
  let songs = baseline.songs;
  let since = baseline.since || Infinity;
  const events: PlayEvent[] = [];

  for (const d of docs) {
    // A delta can only be non-negative; a clock or reset glitch never subtracts.
    seconds += Math.max(0, d.dSeconds ?? 0);
    songs += Math.max(0, d.dSongs ?? 0);
    if (d.since && d.since > 0) since = Math.min(since, d.since);
    if (Array.isArray(d.events)) events.push(...d.events);
  }

  // Active days: the pre-baseline count (each day counted once already) plus the
  // distinct days seen in events AFTER the baseline. Post-baseline event days are
  // all later than any pre-baseline day, so there is no overlap to double-count.
  const postDays = new Set<number>();
  for (const e of events) if (e.ts > baseline.migratedAt) postDays.add(dayIndex(e.ts));

  return {
    stats: {
      seconds,
      songs,
      days: baseline.days + postDays.size,
      since: since === Infinity ? 0 : since,
    },
    events,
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
  const songSeconds = new Map<string, number>(); // estimated listening secs per song
  const artistCounts = new Map<string, number>();
  const dayMs = new Map<number, number>(); // day-start epoch ms → estimated listening ms
  const hourly = new Array(24).fill(0) as number[];
  const weekday = new Array(7).fill(0) as number[];

  // A single play counts for at most 8 min (so an idle gap isn't read as
  // listening); the last play, with no "next", gets a nominal ~3.5 min.
  const PLAY_CAP_MS = 8 * 60 * 1000;
  const TYPICAL_PLAY_MS = 210 * 1000;

  for (let i = 0; i < inRange.length; i++) {
    const e = inRange[i];
    const prev = songCounts.get(e.v);
    // Recover the real credit from a "Song | Artist | Show" title, so Recap
    // shows the singer even for plays logged with the uploader channel (e.g.
    // "T-Series") before this — the full title is stored, so it fixes up too.
    const artist = (e.t ? artistFromVideoTitle(e.t, e.a) : null) ?? e.a;
    // How long this play ran: the gap to the next play, capped; last play → nominal.
    const dur =
      i + 1 < inRange.length
        ? Math.min(Math.max(inRange[i + 1].ts - e.ts, 0), PLAY_CAP_MS)
        : TYPICAL_PLAY_MS;
    const secs = (songSeconds.get(e.v) ?? 0) + Math.floor(dur / 1000);
    songSeconds.set(e.v, secs);
    songCounts.set(e.v, {
      videoId: e.v,
      title: e.t ?? prev?.title,
      artist: artist ?? prev?.artist,
      count: (prev?.count ?? 0) + 1,
      seconds: secs,
    });
    const a = (artist ?? '').trim();
    if (a) artistCounts.set(a, (artistCounts.get(a) ?? 0) + 1);
    const dt = new Date(e.ts);
    const dayStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    dayMs.set(dayStart, (dayMs.get(dayStart) ?? 0) + dur);
    hourly[dt.getHours()] += 1;
    weekday[(dt.getDay() + 6) % 7] += 1; // getDay: Sun=0 → Monday=0
  }

  const topSongs = [...songCounts.values()].sort((a, b) => b.count - a.count);
  const topByMinutes = [...songCounts.values()].sort((a, b) => b.seconds - a.seconds);
  const topArtists = [...artistCounts.entries()]
    .map(([artist, songs]) => ({ artist, songs }))
    .sort((a, b) => b.songs - a.songs);

  // The biggest listening day: the day whose plays summed to the most time.
  let longestDayMs = 0;
  let longestDayLen = 0;
  for (const [day, ms] of dayMs) {
    if (ms > longestDayLen) {
      longestDayLen = ms;
      longestDayMs = day;
    }
  }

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
    topByMinutes: topByMinutes.slice(0, 20),
    topArtists: topArtists.slice(0, 20),
    hourly,
    weekday,
    sessions,
    longestSessionMin: Math.floor(longest / 60000),
    avgSessionMin: Math.floor(avg / 60000),
    longestDayMs,
    longestDayMinutes: Math.floor(longestDayLen / 60000),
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

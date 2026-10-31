/**
 * Your listening, counted on your own device.
 *
 * NOT "how many people are using this". There is no database here and nothing
 * is stored about anyone, so a global figure would have to be invented — and a
 * made-up number on a page that promises not to track you is worse than no
 * number at all. These are yours, they never leave this browser, and clearing
 * the site data clears them.
 *
 * Deliberately cheap: one small object, written at most once every few seconds,
 * never per tick.
 */

const KEY = 'mehfil.stats.v1';

export type Stats = {
  /** Songs that played for long enough to count as listened to. */
  songs: number;
  /** Seconds of actual playback. */
  seconds: number;
  /** Distinct days this browser played something. */
  days: number;
  /** The last day counted, as YYYY-MM-DD, so `days` counts each day once. */
  lastDay: string;
  /**
   * The last video counted. Kept in storage rather than in memory because a
   * reload starts the page over: without it, refreshing during a song counted
   * that song again, and again.
   */
  lastSong: string;
  since: number;
};

const EMPTY: Stats = { songs: 0, seconds: 0, days: 0, lastDay: '', lastSong: '', since: 0 };

export function readStats(): Stats {
  // No `typeof localStorage` pre-check: on a browser set to block site data,
  // READING the property is itself what throws, so the try has to be the guard.
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<Stats>;
    return {
      songs: Number(parsed.songs) || 0,
      seconds: Number(parsed.seconds) || 0,
      days: Number(parsed.days) || 0,
      lastDay: typeof parsed.lastDay === 'string' ? parsed.lastDay : '',
      lastSong: typeof parsed.lastSong === 'string' ? parsed.lastSong : '',
      since: Number(parsed.since) || 0,
    };
  } catch {
    // Corrupt or unreadable is the same as none — never let a counter break a
    // page whose actual job is playing music.
    return EMPTY;
  }
}

function write(stats: Stats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats));
  } catch {
    /* private mode, or a full quota. Counting is the least important thing here. */
  }
}

const today = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Adds listening time, and rolls the day counter over at local midnight. */
export function addSeconds(seconds: number, now = new Date()): Stats {
  if (!(seconds > 0)) return readStats();
  const stats = readStats();
  const day = today(now);

  const next: Stats = {
    ...stats,
    seconds: stats.seconds + seconds,
    since: stats.since || now.getTime(),
    days: day === stats.lastDay ? stats.days : stats.days + 1,
    lastDay: day,
  };
  write(next);
  return next;
}

/**
 * One more song, once it has played long enough to count.
 *
 * Ignores a repeat of the song already counted, so a reload — or the queue
 * being reopened at the same track — does not count it twice.
 */
export function addSong(id: string): Stats {
  const stats = readStats();
  if (!id || id === stats.lastSong) return stats;
  const next = { ...stats, songs: stats.songs + 1, lastSong: id };
  write(next);
  return next;
}

/** Compact: "4 hr 51 min", "12 min", "under a minute" — never "0h 0m". The long
 *  form ("4 hours, 51 minutes") ran too wide wherever a total is shown. */
export function humanTime(seconds: number): string {
  if (seconds < 60) return 'under a minute';
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

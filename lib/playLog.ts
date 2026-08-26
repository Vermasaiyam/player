import type { PlayEvent } from '@/lib/insights';

/**
 * A local, on-device play log — the web twin of the app's PlayLog. One event
 * per distinct song as it counts as listened to, kept in localStorage and NEVER
 * sent anywhere: it exists only to power Insights in this browser, so there is
 * no per-play network write. Bounded to 90 days / 4000 events.
 */

const KEY = 'mehfil.playlog.v1';
const MAX = 4000;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const DEDUPE_MS = 30 * 1000;

export function readPlayLog(): PlayEvent[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as PlayEvent[]) : [];
  } catch {
    return [];
  }
}

/** Record that `v` started playing now. `now` is injectable for tests. */
export function recordPlay(v: string, t?: string, a?: string, now = Date.now()): void {
  if (!v || typeof localStorage === 'undefined') return;
  try {
    const events = readPlayLog();
    const last = events[events.length - 1];
    if (last && last.v === v && now - last.ts < DEDUPE_MS) return; // not a new play
    events.push({ ts: now, v, ...(t ? { t } : {}), ...(a ? { a } : {}) });
    let trimmed = events.filter((e) => now - e.ts <= MAX_AGE_MS);
    if (trimmed.length > MAX) trimmed = trimmed.slice(trimmed.length - MAX);
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    /* storage full or disabled — Insights simply misses this play */
  }
}

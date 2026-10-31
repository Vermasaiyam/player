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
  // No `typeof localStorage` pre-check: on a browser set to block site data,
  // READING the property is itself what throws, so the try has to be the guard.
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
  if (!v) return;
  // No `typeof localStorage` pre-check: on a browser set to block site data,
  // READING the property is itself what throws, so the try has to be the guard.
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

/**
 * How much of `v` was actually heard, written onto the play it belongs to.
 * Called when the song stops being the current one, so an event that started
 * as "this began playing" ends up saying whether it was listened to or walked
 * out on. Only the newest matching play inside the last six hours is touched —
 * a replay tomorrow is its own event. The twin of the app's PlayLog.noteHeard.
 */
export function noteHeard(
  v: string,
  heardMs: number,
  lengthMs: number,
  now = Date.now(),
): void {
  if (!v || heardMs <= 0) return;
  // No `typeof localStorage` pre-check: on a browser set to block site data,
  // READING the property is itself what throws, so the try has to be the guard.
  try {
    const events = readPlayLog();
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.v !== v) continue;
      if (now - e.ts > 6 * 60 * 60 * 1000) return; // too old to be this play
      // Keep the furthest point reached: a song left and resumed must not be
      // demoted to the shorter of the two listens.
      const best = Math.max(e.ms ?? 0, heardMs);
      const len = lengthMs > 0 ? lengthMs : e.d;
      events[i] = { ...e, ms: best, ...(len ? { d: len } : {}) };
      localStorage.setItem(KEY, JSON.stringify(events));
      return;
    }
  } catch {
    /* storage full or disabled — this play keeps its unknown listen */
  }
}

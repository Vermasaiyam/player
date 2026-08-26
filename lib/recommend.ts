import type { PlayEvent } from '@/lib/insights';

/**
 * "On Repeat" — a playlist of the songs you play the most, leaning toward the
 * last day or two, built entirely from your own play log.
 *
 * NOT new-song discovery: that needs data this app does not have (no server-side
 * recommendation model, nothing tracking you). This is the honest, Spotify
 * "On Repeat" kind — your heavy rotation, refreshed as you listen — computed
 * on the device from the play events already kept for Insights, so it costs no
 * extra storage, no writes and no network. Kept import-light (only the PlayEvent
 * type, from an import-free module) so it unit-tests under plain `node --test`.
 */

/** The per-song fields the ranking reads — a structural subset of the store's
 * SongEntry, so this stays testable without importing the store. */
export type RecSong = { t?: string; a?: string; u?: string; l?: number };
export type RecTrack = { id: string; title?: string; artist?: string; art?: string };

const DAY = 86_400_000;

function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function recommendTracks(
  events: PlayEvent[],
  songs: Record<string, RecSong>,
  now: number,
  limit = 40,
): RecTrack[] {
  if (!events.length) return [];
  const todayStart = startOfDay(now);

  type Agg = { count: number; today: number; last: number; t?: string; a?: string };
  const byId = new Map<string, Agg>();
  for (const e of events) {
    if (!e.v || !(e.ts > 0)) continue;
    const cur = byId.get(e.v) ?? { count: 0, today: 0, last: 0, t: e.t, a: e.a };
    cur.count += 1;
    if (e.ts >= todayStart) cur.today += 1;
    if (e.ts > cur.last) cur.last = e.ts;
    cur.t ??= e.t;
    cur.a ??= e.a;
    byId.set(e.v, cur);
  }

  const scored = [...byId.entries()]
    // "Listened to a lot" — at least a couple of plays overall, or a couple
    // today, so a one-off never lands in the mix.
    .filter(([, a]) => a.count >= 2 || a.today >= 2)
    .map(([id, a]) => {
      const liked = (songs[id]?.l ?? 0) > 0 ? 1 : 0;
      const staleDays = Math.max(0, (now - a.last) / DAY);
      const score =
        a.count + // heavy rotation, the main signal
        a.today * 2 + // today's rotation, weighted so the mix reflects the day
        liked * 3 - // a small nudge for songs you liked
        staleDays * 0.15; // gently fade songs you have not touched in a while
      return { id, score, t: a.t, a: a.a };
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);

  return scored.map((s) => ({
    id: s.id,
    title: songs[s.id]?.t ?? s.t,
    artist: songs[s.id]?.a ?? s.a,
    art: songs[s.id]?.u,
  }));
}

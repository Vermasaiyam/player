'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { humanTime, readStats, type Stats as Numbers } from '@/lib/stats';
import { fetchCombinedInsights } from '@/lib/sync';
import type { InsightsStats } from '@/lib/insights';

/**
 * Your listening, in four numbers.
 *
 * These are YOURS, not the site's. There is no database here, so "12,438
 * people listening" would have to be invented, and an invented number on a
 * page that promises not to track you is worse than none. Everything below is
 * read from this browser and has never left it.
 *
 * Hidden until there is something to show: a row of zeroes on a first visit is
 * an empty dashboard, not a welcome.
 */
/** `narrow`: two columns whatever the window width — for the desktop app's
 *  300px library column, where four cards squeezed the words to letters. */
export default function Stats({ narrow = false }: { narrow?: boolean } = {}) {
  const library = usePlayer((s) => s.library);
  const user = usePlayer((s) => s.user);
  const set = usePlayer((s) => s.set);
  const [numbers, setNumbers] = useState<Numbers | null>(null);

  useEffect(() => {
    // Re-read rather than subscribe: the counters are written at most once
    // every fifteen seconds, and this is a page nobody stares at.
    const read = () => setNumbers(readStats());
    read();
    const id = window.setInterval(read, 20_000);
    return () => window.clearInterval(id);
  }, []);

  // Signed in: the ACCOUNT total, every device's listening combined. Fetched
  // once (not polled — a cross-device total does not need per-minute freshness,
  // and this keeps reads negligible); falls back to this device's own figures.
  const [combined, setCombined] = useState<InsightsStats | null>(null);
  useEffect(() => {
    if (!user) {
      setCombined(null);
      return;
    }
    let live = true;
    void fetchCombinedInsights().then((c) => {
      if (live && c) setCombined(c.stats);
    });
    return () => {
      live = false;
    };
  }, [user]);

  const songs = combined?.songs ?? numbers?.songs ?? 0;
  const seconds = combined?.seconds ?? numbers?.seconds ?? 0;
  const days = combined?.days ?? numbers?.days ?? 0;

  if (!numbers || (!songs && !seconds && !library.length)) return null;

  const cells: [string, string][] = [
    ['Songs', String(songs)],
    ['Listening', humanTime(seconds)],
    ['Playlists', String(library.length)],
    ['Days', String(Math.max(days, 1))],
  ];

  return (
    <section className="animate-fade-up mt-8" aria-label="Your listening">
      <dl className={`grid grid-cols-2 gap-2 ${narrow ? '' : 'sm:grid-cols-4'}`}>
        {cells.map(([label, value]) => (
          <div key={label} className="glass min-w-0 rounded-2xl px-2.5 py-3 text-center">
            {/*
              These labels are single words with letter-spacing on them, so
              there is nowhere for them to wrap: at a large text size
              "PLAYLISTS" simply ran out over both edges of its card. Tighter
              spacing buys most of it back and `truncate` is the floor under the
              rest — a clipped word inside the card, never a word across it.
            */}
            <dt className="truncate text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-cream-600">
              {label}
            </dt>
            <dd className="mt-1 break-words font-display text-[1.0625rem] leading-tight text-cream-100">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <button
        onClick={() => set({ insightsOpen: true })}
        className="glass mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-[0.8125rem] font-semibold text-cream-50 transition hover:brightness-110"
      >
        See your Insights
        <span aria-hidden>→</span>
      </button>
      <p className="mt-2 px-1 text-[0.6875rem] leading-relaxed text-cream-600">
        {combined
          ? 'Counted across your devices, from your listening.'
          : 'Counted on this device only. Nothing here has been sent anywhere.'}
      </p>
    </section>
  );
}

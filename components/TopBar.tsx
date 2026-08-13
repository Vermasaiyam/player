'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { Library, List } from '@/components/icons';

export default function TopBar() {
  // Atomic selectors on purpose: zustand v5 compares snapshots with Object.is,
  // so a selector returning a fresh object re-renders on every store change.
  const queueOpen = usePlayer((s) => s.queueOpen);
  const libraryOpen = usePlayer((s) => s.libraryOpen);
  const trackCount = usePlayer((s) => s.tracks.length);
  const set = usePlayer((s) => s.set);

  return (
    <header className="relative z-20 flex items-start justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-7">
      <Clock />

      <nav className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          className="pill"
          aria-expanded={libraryOpen}
          onClick={() => set({ libraryOpen: !libraryOpen, queueOpen: false })}
        >
          <Library className="text-[15px] text-gold-400" />
          <span className="hidden sm:inline">Library</span>
        </button>

        <button
          type="button"
          className="pill"
          aria-expanded={queueOpen}
          onClick={() => set({ queueOpen: !queueOpen, libraryOpen: false })}
        >
          <List className="text-[15px] text-gold-400" />
          <span className="hidden sm:inline">Queue</span>
          {trackCount > 0 && (
            <span className="rounded-full bg-white/10 px-1.5 py-px text-[11px] tabular-nums text-cream-200">
              {trackCount}
            </span>
          )}
        </button>
      </nav>
    </header>
  );
}

/**
 * Local wall clock, like an old radio station ident. Rendered only after mount
 * so the server HTML and the first client paint agree.
 *
 * A plain interval is not enough: browsers throttle timers in background tabs
 * (and stop them entirely while the machine sleeps), so a tab left open for
 * hours comes back showing a stale time. Instead each tick is scheduled to land
 * on the next minute boundary, and returning to the tab re-reads the clock
 * immediately — no refresh needed.
 */
function Clock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let timer = 0;

    const tick = () => {
      setNow(new Date());
      // +40ms of slack so we land just after the boundary, never just before.
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 40);
    };
    tick();

    const resync = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      tick();
    };

    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    window.addEventListener('pageshow', resync); // back/forward cache restore

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
      window.removeEventListener('pageshow', resync);
    };
  }, []);

  const zone =
    now &&
    new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')?.value;

  return (
    <div className="min-w-0 leading-none">
      <p className="font-display text-[34px] tracking-tight text-cream-50 sm:text-[42px]">
        {now
          ? now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).toLowerCase()
          : ' '}
      </p>
      <p className="mt-2 truncate text-[10px] font-medium uppercase tracking-[0.22em] text-cream-400">
        {now
          ? `${now.toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}${zone ? ` · ${zone}` : ''}`
          : ' '}
      </p>
    </div>
  );
}

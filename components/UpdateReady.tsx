'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';

/**
 * A quiet card for when the tab has been open longer than the site has stood
 * still.
 *
 * Someone can leave Mehfil open for days — that is rather the point of a music
 * player — and go on using a version that has since been replaced. The service
 * worker already installs the newer one in the background, but it only takes
 * over on the next load, so until then the window keeps running the old code.
 *
 * WHY A CARD AND NOT THE TOAST IT REPLACES: a toast shows for a few seconds and
 * is gone. The whole situation here is that nobody is watching — the tab has
 * been sitting in the background for hours. Something that waits is the only
 * kind of message that can reach them, so this stays until it is used or
 * dismissed.
 *
 * WHAT IT DOES NOT DO: reload by itself. Reloading stops the music, and taking
 * a song away from someone mid-listen to deliver a change they did not ask for
 * is the rudest thing a page can do. It offers, and says what it costs.
 */
export const UPDATE_READY_EVENT = 'mehfil:update-ready';

export default function UpdateReady() {
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // Whether a refresh would interrupt something, which changes what we promise.
  const playing = usePlayer((s) => s.playing);
  /**
   * Whether the MiniPlayer is down there to be avoided — which is about having
   * a QUEUE, not about playing. Keyed on `playing` this sat on top of the bar
   * whenever someone paused, which is exactly when they are most likely to be
   * reading something.
   */
  const hasQueue = usePlayer((s) => s.tracks.length > 0);

  useEffect(() => {
    const onReady = () => setReady(true);
    window.addEventListener(UPDATE_READY_EVENT, onReady);
    return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
  }, []);

  if (!ready || dismissed) return null;

  return (
    <div
      /**
       * z-30, ABOVE the page and BELOW the sheets — the same layer AppCta
       * settled on for the same reason. At the sheets' z-40 this would float
       * over an open `aria-modal`, and nothing about a newer build is worth
       * interrupting what someone is in the middle of.
       *
       * Lifted clear of the MiniPlayer (also z-40) while a queue is playing,
       * so the two never sit on top of each other.
       */
      className={`pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3 ${
        hasQueue
          ? 'bottom-[5.25rem] sm:bottom-[6rem]'
          : 'bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
      }`}
      role="status"
    >
      {/* `bg-ink-900/95` on top of the glass, the same treatment the MiniPlayer
          uses: this lands over the artist rows, and at the glass alone the
          artwork read straight through the words. */}
      <div className="glass-strong pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink-900/95 py-3 pl-4 pr-2 shadow-lift backdrop-blur-xl">
        {/* A small gold mark, the same accent the player uses for "this is live". */}
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold-400/15 text-gold-400">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
            <path
              d="M12 4v4m0 8v4m8-8h-4M8 12H4m11.5-5.5-2.8 2.8m-5.4 5.4-2.8 2.8m11-0-2.8-2.8M8.3 8.3 5.5 5.5"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[0.8125rem] font-medium leading-snug text-cream-50">
            A newer Mehfil is ready
          </p>
          <p className="mt-0.5 text-[0.75rem] leading-snug text-cream-300">
            {playing
              ? 'Refresh when this song ends — the music stops, your library stays.'
              : 'Refresh whenever suits — your library stays as it is.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="shrink-0 rounded-full bg-cream-50 px-3.5 py-1.5 text-[0.75rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.97]"
        >
          Refresh
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Not now"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-cream-400 transition hover:text-cream-100"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}

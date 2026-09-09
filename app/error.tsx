'use client';

import { useEffect } from 'react';
import { usePlayer } from '@/store/player';
import { reportError } from '@/lib/errors';

/**
 * The whole-site safety net. A client-side exception anywhere under the page
 * used to leave Next's bare "Application error" on a black screen, with no way
 * back but a manual reload — which reads as the app breaking, not recovering.
 *
 * This catches it and offers a real way out. It also clears the transient view
 * state most likely to have caused the throw (theater / fullscreen), so "Try
 * again" re-renders cleanly instead of straight back into the same crash.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    try {
      if (typeof document !== 'undefined' && document.exitFullscreen && document.fullscreenElement) {
        void document.exitFullscreen();
      }
      usePlayer.setState({ videoMode: false, queueOpen: false, libraryOpen: false });
    } catch {
      /* the store or the DOM is the thing that broke — the reload below still works */
    }
    // eslint-disable-next-line no-console
    console.error(error);
    reportError('boundary', error); // so the admin sees it, not just this console
  }, [error]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-ink-900 px-6 text-center">
      <div className="max-w-sm">
        <h1 className="font-display text-2xl text-cream-50">Something slipped</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-cream-400">
          A part of the page ran into an error. Try again to put it back together, or
          reload if it does not settle.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full bg-gold-400 px-6 py-2.5 text-[0.875rem] font-semibold text-ink-900 transition hover:brightness-105 active:scale-[0.98]"
        >
          Try again
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-full px-6 py-2.5 text-[0.875rem] font-semibold text-cream-200 ring-1 ring-white/15 transition hover:bg-white/[0.06]"
        >
          Reload
        </button>
      </div>
    </main>
  );
}

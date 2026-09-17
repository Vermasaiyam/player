'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { readStats } from '@/lib/stats';
import { claimReviewAsk } from '@/lib/reviewPrompt';
import { firebaseEnabled } from '@/lib/firebase';
import { labelled } from '@/lib/labelled';

/**
 * "Enjoying Mehfil?" — asked once something has actually played.
 *
 * The form is at the foot of the page and nobody scrolls that far, so the
 * people who would say something never see where to. This is the doorway: one
 * line, near the song, that takes them to it. When to ask (and when to stop) is
 * lib/reviewPrompt, shared with the app.
 *
 * It renders nothing at all until the rule says yes, and asking is CLAIMED at
 * that moment — so it cannot come back on the next render, the next song or the
 * next visit this week.
 */
export default function ReviewPrompt() {
  const [show, setShow] = useState(false);
  const index = usePlayer((s) => s.index);
  const tracks = usePlayer((s) => s.tracks.length);

  useEffect(() => {
    // Nowhere to send it without Firebase, so nothing to ask for.
    if (!firebaseEnabled) return;
    // Re-checked as the queue moves on, because a song is only counted once it
    // has played for half a minute — the ask lands on the song AFTER the first
    // one, not over it.
    if (claimReviewAsk(readStats().songs)) setShow(true);
  }, [index, tracks]);

  if (!show) return null;

  return (
    // A pill the width of what it says, centred under the song — not a bar
    // across the whole window. On a desktop window that stretched to a metre of
    // empty glass with the question at one end and the buttons at the other.
    <div className="relative z-10 flex justify-center px-5 pt-3">
      <div className="glass flex max-w-full items-center gap-3 rounded-full py-2 pl-4 pr-2">
        <p className="text-[0.78125rem] text-cream-200">Enjoying Mehfil?</p>
        <button
          type="button"
          onClick={() => setShow(false)}
          className="shrink-0 text-[0.71875rem] text-cream-600 transition hover:text-cream-300"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={() => {
            setShow(false);
            document.getElementById('feedback')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            // After the scroll, so the browser does not jump to it instead.
            window.setTimeout(() => document.getElementById('feedback-message')?.focus(), 600);
          }}
          {...labelled('Write what you think of Mehfil')}
          className="pill shrink-0 !py-1.5 !text-[0.71875rem] text-gold-400"
        >
          ★ Rate it
        </button>
      </div>
    </div>
  );
}

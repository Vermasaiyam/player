'use client';

import { useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { SAFE_MODE } from '@/lib/safeMode';

/**
 * A transparent layer over the theater video. It exists for two reasons:
 *
 * 1. It keeps the pointer OFF the YouTube embed. YouTube paints its own play
 *    button and video-title wordmark over the frame the instant a pointer
 *    touches it, and that chrome is not ours to style — the only way to stop it
 *    is to take every tap before it reaches the iframe (which is why the picture
 *    itself is `pointer-events-none`).
 *
 * 2. Double-tap to seek, YouTube-style: a double-tap on the left half rewinds,
 *    on the right fast-forwards, by [step] seconds, clamped to the track. A
 *    single tap calls [onTap] (toggle play, or hide the chrome in fullscreen).
 */
export function VideoTapLayer({ onTap, step = 10 }: { onTap?: () => void; step?: number }) {
  // WHY A FULL COVER WHEN PAUSED, not just a small mask.
  //
  // YouTube's embed cannot be told to hide its own chrome. When the video is
  // paused OR still loading it throws up the whole set at once — the title and
  // channel along the top, a big play button dead centre, the YouTube wordmark
  // bottom-right — and on a PHONE all of it is larger, so clipping the edges
  // (globals.css) never reaches it. The one thing that reliably hides every
  // piece on every screen is to paint over the whole frame while it is not
  // playing, with our own clean play button. Once it plays, YouTube hides its
  // own chrome and the cover lifts. Pointer-transparent, so a tap still falls
  // through to the halves below (which resume playback).
  const playing = usePlayer((s) => s.playing);
  return (
    <div className="absolute inset-0 z-[5] flex">
      <Half dir={-1} step={step} onTap={onTap} />
      <Half dir={1} step={step} onTap={onTap} />
      {!playing && !SAFE_MODE && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-white/10 text-cream-50 ring-1 ring-white/15">
            <svg viewBox="0 0 24 24" className="h-7 w-7 translate-x-[1px]" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
      )}
    </div>
  );
}

function Half({ dir, step, onTap }: { dir: -1 | 1; step: number; onTap?: () => void }) {
  const seek = usePlayer((s) => s.seek);
  const [flash, setFlash] = useState(false);
  const clicks = useRef(0);
  const single = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);

  const seekBy = () => {
    const { position, duration } = usePlayer.getState();
    const target = Math.min(Math.max(0, position + dir * step), duration || position + dir * step);
    seek(target);
    setFlash(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setFlash(false), 550);
  };

  // Distinguish a single tap (toggle) from a double tap (seek) with a short
  // window — the browser has no native "single-tap-only" event.
  const onClick = () => {
    clicks.current += 1;
    if (clicks.current === 1) {
      single.current = setTimeout(() => {
        clicks.current = 0;
        onTap?.();
      }, 250);
    } else {
      if (single.current) clearTimeout(single.current);
      clicks.current = 0;
      seekBy();
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === -1 ? `Rewind ${step} seconds` : `Fast-forward ${step} seconds`}
      className="relative flex-1 cursor-default select-none"
    >
      <span
        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/25 text-cream-50 transition-opacity duration-200 ${
          dir === -1 ? 'rounded-r-full' : 'rounded-l-full'
        } ${flash ? 'opacity-100' : 'opacity-0'}`}
      >
        <span className="text-2xl leading-none">{dir === -1 ? '«' : '»'}</span>
        <span className="text-xs">{dir === -1 ? '−' : '+'}{step}s</span>
      </span>
    </button>
  );
}

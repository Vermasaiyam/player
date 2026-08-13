'use client';

import { usePlayer } from '@/store/player';
import PlaylistInput from '@/components/PlaylistInput';

/** Shown until a list is loaded: wordmark, one input, nothing else. */
export default function Hero() {
  const error = usePlayer((s) => s.error);

  return (
    <div className="mx-auto w-full max-w-xl animate-fade-up px-6 text-center">
      <p className="text-[10px] font-medium uppercase tracking-[0.42em] text-gold-400/80">
        A listening room
      </p>

      <h1
        className="mt-6 text-[64px] leading-[0.92] text-cream-50 sm:text-[86px]"
        style={{ fontFamily: 'var(--font-devanagari), var(--font-display), serif' }}
      >
        महफ़िल
      </h1>
      <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.48em] text-cream-400">
        Mehfil
      </p>

      <p className="mx-auto mt-8 max-w-md text-balance text-[15px] leading-relaxed text-cream-200/80">
        Bring your own playlist. It plays start to finish — no feed, no thumbnails begging
        to be clicked, no next-video roulette.
      </p>

      <div className="mt-9">
        <PlaylistInput autoFocus />
      </div>

      <p className="mt-4 text-[12px] leading-relaxed text-cream-600">
        YouTube, YouTube Music or Spotify. Playlists, albums, or a single track.
      </p>

      {error && (
        <p role="alert" className="mt-5 text-[12.5px] leading-relaxed text-red-300/90">
          {error}
        </p>
      )}
    </div>
  );
}

'use client';

import { usePlayer } from '@/store/player';
import Greeting from '@/components/Greeting';
import PlaylistInput from '@/components/PlaylistInput';
import Quote from '@/components/Quote';
import ShareButton from '@/components/ShareButton';
import Stats from '@/components/Stats';

/** Shown until a list is loaded: wordmark, one input, nothing else. */
export default function Hero() {
  const error = usePlayer((s) => s.error);

  return (
    <div className="mx-auto w-full max-w-xl animate-fade-up px-6 text-center">
      <p className="text-[0.625rem] font-medium uppercase tracking-[0.42em] text-gold-400/80">
        A listening room
      </p>

      {/*
        The wordmark is the whole visual heading, but on its own it gives a
        crawler (and a screen reader set to English) nothing but four Devanagari
        glyphs. The sr-only half names the page in words people search for.
        Both live inside the single h1 so the document keeps exactly one.
      */}
      <h1 className="mt-6 text-[4rem] leading-[0.92] text-cream-50 sm:text-[5.375rem]">
        <span
          aria-hidden
          style={{ fontFamily: 'var(--font-devanagari), var(--font-display), serif' }}
        >
          महफ़िल
        </span>
        <span className="sr-only">
          Mehfil — play any YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer playlist without distractions
        </span>
      </h1>
      <p className="mt-3 text-[0.6875rem] font-medium uppercase tracking-[0.48em] text-cream-400">
        Mehfil
      </p>

      <div className="mt-8">
        <Greeting />
      </div>

      {/* Mid-screen, above the fold, where it is actually read — it used to sit
          under the numbers at the very bottom, which almost nobody scrolls to
          before pasting a link. */}
      <Quote />

      <p className="mx-auto mt-6 max-w-md text-balance text-[0.9375rem] leading-relaxed text-cream-200/80">
        Bring your own playlist. It plays start to finish — no feed, no thumbnails begging
        to be clicked, no next-video roulette.
      </p>

      <div className="mt-9">
        <PlaylistInput autoFocus />
      </div>

      <p className="mt-4 text-[0.75rem] leading-relaxed text-cream-600">
        YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer. Playlists, albums, or a single track.
      </p>

      <div className="mt-4 flex justify-center">
        <ShareButton
          kind="app"
          label="Share Mehfil"
          className="pill inline-flex items-center !px-3.5 !py-1.5 !text-[0.71875rem] text-cream-300"
        />
      </div>

      {error && (
        <p role="alert" className="mt-5 text-[0.78125rem] leading-relaxed text-red-300/90">
          {error}
        </p>
      )}

      <Stats />
    </div>
  );
}

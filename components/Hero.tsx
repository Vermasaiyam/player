'use client';

import { usePlayer } from '@/store/player';
import Greeting from '@/components/Greeting';
import HomeShelves from '@/components/HomeShelves';
import NowPlayingShelf from '@/components/NowPlayingShelf';
import SongSearch from '@/components/SongSearch';
import Quote from '@/components/Quote';
import Stats from '@/components/Stats';
import TasteShelf from '@/components/TasteShelf';
import DailyMixes from '@/components/DailyMixes';
import RecommendedPlaylists from '@/components/RecommendedPlaylists';
import ArtistRow from '@/components/ArtistRow';
import ShareButton from '@/components/ShareButton';

/** Shown until a list is loaded: wordmark, one input, nothing else. */
export default function Hero() {
  const error = usePlayer((s) => s.error);
  // Opened over a playing song, this is a browse — grabbing the caret would
  // throw a phone keyboard over the shelves the moment you arrived.
  const homeOpen = usePlayer((s) => s.homeOpen);
  // Nor while a song is playing: on a wide screen these shelves sit beside the
  // playing song, and a focused box turns Space into a typed space instead of
  // pause. A phone never shows the two together, so nothing changes there.
  const hasTracks = usePlayer((s) => s.tracks.length > 0);

  return (
    <div className="mx-auto w-full max-w-xl animate-fade-up px-6 text-center desk:max-w-3xl">
      {/*
        NOTE: there is no "A listening room" eyebrow above the wordmark any
        more. Between it, the wordmark, the Latin "Mehfil", a greeting, a quote
        and a tagline, six separate blocks of text stood between arriving and
        the one box you came to use — and every one of them said some version of
        "this is a nice place to listen". The page says it once now.
      */}

      {/*
        The wordmark is the whole visual heading, but on its own it gives a
        crawler (and a screen reader set to English) nothing but four Devanagari
        glyphs. The sr-only half names the page in words people search for.
        Both live inside the single h1 so the document keeps exactly one.
      */}
      <h1 className="text-[3.25rem] leading-[0.92] text-cream-50 sm:text-[5rem]">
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

      {/* Mid-screen, above the fold, where it is actually read. THE ONLY ONE:
          a second copy used to sit below the box as well, and since each picks
          its own random line the page showed two quotes at once — an English
          one above and a Hindi one below, looking like a bug rather than a
          choice. One line, English or Hindi at random. */}
      <Quote />

      {/* The one search bar — mirrors the app: type a song or artist to search
          your library AND the catalogue (with artist chips), or paste a link to
          open it. The old paste-only input's job (links) is covered by the
          "Open this link" card inside this search. */}
      <div className="mt-7 text-left" data-tour="paste">
        <SongSearch autoFocus={!homeOpen && !hasTracks} />
      </div>

      {/* The tagline and the list of services used to be two paragraphs, one
          above the box and one below. Together they are a single sentence: what
          it does, and what it takes. Sharing moved to the footer — offering to
          share an empty room, before a note has played, was asking too early. */}
      <p className="mx-auto mt-3.5 max-w-sm text-balance text-[0.75rem] leading-relaxed text-cream-600">
        Any playlist, album or track — YouTube, Spotify, Apple Music, JioSaavn, Gaana or
        Deezer. It plays start to finish, with nothing asking to be clicked.
      </p>

      {error && (
        <p role="alert" className="mt-5 text-[0.78125rem] leading-relaxed text-red-300/90">
          {error}
        </p>
      )}

      <Stats />

      {/* Your playlists / liked / recently played — hidden until there is
          something to show, so a first visit still sees the clean landing. */}
      {/* Above the shelves: what is running, already open. Renders nothing
          when the queue is empty, which is every visit that is not a browse. */}
      <NowPlayingShelf />

      {/* Personalized "Made for you" (from onboarding taste) or "Popular right
          now" (skipped / no taste). Above HomeShelves and outside its
          empty-guard so a brand-new home is never blank. */}
      {/* Circular artist avatars — Spotify-style — from your habits, then taste,
          then a fallback; tap one to open that artist's songs. */}
      <ArtistRow />

      <TasteShelf />

      <DailyMixes />

      {/* On the home these stack — a grid that scrolls with the page — where the
          library and search sheets keep the sideways row. */}
      <RecommendedPlaylists vertical />

      <HomeShelves />

      {/* Share Mehfil, at the very end of the home — an easy one-tap invite. */}
      <div className="mt-8 flex justify-center">
        <ShareButton
          kind="app"
          label="Share Mehfil"
          className="pill flex items-center gap-1.5 !py-2 text-cream-100"
        />
      </div>
    </div>
  );
}

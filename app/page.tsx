'use client';

import { useEffect } from 'react';
import { usePlayer } from '@/store/player';
import Backdrop from '@/components/Backdrop';
import PlayerHost from '@/components/PlayerHost';
import TopBar from '@/components/TopBar';
import Hero from '@/components/Hero';
import NowPlaying from '@/components/NowPlaying';
import NowPlayingShelf from '@/components/NowPlayingShelf';
import Toasts from '@/components/Toasts';
import MiniPlayer from '@/components/MiniPlayer';
import NetworkNote from '@/components/NetworkNote';
import Crossfade from '@/components/Crossfade';
import About from '@/components/About';
import Announcer from '@/components/Announcer';
import Faq from '@/components/Faq';
import FaqSchema from '@/components/FaqSchema';
import Feedback from '@/components/Feedback';
import Footer from '@/components/Footer';
import AppDownload from '@/components/AppDownload';
import AppCta from '@/components/AppCta';

/**
 * The sixteen panels below arrive as their own chunks rather than inside this
 * page's — see components/panels.ts. They are closed dialogs on arrival, so
 * none of them render anything until something is pressed, and warmPanels()
 * fetches them during idle so opening one still costs nothing.
 */
import {
  AddToPlaylist,
  ArtistDetail,
  ArtistsSheet,
  AuthSheet,
  DebugLog,
  Insights,
  JamSheet,
  LibrarySheet,
  Lyrics,
  MergeChoice,
  Onboarding,
  PlaylistDetail,
  Queue,
  Recap,
  ShareSheet,
  Tour,
  warmPanels,
} from '@/components/panels';

export default function Page() {
  const hasTracks = usePlayer((s) => s.tracks.length > 0);
  const videoMode = usePlayer((s) => s.videoMode);
  const homeOpen = usePlayer((s) => s.homeOpen);
  /**
   * Home closes itself when a DIFFERENT queue starts, so picking a playlist
   * from the shelves lands on it playing rather than leaving you looking at
   * the shelves. Pressing the one already playing does not change this key, so
   * play/pause from home stays on home — which is the point of being there.
   *
   * Done here, in one place, rather than at each of the half-dozen entry
   * points that can start a queue.
   */
  const queueKey = usePlayer((s) => s.sourceUrl ?? s.listId ?? '');
  useEffect(() => {
    usePlayer.setState({ homeOpen: false });
  }, [queueKey]);

  /**
   * Fetch the panel chunks once the browser has a spare frame, so that the
   * first press of Queue or Library opens instantly instead of starting a
   * download. Runs once; see components/panels.ts for why idle and not a timer.
   */
  useEffect(warmPanels, []);

  return (
    <main className="relative flex min-h-[100dvh] flex-col">
      {/*
        The first thing a keyboard reaches, and invisible until it does. Without
        it, getting to the player means tabbing through the clock, the tour, the
        account button, the library and the queue every single time.
      */}
      <a
        href="#player"
        // Parked above the viewport rather than `sr-only`: `not-sr-only` has to
        // beat `sr-only` in the cascade to reveal it, and a transform simply
        // slides it in — visible the instant it has focus, gone otherwise, and
        // present in the accessibility tree throughout, which is the point.
        className="absolute left-4 top-4 z-[100] -translate-y-24 rounded-full bg-cream-50 px-4 py-2 text-[0.8125rem] font-semibold text-ink-900 transition-transform focus:translate-y-0"
      >
        Skip to the player
      </a>
      <Backdrop />
      <Announcer />
      <TopBar />
      {/* After the header, so theater mode reads top to bottom: page header,
          video, then the rest of the page. In listening mode this sits parked
          off-screen, where its position in the order does not matter. */}
      <PlayerHost />

      {/* First screen: exactly one viewport tall, so the player is always
          centred and the section below is a deliberate scroll away.

          Skipped entirely in theater mode. The theater panel above already
          carries the title, the seek bar, the transport and the volume, so
          rendering this too showed every control twice — plus an empty artwork
          frame, since the picture had moved into the video. */}
      {!videoMode && (
        <div
          id="player"
          // Focusable only as a skip-link target: a screen reader lands here and
          // reads on from the song, rather than starting again at the top.
          tabIndex={-1}
          className="relative z-10 flex min-h-[calc(100dvh-140px)] flex-1 items-center justify-center py-8 outline-none sm:py-12"
        >
          {hasTracks && !homeOpen ? <NowPlaying /> : <Hero />}
        </div>
      )}

      {/*
        THE LIST YOU JUST PASTED, under the song that started from it.

        Pasting a playlist played its first track and showed nothing else: the
        queue was there, but only behind a button, so what you got back for a
        25-song link was one song and no evidence of the other 24. This is the
        whole thing, in order, with the playing one marked — and every row taps
        to play. The queue panel still owns reordering; this is the read.
      */}
      {!videoMode && hasTracks && !homeOpen && (
        <div className="relative z-10 px-5 pb-4">
          <NowPlayingShelf full />
        </div>
      )}

      <div className="relative z-10 flex flex-col items-center gap-2 px-5 pb-10 text-center">
        <NetworkNote />
        <ScrollCue />
      </div>

      <AppDownload />

      <div data-tour="about">
        <About />
      </div>
      <Faq />
      {/* The FAQPage markup for the answers Faq renders above. Only the two
          pages that show them may carry it — see components/FaqSchema.tsx. */}
      <FaqSchema />
      <Feedback />
      <Footer />

      {/* Panels come after the player in DOM order so they layer above theater
          mode at the same z-index. */}
      <Tour />
      <Onboarding />
      <Queue />
      <LibrarySheet />
      <Insights />
      <Recap />
      <AddToPlaylist />
      <AuthSheet />
      <JamSheet />
      <MergeChoice />
      <PlaylistDetail />
      <ArtistDetail />
      <ArtistsSheet />
      <ShareSheet />
      <MiniPlayer />
      <Toasts />
      {/* The sticky Android CTA — phone only, and only before a queue
          exists. See components/AppCta.tsx for why it is not in GetAppPrompt. */}
      <AppCta />
      <Lyrics />
      <Crossfade />
      <DebugLog />
    </main>
  );
}

/** A quiet hint that there is depth below, and a keyboard-reachable way down. */
function ScrollCue() {
  return (
    <button
      type="button"
      // Reveal what's below from wherever you are — scrollBy, not an absolute
      // scrollTo: with a playlist running the track list already pushes the page
      // down, and an absolute top-anchored jump would scroll UP instead of on.
      onClick={() =>
        window.scrollBy({ top: window.innerHeight * 0.92, behavior: 'smooth' })
      }
      className="group flex flex-col items-center gap-1.5 text-[0.625rem] uppercase tracking-[0.3em] text-cream-600 transition hover:text-cream-400"
    >
      more
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" aria-hidden>
        <path d="M12 5v14M6 13l6 6 6-6" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </button>
  );
}

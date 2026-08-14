'use client';

import { usePlayer } from '@/store/player';
import Backdrop from '@/components/Backdrop';
import PlayerHost from '@/components/PlayerHost';
import TopBar from '@/components/TopBar';
import Hero from '@/components/Hero';
import NowPlaying from '@/components/NowPlaying';
import Queue from '@/components/Queue';
import LibrarySheet from '@/components/LibrarySheet';
import NetworkNote from '@/components/NetworkNote';
import Lyrics from '@/components/Lyrics';
import About from '@/components/About';
import Announcer from '@/components/Announcer';
import Faq from '@/components/Faq';
import Footer from '@/components/Footer';
import Tour from '@/components/Tour';

export default function Page() {
  const hasTracks = usePlayer((s) => s.tracks.length > 0);

  return (
    <main className="relative flex min-h-[100dvh] flex-col">
      <Backdrop />
      <PlayerHost />
      <Announcer />
      <TopBar />

      {/* First screen: exactly one viewport tall, so the player is always
          centred and the section below is a deliberate scroll away. */}
      <div className="relative z-10 flex min-h-[calc(100dvh-140px)] flex-1 items-center justify-center py-8 sm:py-12">
        {hasTracks ? <NowPlaying /> : <Hero />}
      </div>

      <div className="relative z-10 flex flex-col items-center gap-2 px-5 pb-10 text-center">
        <NetworkNote />
        <ScrollCue />
      </div>

      <div data-tour="about">
        <About />
      </div>
      <Faq />
      <Footer />

      {/* Panels come after the player in DOM order so they layer above theater
          mode at the same z-index. */}
      <Tour />
      <Queue />
      <LibrarySheet />
      <Lyrics />
    </main>
  );
}

/** A quiet hint that there is depth below, and a keyboard-reachable way down. */
function ScrollCue() {
  return (
    <button
      type="button"
      onClick={() =>
        window.scrollTo({ top: window.innerHeight * 0.92, behavior: 'smooth' })
      }
      className="group flex flex-col items-center gap-1.5 text-[10px] uppercase tracking-[0.3em] text-cream-600 transition hover:text-cream-400"
    >
      more
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" aria-hidden>
        <path d="M12 5v14M6 13l6 6 6-6" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </button>
  );
}

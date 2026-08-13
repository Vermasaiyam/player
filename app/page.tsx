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

export default function Page() {
  const hasTracks = usePlayer((s) => s.tracks.length > 0);

  return (
    <main className="relative flex min-h-[100dvh] flex-col">
      <Backdrop />
      <PlayerHost />
      <TopBar />

      <div className="relative z-10 flex flex-1 items-center justify-center py-8 sm:py-12">
        {hasTracks ? <NowPlaying /> : <Hero />}
      </div>

      <footer className="relative z-10 flex flex-col items-center gap-2 px-5 pb-5 text-center sm:pb-7">
        <NetworkNote />
        <p className="text-[10.5px] leading-relaxed text-cream-600/80">
          Plays through YouTube&apos;s privacy-enhanced embedded player · nothing is downloaded or
          re-hosted
        </p>
      </footer>

      {/* Panels come after the player in DOM order so they layer above theater
          mode at the same z-index. */}
      <Queue />
      <LibrarySheet />
      <Lyrics />
    </main>
  );
}

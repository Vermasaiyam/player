'use client';

import { useEffect } from 'react';
import { usePlayer, type Track } from '@/store/player';
import { playTasteTracks } from '@/lib/actions';
import { findArtist, findSong, type CatalogTrack } from '@/lib/catalog';
import Backdrop from '@/components/Backdrop';
import PlayerHost from '@/components/PlayerHost';
import TopBar from '@/components/TopBar';
import Hero from '@/components/Hero';
import NowPlaying from '@/components/NowPlaying';
import NowPlayingShelf from '@/components/NowPlayingShelf';
import Toasts from '@/components/Toasts';
import UpdateReady from '@/components/UpdateReady';
import MiniPlayer from '@/components/MiniPlayer';
import NetworkNote from '@/components/NetworkNote';
import Crossfade from '@/components/Crossfade';
import About from '@/components/About';
import Announcer from '@/components/Announcer';
import Faq from '@/components/Faq';
import FaqSchema from '@/components/FaqSchema';
import Feedback from '@/components/Feedback';
import ReviewPrompt from '@/components/ReviewPrompt';
import DesktopTitle from '@/components/DesktopTitle';
import Footer from '@/components/Footer';
import AppDownload from '@/components/AppDownload';
import AppCta from '@/components/AppCta';
import DesktopBar from '@/components/DesktopBar';
import { useDesktop, useWide } from '@/lib/useDesktop';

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
   * THE DESKTOP LAYOUT — Spotify's three columns from 1024px up: the library
   * on the left, this page's content in the middle, the playing song on the
   * right, and a player bar along the bottom (<DesktopBar/>). The SAME React
   * tree serves both layouts; only classes and a few `desktop` branches
   * differ, because <PlayerHost/> holds the video iframe and moving that
   * node in the tree would reload it and restart the song (see its notes).
   * Below 1024px every wrapper here is `display: contents` and nothing about
   * the phone layout changes.
   */
  const desktop = useDesktop();
  const wide = useWide(); // the right column exists from 1280px
  const detailOpen = usePlayer((s) => Boolean(s.detailKey || s.artistView));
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

  /**
   * `/song/<slug>` and `/artist/<slug>` (the SEO pilot, lib/catalog.ts) hand
   * off playback here rather than owning an embed of their own — mirrors the
   * `?open=` handoff in components/PlayerHost.tsx: read once, act, strip the
   * param so a refresh/back does not replay it.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const playSlug = params.get('play');
    const artistSlug = params.get('playArtist');
    if (!playSlug && !artistSlug) return;

    if (playSlug) {
      const song = findSong(playSlug);
      if (song) playTasteTracks([catalogToTrack(song)], 0, song.title);
    } else if (artistSlug) {
      const artist = findArtist(artistSlug);
      if (artist?.songs.length) {
        const requested = Number(params.get('playIndex'));
        const index = Number.isFinite(requested)
          ? Math.min(Math.max(0, requested), artist.songs.length - 1)
          : 0;
        playTasteTracks(artist.songs.map(catalogToTrack), index, artist.name);
      }
    }

    const u = new URL(window.location.href);
    u.searchParams.delete('play');
    u.searchParams.delete('playArtist');
    u.searchParams.delete('playIndex');
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, []);

  return (
    <main className="relative flex min-h-[100dvh] flex-col desk:grid desk:grid-cols-[300px_minmax(0,1fr)] desk:grid-rows-[auto_1fr] desk:items-start desk:gap-x-2 desk:px-2 wide:grid-cols-[300px_minmax(0,1fr)_360px] wide2:grid-cols-[330px_minmax(0,1fr)_400px]">
      {/*
        The first thing a keyboard reaches, and invisible until it does. Without
        it, getting to the player means tabbing through the clock, the tour, the
        account button, the library and the queue every single time.
      */}
      <a
        href="#player"
        // PARKED OFF TO THE SIDE WITH A PLAIN `left`, and nothing cleverer.
        //
        // This was a transform, and that is what kept going wrong. Tailwind
        // builds `-translate-y-24` out of SIX custom properties in one
        // `transform`, and a browser that drops that declaration — the same
        // elderly kind that could not read `rgb(7 7 10/var(--tw-bg-opacity))`
        // — is left with no transform at all. The pill then sits exactly
        // where `top-4 left-4` puts it: visible, across the header, on every
        // screen including the player. Reported three times, on a phone and
        // then on a television, and each time the answer was another media
        // query guarding the REVEAL while the HIDING quietly failed.
        //
        // `left: -9999px` has worked since CSS had a box model. There is
        // nothing in it to not support, so the parked state cannot fail, and
        // the link is in the accessibility tree the whole time either way.
        //
        // The reveal keeps its guard: `:focus-visible` is a heuristic that
        // says yes to focus moved by script before anyone has touched
        // anything — every sheet focuses its own close button when it opens —
        // so it is allowed only on a device with real hover and a fine
        // pointer. A phone and a TV have neither a Tab key nor a use for it.
        className="absolute -left-[9999px] top-4 z-[100] rounded-full bg-cream-50 px-4 py-2 text-[0.8125rem] font-semibold text-ink-900 [@media(hover:hover)_and_(pointer:fine)]:focus-visible:left-4"
      >
        Skip to the player
      </a>
      <Backdrop />
      <Announcer />
      {/* Names the WINDOW after the song — installed app only, see the file. */}
      <DesktopTitle />
      <div className="contents desk:col-span-2 desk:block desk:pb-3 wide:col-span-3">
        <TopBar />
      </div>

      {/* Left column: the library, in place. On a phone this wrapper is
          `contents` and the sheet inside positions itself. */}
      <aside className="contents desk:glass desk:sticky desk:top-2 desk:block desk:h-[calc(100dvh-1rem-5.75rem)] desk:min-h-0 desk:overflow-hidden desk:rounded-2xl">
        <LibrarySheet />
      </aside>

      {/* Middle column. */}
      <div className="contents desk:block desk:min-w-0 desk:pb-[6.5rem]">
      {/* After the header, so theater mode reads top to bottom: page header,
          video, then the rest of the page. In listening mode this sits parked
          off-screen, where its position in the order does not matter. */}
      <PlayerHost />

      {/* A playlist or an artist, opened: a full-screen overlay on a phone; on
          a wide screen it takes the middle column in place of the shelves. */}
      <PlaylistDetail />
      <ArtistDetail />

      {/* First screen: exactly one viewport tall, so the player is always
          centred and the section below is a deliberate scroll away.

          Skipped entirely in theater mode. The theater panel above already
          carries the title, the seek bar, the transport and the volume, so
          rendering this too showed every control twice — plus an empty artwork
          frame, since the picture had moved into the video. */}
      {!videoMode && !(desktop && detailOpen) && (
        <div
          id="player"
          // Focusable only as a skip-link target: a screen reader lands here and
          // reads on from the song, rather than starting again at the top.
          tabIndex={-1}
          className="relative z-10 flex min-h-[calc(100dvh-140px)] flex-1 items-center justify-center py-8 outline-none sm:py-12 desk:min-h-0 desk:items-start desk:py-6"
        >
          {/* On a wide screen the song lives in the right column, so the
              middle always shows the shelves — Spotify's home. */}
          {!desktop && hasTracks && !homeOpen ? <NowPlaying /> : <Hero />}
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
      {!videoMode && hasTracks && !homeOpen && !desktop && (
        <div className="relative z-10 px-5 pb-4">
          <NowPlayingShelf full />
        </div>
      )}

      {/* Asked once something has played, and it takes them to the form at the
          foot of the page that nobody scrolls to. See lib/reviewPrompt. */}
      <ReviewPrompt />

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
      </div>

      {/* Right column: the playing song — artwork, controls, its list. Only
          on a wide screen; a phone shows it in the middle instead. */}
      <aside className="hidden wide:sticky wide:top-2 wide:block wide:h-[calc(100dvh-1rem-5.75rem)] wide:min-h-0 wide:overflow-y-auto wide:overflow-x-hidden wide:rounded-2xl wide:glass wide:py-5">
        {wide && hasTracks && !videoMode && (
          <>
            <NowPlaying />
            <div className="px-3 pt-4">
              <NowPlayingShelf />
            </div>
          </>
        )}
        {wide && !hasTracks && (
          <p className="px-6 pt-8 text-center text-[0.8125rem] leading-relaxed text-cream-600">
            Nothing playing yet. Paste a link or pick a playlist and it appears here.
          </p>
        )}
      </aside>

      {/* Panels come after the player in DOM order so they layer above theater
          mode at the same z-index. */}
      <Tour />
      <Onboarding />
      <Queue />
      <Insights />
      <Recap />
      <AddToPlaylist />
      <AuthSheet />
      <JamSheet />
      <MergeChoice />
      <ArtistsSheet />
      <ShareSheet />
      <MiniPlayer />
      <DesktopBar />
      <Toasts />
      {/* Waits at the foot of the page when a newer build is installed and
          ready — see components/UpdateReady.tsx for why it waits. */}
      <UpdateReady />
      {/* The sticky Android CTA — phone only, and only before a queue
          exists. See components/AppCta.tsx for why it is not in GetAppPrompt. */}
      <AppCta />
      <Lyrics />
      <Crossfade />
      <DebugLog />
    </main>
  );
}

/** A catalogue song as a playable query-track — mirrors hitToTrack in
 *  components/SongSearch.tsx (same saavn-first resolution). */
function catalogToTrack(song: CatalogTrack): Track {
  return {
    title: song.title,
    artist: song.artist,
    ...(song.image ? { art: song.image } : {}),
    ...(song.seconds ? { seconds: song.seconds } : {}),
    query: song.query,
    saavn: true,
  };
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

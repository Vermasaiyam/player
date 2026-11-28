'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { Headphones, Home, Library, List, Play, User } from '@/components/icons';
import { useAds } from '@/components/Ads';
import { creativesFor } from '@/lib/adsConfig';
import { tourSeen } from '@/lib/tour';
import { labelled } from '@/lib/labelled';
import { tourMayStart } from '@/lib/firstRun';

export default function TopBar() {
  // Atomic selectors on purpose: zustand v5 compares snapshots with Object.is,
  // so a selector returning a fresh object re-renders on every store change.
  const queueOpen = usePlayer((s) => s.queueOpen);
  const libraryOpen = usePlayer((s) => s.libraryOpen);
  const trackCount = usePlayer((s) => s.tracks.length);
  const videoMode = usePlayer((s) => s.videoMode);
  const homeOpen = usePlayer((s) => s.homeOpen);
  const set = usePlayer((s) => s.set);

  /**
   * First visit: start the tour on its own, after a beat so the page has
   * settled and the opening is not a jolt. Once seen, never again unprompted —
   * the button below is always there.
   *
   * BUT IT WAITS ITS TURN. This used to be a bare 1400ms timer, which raced the
   * first-run taste wizard: that decision is async (it waits for auth and may
   * read the account), so on a genuinely first visit the tour's spotlight and
   * the genre picker opened on top of each other. First run is a sequence, not
   * three things at once — genres, then the sign-in nudge, then the tour, which
   * is the order the Android app has always run them in.
   *
   * `tasteDecided` says the wizard is either open, was shown, or was ruled out;
   * the two overlay flags then hold the tour until the visitor is looking at the
   * home screen. Left undecided (a signed-in visitor we cannot verify offline),
   * nothing opens at all — also what the app does.
   */
  useEffect(() => {
    if (tourSeen()) return;

    let timer = 0;
    const start = () => {
      timer = window.setTimeout(() => usePlayer.getState().set({ tourOpen: true }), 1400);
    };
    const clear = () => window.clearTimeout(timer);

    if (tourMayStart(usePlayer.getState())) {
      start();
      return clear;
    }

    const unsub = usePlayer.subscribe((s) => {
      if (!tourMayStart(s)) return;
      unsub();
      start();
    });
    return () => {
      unsub();
      clear();
    };
  }, []);

  return (
    <header
      /**
       * HIDDEN ON A SIDEWAYS PHONE WHILE THE VIDEO IS ON.
       *
       * A landscape phone is ~390px tall. The page header takes a hundred of
       * those, and with it there the transport sat below the fold: a picture
       * with no controls, which is the one thing theater mode must not be.
       * Everything up here is reachable from the theater's own header, which
       * grows a Queue button to match (see components/Theater.tsx).
       */
      className={`relative z-20 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-5 pt-5 sm:px-8 sm:pt-7 ${
        videoMode ? 'landscape:max-lg:hidden' : ''
      }`}
    >
      <Clock />

      {/* Wraps rather than shrinks: at a large text size these four pills are
          wider than a phone, and a row that cannot wrap pushes the page
          sideways instead. */}
      <nav className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          className="pill"
          onClick={() => set({ tourOpen: true, queueOpen: false, libraryOpen: false })}
          {...labelled('Take a guided tour')}
          data-tour="tour-button"
        >
          <svg viewBox="0 0 24 24" className="h-[15px] w-[15px] text-gold-400" fill="none" stroke="currentColor" aria-hidden>
            <circle cx="12" cy="12" r="9" strokeWidth="1.5" />
            <path d="M12 17v-5m0-3.5v.01" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span className="hidden sm:inline">Tour</span>
        </button>

        {/*
          Home, while something is playing — the one thing the page could not do
          before. The first screen is either the song or the shelves, never
          both, so reaching your playlists meant stopping the music.

          Only shown once there IS something to come back to; with an empty
          queue the shelves are already what you are looking at.
        */}
        {/* On a wide screen the middle column IS home and the library is a
            column of its own, so these two pills have nothing to toggle. */}
        {trackCount > 0 && (
          <button
            type="button"
            className="pill desk:hidden"
            aria-pressed={homeOpen}
            {...labelled(homeOpen ? 'Back to the song' : 'Home, without stopping the music')}
            // Also leave theater mode: the whole home/shelves area is gated behind
            // `!videoMode` in page.tsx, so in video mode toggling homeOpen alone
            // rendered nothing and Home looked dead. Sound keeps playing either way.
            onClick={() => set({ homeOpen: !homeOpen, videoMode: false, queueOpen: false, libraryOpen: false })}
          >
            <Home className="text-[0.9375rem] text-gold-400" />
            <span className="hidden sm:inline">{homeOpen ? 'Now playing' : 'Home'}</span>
          </button>
        )}

        <JamButton />
        <AccountButton />
        <SpotlightLink />

        <button
          type="button"
          className="pill desk:hidden"
          aria-expanded={libraryOpen}
          // The word beside the icon is `hidden sm:inline`, so on a phone this
          // is an icon and nothing else — with no name at all for a screen
          // reader until this was added.
          {...labelled('Your saved playlists')}
          onClick={() => set({ libraryOpen: !libraryOpen, queueOpen: false })}
        >
          <Library className="text-[0.9375rem] text-gold-400" />
          <span className="hidden sm:inline">Library</span>
        </button>

        <button
          type="button"
          className="pill"
          aria-expanded={queueOpen}
          {...labelled('What is playing next')}
          onClick={() => set({ queueOpen: !queueOpen, libraryOpen: false })}
        >
          <List className="text-[0.9375rem] text-gold-400" />
          <span className="hidden sm:inline">Queue</span>
          {trackCount > 0 && (
            <span className="rounded-full bg-white/10 px-1.5 py-px text-[0.6875rem] tabular-nums text-cream-200">
              {trackCount}
            </span>
          )}
        </button>
      </nav>
    </header>
  );
}

/**
 * Local wall clock, like an old radio station ident. Rendered only after mount
 * so the server HTML and the first client paint agree.
 *
 * A plain interval is not enough: browsers throttle timers in background tabs
 * (and stop them entirely while the machine sleeps), so a tab left open for
 * hours comes back showing a stale time. Instead each tick is scheduled to land
 * on the next minute boundary, and returning to the tab re-reads the clock
 * immediately — no refresh needed.
 */
function Clock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let timer = 0;

    const tick = () => {
      setNow(new Date());
      // +40ms of slack so we land just after the boundary, never just before.
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 40);
    };
    tick();

    const resync = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      tick();
    };

    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    window.addEventListener('pageshow', resync); // back/forward cache restore

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
      window.removeEventListener('pageshow', resync);
    };
  }, []);

  const zone =
    now &&
    new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')?.value;

  return (
    <div className="min-w-0 leading-none">
      <p className="font-display text-[2.125rem] tracking-tight text-cream-50 sm:text-[2.625rem]">
        {now
          ? // `hour12` pinned: without it the format follows each device's own
            // clock setting, so the same site read 8:41 pm on a laptop and
            // 20:41 on a phone. The lowercase am/pm is part of the design.
            now
              .toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true })
              .toLowerCase()
          : ' '}
      </p>
      <p className="mt-2 truncate text-[0.625rem] font-medium uppercase tracking-[0.22em] text-cream-400">
        {now
          ? `${now.toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}${zone ? ` · ${zone}` : ''}`
          : ' '}
      </p>
    </div>
  );
}

/**
 * Who you are, or an invitation to say so.
 *
 * Renders NOTHING until Firebase has finished restoring a session: showing
 * "Sign in" for half a second to somebody already signed in is the kind of
 * flicker that makes an app feel unreliable. A guest still gets the whole app —
 * this is an offer, not a gate.
 */
function JamButton() {
  const jam = usePlayer((s) => s.jam);
  const set = usePlayer((s) => s.set);
  return (
    <button
      type="button"
      className="pill"
      aria-pressed={Boolean(jam)}
      {...labelled(jam ? `In a jam — code ${jam.code}` : 'Start or join a jam')}
      onClick={() => set({ jamOpen: true, libraryOpen: false, queueOpen: false })}
    >
      <Headphones className={`text-[0.9375rem] ${jam ? 'text-gold-400' : 'text-cream-400'}`} />
      {/* The code, not the word, once there is one: it is the thing being read
          out across the room, and hunting for it inside a sheet is the moment
          somebody gives up on the feature. */}
      <span className="hidden sm:inline">{jam ? jam.code : 'Jam'}</span>
    </button>
  );
}

function AccountButton() {
  const user = usePlayer((s) => s.user);
  /**
   * A Google avatar can fail even with the CSP right — the URL expires, the
   * account has no photo, a network blocks it. A broken-image glyph in the
   * top bar looks like a bug in the app, so a failure falls back to the same
   * icon a guest sees.
   */
  const [photoFailed, setPhotoFailed] = useState(false);
  const authReady = usePlayer((s) => s.authReady);
  const set = usePlayer((s) => s.set);

  if (!authReady) return null;

  return (
    <button
      type="button"
      className="pill"
      onClick={() => set({ authOpen: true, libraryOpen: false, queueOpen: false })}
      {...labelled(user ? `Signed in as ${user.name}` : 'Sign in to Mehfil')}
    >
      {user?.photo && !photoFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.photo}
          alt=""
          width={18}
          height={18}
          referrerPolicy="no-referrer"
          onError={() => setPhotoFailed(true)}
          className="h-[18px] w-[18px] rounded-full object-cover"
        />
      ) : (
        <User className="text-[0.9375rem] text-gold-400" />
      )}
      <span className="hidden sm:inline">{user ? user.name.split(' ')[0] : 'Sign in'}</span>
    </button>
  );
}

/** The Spotlight feed, in the bar, whenever there is something in it. */
function SpotlightLink() {
  const cfg = useAds();
  if (!creativesFor(cfg, 'reels').length) return null;
  return (
    <a href="/spotlight" className="pill" {...labelled(cfg.reels.label)}>
      <Play className="text-[0.9375rem] text-gold-400" />
      <span className="hidden sm:inline">{cfg.reels.label}</span>
    </a>
  );
}

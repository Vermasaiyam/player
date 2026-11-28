'use client';

import { installDomGuard } from '@/lib/domGuard';
import { useEffect, useRef, useState } from 'react';
import { UPDATE_READY_EVENT } from '@/components/UpdateReady';
import { usePlayer } from '@/store/player';
import {
  audioEngineAvailable,
  claimWantedSong,
  destroyPlayer,
  ensurePlayer,
  rememberCurrentList,
  restoreSession,
  writeResumeToUrl,
  retryUnplayable,
  handOffToBackground,
  refreshBackgroundNotice,
  syncEngineToMode,
  syncPlaylist,
} from '@/lib/actions';
import { applyCaps, watchConnection } from '@/lib/device';
import { installDiagnostics, record, recordOurs, stateName as PLAYER_STATE_NAME } from '@/lib/diagnostics';
import { startJamEngine } from '@/lib/jamEngine';
import { keepAudible } from '@/lib/keepAudible';
import { SAFE_MODE } from '@/lib/safeMode';
import { initPerformance, track as logEvent } from '@/lib/firebase';
import { installErrorReporting } from '@/lib/errors';
import { thumbUrl } from '@/lib/format';
import { addSeconds, addSong } from '@/lib/stats';
import { noteHeard, readPlayLog, recordPlay } from '@/lib/playLog';
import { indexPlaylist } from '@/lib/songIndex';
import { watchAuth } from '@/lib/auth';
import { clearLocalAfterSignOut, fetchCombinedInsights, maybeDailySync, pullSongs, pullTaste, pushDeviceStats, pushSongs, syncOnLeave, syncOnSignIn } from '@/lib/sync';
import { MOUNT_ID, PLAYER_STATE } from '@/lib/yt';
import Artwork from '@/components/Artwork';
import { enterLandscape, exitLandscape, fullscreenElement } from '@/lib/fullscreen';
import { VideoTapLayer } from '@/components/VideoTapLayer';
import { TheaterControls, TheaterHeader, TheaterMiniChrome } from '@/components/Theater';
import { tasteWizardEnabled } from '@/lib/firstRun';
import { songKey } from '@/lib/ownLists';
import { actsOnRepeat } from '@/lib/shortcutRepeat';

/**
 * Mount point plus every side effect around playback: progress ticks, load
 * watchdog, OS media controls, keyboard shortcuts. Renders nothing visible —
 * the UI reads the store. The embed itself is built lazily in lib/actions.
 */
const TICK_MS = 500;

/**
 * Stage widths. The stage is height-driven with a 16:9 ratio, so capping the
 * WIDTH is what actually shrinks the box. `max-w-full` is "fill".
 *
 * This doubles as the only picture-quality control the embed responds to: a
 * smaller player is sent a smaller rendition, whereas asking for a quality
 * level outright is ignored.
 */
/**
 * Width-led, not height-led. The chosen width plus `aspect-video` gives the
 * height, so the picture is always 16:9 — sizing by height and capping the
 * width instead produced a box wider or shorter than the frame, and the video
 * sat letterboxed inside it.
 *
 * The height budget is spent as a WIDTH ceiling (110dvh ÷ 16:9 ≈ 62dvh tall)
 * rather than a `max-height`. A max-height would clip the box on a wide window
 * and break the ratio again; capping the width keeps the frame exact and leaves
 * room below it for the controls.
 */
/**
 * A PHONE TURNED SIDEWAYS IS A DIFFERENT PROBLEM: the screen is suddenly wide
 * and only ~390px tall, and height — not width — is the scarce thing.
 *
 * Sizing by width there gives a picture taller than the screen: the header goes
 * off the top and the transport off the bottom, and what is left is a video
 * with no controls. So in landscape on a small screen the HEIGHT is set and the
 * width follows from `aspect-video` (`w-auto`), leaving the header and the
 * controls their own rows. The numbers are what fits beside them, measured.
 */
const VIDEO_SIZE_CLASS: Record<string, string> = {
  small: 'w-[min(46%,110dvh)] landscape:max-lg:h-[min(30dvh,calc(100dvh-14rem))] landscape:max-lg:w-auto',
  medium: 'w-[min(68%,110dvh)] landscape:max-lg:h-[min(38dvh,calc(100dvh-14rem))] landscape:max-lg:w-auto',
  large: 'w-[min(86%,110dvh)] landscape:max-lg:h-[min(42dvh,calc(100dvh-14rem))] landscape:max-lg:w-auto',
  fill: 'w-[min(100%,110dvh)] landscape:max-lg:h-[min(48dvh,calc(100dvh-14rem))] landscape:max-lg:w-auto',
};

/**
 * The player's mount point, created outside React's reach.
 *
 * Module-level so the ref identity never changes: React attaches it once and
 * does not detach-and-reattach it on every render. The guard makes it a no-op
 * if the div is already there, and lets a remounted wrapper get a fresh one.
 */
function attachMount(el: HTMLDivElement | null): void {
  if (!el || el.firstChild) return;
  const div = document.createElement('div');
  div.id = MOUNT_ID;
  el.appendChild(div);
}

// Before React commits anything: a DOM changed under it must not take the page down.
installDomGuard();

export default function PlayerHost() {
  const videoMode = usePlayer((s) => s.videoMode);
  const videoSize = usePlayer((s) => s.videoSize);
  /**
   * For the cover over the picture — see the note beside it in the stage. Only
   * read while `videoMode`, but hooks cannot be conditional.
   */
  const playing = usePlayer((s) => s.playing);
  const current = usePlayer((s) => s.tracks[s.index]);
  const coverArt = usePlayer((s) => s.listArt);
  /**
   * What goes fullscreen — the theater panel, never the iframe. Fullscreening
   * the embed hands the whole screen to YouTube's own chrome and branding,
   * which is the opposite of what theater mode is for.
   */
  const stage = useRef<HTMLDivElement>(null);

  /**
   * THEATER'S OWN MINI BAR — the picture keeps playing in it.
   *
   * The obvious build is to move the iframe into `<MiniPlayer/>` when the
   * theater panel scrolls away. It cannot be done: re-parenting an iframe
   * RELOADS it, so the video would restart from 0:00 every time somebody
   * scrolled. So nothing moves. The panel itself is pinned to the bottom of the
   * screen and redrawn small, and the iframe never leaves the node it was built
   * in.
   *
   * `slot` is what stays behind in the flow. Pinning takes the panel out of the
   * document, and without something holding its height the page would jump up
   * by the height of the video — which scrolls the panel back into view, which
   * unpins it, which puts the height back, forever. The slot is also the thing
   * watched, for the same reason: it is the only part that still knows where
   * theater actually sits on the page.
   */
  const slot = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [reserve, setReserve] = useState(0);

  /**
   * A PHONE TURNED SIDEWAYS WITH A VIDEO ON IS A FULL SCREEN, NOT A PAGE.
   *
   * Rotating used to leave theater as an ordinary block in the flow, so the
   * page scrolled and the panel handed over to the mini bar — a strip of video
   * at the bottom of a landscape screen, with the rest of the site above it.
   * Nobody rotates a phone to read a page; they rotate it to watch, and every
   * player people already use answers that by filling the screen.
   *
   * The Fullscreen API is deliberately NOT used for this. It needs a user
   * gesture (a rotation is not one), iOS Safari does not implement it on
   * ordinary elements at all, and the button in the theater header already
   * offers it to the devices that do. Covering the viewport in CSS works
   * everywhere and needs nobody's permission.
   *
   * `max-width: 1023px` rather than a height test, to match the
   * `landscape:max-lg:` rules the header and controls already size themselves
   * with — a laptop in landscape is not what this is about.
   */
  const [sideways, setSideways] = useState(false);
  // /recap, /insights, /library arrive as /?open=… (see app/[go]).
  useEffect(() => {
    const go = new URLSearchParams(window.location.search).get('open');
    if (!go) return;
    const flag = { recap: 'recapOpen', insights: 'insightsOpen', library: 'libraryOpen' }[go];
    if (flag) usePlayer.getState().set({ [flag]: true });
    const u = new URL(window.location.href);
    u.searchParams.delete('open');
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, []);

  useEffect(() => {
    const query = window.matchMedia('(orientation: landscape) and (max-width: 1023px)');
    const read = () => setSideways(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);

  // Analytics: count a LISTENER as an active user while audio plays, even with
  // the tab in the background. Firebase engagement pauses once the tab is hidden,
  // so a long listen (screen locked, other tab) would drop out of the "active
  // users in the last 30 minutes" view even though the person is using the app —
  // listening IS activity. Log a light 'listening' heartbeat: once when playback
  // starts, then every 5 minutes while it's still playing (well inside the
  // 30-minute realtime window). Mirrors the app's heartbeat.
  useEffect(() => {
    if (!playing) return;
    logEvent('listening', {});
    // Every 30 minutes of play, this device's listening (and history/likes)
    // also goes up to the account — so a long session, or a browser whose data
    // is about to be cleared, is never more than half an hour behind. Both
    // pushers skip themselves when nothing changed. Mirrors the app.
    let ticks = 0;
    const id = window.setInterval(() => {
      logEvent('listening', {});
      if (++ticks % 6 === 0) {
        void pushDeviceStats();
        void pushSongs();
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [playing]);

  // The core music-analytics event: one `play` per song, keyed off the current
  // track's id so it fires once when a new song starts (not on every re-render
  // or a same-song update). Mirrors the app.
  const currentId = current?.id;
  useEffect(() => {
    if (currentId) logEvent('play', {});
  }, [currentId]);

  // Print the deploy stamp once, so "when did the live site last ship?" is a
  // glance in the console from anywhere in the app, not just the landing page.
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEPLOY_TAG) {
      console.info(`Mehfil ${process.env.NEXT_PUBLIC_DEPLOY_TAG} (IST)`);
    }
  }, []);

  /**
   * The way out. Nothing here can un-rotate the phone, so filling the screen on
   * rotation has to come with an explicit escape or it is a trap: somebody who
   * wants the page back while still sideways would have no move left. Pressing
   * it drops to the ordinary theater panel, with the page beneath it again.
   *
   * Reset whenever the phone comes back upright or theater is left, so the
   * choice applies to this sideways spell and not for ever.
   */
  const [escaped, setEscaped] = useState(false);
  useEffect(() => {
    if (!sideways || !videoMode) setEscaped(false);
  }, [sideways, videoMode]);

  /**
   * DESKTOP "FILL THE SCREEN LIKE YOUTUBE": native fullscreen on the theater
   * panel. When the panel itself is fullscreen, render it immersive — video edge
   * to edge, header and controls floating and auto-hiding — the same layout a
   * rotated phone gets, rather than the sized panel with furniture around it.
   */
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () =>
      setIsFullscreen(!!stage.current && fullscreenElement() === stage.current);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange as EventListener);
    onChange();
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange as EventListener);
    };
  }, []);

  /**
   * LEAVING VIDEO MODE LEAVES FULLSCREEN WITH IT.
   *
   * "Just listen", the desktop bar's toggle and the v/f keys all only flipped
   * `videoMode`. The browser stayed fullscreen on the stage, which out of video
   * mode collapses to the parked shell — so the screen went black with the
   * picture stranded small in a corner, which reads as the button having
   * failed rather than as having left.
   *
   * HERE, NOT ON THE BUTTON THAT WAS REPORTED: four separate controls leave
   * video mode and every one of them routes through this single state change.
   * The landscape-phone "Exit full screen" door already called `exitLandscape`
   * by hand, which is why that one path looked fine.
   *
   * In this component rather than in `toggleVideoMode`, because the store is
   * deliberately free of DOM calls. The stage div is rendered in BOTH modes
   * (see the return below — it is `aria-hidden`, never unmounted, so the iframe
   * is never re-parented), so the ref is still live here and the check can name
   * the exact element instead of exiting whatever happens to be fullscreen.
   */
  useEffect(() => {
    if (!videoMode && stage.current && fullscreenElement() === stage.current) {
      void exitLandscape();
    }
  }, [videoMode]);

  const immersive = videoMode && ((sideways && !escaped) || isFullscreen);

  /**
   * Tap the picture to put the chrome away, tap again to bring it back — what
   * every full-screen player does, and the only way to actually SEE a film on a
   * 390px-tall screen once a title bar and a control card are floating over it.
   *
   * No auto-hide timer. Controls that vanish on their own are their own
   * complaint, and a tap is unambiguous.
   *
   * Always back on when the screen is left, so nobody rotates in later and
   * finds a video with no visible way out.
   */
  const [chrome, setChrome] = useState(true);
  useEffect(() => {
    if (!immersive) setChrome(true);
  }, [immersive]);

  /**
   * Desktop fullscreen has no tap and no rotation — the interaction is the
   * mouse. Reveal the header and controls on any movement and hide them after a
   * moment of stillness, the way every video player does. (The phone-sideways
   * path keeps its tap-to-toggle; a click still toggles here too.)
   */
  useEffect(() => {
    if (!(isFullscreen && !sideways)) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setChrome(true);
      clearTimeout(timer);
      timer = setTimeout(() => setChrome(false), 2600);
    };
    wake();
    window.addEventListener('mousemove', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
    };
  }, [isFullscreen, sideways]);

  useEffect(() => {
    const el = slot.current;
    // Sideways, the panel IS the screen — there is nothing for a bar to hand
    // over to, and watching it scroll away is the bug being fixed.
    if (!el || !videoMode || immersive) {
      setPinned(false);
      return;
    }
    // Handed over a little early, so the bar arrives while a sliver of the real
    // panel is still visible rather than exactly as it vanishes.
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting), {
      rootMargin: '0px 0px -120px 0px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [videoMode, immersive]);

  // The height to hold open, measured while the panel is still in place — and
  // kept up to date, since the video size setting changes it.
  useEffect(() => {
    const el = stage.current;
    // Measured only while the panel is actually in the flow — pinned or
    // immersive it has left, and its own size then says nothing about the room
    // it used to take.
    if (!el || !videoMode || pinned || immersive) return;
    const read = () => setReserve(el.offsetHeight);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [videoMode, pinned, immersive, videoSize]);

  // Room at the end of the page, the same as <MiniPlayer/> does for its own
  // bar: this one is `fixed` too, so nothing in the document knows it is there
  // and it covered the last of the footer.
  useEffect(() => {
    const footer = document.querySelector('footer');
    if (!footer) return;
    const style = (footer as HTMLElement).style;
    style.paddingBottom = pinned ? '6rem' : '';
    return () => {
      style.paddingBottom = '';
    };
  }, [pinned]);

  /**
   * THE VIDEO / BACKGROUND HANDOFF.
   *
   * Two rules, both what the listener asked for:
   *  - Whenever video mode turns on or off, rebuild onto the right engine —
   *    the YouTube iframe for the picture, the JioSaavn `<audio>` for the
   *    background. Catches every source of the toggle (the button, the `v`
   *    key, Escape). A no-op without a stream backend.
   *  - Backgrounding the app in video mode (locking the phone, switching apps)
   *    drops out of Theater to the audio engine, which is the only thing that
   *    keeps playing with the screen off. Only when an audio engine is there
   *    to hand off to, so a plain YouTube listener's theater is left alone.
   */
  useEffect(() => {
    let last = usePlayer.getState().videoMode;
    // Also the track: a song the audio engine could not play is handed to the
    // embed, and the song after it has to be handed back. syncEngineToMode
    // returns immediately when the engine already matches, so this costs
    // nothing on the ordinary advance.
    let lastId = usePlayer.getState().tracks[usePlayer.getState().index]?.id;
    const stop = usePlayer.subscribe((state) => {
      const id = state.tracks[state.index]?.id;
      if (state.videoMode === last && id === lastId) return;
      const trackChanged = id !== lastId;
      last = state.videoMode;
      lastId = id;
      // A new song starts at the beginning; a mode change stays where it was.
      syncEngineToMode(trackChanged);
      refreshBackgroundNotice();
    });
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      const s = usePlayer.getState();
      /**
       * ONLY WHERE SOMETHING CAN ACTUALLY TAKE OVER — which is a phone.
       *
       * Leaving a video on a phone means handing it to the audio engine, since
       * the embed will not play with the screen off. A laptop keeps the embed
       * playing behind another window, and there is no audio engine there at
       * all, so this was pure loss: switching tab or Space closed the picture
       * and there was nothing to switch back to.
       */
      if (s.videoMode && s.mode === 'virtual' && audioEngineAvailable()) {
        s.toggleVideoMode();
      }
      // A song on the embed stops dead when the screen locks. Move to one that
      // can follow you rather than leaving silence with nothing to press.
      handOffToBackground();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  /**
   * The jam follower. Idle — one store subscription — until a room is joined.
   */
  useEffect(() => startJamEngine(), []);

  // ── boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const c = applyCaps();
    initPerformance();
    installErrorReporting(); // uncaught errors → Firestore `errors` (see lib/errors)
    logEvent('app_open', { lite: c.lite, slow_network: c.slowNetwork, cores: c.cores });

    // Saved prefs first, then whatever the link (or last session) asked for.
    void Promise.resolve(usePlayer.persist.rehydrate()).then(() => {
      restoreSession();
      // First-run personalization for ANYONE (guest or signed-in) with no taste
      // yet and too little listening to personalize from (< 10 songs). Deferred
      // until auth is ready. For a signed-in visitor, adopt the account's taste
      // and songs FIRST, so someone already onboarded — or with a full account
      // library on a fresh browser — isn't wrongly shown the wizard.
      const decide = async () => {
        let st = usePlayer.getState();
        /**
         * Switched off for a launch day (NEXT_PUBLIC_TASTE_WIZARD=off): a
         * visitor arriving from a link gives the site seconds, and asking what
         * music they like before they can paste anything spends that on the
         * wrong thing. `tasteSeen` is deliberately NOT set — flip the flag back
         * and the next visit asks normally, rather than the flag having
         * silently burned the one chance to ask.
         */
        // On every load/refresh, a guest is asked to sign in — merged into the
        // terminal decisions below so it opens once auth has settled (authReady
        // gates decide) and NEVER stacks over the taste wizard: the wizard branch
        // (count < 10) omits it, and Onboarding opens the sheet after the wizard
        // instead. A signed-in visitor is never asked.
        const guestAuth = () => (usePlayer.getState().user == null ? { authOpen: true } : {});
        if (!tasteWizardEnabled(process.env.NEXT_PUBLIC_TASTE_WIZARD)) {
          usePlayer.getState().set({ tasteDecided: true, ...guestAuth() });
          return;
        }
        // Already onboarded — the commonest case by far, and it still has to
        // mark the decision made or the tour would never start for anyone.
        if (st.tasteSeen || st.taste) {
          usePlayer.getState().set({ tasteDecided: true, ...guestAuth() });
          return;
        }
        let count = Object.keys(st.songs).length;
        // A signed-in visitor we can't verify offline is left UNDECIDED: showing
        // the wizard could re-ask an onboarded account and overwrite its taste on
        // reconnect. Defer to the next (online) load.
        if (st.user && count < 10 && typeof navigator !== 'undefined' && !navigator.onLine) return;
        // Decided from LOCAL data — no Firebase read on a returning browser. The
        // one read is ONLY when a signed-in visitor looks sparse locally (< 10
        // songs, no taste): that can't tell a brand-new account from a fresh
        // browser whose account hasn't synced down, so confirm against it.
        if (st.user && count < 10) {
          const remote = await pullTaste();
          if (remote) {
            usePlayer.getState().set({ taste: remote, tasteSeen: true, tasteDecided: true });
            return;
          }
          await pullSongs();
          st = usePlayer.getState();
          if (st.tasteSeen || st.taste) {
            usePlayer.getState().set({ tasteDecided: true });
            return;
          }
          count = Object.keys(st.songs).length;
        }
        /**
         * `tasteDecided` unblocks the tour (see components/TopBar.tsx). Set here
         * even when the wizard OPENS, because the tour additionally waits for
         * the wizard and the sign-in sheet to close — so first run runs in
         * order: genres, then the sign-in nudge, then the tour.
         */
        usePlayer.getState().set(
          count < 10
            ? { onboardingOpen: true, tasteDecided: true }
            : { tasteSeen: true, tasteDecided: true, ...guestAuth() },
        );
      };
      if (usePlayer.getState().authReady) void decide();
      else {
        const unsub = usePlayer.subscribe((s) => {
          if (s.authReady) {
            unsub();
            void decide();
          }
        });
      }
    });
    registerServiceWorker();

    /**
     * Keep the resume point in the URL so a refresh comes back where you were
     * even when localStorage is full and the persisted position never saved.
     * The track name is written whenever the song changes, and the exact second
     * is captured on the way out (a refresh fires pagehide first). See
     * writeResumeToUrl.
     */
    let lastIndex = usePlayer.getState().index;
    const unwriteTrack = usePlayer.subscribe((st) => {
      if (st.index !== lastIndex) {
        lastIndex = st.index;
        writeResumeToUrl();
      }
    });
    const onLeave = () => writeResumeToUrl();
    const onVisible = () => {
      if (document.hidden) writeResumeToUrl();
    };
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', onVisible);

    installDiagnostics();
    watchAuth();

    // Keep following the connection instead of trusting this one reading.
    const unwatch = watchConnection((next) => {
      logEvent('connection_changed', { slow_network: next.slowNetwork, lite: next.lite });
      record('connection:change', { slowNetwork: next.slowNetwork, lite: next.lite });
    });

    return () => {
      unwatch();
      unwriteTrack();
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onVisible);
      destroyPlayer();
    };
  }, []);

  /**
   * NOTE: there is no scroll lock here any more.
   *
   * Theater used to be a fixed full-viewport overlay, so the body was given
   * `overflow: hidden` — otherwise scrolling behind it meant leaving theater
   * landed you somewhere you never scrolled to. The cost was that watching a
   * video trapped you on one screen.
   *
   * Theater is now a sticky panel in normal flow, so the page scrolls beneath it
   * the way it does on any video site, and locking it would be the bug rather
   * than the fix.
   */

  // ── progress ticks + state reconciliation ─────────────────────────────────
  useEffect(() => {
    let stalledMs = 0;
    let nudges = 0;
    let listened = 0;
    // For banking background listening time. A backgrounded tab's tick fires
    // about once a minute, so `+= TICK_MS` counted one second for a minute
    // played. The audio's OWN position, though, advances in real time with the
    // screen off, so the distance it moved between ticks IS the time listened —
    // caught up in full on the next tick however throttled it was.
    let lastPlayPos = 0;
    let hadPlayPos = false;
    let lastTickAt = Date.now();

    /**
     * Reads the truth back from the player instead of trusting our own flags.
     * A backgrounded tab gets its timers throttled, and playback can be paused,
     * resumed or advanced without us (lockscreen controls, the browser itself,
     * a stalled network), so the UI has to re-derive rather than assume. This
     * is also what makes returning to an idle tab correct without a refresh.
     */
    let lastResumeWrite = 0;
    const reconcile = () => {
      const { player, playing, position, duration, intent, stalled, engine, set, tracks, index, mode } =
        usePlayer.getState();

      // Keep the resume point LIVE in the URL — every few seconds, not only on
      // track change or pagehide. pagehide+replaceState is raced by the reload on
      // some browsers (a refresh "worked once then reset to track 1"), and
      // reopening the source rewrites the URL and strips the point; a live write
      // puts it straight back. Written whenever there is something to resume TO
      // (playing, or a restored track/position) so a fresh cold load is never
      // clobbered with track 0 at 0:00.
      if (
        (playing || index > 0 || position > 3) &&
        Date.now() - lastResumeWrite > 4000
      ) {
        lastResumeWrite = Date.now();
        writeResumeToUrl();
      }
      /**
       * IS THERE STILL AN EMBED?
       *
       * Checked against the DOM, because the player OBJECT is not a reliable
       * witness: with its iframe gone it keeps answering `getPlayerState()` and
       * `getCurrentTime()` from its own cache instead of throwing, so every
       * check passes while nothing plays. The iframe either exists or it does
       * not — one lookup a tick, and no way to be fooled.
       */
      const mountEl = document.getElementById(MOUNT_ID);
      // The audio engine is a real object in a real element, not an iframe that
      // can be silently replaced — its liveness is just "is it still there".
      const alive =
        engine === 'audio'
          ? !!player?.getPlayerState && !!mountEl?.querySelector('audio')
          : mountEl?.tagName === 'IFRAME';

      if (!player?.getPlayerState || !alive) {
        // Nothing to drive. Stop claiming to play — a Pause button over a
        // frozen clock is what makes a lost embed look like a broken app — and
        // rebuild it if the listener is waiting on one.
        if (playing) set({ playing: false });
        if (intent === 'play') ensurePlayer();
        return;
      }

      let state: number;
      try {
        state = player.getPlayerState();
      } catch {
        /**
         * The object outlived its iframe. Rebuild rather than tick forever
         * against something that cannot answer — and stop claiming to play,
         * because a Pause button over a frozen clock is what makes a broken
         * embed look like a broken app.
         */
        if (playing) set({ playing: false });
        if (intent === 'play') ensurePlayer();
        return;
      }

      const patch: {
        playing?: boolean;
        position?: number;
        duration?: number;
        stalled?: boolean;
      } = {};

      if (state === PLAYER_STATE.PLAYING) {
        if (!playing) patch.playing = true;
        /**
         * Recorded on PLAYING itself, NOT inside the `!playing` branch above.
         * `toggle()` sets `playing` optimistically the moment the button is
         * pressed, so by the time the player actually reports PLAYING the
         * branch is already false and this never ran — the flag stayed off and
         * a refresh never got its head start. Verified: it read `false` after a
         * full song had played.
         *
         * From here because this is the one place that knows sound is genuinely
         * coming out, rather than that somebody asked for it.
         */
        if (!usePlayer.getState().everPlayed) set({ everPlayed: true });
      }
      if (playing && (state === PLAYER_STATE.PAUSED || state === PLAYER_STATE.ENDED)) {
        patch.playing = false;
      }

      /**
       * DURATION IS READ IN EVERY STATE, unlike position.
       *
       * getDuration() returns 0 until the player has the video's metadata, and
       * that can land while the video is merely CUED or BUFFERING — states the
       * old code skipped entirely. So a track that was cued and seeked (tapping
       * a lyric line, for instance) but never actually played kept duration 0
       * for good, and the seek bar had no scale to draw on: the thumb pinned
       * itself to the far right while the fill correctly showed 0%.
       */
      /**
       * A time and a length belong to a SPECIFIC video. During a track change
       * the embed still reports the OUTGOING one for a beat (its player has not
       * switched yet), and stamping that onto the new song is the "progress and
       * duration belong to the previous song" bug. So trust the numbers only
       * when the player is actually on the track the queue expects — until then
       * the values `playVirtual`/`next` reset to 0 stand, and the seek bar reads
       * 0:00 for the new song instead of the last one's time. (The audio engine
       * zeroes its own `currentTime` synchronously on load, so it passes this at
       * once and simply reads 0.)
       */
      const expectedId = tracks[index]?.id;
      const playingId = player.getVideoData?.()?.video_id;
      // In a VIRTUAL queue an id-less current track is still resolving (a query
      // not yet matched to a video) — the player is still on the PREVIOUS song,
      // so trusting its time/duration stamps the old song's advancing progress
      // onto the new one's title/artwork for the whole resolve window. In yt mode
      // the embed is authoritative even before our track list has ids, so it is
      // still trusted there.
      const resolving = mode === 'virtual' && !expectedId;
      const onExpectedTrack =
        !resolving && (!expectedId || !playingId || playingId === expectedId);

      const reportedDuration = player.getDuration?.() ?? 0;
      if (onExpectedTrack && reportedDuration > 0 && reportedDuration !== duration) {
        patch.duration = reportedDuration;
      }

      // Position, though, is only meaningful while playing or paused —
      // buffering and cued report a time that jumps around.
      if (onExpectedTrack && (state === PLAYER_STATE.PLAYING || state === PLAYER_STATE.PAUSED)) {
        const at = player.getCurrentTime() || 0;
        if (Math.abs(at - position) > 0.25) patch.position = at;
        publishPosition(at, reportedDuration || duration);
      }

      /**
       * Listening time, from how far the audio ACTUALLY advanced since the last
       * tick — not one tick's worth of wall clock. That way a throttled
       * background minute banks the whole minute (the position moved 60s) on the
       * next tick, while a paused or buffering tab still accrues nothing.
       *
       * Guarded so only forward progress within one track counts: a seek, a
       * track change (position back to 0), or a gap larger than real time could
       * explain is ignored rather than banked as hours. Still written every 15s.
       */
      if (state === PLAYER_STATE.PLAYING) {
        const at = player.getCurrentTime?.() ?? 0;
        const advanced = at - lastPlayPos;
        // The real seconds since the last tick — the ceiling on what could have
        // been listened to, so a bad position reading can never inflate hours.
        const wall = (Date.now() - lastTickAt) / 1000 + 1; // +1s slack
        if (hadPlayPos && advanced > 0) {
          listened += Math.min(advanced, wall);
        } else if (!hadPlayPos) {
          listened += TICK_MS / 1000; // first playing tick: no prior position
        }
        lastPlayPos = at;
        hadPlayPos = true;
        if (listened >= 15) {
          addSeconds(listened);
          listened = 0;
        }
      } else {
        // Not playing: the next playing tick must diff against a fresh position,
        // or the pause gap would be banked when it resumes.
        hadPlayPos = false;
      }
      lastTickAt = Date.now();

      /**
       * Recovery. The listener asked for playback and the player is not
       * delivering it — a dropped stream, a network hiccup, a tab the OS threw
       * out of memory. Nudge it back, and if it came back rewound, put it where
       * the listener actually was instead of restarting the track.
       *
       * ENDED is excluded: YouTube advances a playlist by itself there, and a
       * nudge would skip a track.
       */
      /**
       * CUED belongs here, and its absence was a real bug.
       *
       * A video sits in CUED after loadVideoById, after a cue, and after
       * seeking one that has not started yet — all states the player reaches
       * while the listener has already asked to play. Because CUED was not
       * counted as idle, no nudge was ever sent: playback simply never began,
       * and the transport kept showing a Play button next to a stale position.
       *
       * Safe to include, because none of this runs unless `intent === 'play'`
       * — a freshly loaded list that nobody has pressed play on stays put.
       */
      const idle =
        state === PLAYER_STATE.PAUSED ||
        state === PLAYER_STATE.UNSTARTED ||
        state === PLAYER_STATE.CUED;
      const buffering = state === PLAYER_STATE.BUFFERING;

      if (intent === 'play' && (idle || buffering)) {
        stalledMs += TICK_MS;
        if (!stalled && stalledMs >= 2500) patch.stalled = true;

        // A pause we did not ask for is worth fixing fast; a buffer deserves
        // patience before we interrupt it.
        // One entry per stall episode, not per tick, carrying the buffer
        // reading that decides whether bandwidth is even involved.
        if (stalledMs === 2500) {
          record('stall', {
            state: PLAYER_STATE_NAME(state),
            at: Number((player.getCurrentTime?.() ?? 0).toFixed(2)),
            duration: Number((player.getDuration?.() ?? 0).toFixed(2)),
            buffered: Number((player.getVideoLoadedFraction?.() ?? 0).toFixed(3)),
            quality: player.getPlaybackQuality?.() ?? null,
          });
        }

        /**
         * WHILE THE PAGE IS HIDDEN, NEVER GIVE UP ON A TRACK.
         *
         * Switching to another app pauses the video — that is the browser's
         * decision, not a fault. Recovery then saw "the listener wants play and
         * the player is paused", nudged four times against a browser that was
         * never going to resume, and skipped the track. Coming back to the next
         * song playing was this, every time.
         *
         * Such pauses are also not stalls in any useful sense, so nudges are
         * held at zero: without that they simply bank up and the skip fires the
         * instant the page comes back.
         */
        /**
         * AWAY — which is NOT the same as hidden, and the difference is the bug.
         *
         * `document.hidden` only becomes true when this tab stops being the
         * active tab in its own window. It stays FALSE when the listener
         * switches to another application, moves to another macOS Space, or
         * opens DevTools in a separate window — while the browser may well have
         * suspended the video anyway, because nothing of it is on screen.
         *
         * Recovery then read "the listener wants play, the player is paused",
         * called that a stall, nudged four times against a browser that was
         * never going to resume, and SKIPPED THE TRACK as unplayable. Then the
         * next one, and the next. Come back and the music has stopped — the
         * exact report, and why it happened when the tab was still "visible".
         *
         * `hasFocus()` closes that gap: if this page is not the one being used,
         * a paused video is the browser's decision and never a fault of the
         * track. Nudge, but never give up on it.
         */
        const away =
          typeof document !== 'undefined' && (document.hidden || !document.hasFocus());
        /**
         * NOTHING HAS BEEN TOUCHED YET, so the browser is refusing sound.
         *
         * A playlist opened from a link asks to play immediately, which is what
         * makes it start on its own where that is permitted. Where it is not,
         * every `playVideo()` is declined — and to recovery that looked exactly
         * like four failed attempts on a broken track, so it skipped to the next
         * one, and the next, straight down the playlist before a single note
         * played. Waiting for a gesture is not a stall, so it is not counted.
         */
        const locked = !usePlayer.getState().unlocked;

        if (stalledMs >= (idle ? 1500 : 9000)) {
          stalledMs = 0;
          if (locked) {
            nudges = 0;
            // Still ask: a returning listener whose browser trusts this site
            // will simply start playing.
            try {
              player.playVideo();
            } catch {
              /* nothing to do */
            }
            if (Object.keys(patch).length) set(patch);
            return;
          }
          if (away) {
            nudges = 0;
            // Still ask it to resume — some platforms honour this and keep
            // playing — but the queue is never advanced behind the listener.
            try {
              player.playVideo();
            } catch {
              /* nothing to do */
            }
            recordOurs('nudge:away', {
              state: PLAYER_STATE_NAME(state),
              hidden: document.hidden,
              focused: document.hasFocus(),
            });
            if (Object.keys(patch).length) set(patch);
            return;
          }

          nudges += 1;
          if (nudges > 4) {
            /**
             * Four failed resumes on one track: this VIDEO is not coming back —
             * but the SONG might. A label upload blocked from embedding loads
             * its metadata and ignores playVideo() forever, firing no error, so
             * this is the only place it is ever detected. In a song queue, ask
             * for the same song again with this video excluded before giving
             * the track up; the runner-up match usually plays.
             */
            nudges = 0;
            recordOurs('skip:after-stall', { state: PLAYER_STATE_NAME(state) });
            void retryUnplayable().then((replaced) => {
              if (replaced) return;
              logEvent('playback_skipped_after_stall', { state });
              usePlayer.getState().next();
            });
          } else {
            const at = player.getCurrentTime() || 0;
            const rewound = position > 3 && at < 1;
            if (rewound) player.seekTo(position, true);
            player.playVideo();
            logEvent('playback_recovered', { state, at: Math.round(position) });
            // Ours, so the PLAYING that follows is not misread as spontaneous
            // recovery — and `rewound` records that the stream came back at 0.
            recordOurs('nudge:playVideo', {
              state: PLAYER_STATE_NAME(state),
              at: Number(at.toFixed(2)),
              seekedBackTo: rewound ? Math.round(position) : null,
              attempt: nudges,
            });
          }
        }
      } else {
        stalledMs = 0;
        if (state === PLAYER_STATE.PLAYING) nudges = 0;
        if (stalled) patch.stalled = false;
      }

      if (Object.keys(patch).length) set(patch);
    };

    const id = window.setInterval(reconcile, TICK_MS);

    // Coming back to the tab: re-read everything at once rather than waiting
    // out a throttled tick.
    const onResume = () => {
      if (document.hidden) return;

      /**
       * RESUME FIRST, ASK QUESTIONS LATER.
       *
       * Some browsers, and macOS in particular when the window is occluded by
       * another Space or a full-screen app, pause the video outright and refuse
       * `playVideo()` until the page is in front again. Coming back then sat on
       * a paused song for a second and a half, because recovery only nudges
       * after that much measured stalling — long enough to look broken and to
       * make people press Play themselves.
       *
       * So the moment we are visible: if the listener never asked for a pause,
       * start it again, from where they were.
       */
      const { player, intent, position } = usePlayer.getState();
      if (intent === 'play' && player?.getPlayerState) {
        try {
          const state = player.getPlayerState();
          if (state !== PLAYER_STATE.PLAYING && state !== PLAYER_STATE.BUFFERING) {
            const at = player.getCurrentTime?.() ?? 0;
            // A stream that came back at zero would otherwise restart the song.
            if (position > 3 && at < 1) player.seekTo(position, true);
            player.playVideo();
            recordOurs('resume:visible', {
              state: PLAYER_STATE_NAME(state),
              at: Number(at.toFixed(2)),
            });
          }
        } catch {
          /* the tick below will try again */
        }
      }

      reconcile();
      syncPlaylist();
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    window.addEventListener('pageshow', onResume);

    /**
     * THE ONE CASE `onResume` CANNOT FIX BY ITSELF: a discarded tab.
     *
     * Chrome throws background tabs out of memory when it is short of it (and
     * Memory Saver does it deliberately). Coming back reloads the page from
     * scratch — the song and the second are restored from storage, but the
     * browser will not let anything play again without a fresh gesture, so
     * `playVideo()` is refused and the transport sits there apparently dead.
     *
     * So the first touch ANYWHERE on the page counts as that gesture. Passive
     * and capture-phase: it never blocks or alters the click the listener
     * actually made, it just rides along with it.
     */
    const resumeOnGesture = () => {
      const { player, intent, position, playing } = usePlayer.getState();
      if (playing || intent !== 'play' || !player?.playVideo) return;
      try {
        if (position > 3 && (player.getCurrentTime?.() ?? 0) < 1) player.seekTo(position, true);
        player.playVideo();
        recordOurs('resume:gesture', { at: Math.round(position) });
      } catch {
        /* nothing to do */
      }
    };
    const gestureOpts = { capture: true, passive: true } as const;
    window.addEventListener('pointerdown', resumeOnGesture, gestureOpts);
    window.addEventListener('keydown', resumeOnGesture, gestureOpts);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('pointerdown', resumeOnGesture, gestureOpts);
      window.removeEventListener('keydown', resumeOnGesture, gestureOpts);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('pageshow', onResume);
    };
  }, []);

  /**
   * Sync when the session changes, and once on the way out.
   *
   * Keyed on the uid rather than the user object: the object is replaced on
   * every token refresh, and syncing on each of those would be a write for
   * nothing. Signing OUT clears the device copy, or the next person to open
   * this browser inherits the last one's playlists and history.
   */
  useEffect(() => {
    let previous: string | null = null;
    const stop = usePlayer.subscribe((state) => {
      const id = state.user?.uid ?? null;
      if (!state.authReady || id === previous) return;
      const wasSignedIn = previous !== null;
      previous = id;
      if (id) void syncOnSignIn();
      else if (wasSignedIn) clearLocalAfterSignOut();
    });
    const stopLeave = syncOnLeave();
    // A once-a-day reconcile: on open now, and each time the tab returns to the
    // foreground (a laptop reopened next morning still catches up).
    void maybeDailySync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void maybeDailySync();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop();
      stopLeave();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  /**
   * KEEP THE PAGE AUDIBLE WHILE MUSIC IS PLAYING.
   *
   * The sound comes out of a cross-origin iframe, and the top-level page that
   * holds it counts as silent to the browser — so a phone freezes it in the
   * background and the music stops, with the video reset to 0:00. A tone far
   * below anything anyone can hear keeps the page itself audible, which is what
   * the browser's own rule for "do not freeze this" is based on.
   *
   * The tone plays from a real <audio> element, and that is also what puts the
   * media keys and the lock screen in this page's hands rather than the
   * iframe's — the handlers above are only reached if this page owns a player
   * the browser considers controllable. See lib/keepAudible.ts for both.
   *
   * Follows `intent`, NOT `playing` — and the difference is a phone's lock
   * screen. Locking pauses the video, the PAUSED event set `playing` to false,
   * and a tone following `playing` switched itself off in that same moment —
   * so the page went silent, the phone froze it, and the code that would have
   * pressed play again was never allowed to run. The keep-alive cut its own
   * power exactly when it was needed.
   *
   * `intent` is what the listener asked for: while they want music, the page
   * stays audible through the browser's own pauses so the resume in
   * `onStateChange` can answer them. The moment they pause on purpose, intent
   * drops and the tone stops — nothing holds the phone's audio session open
   * for someone who chose silence.
   */
  useEffect(() => {
    let last = false;
    return usePlayer.subscribe((state) => {
      // Only the iframe engine gets the tone. The audio engine plays its OWN
      // same-origin `<audio>`, which already makes the page audible and owns the
      // media session. Running the tone alongside it means TWO `<audio>`
      // elements playing at once, and on Android that makes the session/audio-
      // focus flip between them — which the listener hears as the song stopping
      // and starting on its own after using the notification controls. The
      // finished-song gap where another app could grab the lock screen is kept
      // tiny by the end-of-track watchdog in lib/audioEngine instead.
      const want = state.intent === 'play' && state.engine !== 'audio';
      if (want === last) return;
      last = want;
      keepAudible(want);
    });
  }, []);

  /**
   * The reader's text size, on the root element where every `rem` in the app
   * reads it from.
   *
   * Applied by subscription rather than by rendering a style tag: this changes
   * about once a year per person, and re-rendering the tree for it — or worse,
   * writing it during render — is not how a CSS variable should be set.
   */
  useEffect(() => {
    const apply = (scale: number) =>
      document.documentElement.style.setProperty('--text-scale', String(scale));
    apply(usePlayer.getState().textScale);
    let last = usePlayer.getState().textScale;
    return usePlayer.subscribe((state) => {
      if (state.textScale === last) return;
      last = state.textScale;
      apply(last);
    });
  }, []);

  /**
   * "Recently played", written from the store rather than from the player's
   * PLAYING event.
   *
   * That event fires when sound starts, which for a playlist the embed advances
   * on its own can be before the queue index has caught up — so the song read
   * at that moment was the PREVIOUS one, and the song that actually started
   * never got a PLAYING of its own to be recorded by. It simply never reached
   * history, which is exactly the "a song finished and it isn't in my history"
   * report. Whatever is playing NOW is what gets written, however it got there.
   */
  useEffect(() => {
    let last = '';
    return usePlayer.subscribe((state) => {
      if (!state.playing) return;
      const t = state.tracks[state.index];
      const key = t && songKey(t);
      if (!key || key === last) return;
      last = key;
      state.recordPlay(t);
    });
  }, []);

  /**
   * A song counts as listened to after thirty seconds, not the moment it
   * starts — otherwise skipping through a playlist looking for something
   * inflates the number into meaninglessness.
   */
  useEffect(() => {
    let lastLogged = '';
    return usePlayer.subscribe((state) => {
      const id = state.tracks[state.index]?.id;
      if (!id || !state.playing || state.position < 30) return;
      // addSong itself ignores a repeat of the song it counted last, which is
      // what survives a reload part-way through a track.
      addSong(id);
      // One play-log event per distinct counted song — the raw data Insights
      // needs for play counts, hours and sessions. Mirror addSong's dedup.
      if (id !== lastLogged) {
        lastLogged = id;
        const t = state.tracks[state.index];
        recordPlay(id, t?.title, t?.artist);
      }
    });
  }, []);

  /**
   * HOW MUCH OF IT WAS ACTUALLY HEARD, written onto the play when the song
   * stops being the current one. A logged play is already a listen here (the
   * thirty-second rule above), but "listened for thirty seconds" and
   * "listened to the end" are not the same evidence, and lib/tasteProfile
   * scores a measured listen higher than an unknown one. Furthest point, not
   * last: seeking back to hear a bit again must not count as leaving early.
   */
  useEffect(() => {
    let id = '';
    let furthest = 0;
    let length = 0;
    return usePlayer.subscribe((state) => {
      const now = state.tracks[state.index]?.id ?? '';
      if (now !== id) {
        if (id && furthest > 0) noteHeard(id, Math.round(furthest * 1000), Math.round(length * 1000));
        id = now;
        furthest = 0;
        length = 0;
      }
      if (state.position > furthest) furthest = state.position;
      if (state.duration > length) length = state.duration;
    });
  }, []);

  /**
   * Warm the "On Repeat" recommendation source. A guest, or the moment before a
   * sign-in resolves, uses this browser's own log; signed in, we pull the
   * account's combined cross-device log so the mix reflects ALL your listening —
   * the same numbers the stats show — not just this one browser's plays.
   */
  const user = usePlayer((s) => s.user);
  useEffect(() => {
    usePlayer.setState({ recEvents: readPlayLog() });
    if (!user) return;
    let live = true;
    void fetchCombinedInsights().then((c) => {
      if (live && c?.events?.length) usePlayer.setState({ recEvents: c.events });
    });
    return () => {
      live = false;
    };
  }, [user]);

  /**
   * Remember every playlist that actually opens.
   *
   * Here rather than inside each loader, because the track count — the one
   * detail worth showing in the library — only exists once the list has come
   * back, and each source fills it in at a different moment.
   */
  useEffect(() => {
    let last = '';
    return usePlayer.subscribe((state) => {
      const key = state.sourceUrl ?? state.listId ?? '';
      if (!key || !state.tracks.length) return;
      if (key !== last) {
        last = key;
        rememberCurrentList();
      }
      /**
       * Indexed on every change, not only on the first — titles arrive in
       * batches after the list does, and indexing once would record a queue of
       * bare video ids. `indexPlaylist` skips songs it already has and its
       * write is coalesced, so this is cheap however often it runs.
       */
      indexPlaylist(key, state.listTitle, state.tracks);
      // A search may be waiting for this list to arrive so it can jump to the
      // song that was actually clicked.
      claimWantedSong();
    });
  }, []);

  // ── a list that never reports back is a dead list ─────────────────────────
  useEffect(
    () =>
      usePlayer.subscribe((state, prev) => {
        if (state.status !== 'loading' || prev.status === 'loading') return;
        let waited = 0;
        const id = window.setInterval(() => {
          waited += 700;
          syncPlaylist();
          const s = usePlayer.getState();
          if (s.status !== 'loading' || s.tracks.length) return window.clearInterval(id);
          if (waited >= 15_000) {
            window.clearInterval(id);
            s.set({
              status: 'error',
              error: 'That playlist is not responding. Check the link, or your internet connection.',
            });
          }
        }, 700);
      }),
    [],
  );

  // ── OS media controls: lockscreen, headset buttons, background tab ────────
  useEffect(
    () =>
      usePlayer.subscribe((state, prev) => {
        if (!('mediaSession' in navigator)) return;
        const now = state.tracks[state.index];
        const before = prev.tracks[prev.index];
        // `art` too: an import's own cover is fetched after the list loads, and
        // without this the lock screen kept the picture it was first given.
        //
        // `player`/`engine` too: rebuilding the player (an engine swap, the
        // single-song embed fallback, a recovery rebuild) gives the browser a
        // FRESH media session with no metadata on it — which is the lock screen
        // showing empty controls, or nothing to stop another app claiming it. So
        // re-push the title/artwork/timeline whenever the player object changes,
        // not only when the song does.
        const unchanged =
          now?.id === before?.id &&
          now?.title === before?.title &&
          now?.art === before?.art &&
          state.playing === prev.playing &&
          state.player === prev.player &&
          state.engine === prev.engine;
        if (unchanged) return;

        navigator.mediaSession.playbackState = state.playing ? 'playing' : 'paused';
        if (!now) return;

        /**
         * PUBLISHED EVEN BEFORE THE SONG HAS A VIDEO ID.
         *
         * An imported track is matched to YouTube only as the queue reaches it,
         * and this used to return early until that happened — so the lock
         * screen kept whatever was there before: the previous song, or another
         * app's session entirely, with no title and no artwork. The name and
         * the artist are known from the moment the list loads; only the picture
         * has to wait, and it arrives on the next pass, because the id changing
         * is itself what wakes this up.
         */
        const videoId = now.id;

        /**
         * The SAME order the screen draws in — see components/Artwork: the
         * song's own cover first, the video's thumbnail next, the list's cover
         * last.
         *
         * This used to be the video thumbnail and nothing else, so an imported
         * song showed its album art on the page and a frame of some YouTube
         * upload on the lock screen. Two pictures for one song.
         */
        const artwork: MediaImage[] = [];
        if (now.art) artwork.push({ src: now.art, sizes: '640x640', type: 'image/jpeg' });
        if (videoId) {
          artwork.push({ src: thumbUrl(videoId, true), sizes: '120x90', type: 'image/jpeg' });
          artwork.push({ src: thumbUrl(videoId), sizes: '320x180', type: 'image/jpeg' });
          artwork.push({
            src: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            sizes: '480x360',
            type: 'image/jpeg',
          });
        }
        if (state.listArt) artwork.push({ src: state.listArt, sizes: '480x480', type: 'image/jpeg' });

        navigator.mediaSession.metadata = new MediaMetadata({
          title: now.title ?? now.query ?? 'Loading…',
          artist: now.artist ?? state.listTitle,
          album: state.listTitle || 'Mehfil',
          artwork,
        });

        /**
         * And the timeline with it. Position state is otherwise only refreshed
         * by the progress tick, which does not run until the new track reports
         * a length — so between songs the lock screen showed the PREVIOUS
         * song's scrubber, running past its own end.
         *
         * A NEW song starts at 0. But this effect also fires on a same-song
         * player rebuild (an engine swap entering/leaving Theater, the embed
         * fallback) — there the song is mid-play, so pushing 0 snapped the lock
         * screen back to 0:00; keep the live position instead.
         */
        const sameSong = now.id != null && now.id === before?.id;
        const at = sameSong ? state.position : 0;
        const len = now.seconds || (sameSong ? state.duration : 0);
        if (len > 0) publishPosition(at, len);
      }),
    [],
  );

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const s = usePlayer.getState();
    /**
     * THE NOTIFICATION'S PLAY BUTTON IS THE WAY BACK FROM A BACKGROUNDED PHONE.
     *
     * Switching to another app pauses the video — the browser suspends the page
     * and there is nothing a page can do about that. What it can do is make the
     * one control still on screen work properly: tapping Play in the
     * notification or on the lock screen runs this handler with a fresh user
     * gesture, which is exactly what the browser wants before it will make a
     * sound again.
     *
     * `ensurePlayer()` is called outright rather than left to the reconcile
     * loop, because that loop is a timer, and a hidden page's timers are
     * throttled to about once a minute. Waiting for it meant a Play button that
     * did nothing for up to a minute, which reads as broken.
     */
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      [
        'play',
        () => {
          const state = usePlayer.getState();
          if (state.playing) return;
          state.toggle();
          if (!state.player) ensurePlayer();
        },
      ],
      ['pause', () => usePlayer.getState().playing && s.toggle()],
      ['stop', () => usePlayer.getState().playing && s.toggle()],
      ['nexttrack', () => s.next()],
      ['previoustrack', () => s.prev()],
      ['seekbackward', () => s.seek(Math.max(0, usePlayer.getState().position - 10))],
      ['seekforward', () => s.seek(usePlayer.getState().position + 10)],
      ['seekto', (details) => details.seekTime != null && s.seek(details.seekTime)],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* unsupported action on this browser */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  // ── keyboard ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      /**
       * A HELD KEY IS ONE PRESS — except where holding IS the gesture.
       *
       * Windows repeats a held key about thirty times a second. Held on Space
       * that is thirty play/pauses a second, each one a store write and a
       * re-render, and React eventually gave up mid-way with "Maximum update
       * depth exceeded" — reported from the live site as a crash, with forty
       * alternating play/pause events 38ms apart behind it. Scrubbing and
       * volume are the only shortcuts where repeat is the point; everything
       * else acts once per press, which is what every other player does.
       */
      if (event.repeat && !actsOnRepeat(event.key)) return;

      // Media keys FIRST, before the text-field guard: some browsers deliver the
      // hardware prev/play/next keys (F7/F8/F9 on a laptop) as ordinary key
      // events named like this, rather than through the MediaSession handlers.
      // On the OSes that DO route them to MediaSession, those handlers fire and
      // these never do — so this is a harmless second path, not a duplicate.
      // (Where the OS forwards none of them to the page — macOS Chrome sends
      // only play/pause — nothing here can help; the keys never reach the tab.)
      if (event.key === 'MediaTrackNext') {
        usePlayer.getState().next();
        return;
      }
      if (event.key === 'MediaTrackPrevious') {
        usePlayer.getState().prev();
        return;
      }
      if (event.key === 'MediaPlayPause') {
        usePlayer.getState().toggle();
        return;
      }
      // The laptop media row (F7/F8/F9) — prev / play-pause / next — when the OS
      // hands them to the page as plain function keys rather than as the
      // `Media*` keys above or through MediaSession (which is what happens on
      // Chrome/Windows and some Linux setups, and whenever the video iframe has
      // taken focus so the OS-level media routing bypasses this tab). Only while
      // something is loaded, so the F-keys keep their normal meaning otherwise.
      if (event.key === 'F7' || event.key === 'F8' || event.key === 'F9') {
        const st = usePlayer.getState();
        if (!st.tracks.length) return;
        event.preventDefault();
        if (event.key === 'F7') st.prev();
        else if (event.key === 'F8') st.toggle();
        else st.next();
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) {
        return;
      }

      const s = usePlayer.getState();
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      // Panel keys work even on the empty screen.
      if (!mod && !event.altKey) {
        if (key === 'escape') {
          // Panels first, then theater mode — closest layer wins.
          if (s.queueOpen || s.libraryOpen) s.set({ queueOpen: false, libraryOpen: false });
          else if (s.videoMode) s.toggleVideoMode();
          return;
        }
        if (key === 'v' && s.tracks.length) {
          s.toggleVideoMode();
          return;
        }
        if (key === '/') {
          event.preventDefault();
          s.set({ libraryOpen: true, queueOpen: false });
          // The panel focuses its close button on open; land on the field after.
          window.setTimeout(() => {
            document
              .querySelector<HTMLInputElement>('input[aria-label="Playlist link"]')
              ?.focus();
          }, 90);
          return;
        }
        if (key === 'b') {
          s.set({ libraryOpen: !s.libraryOpen, queueOpen: false });
          return;
        }
        if (key === 'q') {
          s.set({ queueOpen: !s.queueOpen, libraryOpen: false });
          return;
        }
      }

      if (!s.tracks.length) return;
      const end = s.duration > 0 ? s.duration : Number.POSITIVE_INFINITY;

      // ⌘/Ctrl + arrows change track, Spotify-style. Every other browser
      // shortcut is left alone.
      if (mod) {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          s.next();
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          s.prev();
        }
        return;
      }
      if (event.altKey) return;

      // 0–9 → jump to that tenth of the track.
      if (/^[0-9]$/.test(event.key) && s.duration > 0) {
        s.seek((Number(event.key) / 10) * s.duration);
        return;
      }

      switch (key) {
        case ' ':
        case 'k':
          event.preventDefault(); // Space would scroll the page
          s.toggle();
          break;
        case 'arrowright':
          event.preventDefault();
          s.seek(Math.min(end, s.position + 5));
          break;
        case 'arrowleft':
          event.preventDefault();
          s.seek(Math.max(0, s.position - 5));
          break;
        case 'l':
          s.seek(Math.min(end, s.position + 10));
          break;
        case 'j':
          s.seek(Math.max(0, s.position - 10));
          break;
        case 'arrowup':
          event.preventDefault();
          s.setVolume(s.volume + 5);
          break;
        case 'arrowdown':
          event.preventDefault();
          s.setVolume(s.volume - 5);
          break;
        case 'home':
          event.preventDefault();
          s.seek(0);
          break;
        case 'end':
          event.preventDefault();
          if (s.duration > 0) s.seek(Math.max(0, s.duration - 1));
          break;
        case 'n':
          s.next();
          break;
        case 'p':
          s.prev();
          break;
        case 's':
          s.toggleShuffle();
          break;
        case 'r':
          s.toggleRepeat();
          break;
        case 'm':
          s.toggleMute();
          break;
        case 'f':
          // YouTube-style: F fills the screen with the video. The stage node is
          // always mounted, so one keypress can turn on the picture and go
          // fullscreen together; F again (or Esc) leaves. Reuses the theater
          // button's exact toggle.
          event.preventDefault();
          if (fullscreenElement()) {
            void exitLandscape();
          } else if (stage.current) {
            if (!s.videoMode) s.toggleVideoMode();
            void enterLandscape(stage.current);
          }
          break;
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /**
   * The embed lives in exactly ONE place in the tree, and only the classes
   * around it change between listening and theater mode — re-parenting an
   * iframe reloads it, which would restart the track on every switch. In
   * listening mode the shell is parked off-screen rather than `display:none`,
   * because a hidden iframe gets its playback suspended by the browser.
   *
   * Theater mode is a three-row grid (header / video / controls), so each part
   * owns its own track and nothing can overlap at any viewport size. The header
   * and controls slots render `null` in listening mode rather than being
   * removed, which keeps the middle child — and therefore the iframe — in the
   * same reconciliation slot.
   */
  return (
    <div ref={slot} style={pinned || immersive ? { height: reserve } : undefined}>
    <div
      ref={stage}
      data-video={videoMode ? '' : undefined}
      // Present unless compliance mode: gates the branding-hiding zoom in
      // globals.css, so a SAFE_MODE deployment shows YouTube's plain player.
      data-clean={SAFE_MODE ? undefined : ''}
      aria-hidden={!videoMode}
      className={
        immersive
          ? /**
             * SIDEWAYS: THE PANEL IS THE SCREEN.
             *
             * `fixed`, which the rest of theater deliberately is not — see
             * CONTEXT.md §3. That rule exists because a fixed theater in
             * PORTRAIT covered the page and forced a body scroll lock, trapping
             * the reader on one screen. Rotated, being the whole screen is the
             * entire point and there is nothing else to scroll to; no scroll
             * lock is taken, and the exit button in the header is the way back.
             *
             * Opaque ground, unlike the in-flow panel: that one has no
             * background so the single <Backdrop/> runs unbroken behind it,
             * whereas this has to cover the page rather than sit on it.
             *
             * NOT the three-row stack the upright panel uses. Measured on an
             * 844x390 screen, a header row and a controls row left the picture
             * 169px of the 390 — a small video with furniture around it, which
             * is the opposite of what rotating a phone is for. So the film takes
             * the whole surface and the chrome floats over it, the way every
             * player people already use handles a full screen.
             */
            // `z-30`, and the number is load-bearing: high enough to cover
            // the page (content z-10, top bar z-20), low enough to stay UNDER
            // the sheets at z-40. At z-50 it sat over them, so Lyrics and Queue
            // opened behind the film — the tap registered, the panel slid in,
            // and nobody could see any of it. The mini bar is the only other
            // thing at z-40 and it is suppressed here anyway.
            'fixed inset-0 z-30 overflow-hidden bg-ink-900'
          : pinned
          ? /**
             * The same panel, pinned and redrawn as a bar. NOT a different
             * component: the iframe has to stay in the node it was built in,
             * because re-parenting an iframe reloads it and the video would
             * restart from the beginning on every scroll.
             *
             * `flex` rather than the three-row grid, so the picture and the
             * words sit side by side; the header row renders null here and the
             * controls row becomes the compact chrome.
             */
            'fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-white/10 bg-ink-900/95 px-3 py-2 shadow-lift backdrop-blur-xl pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5'
          : videoMode
          ? // TRANSPARENT — no background of its own, on purpose.
            //
            // It used to be an opaque `bg-ink-900` slab, from when the listening
            // screen rendered BEHIND theater and the slab hid it. It no longer
            // does: `app/page.tsx` skips that screen entirely in video mode
            // (`{!videoMode && …}`), so the only thing the slab covered was the
            // ambient <Backdrop/> — and covering it just here left a visible
            // seam where the flat panel met the lit backdrop behind the top bar.
            // With no background the one Backdrop runs unbroken top to bottom,
            // exactly as it does in listening mode. The video is its own opaque
            // black box and the controls sit in their glass card, so nothing
            // here needs a slab to stay legible.
            /**
             * The explicit `grid-cols-[minmax(0,1fr)]` is load-bearing. Without
             * a declared column, the single implicit one is sized `auto`, which
             * a grid item can stretch past the container: the header's title
             * uses `truncate`, and `white-space: nowrap` makes its min-content
             * width the WHOLE untruncated string. The item then refused to
             * shrink, widened the column, and pushed itself and the video past
             * the viewport, where `overflow-hidden` cropped them — the trimmed
             * controls on narrower screens.
             */
            /**
             * An ordinary block in normal flow — not `fixed`, not `sticky`.
             *
             * Fixed covered the page and forced the body scroll lock. Sticky
             * kept the panel pinned to the top forever, so the page scrolled
             * behind a permanent lid. In flow it behaves like the video at the
             * top of any article: it fills the first screen, and scrolls away as
             * you move down to the rest of the page.
             *
             * No height of its own: the video sets its own size from its width,
             * so the panel is as tall as the header, the picture and the
             * controls need and not a pixel more.
             */
            // The landscape overrides buy back the vertical room the padding
            // and gaps take, which on a 390px-tall screen is most of it.
            /**
             * `z-30`, the same rule the landscape shell above follows and for
             * the same reason: above the page (content z-10, top bar z-20),
             * BELOW the sheets at z-40.
             *
             * It was z-40 — the sheets' own layer — and equal z-indexes are
             * settled by document order, which is why the library opened behind
             * the video while the queue and the lyrics opened in front of it.
             * Those two are rendered after <PlayerHost/>; the library cannot be,
             * because it is the desktop layout's LEFT COLUMN and has to come
             * before the middle one. It lost a tiebreak it should never have
             * been entered into.
             *
             * Being genuinely below every sheet, rather than merely later in
             * the document, is what makes that true for all of them at once.
             */
            'relative z-30 grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_auto] gap-3 overflow-hidden p-3 sm:gap-4 sm:p-5 landscape:max-lg:gap-1.5 landscape:max-lg:p-2'
          : /**
             * FULL SIZE, INSIDE THE VIEWPORT, AND BEHIND THE BACKDROP.
             *
             * Every way of hiding this iframe is also a signal to the browser
             * that the media inside it does not matter, and each one has cost us
             * background playback in turn:
             *   - `h-px w-px opacity-0`: media Chrome treats as invisible, so a
             *     hidden tab throttled or paused it outright.
             *   - `left: -9999px`: entirely outside the viewport, which is the
             *     condition for Chrome to throttle a cross-origin frame. It
             *     survived a plain tab switch here but not every machine —
             *     switching Spaces or occluding the window still stopped it.
             *
             * So it is now a real 320x180, fully opaque, sitting in the
             * bottom-left of the viewport where it intersects the screen like any
             * other visible element — and covered by <Backdrop/>, which is an
             * opaque `-z-10` layer across the whole window. `-z-20` puts the
             * player behind it: invisible to the listener, ordinary to the
             * browser. No collapsing, no transparency, no `display: none`, and
             * nothing off-screen.
             */
            'pointer-events-none fixed -z-20 h-[180px] w-[320px]'
      }
      // Inline so nothing in the stylesheet pipeline can drop it, and so theater
      // mode simply omits it.
      style={videoMode ? undefined : { left: 0, bottom: 0 }}
    >
      {/*
        THE TAP TARGET, and the reason the picture is `pointer-events-none`.
        
        Two problems with one answer. YouTube paints its own play/pause button
        and wordmark over the frame the instant a pointer touches it, and that
        chrome is not ours to style or suppress — the only way to stop it is to
        keep the pointer off the embed entirely. But the picture is also the
        thing you tap to hide the controls.
        
        So the embed never receives the tap: this transparent layer sits over it
        and takes them instead. Below the chrome in the stack (z-5 against
        z-10), so the buttons still get their own taps; above the film, so
        everywhere else toggles.
      */}
      {immersive && <VideoTapLayer onTap={() => setChrome((on) => !on)} />}

      {/*
        A real centre play/pause, shown with the rest of the chrome. The tap
        layer below toggles the chrome, not playback, so a tap in the middle of
        the frame did nothing to the sound — only the bar at the bottom worked.
        This sits ABOVE that layer (z-10) so its own tap pauses/plays; tapping
        anywhere else still hides the controls. No embed/reconcile change — it
        calls the same toggle the bottom button does.
      */}
      {immersive && chrome && (
        <button
          type="button"
          onClick={() => usePlayer.getState().toggle()}
          aria-label={playing ? 'Pause' : 'Play'}
          className="absolute left-1/2 top-1/2 z-10 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-cream-50 ring-1 ring-white/15 backdrop-blur transition hover:bg-black/55 active:scale-95"
        >
          {playing ? (
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden>
              <path d="M8 5h3v14H8zM13 5h3v14h-3z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-7 w-7 translate-x-[1px]" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>
      )}

      {/*
        `contents` when upright, so the wrapper vanishes for layout and the
        header is the grid's own first row exactly as before. Sideways it
        becomes a floating band, with a gradient so a title stays readable over
        a bright frame, and side padding that clears a rotated phone's notch.
      */}
      {videoMode && !pinned ? (
        <div
          className={
            immersive
              ? `absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-ink-900/90 via-ink-900/50 to-transparent pb-8 pt-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] transition-opacity duration-200 ${
                  chrome ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`
              : 'contents'
          }
        >
          <TheaterHeader
            stage={stage}
            onExit={
              immersive
                ? isFullscreen
                  ? () => void exitLandscape()
                  : () => setEscaped(true)
                : undefined
            }
          />
        </div>
      ) : null}

      <div
        className={
          videoMode
            ? pinned
              ? 'shrink-0'
              : immersive
                ? 'absolute inset-0 flex items-center justify-center'
                : 'flex min-h-0 items-center justify-center'
            : ''
        }
      >
        <div
          className={
            videoMode
              ? `relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-white/10 ${
                  immersive
                    ? // Height-led, capped in width: the picture takes the whole
                      // middle row, and `max-w-full` pulls it back in on a screen
                      // too narrow for 16:9 at that height rather than letting it
                      // run off the sides.
                      //
                      // `pointer-events-none` for the same reason as the mini
                      // bar: a pointer on the embed summons YouTube's own
                      // play/pause button and wordmark over the frame. The
                      // transparent layer above takes every tap instead.
                      'pointer-events-none h-full w-auto max-h-full max-w-full'
                    : pinned
                    ? /**
                       * `pointer-events-none` is the point of this line.
                       *
                       * YouTube draws its own chrome over the picture whenever
                       * a pointer is on it — a big centre button and a "Watch
                       * on YouTube" wordmark. That chrome does not scale down
                       * with the box, so on a 104px thumbnail it covers the
                       * whole frame and the bar looks broken.
                       *
                       * Nothing is lost by making it untouchable: every control
                       * for this video is in the bar beside it, and a click on
                       * the picture only ever toggled play — which the button
                       * next to it does, without the branding.
                       */
                      'pointer-events-none w-[104px] sm:w-[128px]'
                    : // `relative` anchors the tap layer below, which covers the
                      // iframe so YouTube's own play button and video-title
                      // wordmark never surface (they appear the instant a pointer
                      // reaches the embed) — and adds double-tap-to-seek.
                      `relative rounded-2xl shadow-art ${VIDEO_SIZE_CLASS[videoSize] ?? VIDEO_SIZE_CLASS.large}`
                }`
              : ''
          }
        >
          {/*
            THE IFRAME API REPLACES THE ELEMENT IT IS GIVEN, so the mount must
            not be a node React is holding on to. React keeps a reference to
            every DOM node it creates; when it later deletes this subtree it
            calls `parent.removeChild(thatDiv)` — and the parent's child is now
            YouTube's iframe, not the div. That throws NotFoundError from deep
            inside React's commit phase, which takes the WHOLE PAGE to the error
            boundary in the middle of a playlist (seen in production on 22 Oct
            2026, after two hours of uninterrupted playback).

            So the wrapper is rendered EMPTY and the mount is appended to it by
            `attachMount` below. React is given no `children` and no
            `dangerouslySetInnerHTML` for this node, which is the only way it
            never writes to its contents.

            `dangerouslySetInnerHTML={{ __html: '<div id=...>' }}` was the first
            attempt at that and is the bug this replaced. React re-applied it on
            commits where the string had not changed at all, and each write blew
            the embed away mid-song:

              9104  el#1  had="<iframe id=\"mehfil-player-mount\" ...>"
                          sets="<div id=\"mehfil-player-mount\"></div>"

            `ensurePlayer` then rebuilt the player `GRACE_MS` later, YouTube put
            its iframe back, the next commit wiped it again — an 8-second loop in
            which the position never left 0 and no song ever played. Measured on
            the live site, 2 Nov 2026.

            `contents` keeps the wrapper out of layout, so the player still
            sizes itself against the stage above rather than against a new box.
          */}
          <div className="contents" ref={attachMount} />
          {/*
            YOUTUBE'S OWN PLAY BUTTON AND WORDMARK, COVERED.

            A paused or cued embed paints a large play button, the video's
            title and a "YouTube" wordmark across the frame. `controls: 0` and
            `pointer-events-none` deal with the chrome that hover summons;
            neither touches this one, and there is no player parameter that
            does — it is a condition of using the embed at all. In the pinned
            mini bar, where the frame is 104px wide, that chrome does not scale
            down with it and covers the picture completely.

            So the picture is covered while it is not playing: the song's own
            artwork, the same source and order the rest of the app draws. It
            leaves on the first frame of playback, which is the only time
            anyone wants to see the video anyway.
          */}
          {videoMode && !playing && current && (
            <div className="pointer-events-none absolute inset-0 z-[2] overflow-hidden bg-ink-900">
              <Artwork
                track={current}
                listArt={coverArt}
                className="h-full w-full object-cover"
                width={480}
                height={270}
                eager
                fallback={<div className="h-full w-full bg-ink-800" />}
              />
            </div>
          )}
          {videoMode && !immersive && !pinned && (
            <VideoTapLayer onTap={() => usePlayer.getState().toggle()} />
          )}
        </div>
      </div>

      {videoMode ? (
        pinned ? (
          <TheaterMiniChrome />
        ) : (
          <div
            className={
              immersive
                ? `absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-ink-900/90 via-ink-900/50 to-transparent px-2 pt-8 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] transition-opacity duration-200 ${
                    chrome ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`
                : 'contents'
            }
          >
            <TheaterControls />
          </div>
        )
      ) : null}
    </div>
    </div>
  );
}

/**
 * Registers the offline shell worker. Production only — in dev it would serve
 * a cached copy of a chunk the dev server has already rebuilt, which shows up
 * as a ChunkLoadError that survives a refresh.
 *
 * Deliberately after first paint: registration competes with the fonts and the
 * player for the same connection, and it has nothing to do with this load.
 */
function registerServiceWorker() {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;

  const start = () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        /**
         * UPDATES, FOR AN INSTALLED APP. A deploy ships a new worker; it installs
         * behind the open window and takes over on the NEXT open (see sw.js on
         * why not mid-session). A desktop app window can stay open for days, so
         * say so once, the moment the new build is ready — reload, or close and
         * reopen, and it is the new version. `controller` distinguishes an update
         * from the very first install, which needs no announcement.
         */
        const announce = () => window.dispatchEvent(new Event(UPDATE_READY_EVENT));

        // Already waiting when this page loaded — a previous visit installed it
        // and nothing has reloaded since. No `updatefound` will fire for that.
        if (reg.waiting && navigator.serviceWorker.controller) announce();

        reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          if (!next || !navigator.serviceWorker.controller) return;
          next.addEventListener('statechange', () => {
            if (next.state === 'installed') announce();
          });
        });

        /**
         * ASK, RATHER THAN WAIT TO BE TOLD.
         *
         * `updatefound` only fires once the browser re-fetches /sw.js, and it
         * does that on navigation and about once a day. A tab left open for a
         * week never navigates, so the one case this whole thing exists for —
         * a window that has been open far longer than the site has stood still
         * — was the case it could not see. So we check ourselves.
         *
         * On regaining focus, since that is when someone is about to use it,
         * and on a slow timer for a window that simply stays open. Throttled
         * together, because `update()` is a real network request and a tab
         * switched to twenty times an hour should not make twenty of them.
         */
        const EVERY = 30 * 60 * 1000;
        let last = Date.now();
        const check = () => {
          if (document.visibilityState !== 'visible') return;
          if (Date.now() - last < EVERY) return;
          last = Date.now();
          void reg.update().catch(() => {
            /* offline, or the check failed — the next one will do */
          });
        };
        document.addEventListener('visibilitychange', check);
        setInterval(check, EVERY);
      })
      .catch(() => {
        /* unsupported, or blocked by the user's settings — the app is unaffected */
      });
  };

  /**
   * THE `load` EVENT HAS USUALLY ALREADY HAPPENED BY NOW, and a listener added
   * after an event has fired never runs.
   *
   * This is called from a React effect, which is after hydration, which is
   * after `load` on any page that is not still fetching something. So the
   * worker was registered only when the timing happened to go the other way —
   * which is why offline gave the browser's dinosaur page, and why the same
   * build was sometimes controlled by a worker and sometimes not.
   *
   * Still deferred to `load` when the page genuinely is still loading:
   * registration competes with the fonts and the player for the same
   * connection, and it has nothing to do with this load.
   */
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

function publishPosition(position: number, duration: number) {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  if (!Number.isFinite(duration) || duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      position: Math.max(0, Math.min(position, duration)),
      // The rate the listener actually chose. Hard-coded to 1, the lock
      // screen's scrubber crept out of step with the song the moment anybody
      // used the speed control — and stayed wrong for the rest of the track.
      playbackRate: usePlayer.getState().rate || 1,
    });
  } catch {
    /* Firefox throws on some combinations */
  }
}

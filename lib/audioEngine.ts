import { PLAYER_STATE } from '@/lib/yt';
import { reachedEnd } from '@/lib/trackEnd';
import { startOnReady } from '@/lib/startOnReady';

/**
 * A real-audio playback engine, shaped like the bit of the YouTube IFrame
 * player the app actually drives.
 *
 * WHY THIS EXISTS. YouTube's embedded player refuses to play music while a
 * phone is backgrounded or its screen is off — that is the thing they sell as
 * Premium, enforced inside their player, and no site that plays THROUGH their
 * player can lift it. A plain `<audio>` element has no such rule: the phone
 * treats it like any podcast app and keeps playing with the screen closed, and
 * the OS lock-screen controls drive it through the Media Session API.
 *
 * The catch is that `<audio>` needs a real audio URL, and YouTube does not hand
 * those out. So this engine plays a URL resolved by `/api/stream`, which asks a
 * SELF-HOSTED extraction service (cobalt) that the operator runs and points at
 * with `NEXT_PUBLIC_STREAM_ENDPOINT`. With nothing configured, none of this is
 * reachable and the app stays on the embed exactly as before — see
 * `chooseEngine` in lib/actions.
 *
 * It deliberately mimics `YT.Player` for the methods the app calls, so the
 * reconcile loop, the transport, the progress ticks and the media-session
 * wiring all drive it unchanged. Everything to do with a *playlist* is a no-op:
 * an imported queue is always `mode: 'virtual'`, where the running order is
 * ours and the player only ever holds one track at a time.
 */

/** What `state.player` looks like when the audio engine is in use. */
export type AudioEngine = ReturnType<typeof createAudioEngine>;

/** True for an audio engine, false/undefined for a real YT.Player. */
export function isAudioEngine(player: unknown): player is AudioEngine {
  return !!player && (player as { isAudioEngine?: boolean }).isAudioEngine === true;
}

type Options = {
  /** Where `/api/stream` lives — the src the element loads, given a video id. */
  streamUrl: (videoId: string) => string;
  /** Fires with a PLAYER_STATE code, exactly as the embed's onStateChange does. */
  onState: (code: number) => void;
  /** Fires on a fatal load/playback error, mirroring the embed's onError. */
  onError: (code: number) => void;
  /**
   * How long the VIDEO for this id runs, when the queue knows. Used to check
   * that what actually loaded is the same recording — see the
   * `loadedmetadata` handler.
   */
  expected: (videoId: string) => number | undefined;
  volume: number;
  muted: boolean;
};

export function createAudioEngine(opts: Options) {
  const el = document.createElement('audio');
  el.preload = 'auto';
  // NO `crossOrigin`: plain playback never needs it, and setting it would
  // REQUIRE the media host to send `Access-Control-Allow-Origin` — which a
  // cobalt tunnel does not — turning every track into a silent CORS failure.
  el.volume = Math.max(0, Math.min(1, opts.volume / 100));
  el.muted = opts.muted;

  let currentId = '';
  /**
   * The id we are meant to be playing. A stream URL can resolve slowly, and a
   * quick next/next would otherwise let an earlier track's `canplay` win the
   * race and start over the top of the one the listener actually wants.
   */
  let wantId = '';
  let started = false;
  /**
   * THE LISTENER'S LAST WORD, WHICH A FINISHED LOAD MUST NOT OVERRULE.
   *
   * A source resolves asynchronously and the transport stays live the whole
   * time — `playing` is still true across a track switch, so the button says
   * pause and pressing it means it. The load then landed on a `canplay` that
   * replayed the autoplay it STARTED with, and the song played anyway. So the
   * flag is read when the source is ready, not captured when it was asked for.
   */
  let wantPlaying = false;
  /**
   * ENDED must fire exactly once per track. The native `ended` event is the
   * normal trigger, but a streamed/redirected source behind a locked screen
   * does not always deliver it — the element simply stops at the end with no
   * event — and the queue then sits paused on a finished song forever (the
   * "it doesn't play the next one automatically" bug). The `timeupdate`
   * watchdog below is the backstop; this flag keeps the two from double-firing.
   */
  let endedFired = false;
  /**
   * TRUE from the moment a track starts loading until the NEXT one is actually
   * playing. Swapping the source on a still-playing element makes it fire a
   * `pause` — and so does pausing the old track to end it — and either, if
   * forwarded, tells the queue the LISTENER stopped. That set `playing` false on
   * the freshly-started next song, and a backgrounded page's throttled reconcile
   * loop could not clear it: the next song played about a second and then sat
   * paused until the page was reopened. The guard spans the whole handover
   * (unlike `endedFired`, which resets per track) and lifts only when real sound
   * comes out again, so a genuine pause once playing is still heard.
   */
  let settling = false;
  /**
   * Network retries spent on the CURRENT track, reset the moment sound comes
   * out again. A phone on a weak signal drops packets mid-song; the browser
   * fires `error` with MEDIA_ERR_NETWORK and, left alone, the queue treats that
   * as an unplayable track and skips — the song stopping in the middle. So a
   * network (or transient decode) error reloads the SAME track and resumes from
   * where it stopped, giving up only after it truly cannot come back.
   */
  let retries = 0;
  const MAX_RETRIES = 4;
  /**
   * A timer set to fire at the exact END of the current track. THE ONE BACKSTOP
   * THAT SURVIVES A LOCKED SCREEN. The native `ended` event is unreliable for a
   * streamed source behind a lock, and the `timeupdate` watchdog below stops
   * getting events at all when the tab is backgrounded — so on a locked phone
   * the song finished and the queue sat there. A page that is playing audio is
   * exempt from background-timer freezing, so a single long `setTimeout` still
   * fires (within about a second of its target) with no `timeupdate` ticks at
   * all. Re-armed whenever playback starts or the position jumps.
   */
  let endTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * A hard ceiling on getting the CURRENT track to a playable state. `/api/stream`
   * answers in well under a second and a live CDN URL starts almost at once —
   * but a stale/expired JioSaavn redirect or a dead tunnel can leave the element
   * fetching forever, firing neither `canplay` nor `error`. Without this the
   * player sat at 0:00 with no way out (the "waited five minutes and nothing
   * played" report). When it fires, the track is reported unplayable — the same
   * bucket a `error` lands in — so the queue hands it to the YouTube embed.
   */
  let loadTimer: ReturnType<typeof setTimeout> | undefined;
  const LOAD_TIMEOUT_MS = 12_000;
  function clearLoadTimer() {
    if (loadTimer !== undefined) {
      clearTimeout(loadTimer);
      loadTimer = undefined;
    }
  }

  const emit = (code: number) => opts.onState(code);

  /**
   * THE LAST CHECK THAT THE SOUND MATCHES THE PICTURE.
   *
   * Everything before this compares TITLES, and a cover shares its title with
   * the song — that is what makes it a cover. Here the file is open and its
   * real length is known, so it can be held against the video's: eleven
   * seconds against three minutes is not the same recording, whatever it is
   * called.
   *
   * Reported as the ordinary unplayable error, which hands the track to the
   * embed. That plays the video's own sound, so the two cannot disagree.
   */
  el.addEventListener('loadedmetadata', () => {
    const want = opts.expected(currentId);
    const got = el.duration;
    if (!want || !Number.isFinite(got) || got <= 0) return;
    /**
     * A BACKSTOP, NOT THE JUDGE. It used to be the judge, at the video's own
     * tolerance, and it was deciding with less than the server had.
     *
     * `/api/stream` is told the video's length and refuses anything out of
     * tolerance — unless the video names the film the recording comes from,
     * which is how a 373s album track is allowed to answer a 186s film cut of
     * the same song. Re-running the same arithmetic here, without knowing any
     * of that, threw the good case away with the bad: ten of twenty-five songs
     * in one real mix lost background playback to it.
     *
     * What is left is the case the server cannot see: the CDN serving
     * something else entirely. Half or double the length is not an edit of
     * anything; it is a different file.
     */
    if (got > want * 0.4 && got < want * 2.6) return;
    wantId = ''; // stop the pending canplay from starting the wrong recording
    opts.onError(150);
  });

  el.addEventListener('playing', () => {
    retries = 0; // sound is out — the network is back
    settling = false; // the handover is complete: this track is really playing
    clearLoadTimer(); // it started — the load ceiling no longer applies
    armEndTimer(); // schedule the end from here, so a lock cannot miss it
    emit(PLAYER_STATE.PLAYING);
  });
  el.addEventListener('pause', () => {
    // A paused track must not auto-advance; the end timer is re-armed the moment
    // it plays again.
    clearEndTimer();
    // The pause the element fires as it ends is not a real pause — ENDED covers
    // it — and neither is the one that fires while a new track is being swapped
    // in (`settling`). Forwarding either makes the queue think the listener
    // stopped, which on the next song read as "plays a second then freezes".
    if (!el.ended && !settling) emit(PLAYER_STATE.PAUSED);
  });
  // `waiting` (ran out of buffer) and `stalled` (fetch produced nothing) both
  // mean "wait, do not skip" — surface them as buffering so the UI shows a
  // spinner rather than a dead play button, and the element resumes itself.
  el.addEventListener('waiting', () => emit(PLAYER_STATE.BUFFERING));
  el.addEventListener('stalled', () => emit(PLAYER_STATE.BUFFERING));

  const fireEndedOnce = () => {
    if (endedFired) return;
    endedFired = true;
    clearEndTimer();
    // Enter the handover: the next track's `load()` is about to swap the source
    // on this still-playing element, and the resulting pause must not be read as
    // the listener stopping. Cleared when the next track actually plays.
    settling = true;
    emit(PLAYER_STATE.ENDED);
  };
  el.addEventListener('ended', fireEndedOnce);

  function clearEndTimer() {
    if (endTimer !== undefined) {
      clearTimeout(endTimer);
      endTimer = undefined;
    }
  }

  /**
   * Schedule ENDED for the moment this track runs out. The end is the element's
   * own finite duration, or the length the queue passed in for this id when the
   * stream is served without one — the same end `reachedEnd` uses. Re-armed on
   * every `playing`/`seeked`/`durationchange`, so a mid-track stall-then-resume
   * or a seek resets it to the real remaining time. Never while paused.
   */
  function armEndTimer() {
    clearEndTimer();
    if (el.paused || endedFired) return;
    const d = el.duration;
    const end = Number.isFinite(d) && d > 0 ? d : opts.expected(currentId);
    if (!end || end <= 0) return; // unknown length: timeupdate/ended still cover it
    const rate = el.playbackRate || 1;
    const remaining = (end - el.currentTime) / rate;
    if (!Number.isFinite(remaining)) return;
    // 300ms past the end: inaudible, and it lands after the last sample rather
    // than clipping it. A backgrounded timer may fire up to ~1s late, which is
    // fine — the track has truly finished by then.
    endTimer = setTimeout(fireEndedOnce, Math.max(0, remaining * 1000 + 300));
  }

  // Position jumped or the real length arrived after playback began — recompute.
  el.addEventListener('seeked', armEndTimer);
  el.addEventListener('durationchange', armEndTimer);
  el.addEventListener('ratechange', armEndTimer);

  /**
   * BACKSTOP FOR A MISSING `ended`. The end of the track is known — either the
   * element's own finite duration, or the length the queue passed in for this
   * id (`expected`) when the stream is served without one. When playback
   * reaches it, advance, even if the browser never fired `ended`. 0.35s early
   * is inaudible and lands safely before the point where a backgrounded stream
   * tends to stall silently. A seek toward the end can only trip this AT the
   * end, which is what a seek-to-end should do anyway.
   */
  el.addEventListener('timeupdate', () => {
    if (endedFired) return;
    if (reachedEnd(el.duration, opts.expected(currentId), el.currentTime)) fireEndedOnce();
  });
  el.addEventListener('error', () => {
    clearLoadTimer(); // the error path decides this track's fate now
    const code = el.error?.code;
    // MEDIA_ERR_NETWORK (2) and MEDIA_ERR_DECODE (3) are the recoverable ones —
    // a blip, not a bad file. Reload the same track (which also re-resolves a
    // fresh CDN URL, curing an expired one) and resume from the same second.
    // MEDIA_ERR_SRC_NOT_SUPPORTED (4) is a genuinely unplayable source; give up
    // straight away rather than reload a URL that will never work.
    const recoverable = code === 2 || code === 3;
    if (recoverable && currentId && wantId === currentId && retries < MAX_RETRIES) {
      retries += 1;
      const resumeAt = el.currentTime || 0;
      emit(PLAYER_STATE.BUFFERING);
      el.src = opts.streamUrl(currentId);
      el.load();
      // The retry can hang exactly as the first load can, so it gets the same
      // ceiling — otherwise a stall that keeps re-resolving to a dead URL sits
      // forever between error and canplay.
      clearLoadTimer();
      const retryId = currentId;
      loadTimer = setTimeout(() => {
        if (wantId === retryId) opts.onError(150);
      }, LOAD_TIMEOUT_MS);
      const onReady = () => {
        clearLoadTimer();
        el.removeEventListener('canplay', onReady);
        if (wantId !== currentId) return; // skipped away while retrying
        if (resumeAt > 0) {
          try {
            el.currentTime = resumeAt;
          } catch {
            /* not seekable yet; playback just starts from the top of the retry */
          }
        }
        // Seek first, start second: a listener who paused mid-retry keeps
        // their place and gets it back on the next press, instead of the
        // track silently rewinding to zero.
        if (startOnReady({ wantId, readyId: currentId, wantPlaying })) {
          void el.play().catch(() => {});
        }
      };
      el.addEventListener('canplay', onReady);
      return;
    }
    // Out of retries or an unplayable source → the same bucket the embed's 150
    // lands in, so the queue's retry/skip path handles it identically.
    opts.onError(150);
  });

  const load = (id: string, autoplay: boolean) => {
    wantId = id;
    wantPlaying = autoplay;
    currentId = id;
    started = false;
    endedFired = false;
    clearEndTimer(); // the old track's end is no longer ours to fire
    clearLoadTimer(); // and the old track's load ceiling
    // Swapping the source pauses the old track; that pause is part of the
    // handover, not a stop. Held until the new track's `playing` fires.
    settling = true;
    retries = 0;
    emit(PLAYER_STATE.BUFFERING);
    el.src = opts.streamUrl(id);
    el.load();
    // Silent-hang ceiling: neither `canplay` nor `error` in this long means the
    // source is stuck (a stale CDN redirect, a dead tunnel) — report it
    // unplayable so the track falls back to the embed. `canplay` and `error`
    // both clear it; a real autoplay block still fired `canplay`, so this never
    // punishes a track that is merely waiting for a gesture.
    loadTimer = setTimeout(() => {
      if (wantId === id) opts.onError(150);
    }, LOAD_TIMEOUT_MS);
    const onReady = () => {
      clearLoadTimer();
      el.removeEventListener('canplay', onReady);
      if (!startOnReady({ wantId, readyId: id, wantPlaying })) return;
      void el.play().catch(() => {});
    };
    el.addEventListener('canplay', onReady);
  };

  return {
    isAudioEngine: true as const,
    el,

    loadVideoById: (id: string) => load(id, true),
    cueVideoById: (id: string) => load(id, false),

    playVideo: () => {
      started = true;
      wantPlaying = true;
      void el.play().catch(() => {});
    },
    pauseVideo: () => {
      wantPlaying = false;
      el.pause();
    },
    stopVideo: () => {
      wantPlaying = false;
      settling = false;
      clearEndTimer();
      clearLoadTimer();
      el.pause();
      // Empty the buffer so a backgrounded element is not holding a stream.
      el.removeAttribute('src');
      el.load();
    },
    seekTo: (seconds: number) => {
      try {
        el.currentTime = seconds;
      } catch {
        /* not seekable yet; the next canplay makes it so */
      }
    },

    getCurrentTime: () => el.currentTime || 0,
    getDuration: () => (Number.isFinite(el.duration) ? el.duration : 0),
    getPlayerState: () => {
      if (el.ended) return PLAYER_STATE.ENDED;
      if (!started && !el.currentTime) return el.src ? PLAYER_STATE.CUED : PLAYER_STATE.UNSTARTED;
      if (el.paused) return PLAYER_STATE.PAUSED;
      // `readyState < HAVE_FUTURE_DATA` while not paused means it is stalled
      // fetching more — the embed calls that BUFFERING and so do we.
      if (el.readyState < 3) return PLAYER_STATE.BUFFERING;
      return PLAYER_STATE.PLAYING;
    },
    getVideoData: () => ({ video_id: currentId }),
    getVideoLoadedFraction: () => {
      const d = el.duration;
      if (!Number.isFinite(d) || d <= 0 || !el.buffered.length) return 0;
      return Math.min(1, el.buffered.end(el.buffered.length - 1) / d);
    },
    getPlaybackQuality: () => 'audio',

    setVolume: (v: number) => {
      el.volume = Math.max(0, Math.min(1, v / 100));
    },
    mute: () => {
      el.muted = true;
    },
    unMute: () => {
      el.muted = false;
    },
    setPlaybackRate: (r: number) => {
      el.playbackRate = r;
    },

    // Playlist surface — inert. A virtual queue owns its own order; the engine
    // never holds more than the one track it was handed.
    getPlaylist: () => null,
    setLoop: () => {},
    setShuffle: () => {},
    loadPlaylist: () => {},
    cuePlaylist: () => {},
    playVideoAt: () => {},
    nextVideo: () => {},
    previousVideo: () => {},

    destroy: () => {
      try {
        clearEndTimer();
        el.pause();
        el.removeAttribute('src');
        el.load();
        el.remove();
      } catch {
        /* already gone */
      }
    },
  };
}

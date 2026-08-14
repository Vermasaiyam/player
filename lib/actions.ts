import { usePlayer, type Track } from '@/store/player';
import { fetchMeta } from '@/lib/meta';
import { caps } from '@/lib/device';
import { record, recordOurs, stateName } from '@/lib/diagnostics';
import { track as logEvent } from '@/lib/firebase';
import { apiFetch } from '@/lib/responseCipher';
import { prefetchQueries, resolveQuery, trackQuery } from '@/lib/resolveClient';
import { parseSpotify } from '@/lib/spotify';
import {
  EMBED_TRACK_LIMIT,
  MOUNT_ID,
  PLAYER_STATE,
  explainBadLink,
  isRadioList,
  loadIframeApi,
  parsePlaylistId,
  parseVideoId,
} from '@/lib/yt';

/**
 * The playback engine: everything that spans the store and the live embed.
 *
 * The player is created on first load, never at boot — an embed built without
 * content sits at `/embed/` and never reports ready, and a phone on 3G should
 * not pay for an iframe it may never use.
 */

let creating: Promise<void> | null = null;
let metaAbort: AbortController | null = null;
let errorStreak = 0;
let qualityPinnedFor: string | null = null;

/**
 * Pins the stream to 144p — at most ONCE per video, and only when we are
 * audio-only on a slow connection.
 *
 * Calling `setPlaybackQuality` mid-playback makes the player re-request the
 * stream, so doing it on every PLAYING event (which is what an earlier version
 * did) drives a refetch/stall loop: the track stops a couple of seconds in and
 * the network log fills with repeated `videoplayback` requests. In audio-only
 * mode the embed is 320x180 anyway, so YouTube already picks a small rendition
 * on its own and this is only a nudge for genuinely bad connections.
 */
function pinQuality(player: YT.Player): void {
  if (usePlayer.getState().videoMode || !caps().slowNetwork) return;
  const id = player.getVideoData?.()?.video_id ?? null;
  if (!id || id === qualityPinnedFor) return;
  qualityPinnedFor = id;
  try {
    // 'tiny' (144p) is a real level the published typings omit.
    player.setPlaybackQuality('tiny' as YT.SuggestedVideoQuality);
  } catch {
    /* quality hints are advisory */
  }
}

/**
 * Worst to best. `setPlaybackQuality` only honours a level the current video
 * actually offers, so we walk this ladder rather than guessing a number.
 */
const QUALITY_LADDER = ['tiny', 'small', 'medium', 'large', 'hd720', 'hd1080'] as const;

/** Degradation state, reset per video by `resetQualityAdaptation`. */
let degradeSteps = 0;
let lastDegradeAt = 0;
let degradeVideoId: string | null = null;

/**
 * Steps the stream down one rung after repeated stalling.
 *
 * THE CONSTRAINT THAT SHAPES ALL OF THIS: calling `setPlaybackQuality` makes the
 * player re-request the stream. An earlier version of this app called it on
 * every PLAYING event and produced exactly the bug being solved here — playback
 * died a couple of seconds in, over and over, with the network log full of
 * repeated `videoplayback` requests. So a degrade is genuinely expensive: it
 * costs a rebuffer to (maybe) prevent future ones.
 *
 * Hence the limits, none of which are arbitrary:
 *   - at most 2 steps per video, so it settles instead of walking to the floor
 *   - at least 20s apart, so one bad patch of network cannot chain them
 *   - never when the listener has chosen a quality by hand; that is their call
 *   - only downwards, and never automatically back up, because stepping up on a
 *     recovering connection is how you build the loop back in by hand
 *
 * Returns the level applied, or null if it declined — the caller logs it.
 */
export function degradeQuality(): string | null {
  const state = usePlayer.getState();
  const player = state.player;
  if (!player?.setPlaybackQuality) return null;

  // An explicit choice from the Settings panel outranks anything automatic.
  if (state.quality && state.quality !== 'auto') return null;

  const videoId = player.getVideoData?.()?.video_id ?? null;
  if (videoId && videoId !== degradeVideoId) {
    degradeVideoId = videoId;
    degradeSteps = 0;
    lastDegradeAt = 0;
  }

  if (degradeSteps >= 2) return null;
  const now = Date.now();
  if (now - lastDegradeAt < 20_000) return null;

  // Only levels this video really offers, ordered worst to best.
  const offered = QUALITY_LADDER.filter((level) =>
    (player.getAvailableQualityLevels?.() ?? []).includes(level as YT.SuggestedVideoQuality),
  );
  if (offered.length < 2) return null; // nothing below where we already are

  let current: string;
  try {
    current = (player.getPlaybackQuality?.() as string) ?? 'auto';
  } catch {
    return null;
  }

  const at = offered.indexOf(current as (typeof QUALITY_LADDER)[number]);
  // Unknown current level: start one below the top rather than jump to 144p.
  const target = at > 0 ? offered[at - 1] : offered[Math.max(0, offered.length - 2)];
  if (!target || target === current) return null;

  try {
    player.setPlaybackQuality(target as YT.SuggestedVideoQuality);
  } catch {
    return null; // quality hints are advisory
  }

  degradeSteps += 1;
  lastDegradeAt = now;
  // Marked as ours: a degrade re-requests the stream, so the rebuffer that
  // follows is expected and must not read as a fresh fault in the trace.
  recordOurs('quality:degrade', { from: current, to: target, step: degradeSteps });
  return target;
}

// ── playlist sync ───────────────────────────────────────────────────────────

/** Pulls the loaded playlist out of the player and fills in titles. */
export function syncPlaylist(): void {
  const { player, tracks: current, listId, mode, set } = usePlayer.getState();
  // A virtual queue is ours, not the player's — reading its (empty) playlist
  // back would wipe the imported track list.
  if (mode === 'virtual' || !player?.getPlaylist) return;

  const ids = player.getPlaylist() ?? [];
  const index = player.getPlaylistIndex?.() ?? 0;
  const sameList = ids.length === current.length && ids.every((id, i) => id === current[i]?.id);

  if (ids.length && !sameList) {
    set({
      tracks: ids.map((id) => ({ id })),
      truncated: ids.length >= EMBED_TRACK_LIMIT,
      status: 'ready',
    });
    hydrateTitles(ids, listId);
  }

  if (index >= 0 && index !== usePlayer.getState().index) set({ index });
}

/** Resolves titles for the current list, patching tracks as batches land. */
function hydrateTitles(ids: string[], listId: string | null): void {
  metaAbort?.abort();
  metaAbort = new AbortController();
  void fetchMeta(
    ids,
    listId,
    (metas, listTitle) => {
      const state = usePlayer.getState();
      const patch: Partial<{ tracks: Track[]; listTitle: string }> = {
        tracks: state.tracks.map((t) => (t.id && metas[t.id] ? { ...t, ...metas[t.id] } : t)),
      };
      if (listTitle && !state.listTitle) patch.listTitle = listTitle;
      state.set(patch);
    },
    metaAbort.signal,
  );
}

/** The player knows the current title even when oEmbed failed — use it. */
function adoptVideoData(player: YT.Player): void {
  const data = player.getVideoData?.();
  if (!data?.video_id || !data.title) return;

  const state = usePlayer.getState();
  const existing = state.tracks.find((t) => t.id === data.video_id);

  // Not one of ours means an ad or a mid-roll is on screen: reporting it would
  // rewrite the queue with something the user never queued.
  if (!existing || existing.title) return;

  state.set({
    tracks: state.tracks.map((t) =>
      t.id === data.video_id ? { ...t, title: data.title, artist: data.author ?? '' } : t,
    ),
  });
}

// ── player lifecycle ────────────────────────────────────────────────────────

type Initial = {
  list: string | null;
  videoId: string | null;
  autoplay: boolean;
  /** Track to open at, 0-based. Only set when resuming a previous session. */
  index?: number;
  /** Seconds into that track to open at. Same. */
  startAt?: number;
};

/**
 * Builds the hidden nocookie embed around its first piece of content. Resolves
 * once the player object exists; `onReady` may still be pending.
 */
async function createPlayer(initial: Initial): Promise<void> {
  if (creating) return creating;

  creating = (async () => {
    const YT = await loadIframeApi();
    const mount = document.getElementById(MOUNT_ID);
    if (!mount) throw new Error('Player mount is missing.');

    const { volume, muted, shuffle, repeat } = usePlayer.getState();

    const player = new YT.Player(mount, {
      host: 'https://www.youtube-nocookie.com',
      width: '320',
      height: '180',
      // The key must be absent, not undefined — the API validates it either way.
      ...(initial.videoId ? { videoId: initial.videoId } : {}),
      playerVars: {
        autoplay: initial.autoplay ? 1 : 0,
        controls: 0,
        disablekb: 1,
        enablejsapi: 1,
        fs: 0,
        iv_load_policy: 3,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
        ...(initial.list ? { listType: 'playlist' as const, list: initial.list } : {}),
        /**
         * `start` IS a real playerVar and applies to the first video played.
         * Nudged back a second so a track resumes just before where it stopped.
         *
         * The track index is NOT set here: `index` is not a supported playerVar
         * (it only exists on cuePlaylist/loadPlaylist), so passing it was
         * silently ignored — the embed opened at track 1 and syncPlaylist then
         * overwrote our stored index with the player's real 0. It is applied in
         * onReady instead, via cuePlaylist.
         */
        ...(initial.startAt && initial.startAt > 5
          ? { start: Math.max(0, Math.floor(initial.startAt) - 1) }
          : {}),
      },
      events: {
        onReady: () => {
          usePlayer.getState().set({ player, playerReady: true });
          player.setVolume(volume);
          if (muted) player.mute();
          player.setShuffle(shuffle);
          player.setLoop(repeat === 'all');
          /**
           * Reopening part-way through a playlist. `cuePlaylist` is the only
           * API that takes an index, and it cues rather than plays — which is
           * what a restore needs, since nothing may be audible before a user
           * gesture. Done before syncPlaylist so the index it reads back is
           * already the resumed one.
           */
          if (initial.list && typeof initial.index === 'number' && initial.index > 0) {
            try {
              player.cuePlaylist({
                listType: 'playlist',
                list: initial.list,
                index: initial.index,
                startSeconds: initial.startAt && initial.startAt > 5 ? initial.startAt - 1 : 0,
              });
            } catch {
              /* resuming is a nicety — never let it break opening the list */
            }
          }

          if (initial.autoplay) player.playVideo();
          syncPlaylist();
        },
        onStateChange: (event) => onStateChange(player, event.data),
        onError: (event) => onError(event.data),
      },
    });
  })();

  try {
    await creating;
  } catch (error) {
    creating = null; // let the next attempt rebuild it
    throw error;
  }
}

/**
 * Re-asserts the chosen rate on each new track. Unlike quality, changing the
 * rate does not re-request the stream, so this is free — and because audio and
 * video are the same element, they stay in lockstep by construction.
 */
function applyRate(player: YT.Player): void {
  const { rate } = usePlayer.getState();
  try {
    if (Math.abs((player.getPlaybackRate?.() ?? 1) - rate) > 0.001) {
      player.setPlaybackRate(rate);
    }
  } catch {
    /* not fatal */
  }
}

/** Reads back what this video actually supports, so the UI offers only that. */
function captureCapabilities(player: YT.Player): void {
  const state = usePlayer.getState();
  try {
    const rates = player.getAvailablePlaybackRates?.() ?? [];
    if (rates.length && rates.join() !== state.rates.join()) state.set({ rates });

    // The player lists 'auto' among the levels; we render that as its own
    // option, so keeping it here would duplicate it.
    // ('auto' is absent from the published typings but present at runtime.)
    const qualities = (player.getAvailableQualityLevels?.() ?? []).filter(
      (q) => (q as string) !== 'auto',
    );
    if (qualities.length && qualities.join() !== state.qualities.join()) {
      state.set({ qualities });
    }
  } catch {
    /* not fatal */
  }
}

function onStateChange(player: YT.Player, state: number): void {
  const s = usePlayer.getState();

  /**
   * Every transition, with the numbers that tell a slow network apart from a
   * stall that has nothing to do with bandwidth: if `buffered * duration` is
   * already well past `at`, the data was there and something else stopped it.
   */
  try {
    record(`state:${stateName(state)}`, {
      at: Number((player.getCurrentTime?.() ?? 0).toFixed(2)),
      duration: Number((player.getDuration?.() ?? 0).toFixed(2)),
      buffered: Number((player.getVideoLoadedFraction?.() ?? 0).toFixed(3)),
      quality: player.getPlaybackQuality?.() ?? null,
      intent: s.intent,
      video: player.getVideoData?.()?.video_id ?? null,
    });
  } catch {
    /* diagnostics must never affect playback */
  }

  if (state === PLAYER_STATE.PLAYING) {
    errorStreak = 0;
    pinQuality(player);
    applyRate(player);
    captureCapabilities(player);
    s.set({ playing: true, buffering: false, duration: player.getDuration() || 0, status: 'ready' });
  } else if (state === PLAYER_STATE.PAUSED) {
    s.set({ playing: false, buffering: false });
  } else if (state === PLAYER_STATE.BUFFERING) {
    s.set({ buffering: true });
  } else if (state === PLAYER_STATE.ENDED) {
    s.set({ buffering: false });
    // Nothing advances a virtual queue but us.
    if (s.mode === 'virtual') {
      s.next();
      return;
    }
  } else if (state === PLAYER_STATE.CUED) {
    s.set({ buffering: false, status: 'ready', duration: player.getDuration() || 0 });
  }

  syncPlaylist();
  adoptVideoData(player);
}

function onError(code: number): void {
  // 2 bad id · 5 html5 · 100 removed · 101/150 embedding disabled.
  const { tracks, next, set } = usePlayer.getState();
  errorStreak += 1;
  logEvent('player_error', { code, streak: errorStreak });

  if (!tracks.length) {
    set({
      status: 'error',
      error: 'That one will not play here. It may be private, taken down, or unavailable in your country.',
    });
    return;
  }
  if (errorStreak >= Math.min(tracks.length, 6)) {
    set({ playing: false, error: 'Too many unplayable tracks in a row — stopped here.' });
    return;
  }
  window.setTimeout(next, 500);
}

export function destroyPlayer(): void {
  const { player, set } = usePlayer.getState();
  player?.destroy();
  creating = null;
  errorStreak = 0;
  set({ player: null, playerReady: false });
}

// ── commands ────────────────────────────────────────────────────────────────

/**
 * Loads anything the user pasted: playlist URL, playlist id, video URL, video id.
 * Creates the player on first use, reuses it afterwards.
 */
export function loadList(
  input: string,
  autoplay = true,
  /** Only passed when reopening the list this browser was last playing. */
  resume?: { index: number; startAt: number },
): { ok: boolean; error?: string } {
  const list = parsePlaylistId(input);
  const videoId = list ? null : parseVideoId(input);

  if (!list && !videoId) {
    return { ok: false, error: explainBadLink(input) };
  }
  if (list && isRadioList(list)) {
    return {
      ok: false,
      error: 'Mixes, Watch Later and Liked Videos cannot be opened here. Try one of your own playlists.',
    };
  }

  const state = usePlayer.getState();
  const shouldPlay = autoplay && state.unlocked;

  state.set({
    status: 'loading',
    error: null,
    mode: 'yt',
    sourceUrl: null,
    listId: list,
    listTitle: '',
    tracks: videoId ? [{ id: videoId }] : [],
    // Resuming keeps the place the last session stopped at, so the transport
    // reads correctly from the first paint rather than showing 0:00 and then
    // jumping once the embed reports in.
    index: resume?.index ?? 0,
    position: resume?.startAt ?? 0,
    duration: 0,
    truncated: false,
    playing: false,
    queueOpen: false,
    libraryOpen: false,
  });

  logEvent('playlist_load', { kind: list ? 'playlist' : 'video', autoplay: shouldPlay });

  // The address bar is the share link: /?list=PL… reopens this exact room.
  const query = list ? `?list=${list}` : `?v=${videoId}`;
  window.history.replaceState(null, '', `${window.location.pathname}${query}`);

  if (!state.player) {
    void createPlayer({
      list,
      videoId,
      autoplay: shouldPlay,
      index: resume?.index,
      startAt: resume?.startAt,
    }).catch((error: Error) => usePlayer.getState().set({ status: 'error', error: error.message }));
    if (videoId) hydrateTitles([videoId], null);
    return { ok: true };
  }

  const player = state.player;
  if (list) {
    const args = { listType: 'playlist' as const, list, index: 0, startSeconds: 0 };
    if (shouldPlay) player.loadPlaylist(args);
    else player.cuePlaylist(args);
  } else if (videoId) {
    if (shouldPlay) player.loadVideoById(videoId);
    else player.cueVideoById(videoId);
    hydrateTitles([videoId], null);
  }
  return { ok: true };
}

/** Restores the room from a shared link, falling back to the last list used. */
export function restoreSession(): void {
  const params = new URLSearchParams(window.location.search);

  // A shared Spotify import: /?sp=playlist/<id>
  const spotify = params.get('sp');
  if (spotify) {
    void loadSpotify(`https://open.spotify.com/${spotify}`, false);
    return;
  }

  const saved = usePlayer.getState();
  const fromUrl = params.get('list') ?? params.get('v');
  const wanted = fromUrl ?? saved.listId;
  if (!wanted) return;

  /**
   * Pick up where this browser left off — the behaviour every real player has,
   * and the reason reopening Spotify does not start you at track 1.
   *
   * Only when the list being opened is the one we saved. A link someone else
   * shared happens to be the same shape, and dropping a stranger into the
   * middle of track 9 because that is where THIS browser stopped would be
   * baffling. So a URL naming a different list resumes nothing.
   */
  const sameList = !fromUrl || fromUrl === saved.listId;
  const resume =
    sameList && (saved.index > 0 || saved.position > 5)
      ? { index: saved.index, startAt: saved.position }
      : undefined;

  loadList(wanted, false, resume); // cued, never audible without a gesture
}

/**
 * Imports a Spotify playlist, album or track.
 *
 * Spotify audio is DRM-protected and only their own SDK can play it, so what
 * gets imported is the SONG LIST — titles, artists, durations, read from their
 * public embed payload. Each song is then matched to its YouTube video and
 * played through the same embed as everything else, which is why this ends up as
 * a "virtual" queue that we advance ourselves.
 */
export async function loadSpotify(input: string, autoplay = true): Promise<{ ok: boolean; error?: string }> {
  const parsed = parseSpotify(input);
  if (!parsed) return { ok: false, error: 'That does not look like a Spotify link. In Spotify, tap Share and then Copy link.' };

  const state = usePlayer.getState();
  state.set({
    status: 'loading',
    error: null,
    mode: 'virtual',
    sourceUrl: input.trim(),
    listId: null,
    listTitle: '',
    tracks: [],
    index: 0,
    position: 0,
    duration: 0,
    truncated: false,
    playing: false,
    queueOpen: false,
    libraryOpen: false,
  });

  const data = await apiFetch<{
    kind: string;
    title: string;
    tracks: { title: string; artist: string; durationMs: number }[];
    error?: string;
  }>(`/api/spotify?url=${encodeURIComponent(input.trim())}`);

  if (!data?.tracks?.length) {
    const error =
      data?.error ??
      'Could not read that Spotify link. It has to be a public playlist, album or track.';
    usePlayer.getState().set({ status: 'error', error, mode: 'yt', sourceUrl: null });
    return { ok: false, error };
  }

  const tracks: Track[] = data.tracks.map((t) => ({
    title: t.title,
    artist: t.artist,
    query: trackQuery(t.title, t.artist),
  }));

  usePlayer.getState().set({
    status: 'ready',
    listTitle: data.title,
    tracks,
    truncated: tracks.length >= 100,
  });

  logEvent('spotify_import', { kind: data.kind, count: tracks.length });
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}?sp=${parsed.kind}/${parsed.id}`,
  );

  // Warm tracks 2-4 only. Batching track 1 in here would make the first play
  // wait on every search in the batch, since each one is a ~1MB page fetch
  // resolved sequentially server-side.
  prefetchQueries(tracks.slice(1, 4).map((t) => t.query!));

  const shouldPlay = autoplay && usePlayer.getState().unlocked;
  if (shouldPlay) {
    if (!usePlayer.getState().player) {
      // No embed yet: build one around the first resolved match.
      const first = await resolveQuery(tracks[0].query!);
      if (first) {
        usePlayer.getState().set({
          tracks: usePlayer.getState().tracks.map((t, i) => (i === 0 ? { ...t, id: first } : t)),
        });
        await createPlayer({ list: null, videoId: first, autoplay: true }).catch(() => {});
      }
    } else {
      await usePlayer.getState().playVirtual(0);
    }
  }

  return { ok: true };
}

/**
 * Clears the room back to the empty state, ready for a different playlist. The
 * player is stopped but kept alive — rebuilding the embed costs a round trip we
 * do not need to pay to load the next list.
 */
export function clearList(): void {
  const state = usePlayer.getState();
  metaAbort?.abort();
  try {
    state.player?.stopVideo();
  } catch {
    /* already gone */
  }
  state.set({
    status: 'idle',
    error: null,
    mode: 'yt',
    sourceUrl: null,
    listId: null,
    listTitle: '',
    tracks: [],
    index: 0,
    position: 0,
    duration: 0,
    truncated: false,
    playing: false,
    buffering: false,
    stalled: false,
    intent: 'pause',
    videoMode: false,
    queueOpen: false,
    libraryOpen: false,
    lyricsOpen: false,
    qualities: [],
    quality: '',
  });
  window.history.replaceState(null, '', window.location.pathname);
  logEvent('playlist_cleared');
}

/** Saves the currently loaded list so it survives a reload. */
export function saveCurrentList(): void {
  const { listId, listTitle, tracks, saveToLibrary } = usePlayer.getState();
  if (!listId) return;
  saveToLibrary({
    list: listId,
    title: listTitle || 'Untitled playlist',
    count: tracks.length,
    savedAt: Date.now(),
  });
  logEvent('playlist_save', { count: tracks.length });
}

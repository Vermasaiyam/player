import { usePlayer, type Track } from '@/store/player';
import { fetchMeta } from '@/lib/meta';
import { caps } from '@/lib/device';
import { track as logEvent } from '@/lib/firebase';
import {
  EMBED_TRACK_LIMIT,
  MOUNT_ID,
  PLAYER_STATE,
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

// ── playlist sync ───────────────────────────────────────────────────────────

/** Pulls the loaded playlist out of the player and fills in titles. */
export function syncPlaylist(): void {
  const { player, tracks: current, listId, set } = usePlayer.getState();
  if (!player?.getPlaylist) return;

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
        tracks: state.tracks.map((t) => (metas[t.id] ? { ...t, ...metas[t.id] } : t)),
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

type Initial = { list: string | null; videoId: string | null; autoplay: boolean };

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
      },
      events: {
        onReady: () => {
          usePlayer.getState().set({ player, playerReady: true });
          player.setVolume(volume);
          if (muted) player.mute();
          player.setShuffle(shuffle);
          player.setLoop(repeat === 'all');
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
      error: 'That link cannot be embedded. It may be private, deleted or region-locked.',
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
export function loadList(input: string, autoplay = true): { ok: boolean; error?: string } {
  const list = parsePlaylistId(input);
  const videoId = list ? null : parseVideoId(input);

  if (!list && !videoId) {
    return { ok: false, error: 'That does not look like a YouTube playlist or video link.' };
  }
  if (list && isRadioList(list)) {
    return {
      ok: false,
      error: 'Mixes, Watch Later and Liked Videos cannot be embedded. Use a normal playlist.',
    };
  }

  const state = usePlayer.getState();
  const shouldPlay = autoplay && state.unlocked;

  state.set({
    status: 'loading',
    error: null,
    listId: list,
    listTitle: '',
    tracks: videoId ? [{ id: videoId }] : [],
    index: 0,
    position: 0,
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
    void createPlayer({ list, videoId, autoplay: shouldPlay }).catch((error: Error) =>
      usePlayer.getState().set({ status: 'error', error: error.message }),
    );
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
  const wanted = params.get('list') ?? params.get('v') ?? usePlayer.getState().listId;
  if (wanted) loadList(wanted, false); // cued, never audible without a gesture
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

import { shuffleSignature, usePlayer, type OwnTrack, type SavedList, type Track } from '@/store/player';
import { isBlockedTrack, withoutBlocked } from '@/lib/blocked';
import { recycleShuffle, shuffleExhausted } from '@/lib/shuffle';
import { fetchMeta } from '@/lib/meta';
import { decodePlaylistBundle, fetchShareCode, importSharedFromUrl } from '@/lib/playlistBundle';
import { caps, touchDevice } from '@/lib/device';
import { record, recordOurs, stateName } from '@/lib/diagnostics';
import { track as logEvent, markOpen } from '@/lib/firebase';
import { apiFetch } from '@/lib/responseCipher';
import { prefetchQueries, rememberOverride, resolveQuery, trackQuery } from '@/lib/resolveClient';
import { artistNames, songTitleKey } from '@/lib/format';
import { artistSongsClient, searchSaavnClient } from '@/lib/saavnSearchClient';
import { pickRadio } from '@/lib/radioPick';
import {
  buildTasteProfile,
  isCooled,
  topTasteArtists,
  type TasteProfile,
} from '@/lib/tasteProfile';
import { nextAudioAd, noteSongStarted, playAudioAd } from '@/lib/audioAd';
import { cachedAdsConfig } from '@/lib/ads';
import { creditedTo, dailyMixId, dailyMixOrder, dailyMixTitle, dayStamp, recPlaylistId, recPlaylistTitle } from '@/lib/dailyMix';
import { genreQueries, type Genre } from '@/lib/tasteGenres';
import { genreById, genresFromArtists, popularSeedsFor } from '@/lib/tasteGenres';
import { market } from '@/lib/market';
import { readPlayLog } from '@/lib/playLog';
import { artistFromVideoTitle, type PlayEvent } from '@/lib/insights';
import { recommendTracks } from '@/lib/recommend';
import {
  PLATFORM_NAME,
  parseArtistLink,
  parseSource,
  spotifyShortLink,
  selfShareLink,
  unwrapSelfLink,
  type Platform,
} from '@/lib/importParse';
import { trackLimit } from '@/lib/limits';
import { cacheGet, cacheSet } from '@/lib/trackCache';
import { hydrateSpotifyArt } from '@/lib/spotifyArt';
import {
  EMBED_TRACK_LIMIT,
  MOUNT_ID,
  PLAYER_STATE,
  explainBadLink,
  isMix,
  isRadioList,
  loadIframeApi,
  mixSeed,
  parsePlaylistId,
  parseVideoId,
} from '@/lib/yt';
import { channelPath } from '@/lib/ytchannelParse';
import type { ListedTrack } from '@/lib/ytlistParse';
import { createAudioEngine, isAudioEngine } from '@/lib/audioEngine';
import { unplayableAction } from '@/lib/backgroundSkip';
import { jamFromUrl, readJamCode } from '@/lib/jam';
import { findJam } from '@/lib/jamRoom';
import { shouldResume } from '@/lib/resumePolicy';
import { noAudioHere, streamQuery } from '@/lib/streamQuery';
import { SAFE_MODE } from '@/lib/safeMode';

/**
 * BACKGROUND PLAYBACK ON A PHONE lives or dies on which player is used.
 *
 * The YouTube embed refuses to play music with the screen off — that is
 * Premium, enforced in their player. A plain `<audio>` element does not, so
 * when the operator has configured a self-hosted extraction service
 * (`NEXT_PUBLIC_STREAM_ENABLED`), a VIRTUAL queue (imports and mixes — where we
 * already own the running order) is played through `lib/audioEngine` instead.
 *
 * A real YouTube playlist (`mode: 'yt'`) stays on the embed: it depends on the
 * embed's own playlist handling, and converting it would mean re-resolving
 * every video. With nothing configured this is always false and the app is
 * exactly as it was.
 */
/**
 * Tracks the audio engine has proved it cannot play — JioSaavn has no
 * recording of them, or none the right length.
 *
 * They are handed to the EMBED instead of being skipped. The video always
 * exists (it is a YouTube queue), so playing its own sound is the one option
 * that is guaranteed both to work and to match the picture — which no JioSaavn
 * substitute can promise, because a cover shares the title with the song.
 *
 * The cost is honest and unavoidable: the embed will not play with the screen
 * off, so these songs alone lose background playback. Not playing them at all
 * was the alternative.
 */
const embedOnly = new Set<string>();

/** Whether this track has been handed to the embed, which cannot play hidden. */
/** Puts the fresh mount div where the embed's iframe was. The iframe can
 *  already have been moved or removed (the browser's translate, an extension,
 *  React re-rendering the host), and replaceWith then throws NotFoundError —
 *  reported 17 Dec. Nothing is left to swap in that case. */
function swapMount(old: Element, fresh: Element): void {
  try {
    old.replaceWith(fresh);
  } catch {
    /* already detached */
  }
}

export function foregroundOnly(id: string | undefined): boolean {
  return !!id && embedOnly.has(id);
}

/**
 * Keeps the "this one will not keep playing" line in step with the engine.
 *
 * Only inside a virtual queue with an audio engine available: the one-song
 * fallback leaves `mode: 'yt'` behind and sets the flag itself, and clearing it
 * from here would take the message away while it was still true.
 */
export function refreshBackgroundNotice(): void {
  if (!audioEngineAvailable()) return;
  const s = usePlayer.getState();
  const unavailable = foregroundOnly(s.tracks[s.index]?.id);
  if (s.backgroundUnavailable !== unavailable) s.set({ backgroundUnavailable: unavailable });
}

/**
 * LEAVING THE APP ON A SONG THAT CANNOT FOLLOW YOU.
 *
 * A track handed to the embed plays perfectly well while you are looking at
 * it and stops dead the moment the screen locks — so locking the screen on one
 * is silence, with nothing to press. Move to the next song that CAN keep
 * playing instead.
 *
 * Only when playback is actually wanted, and only forwards through the queue
 * once: if nothing later can play in the background either, this leaves things
 * exactly as they were rather than winding the queue to its end.
 */
export function handOffToBackground(): void {
  const s = usePlayer.getState();
  /**
   * NOT IN A JAM. The room decides what plays, and this device leaving the
   * screen is not the room's business.
   *
   * Skipping here would be a device quietly playing a different song from
   * everyone else — and on a device that can drive the room, it would move
   * everybody along because one person locked their phone. A foreground-only
   * song simply goes quiet on that device and picks the room back up, at the
   * right second, when it comes back. Said on screen rather than acted on.
   */
  if (s.jam) return;
  if (s.intent !== 'play' || s.mode !== 'virtual' || !audioEngineAvailable()) return;
  if (!foregroundOnly(s.tracks[s.index]?.id)) return;
  const at = s.tracks.findIndex((t, i) => i > s.index && t.id && !embedOnly.has(t.id) && !t.missing);
  if (at < 0) return;
  record('player:handoff-background', { from: s.index, to: at });
  s.playAt(at);
}

function useAudioEngine(): boolean {
  const s = usePlayer.getState();
  if (s.mode === 'virtual' && embedOnly.has(s.tracks[s.index]?.id ?? '')) return false;
  return (
    audioEngineAvailable() &&
    // Video mode must use the YouTube iframe: the audio engine has no picture
    // (a black theater), and its JioSaavn match can differ from the video the
    // title names. On the embed the sound comes from the same video you watch,
    // so the picture and the song always agree.
    !usePlayer.getState().videoMode
  );
}

/**
 * Is a background-capable audio engine even available for this queue?
 *
 * ON A LAPTOP IT IS NOT NEEDED, AND ASKING FOR IT MADE THINGS WORSE.
 *
 * Desktop browsers keep an iframe playing behind another window, so the embed
 * already survives the background there — it did before this engine existed.
 * With the engine on, a song JioSaavn does not have became a SKIP the moment
 * the tab was hidden (see the background-skip branch in `onError`), so songs
 * that used to play fine in a background tab stopped playing at all.
 *
 * Off here, a laptop is the YouTube embed and nothing else: every song plays,
 * background included, and no laptop ever calls `/api/stream`.
 */
export function audioEngineAvailable(): boolean {
  return (
    !SAFE_MODE &&
    process.env.NEXT_PUBLIC_STREAM_ENABLED === '1' &&
    typeof document !== 'undefined' &&
    touchDevice() &&
    usePlayer.getState().mode === 'virtual'
  );
}

/**
 * The same-origin route that resolves a track to a playable audio URL. We pass
 * the song NAME (`q`) so `/api/stream` can find it on JioSaavn — which needs no
 * video id and gives a direct, background-capable URL — and keep the video id
 * (`v`) as the fallback for a configured YouTube extractor. The name is looked
 * up from the queue by id, since the engine only hands us the id it is loading.
 */
function streamUrl(videoId: string): string {
  const s = usePlayer.getState();
  const t = s.tracks.find((x) => x.id === videoId);
  return streamQuery({
    videoId,
    title: t?.title,
    artist: t?.artist,
    query: t?.query,
    // Set only by an import, and persisted with the queue — see lib/streamQuery
    // for why sending a YouTube channel name as the artist broke whole lists.
    imported: Boolean(s.sourceUrl),
    // A real singer parsed from a "Song | Artist | Show" title, sent to the
    // matcher even for a YouTube track so a wrong same-title cover is scored
    // down. A channel-only title yields none, so nothing changes there.
    realArtist: t?.title ? (artistFromVideoTitle(t.title) ?? undefined) : undefined,
    seconds: t?.seconds,
    // A JioSaavn-search track (shelf/radio): resolve JioSaavn-first with its real
    // credit instead of as an exact-YouTube play. See lib/streamQuery.
    saavn: t?.saavn,
  });
}

/** The song whose successor is already warmed — see [prewarmNext]. */
let warmedAfter = '';
/** The second, late warm for the song playing now — see [prewarmNext]. */
let lateWarm: ReturnType<typeof setTimeout> | undefined;

/**
 * Ask `/api/stream` for the next song, for the two things the answer gives.
 *
 * The server resolves JioSaavn to produce the redirect, so asking now means
 * that work is already done — and the browser keeps the redirect itself for a
 * minute, so an answer from close enough to the switch is reused outright.
 *
 * `manual` keeps the redirect unfollowed: the status is the whole point, and
 * the bytes belong to the song, not to this question. (Nothing here can go
 * further and pre-load those bytes: the audio host sends no CORS headers — on
 * purpose, see `createAudioEngine` — so the browser will not let this page
 * read, store or hand on a single one of them. The element must fetch them
 * itself.)
 */
function warmStream(id: string): void {
  void fetch(streamUrl(id), { redirect: 'manual' })
    .then((res) => {
      // 404 is "not in the catalogue" and 501 is "nothing here can extract
      // it". Both are settled facts about this song rather than a passing
      // failure, which is what makes them safe to remember — see noAudioHere.
      if (noAudioHere(res.status)) {
        embedOnly.add(id);
        record('player:prewarm-embed-only', { id });
      }
    })
    .catch(() => {
      /* warming a song must never be able to stop one playing */
    });
}

/**
 * WARM THE NEXT SONG WHILE THIS ONE IS STILL PLAYING.
 *
 * Two costs used to land in the gap between two songs, which is the one place
 * nothing can cover them.
 *
 * A virtual queue pre-resolved its first four tracks and no more, so from the
 * fifth song on every single one paid a `/api/resolve` search — the most
 * expensive request the app makes — before it could begin.
 *
 * And a song JioSaavn does not have was discovered to be video-only only by
 * the audio engine FAILING on it: a request, an error, an engine torn down and
 * an embed built, all after the previous song had already finished. Asking
 * `/api/stream` about it now gets the same answer a whole song earlier, so the
 * track is handed to the embed from the start. Nothing downstream needs to
 * know it was learned early: `refreshBackgroundNotice` and
 * `handOffToBackground` read the same set either way.
 */
function prewarmNext(): void {
  const s = usePlayer.getState();
  const current = s.tracks[s.index]?.id ?? '';
  if (!current || current === warmedAfter || s.mode !== 'virtual') return;
  warmedAfter = current;

  // One request for the next few searches. A resolved query is remembered for
  // this session and the next visit, so warming in queue order is never wasted
  // work even when the running order is shuffled.
  prefetchQueries(s.tracks.slice(s.index + 1, s.index + 4).map((t) => t.query ?? '').filter(Boolean));

  // Shuffle picks its next song at random at the moment it needs one, so there
  // is no single track to ask about; queue order has one. Nor is there anything
  // to ask on a laptop, where every song plays on the embed anyway.
  clearTimeout(lateWarm);
  if (s.shuffle || !audioEngineAvailable()) return;
  const next = s.tracks[s.index + 1];
  if (!next?.id || next.missing || embedOnly.has(next.id)) return;
  const id = next.id;

  // Now, for the answer itself: whether this song can play on the audio engine
  // at all is worth knowing a whole song in advance.
  warmStream(id);

  // And again near the end, because the redirect is only kept for a minute and
  // a song is longer than that — so the warm that matters is the late one. A
  // single long timer, which a page making sound is allowed to keep running in
  // the background (the same reason the engine's own end-of-track timer works
  // behind a locked screen).
  const lead = (usePlayer.getState().duration || 0) - 40;
  if (lead > 10) lateWarm = setTimeout(() => warmStream(id), lead * 1000);
}

/**
 * The playback engine: everything that spans the store and the live embed.
 *
 * The player is created on first load, never at boot — an embed built without
 * content sits at `/embed/` and never reports ready, and a phone on 3G should
 * not pay for an iframe it may never use.
 */

/**
 * HOW LONG THE PAGE HAS BEEN IN FRONT — and why a pause has to know.
 *
 * A page the browser puts to sleep (another tab, another app, a locked phone)
 * does not stop receiving messages from the embed; it stops RUNNING them. They
 * queue. So the video is suspended while nobody is looking, and the "I am
 * paused" message is delivered in the first instant the page wakes up — by
 * which time the page is visible and focused again, and looks for all the world
 * like somebody who just pressed pause.
 *
 * Measured, with the page hidden, frozen and unfocused when the video stopped:
 *
 *   26198 state:PLAYING@0.63
 *   28538 state:PAUSED@0.69     ← delivered 3ms after the page woke up
 *   28541 pause:external@1      ← so it was recorded as the listener's pause
 *
 * and the music never came back, because nothing resumes what the listener is
 * believed to have stopped on purpose. That is the "changed tab and the song
 * stopped" report.
 *
 * `frontSince` closes it: a pause is only the listener's if the page has been
 * in front for a moment already. Sampled from events rather than polled, and
 * using the same "in front" test as the pause itself, so this can never
 * disagree with it.
 */
/**
 * THE TUG-OF-WAR WITH A PHONE, and why it must not be rationed too tightly.
 *
 * On Android, background playback of the embed IS a short fight: at each
 * transition — screen locking, another app coming forward — the platform
 * pauses the video, sometimes several times in a row, and answering every
 * pause with play is what wins. A quota of "3 resumes per 30 seconds" (the
 * first design here) lost that fight on a real phone: the platform pulled
 * four times, our budget ran out, and the music stayed off — reported as
 * "background play does not work at all".
 *
 * So the budget is per EPISODE, not per clock: `resumeStreak` counts pulls
 * that have not yet won anything, and anything that marks a new episode or a
 * win resets it —
 *
 *   - 5 seconds of uninterrupted playback: the fight was won, forget it
 *   - a visibility or focus change: a new transition, a fresh fight
 *
 * A platform where pulling genuinely never works (iOS refuses programmatic
 * play in the background, by policy) burns the streak once per transition —
 * a handful of instantly-refused calls, costing nothing — and goes quiet
 * until the lock-screen controls or a tap brings the music back.
 *
 * Declared before `sample()` below, which runs at module load and resets it:
 * `let` after a use is not hoisted usefully, it is a ReferenceError that
 * takes the whole bundle down.
 */
let resumeStreak = 0;
let playingSince = 0;
/**
 * Consecutive resume attempts that never produced sound. A pause that keeps
 * coming back means something else owns the sound — see resumePolicy.ts.
 */
let failedResumes = 0;
/** When the page went to the background, or 0 while it is in front. */
let wentHiddenAt = 0;

let frontSince = 0;
if (typeof document !== 'undefined') {
  const sample = () => {
    // "In front" = VISIBLE, not window-focused. On a desktop a visible tab is
    // not backgrounded just because another app (a terminal, an editor) holds
    // the OS focus — and a media key (F8) pressed then is the listener's own
    // pause, which must stick. Requiring focus here made that pause read as a
    // background interruption, and the resume loop pressed play a beat later:
    // "I pause with F8 and it plays again after a second." A real background —
    // a tab switch or a phone lock — goes document.hidden, which this still
    // catches, so background-playback fighting is unchanged.
    const front = !document.hidden;
    if (!front) frontSince = 0;
    else if (!frontSince) frontSince = Date.now();
    // Stamped on the TRANSITION only, so repeated blur events do not keep
    // moving it — the gap between going away and the pause is the whole signal
    // that tells a screen lock from a call. See resumePolicy.ts.
    if (!front) {
      if (!wentHiddenAt) wentHiddenAt = Date.now();
    } else {
      wentHiddenAt = 0;
    }
    // Every transition is a new episode of the tug-of-war — see resumeStreak.
    // Coming back to the front is also what clears a refusal to resume, so the
    // music starts again the moment a call is over and the listener returns.
    resumeStreak = 0;
    failedResumes = 0;
  };
  sample();
  document.addEventListener('visibilitychange', sample);
  window.addEventListener('focus', sample);
  window.addEventListener('blur', sample);
  window.addEventListener('pageshow', sample);
  // Fired when a frozen page is brought back — the exact case above.
  window.addEventListener('resume', sample);
}

/**
 * Long enough to cover a wake-up, short enough that nobody waits on it. A media
 * key pressed inside this window of coming back is simply treated as the
 * browser's pause and resumes, which is the harmless way to be wrong.
 */
const SETTLED_MS = 1500;

/**
 * How long after a speed change a pause is still the embed reloading rather
 * than the listener. Generous: the reload is a network fetch.
 */
const RATE_SETTLE_MS = 2500;

let creating: Promise<void> | null = null;
/** When the embed was last built, so a build that never reports ready can be retried. */
let lastAttempt = 0;

/**
 * WHICH EMBED IS THE REAL ONE.
 *
 * THE BUG THIS EXISTS TO PREVENT: a playlist opens and starts playing on its
 * own, while the seek bar sits at 0:00 and the round button still shows a play
 * triangle. Sound, and a transport that looks switched off.
 *
 * How it happened. `onReady` is the only thing that hands the player object to
 * the store, and it can take a few seconds to arrive. Until it does, the
 * reconcile loop sees no player, calls `ensurePlayer`, and past the grace
 * period `ensurePlayer` concludes the build failed and replaces the whole
 * iframe. Now there are two: the new one, which plays, and the old one, whose
 * `onReady` then fires and installs the ABANDONED player as the store's. From
 * there every reading comes from the wrong object — and a detached player does
 * not throw, it answers from its own cache, so it reports "cued at 0" forever
 * while the other one plays.
 *
 * A counter is enough. Each build remembers which generation it belongs to and
 * any event from an older one is dropped, so a player we walked away from can
 * no longer speak for the app.
 */
let generation = 0;
let metaAbort: AbortController | null = null;
let errorStreak = 0;
/**
 * NOTE: there is deliberately no quality control here any more.
 *
 * `setPlaybackQuality` is ignored by the embedded player — YouTube deprecated it
 * in 2019 and the player does its own bitrate selection. Verified directly:
 * with a video playing, selecting 144p left the reported quality at 'large'.
 *
 * So the picker, the 144p pin for slow connections, and the automatic
 * step-down on repeated stalling have all been removed rather than left in
 * looking like features. The real lever is VIDEO SIZE (see `videoSize` in the
 * store): the player picks a rendition to suit the box it is drawn in, so a
 * smaller stage genuinely gets a lighter stream.
 */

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

    /**
     * THE EMBED STOPS AT 200 SONGS, whatever the playlist actually holds — and
     * it does it silently, by handing back exactly two hundred ids. That is the
     * signal, and it is the only free one: a playlist shorter than that needs
     * no extra request at all.
     */
    if (ids.length >= EMBED_TRACK_LIMIT && listId) void loadRest(listId);
  }

  if (index >= 0 && index !== usePlayer.getState().index) {
    set({ index });
    /**
     * THE EMBED ADVANCES ITSELF, AND IT HAS NEVER HEARD OF THE BLOCKLIST.
     *
     * In `yt` mode the running order belongs to the embed: when a song ends it
     * starts the next video in ITS copy of the playlist, without asking. A song
     * blocked after that playlist was loaded therefore plays — nothing of ours
     * is consulted. This is the moment we find out, and `playAt` is what
     * refuses it and moves to something allowed.
     */
    const s = usePlayer.getState();
    const now = s.tracks[index];
    if (now && isBlockedTrack(now, s.blockedSongs, s.blockedArtists)) s.playAt(index);
  }
}

/** Playlists we have already asked the server for, so a resync does not repeat it. */
const fetchedInFull = new Set<string>();

/**
 * Loads the songs the embed refuses to — everything past its two hundredth —
 * and hands the running order to us.
 *
 * The queue HAS to become virtual for this: in `yt` mode the embed owns what
 * plays next, from its own truncated copy, so a longer list on screen would
 * simply not be the list that plays. `detachQueue` reloads the current video on
 * its own at the same second, which is a moment of buffering rather than a
 * restart, and from then on we advance it.
 *
 * Everything is guarded on the list not having changed underneath: this returns
 * a second or two later, and by then the listener may have opened another one.
 */
async function loadRest(listId: string): Promise<void> {
  if (fetchedInFull.has(listId)) return;
  fetchedInFull.add(listId);

  const limit = trackLimit(Boolean(usePlayer.getState().user));
  const data = await apiFetch<{ tracks?: ListedTrack[]; error?: string }>(
    `/api/list?list=${encodeURIComponent(listId)}&limit=${limit}`,
  );
  const full = data?.tracks ?? [];

  const state = usePlayer.getState();
  if (state.listId !== listId || state.mode === 'virtual') return;
  // Nothing gained: the embed already had the whole thing.
  if (full.length <= state.tracks.length) return;

  // Keep playing the song that is playing — its number in the full list is not
  // the number it had in the truncated one.
  const playing = state.tracks[state.index]?.id;
  const at = playing ? full.findIndex((t) => t.id === playing) : -1;

  state.detachQueue();
  usePlayer.getState().set({
    tracks: full.map((t) => ({ id: t.id, title: t.title, ...(t.seconds ? { seconds: t.seconds } : {}) })),
    index: at >= 0 ? at : state.index,
    truncated: full.length >= limit,
  });
  hydrateTitles(
    full.slice(0, 200).map((t) => t.id),
    null,
  );
  logEvent('playlist_extended', { count: full.length, limit });
}

/**
 * THE LAST LINE OF THE BLOCKLIST.
 *
 * Whatever started this song — a pasted link, the embed advancing its own
 * playlist, a recovery reload, or an artist that only became known once the
 * title arrived — a blocked one does not get to keep playing. `playAt` is what
 * refuses it: it moves to the next song allowed to play, or stops and says
 * everything here is blocked.
 *
 * Cheap enough to call on every title patch: with nothing blocked it is one
 * length check (see `isBlockedTrack`).
 */
export function refuseIfBlocked(at?: number): void {
  const s = usePlayer.getState();
  // NOT WHILE NOTHING IS PLAYING. A song cued but never started — a page opened
  // and left alone — must stay cued: `playAt` PLAYS, and a page that began
  // playing by itself because the cued song happened to be blocked would be a
  // worse bug than the one this fixes. `toggle` refuses it when they do press
  // play.
  if (!s.playing && s.intent !== 'play') return;
  const i = at ?? s.index;
  const cur = s.tracks[i];
  if (cur && isBlockedTrack(cur, s.blockedSongs, s.blockedArtists)) s.playAt(i);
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
      // The credit may have just arrived — and it may name a blocked artist.
      refuseIfBlocked();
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

  // Recover the real credit from a "Song | Artist | Show" title; the uploader
  // channel (data.author) is a label, not the singer. Falls back to the channel
  // when the title doesn't reveal an artist, exactly as before.
  const artist = artistFromVideoTitle(data.title, data.author) ?? data.author ?? '';
  state.set({
    tracks: state.tracks.map((t) =>
      t.id === data.video_id ? { ...t, title: data.title, artist } : t,
    ),
  });
  // Same again: this is often the first time we know who is singing.
  refuseIfBlocked();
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
  /**
   * Resume at EXACTLY [startAt], to the fraction of a second — used by the
   * audio/video engine swap so the picture picks up precisely where the sound
   * was. A plain restore instead nudges back a second (see the `start` var
   * below), which feels right after a reload but drifts backward if you toggle.
   */
  exact?: boolean;
};

/**
 * Builds the hidden nocookie embed around its first piece of content. Resolves
 * once the player object exists; `onReady` may still be pending.
 */
async function createPlayer(initial: Initial): Promise<void> {
  if (creating) return creating;
  lastAttempt = Date.now();

  // The real-audio engine: built synchronously, no iframe API to wait for.
  if (useAudioEngine()) {
    createAudioPlayer(initial);
    return;
  }

  const mine = generation;

  creating = (async () => {
    const YT = await loadIframeApi();
    const mount = document.getElementById(MOUNT_ID);
    if (!mount) throw new Error('Player mount is missing.');

    const { volume, muted, shuffle, repeat, rate } = usePlayer.getState();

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
          ? { start: Math.max(0, Math.floor(initial.startAt) - (initial.exact ? 0 : 1)) }
          : initial.exact && initial.startAt
            ? { start: Math.floor(initial.startAt) }
            : {}),
      },
      events: {
        onReady: () => {
          /**
           * A build we already walked away from. Its iframe has been replaced,
           * so it must not become the store's player — and it is destroyed
           * rather than merely ignored, in case it is still holding a stream.
           */
          if (mine !== generation) {
            try {
              player.destroy();
            } catch {
              /* already gone with its iframe */
            }
            return;
          }
          usePlayer.getState().set({ player, playerReady: true, engine: 'yt' });
          player.setVolume(volume);
          if (muted) player.mute();
          player.setShuffle(shuffle);
          player.setLoop(repeat === 'all');
          // Re-apply the chosen speed. A rebuilt embed (e.g. switching into
          // video mode) starts at 1x otherwise, so the video ignored the rate
          // the listener had set.
          if (rate !== 1) {
            try {
              player.setPlaybackRate(rate);
            } catch {
              /* an unsupported rate on this video — the UI still reads right */
            }
          }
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

          // Land on the exact fraction of a second the sound was at — the
          // `start` var only takes whole seconds, so the engine swap refines it.
          if (initial.exact && initial.startAt && !initial.list) {
            try {
              player.seekTo(initial.startAt, true);
            } catch {
              /* seek before ready is retried by the reconcile loop */
            }
          }
          // Ask what the listener wants NOW, not what this build set out to
          // do. An embed takes seconds to come up on a slow line, the
          // transport is live throughout, and a pause pressed in that window
          // was undone the moment the player reported ready.
          if (initial.autoplay && usePlayer.getState().intent === 'play') player.playVideo();
          syncPlaylist();
        },
        // Same rule for both: an abandoned embed reports on nothing anyone can
        // hear, and its errors are not this player's errors either.
        onStateChange: (event) => {
          if (mine === generation) onStateChange(player, event.data);
        },
        onError: (event) => {
          if (mine === generation) onError(event.data);
        },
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
 * The audio-engine equivalent of createPlayer. No iframe, no async API — an
 * `<audio>` element wrapped to speak the player interface, installed straight
 * into the store so the reconcile loop, transport and media-session drive it
 * exactly as they drive the embed.
 *
 * It lives inside the same off-screen mount so nothing else has to know where
 * the sound comes from; `isAudioEngine(state.player)` is the only tell, used in
 * the two places the embed's iframe-shaped assumptions do not hold.
 */
function createAudioPlayer(initial: Initial): void {
  const mine = generation;
  const { volume, muted } = usePlayer.getState();

  const engine = createAudioEngine({
    streamUrl,
    // The queue's own idea of how long this song is, so the engine can refuse
    // a file that is plainly a different recording.
    expected: (id: string) => usePlayer.getState().tracks.find((t) => t.id === id)?.seconds,
    volume,
    muted,
    onState: (code) => {
      if (mine === generation) onStateChange(engine as unknown as YT.Player, code);
    },
    onError: (code) => {
      if (mine === generation) onError(code);
    },
  });

  const mount = document.getElementById(MOUNT_ID);
  mount?.appendChild(engine.el);

  usePlayer.getState().set({
    player: engine as unknown as YT.Player,
    playerReady: true,
    engine: 'audio',
  });

  if (initial.videoId) {
    if (initial.autoplay) engine.loadVideoById(initial.videoId);
    else engine.cueVideoById(initial.videoId);
    // Exact for the engine swap (resume precisely where the video was); a plain
    // restore nudges back a second, which feels right after a reload.
    const resumeAt = initial.exact
      ? initial.startAt ?? 0
      : initial.startAt && initial.startAt > 5
        ? Math.max(0, initial.startAt - 1)
        : null;
    if (resumeAt != null) {
      // Applied once the element can seek; a fresh src cannot yet.
      engine.el.addEventListener(
        'canplay',
        () => {
          // The JioSaavn audio can be SHORTER than the YouTube video we came
          // from. Seeking to or past its end fires `ended`, which advances the
          // virtual queue — so the audio comes back playing the NEXT song. Clamp
          // the resume safely inside this track's own length.
          const d = engine.el.duration;
          const safe = Number.isFinite(d) && d > 0 ? Math.min(resumeAt, d - 1) : resumeAt;
          engine.seekTo(Math.max(0, safe));
        },
        { once: true },
      );
    }
  }
}

/**
 * Rebuilds the player when the engine the current mode wants differs from the
 * one that is live — the video/background handoff.
 *
 * Entering Theater needs the YouTube iframe (the audio engine shows a black
 * box and can play a different match than the title); leaving it goes back to
 * the background-capable JioSaavn `<audio>` engine. Playback resumes at the
 * same track and second, and only if it was already playing — a rebuild is
 * never a reason to start sound the listener had paused.
 *
 * A no-op unless an audio engine is actually available (STREAM_ENABLED + a
 * virtual queue) and the wanted engine really has changed, so a plain
 * YouTube-playlist listener with no stream backend never rebuilds anything.
 */
export function syncEngineToMode(
  /**
   * The TRACK changed, not just the engine — so start it at the beginning.
   *
   * Without this the swap read the time off the player it was about to
   * destroy, which is still sitting on the PREVIOUS song. Changing tab or app
   * onto a track that needs the other engine therefore opened the new song two
   * minutes in, wherever the last one happened to be.
   */
  fromStart = false,
): void {
  const { player, mode, tracks, index, listId, position, playing } = usePlayer.getState();
  if (!player || !audioEngineAvailable()) return;

  const wantAudio = useAudioEngine();
  if (wantAudio === isAudioEngine(player)) return; // already the right engine

  const list = mode === 'virtual' ? null : listId;
  const videoId = mode === 'virtual' ? (tracks[index]?.id ?? null) : null;
  // Nothing to rebuild around (an imported song not yet matched to a video) —
  // leave the engine as it is; the next track resolves normally.
  if (!list && !videoId) return;

  // The LIVE time, read straight off the player rather than the ~2/s store
  // position, so the new engine opens on the exact second the old one was at —
  // unless this is a different song, which starts where songs start.
  const at = fromStart ? 0 : player.getCurrentTime?.() || position;

  generation += 1;
  try {
    player.destroy?.();
  } catch {
    /* an object whose iframe/element has already gone */
  }
  const mount = document.getElementById(MOUNT_ID);
  // Leaving the embed: the API turned our mount div into an iframe — put a
  // fresh div back for the next build. (The audio engine's own <audio> was
  // already removed by destroy(), and its mount div stays.)
  if (mount && mount.tagName === 'IFRAME') {
    const fresh = document.createElement('div');
    fresh.id = MOUNT_ID;
    swapMount(mount, fresh);
  }
  creating = null;
  lastAttempt = Date.now();
  usePlayer.getState().set({ player: null, playerReady: false, engine: 'yt' });

  void createPlayer({
    list,
    videoId,
    autoplay: playing,
    index: list && index > 0 ? index : undefined,
    startAt: at,
    exact: true,
  }).catch(() => {
    /* the reconcile loop rebuilds on the next tick if this attempt hangs */
  });
}

/**
 * REBUILDS AN EMBED THAT NEVER CAME BACK.
 *
 * Every control routes through the player object, and `toggle()` returns
 * silently when there is none — so if the embed fails to load or is built but
 * never reports ready, the transport is dead and says nothing about it. That is
 * the "I refreshed and now I cannot play the song" case: the page looks fine,
 * the buttons highlight, and nothing happens no matter how many times you press
 * Play.
 *
 * The API replaces our mount div with an iframe carrying the same id, so a
 * rebuild has to put a fresh div back before asking for another one.
 *
 * Only after the embed has had `GRACE_MS` to report in — building one takes a
 * couple of seconds on a slow line, and tearing that down would be the bug
 * rather than the fix.
 */
const GRACE_MS = 8000;

export function ensurePlayer(): void {
  const { player, playerReady, listId, tracks, index, position, mode } = usePlayer.getState();

  /**
   * "Alive" means all three: an object, a ready event, and an iframe still in
   * the document. A stale player — the object surviving an iframe that has gone
   * — passes a null check and fails at everything else, which is the worst of
   * the three states to be in and the one that reads as a frozen page.
   */
  const mount = document.getElementById(MOUNT_ID);
  // The audio engine lives as an <audio> inside the mount, not as an iframe in
  // its place; "alive" for it is the element still being there.
  const audioLive = isAudioEngine(player) && !!mount?.querySelector('audio');
  if (player && playerReady && (mount?.tagName === 'IFRAME' || audioLive)) return;
  if (Date.now() - lastAttempt < GRACE_MS) return;

  const list = mode === 'virtual' ? null : listId;
  const current = mode === 'virtual' ? (tracks[index] ?? null) : null;
  const videoId = current?.id ?? null;

  if (!list && !videoId) {
    /**
     * AN IMPORTED QUEUE WHOSE CURRENT SONG HAS NO VIDEO YET.
     *
     * This is the state every Spotify list is in after a refresh: the songs are
     * restored from cache as titles, and each one is matched to a YouTube video
     * only when it is about to play. Nothing had played, so nothing is matched.
     *
     * With no id there was nothing to build an embed around, so this returned —
     * and `playVirtual` bails when there is no player, so play, next and tapping
     * a row in the queue were all dead, permanently, with no error. That is the
     * "I refreshed and now the song will not play" report.
     *
     * The search has to happen before the embed can exist, so it is done here.
     */
    if (current && !current.missing) void rebuildAroundQuery(index, current);
    return;
  }

  /**
   * Everything built up to now is abandoned from here, whether or not it ever
   * reported ready. Retiring the generation FIRST is what stops the old one's
   * `onReady` — which may still be in flight — from installing itself as the
   * store's player a moment after its iframe was thrown away.
   */
  generation += 1;
  try {
    player?.destroy();
  } catch {
    /* an object whose iframe has gone; nothing to release */
  }

  if (mount && mount.tagName === 'IFRAME') {
    const fresh = document.createElement('div');
    fresh.id = MOUNT_ID;
    swapMount(mount, fresh);
  }

  // Let a hung attempt go, and start again from where the listener was.
  creating = null;
  usePlayer.getState().set({ player: null, playerReady: false, engine: 'yt' });
  logEvent('player_rebuilt', { at: Math.round(position) });

  void createPlayer({
    list,
    videoId,
    autoplay: true,
    index: list && index > 0 ? index : undefined,
    startAt: position,
  }).catch(() => {
    /* the next tick tries again, once the grace period is up */
  });
}

/**
 * Matches an unresolved track to a video, then builds the embed around it.
 *
 * Separate from `ensurePlayer` only because it has to await a ~1MB search page,
 * and the reconcile loop that calls it runs every 500ms. The grace window is
 * claimed BEFORE the await, or a slow search would be started ten times over.
 */
async function rebuildAroundQuery(index: number, entry: Track): Promise<void> {
  lastAttempt = Date.now();

  const query = entry.query ?? trackQuery(entry.title ?? '', entry.artist);
  const id = query ? await resolveQuery(query) : null;

  const state = usePlayer.getState();
  // The listener may have skipped on, or another path may have built the embed
  // while the search was in flight. Either way this attempt is stale.
  if (state.index !== index || state.player) return;

  if (!id) {
    state.set({ tracks: state.tracks.map((t, i) => (i === index ? { ...t, missing: true } : t)) });
    // ADVANCE past it, like playVirtual does — marking it missing without moving
    // on left ensurePlayer's `!current.missing` guard permanently false, so a
    // cold-start virtual queue whose first track failed to resolve sat dead and
    // silent (no embed ever built) instead of skipping to a playable track.
    const remaining = state.tracks.filter((t, i) => i !== index && !t.missing).length;
    if (remaining > 0) state.next();
    else state.set({ playing: false, intent: 'pause', error: 'None of these songs could be found to play.' });
    return;
  }
  state.set({ tracks: state.tracks.map((t, i) => (i === index ? { ...t, id } : t)) });

  // Hand back to ensurePlayer now that there is something to build around, so
  // the mount cleanup and the resume point live in exactly one place. The
  // search WAS this cycle's attempt, so the grace window is released first.
  lastAttempt = 0;
  ensurePlayer();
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

/** Reads back the playback rates this video supports, so the UI offers only those. */
function captureCapabilities(player: YT.Player): void {
  const state = usePlayer.getState();
  try {
    const rates = player.getAvailablePlaybackRates?.() ?? [];
    /**
     * A LIST OF ONE IS THE PLAYER NOT KNOWING YET, NOT A VIDEO STUCK AT 1x.
     *
     * The embed answers `[1]` while it is still loading its options — which is
     * exactly when this runs, because changing the speed makes it reload the
     * stream and report PLAYING again on the way through. Believing it left the
     * Speed section with a single 1x button, and `setRate` clamps to the list,
     * so every later choice snapped back to 1x for the rest of the session.
     *
     * Keep the last list we were given instead. The real answer arrives on a
     * later PLAYING, and the default covers every rate the embed has ever
     * offered.
     */
    if (rates.length > 1 && rates.join() !== state.rates.join()) state.set({ rates });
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
    if (!playingSince) playingSince = Date.now();
    adoptGoodResolve(player);
    applyRate(player);
    captureCapabilities(player);
    s.set({ playing: true, buffering: false, duration: player.getDuration() || 0, status: 'ready' });
    /**
     * SOUND IS THE LAST PLACE TO CATCH A BLOCKED SONG, and it catches every
     * route: a link opened straight to it, the embed advancing its own
     * playlist, a reload after a dropped stream. Matched on the video actually
     * sounding rather than `index`, which for a playlist the embed advanced by
     * itself has not caught up yet — skipping on `index` alone would skip the
     * song AFTER the blocked one.
     */
    const sounding = player.getVideoData?.()?.video_id;
    refuseIfBlocked(sounding ? s.tracks.findIndex((t) => t.id === sounding) : undefined);
    prewarmNext(); // this song is away; get the next one ready behind it

    // "Recently played" is NOT written here — see the history subscription in
    // PlayerHost. This event fires the moment the player reports sound, which
    // for a playlist the embed advances by itself can be BEFORE the queue index
    // has caught up: the song read here would be the previous one, and the song
    // that actually started never got its own PLAYING to be recorded by.
  } else if (state === PLAYER_STATE.PAUSED) {
    /**
     * A PAUSE NOBODY HERE ASKED FOR IS STILL THE LISTENER'S PAUSE.
     *
     * The media key on a keyboard (F8 on a Mac), a headset button and the
     * pause button in YouTube's own overlay in theater mode all reach the video
     * WITHOUT reaching us: the key is routed to whichever frame owns the
     * playing media, which is the embed, not this page — so our media session
     * handlers never fire and `intent` stayed `play`. Recovery, which exists to
     * rescue a dropped stream, then correctly saw "the listener wants play, the
     * player is paused" and started it again a second and a half later. Pausing
     * and having the music come back on its own was that, every time.
     *
     * `intent` is still `play` here only when the pause came from outside —
     * `toggle()` records its own before the player has even reported back. Two
     * conditions narrow it to something the listener really did:
     *
     *   - the page is IN FRONT, AND HAS BEEN FOR A MOMENT. A pause while they
     *     are elsewhere is the browser suspending a backgrounded page, and that
     *     must keep its intent or the music never resumes when they come back —
     *     including the one that only arrives once the page is awake again. See
     *     `frontSince`.
     *   - the state is PAUSED. A dropped stream lands in BUFFERING or UNSTARTED
     *     and those still get nudged, which is what recovery is for.
     */
    const outside =
      s.intent === 'play' &&
      typeof document !== 'undefined' &&
      // VISIBLE is enough — see `sample()` above. A media key pressed while the
      // page shows but the window is unfocused (working in another app) is still
      // the listener's own pause; requiring focus here made it resume itself.
      !document.hidden &&
      frontSince > 0 &&
      Date.now() - frontSince >= SETTLED_MS &&
      /**
       * AND NOT THE SPEED CONTROL, which is a pause nobody pressed.
       *
       * Changing the rate makes the embed fetch the stream again, and it goes
       * through PAUSED on the way. In front of the listener that read as their
       * own pause, intent flipped, and the video stopped where they had asked
       * it to go faster.
       */
      Date.now() - s.rateChangedAt >= RATE_SETTLE_MS;

    s.set({ playing: false, buffering: false });

    /**
     * THE INTENT ONLY FLIPS IF THE PAUSE HOLDS.
     *
     * Flipping it in this event was almost right, and the miss cost a
     * listener their whole session: loading a video can emit a 44ms transient
     * — PLAYING, then PAUSED with duration 0, then UNSTARTED → BUFFERING →
     * PLAYING — and that PAUSED, arriving with the page in front, was recorded
     * as the listener pressing pause. From then on the app believed they chose
     * silence: the next tab switch stayed paused, and nothing would resume it
     * but a manual press. Seen in a phone trace, timestamps 8509→8553.
     *
     * A person's pause is still PAUSED a beat later; a load transition never
     * is. So wait 300ms and read the player again. The media key keeps
     * working: its pause holds, intent flips at +300ms, and recovery cannot
     * misfire in that window — the nudge paths need intent 'play' plus more
     * than a second of measured stalling before they touch anything.
     */
    if (outside) {
      window.setTimeout(() => {
        const now = usePlayer.getState();
        if (now.intent !== 'play' || now.player !== player) return;
        let still: number;
        try {
          still = player.getPlayerState();
        } catch {
          return;
        }
        if (still === PLAYER_STATE.PAUSED) {
          now.set({ intent: 'pause' });
          record('pause:external', { at: Math.round(now.position) });
        }
      }, 300);
    }

    /**
     * A CALL, OR ANOTHER APP TAKING THE SOUND — stop, do not fight to resume.
     *
     * The background audio engine is NOT paused by a screen lock: it is a plain
     * `<audio>` that keeps playing with the screen off, which is the whole point
     * of it. So a pause on it that WE did not cause (a manual pause sets `intent`
     * first; a track handover is swallowed as `settling`) means something took
     * the audio focus — a phone/WhatsApp call, another player. Honour it as a
     * stop so a call actually silences the music, instead of the recovery loop
     * pressing play over the top of the call. The embed is left alone: it really
     * does get paused by a mere lock, and must still resume from that.
     */
    if (isAudioEngine(player) && s.intent === 'play' && !outside) {
      usePlayer.getState().set({ intent: 'pause', playing: false });
      record('pause:interrupted', { at: Math.round(s.position) });
      return;
    }

    /**
     * RESUME HERE, IN THE EVENT — the recovery loop cannot do it on a phone.
     *
     * When a phone screen locks, or another app comes to the front, the browser
     * pauses the video inside the embed itself. The recovery loop that would
     * press play again runs on a timer, and a backgrounded phone page has its
     * timers throttled to almost nothing — so by design it sat waiting for a
     * tick that would not come until the listener returned. This event is the
     * one thing the browser still delivers, so the resume lives in it.
     *
     * Bounded per episode rather than per clock — see `resumeStreak` above for
     * why a time-window quota lost this fight on a real phone.
     */
    if (playingSince && Date.now() - playingSince >= 5000) resumeStreak = 0;
    // Did the LAST attempt actually make sound? PLAYING sets playingSince, so
    // reaching this branch with it still zero means the resume was refused —
    // which is what a call or another app holding the sound looks like.
    if (playingSince) failedResumes = 0;
    else failedResumes += 1;
    playingSince = 0;
    if (
      s.intent === 'play' &&
      shouldResume({
        outside,
        msSinceHidden: wentHiddenAt ? Date.now() - wentHiddenAt : 0,
        failedResumes,
        streak: resumeStreak,
      })
    ) {
      resumeStreak += 1;
      try {
        player.playVideo();
        recordOurs('resume:background', {
          attempt: resumeStreak,
          at: Math.round(s.position),
        });
      } catch {
        /* the reconcile loop takes over when the page returns */
      }
    }
  } else if (state === PLAYER_STATE.BUFFERING) {
    s.set({ buffering: true });
  } else if (state === PLAYER_STATE.ENDED) {
    s.set({ buffering: false });

    /**
     * REPEAT IS DECIDED HERE, because this is the only moment it means anything:
     * a song ending on its own.
     *
     * `setLoop` on the embed only ever loops a PLAYLIST, so repeat-one has to
     * be done by hand — and repeat-off was not being honoured at all in a
     * virtual queue, where the unconditional `next()` below wrapped round to the
     * first track and played the list forever.
     */
    if (s.repeat === 'one') {
      // playVideoAt is deterministic in a real YouTube playlist, where the embed
      // would otherwise move to the next video underneath us.
      if (s.mode === 'virtual') {
        // The audio engine disables its end-detectors the moment a track ends
        // (`endedFired`), and only `load()` clears that. A seekTo(0)+playVideo
        // replay would play the song once more and then never fire ENDED again,
        // so repeat-one would stop dead after the second play. Reload the track
        // through the engine, which resets the flag and re-arms detection; the
        // embed fires ENDED reliably on a replay, so it keeps the cheaper seek.
        const id = s.tracks[s.index]?.id;
        if (isAudioEngine(player) && id) {
          player.loadVideoById(id);
        } else {
          player.seekTo(0, true);
          player.playVideo();
        }
      } else {
        s.playAt(s.index);
      }
      return;
    }

    // Radio-or-stop at a true end (no queue left, Repeat off) — shared by both
    // modes. Pause only if radio can't fetch (offline / a miss).
    const endHere = () =>
      void playRadio().then((ok) => {
        if (!ok) usePlayer.getState().set({ playing: false, intent: 'pause' });
      });

    // A LONE SONG THAT JUST ENDED continues into a RADIO seeded from it (its
    // artist) rather than jumping to a saved playlist the listener has usually
    // already heard — so a searched song flows into more of that artist's music
    // and exploration keeps going. Only a single-song queue with Repeat off.
    if (s.tracks.length <= 1 && s.repeat === 'off') {
      endHere();
      return;
    }

    // A SONG HAS ENDED — the only moment an audio spot may start. It never
    // cuts a song, never joins the queue, and any failure falls straight
    // through to the ordinary advance below. See lib/audioAd.ts.
    if (maybeStartAudioAd()) return;

    if (s.mode === 'virtual') {
      // Shuffle ends its pass when every playable track has been served: Repeat
      // off then ends (→ radio), Repeat all reshuffles. (It used to re-cycle the
      // bag forever, so shuffle + repeat-off never stopped.)
      if (s.shuffle && s.tracks.length > 1) {
        const done = shuffleExhausted(
          s.tracks.length,
          s.index,
          (i) => !!s.tracks[i]?.missing,
          shuffleSignature(s.tracks),
        );
        if (done) {
          if (s.repeat === 'all') recycleShuffle(s.index);
          else return endHere();
        }
        s.next();
        return;
      }
      const atEnd = s.index + 1 >= s.tracks.length;
      if (atEnd && s.repeat === 'off') return endHere();
      s.next(); // nothing advances a virtual queue but us
      return;
    }

    // yt mode: the embed drives its own playlist. At the last video with Repeat
    // off, keep going with radio instead of a dead stop. The embed has already
    // ended its own last track (nothing left to auto-advance to), so we must NOT
    // detachQueue here — that reloads the just-finished video at position-0.4,
    // replaying its final moment AND firing a second ENDED that started a second
    // radio. Just leave yt mode so radio can build a virtual queue, and hand off.
    if (s.mode === 'yt' && s.repeat === 'off' && s.index + 1 >= s.tracks.length) {
      s.set({ mode: 'virtual' });
      endHere();
      return;
    }
  } else if (state === PLAYER_STATE.CUED) {
    s.set({ buffering: false, status: 'ready', duration: player.getDuration() || 0 });
  }

  syncPlaylist();
  adoptVideoData(player);
}


/**
 * The audio spot between songs.
 *
 * Returns true when a spot started, in which case the queue does NOT advance
 * yet — this re-enters the same ENDED path once the spot is over, so every
 * rule below it (shuffle, repeat, radio hand-off) runs exactly as it would
 * have. Returns false, immediately, for every other case: the format off, a
 * jam, the tour, a cap reached, no config at all.
 */
function maybeStartAudioAd(): boolean {
  if (adRunning) return false;
  const s = usePlayer.getState();
  const cfg = cachedAdsConfig();
  // A jam is shared listening; the tour owns the screen; a video is being
  // watched, not listened to; offline, the ad would not load anyway and would
  // only stall the music. None of them is a place for an ad.
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const blocked = !!s.jam || s.tourOpen || s.videoMode || offline;
  const spec = nextAudioAd(cfg, blocked);
  if (!spec) return false;
  adRunning = true;
  usePlayer.setState({
    adPlaying: true,
    adSecondsLeft: spec.maxSeconds,
    adSkippable: false,
    adItem: spec.item,
    adTotalSeconds: spec.maxSeconds,
  });
  const { done, skip } = playAudioAd(spec, (left, skippable) =>
    usePlayer.setState({ adSecondsLeft: left, adSkippable: skippable }),
  );
  adSkip = skip;
  void done.then(() => {
    adRunning = false;
    adSkip = null;
    usePlayer.setState({
      adPlaying: false,
      adSecondsLeft: 0,
      adSkippable: false,
      adItem: null,
      adTotalSeconds: 0,
    });
    // Carry on exactly where the song left off: advance the queue.
    const st = usePlayer.getState();
    if (st.mode === 'virtual' && st.index + 1 < st.tracks.length) st.next();
    else void playRadio();
  });
  return true;
}

let adRunning = false;
let adSkip: (() => void) | null = null;

/** The Skip button on the player, offered only once the spot allows it. */
export function skipAudioAd(): void {
  adSkip?.();
}

/**
 * Videos the embed has refused this session, and how often each SONG has been
 * retried. Label uploads blocked from embedding are the common case: they load
 * their metadata and then ignore playVideo() forever, firing no error at all —
 * so refusal is detected by the stall-skip and by onError alike, and both land
 * here.
 */
const unplayableVideos = new Set<string>();
const retriesByQuery = new Map<string, number>();

/**
 * The queue index a retry/skip pipeline is currently handling, or null. Two
 * detectors fire for the same stuck track — `onError` and the stall watchdog —
 * and each ends in "retry, else skip". Without this, a second one starting
 * while the first is still awaiting its search would walk another ladder step,
 * load a second alternate, and — since both end in `next()` on a miss — skip
 * two tracks at once. Claimed synchronously before the first `await`, so the
 * second caller always sees the claim (see retryUnplayable).
 */
let retryInFlight: number | null = null;

/**
 * A track that will not start gets more chances before it is skipped, each a
 * step down a ladder:
 *
 *   1. the same search, with every refused id excluded — the runner-up match
 *   2. the search again with "lyrics" appended — Indian labels (Saregama,
 *      T-Series, Zee, Sony) block EVERY copy of the official video from
 *      embedding, official and re-upload alike, so the runner-ups all answer
 *      error 150 too. Lyric videos are different uploads with different
 *      claims, and they are what actually plays for this catalogue.
 *   3. once more with exclusions, then give up and let the caller skip.
 *
 * A replacement that plays is written back over the query's memo, so the next
 * session starts from the good id instead of walking the ladder again.
 * Returns false when there is nothing further to try.
 */
export async function retryUnplayable(): Promise<boolean> {
  const s = usePlayer.getState();
  if (s.mode !== 'virtual') return false;
  const at = s.index;

  // Another pipeline is already handling this exact track (see retryInFlight).
  // Report "handled" (true) so the loser does not also skip — a false here would
  // send it down its own `next()`, advancing the queue a second time. `=== at`,
  // not truthiness, so index 0 is claimed like any other. Claimed below BEFORE
  // the first await, which in a single-threaded runtime makes this airtight.
  if (retryInFlight === at) return true;
  retryInFlight = at;
  try {
    const entry = s.tracks[at];
    if (!entry) return false;

    const query = entry.query ?? trackQuery(entry.title ?? '', entry.artist);
    if (!query.trim()) return false;
    if (entry.id) unplayableVideos.add(entry.id);

    const attempts = (retriesByQuery.get(query) ?? 0) + 1;
    if (attempts > 3) return false;
    retriesByQuery.set(query, attempts);

    const variant = attempts === 1 ? query : `${query} lyrics`;
    const id = await resolveQuery(variant, [...unplayableVideos]);
    // The listener may have moved on while we searched; do not yank them back.
    if (!id || unplayableVideos.has(id) || usePlayer.getState().index !== at) return false;

    usePlayer.getState().set({
      tracks: usePlayer.getState().tracks.map((t, i) => (i === at ? { ...t, id } : t)),
    });
    recordOurs('retry:alternate', { was: entry.id ?? null, now: id, attempt: attempts, variant: attempts > 1 });
    logEvent('track_realternated', { attempt: attempts });
    try {
      usePlayer.getState().player?.loadVideoById(id);
    } catch {
      return false;
    }
    // Confirmed playable only once PLAYING arrives; adoptGoodResolve does that.
    pendingGoodResolve = { query, id, index: at };
    return true;
  } finally {
    retryInFlight = null;
  }
}

/**
 * The replacement is only written over the memo once it actually PLAYS —
 * writing it when it merely loaded would enshrine one blocked video over
 * another.
 */
let pendingGoodResolve: { query: string; id: string; index: number } | null = null;

function adoptGoodResolve(player: YT.Player): void {
  if (!pendingGoodResolve) return;
  const { query, id, index } = pendingGoodResolve;
  const s = usePlayer.getState();
  if (s.index !== index) {
    pendingGoodResolve = null;
    return;
  }
  try {
    if (player.getVideoData?.()?.video_id === id) {
      rememberOverride(query, id);
      retriesByQuery.delete(query);
      pendingGoodResolve = null;
    }
  } catch {
    /* next PLAYING tries again */
  }
}

function onError(code: number): void {
  // 2 bad id · 5 html5 · 100 removed · 101/150 embedding disabled.
  const { tracks, set, player, mode } = usePlayer.getState();
  record('player:error', { code, streak: errorStreak });
  logEvent('player_error', { code, streak: errorStreak });

  /**
   * A SINGLE SONG THE AUDIO ENGINE COULD NOT PLAY — almost always a JioSaavn
   * miss (the song is not in their catalogue). There is nothing to skip to, so
   * fall back to the YouTube embed, which plays it. It will not continue in the
   * background there, so say so once. (A multi-track queue keeps its skip
   * behaviour — this only fires for a one-song queue.)
   */
  if (isAudioEngine(player) && mode === 'virtual' && tracks.length === 1 && tracks[0]?.id) {
    const id = tracks[0].id!;
    generation += 1;
    try {
      player?.destroy?.();
    } catch {
      /* element already gone */
    }
    const mount = document.getElementById(MOUNT_ID);
    if (mount && mount.tagName === 'IFRAME') {
      const fresh = document.createElement('div');
      fresh.id = MOUNT_ID;
      swapMount(mount, fresh);
    }
    creating = null;
    lastAttempt = Date.now();
    // Route THIS song to the embed instead of the audio engine that just failed
    // it — but stay `mode: 'virtual'`. Flipping to 'yt' dropped the one track
    // from the persisted queue (persist keeps tracks only for a virtual queue),
    // so a refresh had nothing to resume and reopened at track one. Kept
    // virtual, the song survives the reload and comes back where it was.
    embedOnly.add(id);
    set({
      player: null,
      playerReady: false,
      engine: 'yt',
      status: 'ready',
      error: null,
      // A persistent line under the title — a toast would be gone before it was
      // read. Cleared when the next song or list loads.
      backgroundUnavailable: true,
    });
    void createPlayer({
      list: null,
      videoId: id,
      autoplay: true,
      startAt: usePlayer.getState().position,
    }).catch(() => {});
    return;
  }

  if (!tracks.length) {
    set({
      status: 'error',
      error: 'That one will not play here. It may be private, taken down, or unavailable in your country.',
    });
    return;
  }

  /**
   * IN FRONT OF THE LISTENER, PLAY IT ON THE EMBED RATHER THAN SKIPPING IT.
   *
   * Measured over four real playlists, a quarter of the songs are not in
   * JioSaavn's catalogue in the form the video is — an indie upload, a Coke
   * Studio session, a film cut a minute longer than the release. Every one of
   * those was being skipped, which is what "none of the songs played" was.
   *
   * The video is always there, so its own sound is the one substitute that
   * cannot be the wrong recording. Handing the track to the embed costs
   * background playback FOR THAT SONG, which is a smaller loss than the song.
   *
   * Once per track: if the embed cannot play it either, this is no longer an
   * audio engine and the ladder below takes over.
   */
  const failed = tracks[usePlayer.getState().index]?.id;
  if (
    isAudioEngine(player) &&
    mode === 'virtual' &&
    tracks.length > 1 &&
    typeof document !== 'undefined' &&
    !document.hidden &&
    failed &&
    !embedOnly.has(failed)
  ) {
    embedOnly.add(failed);
    record('player:embed-fallback', { id: failed });
    logEvent('track_embed_fallback', {});
    // Say so on the screen: it plays now and stops when the phone locks, and
    // that is worth knowing before it happens rather than after.
    set({ backgroundUnavailable: true });
    syncEngineToMode();
    return;
  }

  /**
   * BEHIND A LOCKED PHONE, KEEP THE MUSIC GOING.
   *
   * The retry ladder below is right in front of the listener and wrong behind
   * them — see lib/backgroundSkip for the whole argument. Pass over what cannot
   * play here and move on, one sweep of the queue at most.
   */
  const action = unplayableAction({
    // In a jam, never: passing over a track is choosing a different song from
    // the rest of the room, and the room's song is not this device's to change.
    // It waits, and the timeline puts it back in step when it can play again.
    hidden: typeof document !== 'undefined' && document.hidden && !usePlayer.getState().jam,
    backgroundEngine: isAudioEngine(player),
    queueLength: tracks.length,
    streak: errorStreak + 1,
  });
  if (action !== 'retry') {
    errorStreak += 1;
    record('player:background-skip', { streak: errorStreak, action });
    if (action === 'stop') {
      set({ playing: false, error: 'Nothing in this list would play — stopped here.' });
      return;
    }
    window.setTimeout(usePlayer.getState().next, 500);
    return;
  }

  // An unplayable video in a song queue gets replacements before a skip — and
  // only a track that exhausted them counts toward giving up on the playlist,
  // or three replacement attempts per song would burn the whole budget on one.
  void retryUnplayable().then((replaced) => {
    if (replaced) return;
    errorStreak += 1;
    if (errorStreak >= Math.min(usePlayer.getState().tracks.length, 6)) {
      usePlayer.getState().set({ playing: false, error: 'Too many unplayable tracks in a row — stopped here.' });
      return;
    }
    window.setTimeout(usePlayer.getState().next, 500);
  });
}

export function destroyPlayer(): void {
  const { player, set } = usePlayer.getState();
  // Before destroying, so a build still in flight cannot report ready into a
  // store that has just been emptied.
  generation += 1;
  player?.destroy();
  creating = null;
  errorStreak = 0;
  set({ player: null, playerReady: false, engine: 'yt' });
}

// ── commands ────────────────────────────────────────────────────────────────

/**
 * Loads anything the user pasted: playlist URL, playlist id, video URL, video id.
 * Creates the player on first use, reuses it afterwards.
 */
/** Where a previous session stopped: track, and seconds into it. */
type Resume = { index: number; startAt: number };

/**
 * Does this text look like a link we can OPEN (a playlist/track/video URL or a
 * Mehfil share link), rather than a song to search for? Pure, no side effects —
 * so the search box can decide, per keystroke, whether to show an "Open link"
 * card instead of text-searching a URL. Mirrors the app's looksLikeLink.
 */
export function isImportableLink(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  const target = unwrapSelfLink(v) ?? v;
  return (
    // One of our own share links carries playlists but rewrites to no source,
    // so it has to be recognised on its own or the box text-searches the URL.
    !!selfShareLink(target) ||
    !!spotifyShortLink(target) ||
    !!parseArtistLink(target) ||
    !!channelLink(target) ||
    !!parseSource(target) ||
    !!parsePlaylistId(target) ||
    !!parseVideoId(target)
  );
}

/**
 * A YouTube CHANNEL link, but only when the text actually looks like a link or
 * an @handle — NOT a bare word. channelPath itself treats a lone word as the
 * handle someone forgot to prefix (great in the dedicated connector box), which
 * would wrongly flag every one-word SEARCH here as an openable link.
 */
function channelLink(value: string): string | null {
  const v = value.trim();
  const looksLink = /youtube\.com/i.test(v) || v.startsWith('@') || /^https?:/i.test(v);
  return looksLink ? channelPath(v) : null;
}

/**
 * Resolve an artist link to its display name, opening the artist screen. Returns
 * true if it handled the link (a name resolved, or an artist link that failed —
 * either way it must not fall through to the import path). null-ish name shows
 * an error via the caller.
 */
async function openArtistLink(link: NonNullable<ReturnType<typeof parseArtistLink>>): Promise<
  { ok: boolean; error?: string; detailKey?: string | null }
> {
  let name: string | null = null;
  if ('name' in link) {
    name = link.name;
  } else {
    const data = await apiFetch<{ name?: string }>(`/api/${link.resolve}/artist?id=${link.id}`);
    name = data?.name ?? null;
  }
  if (!name) return { ok: false, error: 'Could not open that artist.' };
  usePlayer.getState().set({ artistView: name });
  return { ok: true, detailKey: null };
}

/**
 * Open a pasted/typed link — the shared body of the paste box and the search
 * box's "Open link" card. Unwraps a Mehfil self-link, then imports (non-YouTube)
 * or loads (YouTube) it. Returns the list key to open its detail screen, or null
 * for a lone track/video. Counts as the autoplay-unlocking user gesture.
 */
export async function openPastedLink(
  value: string,
): Promise<{ ok: boolean; error?: string; detailKey?: string | null }> {
  const v = value.trim();
  if (!v) return { ok: false };
  usePlayer.getState().set({ unlocked: true });
  // A spotify.link mobile short link hides the real entity behind a redirect —
  // expand it, then open the canonical URL like any other Spotify link.
  const short = spotifyShortLink(v);
  if (short) {
    const data = await apiFetch<{ url?: string }>(`/api/spotify/resolve?u=${encodeURIComponent(short)}`);
    if (!data?.url) return { ok: false, error: 'Could not open that Spotify link.' };
    return openPastedLink(data.url);
  }
  const target = unwrapSelfLink(v) ?? v;
  /**
   * One of our own share links, pasted rather than arrived on. Handed to the
   * SAME importer the address bar uses, so a pasted link and a followed link
   * behave identically: every playlist it carries is saved, and a share of one
   * source list then opens and plays. (Its address-bar tidy-up is a no-op here
   * — the params it strips are not on the page we are standing on.)
   */
  const shared = selfShareLink(target);
  if (shared) {
    await importSharedFromUrl(shared.bundle, shared.code, openPastedLink);
    return { ok: true };
  }
  // An artist link (any platform) resolves to a name and opens the artist
  // screen — it has no track list to import.
  const artist = parseArtistLink(target);
  if (artist) return openArtistLink(artist);
  // A YouTube channel link has no single playable item — open the Library's
  // Connectors panel pre-filled with it, so its public playlists can be brought
  // across (the machinery that panel already runs).
  if (channelLink(target)) {
    usePlayer.getState().set({ libraryOpen: true, connectorSeed: target });
    return { ok: true, detailKey: null };
  }
  const source = parseSource(target);
  const result = source ? await loadImport(target, true) : loadList(target, true);
  if (!result.ok) return { ok: false, error: result.error ?? 'Could not read that link.' };
  const key = source ? (source.kind === 'track' ? null : target.trim()) : parsePlaylistId(target);
  return { ok: true, detailKey: key };
}

export function loadList(
  input: string,
  autoplay = true,
  /** Only passed when reopening the list this browser was last playing. */
  resume?: Resume,
): { ok: boolean; error?: string } {
  const list = parsePlaylistId(input);
  const videoId = list ? null : parseVideoId(input);

  if (!list && !videoId) {
    return { ok: false, error: explainBadLink(input) };
  }
  /**
   * A MIX takes a different route entirely — it has to be read and then played
   * as a queue of our own, because the embed rejects `list=RD…` with error 150.
   * Started here rather than returned as a failure so that every caller (the
   * paste box, a restore, the library) gets mixes without knowing about them.
   */
  if (list && isMix(list)) {
    void loadMix(list, mixSeed(list, parseVideoId(input)), autoplay, resume);
    return { ok: true };
  }
  if (list && isRadioList(list)) {
    return {
      ok: false,
      error: 'Watch Later and Liked Videos are private to your account, so they cannot be opened here.',
    };
  }

  const state = usePlayer.getState();
  /**
   * `everPlayed` counts as well as `unlocked`, and that is what makes a refresh
   * pick the music back up by itself. `unlocked` is false on every fresh page,
   * so without this a reload only ever CUED the track — the browser was never
   * asked. Asking costs nothing: one that refuses leaves the track cued exactly
   * as before, the reconcile loop knows not to treat that as a stall, and the
   * first tap anywhere starts it.
   */
  const shouldPlay = autoplay && (state.unlocked || state.everPlayed);

  state.set({
    status: 'loading',
    error: null,
    // A YouTube PLAYLIST stays on the embed (it owns its own running order). A
    // single video becomes a one-track VIRTUAL queue, so — when a stream backend
    // is configured — it plays through the JioSaavn audio engine, which is what
    // keeps it going in the background and puts controls on the lock screen. With
    // no backend it falls straight back to the embed, exactly as before.
    mode: list ? 'yt' : 'virtual',
    backgroundUnavailable: false,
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
    /**
     * The INTENT is the listener's; whether sound is allowed yet is the
     * browser's business. Recording it here is what makes a playlist that opens
     * from a link start on its own the moment it is permitted — either straight
     * away, or on the first touch of the page.
     */
    intent: autoplay ? 'play' : 'pause',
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
  // A YouTube playlist needs the iframe embed. If the live player is the
  // background <audio> engine (a virtual queue — import/mix/own-list — was
  // playing), its loadPlaylist is an inert no-op: the old track would keep
  // playing while the playlist never loads (status stuck 'loading' → the dead-
  // list watchdog). syncEngineToMode can't rescue it either, since mode is now
  // 'yt' so audioEngineAvailable() is false. Rebuild around the iframe instead.
  if (list && isAudioEngine(player)) {
    destroyPlayer();
    void createPlayer({
      list,
      videoId,
      autoplay: shouldPlay,
      index: resume?.index,
      startAt: resume?.startAt,
    }).catch((error: Error) => usePlayer.getState().set({ status: 'error', error: error.message }));
    return { ok: true };
  }
  try {
    if (list) {
      const args = { listType: 'playlist' as const, list, index: 0, startSeconds: 0 };
      if (shouldPlay) player.loadPlaylist(args);
      else player.cuePlaylist(args);
    } else if (videoId) {
      if (shouldPlay) player.loadVideoById(videoId);
      else player.cueVideoById(videoId);
      hydrateTitles([videoId], null);
    }
  } catch {
    // The player object outlived its iframe (a stale player — see the generation
    // notes above). Calling into it throws "reading 'src' of null" from the YT
    // widget and, uncaught, white-screens the whole app — which is what opening
    // the Recap on a fresh single-video page did. Rebuild around the request; the
    // fresh embed plays it.
    destroyPlayer();
    void createPlayer({
      list,
      videoId,
      autoplay: shouldPlay,
      index: resume?.index,
      startAt: resume?.startAt,
    }).catch((error: Error) => usePlayer.getState().set({ status: 'error', error: error.message }));
    if (videoId) hydrateTitles([videoId], null);
  }
  return { ok: true };
}

/**
 * Where to reopen at — but only for the list this browser was actually playing.
 *
 * A link someone else shared is exactly the same shape as our own, and dropping
 * a stranger into the middle of track 9 because that is where THIS browser
 * stopped would be baffling. So a URL naming a different list resumes nothing.
 */
function resumePoint(saved: { index: number; position: number }, sameList: boolean): Resume | undefined {
  if (!sameList) return undefined;
  if (saved.index === 0 && saved.position <= 5) return undefined;
  return { index: saved.index, startAt: saved.position };
}

/**
 * Where you were, kept in the ADDRESS BAR — `&i=<track>&t=<seconds>` — so a
 * refresh resumes there even when nothing was saved to storage.
 *
 * The queue, index and position are also persisted to localStorage, but on an
 * account with a big library that store fills up, and the write that fails is
 * silent: the last thing saved wins, and the ongoing index/position updates are
 * exactly what gets dropped. The reload then reopened the playlist at track one
 * with everything else intact — "it does not continue where I was." The URL is
 * immune to that, so the resume point lives here too and takes precedence.
 */
export function writeResumeToUrl(): void {
  if (typeof window === 'undefined') return;
  const s = usePlayer.getState();
  const params = new URLSearchParams(window.location.search);
  // Only when the address bar already names the source, so a refresh reopens it.
  if (!(params.has('im') || params.has('sp') || params.has('list')) || !s.tracks.length) return;
  params.set('i', String(Math.max(0, s.index)));
  params.set('t', String(Math.max(0, Math.floor(s.position))));
  try {
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  } catch {
    /* replaceState can throw in rare embedded contexts — resume just falls back */
  }
}

/** The resume point carried in the URL, if any — see writeResumeToUrl. */
function urlResumePoint(params: URLSearchParams): Resume | undefined {
  const i = params.get('i');
  if (i == null) return undefined;
  const index = Number(i);
  const startAt = Number(params.get('t') ?? 0);
  if (!Number.isFinite(index) || index < 0) return undefined;
  return { index, startAt: Number.isFinite(startAt) && startAt > 0 ? startAt : 0 };
}

/**
 * Join a jam by code — look the room up and set it, which the jam engine picks
 * up to enter and ask to be let in. Returns whether a room was found. Used by a
 * scanned/typed code and by the deferred join after signing in. Fails soft
 * (Firebase off / no such room → false, and clears the pending flag).
 */
export async function joinJam(code: string): Promise<boolean> {
  const wanted = readJamCode(code);
  if (!wanted) {
    usePlayer.getState().set({ jamPendingJoin: null });
    return false;
  }
  const room = await findJam(wanted);
  // Joining (a link/QR/typed code) → this device is a follower, not the host.
  usePlayer.getState().set({ jamPendingJoin: null, ...(room ? { jam: room, jamHost: false, jamInvite: null } : {}) });
  return room != null;
}

/** Restores the room from a shared link, falling back to the last list used. */
export function restoreSession(): void {
  // A clean per-visit "web opened" marker (plus a one-time first-visit), before
  // any of the URL-branch early returns below, so every load is counted.
  markOpen();
  const params = new URLSearchParams(window.location.search);
  const urlResume = urlResumePoint(params);

  // A bundle link (?s=code or ?bundle=…) carries playlists: a whole library is
  // imported and stops here; a single shared playlist is saved and then opened.
  if (params.has('s') || params.has('bundle')) {
    void importSharedFromUrl(params.get('bundle'), params.get('s'), openPastedLink);
    return;
  }

  // A shared artist link (?artist=<name>) opens that artist's screen.
  const sharedArtist = params.get('artist')?.trim();
  if (sharedArtist) {
    usePlayer.getState().set({ artistView: sharedArtist.slice(0, 120), unlocked: true });
    return;
  }

  /**
   * A shared SONG that had no video id to name it by (`?song=<title>&by=<who>`).
   * Most of the catalogue is like this until something resolves a match, and
   * those shares used to arrive as a link to the front page — see songShareUrl.
   * It is played by name, exactly as picking it out of a search is.
   */
  const sharedSong = params.get('song')?.trim();
  if (sharedSong) {
    const by = params.get('by')?.trim().slice(0, 120);
    const title = sharedSong.slice(0, 200);
    playTasteTracks(
      [{ title, ...(by ? { artist: by } : {}), query: trackQuery(title, by), saavn: true }],
      0,
      title,
    );
    return;
  }

  const saved = usePlayer.getState();

  /**
   * A JAM LINK OVERRIDES EVERYTHING BELOW, because it is not a request to play
   * something — it is a request to join a room that is already playing.
   *
   * Whatever this browser was last listening to is left exactly where it was;
   * the room's timeline arrives in a moment and takes over from there, and
   * leaving the jam gives the queue back untouched. Restoring the old list
   * first would mean two songs starting, one of them about to be interrupted.
   *
   * Signed in → send the join request now (the host still approves, and this
   * device hears nothing until they do — so auto-join is safe, and it is what a
   * scanned QR should do). Signed out → open the sheet's sign-in prompt and
   * remember the code; the join fires the moment they're in (see watchAuth).
   */
  const jamCode = jamFromUrl(window.location.href);
  if (jamCode) {
    const st = usePlayer.getState();
    st.set({ jamOpen: true, jamInvite: jamCode });
    if (st.user) void joinJam(jamCode);
    else st.set({ jamPendingJoin: jamCode });
    return;
  }

  /**
   * A QUEUE THAT IS NO LONGER ANY ONE PLAYLIST comes back from storage, not
   * from its source.
   *
   * Merge two playlists, drag a row, add a song — and the queue stops being
   * something a link can describe. Reopening it from `?list=…` fetched the
   * original list again and quietly threw the rest away: the merge survived
   * until the first refresh and then did not, which is worse than never having
   * worked. So the tracks themselves are kept (see `partialize` in the store),
   * and put straight back.
   *
   * Only for THIS browser's own queue, and only when the address bar still
   * names it: a link someone else shared has the same shape, and handing them
   * a stranger's merged queue would be baffling.
   */
  if (saved.mode === 'virtual' && saved.tracks.length && ownsAddress(params, saved)) {
    restoreQueue(urlResume);
    return;
  }

  /**
   * A shared import: `/?im=<the source link>`, and the older `/?sp=playlist/<id>`
   * from when Spotify was the only source there was. Links in that shape are
   * out in the world already, so they are still understood.
   */
  const sp = params.get('sp');
  const imported = params.get('im') ?? (sp ? `https://open.spotify.com/${sp}` : null);
  if (imported) {
    /**
     * The same rule as a YouTube list: pick up where THIS browser left off, and
     * only when it is the list this browser was playing. `sourceUrl` is what
     * makes that knowable, which is why it is persisted.
     */
    const here = parseSource(imported);
    const before = saved.sourceUrl ? parseSource(saved.sourceUrl) : null;
    const sameList =
      !!here && !!before && before.platform === here.platform && before.id === here.id;
    // The URL's own resume point wins — it survives a storage write that the
    // persisted index/position did not. Fall back to the saved point otherwise.
    void loadImport(imported, true, urlResume ?? resumePoint(saved, sameList));
    return;
  }

  const fromUrl = params.get('list') ?? params.get('v');
  /**
   * A mix needs both halves — the list names the mix, the `v` names the video
   * it was generated around, and a curated mix (`RDCLAK5…`) cannot be reopened
   * without it. So the whole link is reassembled rather than just the id.
   */
  const seed = params.get('v');
  const wanted =
    fromUrl && seed && params.get('list')
      ? `https://www.youtube.com/watch?v=${seed}&list=${params.get('list')}`
      : (fromUrl ?? saved.listId);
  if (!wanted) {
    /**
     * NOTHING ASKED FOR, BUT EXACTLY ONE PLAYLIST SAVED — open it.
     *
     * The home has one thing to offer, so offer it rather than showing an empty
     * landing with a single card to click. Cued, not forced: this runs before
     * any gesture, so `unlocked` is deliberately left off (that is why openSaved
     * is not used) — the list is dispatched exactly as reopening it would, and
     * the first tap starts it. With two or more, the listener chooses.
     */
    if (saved.library.length === 1) {
      const only = saved.library[0];
      if (only.source === 'import' || only.source === 'spotify') {
        void loadImport(only.list, true);
      } else if (only.source === 'mix' && only.seed) {
        loadList(`https://www.youtube.com/watch?v=${only.seed}&list=${only.list}`, true);
      } else {
        loadList(only.list, true);
      }
    }
    return;
  }

  /**
   * Pick up where this browser left off — the behaviour every real player has,
   * and the reason reopening Spotify does not start you at track 1.
   *
   * Only when the list being opened is the one we saved. A link someone else
   * shared happens to be the same shape, and dropping a stranger into the
   * middle of track 9 because that is where THIS browser stopped would be
   * baffling. So a URL naming a different list resumes nothing.
   */
  // URL resume point wins (survives a failed storage write); otherwise the
  // saved point, and only when the link is the one this browser was playing.
  const resume = urlResume ?? resumePoint(saved, !fromUrl || fromUrl === saved.listId);

  /**
   * Ask for playback. Browsers refuse audible autoplay to a page nobody has
   * touched yet, so this often lands as a cue rather than a play — and that is
   * fine: the intent is recorded, and the first click, key or tap anywhere
   * starts it. Nothing skips or errors in the meantime.
   */
  loadList(wanted, true, resume);
}

/**
 * Does the address bar still name the queue this browser has in storage?
 *
 * An empty query does: that is a plain reopen. A `?list=`/`?im=` naming the
 * same thing does. Anything else is somebody else's link, and their list wins.
 */
function ownsAddress(
  params: URLSearchParams,
  saved: { listId: string | null; sourceUrl: string | null },
): boolean {
  const sp = params.get('sp');
  const imported = params.get('im') ?? (sp ? `https://open.spotify.com/${sp}` : null);
  if (imported) {
    const here = parseSource(imported);
    const before = saved.sourceUrl ? parseSource(saved.sourceUrl) : null;
    return !!here && !!before && here.platform === before.platform && here.id === before.id;
  }

  const list = params.get('list');
  if (list) return list === saved.listId;
  // `?v=` names one video, which is a different thing from the saved queue.
  if (params.get('v')) return false;
  return true;
}

/**
 * Puts a kept queue back on screen exactly as it was.
 *
 * Nothing is fetched and nothing is re-derived: the songs, the running order
 * and the place in it are all already here. Playback is left to the reconcile
 * loop, the same as every other cold open — the browser will not make a sound
 * before the page is touched anyway, and the intent recorded here is what makes
 * that first touch start the music.
 */
function restoreQueue(override?: Resume): void {
  const saved = usePlayer.getState();
  // The URL's resume point wins when present (see writeResumeToUrl) — the
  // persisted index/position can be stale when the storage write failed.
  const wantIndex = override?.index ?? saved.index;
  const wantPos = override?.startAt ?? saved.position;
  const at = Math.min(Math.max(0, wantIndex), saved.tracks.length - 1);

  saved.set({
    status: 'ready',
    error: null,
    index: at,
    position: at === wantIndex ? wantPos : 0,
    duration: 0,
    playing: false,
    intent: 'play',
    queueOpen: false,
    libraryOpen: false,
  });
  logEvent('queue_restored', { count: saved.tracks.length });

  // Names for anything that lost them — an imported track keeps its title, a
  // YouTube one may have been saved before oEmbed answered.
  const nameless = saved.tracks.filter((t) => t.id && !t.artist).map((t) => t.id!);
  if (nameless.length) hydrateTitles(nameless.slice(0, 200), null);

  if (usePlayer.getState().unlocked) ensurePlayer();
}

/**
 * A jam replaces what a follower was playing with the room's song. These two
 * capture that pre-jam playback on JOIN and put it back on LEAVE, so leaving a
 * jam continues your own song from where it was rather than stranding you on the
 * room's last one — the app does the same. Only a follower ever captures (a host
 * keeps their own playback throughout).
 */
export type JamResumeSnapshot = {
  mode: 'yt' | 'virtual';
  listId: string | null;
  listTitle: string;
  listArt: string | null;
  sourceUrl: string | null;
  tracks: Track[];
  index: number;
  position: number;
};

export function snapshotForJam(): JamResumeSnapshot | null {
  const s = usePlayer.getState();
  if (!s.tracks.length) return null;
  return {
    mode: s.mode,
    listId: s.listId,
    listTitle: s.listTitle,
    listArt: s.listArt,
    sourceUrl: s.sourceUrl,
    tracks: s.tracks,
    index: s.index,
    // Off the player, not the throttled store timer — see local() in jamEngine.
    position: s.player?.getCurrentTime?.() ?? s.position,
  };
}

export function resumeAfterJam(snap: JamResumeSnapshot): void {
  // A VIRTUAL queue (a single song, a merged/own list) lives entirely in
  // `tracks`, so put it straight back at the same place — exactly as a cold
  // restore does. A YouTube PLAYLIST is re-opened by its id, which is how the
  // embed owns its own running order.
  if (snap.mode === 'virtual' && snap.tracks.length) {
    const st = usePlayer.getState();
    st.set({
      status: 'ready',
      mode: 'virtual',
      listId: snap.listId,
      listTitle: snap.listTitle,
      listArt: snap.listArt,
      sourceUrl: snap.sourceUrl,
      tracks: snap.tracks,
      index: Math.min(Math.max(0, snap.index), snap.tracks.length - 1),
      position: snap.position,
      duration: 0,
      error: null,
      playing: false,
      intent: 'play',
      backgroundUnavailable: false,
      truncated: false,
    });
    if (st.unlocked) ensurePlayer();
    return;
  }
  if (snap.listId) {
    loadList(snap.listId, true, { index: snap.index, startAt: snap.position });
  }
}

/**
 * Opens a YouTube Mix as a queue of our own.
 *
 * The embed cannot play `list=RD…` at all — it answers error 150 — so the mix's
 * contents are read server-side and played the same way an imported Spotify
 * list is: a VIRTUAL queue that we advance ourselves. Every track already has a
 * video id, so there is nothing to search for and playback starts as promptly
 * as a normal playlist.
 *
 * A mix is generated fresh each time YouTube is asked, so it is deliberately
 * not cached the way an imported list is: reopening one is meant to give you
 * the mix as it is now.
 */
async function loadMix(
  listId: string,
  seed: string | null,
  autoplay: boolean,
  resume?: Resume,
): Promise<void> {
  if (!seed) {
    usePlayer.getState().set({
      status: 'error',
      error:
        'That mix link is missing the video it was built around. Copy the link from the video itself, not from the sidebar.',
    });
    return;
  }

  usePlayer.getState().set({
    status: 'loading',
    error: null,
    mode: 'virtual',
    backgroundUnavailable: false,
    sourceUrl: null,
    listId,
    listTitle: 'YouTube Mix',
    listArt: null,
    tracks: [],
    index: 0,
    position: 0,
    duration: 0,
    truncated: false,
    playing: false,
    intent: autoplay ? 'play' : 'pause',
    queueOpen: false,
    libraryOpen: false,
  });

  window.history.replaceState(null, '', `${window.location.pathname}?list=${listId}&v=${seed}`);

  const data = await apiFetch<{ title?: string; tracks?: ListedTrack[]; error?: string }>(
    `/api/mix?list=${encodeURIComponent(listId)}&v=${encodeURIComponent(seed)}`,
  );

  if (!data?.tracks?.length) {
    usePlayer.getState().set({
      status: 'error',
      error: data?.error ?? 'Could not read that mix.',
      mode: 'yt',
    });
    return;
  }

  // Clamped: a mix is regenerated on each visit, so the track it was left on
  // may not exist any more.
  const at = Math.min(resume?.index ?? 0, data.tracks.length - 1);
  usePlayer.getState().set({
    status: 'ready',
    // YouTube names the mix after its seed ("Mix - <video title>"), which says
    // far more than a generic label would.
    listTitle: data.title || 'YouTube Mix',
    tracks: data.tracks.map((t) => ({
      id: t.id,
      title: t.title,
      ...(t.seconds ? { seconds: t.seconds } : {}),
    })),
    index: at,
    position: at === (resume?.index ?? 0) ? (resume?.startAt ?? 0) : 0,
  });
  hydrateTitles(
    data.tracks.map((t) => t.id),
    null,
  );
  logEvent('mix_load', { count: data.tracks.length });

  /**
   * Not unlocked yet is the usual case for a pasted or reopened link. Nothing
   * more to do: the intent is recorded above, and the reconcile loop builds the
   * embed around the current track as soon as the browser allows sound.
   */
  if (!(autoplay && usePlayer.getState().unlocked)) return;
  if (usePlayer.getState().player) await usePlayer.getState().playVirtual(at);
  else ensurePlayer();
}

/**
 * Imports a playlist, album or track from a service that is not YouTube —
 * Spotify, Apple Music, JioSaavn, Gaana or Deezer.
 *
 * NONE of their audio is playable here: Spotify's is DRM-protected and only
 * their own SDK can decode it, and the rest are no different. So what gets
 * imported is the SONG LIST — titles, artists, durations, covers. Each song is
 * then matched to its YouTube video and played through the same embed as
 * everything else, which is why this ends up as a "virtual" queue that we
 * advance ourselves.
 */
type ImportPayload = {
  platform: Platform;
  kind: string;
  title: string;
  art?: string | null;
  tracks: {
    title: string;
    artist: string;
    durationMs: number;
    sid?: string | null;
    art?: string | null;
  }[];
};

/** Puts an imported list on screen. Used by both the cached and fresh paths. */
function applyImportedList(data: ImportPayload, autoplay: boolean): Track[] {
  const tracks: Track[] = data.tracks.map((t) => ({
    title: t.title,
    artist: t.artist,
    query: trackQuery(t.title, t.artist),
    // The source's own length, so the audio picked for this song can be
    // checked against it rather than trusted on its title alone.
    ...(t.durationMs > 0 ? { seconds: Math.round(t.durationMs / 1000) } : {}),
    ...(t.sid ? { sid: t.sid } : {}),
    // Every source but Spotify hands out each song's own cover with the list,
    // so the queue is complete from the first paint rather than filling in.
    ...(t.art ? { art: t.art } : {}),
  }));

  usePlayer.getState().set({
    status: 'ready',
    listTitle: data.title,
    listArt: data.art ?? null,
    tracks,
    // Nothing is dropped from an import any more, so nothing to warn about.
    truncated: false,
    intent: autoplay ? 'play' : 'pause',
  });
  void hydrateSpotifyArt();
  return tracks;
}

/**
 * Everything that happens once an imported list is on screen: own the address
 * bar, warm the next few searches, and start playing if that was asked for.
 * Shared, so a list restored from cache behaves exactly like a fresh import.
 */
async function startImportedList(
  sourceUrl: string,
  tracks: Track[],
  autoplay: boolean,
  resume?: Resume,
): Promise<void> {
  /**
   * The address bar is the share link, and for an import it carries the whole
   * source URL. It used to be `?sp=<kind>/<id>`, which only ever described a
   * Spotify link; `?im=` is the same idea for any of them, and `?sp=` is still
   * accepted on the way in so links already shared keep working.
   */
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}?im=${encodeURIComponent(sourceUrl)}`,
  );

  await beginVirtualQueue(tracks, autoplay, resume);
}

/**
 * Getting a virtual queue actually playing: warm the next few searches, then
 * start — building an embed around the first track when there is not one yet.
 *
 * Split out of `startImportedList` so a playlist the listener built themselves
 * begins exactly the same way. The only thing that differed between them was
 * the address bar, which is the caller's business.
 */
async function beginVirtualQueue(
  tracks: Track[],
  autoplay: boolean,
  resume?: Resume,
): Promise<void> {
  // Warm tracks 2-4 only. Batching track 1 in here would make the first play
  // wait on every search in the batch, since each one is a ~1MB page fetch
  // resolved sequentially server-side.
  prefetchQueries(tracks.slice(1, 4).map((t) => t.query ?? '').filter(Boolean));

  // Shuffle on (and not resuming a session) → start on a RANDOM song, the way
  // Spotify's shuffle-play does, rather than always the first.
  const at =
    resume?.index ??
    (usePlayer.getState().shuffle && tracks.length > 1
      ? Math.floor(Math.random() * tracks.length)
      : 0);

  // A user-opened playlist plays now; the prepared manual queue keeps following
  // the current song. Only the plain, non-shuffle, non-resume open (index 0) —
  // a session resume has no pending manual queue anyway, and shuffle picks a
  // random start where a fixed "after current" insert would be surprising.
  if (!resume && !usePlayer.getState().shuffle) {
    usePlayer.getState().injectManualQueue();
  }

  /**
   * Not unlocked yet — the usual case for a link opened cold, since browsers
   * refuse sound to a page nobody has touched. Nothing more to do here: the
   * intent is already recorded, and the reconcile loop builds the embed and
   * starts at the resume point as soon as it is allowed.
   */
  if (!(autoplay && usePlayer.getState().unlocked)) return;

  if (!usePlayer.getState().player) {
    // No embed yet: build one around the resumed track's match.
    const entry = tracks[at] ?? tracks[0];
    const first = entry?.query ? await resolveQuery(entry.query) : null;
    if (first) {
      usePlayer.getState().set({
        tracks: usePlayer.getState().tracks.map((t, i) => (i === at ? { ...t, id: first } : t)),
      });
      await createPlayer({
        list: null,
        videoId: first,
        autoplay: true,
        startAt: resume?.startAt,
      }).catch(() => {});
    }
    return;
  }
  await usePlayer.getState().playVirtual(at);
}

export async function loadImport(
  input: string,
  autoplay = true,
  /** Only passed when reopening the list this browser was last playing. */
  resume?: Resume,
): Promise<{ ok: boolean; error?: string }> {
  // Compliance mode disables the third-party importers (Spotify/Apple/Deezer/
  // Gaana), which read those services' pages. YouTube playlists are unaffected —
  // they play through YouTube's own embed, not this path.
  if (SAFE_MODE) {
    const msg = 'Importing from other services is turned off here. Paste a YouTube link instead.';
    usePlayer.getState().set({ status: 'error', error: msg });
    return { ok: false, error: msg };
  }

  const parsed = parseSource(input);
  if (!parsed) {
    return {
      ok: false,
      error: 'That does not look like a playlist link. In the app you copied it from, tap Share and then Copy link.',
    };
  }
  const name = PLATFORM_NAME[parsed.platform];

  const state = usePlayer.getState();
  state.set({
    status: 'loading',
    error: null,
    mode: 'virtual',
    backgroundUnavailable: false,
    sourceUrl: input.trim(),
    listId: null,
    listTitle: '',
    listArt: null,
    tracks: [],
    // Where the last session stopped, so the transport reads correctly from the
    // first paint instead of showing track 1 at 0:00 and then jumping.
    index: resume?.index ?? 0,
    position: resume?.startAt ?? 0,
    duration: 0,
    truncated: false,
    playing: false,
    // Same as a YouTube list: the intent is recorded now, sound follows as soon
    // as the browser allows it.
    intent: autoplay ? 'play' : 'pause',
    queueOpen: false,
    libraryOpen: false,
  });

  /**
   * THE IMPORTED LIST IS CACHED IN THIS BROWSER, and that is what makes a
   * refresh reliable.
   *
   * Reading a playlist means fetching the source's own page from our server,
   * and that fetch is not guaranteed: a shared host's address can be throttled
   * or refused, and the whole import then failed with "could not read that
   * link" — for a playlist that was on screen and playing a second earlier.
   *
   * A song list does not change from one minute to the next, so it is kept and
   * re-used. A refresh renders from the cache immediately and only then asks
   * the source again, quietly, to pick up any edits. If that request fails,
   * nothing is said and nothing is lost.
   */
  const cacheKey = `${parsed.platform}:${parsed.kind}:${parsed.id}`;
  const cached = cacheGet<ImportPayload>('splist', cacheKey);
  if (cached?.tracks?.length) applyImportedList(cached, autoplay);

  const data = await apiFetch<ImportPayload & { error?: string }>(
    `/api/import?url=${encodeURIComponent(input.trim())}`,
  );

  if (!data?.tracks?.length) {
    if (cached?.tracks?.length) {
      // Already on screen from the cache; a failed refresh is not the
      // listener's problem, so it starts exactly as it would have.
      logEvent('import_cached', { platform: parsed.platform, count: cached.tracks.length });
      await startImportedList(input.trim(), usePlayer.getState().tracks, autoplay, resume);
      return { ok: true };
    }
    const error =
      data?.error ?? `Could not read that ${name} link. It has to be a public playlist, album or track.`;
    usePlayer.getState().set({ status: 'error', error, mode: 'yt', sourceUrl: null });
    return { ok: false, error };
  }

  cacheSet('splist', cacheKey, {
    platform: parsed.platform,
    kind: data.kind,
    title: data.title,
    art: data.art ?? null,
    tracks: data.tracks,
  });

  const tracks = applyImportedList(data, autoplay);
  logEvent('import_list', { platform: parsed.platform, kind: data.kind, count: tracks.length });
  await startImportedList(input.trim(), tracks, autoplay, resume);
  return { ok: true };
}

/**
 * Keep an album/playlist LINK in the library WITHOUT playing it — the search
 * results' save button. Read exactly as loadImport reads it (and cached the same
 * way, so opening it later is instant), then pinned, so it sits with the
 * playlists the listener chose. The queue that is playing is not touched.
 * Returns an error sentence, or null when saved.
 */
export async function saveImportLink(
  url: string,
  title?: string,
  /**
   * Pin it to the top of the library. OFF by default: keeping a list is not the
   * same as putting it first, and the commoner call — opening something to look
   * at it — must not reorder a library somebody arranged themselves. The save
   * button asks for it; browsing does not. Never UNPINS: a list already pinned
   * stays pinned when it is opened again (see rememberList).
   */
  pin = false,
): Promise<string | null> {
  const input = url.trim();
  const parsed = parseSource(input);
  if (!parsed) return 'That does not look like a playlist link.';
  if (parsed.kind === 'track') return 'That is a single song — play it and it joins your Mixes.';
  if (SAFE_MODE) return 'Importing from other services is turned off here.';
  const data = await apiFetch<ImportPayload & { error?: string }>(
    `/api/import?url=${encodeURIComponent(input)}`,
  );
  if (!data?.tracks?.length) return data?.error ?? 'Could not read that link right now.';
  cacheSet('splist', `${parsed.platform}:${parsed.kind}:${parsed.id}`, {
    platform: parsed.platform,
    kind: data.kind,
    title: data.title,
    art: data.art ?? null,
    tracks: data.tracks,
  });
  const entry = {
    list: input,
    title: title ?? data.title,
    count: data.tracks.length,
    savedAt: Date.now(),
    source: 'import' as const,
  };
  if (pin) usePlayer.getState().saveToLibrary(entry);
  else usePlayer.getState().rememberList(entry);
  logEvent('playlist_save', { count: data.tracks.length });
  return null;
}

/**
 * ADDS TO THE QUEUE THAT IS ALREADY PLAYING, instead of replacing it.
 *
 * Accepts everything the paste box does — a single video, a YouTube playlist, a
 * Spotify playlist, album or track — because "add this" and "play this" should
 * not have different ideas about what a link is.
 *
 * Nothing here interrupts playback. A YouTube playlist is read from its page
 * rather than loaded into the embed, precisely so the current song keeps going
 * while its contents arrive.
 */
export async function addToQueue(input: string): Promise<{ ok: boolean; added?: number; error?: string }> {
  // A Mehfil share link is unwrapped to the source it carries first, so adding
  // one of our own links merges what it points to.
  const raw = unwrapSelfLink(input.trim()) ?? input.trim();
  if (!raw) return { ok: false, error: 'Paste a link first.' };

  /**
   * ONE OF OUR OWN SHARE LINKS. It names playlists rather than a source, so
   * there is nothing for `unwrapSelfLink` to rewrite it to — which is why
   * pasting one here used to fall through every branch below and come back as
   * "could not read that link".
   *
   * Merging it means merging what it holds: each list it carries is added in
   * turn, a reopenable one through this same function (so a Spotify list in a
   * share link imports exactly as the bare Spotify link would) and a built one
   * from the songs travelling inside the link.
   */
  const shared = selfShareLink(raw);
  if (shared) {
    const b = shared.bundle ?? (shared.code ? await fetchShareCode(shared.code) : null);
    const lists = b ? decodePlaylistBundle(b) : [];
    if (!lists.length) return { ok: false, error: 'That share link could not be opened.' };
    let added = 0;
    const failed: string[] = [];
    for (const l of lists) {
      if (l.url) {
        const res = await addToQueue(l.url);
        if (res.ok) added += res.added ?? 0;
        else failed.push(l.title);
      } else if (l.tracks.length) {
        added += usePlayer.getState().appendTracks(l.tracks);
      }
    }
    // Every list failing is a failure; some failing still added something, and
    // saying "0 added" would read as a bug rather than a partial import.
    if (!added && failed.length) {
      return { ok: false, error: 'That share link could not be opened.' };
    }
    return finishAdd(added);
  }
  if (!usePlayer.getState().tracks.length) {
    return { ok: false, error: 'Nothing is playing yet — load a playlist first.' };
  }

  // ── An import: playlist, album or single track ──────────────────────────
  const source = parseSource(raw);
  if (source) {
    const data = await apiFetch<ImportPayload & { error?: string }>(
      `/api/import?url=${encodeURIComponent(raw)}`,
    );
    if (!data?.tracks?.length) {
      return {
        ok: false,
        error:
          data?.error ?? `Could not read that ${PLATFORM_NAME[source.platform]} link. It has to be public.`,
      };
    }
    const added = usePlayer.getState().appendTracks(
      data.tracks.map((t) => ({
        title: t.title,
        artist: t.artist,
        query: trackQuery(t.title, t.artist),
        ...(t.sid ? { sid: t.sid } : {}),
        ...(t.art ? { art: t.art } : {}),
      })),
    );
    void hydrateSpotifyArt();
    return finishAdd(added);
  }

  // ── A YouTube playlist ──────────────────────────────────────────────────
  const list = parsePlaylistId(raw);
  if (list) {
    const mix = isMix(list);
    if (!mix && isRadioList(list)) {
      return { ok: false, error: 'Watch Later and Liked Videos are private to your account, so they cannot be added.' };
    }
    const seed = mix ? mixSeed(list, parseVideoId(raw)) : null;
    if (mix && !seed) {
      return { ok: false, error: 'That mix link is missing the video it was built around.' };
    }
    const data = await apiFetch<{ tracks?: { id: string; title: string }[]; error?: string }>(
      mix
        ? `/api/mix?list=${encodeURIComponent(list)}&v=${encodeURIComponent(seed!)}`
        : `/api/list?list=${encodeURIComponent(list)}`,
    );
    if (!data?.tracks?.length) {
      return { ok: false, error: data?.error ?? (mix ? 'Could not read that mix.' : 'Could not read that playlist.') };
    }
    const added = usePlayer
      .getState()
      .appendTracks(data.tracks.map((t) => ({ id: t.id, title: t.title })));
    return finishAdd(added);
  }

  // ── A single video ──────────────────────────────────────────────────────
  const videoId = parseVideoId(raw);
  if (videoId) {
    const added = usePlayer.getState().appendTracks([{ id: videoId }]);
    if (added) hydrateTitles([videoId], null);
    return finishAdd(added);
  }

  return { ok: false, error: explainBadLink(raw) };
}

function finishAdd(added: number): { ok: boolean; added?: number; error?: string } {
  if (!added) return { ok: false, error: 'Those songs are already in the queue.' };

  /**
   * NAME THE SONGS THAT JUST ARRIVED.
   *
   * A playlist read from its page gives ids and titles and no artist — the
   * artist comes from oEmbed, which is what `hydrateTitles` fetches, and which
   * only ever ran for the list the embed itself loaded. So merging a second
   * playlist into the queue produced rows with a title and a dash where the
   * artist should be, for good.
   *
   * Every track still missing one is asked for, not just the new ones: the same
   * gap can be left behind by a hydration that was aborted when a list loaded
   * on top of it, and asking again for a song we already know costs one cached
   * lookup.
   */
  const pending = usePlayer
    .getState()
    .tracks.filter((t) => t.id && !t.artist)
    .map((t) => t.id!);
  if (pending.length) hydrateTitles(pending, null);

  logEvent('queue_add', { count: added });
  return { ok: true, added };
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
    backgroundUnavailable: false,
    sourceUrl: null,
    listId: null,
    listTitle: '',
    listArt: null,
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
  });
  window.history.replaceState(null, '', window.location.pathname);
  logEvent('playlist_cleared');
}

/**
 * The identity of whatever is loaded, in the form the library stores.
 *
 * A YouTube playlist is its id, an import is its URL, and a mix needs the seed
 * video as well as the id — reopening one without the seed is not possible.
 * Returns null when there is nothing worth remembering.
 */
function currentEntry(): SavedList | null {
  const { listId, listTitle, tracks, sourceUrl, mode } = usePlayer.getState();
  const base = { title: listTitle || 'Untitled playlist', count: tracks.length, savedAt: Date.now() };

  // A single song is not a playlist — it is collected into "Mixes" as it plays
  // (see the store's recordPlay), so it never becomes its own one-track library
  // entry cluttering the shelves.
  if (tracks.length <= 1) return null;

  if (sourceUrl) return { ...base, list: sourceUrl, source: 'import' };
  if (!listId) return null;
  if (isMix(listId)) {
    const seed = mixSeed(listId, tracks[0]?.id ?? null);
    return seed ? { ...base, list: listId, source: 'mix', seed } : null;
  }
  // A virtual queue with no source URL is one we assembled here; it has no link
  // to reopen, so there is nothing to keep.
  return mode === 'virtual' ? null : { ...base, list: listId, source: 'youtube' };
}

/**
 * Keeps the playlist that just opened, so nobody has to find the same link
 * twice. Called on EVERY successful load rather than only when a heart is
 * tapped — the commonest complaint was re-pasting the same link, and a history
 * you have to remember to keep is not a history.
 */
export function rememberCurrentList(): void {
  const entry = currentEntry();
  if (entry) usePlayer.getState().rememberList(entry);
}

/** Pins the currently loaded list to the top of the library. */
export function saveCurrentList(): void {
  const entry = currentEntry();
  if (!entry) return;
  usePlayer.getState().saveToLibrary(entry);
  logEvent('playlist_save', { count: entry.count });
}

/**
 * Plays a song found by searching, wherever it happens to live.
 *
 * If it is in the queue already, that is just a jump. Otherwise its playlist
 * has to be reopened first, and the song is only playable once that list has
 * arrived — so the wanted id is recorded and the reconcile subscription lands
 * on it when the tracks appear. Loading the song on its own instead would play
 * it, and silently throw away the playlist it came from.
 */
let wanted: { id?: string; title: string } | null = null;

export function openSong(song: {
  /** Absent for a song stored under its NAME — nothing to hand a player. */
  id?: string;
  title: string;
  artist?: string;
  list: string;
}): void {
  const state = usePlayer.getState();
  state.set({ unlocked: true });

  // By video where we have one, by title otherwise — an imported song has no
  // video until it is played.
  const matches = (t: Track) => (song.id ? t.id === song.id : t.title === song.title);
  const here = state.tracks.findIndex(matches);
  if (here >= 0) {
    state.playAt(here);
    state.set({ libraryOpen: false });
    return;
  }

  // The library's copy — or the unsaved list open in the detail screen (a Daily
  // Mix being looked at): playing one of its songs is what saves it.
  const entry =
    state.library.find((l) => l.list === song.list) ??
    (state.detailDraft?.list === song.list ? state.detailDraft : undefined);
  if (!entry) {
    // Its playlist is no longer kept. Play the song by itself rather than doing
    // nothing, which is the one outcome nobody wants from a search. With no
    // video id — a song filed under its name — it plays by name, the way a
    // catalogue song or an unresolved import does.
    if (song.id) loadList(song.id, true);
    else
      playTasteTracks(
        [{ title: song.title, ...(song.artist ? { artist: song.artist } : {}), query: trackQuery(song.title, song.artist), saavn: true }],
        0,
        song.title,
      );
    state.set({ libraryOpen: false });
    return;
  }

  wanted = { id: song.id, title: song.title };
  openSaved(entry);
  state.set({ libraryOpen: false });
}

/**
 * Jumps to the song a search asked for, once its playlist has loaded. Returns
 * true when it acted, so the caller knows the wait is over.
 */
export function claimWantedSong(): void {
  if (!wanted) return;
  const { id, title } = wanted;
  const state = usePlayer.getState();
  const at = state.tracks.findIndex((t) => (id ? t.id === id : t.title === title));
  if (at < 0) return;
  wanted = null;
  state.playAt(at);
}

/**
 * Reopens something from the library. Each source needs a different door, and
 * the library used to send every one of them through `loadList` — which meant a
 * Spotify entry could be saved and then never opened again.
 */
/**
 * Opens a playlist the listener built themselves.
 *
 * Nothing is fetched: the songs travel WITH the list, which is the whole point
 * of this kind. Entries added before their video was known carry only a title
 * and an artist, and those resolve the same way an import's do, as the queue
 * reaches them.
 *
 * The address bar is cleared rather than given a link. Every other kind of list
 * can be reopened from its source by anybody; this one exists only in this
 * library, so a URL claiming to be it would open nothing for whoever followed
 * it — and would reopen the wrong thing on a reload here.
 */
export async function openOwnList(entry: SavedList, autoplay = true): Promise<void> {
  const own = entry.tracks ?? [];
  const tracks: Track[] = own.map((t) => ({
    ...(t.id ? { id: t.id } : {}),
    title: t.title,
    ...(t.artist ? { artist: t.artist } : {}),
    ...(t.art ? { art: t.art } : {}),
    ...(t.seconds ? { seconds: t.seconds } : {}),
    query: trackQuery(t.title, t.artist),
  }));

  window.history.replaceState(null, '', window.location.pathname);
  usePlayer.getState().set({
    status: 'ready',
    mode: 'virtual',
    listId: entry.list,
    listTitle: entry.name || entry.title,
    listArt: null,
    sourceUrl: null,
    tracks,
    index: 0,
    position: 0,
    truncated: false,
    error: null,
    backgroundUnavailable: false,
    intent: autoplay ? 'play' : 'pause',
  });
  usePlayer.getState().rememberList(entry);
  logEvent('open_own_list', { count: tracks.length });
  if (!tracks.length) return;
  await beginVirtualQueue(tracks, autoplay);
}

export function openSaved(entry: SavedList, autoplay = true): void {
  usePlayer.getState().set({ unlocked: true });
  if (entry.source === 'own') {
    void openOwnList(entry, autoplay);
    return;
  }
  // `spotify` is what an import was called when Spotify was the only one there
  // was; libraries saved back then still carry it.
  if (entry.source === 'import' || entry.source === 'spotify') {
    void loadImport(entry.list, autoplay);
    return;
  }
  if (entry.source === 'mix' && entry.seed) {
    loadList(`https://www.youtube.com/watch?v=${entry.seed}&list=${entry.list}`, autoplay);
    return;
  }
  loadList(entry.list, autoplay);
}

/**
 * KEEP THE MUSIC GOING PAST A LONE SONG.
 *
 * A song opened on its own — searched, or a one-song link — is a queue of one.
 * Ending it, or pressing Next/Previous, used to replay that same song, which is
 * the "stuck on one song" report. Instead, flow into the listener's most recent
 * saved playlist (the one they last played), so the music simply carries on.
 *
 * Skips the list already playing, so this can never reopen the very thing that
 * ran out and loop on it. Returns false — leaving the caller's own behaviour —
 * when there is no other saved playlist to move to.
 */
export function continueIntoLibrary(): boolean {
  const s = usePlayer.getState();
  const currentKey = s.sourceUrl ?? s.listId ?? '';
  const entry = [...s.library]
    .sort((a, b) => (b.playedAt ?? b.savedAt ?? 0) - (a.playedAt ?? a.savedAt ?? 0))
    .find((e) => e.list !== currentKey);
  if (!entry) return false;
  openSaved(entry);
  return true;
}

// The store owns Next/Previous/queue-end but cannot open a saved list itself
// (that lives here), so it calls this through an injected hook. Set once, now
// that both sides exist.
usePlayer.setState({ continueBeyondQueue: continueIntoLibrary });

/** The synthetic list id/title for the generated "On Repeat" queue. */
export const ON_REPEAT_ID = 'mehfil:on-repeat';

/** The current "On Repeat" recommendation — the UI reads it to decide whether
 *  to show the card and what cover to use. Built from the ACCOUNT's combined
 *  cross-device log (store.recEvents, warmed on sign-in) merged with this
 *  browser's live log, so it reflects all your listening the way the stats do —
 *  not just what happened to be played in this one browser. */
export function recommendedList() {
  const s = usePlayer.getState();
  // Songs removed from history (and not re-played since) stay out of the mix —
  // "remove from history" means gone from recommendations too. Re-playing one
  // sets a newer p that out-votes r, so it's no longer removed and returns.
  const removed = new Set(
    Object.values(s.songs)
      .filter((song) => song.r != null && !(song.p != null && song.p > song.r))
      .map((song) => song.v),
  );
  const seen = new Set<string>();
  const events: PlayEvent[] = [];
  const add = (e: PlayEvent) => {
    if (removed.has(e.v)) return;
    const k = `${e.v}|${e.ts}`;
    if (e.v && e.ts > 0 && !seen.has(k)) {
      seen.add(k);
      events.push(e);
    }
  };
  for (const e of [...s.recEvents, ...readPlayLog()]) add(e);
  // Seed from the synced song history too. Listening recorded before the
  // play-log existed (or that only ever synced as per-song history) has a
  // playedAt/like but no event — without this a returning listener with plenty
  // of history but few events gets an empty mix. One synthetic event per song
  // lets the recency/liked filter float it in; real repeats still rank higher.
  for (const song of Object.values(s.songs)) {
    const ts = song.p ?? (typeof song.l === 'number' && song.l > 0 ? song.l : 0);
    add({ ts, v: song.v, ...(song.t ? { t: song.t } : {}), ...(song.a ? { a: song.a } : {}) });
  }
  return recommendTracks(events, s.songs, Date.now());
}

/**
 * Plays "On Repeat" — the songs you play the most, as a queue of their own (see
 * lib/recommend). A generated playlist, not a saved one: it is rebuilt from the
 * play log each time, so it stays current and is never stored. Returns false
 * when there is too little listening to make a worthwhile mix.
 */
/**
 * Keep the music going when a queue ends with nowhere to roll into: play a fresh
 * batch of recommendations (a "radio") so the listener is never stranded on a
 * stopped player. Seeded from the artists they actually play (history first, then
 * the queue that just ended), falling back to popular when there's no listening
 * yet. Returns false when nothing could be fetched (offline / a miss).
 */
/**
 * The listening profile — this browser's play log plus the account's combined
 * cross-device one, and the liked songs. Everything that recommends music
 * reads it, so a skip counts against an artist everywhere at once.
 */
export function tasteProfile(): TasteProfile {
  const s = usePlayer.getState();
  const seen = new Set<string>();
  const events: PlayEvent[] = [];
  for (const e of [...s.recEvents, ...readPlayLog()]) {
    const k = `${e.v}|${e.ts}`;
    if (e.v && e.ts > 0 && !seen.has(k)) {
      seen.add(k);
      events.push(e);
    }
  }
  const likes = Object.values(s.songs).filter((song) => (song.l ?? 0) > 0);
  return buildTasteProfile(events, {
    namesOf: artistNames,
    keyOf: songTitleKey,
    likedArtists: likes.map((song) => song.a),
    likedSongKeys: new Set(likes.map((song) => songTitleKey(song.t ?? '')).filter(Boolean)),
    nowMs: Date.now(),
  });
}

export async function playRadio(): Promise<boolean> {
  const s = usePlayer.getState();
  const taste = tasteProfile();
  // Seeds come in two kinds, and the difference matters.
  //   deep — the artists of the song that just played. Read from their OWN
  //          catalogue (50 a page), because the listener asked for them and
  //          wants more than the three hits a name search keeps returning.
  //   wide — artists of the same GENRE. Read with a plain search, i.e. their
  //          best-known songs: a catalogue read goes deep enough to surface
  //          their devotional or qawwali work, which is not what a Bollywood
  //          song leads into (measured on the app — "Kesariya" brought back
  //          bhajans).
  const deep: string[] = [];
  const wide: string[] = [];
  // A credit is a LIST of names ("Pritam, Arijit Singh"), and an artist's
  // catalogue is found by EXACT name — the joined string matches nobody, so
  // seeding it raw quietly fell back to a plain song search. Split it.
  // An artist this listener keeps skipping is never seeded: being in the
  // history is not the same as being wanted.
  const add = (into: string[], credit?: string | null) => {
    for (const n of artistNames(credit)) {
      if (isCooled(taste, n)) continue;
      if (!deep.includes(n) && !wide.includes(n)) into.push(n);
    }
  };
  const curArtist = s.tracks[s.index]?.artist;
  // The song they are on leads, cooled or not — they chose to play it, and a
  // radio that refuses to follow the current song is just wrong.
  for (const n of artistNames(curArtist)) if (!deep.includes(n)) deep.push(n);
  // Two other artists of the song's own genre, drawn at RANDOM, so a search
  // leads into its own kind of music — and a different corner of it each run.
  for (const id of genresFromArtists(artistNames(curArtist)).slice(0, 2)) {
    // A real draw, not sort-by-random: that one is biased and would keep
    // handing back the artists at the top of the list.
    const mates = [...(genreById(id, market())?.artists ?? [])];
    for (let i = 0; i < 2 && mates.length; i++) {
      const mate = mates.splice(Math.floor(Math.random() * mates.length), 1)[0];
      if (wide.length < 3) add(wide, mate);
    }
  }
  // History and the queue that just ended are the FALLBACK, not a co-seed: when
  // the listener has just chosen a song, the radio is about that song. Mixing
  // in last week's favourites is how a Bollywood search came back half Punjabi.
  if (deep.length + wide.length < 3) {
    // The artists they actually listen to, best first — already discounted for
    // skips and faded for age.
    for (const a of topTasteArtists(taste, 3)) add(wide, a);
    const tally = new Map<string, number>();
    for (const e of Object.values(s.songs)) {
      const a = e.a?.trim();
      if (a) tally.set(a, (tally.get(a) ?? 0) + 1);
    }
    for (const [a] of [...tally.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3)) {
      add(wide, a);
    }
    for (const t of s.tracks) {
      add(wide, t.artist);
      if (deep.length + wide.length >= 4) break;
    }
  }
  if (!deep.length && !wide.length) wide.push(...popularSeedsFor(market()).slice(0, 3));

  const lists = await Promise.all([
    ...deep.slice(0, 2).map((q) => artistSongsClient(q)),
    ...wide.slice(0, 3).map((q) => searchSaavnClient(q)),
  ]);
  // The songs played most recently — kept out of the radio, so it opens with
  // something new rather than what just finished.
  const recent = new Set(
    Object.values(s.songs)
      .filter((e) => e.p)
      .sort((x, y) => (y.p ?? 0) - (x.p ?? 0))
      .slice(0, 80)
      .map((e) => songTitleKey(e.t ?? ''))
      .filter(Boolean),
  );
  // Who this listener already knows, so a quarter of the radio can go to
  // someone they do not — a station that only replays familiar names stops
  // being a recommendation.
  const known = new Set(
    [...taste.artists.entries()].filter(([, v]) => v > 0).map(([n]) => n.toLowerCase()),
  );
  const tracks: Track[] = pickRadio(
    lists,
    (h) => songTitleKey(h.title),
    recent,
    20,
    Math.random,
    {
      skipped: taste.skippedSongs,
      known,
      artistOf: (h) => (artistNames(h.artist)[0] ?? '').toLowerCase(),
    },
  ).map((h) => ({
    title: h.title,
    ...(h.artist ? { artist: h.artist } : {}),
    ...(h.image ? { art: h.image } : {}),
    ...(h.seconds ? { seconds: h.seconds } : {}),
    query: trackQuery(h.title, h.artist),
    saavn: true, // a real JioSaavn credit — resolve JioSaavn-first, see streamQuery
  }));
  if (!tracks.length) return false;
  playTasteTracks(tracks, 0, 'Radio');
  return true;
}

export const MADE_FOR_YOU_ID = 'mehfil:for-you';

/**
 * Start a just-set virtual queue playing. Every queue-setter must do this: the
 * reconcile loop only builds an embed when there's NO live player, so with one
 * already alive — the finished song at the end of a queue when radio fires, or
 * the song playing when a shelf card is tapped — nothing loads the new track
 * without an explicit kick. Mirrors beginVirtualQueue's tail.
 */
function kickVirtualPlayback(index: number): void {
  if (!usePlayer.getState().unlocked) return; // reconcile builds it once allowed
  const st = usePlayer.getState();
  if (st.player) void st.playVirtual(index);
  else ensurePlayer();
}

/**
 * Play a home "Made for you" / "Popular" shelf as a virtual queue from
 * [startIndex]. The tracks are bare {title, artist} from JioSaavn search; each
 * resolves to a video/audio on demand, exactly like an imported list.
 */
export function playTasteTracks(tracks: Track[], startIndex = 0, title = 'Made for you'): void {
  if (!tracks.length) return;
  /**
   * Blocked songs are dropped as the queue is BUILT, not skipped on the way
   * past: a shelf of "made for you" that still lists an artist the listener
   * blocked is the block not working, whatever the player does when it reaches
   * them. `playVirtual` is still the guarantee — this is what makes the queue
   * look like the guarantee.
   *
   * The start index is re-found by identity so "play from this row" still
   * starts on the row that was tapped once earlier ones have gone.
   */
  const s0 = usePlayer.getState();
  const wanted = tracks[Math.min(Math.max(0, startIndex), tracks.length - 1)];
  const allowed = withoutBlocked(tracks, s0.blockedSongs, s0.blockedArtists);
  if (!allowed.length) {
    usePlayer.getState().set({
      error: 'Everything here is blocked. Unblock something to play it.',
    });
    return;
  }
  tracks = allowed;
  startIndex = Math.max(0, allowed.indexOf(wanted));
  const at = Math.min(Math.max(0, startIndex), tracks.length - 1);
  window.history.replaceState(null, '', window.location.pathname);
  usePlayer.getState().set({
    status: 'ready',
    mode: 'virtual',
    listId: MADE_FOR_YOU_ID,
    listTitle: title,
    listArt: null,
    sourceUrl: null,
    tracks,
    index: at,
    position: 0,
    truncated: false,
    error: null,
    backgroundUnavailable: false,
    intent: 'play',
  });
  // The new song plays now; a prepared manual queue keeps following it.
  usePlayer.getState().injectManualQueue();
  kickVirtualPlayback(at);
}

/**
 * A Daily Mix as a playlist: the artist's catalogue in today's order
 * (lib/dailyMix), under the mix's stable id. The library's copy when the mix
 * is already saved — that one is the listener's, with their edits — else a
 * fresh, UNSAVED entry. Null when the artist has fewer than two songs.
 */
export async function dailyMixEntry(artist: string): Promise<SavedList | null> {
  const name = artist.trim();
  if (!name) return null;
  const id = dailyMixId(name);
  const saved = usePlayer.getState().library.find((l) => l.list === id);
  if (saved) return saved;
  let hits = await artistSongsClient(name);
  if (!hits.length) hits = await searchSaavnClient(name);
  const songs = hitsToSongs(hits);
  if (songs.length < 2) return null; // one song is not a mix
  const tracks = dailyMixOrder(songs, name, dayStamp());
  return {
    list: id,
    title: dailyMixTitle(name),
    count: tracks.length,
    savedAt: Date.now(),
    source: 'own',
    tracks,
  };
}

/** JioSaavn hits → own-list songs, one per song name, in order. */
function hitsToSongs(hits: { title: string; artist?: string; image?: string; seconds?: number }[]): OwnTrack[] {
  const seen = new Set<string>();
  const out: OwnTrack[] = [];
  for (const h of hits) {
    const k = songTitleKey(h.title);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({
      title: h.title,
      ...(h.artist ? { artist: h.artist } : {}),
      ...(h.image ? { art: h.image } : {}),
      ...(h.seconds ? { seconds: h.seconds } : {}),
    });
  }
  return out;
}

/**
 * A Recommended playlist as a playlist — "Best of Punjabi": the genre's own
 * search terms run side by side and interleaved, so the list is the genre's,
 * not one artist's catalogue. The library's copy when already saved,
 * else a fresh, UNSAVED entry. Null when there is nothing to play.
 */
export async function recPlaylistEntry(genre: Genre): Promise<SavedList | null> {
  const id = recPlaylistId(genre.id);
  const saved = usePlayer.getState().library.find((l) => l.list === id);
  if (saved) return saved;
  // The genre's OWN search terms (bhajan, qawwali, 90s hits…), not its artists'
  // names: an artist search returns their popular film songs, which is how
  // "Best of Devotional" filled with Bollywood romance.
  const gather = async (queries: string[]) => {
    const lists = (await Promise.all(queries.map((q) => searchSaavnClient(q)))).map((hits, i) =>
      creditedTo(hits, queries[i], (h) => h.artist),
    );
    // Round-robin across the searches so the top of the list is mixed.
    const interleaved: (typeof lists)[number] = [];
    for (let i = 0; i < 8; i++) for (const l of lists) if (l[i]) interleaved.push(l[i]);
    return hitsToSongs(interleaved).slice(0, 30);
  };
  let tracks = await gather(genreQueries(genre, market()));
  // Nothing came back — usually a blip rather than an empty catalogue. Ask again
  // by the genre's artists before giving up, so one bad moment does not leave a
  // tile that refuses to open.
  if (tracks.length < 2 && genre.artists.length) tracks = await gather(genre.artists.slice(0, 5));
  if (tracks.length < 2) return null;
  return {
    list: id,
    title: recPlaylistTitle(genre.label),
    count: tracks.length,
    savedAt: Date.now(),
    source: 'own',
    tracks,
  };
}

/**
 * Open an auto-made playlist (a Daily Mix or a Recommended playlist) in the
 * playlist detail screen — its cover, its songs, Play and Shuffle — WITHOUT
 * saving it yet. Pressing Play, Shuffle or a song there goes through openSaved
 * → openOwnList → rememberList, which is the moment it lands in "Your
 * playlists" (and syncs). Looking is free; listening keeps it.
 */
export function openAutoList(entry: SavedList): void {
  usePlayer.getState().set({
    detailDraft: entry,
    detailKey: entry.list,
    libraryOpen: false,
    artistView: null,
  });
  logEvent('auto_list_open', {
    kind: entry.list.startsWith('mehfil:rec:') ? 'rec' : 'mix',
    count: entry.count,
    saved: usePlayer.getState().library.some((l) => l.list === entry.list),
  });
}

/**
 * Keep an auto-made playlist WITHOUT playing it — the plain Save button on a
 * tile or on its playlist screen. Added as-is (not counted as a play); one
 * already there is left alone.
 */
export function saveAutoList(entry: SavedList): void {
  const added = usePlayer.getState().importLists([entry]);
  if (added) logEvent('auto_list_save', { kind: entry.list.startsWith('mehfil:rec:') ? 'rec' : 'mix', count: entry.count });
}

export async function openDailyMix(artist: string): Promise<boolean> {
  const entry = await dailyMixEntry(artist);
  if (!entry) return false;
  openAutoList(entry);
  return true;
}

export async function saveDailyMix(artist: string): Promise<boolean> {
  const entry = await dailyMixEntry(artist);
  if (!entry) return false;
  saveAutoList(entry);
  return true;
}

export async function openRecPlaylist(genre: Genre): Promise<boolean> {
  const entry = await recPlaylistEntry(genre);
  if (!entry) return false;
  openAutoList(entry);
  return true;
}

export async function saveRecPlaylist(genre: Genre): Promise<boolean> {
  const entry = await recPlaylistEntry(genre);
  if (!entry) return false;
  saveAutoList(entry);
  return true;
}

export function playRecommended(startIndex = 0, shuffle = false): boolean {
  const recs = recommendedList();
  if (recs.length < 4) return false;
  const tracks: Track[] = recs.map((r) => ({
    ...(r.id ? { id: r.id } : {}),
    title: r.title ?? 'Unknown',
    ...(r.artist ? { artist: r.artist } : {}),
    ...(r.art ? { art: r.art } : {}),
    query: trackQuery(r.title ?? '', r.artist),
  }));
  // Shuffle plays the same mix in a random order (a single pass, like the
  // artist screen's Shuffle) — Fisher–Yates, then start from the top.
  if (shuffle) {
    for (let i = tracks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
    }
    startIndex = 0;
  }
  const at = Math.min(Math.max(0, startIndex), tracks.length - 1);
  window.history.replaceState(null, '', window.location.pathname);
  usePlayer.getState().set({
    status: 'ready',
    mode: 'virtual',
    listId: ON_REPEAT_ID,
    listTitle: 'On Repeat',
    listArt: null,
    sourceUrl: null,
    tracks,
    index: at,
    position: 0,
    truncated: false,
    error: null,
    backgroundUnavailable: false,
    intent: 'play',
  });
  kickVirtualPlayback(at);
  return true;
}
